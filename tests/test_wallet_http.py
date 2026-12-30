import unittest
import tempfile
import time
import asyncio
from contextlib import ExitStack
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from urllib.parse import urlsplit,parse_qs
from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer
from retail.providers import Problem
from retail.wallet_http import BrowserAuth, WebWallet, render_store
from retail.wallet_runtime import WalletRuntime,build_wallet,panel
from wallet_pg import cluster
from test_wallet import fixture


class WalletHTTP(unittest.IsolatedAsyncioTestCase):
    @classmethod
    def setUpClass(cls):
        stack=ExitStack()
        cls.addClassCleanup(stack.close)
        pg=stack.enter_context(cluster())
        cls.shop, cls.provider=fixture(pg,stack.enter_context(tempfile.TemporaryDirectory()))

    async def asyncSetUp(self):
        app=web.Application()
        self.auth=BrowserAuth(self.shop,"https://example.org","123","demo")
        self.http=WebWallet(self.shop,"https://example.org",self.auth,"demo")
        self.http.install(app)
        self.client=TestClient(TestServer(app))
        await self.client.start_server()
        self.addAsyncCleanup(self.client.close)
        self.headers={"Origin":"https://example.org","Host":"example.org","X-Shop":"web"}
        self.sid=self.auth.issue(1234)
        self.headers["Cookie"]="__Host-mirohodec="+self.sid

    async def call(self,path,data,**headers):
        return await self.client.post("/uzs/api/"+path,json=data,headers={**self.headers,**headers})

    async def test_expiry_hides_bank_details_even_with_warm_catalog(self):
        self.http.instructions["ru"]="synthetic"
        self.assertEqual((await self.call("catalog",{})).status,200)
        self.assertEqual((await (await self.call("account",{"lang":"ru"})).json())["instructions"],"synthetic")
        with patch.object(self.shop,"permitted",return_value=False):
            self.assertEqual((await self.call("catalog",{})).status,503)
            self.assertEqual((await (await self.call("account",{"lang":"ru"})).json())["instructions"],"")
            req={"reference":"SYNTHETIC","amount":11000,"attempt":"a"*32}
            self.assertEqual((await self.call("request",req)).status,503)

    async def test_identity_and_csrf(self):
        data={"lang":"ru"}
        good=await self.call("account",data)
        self.assertEqual((await good.json())["uid"],1234)
        self.assertIn("no-store",good.headers["Cache-Control"])
        for override in [{"Origin":"https://elsewhere.test"},{"Authorization":"tma demo"},
                         {"X-Telegram-Init-Data":"payload"},{"X-Shop":""},{"Host":"other.example"},
                         {"User-Agent":"Telegram iOS"}]:
            self.assertEqual((await self.call("account",data,**override)).status,403)
        self.assertEqual((await self.call("account",dict(data,uid=80))).status,400)
        self.assertEqual((await self.call("decision",{"actor":self.shop.owner})).status,400)
        self.assertEqual((await self.call("checkout",{"rev":"x","balance":1000})).status,400)
        self.assertEqual((await self.call("logout",{})).status,200)
        self.assertEqual((await self.call("account",data)).status,401)

    async def test_login_exchange_pkce_binding(self):
        verifier,url=self.auth.begin()
        q=parse_qs(urlsplit(url).query)
        self.assertEqual(q["code_challenge_method"],["S256"])
        self.assertNotIn("phone",q["scope"][0])
        with self.assertRaises(Problem):self.auth.consume(q["state"][0],"A"*64)
        self.auth.consume(q["state"][0],verifier)
        with self.assertRaises(Problem):self.auth.consume(q["state"][0],verifier)

    async def test_return_endpoint_and_session_cookie(self):
        verifier,url=self.auth.begin()
        state=parse_qs(urlsplit(url).query)["state"][0]
        path="/uzs/return?state="+state+"&code=synthetic"
        with patch.object(self.auth,"exchange",AsyncMock(return_value=45)):
            headers={"Host":"example.org","Cookie":"__Host-miro-login="+verifier}
            res=await self.client.get(path,headers=headers,allow_redirects=False)
            self.assertEqual(res.status,303)
            c=res.cookies["__Host-mirohodec"]
            self.assertTrue(c["httponly"] and c["secure"] and c["samesite"]=="Strict")
            self.assertEqual(self.auth.identity(c.value),45)
            self.assertEqual((await self.client.get(path,headers=headers,allow_redirects=False)).status,403)

    async def test_no_web_admin_or_secrets(self):
        page=render_store()
        self.assertIn('Mirohodec Shop',page)
        self.assertIn("preview-data.js",page)
        self.assertNotIn("mini.js",page)
        self.assertNotIn("wallet-preview.js",page)
        self.assertIn("wallet.js?",page)
        self.assertRegex(page,r"game2/game\.html\?v=\d+")
        for path in ("retail/.env.example","retail/wallet.py","bot.py","tests/wallet_demo.py","test-bank"):
            self.assertEqual((await self.client.get("/uzs/"+path)).status,404)
        catalog=await self.call("catalog",{})
        items=(await catalog.json())["items"]
        self.assertEqual({i["category"] for i in items},{"tg","pubg","ml","gi","rb"})
        self.assertFalse(any("cost" in i or "balance" in i for i in items))
        self.assertIsNone(build_wallet({},None,None,None))
        with self.assertRaises(RuntimeError):build_wallet({"S27_WALLET_ENABLED":"1"},None,None,2)

    async def test_bot_actions_only_dms_by_actual_owner(self):
        w=self.shop
        tid=w.request(1234,11000,"TR-100021","0"*32)["id"]
        runtime=WalletRuntime(self.http,None)
        for uid,chat,kind in [(1234,1234,"private"),(w.owner,-1,"group"),(w.owner,1234,"private"),(w.owner,w.owner,"private")]:
            cb=SimpleNamespace(data="mw:yes:"+tid,answer=AsyncMock(),edit_message_text=AsyncMock())
            update=SimpleNamespace(effective_chat=SimpleNamespace(id=chat,type=kind),
                                    effective_user=SimpleNamespace(id=uid),callback_query=cb)
            await runtime.callback(update,None)
            self.assertEqual(w.history(1234)["balance"],11000 if chat==w.owner else 0)
        for name in ("clients","log","orders","requests"):
            text,buttons=panel(w,w.owner,name)
            self.assertIn("YuPay",text)
        with self.assertRaises(Problem):panel(w,2345,"clients")

    async def test_request_limits_before_database(self):
        oversize=await self.client.post("/uzs/api/account",data="x"*8193,
                headers={**self.headers,"Content-Type":"application/json"})
        self.assertEqual(oversize.status,413)
        for _ in range(8):
            await self.http.admission.acquire()
        try:
            res=await self.call("account",{"lang":"ru"})
            self.assertEqual(res.status,429)
        finally:
            for _ in range(8):
                self.http.admission.release()
        self.http.budget={"window":int(time.monotonic()//60),("site","global"):180}
        res=await self.call("account",{"lang":"ru"})
        self.assertEqual(res.status,429)
        self.assertEqual(res.headers["Retry-After"],"60")
