import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from aiohttp import web
from aiohttp.test_utils import AioHTTPTestCase

import bot


class QuotaTests(unittest.TestCase):
    def test_window_and_independent_quotas(self):
        q = bot.ShopQuota()
        for _ in range(6):
            self.assertEqual(q.consume("order", 42, now=0), 0)
        self.assertEqual(q.consume("order", 42, now=59.1), 1)
        self.assertEqual(q.consume("order", 42, now=60), 0)
        self.assertEqual(q.consume("order", 43, now=61), 0)
        self.assertEqual(q.consume("recipient", 42, now=61), 0)

    def test_full_table_preserves_limits_and_expires(self):
        q = bot.ShopQuota(max_entries=2)
        self.assertEqual(q.consume("order", 1, now=1), 0)
        self.assertEqual(q.consume("order", 2, now=2), 0)
        self.assertEqual(q.consume("order", 1, now=3), 0)
        self.assertEqual(q.consume("order", 3, now=59), 1)
        self.assertEqual(q.consume("order", 3, now=61), 0)
        self.assertEqual(len(q.entries), 2)


class ShopHTTPTests(AioHTTPTestCase):
    async def get_application(self):
        app = web.Application(middlewares=[bot.api_middleware])
        app[bot.SHOP_QUOTA] = bot.ShopQuota()
        self.handled = 0

        async def order(request):
            user, error = bot.api_user_or_error(request)
            if error:
                return error
            self.handled += 1
            return web.json_response({"ok": bool(user)}, status=201)

        app.router.add_post("/api/orders", order)
        return app

    async def test_customer_flow_and_limit(self):
        headers = {"Origin": bot.SHOP_ORIGIN}
        with patch.object(bot, "_authenticate_webapp_user", return_value={"id": 42}) as auth:
            for _ in range(6):
                response = await self.client.post("/api/orders", headers=headers)
                self.assertEqual(response.status, 201)
                self.assertEqual(response.headers["Cache-Control"], "no-store")
                self.assertEqual(response.headers["Access-Control-Allow-Origin"], bot.SHOP_ORIGIN)
            response = await self.client.post("/api/orders", headers=headers)
            self.assertEqual(response.status, 429)
            self.assertGreater(int(response.headers["Retry-After"]), 0)
            self.assertEqual(response.headers["Access-Control-Allow-Origin"], bot.SHOP_ORIGIN)
            self.assertEqual(auth.call_count, 7)
        self.assertEqual(self.handled, 6)

    async def test_missing_login_preflight_and_rejected_origin(self):
        response = await self.client.post("/api/orders")
        self.assertEqual(response.status, 401)
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        response = await self.client.options("/api/orders", headers={"Origin": bot.SHOP_ORIGIN})
        self.assertEqual(response.status, 204)
        response = await self.client.post("/api/orders", headers={"Origin": "https://example.test"})
        self.assertEqual(response.status, 403)
        self.assertNotIn("Access-Control-Allow-Origin", response.headers)
        self.assertEqual(self.handled, 0)


class OrderStateTests(unittest.TestCase):
    def test_transition_does_not_overwrite_progress(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(bot, "DB_PATH", str(Path(tmp) / "orders.db")):
            bot.init_db()
            with bot.db() as conn:
                conn.execute(
                    "INSERT INTO orders (id,buyer_id,username,package_id,quantity,price,status,created_at)"
                    " VALUES (?,?,?,?,?,?,?,?)",
                    ("order", 42, "customer", "50", 50, 11000, "PAYMENT_REPORTED", "2026-01-01"),
                )
            self.assertTrue(bot.update_order_status_if("order", "PAYMENT_REPORTED", "MANUAL_PROCESSING"))
            self.assertFalse(bot.update_order_status_if("order", "PAYMENT_REPORTED", "WAITING_PAYMENT"))
            self.assertTrue(bot.update_order_status_if("order", "MANUAL_PROCESSING", "SUCCEEDED"))
            self.assertFalse(bot.update_order_status_if("order", "MANUAL_PROCESSING", "SUCCEEDED"))
            self.assertEqual(bot.get_order("order")["status"], "SUCCEEDED")
