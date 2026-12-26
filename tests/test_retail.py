"""All fixtures, clocks and provider behavior are local. No optional dependencies."""
import hashlib
import hmac
from http.client import HTTPConnection
import json
from pathlib import Path
import secrets
from concurrent.futures import ThreadPoolExecutor
from tempfile import TemporaryDirectory
from threading import Thread
import time
import unittest
from unittest.mock import patch
from urllib.parse import urlencode

from retail.__main__ import build, render
from retail.providers import (Problem, Uncertain, ReadOnlyYuPay, Stars,
                              telegram_user, check_yupay)
from retail.demo import Demo
from retail.catalog import D, Pricing, catalogue
from retail.simulator import DEMO_ADMIN as ADMIN, transaction


def digest(key, message):
    return hmac.new(key, message.encode(), hashlib.sha256).digest()


class Auth(unittest.TestCase):
    def signed(self, uid=101, date=1000):
        values = dict(user=json.dumps(dict(id=uid)), auth_date=str(date), query_id="demo")
        data = f"auth_date={date}\nquery_id=demo\nuser=" + values["user"]
        values["hash"] = digest(digest(b"WebAppData", "test"), data).hex()
        return urlencode(values)

    def test_telegram_init_data(self):
        raw = self.signed()
        self.assertEqual(telegram_user(raw, "test", 1010), 101)
        for invalid in ("", self.signed(0), self.signed(True), self.signed("101"),
                        raw.replace("101", "123"), raw+"&auth_date=1000",
                        raw+"&hash=a", self.signed(date=500), self.signed(date=2000)):
            with self.assertRaises(Problem):
                telegram_user(invalid, "test", 1010)
        with self.assertRaises(Problem):
            telegram_user(raw, "wrong", 1010)

    def test_live_write_impossible(self):
        with patch.dict("os.environ", {"YUPAY_API_KEY": "ypk_fixture_only"}):
            read = ReadOnlyYuPay()
            with patch("retail.providers.HTTPSConnection") as network:
                for path in ("topups/orders", "telegram/orders", "topups/test/check"):
                    with self.assertRaises(Problem):
                        read("POST", "/merchant/v2/"+path, {})
                with self.assertRaises(Problem):
                    read("GET", "/merchant/v2/../../me")
                network.assert_not_called()

    def test_shell_is_original_without_working_payment(self):
        page = render().decode()
        for expected in ("s27Store", "navShop", "navOrders", "navSupport", "navProfile",
                         "libraryGameFrame", "vpnPage", "design/amber/art/logo.svg"):
            self.assertIn(expected, page)
        self.assertNotIn('const API_BASE = "https:', page)
        self.assertNotIn("telegram-web-app.js", page)
        self.assertIn("market-open.js", page)

    def test_http_guards(self):
        with TemporaryDirectory() as tmp, build(Path(tmp)/"http") as server:
            t = Thread(target=server.serve_forever, daemon=True)
            t.start()
            def send(path, data=None, cookie="", origin=None):
                headers = {"Origin":origin or server.origin, "Cookie":cookie,
                           "Content-Type":"application/json", "X-S27":"local"}
                con = HTTPConnection("127.0.0.1", server.server_port)
                try:
                    con.request("GET" if data is None else "POST", path,
                                None if data is None else json.dumps(data), headers)
                    r = con.getresponse()
                    self.assertNotIn(b"Traceback", r.read())
                    return r.status, r.getheader("Set-Cookie", "")
                finally:
                    con.close()
            try:
                status, guest = send("/test/catalog")
                self.assertEqual(status, 200)
                cookie = guest.split(";")[0]
                self.assertIn("HttpOnly",guest)
                for path in ("/test/admin","/bot.py","/.git/config","/.env",
                             "/retail/web/../providers.py","/retail/engine.py","/game/../shop-display.js"):
                    self.assertIn(send(path,cookie=cookie)[0], (403,404))
                self.assertEqual(send("/test/login", {"code":"no"}, cookie)[0],403)
                self.assertEqual(send("/test/decision", {"admin":True},cookie)[0],403)
                self.assertEqual(send("/test/pay", {},cookie,"https://site.invalid")[0],403)
                self.assertEqual(send("/hooks/telegram",{})[0],403)
                self.assertEqual(send("/hooks/yupay",{})[0],403)
                self.assertEqual(send("/api/orders",{})[0],404)
                _, elevated=send("/test/login",{"code":server.demo._code},cookie)
                self.assertIn("s27_admin",elevated)
                both = cookie+"; "+elevated.split(";")[0]
                self.assertEqual(send("/test/admin",cookie=both)[0],200)
                self.assertEqual(send("/test/logout",{},both)[0],200)
                self.assertEqual(send("/test/admin",cookie=both)[0],403)
            finally:
                server.shutdown()
                t.join()


