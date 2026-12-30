import unittest
from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer
from retail.xolis_sandbox import XolisTestState,XolisTestSite,validate_link,BASE
from retail.providers import Problem
from retail.wallet_http import COOKIE

class FakeAuth:
    def identity(self,sid):
        if sid=="owner":return 101
        if sid=="customer":return 102
        raise Problem("Login",401)

class TestSandbox(unittest.TestCase):
    def test_expiration_links_and_idempotency(self):
        s=XolisTestState()
        s.apply("settings",{"link":"https://example.com/test"},10)
        state=s.apply("create",{"amount":50000},10);oid=state["orders"][0]["id"]
        self.assertEqual(state["orders"][0]["expiresAt"],600010)
        self.assertEqual(len(s.apply("create",{"amount":100000},11)["orders"]),1)
        with self.assertRaises(Problem):s.apply("decide",{"id":oid,"accept":True},12)
        s.apply("settings",{"link":"https://example.org/test"},13)
        self.assertEqual(s.apply("get",{},14)["orders"][0]["link"],"https://example.com/test")
        s.apply("submit",{"id":oid},600009)
        s.apply("submit",{"id":oid},600020)
        self.assertEqual(s.apply("decide",{"id":oid,"accept":True},600030)["balance"],50000)
        self.assertEqual(s.apply("decide",{"id":oid,"accept":True},600031)["balance"],50000)
        other=s.apply("create",{"amount":100000},700000)["orders"][0]
        with self.assertRaises(Problem):s.apply("submit",{"id":other["id"]},1300000)
        self.assertEqual(s.apply("get",{},1300000)["orders"][0]["status"],"expired")
        for link in ("javascript:alert(1)","data:text/plain,hello","http://example.com","https://name:password@example.com"):
            with self.assertRaises(Problem):validate_link(link)
        self.assertEqual(s.apply("reset",{})["balance"],0)

class TestHTTP(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        app=web.Application()
        self.site=XolisTestSite(FakeAuth(),101,"https://shop.example")
        self.site.install(app)
        self.client=TestClient(TestServer(app));await self.client.start_server()
        self.addAsyncCleanup(self.client.close)
        self.h={"Host":"shop.example","Origin":"https://shop.example","X-Shop":"xolis-test","Cookie":COOKIE+"=owner"}
    async def call(self,action,data,**extra):
        return await self.client.post(BASE+"api/"+action,json=data,headers={**self.h,**extra})
    async def test_verified_owner_only_and_full_test_flow(self):
        page=await self.client.get(BASE,headers=self.h)
        self.assertEqual(page.status,200);self.assertIn("TEST",await page.text())
        for override in [{"Cookie":COOKIE+"=customer"},{"Origin":"https://evil.example"},{"X-Telegram-Init-Data":"synthetic"},{"User-Agent":"Telegram iOS"},{"Sec-Fetch-Dest":"iframe"}]:
            self.assertEqual((await self.call("get",{},**override)).status,403)
        self.assertEqual((await self.call("get",{},Cookie="")).status,401)
        self.assertEqual((await self.call("settings",{"link":"https://example.test/test"})).status,200)
        state=await (await self.call("create",{"amount":50000})).json();oid=state["orders"][0]["id"]
        pending=await (await self.call("submit",{"id":oid})).json()
        self.assertEqual(pending["orders"][0]["status"],"review")
        result=await (await self.call("decide",{"id":oid,"accept":True})).json()
        self.assertEqual(result["balance"],50000)
        duplicate=await (await self.call("decide",{"id":oid,"accept":True})).json()
        self.assertEqual(duplicate["balance"],50000)
        self.assertEqual((await self.client.get(BASE+"retail/web/mini.js",headers=self.h)).status,404)
        for name in ("xolis-mode.js","xolis-test.js","qrcode-generator.js","xolis-sandbox-core.js","xolis-test.css"):
            self.assertEqual((await self.client.get(BASE+"retail/web/"+name,headers=self.h)).status,200)
if __name__=="__main__":unittest.main()
