import unittest
from retail.diagnostics import provider_check, run_preflight

class TestPreflight(unittest.TestCase):
    def test_disabled_by_default_and_live(self):
        def not_called(_):
            raise AssertionError("must not run")
        for env in ({}, {"S27_PREFLIGHT": "1", "S27_LIVE_ENABLED": "1"}):
            self.assertIsNone(run_preflight(env, db_check=not_called, yu_check=not_called))

    def test_no_write_requests(self):
        seen = []
        def make_transport(key, *, allow_orders):
            self.assertFalse(allow_orders)
            def request(method, path):
                seen.append((method, path))
                return {
                    "/merchant/v2/me": {"status":"active"},
                    "/merchant/v2/telegram":{"premium":[], "stars":{}},
                    "/merchant/v2/topups":{"brands":[]},
                    "/merchant/v2/vouchers":{"brands":[]},
                }[path]
            return request
        self.assertTrue(provider_check("dummy",make_transport))
        self.assertTrue(all(method=="GET" for method,path in seen))

    def test_no_secret_logging(self):
        def fail(s):
            raise ValueError(s)
        with self.assertLogs("retail.diagnostics",level="INFO") as log:
            result=run_preflight({"S27_PREFLIGHT":"1","S27_DATABASE_URL":"dummy-db-secret",
                                   "YUPAY_API_KEY":"dummy-api-secret"},
                                 db_check=fail,yu_check=lambda s: True)
        self.assertEqual(result,{"database":"failed","yupay":"ok"})
        self.assertNotIn("dummy-", " ".join(log.output))
