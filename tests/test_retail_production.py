import unittest
from datetime import datetime,timezone,timedelta
from retail.production import reviewed,inspect_config
from retail.providers import Problem
class TestProduction(unittest.TestCase):
    def test_default_off(self):
        self.assertIsNone(inspect_config({}))
        self.assertIsNone(inspect_config({"S27_LIVE_ENABLED":"0","YUPAY_API_KEY":"ypk_demo"}))
    def test_fail_without_secret_or_review(self):
        with self.assertRaises(Problem):inspect_config({"S27_LIVE_ENABLED":"1"})
        now=datetime.now(timezone.utc)
        data={"authorized":True,"reviewed_for_region_and_age":True,"payment_allowed":True,
              "valid_until":(now+timedelta(hours=1)).isoformat(),"ceilings":{"sku":"1000"}}
        self.assertTrue(reviewed(data,now))
        self.assertFalse(reviewed(data,now+timedelta(hours=2)))
        data["payment_allowed"]=False
        self.assertFalse(reviewed(data,now))
