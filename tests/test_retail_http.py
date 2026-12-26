"""Run with the repository's aiohttp installed. No outbound HTTP or user account."""
import json
from pathlib import Path
import tempfile
import unittest
import secrets
import hmac
from urllib.parse import urlencode
import time
try:
    from aiohttp import web
    from aiohttp.test_utils import TestClient, TestServer
except ImportError:
    web = None

from retail.demo import Demo
from retail.integration import Runtime
from retail.simulator import DEMO_ADMIN


@unittest.skipIf(web is None,"Install the existing project's aiohttp to exercise its routes")
class SignedRoutes(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.demo=Demo(Path(self.tmp.name)/"shop")
        self.auth_key=secrets.token_hex(16)
        self.runtime=Runtime(self.demo.shop,self.auth_key)
        self.app=web.Application()
        self.runtime.install(self.app)
        self.client=TestClient(TestServer(self.app))
        await self.client.start_server()

    async def asyncTearDown(self):
        await self.client.close()
        self.tmp.cleanup()

    def user(self,uid):
        d={"auth_date":str(int(time.time())),"user":json.dumps({"id":uid})}
        k=hmac.digest(b"WebAppData",self.auth_key.encode(),"sha256")
        d["hash"]=hmac.digest(k,f"auth_date={d['auth_date']}\nuser={d['user']}".encode(),"sha256").hex()
        return {"X-Telegram-Init-Data":urlencode(d)}

    async def hit(self,path,data=None,uid=17,status=200,headers=None):
        res=await self.client.request("GET" if data is None else "POST","/api/retail/"+path,
                             json=data,headers=headers if headers is not None else self.user(uid))
        self.assertEqual(res.status,status)
        return await res.json()

    async def test_signed_checkout_to_delivery(self):
        self.assertEqual((await self.hit("admin",headers={},status=403))["error"],"Доступ запрещён.")
        await self.hit("admin",status=403)
        items=(await self.hit("catalog"))["items"]
        item=next(i for i in items if i["category"]=="pubg")
        intent=dict(sku=item["id"],fields={"player_id":"12345678"},version=item["version"],
                    attempt=secrets.token_hex(16))
        order=await self.hit("quote",intent)
        oid=order["id"]
        await self.hit("invoice",{"id":oid},uid=15,status=403)
        await self.hit("invoice",{"id":oid})
        data={"currency":"XTR","invoice_payload":oid,"total_amount":order["xtr"]}
        buyer={"id":17}
        event=dict(update_id=15,pre_checkout_query={"id":"test","from":buyer,**data})
        await self.hit("telegram",event,status=403)
        auth={"X-Telegram-Bot-Api-Secret-Token":self.demo.shop.tg_secret}
        await self.hit("telegram",event,headers=auth)
        success={"update_id":16,"message":{"from":buyer,
                 "successful_payment":{**data,"telegram_payment_charge_id":"fixture"}}}
        for _ in range(2):
            await self.hit("telegram",success,headers=auth)
        dashboard=await self.hit("admin",uid=DEMO_ADMIN)
        self.assertEqual(dashboard["income"],order["xtr"])
        self.assertEqual(dashboard["orders"][0]["state"],"WAIT_ADMIN")
        self.assertEqual(await self.hit("orders",uid=18),[])
        self.assertNotIn("12345678",json.dumps(dashboard))
        await self.hit("decision",{"id":oid,"action":"approve"},status=403)
        cb={"update_id":18,"callback_query":{"from":{"id":DEMO_ADMIN},"id":"one","data":"approve:"+oid}}
        for _ in range(2):
            await self.hit("telegram",cb,headers=auth)
        self.demo.tick()
        self.assertEqual((await self.hit("orders"))[0]["state"],"PROCESSING")
        from retail.simulator import transaction
        with transaction(self.demo.supplier.path) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM issued").fetchone()[0],1)
            db.execute("UPDATE issued SET created=created-12")
        self.demo.tick()
        self.assertEqual((await self.hit("orders"))[0]["state"],"DELIVERED")

    async def test_no_simulation_or_web_acquiring_integration(self):
        for endpoint in ("pay","mode","login","paid","bank","card","screenshot"):
            res=await self.client.post("/api/retail/"+endpoint,json={"paid":True},headers=self.user(DEMO_ADMIN))
            self.assertEqual(res.status,404)
        await self.hit("yupay",{"status":"delivered"},status=403)
        self.assertEqual(await self.hit("orders"),[])
