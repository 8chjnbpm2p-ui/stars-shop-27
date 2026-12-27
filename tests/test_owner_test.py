"""No bank, supplier, database, real bot, or real payment is accessed by these tests."""
import hashlib
import hmac
import json
import time
import unittest
from urllib.parse import urlencode
from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer
from retail.mini import install_owner_test

TOKEN = "unit-test-token"
OWNER = 123

def signed(uid, age=0):
    data = {"auth_date": str(int(time.time()) - age), "user": json.dumps({"id": uid})}
    check = "\n".join(f"{k}={data[k]}" for k in sorted(data))
    key = hmac.digest(b"WebAppData", TOKEN.encode(), "sha256")
    data["hash"] = hmac.digest(key, check.encode(), "sha256").hex()
    return urlencode(data)

class OwnerTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        app = web.Application()
        install_owner_test(app, TOKEN, str(OWNER))
        self.client = TestClient(TestServer(app))
        await self.client.start_server()

    async def asyncTearDown(self):
        await self.client.close()

    async def request(self, raw="", method="GET"):
        return await self.client.request(method, "/api/retail/owner-test",
            headers={"X-Telegram-Init-Data": raw})

    async def test_valid_owner_constant_seed(self):
        for _ in range(2):
            response = await self.request(signed(OWNER))
            self.assertEqual(response.status, 200)
            self.assertEqual(await response.json(),
                {"mode":"simulation","test_balance":1000000,"currency":"UZS"})
            self.assertEqual(response.headers["Cache-Control"], "private, no-store")

    async def test_non_owner_stale_and_forged_rejected(self):
        for raw in ("", signed(456), signed(OWNER, 301), signed(OWNER) + "0"):
            response = await self.request(raw)
            self.assertEqual(response.status, 403)
            self.assertNotIn("test_balance", await response.json())

    async def test_post_not_supported(self):
        response = await self.request(signed(OWNER), "POST")
        self.assertEqual(response.status, 405)
