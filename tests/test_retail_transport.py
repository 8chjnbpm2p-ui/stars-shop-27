import json
import unittest
from retail.yupay_transport import YuPayTransport
from retail.providers import Problem, Uncertain, Declined

class Response:
    def __init__(self,status,body,delay="60"):
        self.status=status;self.body=body;self.delay=delay
    def read(self,n):return json.dumps(self.body).encode()
    def getheader(self,*args):return self.delay
class Factory:
    def __init__(self): self.calls=[];self.response=Response(200,{"status":"active"})
    def __call__(self,host,**kwargs):
        assert host=="api.yupay.uz";return self
    def request(self,method,route,body,headers):
        self.calls.append((method,route,body))
    def getresponse(self):return self.response
    def close(self):pass

class TestTransport(unittest.TestCase):
    def setUp(self):
        self.f=Factory()
        self.body={"order_id":"s27-"+"a"*20,"max_price":"1.57","stars":100,"username":"tester"}
        self.route="/merchant/v2/telegram/orders"
    def test_reads_and_checks_only(self):
        t=YuPayTransport("ypk_demo",connection=self.f)
        self.assertEqual(t("GET","/merchant/v2/me"),{"status":"active"})
        t("POST","/merchant/v2/telegram/check-username",{"username":"tester"})
        with self.assertRaises(Problem):t("POST",self.route,self.body)
        with self.assertRaises(Problem):t("GET","https://elsewhere.invalid/")
        self.assertEqual(len(self.f.calls),2)
    def test_capped_order_mock(self):
        t=YuPayTransport("ypk_demo",allow_orders=True,connection=self.f)
        t("POST",self.route,self.body)
        self.assertEqual(json.loads(self.f.calls[0][2]),self.body)
        with self.assertRaises(Problem):t("POST",self.route,{"order_id":"bad"})
        self.f.response=Response(422,{"code":"price_changed"})
        with self.assertRaises(Declined):t("POST",self.route,self.body)
        self.f.response=Response(500,{"code":"price_changed"})
        with self.assertRaises(Uncertain):t("POST",self.route,self.body)
    def test_rate_limit(self):
        self.f.response=Response(429,{})
        time=[100]
        t=YuPayTransport("ypk_demo",connection=self.f,clock=lambda:time[0])
        with self.assertRaises(Uncertain):t("GET","/merchant/v2/me")
        with self.assertRaises(Uncertain):t("GET","/merchant/v2/me")
        self.assertEqual(len(self.f.calls),1)
        time[0]+=60
        self.f.response=Response(200,{"balance_usd":"0"})
        self.assertEqual(t("GET","/merchant/v2/me"),{"balance_usd":"0"})
