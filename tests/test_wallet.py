import unittest
import tempfile
import time
import json
import secrets
import threading
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal as D
from pathlib import Path
import psycopg
from wallet_pg import cluster
from retail.wallet import Wallet, token
from retail.simulator import DemoSupplier, transaction
from retail.providers import Problem, Uncertain, yupay_signature
from retail.engine import held


def fixture(ledger,directory,owner=770001):
    supplier=DemoSupplier(str(Path(directory)/"mock"))
    supplier.registry["retail_uzs"]={}
    from retail.providers import YuPay
    from retail.catalog import catalogue
    for sku,offer in catalogue(YuPay(supplier),supplier.registry).items():
        supplier.registry["retail_uzs"][sku]=int(offer.cost*16000)
    w=Wallet(ledger,supplier,supplier.registry,owner,D(13000),D(".08"),D(".02"),D(0),
             low=D(5),permitted=lambda: True)
    return w,supplier


class WalletTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg=cluster()
        cls.ledger=cls.pg.__enter__()
        cls.addClassCleanup(cls.pg.__exit__,None,None,None)

    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        # Isolate test cases inside the disposable cluster, never an external DSN.
        with psycopg.connect(self.ledger.dsn) as c:
            c.execute("TRUNCATE stars_retail.w_customers,stars_retail.w_audit,stars_retail.events CASCADE")
        self.w,self.s=fixture(self.ledger,tmp.name)
        self.u,self.a=101,self.w.owner
        self.w.account(self.u)
        self.items=self.w.listing()
        self.names={"tg":{"username":"test_buyer"},"pubg":{"player_id":"12345678"},
          "ml":{"user_id":"128888","zone_id":"999"},"gi":{"uid":"991234567","server":"Asia"},
          "rb":{"region":"Global · тест"}}

    def fund(self,u=101,amount=900000):
        self.w.account(u)
        ref="TR"+secrets.token_hex(8)
        tid=self.w.request(u,amount,ref,token())["id"]
        self.assertEqual(self.w.decide(self.a,tid,True),"credited")

    def item(self,cat):
        return next(x for x in self.items if x["category"]==cat)

    def add(self,cat="tg",u=101):
        o=self.item(cat)
        rev=self.w.history(u)["cart"]["rev"]
        return self.w.edit(u,rev,"add",sku=o["sku"],version=o["version"],fields=self.names[cat])["cart"]["rev"]

    def buy(self,cat="tg",u=101):
        self.w.checkout(u,self.add(cat,u))
        return self.w.history(u)["orders"][0]["id"]

    def old(self):
        with transaction(self.s.path) as db:
            db.execute("UPDATE issued SET created=created-100")

    def race(self, f):
        start=threading.Barrier(2)
        def run(i):
            start.wait()
            try:return f(i)
            except Problem:return "blocked"
        with ThreadPoolExecutor(2) as pool:
            return list(pool.map(run, [0,1]))

    def test_credit_replay_bank_dedup_owner(self):
        a=token()
        first=self.w.request(self.u,45000,"Pay-0921",a)
        self.assertEqual(first,self.w.request(self.u,45000,"Pay-0921",a))
        self.w.account(102)
        second=self.w.request(102,45000,"PAY0921",token())
        with self.assertRaises(Problem): self.w.decide(102,first["id"],True)
        with self.assertRaises(Problem): self.w.dashboard(self.u)
        self.assertEqual(self.race(lambda _: self.w.decide(self.a,first["id"],True)),["credited"]*2)
        with self.assertRaises(Problem): self.w.decide(self.a,second["id"],True)
        self.assertEqual(self.w.decide(self.a,second["id"],False),"rejected")
        self.assertEqual(self.w.decide(self.a,second["id"],True),"rejected")
        self.assertEqual(self.w.history(102)["balance"],0)
        self.assertEqual(self.w.history(self.u)["balance"],45000)
        with self.assertRaises(Problem): self.w.request(self.u,True,"abcdef",token())
        with self.assertRaises(Problem): self.w.request(self.u,32000,"1234567891234567",token())

    def test_cart_five_categories_and_restart(self):
        self.fund()
        for cat in self.names: rev=self.add(cat)
        self.assertEqual(self.race(lambda _: self.w.checkout(self.u,rev)),[dict(id=rev)]*2)
        self.assertEqual(self.w.history(self.u)["cart"]["items"],[])
        self.assertEqual(len(self.w.history(self.u)["orders"]),5)
        self.assertEqual(self.w.history(self.u)["balance"],900000-sum(self.item(c)["price"] for c in self.names))
        self.assertEqual(len(self.w.history(self.u)["operations"]),2)
        for i in range(5):self.w.work()
        self.old()
        for r in self.w.history(self.u)["orders"]:
            self.w.reconcile(r["id"])
            if r["category"]=="rb":
                self.assertTrue(self.w.reveal(self.u,r["id"])["codes"])
                with self.assertRaises(Problem):self.w.reveal(102,r["id"])
        self.assertTrue(self.w.dashboard(self.a)["profit"]>0)
        self.assertTrue(all(o["state"]=="delivered" for o in self.w.history(self.u)["orders"]))
        from copy import copy
        restarted=copy(self.w)
        self.assertEqual(restarted.history(self.u),self.w.history(self.u))
        self.assertNotIn("DEMO-NOT-VALID",json.dumps(self.w.history(self.u)))

    def test_price_nick_fields_stock_and_funds(self):
        rev=self.add("pubg")
        reject=lambda: self.assertRaises(Problem,self.w.checkout,self.u,rev)
        reject()
        self.fund()
        self.s.nick="Changed"
        reject()
        self.s.nick="Orion"
        self.s.mode="empty"
        self.assertFalse(any(x["available"] for x in self.w.listing()))
        reject()
        self.s.mode="normal"
        first=self.s.inventory["test-pubg"]["skus"][0]
        first["price_usd"]="1000.01"
        reject()
        self.assertNotIn(first["sku_id"],[x["sku"] for x in self.w.listing()])
        first["price_usd"]="0.73"
        reject()
        first["in_stock"]=False
        reject()
        self.assertEqual(self.w.history(self.u)["balance"],900000)
        self.names["ml"]["password"]="forbidden"
        with self.assertRaises(Problem): self.add("ml")
        self.s.valid=False
        with self.assertRaises(Problem): self.add("tg")
        with self.assertRaises(Problem): self.w.checkout(102,rev)

    def test_deposit_race(self):
        self.fund()
        self.fund(102)
        with transaction(self.s.path) as db:self.s._funds(db,D("0.40"))
        rev=[self.add(u=u) for u in (101,102)]
        result=self.race(lambda i:self.w.checkout(101+i,rev[i]))
        self.assertEqual(result.count("blocked"),1)
        with self.ledger.transaction() as db: self.assertEqual(held(db),D("0.40"))
        self.assertEqual(sum(self.w.history(u)["balance"] for u in (101,102)),1800000-self.item("tg")["price"])

    def test_timeout_no_resubmission(self):
        self.fund()
        oid=self.buy()
        self.s.mode="timeout"
        sent=[]
        def wire(m,p,d=None):
            if p.endswith("/orders"):sent.append(d)
            return self.s(m,p,d)
        self.w.api.request=wire
        self.race(lambda _:self.w.dispatch(oid))
        self.w.dispatch(oid)
        self.old()
        self.w.reconcile(oid)
        self.assertEqual(len(sent),1)
        self.assertEqual(sent[0]["max_price"],"0.40")
        self.assertEqual(self.w.history(self.u)["orders"][0]["state"],"delivered")

    def test_refund_reconciliation_webhook(self):
        self.fund()
        oid=self.buy("pubg")
        self.s.mode="refund"
        self.w.dispatch(oid)
        self.assertEqual(self.w.history(self.u)["orders"][0]["state"],"review")
        self.assertLess(self.w.history(self.u)["balance"],900000)
        payload=json.dumps({"merchant_order_id":oid,"order_id":"test-"+oid,"status":"delivered"}).encode()
        t=str(int(time.time()))
        ev="order.status_changed"
        sig=yupay_signature("local",t,"evt1",ev,payload)
        headers={"x-yupay-"+k:v for k,v in (("delivery","evt1"),("event",ev),("timestamp",t),("key-signature",sig))}
        with self.assertRaises(Problem): self.w.webhook(headers,payload+b" ","local")
        for _ in range(2): self.w.webhook(headers,payload,"local")
        with self.ledger.transaction() as db:
            self.assertEqual(db.execute("select count(*) from events where source='wallet-yupay'").fetchone()[0],1)
        self.old()
        self.race(lambda _:self.w.reconcile(oid))
        self.w.reconcile(oid)
        self.assertEqual(self.w.history(self.u)["balance"],900000)
        self.assertEqual(len(self.w.history(self.u)["operations"]),3)

    def test_unsent_price_change_compensates_once(self):
        self.fund()
        oid=self.buy()
        self.s.stars["unit_price_usd"]="0.009"
        self.w.dispatch(oid)
        self.w.dispatch(oid)
        self.assertEqual(self.w.history(self.u)["balance"],900000)
        with transaction(self.s.path) as db:self.assertEqual(db.execute("select count(*) from issued").fetchone()[0],0)

    def test_no_forged_entries(self):
        with self.assertRaises(psycopg.Error):
            with self.ledger.transaction() as db:
                db.execute("INSERT INTO w_entries(uid,kind,ref,amount) VALUES(101,'topup','FAKE',5000)")
        with self.assertRaises(psycopg.errors.InsufficientPrivilege):
            with self.ledger.transaction() as db:db.execute("UPDATE w_entries SET amount=500000")

    def test_owner_outbox(self):
        tid=self.w.request(self.u,70000,"TEST-555",token())["id"]
        captured=[]
        def sender(m,d):captured.append(d);return True
        self.w.send_one(sender)
        self.assertEqual(captured[0]["chat_id"],self.a)
        self.assertIn(tid,captured[0]["text"])
        self.assertEqual([b["text"] for b in captured[0]["reply_markup"]["inline_keyboard"][0]],["Зачислить","Отклонить"])
        self.assertFalse(self.w.send_one(sender))

    def test_stock_and_duplicate_checkout(self):
        self.fund()
        first = self.s.inventory["test-pubg"]["skus"][0]
        first["stock"] = 1
        self.add("pubg")
        rev = self.add("pubg")
        with self.assertRaises(Problem):
            self.w.checkout(self.u, rev)
        self.assertEqual(self.w.history(self.u)["balance"], 900000)
        rev = self.w.edit(self.u, rev, "remove", index=1)["cart"]["rev"]
        one = self.w.checkout(self.u, rev)
        self.assertEqual(one, self.w.checkout(self.u, rev))
        self.assertEqual(len(self.w.history(self.u)["orders"]), 1)
        self.assertFalse(next(i for i in self.w.listing() if i["sku"] == first["sku_id"])["available"])
