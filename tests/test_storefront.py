"""Verify both cashier paths against the actual storefront and a single temporary PG ledger."""
from contextlib import ExitStack
import hashlib
import hmac
import json
import time
import unittest
from urllib.parse import urlencode
from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer
from wallet_demo import setup, DEMO_ID
from retail.mini import install_statement, statement
from retail.prepare_frontend import render
from retail.storefront import display, pin, inventory_report
from retail.providers import Problem
from retail.wallet import token
from retail.wallet_http import render_store
from retail.simulator import DEMO_ADMIN


class Storefront(unittest.IsolatedAsyncioTestCase):
    @classmethod
    def setUpClass(cls):
        stack=ExitStack()
        cls.addClassCleanup(stack.close)
        cls.db,cls.w,cls.stars=setup(stack)

    def test_reference_prices_and_channels(self):
        report=inventory_report()
        self.assertEqual((report["cards"],report["reference_gifts"]),(93,8))
        self.assertGreater(report["snapshot_lots"],1000)
        menu=display()
        self.assertEqual(menu["tg","Stars","50 Stars"],11000)
        self.assertEqual(menu["pubg","UC","60 UC"],13000)
        mini,site=render(),render_store()
        for page in (mini,site):
            self.assertIn('preview-data.js?',page)
            self.assertIn('fragment-data.js?',page)
            self.assertNotIn('wallet-preview.js?',page)
            self.assertNotIn('data-fixture=',page)
        self.assertIn('mini.js?',mini)
        self.assertNotIn('web/wallet.js',mini)
        self.assertNotIn('mini.js?',site)
        self.assertIn('web/wallet.js?',site)
        for result in (self.w.listing(),self.stars.shop.listing()):
            self.assertEqual({x["category"] for x in result},{"tg","ml","rb","gi","pubg"})
            for x in result:
                d=x["display"]
                self.assertEqual(menu[d["category"],d["group"],d["name"]],d["uzs"])
                if "price" in x:self.assertEqual(x["price"],d["uzs"])
                else:self.assertLessEqual(x["xtr"]*self.stars.shop.pricing.buyer_uzs_per_xtr,d["uzs"])
                self.assertNotIn("cost",x)

    def test_supplier_stale_and_loss(self):
        r=self.w.registry
        with self.assertRaises(Problem):pin(dict(r,storefront_sha256="x"))
        other=pin(dict(r,retail_uzs={"stars-50":10999}))
        self.assertNotIn("stars-50",other["ceilings"])
        same=dict(r["storefront"])
        keys=list(same);same[keys[0]]=same[keys[1]]
        with self.assertRaises(Problem):pin(dict(r,storefront=same))
        old=self.stars.supplier.stars["unit_price_usd"]
        try:
            self.stars.supplier.stars["unit_price_usd"]="1.00"
            self.assertFalse(any(x["sku"]=="stars-50" for x in self.w.listing()))
            self.assertFalse(any(x["id"]=="stars-50" for x in self.stars.shop.listing()))
        finally:self.stars.supplier.stars["unit_price_usd"]=old

    async def test_verified_statement(self):
        app=web.Application(); key=token()
        install_statement(app,key,self.db)
        def signed(uid,age=0):
            d={"auth_date":str(int(time.time())-age),"user":json.dumps({"id":uid})}
            k=hmac.digest(b"WebAppData",key.encode(),"sha256")
            d["hash"]=hmac.digest(k,f"auth_date={d['auth_date']}\nuser={d['user']}".encode(),"sha256").hex()
            return {"X-Telegram-Init-Data":urlencode(d)}
        u=3355;self.w.account(u)
        ref="B"+token()
        tid=self.w.request(u,50000,ref,token())["id"]
        async with TestClient(TestServer(app)) as client:
            path="/api/retail/wallet"
            for h in ({},signed(u,361),{"X-Telegram-Init-Data":"bad"}):
                self.assertEqual((await client.get(path,headers=h)).status,403)
            self.assertEqual((await client.get(path+"?uid=11",headers=signed(u))).status,400)
            self.assertEqual((await client.post(path,headers=signed(u))).status,405)
            pending=await (await client.get(path,headers=signed(u))).json()
            self.assertEqual(pending["balance"],0)
            self.assertEqual(pending["requests"][0]["id"],tid)
            self.assertNotIn(ref.upper(),json.dumps(pending))
            self.w.decide(self.w.owner,tid,True)
            self.w.decide(self.w.owner,tid,True)
            resp=await client.get(path,headers=signed(u))
            self.assertIn("no-store",resp.headers["Cache-Control"])
            self.assertEqual((await resp.json())["balance"],50000)
            foreign=await (await client.get(path,headers=signed(u+1))).json()
            self.assertEqual(foreign["operations"],[])
            self.assertEqual(foreign["balance"],0)

    def test_separate_currencies_shared_deposit(self):
        u=DEMO_ID
        self.w.account(u)
        req=self.w.request(u,100000,"AB"+token(),token())
        self.w.decide(self.w.owner,req["id"],True)
        stars=self.stars; s=stars.shop
        o=next(x for x in s.listing() if x["id"]=="stars-50")
        oid=s.quote(u,o["id"],o["version"],{"username":"demo_user"},token())["id"]
        stars.pay(u,oid); stars.pay(u,oid)
        self.assertEqual(s.orders(u)[0]["state"],"WAIT_ADMIN")
        self.assertEqual(statement(self.db,u,0)["balance"],100000)
        s.decide(DEMO_ADMIN,oid,"reject")
        s.tick()
        self.assertEqual(s.orders(u)[0]["state"],"REFUNDED")
        for sku,fields in (("stars-50",{"username":"demo_user"}),("60 UC",{"player_id":"12345678"})):
            product=next(x for x in self.w.listing() if x["sku"]==sku or x["name"]==sku)
            rev=self.w.account(u)["cart"]["rev"]
            self.w.edit(u,rev,"add",sku=product["sku"],fields=fields,version=product["version"])
        rev=self.w.account(u)["cart"]["rev"]
        self.assertEqual(self.w.checkout(u,rev),self.w.checkout(u,rev))
        self.assertEqual(statement(self.db,u,0)["balance"],76000)
        self.assertEqual([i["kind"] for i in statement(self.db,u,0)["operations"]],["purchase","topup"])


    def test_terms_must_match_private_file(self):
        from retail.production import verify_terms, RATE_FIELDS
        for channel,permit in (("uzs","standalone_uzs_allowed"),("xtr","telegram_xtr_allowed")):
            rates=dict.fromkeys(RATE_FIELDS[channel],"0")
            r=dict(self.w.registry, payment_terms={channel:rates})
            r[permit]=True
            verify_terms(r,rates,channel)
            with self.assertRaises(Problem):
                verify_terms(dict(r,valid_until="2000-01-01T00:00:00+00:00"),rates,channel)
            with self.assertRaises(Problem):
                verify_terms(dict(r,**{permit:False}),rates,channel)
            for field in rates:
                with self.assertRaises(Problem):
                    verify_terms(r,dict(rates,**{field:"0.01"}),channel)
                missing=rates.copy()
                del missing[field]
                with self.assertRaises(Problem):
                    verify_terms(r,missing,channel)

    def test_shared_last_unit_and_stale_invoice(self):
        with ExitStack() as stack:
            db,w,stars=setup(stack)
            s=stars.shop
            item=stars.supplier.inventory["test-pubg"]["skus"][0]
            item["stock"]=1
            sku=item["sku_id"]
            a,b=701,702
            user={"player_id":"12345678"}
            w.account(a)
            req=w.request(a,100000,"AA"+token(),token())
            w.decide(w.owner,req["id"],True)
            entry=next(x for x in w.listing() if x["sku"]==sku)
            w.edit(a,w.account(a)["cart"]["rev"],"add",sku=sku,fields=user,version=entry["version"])
            rev=w.account(a)["cart"]["rev"]
            version=next(x["version"] for x in s.listing() if x["id"]==sku)
            oid=s.quote(b,sku,version,user,token())["id"]
            stars.pay(b,oid)
            self.assertNotIn(sku,[x["id"] for x in s.listing()])
            with self.assertRaises(Problem):w.checkout(a,rev)
            self.assertEqual(w.account(a)["balance"],100000)
            s.decide(DEMO_ADMIN,oid,"reject")
            s.tick()
            oid=s.quote(b,sku,version,user,token())["id"]
            w.checkout(a,rev)
            self.assertNotIn(sku,[x["id"] for x in s.listing()])
            with self.assertRaises(Problem):s.invoice(b,oid)
            self.assertEqual(w.account(a)["balance"],87000)