class Retail(unittest.TestCase):
    def setUp(self):
        self.folder = TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.path = Path(self.folder.name)/"orders"
        self.demo = Demo(self.path)
        self.shop = self.demo.shop
        self.vendor = self.demo.supplier

    def offer(self, cat="tg"):
        return next(o for o in self.shop.listing() if o["category"]==cat)

    def quote(self, uid=17, cat="tg", fields=None, item=None, key=None):
        o = item or self.offer(cat)
        defaults = {"tg":{"username":"@demo_user"},"pubg":{"player_id":"12345678"},
                    "ml":{"user_id":"12345678","zone_id":"0012"},
                    "gi":{"uid":"123456789","server":"Asia"}}
        return self.shop.quote(uid, o["id"], o["version"], defaults[cat] if fields is None else fields,
                               key or secrets.token_hex(16))

    def paid(self, uid=17, cat="tg"):
        row = self.quote(uid,cat)
        self.demo.pay(uid, row["id"])
        return row["id"]

    def supplier_query(self, sql, params=()):
        with transaction(self.vendor.path) as db:
            r = db.execute(sql,params).fetchone()
            return r[0] if r else None

    def scalar(self, sql, params=()):
        with transaction(self.path) as db:
            r = db.execute(sql,params).fetchone()
            return r[0] if r else None

    def status(self, oid):
        return self.scalar("SELECT state FROM orders WHERE id=?", (oid,))

    def fast(self):
        self.supplier_query("UPDATE issued SET created=created-10")
        self.demo.tick()

    def simulate(self, uid, oid, mode="normal"):
        self.vendor.mode=mode
        self.shop.decide(uid,oid,"approve")
        self.demo.tick()

    def test_policy_deny_by_default_and_stock(self):
        self.assertEqual(catalogue(self.shop.api,{}),{})
        s = self.vendor.inventory["test-ml"]["skus"][0]
        self.assertIn(s["sku_id"],catalogue(self.shop.api,self.vendor.registry))
        for k,v in [("stock",0),("in_stock",False),("name","unknown"),("fields",[]),
                    ("fields",[{"key":"password"}]),("price_usd","0")]:
            with patch.dict(s, {k:v}):
                self.assertNotIn(s["sku_id"],catalogue(self.shop.api,self.vendor.registry))
        self.vendor.stars["available"]=False
        self.vendor.premium[0]["available"]=False
        self.assertEqual(len([i for i in self.shop.listing() if i["category"]=="tg"]),2)
        self.vendor.active=False
        with self.assertRaises(Problem): self.shop.listing()

    def test_fields_and_missing_nick(self):
        for cat,data in [("pubg",{"player_id":"-1"}), ("tg",{"username":"@a"}),
                         ("tg",{"username":"@valid","password":"1"}),
                         ("ml",{"user_id":"12345678"}), ("tg",{"username":"invalid"}),
                         ("gi",{"uid":"123456789","server":"Unlisted"}),("pubg",{"player_id":"0000000"})]:
            with self.assertRaises(Problem): self.quote(cat=cat,fields=data)
        self.vendor.nick=""
        with patch.object(self.shop.api,"request",side_effect=lambda method,path,data=None:
                          {"status":"valid","name":None} if method=="POST" else self.vendor(method,path,data)):
            with self.assertRaises(Problem): self.quote()
        self.assertEqual(self.shop.orders(17),[])

    def test_exact_contract_for_all_categories(self):
        with patch.object(self.shop.api,"request",wraps=self.vendor) as req:
            for cat in ("tg","pubg","ml","gi"):
                oid=self.paid(cat=cat)
                self.simulate(ADMIN,oid)
                self.fast()
                self.assertEqual(self.status(oid),"DELIVERED")
            sent=[c.args for c in req.call_args_list if c.args[0]=="POST" and c.args[1].endswith("/orders")]
            checks=[c.args[2] for c in req.call_args_list if c.args[1].endswith("/check")]
            self.assertIn({"player_id":"12345678","server_id":"0012"},checks)
            self.assertIn({"player_id":"123456789","server_id":"Asia"},checks)
            self.assertEqual(len(sent),4)
            self.assertTrue(all(isinstance(b["max_price"],str) for _,_,b in sent))
            self.assertEqual(sent[0][1],"/merchant/v2/telegram/orders")
            self.assertEqual(sent[0][2]["stars"],50)
            self.assertEqual(sent[2][2]["fields"],{"user_id":"12345678","zone_id":"0012"})
            self.assertEqual(sent[3][1],"/merchant/v2/topups/orders")
            premium=catalogue(self.shop.api,self.vendor.registry)["premium-3"]
            _,payload=self.shop.api.purchase_intent(premium,{"username":"@tester"},"t")
            self.assertEqual(payload,dict(order_id="t",premium_months=3,username="@tester",max_price="8.50"))

    def test_fee_rounding(self):
        for c in ("0.0001","0.23","4.4755","18.039"):
            cost=D(c)
            p=self.shop.pricing
            self.assertGreaterEqual(p.net(p.price(cost)),cost+p.gross(p.price(cost))*p.margin)
            self.assertLess(p.net(p.price(cost)-1),cost+p.gross(p.price(cost)-1)*p.margin)
        with self.assertRaises(Problem):
            Pricing(D("1"),D("1"),D("0"),D("0")).price(D("1"))

    def test_buyer_isolation_and_admin_only(self):
        oid=self.paid()
        self.assertEqual(self.shop.orders(18),[])
        for fn in (lambda:self.shop.dashboard(17),lambda:self.shop.decide(17,oid,"approve"),
                   lambda:self.demo.pay(19,oid),lambda:self.demo.update(callback_query={
                       "from":{"id":19},"data":"approve:"+oid,"id":"no"})):
            with self.assertRaises(Problem): fn()
        self.assertNotIn("@demo_user",json.dumps(self.shop.dashboard(ADMIN)))
        self.assertNotIn("test_"+oid,json.dumps(self.shop.orders(17)))
        self.assertEqual(self.status(oid),"WAIT_ADMIN")
        self.assertEqual(self.supplier_query("SELECT COUNT(*) FROM issued"),0)

    def test_double_checkout_and_confirmation(self):
        with ThreadPoolExecutor(6) as pool:
            quotes=list(pool.map(lambda _: self.quote(key="b"*32),range(8)))
            self.assertEqual(len({q["id"] for q in quotes}),1)
            oid=quotes[0]["id"]
            self.demo.pay(17,oid)
            list(pool.map(lambda _: self.shop.decide(ADMIN,oid,"approve"),range(10)))
            list(pool.map(lambda _: self.shop._dispatch(oid),range(8)))
        self.assertEqual(self.supplier_query("SELECT count(*) FROM issued"),1)
        self.assertEqual(self.scalar("SELECT count(*) FROM payments"),1)
        self.assertEqual(self.scalar("SELECT count(*) FROM audit WHERE message='Передача поставщику'"),1)
        self.assertEqual(self.shop.dashboard(ADMIN)["orders"][0]["actual"],None)
        self.fast()
        self.assertGreater(D(self.shop.dashboard(ADMIN)["orders"][0]["actual"]),0)

    def test_concurrent_two_buyers_one_balance(self):
        self.supplier_query("UPDATE funds SET usd='0.40'")
        ids=[self.quote(uid=n)["id"] for n in (13,14)]
        def attempt(i):
            try: return self.demo.pay(13+i,ids[i])
            except Problem: return False
        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(sum(pool.map(attempt,[0,1])),1)
        self.assertTrue(self.shop.dashboard(ADMIN)["low"])
        self.assertFalse(self.offer()["available"])
        with self.assertRaises(Problem): self.quote()
        for oid in ids: self.shop.decide(ADMIN,oid,"approve")
        self.demo.tick()
        self.assertEqual(self.supplier_query("SELECT count(*) FROM issued"),1)
        self.assertEqual(D(self.shop.dashboard(ADMIN)["balance"]),D("0"))

    def test_price_changes(self):
        item=self.offer()
        row=self.quote()
        self.vendor.stars["unit_price_usd"]="0.009"
        with self.assertRaises(Problem): self.quote(item=item)
        with self.assertRaises(Problem): self.demo.pay(17,row["id"])
        self.assertNotEqual(item["xtr"],self.offer()["xtr"])
        self.assertEqual(self.scalar("SELECT COUNT(*) FROM payments"),0)
        oid=self.paid()
        self.vendor.stars["unit_price_usd"]="0.010"
        self.simulate(ADMIN,oid)
        self.assertEqual(self.status(oid),"REFUNDED")
        self.assertEqual(self.supplier_query("SELECT COUNT(*) FROM issued"),0)

    def test_changed_recipient_and_balance_after_reserve(self):
        oid=self.paid()
        self.vendor.nick="SomeoneElse"
        self.simulate(ADMIN,oid)
        self.assertEqual(self.status(oid),"REFUNDED")
        oid=self.paid()
        self.shop.decide(ADMIN,oid,"approve")
        self.supplier_query("UPDATE funds SET usd='0.01'")
        self.demo.tick()
        self.assertEqual(self.status(oid),"REFUNDED")
        self.assertEqual(self.supplier_query("SELECT COUNT(*) FROM issued"),0)


    def test_precheckout_strict_and_price_race(self):
        row=self.quote()
        oid=row["id"]
        inv=self.shop.invoice(17,oid)
        self.assertEqual(inv["provider_token"],"")
        self.assertEqual(len(inv["prices"]),1)
        payload={"from":{"id":17},"invoice_payload":oid,"currency":"XTR",
                 "total_amount":row["xtr"],"id":"one"}
        for diff in ({"currency":"UZS"},{"total_amount":1},{"from":{"id":25}}):
            self.assertFalse(self.demo.update(pre_checkout_query={**payload,**diff}))
        self.vendor.stars["unit_price_usd"]="0.0080001"
        self.assertFalse(self.demo.update(pre_checkout_query=payload))
        self.assertEqual(self.status(oid),"EXPIRED")

    def test_telegram_verified_payment_replay(self):
        oid=self.paid()
        tg={"x-telegram-bot-api-secret-token":self.shop.tg_secret}
        payment={"currency":"XTR","total_amount":self.offer()["xtr"],
                 "invoice_payload":oid,"telegram_payment_charge_id":"test_"+oid}
        msg={"from":{"id":17},"successful_payment":payment}
        raw=json.dumps({"update_id":-1,"message":msg}).encode()
        with self.assertRaises(Problem): self.shop.telegram({},raw)
        self.shop.telegram(tg,raw)
        self.assertEqual(self.shop.telegram(tg,raw),"duplicate")
        self.demo.update(message=msg)
        self.assertEqual(self.scalar("SELECT COUNT(*) FROM payments"),1)
        self.assertEqual(self.scalar("SELECT count(*) FROM audit WHERE message='Оплачено'"),1)
        payment["telegram_payment_charge_id"]="another"
        self.demo.update(message=msg)
        self.demo.tick()
        self.assertEqual(self.supplier_query("SELECT COUNT(*) FROM refunds"),1)
        self.assertEqual(self.status(oid),"WAIT_ADMIN")
        self.assertEqual(self.scalar("SELECT count(*) FROM outbox WHERE args LIKE '%callback_data%'"),1)
        self.assertEqual(self.scalar("SELECT count(*) FROM outbox WHERE method='sendMessage' AND args LIKE '%\"chat_id\": 17,%'"),1)

    def test_telegram_mismatched_payment_not_approved(self):
        o=self.quote()
        self.demo.update(message={"from":{"id":17},"successful_payment":{
            "currency":"XTR","total_amount":99,"invoice_payload":o["id"],
            "telegram_payment_charge_id":"bad"}})
        self.shop.decide(ADMIN,o["id"],"approve")
        self.demo.tick()
        self.assertEqual(self.status(o["id"]),"WAIT_PAYMENT")
        self.assertEqual(self.supplier_query("SELECT COUNT(*) FROM issued"),0)
        self.assertEqual(self.supplier_query("SELECT COUNT(*) FROM refunds"),1)

    def test_reject_callback_once(self):
        oid=self.paid()
        cb={"from":{"id":ADMIN},"data":"reject:"+oid,"id":"t"}
        self.demo.update(callback_query=cb)
        self.demo.update(callback_query=cb)
        self.shop.decide(ADMIN,oid,"approve")
        self.demo.tick()
        self.assertEqual(self.status(oid),"REFUNDED")
        self.assertEqual(self.supplier_query("SELECT COUNT(*) FROM issued"),0)
        self.assertEqual(self.scalar("SELECT COUNT(*) FROM outbox WHERE method='refundStarPayment'"),1)
        self.assertEqual(self.shop.dashboard(ADMIN)["refunds"],self.offer()["xtr"])

    def test_timeout_and_restart_is_get_only(self):
        oid=self.paid()
        self.simulate(ADMIN,oid,"timeout")
        self.assertEqual(self.status(oid),"PROCESSING")
        self.supplier_query("UPDATE issued SET created=created-10")
        new=Demo(self.path)
        with patch.object(new.shop.api,"submit",side_effect=AssertionError) as submit:
            new.shop.decide(ADMIN,oid,"approve")
            new.tick()
            submit.assert_not_called()
        self.assertEqual(new.shop.orders(17)[0]["state"],"DELIVERED")
        self.assertEqual(self.supplier_query("SELECT COUNT(*) FROM issued"),1)
        self.assertEqual(self.supplier_query("SELECT COUNT(*) FROM refunds"),0)

    def test_unknown_submission_never_reorder(self):
        oid=self.paid()
        with patch.object(self.shop.api,"submit",side_effect=Uncertain()) as buy:
            self.simulate(ADMIN,oid)
            self.demo.tick()
            self.shop.decide(ADMIN,oid,"approve")
            self.demo.tick()
            self.assertEqual(buy.call_count,1)
        self.assertEqual(self.status(oid),"PROCESSING")
        self.assertEqual(self.supplier_query("SELECT COUNT(*) FROM refunds"),0)
        self.assertLess(D(self.shop.dashboard(ADMIN)["free"]), D("40.00"))

    def test_pending_partial_and_unknown(self):
        oid=self.paid()
        self.simulate(ADMIN,oid,"pending")
        self.fast()
        result=self.shop.api.status(oid)
        for state,reason,returned in [("failed","order_failed","0.01"),
                ("fulfilling","fulfillment_delayed","0"),("future",None,"0"),
                ("failed","unknown","0.40"),("delivered","fulfillment_failed","0")]:
            payload={**result,"status":state,"failure_reason":reason,"refunded_usd":returned}
            with patch.object(self.shop.api,"status",return_value=payload):
                self.demo.tick()
                self.assertEqual(self.status(oid),"CHECK_REFUND")
                self.assertEqual(self.supplier_query("SELECT count(*) FROM refunds"),0)

    def test_supplier_refund_then_buyer(self):
        oid=self.paid(cat="ml")
        self.simulate(ADMIN,oid,"refund")
        self.assertEqual(self.status(oid),"CHECK_REFUND")
        self.assertEqual(self.supplier_query("SELECT count(*) FROM refunds"),0)
        self.fast()
        self.demo.tick()
        self.assertEqual(self.supplier_query("SELECT returned FROM issued"),1)
        self.assertEqual(self.status(oid),"REFUNDED")
        self.assertEqual(D(self.shop.dashboard(ADMIN)["balance"]),D(40))
        self.assertEqual(self.scalar("SELECT count(*) FROM outbox WHERE method='refundStarPayment'"),1)
        self.assertEqual(self.supplier_query("SELECT count(*) FROM refunds"),1)
        self.assertEqual(self.shop.dashboard(ADMIN)["orders"][0]["actual"],"0.00")

    def test_refund_timeout_no_false_success(self):
        oid=self.paid()
        self.shop.decide(ADMIN,oid,"reject")
        self.shop.bot=lambda method,args: method!="refundStarPayment"
        self.demo.tick()
        self.demo.tick()
        self.assertEqual(self.status(oid),"REFUNDING")
        self.assertEqual(self.scalar("SELECT count(*) FROM outbox WHERE status='review'"),1)
        self.assertEqual(self.shop.dashboard(ADMIN)["refunds"],0)

    def signed_hook(self, raw, seconds=0, delivery="demo", event="order.status_changed"):
        ts=str(int(time.time())+seconds)
        check=f"{ts}\n{delivery}\n{event}\n"+hashlib.sha256(raw).hexdigest()
        return {"X-Yupay-Delivery":delivery,"X-Yupay-Event":event,"X-Yupay-Timestamp":ts,
                "X-Yupay-Key-Signature":"expired-key, "+digest(self.shop.yp_key.encode(),check).hex()}

    def test_yupay_raw_body_replay_and_reconciliation(self):
        oid=self.paid()
        self.simulate(ADMIN,oid)
        raw=json.dumps({"merchant_order_id":oid,"order_id":"test-"+oid,
                        "status":"delivered","at":"2026-01-01T00:00:00Z"}).encode()
        h=self.signed_hook(raw)
        for headers,b in ((h,raw+b" "), (self.signed_hook(raw,-301),raw),
                          ({**h,"X-Yupay-Delivery":"altered"},raw), ({},raw)):
            with self.assertRaises(Problem): self.shop.yupay(headers,b)
        self.shop.yupay(h,raw)
        self.assertEqual(self.status(oid),"PROCESSING")
        self.assertEqual(self.shop.yupay(h,raw),"duplicate")
        self.supplier_query("UPDATE issued SET created=created-10")
        self.shop.yupay(self.signed_hook(raw,delivery="d2"),raw)
        self.assertEqual(self.status(oid),"DELIVERED")
        self.assertEqual(self.scalar("SELECT count(*) FROM events WHERE source='yupay'"),2)

    def test_frozen_no_dispatch(self):
        oid=self.paid()
        self.vendor.active=False
        self.simulate(ADMIN,oid)
        self.assertEqual(self.status(oid),"WAIT_ADMIN")
        self.assertEqual(self.supplier_query("SELECT COUNT(*) FROM issued"),0)
        self.assertTrue(self.shop.dashboard(ADMIN)["low"])

    def test_no_charges_when_validation_fails_after_approval(self):
        oid=self.paid()
        self.shop.decide(ADMIN,oid,"approve")
        self.vendor.valid=False
        self.demo.tick()
        self.assertEqual(self.status(oid),"REFUNDED")
        self.assertEqual(self.supplier_query("SELECT count(*) FROM issued"),0)


    def test_voucher_contract_and_visibility(self):
        item=self.offer("rb")
        with self.assertRaises(Problem):
            self.quote(cat="rb",fields={"region":"wrong"})
        with self.assertRaises(Problem):
            self.quote(cat="rb",fields={"region":item["group"],"username":"@nofields"})
        with patch.object(self.shop.api,"request",wraps=self.vendor) as req:
            o=self.quote(cat="rb",fields={"region":item["group"]})
            oid=o["id"]
            with self.assertRaises(Problem): self.shop.reveal(17,oid)
            self.demo.pay(17,oid)
            self.simulate(ADMIN,oid,"timeout")
            with self.assertRaises(Problem): self.shop.reveal(17,oid)
            self.fast()
            self.assertEqual(self.status(oid),"DELIVERED")
            for uid in (18,ADMIN):
                with self.assertRaises(Problem): self.shop.reveal(uid,oid)
            codes=self.shop.reveal(17,oid)["codes"]
            submitted=[c.args for c in req.call_args_list if c.args[0]=="POST"]
            self.assertEqual(submitted,[("POST","/merchant/v2/vouchers/orders",
                {"order_id":oid,"max_price":"0.97","sku_id":item["id"]})])
        self.assertTrue(codes[0].startswith("DEMO-NOT-VALID"))
        self.assertNotIn(codes[0],json.dumps(self.shop.orders(17)))
        self.assertNotIn(codes[0],json.dumps(self.shop.dashboard(ADMIN)))
        self.assertNotIn(codes[0].encode(),self.path.read_bytes())
        self.assertEqual(self.supplier_query("SELECT COUNT(*) FROM issued"),1)

    def test_missing_voucher_code_and_multiple(self):
        item=self.offer("rb")
        o=self.quote(cat="rb",fields={"region":item["group"]})
        self.demo.pay(17,o["id"])
        self.simulate(ADMIN,o["id"])
        self.supplier_query("UPDATE issued SET created=created-12")
        original=self.shop.api.status(o["id"])
        with patch.object(self.shop.api,"status",return_value={**original,"delivery":None}):
            self.demo.tick()
            self.assertEqual(self.status(o["id"]),"PROCESSING")
        two={**original,"delivery":{"artifact_kind":"voucher_code","artifact":{"codes":["A","B"]}}}
        with patch.object(self.shop.api,"status",return_value=two):
            self.demo.tick()
            self.assertEqual(self.shop.reveal(17,o["id"])["codes"],["A","B"])

    def test_voucher_approval_region_and_denomination(self):
        item=self.offer("rb")
        sku=item["id"]
        rule=self.vendor.registry["vouchers"]["test-rb-global"]
        for changes in ({"resale_verified":False},{"region":"UK"},{"denominations":{sku:"changed"}}):
            with patch.dict(rule,changes):
                self.assertNotIn(sku,[o["id"] for o in self.shop.listing()])

    def test_price_ceiling_and_stale_proposal(self):
        offer=self.offer()
        key=offer["id"]
        self.vendor.registry["ceilings"][key]="1"
        self.assertNotIn(key,[o["id"] for o in self.shop.listing()])
        with self.assertRaises(Problem): self.quote(item=offer)
        del self.vendor.registry["ceilings"][key]
        self.assertNotIn(key,[o["id"] for o in self.shop.listing()])

    def test_reference_net_margin_and_zero_funds(self):
        from retail.audit import forecast
        self.vendor.stars["unit_price_usd"]="0.015660"
        offers=catalogue(self.shop.api,self.vendor.registry)
        self.assertEqual(offers["stars-100"].cost,D("1.57"))
        self.supplier_query("UPDATE funds SET usd='0.00'")
        item=next(o for o in self.shop.listing() if o["id"]=="stars-100")
        self.assertFalse(item["available"])
        with self.assertRaises(Problem): self.quote(item=item)
        # Pure sensitivity check. No fees, no spread; unit factors cancel.
        p=Pricing(D("0.013"),D(0),D(0),deposit_uzs_per_usd=D(1),
                  payout_uzs_per_usd=D(1),buyer_uzs_per_xtr=D(1))
        result=forecast(D("1.57"),"131",p)
        self.assertEqual(result[0],132)
        self.assertEqual(result[-1],"скрыть")
        self.assertGreaterEqual(result[3],D(".08"))
        self.assertLess((p.net(131)-D("1.57"))/p.gross(131),D(".08"))

    def test_read_only_audit_csv(self):
        from retail.audit import read_inventory, export, main, rates
        import io
        with patch.object(self.shop.api,"request",wraps=self.vendor) as req:
            self.assertIn("vouchers",read_inventory(self.shop.api))
            stream=io.StringIO()
            export(self.shop.api,self.vendor.registry,self.shop.pricing,stream)
            self.assertIn("Карта",stream.getvalue())
            self.assertEqual(len(stream.getvalue().splitlines()),len(self.shop.listing())+1)
            self.assertTrue(all(c.args[0]=="GET" for c in req.call_args_list))
        with self.assertRaises(KeyError): rates({})
        dest=Path(self.folder.name)/"out.json"
        with patch("retail.audit.ReadOnlyYuPay",return_value=self.vendor), patch(
              "sys.argv",["audit","--read-only","--output",str(dest),"--section","vouchers","--brand","test-rb-global"]):
            main()
            data=json.loads(dest.read_text("utf-8-sig"))
            self.assertEqual(len(data["selected"]),2)
            self.assertNotIn("delivery",dest.read_text("utf-8-sig"))
            with self.assertRaises(SystemExit): main()

    def test_precheck_requires_issued_invoice(self):
        row=self.quote()
        q={"id":"fake","from":{"id":17},"invoice_payload":row["id"],"currency":"XTR","total_amount":row["xtr"]}
        self.assertFalse(self.demo.update(pre_checkout_query=q))

    def test_low_balance_alert_is_deduplicated(self):
        self.supplier_query("UPDATE funds SET usd='0.01'")
        self.demo.tick()
        self.demo.tick()
        self.assertEqual(self.scalar("SELECT count(*) FROM audit WHERE message LIKE 'Низкий остаток%'"),1)

    def test_runtime_signed_user_not_body_uid(self):
        from retail.integration import Runtime
        r=Runtime(self.shop,"test")
        def headers(uid):
            return {"Authorization":"tma "+Auth().signed(uid,int(time.time()))}
        with self.assertRaises(Problem): r.dispatch("orders",{},{"uid":ADMIN})
        with self.assertRaises(Problem): r.dispatch("admin",headers(17),{"uid":ADMIN})
        self.assertEqual(r.dispatch("admin",headers(ADMIN),{})["orders"],[])
        with self.assertRaises(Problem): r.dispatch("pay",headers(17),{"id":"1","paid":True})
        self.assertFalse(r.belongs({"callback_query":{"data":"legacy"}}))
        self.assertTrue(r.belongs({"callback_query":{"data":"approve:s27-1234"}}))
        with self.assertRaises(Problem): r.dispatch("invoice",headers(17),{"id":"1","amount":5})



if __name__=="__main__":
    unittest.main()
