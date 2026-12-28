"""Disposable local PostgreSQL and simulated YuPay only."""
import tempfile
import unittest
from decimal import Decimal as D
from pathlib import Path
from unittest.mock import Mock
import psycopg
from wallet_pg import cluster
from test_wallet import fixture
from retail.direct_checkout import DirectWallet, payment_url, reference
from retail.providers import Problem


class CheckoutTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg=cluster(); cls.ledger=cls.pg.__enter__(); cls.addClassCleanup(cls.pg.__exit__,None,None,None)
        with psycopg.connect(cls.ledger.dsn) as c:
            c.execute((Path(__file__).resolve().parents[1]/'retail/direct_checkout.sql').read_text())

    def setUp(self):
        tmp=tempfile.TemporaryDirectory(); self.addCleanup(tmp.cleanup)
        with psycopg.connect(self.ledger.dsn) as c:
            c.execute('TRUNCATE stars_retail.w_customers,stars_retail.w_audit,stars_retail.events CASCADE')
        w,s=fixture(self.ledger,tmp.name); self.s=s
        self.w=DirectWallet(self.ledger,s,w.registry,w.owner,w.rate,w.margin,w.fee,w.fixed,low=w.low,permitted=lambda:True)
        self.uid=101; self.w.account(self.uid)
        self.names={'tg':{'username':'test_buyer'},'pubg':{'player_id':'12345678'},'ml':{'user_id':'128888','zone_id':'999'},'gi':{'uid':'991234567','server':'Asia'},'rb':{'region':'Global · тест'}}
        self.items=self.w.listing()

    def quote(self,cats):
        rev=self.w.account(self.uid)['cart']['rev']
        for cat in cats:
            o=next(x for x in self.items if x['category']==cat)
            rev=self.w.edit(self.uid,rev,'add',sku=o['sku'],version=o['version'],fields=self.names[cat])['cart']['rev']
        q=self.w.checkout(self.uid,rev)
        self.assertEqual(q,self.w.checkout(self.uid,rev))
        return q

    def test_all_five_categories_and_idempotency(self):
        q=self.quote(self.names)
        out=self.w.submit_direct(self.uid,q['id'],'XOLIS-00921')
        self.assertEqual(out,self.w.submit_direct(self.uid,q['id'],'XOLIS00921'))
        self.assertEqual(self.w.history(self.uid)['orders'],[])
        self.assertEqual(self.w.history(self.uid)['balance'],0)
        with self.assertRaises(Problem):self.w.decide(342,q['id'],True)
        self.assertEqual(self.w.decide(self.w.owner,q['id'],True),'credited')
        self.assertEqual(self.w.decide(self.w.owner,q['id'],True),'credited')
        h=self.w.history(self.uid)
        self.assertEqual(len(h['orders']),5)
        self.assertEqual(h['balance'],0)
        self.assertEqual(sum(o['price'] for o in h['orders']),q['amount'])
        self.assertEqual(h['direct_orders'][0]['state'],'approved')
        self.assertEqual(len(h['operations']),2)

    def test_receipt_dedup_and_rejection(self):
        q=self.quote(['pubg']); self.w.submit_direct(self.uid,q['id'],'XOLIS-00521')
        self.w.account(102)
        with self.assertRaises(Problem):self.w.submit_direct(102,q['id'],'XOLIS-00521')
        with self.assertRaises(Problem):self.w.submit_direct(self.uid,q['id'],'XOLIS-99999')
        self.assertEqual(self.w.decide(self.w.owner,q['id'],False),'rejected')
        self.assertEqual(self.w.decide(self.w.owner,q['id'],True),'rejected')
        self.assertEqual(self.w.history(self.uid)['orders'],[])
        self.assertEqual(self.w.history(self.uid)['balance'],0)

    def test_ordinary_topup_disabled(self):
        with self.assertRaises(Problem):self.w.request(self.uid,50_000,'xolis0082','a'*32)

class InputTests(unittest.TestCase):
    def test_reference(self):
        self.assertEqual(reference('Xolis-12345'),'XOLIS12345')
        for x in ('1234567890123456','<a href=x>','x',None):
            with self.assertRaises(Problem):reference(x)
    def test_payment_link(self):
        self.assertEqual(payment_url('https://example.com/pay','example.com'),'https://example.com/pay')
        for x in ('http://example.com/pay','https://example.com.evil/pay','https://username@example.com/pay','https://example.com:99/pay'):
            with self.assertRaises(Problem):payment_url(x,'example.com')

if __name__=='__main__':unittest.main()

class DirectHttpTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from aiohttp import web
        from aiohttp.test_utils import TestServer,TestClient
        from retail.direct_site import DirectWebWallet
        from retail.wallet_http import BrowserAuth
        from contextlib import ExitStack
        stack=ExitStack(); self.addCleanup(stack.close)
        ledger=stack.enter_context(cluster())
        with psycopg.connect(ledger.dsn) as c:
            c.execute((Path(__file__).resolve().parents[1]/'retail/direct_checkout.sql').read_text())
        w,s=fixture(ledger,stack.enter_context(tempfile.TemporaryDirectory()))
        self.w=DirectWallet(ledger,s,w.registry,w.owner,w.rate,w.margin,w.fee,w.fixed,low=w.low,permitted=lambda:True)
        self.origin='https://example.org'; auth=BrowserAuth(self.w,self.origin,'123','demo')
        server=DirectWebWallet(self.w,self.origin,auth,'fake',instructions={'ru':'Xolis','payment_url':'https://example.org/pay/merchant'})
        app=web.Application();server.install(app)
        self.client=TestClient(TestServer(app));await self.client.start_server();self.addAsyncCleanup(self.client.close)
        self.headers={'Host':'example.org','Origin':self.origin,'X-Shop':'web','Cookie':'__Host-mirohodec='+auth.issue(1001)}
    async def test_direct_checkout_auth(self):
        headers=self.headers
        res=await self.client.get('/uzs/',headers=headers)
        self.assertEqual(res.status,200); page=await res.text();self.assertIn('data-direct="true"',page);self.assertNotIn('wallet-preview.js',page)
        res=await self.client.post('/uzs/api/account',json={'lang':'ru'},headers=headers);self.assertEqual(res.status,200)
        state=await res.json();self.assertTrue(state['direct']);self.assertEqual(state['uid'],1001)
        res=await self.client.post('/uzs/api/direct-status',json={'id':'nonexistent'},headers=headers);self.assertEqual(res.status,404)
        res=await self.client.post('/uzs/api/direct-submit',json={'id':'nonexistent','reference':'XOLIS00301'},headers={**headers,'Origin':'https://elsewhere.test'});self.assertEqual(res.status,403)
        res=await self.client.post('/uzs/api/direct-submit',json={'id':'nonexistent','reference':'XOLIS00301'},headers={**headers,'Cookie':''});self.assertEqual(res.status,401)
