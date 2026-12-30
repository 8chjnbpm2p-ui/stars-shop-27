import tempfile
import unittest
from contextlib import ExitStack
from pathlib import Path
from unittest.mock import AsyncMock, patch
from types import SimpleNamespace
from aiohttp import web
from aiohttp.test_utils import TestClient,TestServer
from retail.browser_store import BrowserStore
from retail.balance_site import BalanceSite,ORIGIN
from retail.wallet_http import BrowserAuth,WebWallet,COOKIE,STORE_RETURN,digest
from retail.wallet import token
from wallet_pg import cluster
from test_wallet import fixture
from urllib.parse import urlsplit, parse_qs

class StoreTest(unittest.IsolatedAsyncioTestCase):
    @classmethod
    def setUpClass(cls):
        stack=ExitStack()
        cls.addClassCleanup(stack.close)
        cls.ledger=stack.enter_context(cluster())
        cls.wallet,cls.supplier=fixture(cls.ledger,stack.enter_context(tempfile.TemporaryDirectory()))
        cls.assets=Path(stack.enter_context(tempfile.TemporaryDirectory()))
        (cls.assets/"store.html").write_text("<html>Separate browser store</html>")

    async def open_store(self,live=True,actual_assets=False):
        self.auth=BrowserAuth(self.wallet,ORIGIN,"123","fixture-secret")
        self.balance=BalanceSite(self.ledger,self.auth)
        self.wallet_http=WebWallet(self.wallet,ORIGIN,self.auth,"fixture",instructions={"ru":"SYNTHETIC ONLY"})
        app=web.Application()
        if live:self.wallet_http.install(app)
        else:self.balance.install(app)
        BrowserStore(runtime=SimpleNamespace(http=self.wallet_http) if live else None,
                     owner=self.wallet.owner,balance_site=self.balance,root=Path(__file__).resolve().parents[1] if actual_assets else self.assets).install(app)
        self.client=TestClient(TestServer(app));await self.client.start_server()
        self.addAsyncCleanup(self.client.close)
        self.headers={"Origin":ORIGIN,"Host":urlsplit(ORIGIN).netloc,"X-Shop":"web"}
        self.buyer=757100
        self.owner=self.wallet.owner
        self.tokens={uid:self.auth.issue(uid) for uid in (self.buyer,self.owner)}

    async def post(self,action,data,uid=None,**headers):
        auth={"Cookie":COOKIE+"="+self.tokens[uid]} if uid else {}
        return await self.client.post("/store/api/"+action,json=data,headers={**self.headers,**auth,**headers})

    async def test_real_wallet_owner_guard_and_reconciliation(self):
        await self.open_store()
        account=await self.post("account",{"lang":"ru"},self.buyer)
        body=await account.json()
        self.assertTrue(body["payments_enabled"])
        self.assertFalse(body["is_admin"])
        self.assertTrue((await (await self.post("account",{"lang":"ru"},self.owner)).json())["is_admin"])
        self.assertEqual((await self.post("admin-list",{"page":0},self.buyer)).status,403)
        self.assertEqual((await self.post("admin-list",{"page":0})).status,401)
        self.assertEqual((await self.post("admin-list",{"page":0},self.owner,Origin="https://evil.example")).status,403)
        ref="S27TEST-"+token()[:12]
        request={"amount":50000,"reference":ref,"attempt":token()}
        first=await (await self.post("request",request,self.buyer)).json()
        idem=await (await self.post("request",request,self.buyer)).json()
        self.assertEqual(first,idem)
        tid=first["id"]
        requests=(await (await self.post("admin-list",{"page":0},self.owner)).json())["requests"]
        req=next(x for x in requests if x["id"]==tid)
        decision={"id":tid,"accept":True,"amount":req["amount"],"reference":req["reference"]}
        self.assertEqual((await self.post("admin-decide",decision,self.buyer)).status,403)
        self.assertEqual((await self.post("admin-decide",dict(decision,amount=50001),self.owner)).status,409)
        self.assertEqual((await self.post("admin-decide",dict(decision,reference="WRONGREF"),self.owner)).status,409)
        before=(await (await self.post("account",{"lang":"ru"},self.buyer)).json())["balance"]
        self.assertEqual((await (await self.post("admin-decide",decision,self.owner)).json())["state"],"credited")
        self.assertEqual((await (await self.post("admin-decide",decision,self.owner)).json())["state"],"credited")
        after=(await (await self.post("account",{"lang":"ru"},self.buyer)).json())["balance"]
        self.assertEqual(after-before,50000)
        # Exercise the genuine server-priced basket and debit against a disposable supplier.
        offers=(await (await self.post("catalog",{})).json())["items"]
        offer=next(x for x in offers if x["category"]=="tg" and x["available"])
        cart=(await (await self.post("account",{"lang":"ru"},self.buyer)).json())["cart"]
        added=await self.post("edit",{"rev":cart["rev"],"action":"add","sku":offer["sku"],
                         "fields":{"username":"test_buyer"},"version":offer["version"]},self.buyer)
        self.assertEqual(added.status,200)
        rev=(await added.json())["cart"]["rev"]
        sale=await self.post("checkout",{"rev":rev},self.buyer)
        self.assertEqual(sale.status,200)
        second=await self.post("checkout",{"rev":rev},self.buyer)
        self.assertEqual(await sale.json(),await second.json())
        hist=await (await self.post("history",{"page":0},self.buyer)).json()
        self.assertEqual(hist["balance"],after-offer["price"])
        self.assertEqual(len(hist["orders"]),1)
        # Existing /uzs stays owner-ineligible for the new web admin API.
        old=await self.client.post("/uzs/api/admin-list",json={"page":0},
            headers={**self.headers,"Cookie":COOKIE+"="+self.tokens[self.owner]})
        self.assertEqual(old.status,400)

    async def test_readonly_and_paths(self):
        await self.open_store(live=False)
        page=await self.client.get("/store/",headers=self.headers)
        self.assertEqual(page.status,200)
        self.assertIn("Separate browser store",await page.text())
        for path in ("/store/game/night-run/game.html","/store/bot.py","/store/retail/wallet.py",
                     "/store/retail/web/mini.js","/store/retail/web/wallet.js"):
            self.assertEqual((await self.client.get(path,headers=self.headers)).status,404)
        account=await self.post("account",{"lang":"ru"},self.buyer)
        self.assertEqual(account.status,200)
        body=await account.json()
        self.assertFalse(body["payments_enabled"])
        self.assertEqual(body["instructions"],"")
        self.assertFalse(body["is_admin"])
        for action in ("request","checkout","edit","admin-decide"):
            self.assertEqual((await self.post(action,{},self.owner)).status,503)
        self.assertEqual((await self.post("admin-list",{"page":0},self.buyer)).status,403)
        self.assertEqual((await self.post("admin-list",{"page":0},self.owner)).status,200)
        self.assertEqual((await (await self.post("login",{})).json())["url"],"/uzs/")

    async def test_real_store_assets(self):
        await self.open_store(live=False,actual_assets=True)
        page=await self.client.get("/store/",headers=self.headers)
        self.assertEqual(page.status,200)
        html=await page.text()
        self.assertNotIn("telegram-web-app.js",html)
        self.assertNotIn("game/night-run",html)
        self.assertNotIn("game2/game.html",html)
        for path in ("browser-store/store.css","browser-store/store.js","browser-store/checkout.js",
                     "retail/web/preview-data.js","gifts/collections-data.js","gifts/fragment-data.js",
                     "gifts/fragment-metadata.js","gifts/collections.css","design/amber/art/logo.svg"):
            res=await self.client.get("/store/"+path,headers=self.headers)
            self.assertEqual(res.status,200,path)
            await res.read()

    async def test_login_returns_to_store(self):
        await self.open_store()
        response=await self.post("login",{})
        self.assertEqual(response.status,200)
        q=parse_qs(urlsplit((await response.json())["url"]).query)
        verifier=response.cookies[self.wallet_http.nonce].value
        flag=response.cookies[STORE_RETURN].value
        self.assertEqual(flag,digest(verifier+":store"))
        path="/uzs/return?state="+q["state"][0]+"&code=synthetic"
        with patch.object(self.auth,"exchange",AsyncMock(return_value=self.buyer)):
            cb=await self.client.get(path,headers={"Host":self.headers["Host"],
                   "Cookie":self.wallet_http.nonce+"="+verifier+"; "+STORE_RETURN+"="+flag},allow_redirects=False)
        self.assertEqual(cb.status,303)
        self.assertEqual(cb.headers["Location"],"/store/")
        self.assertTrue(cb.cookies[COOKIE]["httponly"] and cb.cookies[COOKIE]["secure"])

if __name__=="__main__":unittest.main()
