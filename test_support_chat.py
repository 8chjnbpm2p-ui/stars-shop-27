"""Run without Telegram network access; notification and admin are mocked."""
import ast
import hashlib
import hmac
import json
import sqlite3
import tempfile
import time
import unittest
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace as NS
from urllib.parse import parse_qsl, urlencode

from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer
from support_chat import PATH, SupportChat

# Exercise the actual bot authentication code, without importing the dependencies
# or loading any real production credentials.
BOT = Path(__file__).with_name("bot.py")
TOKEN = "synthetic-test-secret"
ORIGIN = "https://test.example"
env = dict(BOT_TOKEN=TOKEN, SHOP_ORIGIN=ORIGIN, web=web, parse_qsl=parse_qsl, json=json,
           time=time, hmac=hmac, hashlib=hashlib)
source = ast.parse(BOT.read_text(encoding="utf-8"))
names = {"verify_telegram_init_data", "get_webapp_user", "api_middleware"}
source.body = [node for node in source.body if getattr(node, "name", None) in names]
exec(compile(source, str(BOT), "exec"), env)


def headers(uid, *, expired=False):
    items = {"auth_date": str(int(time.time()) - (90000 if expired else 0)),
             "user": json.dumps({"id": uid, "first_name": "Anon"})}
    signature = "\n".join(f"{key}={value}" for key, value in sorted(items.items()))
    secret = hmac.new(b"WebAppData", TOKEN.encode(), hashlib.sha256).digest()
    items["hash"] = hmac.new(secret, signature.encode(), hashlib.sha256).hexdigest()
    return {"X-Telegram-Init-Data": urlencode(items), "Origin": ORIGIN}


class FakeBot:
    id = 42

    def __init__(self):
        self.sent = []
        self.fail = False

    async def send_message(self, **kwargs):
        if self.fail:
            raise TimeoutError("test failure")
        self.sent.append(kwargs)
        return NS(message_id=1000 + len(self.sent))


class Tests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        path = Path(self.tmp.name) / "test.sqlite3"

        def db():
            conn = sqlite3.connect(path)
            conn.row_factory = sqlite3.Row
            return conn

        self.db = db
        with db() as conn:
            conn.execute("CREATE TABLE orders (id TEXT PRIMARY KEY, buyer_id INTEGER)")
            conn.execute("INSERT INTO orders VALUES (?, ?)", ("a" * 32, 1))
            conn.execute("CREATE TABLE game_profiles (id INTEGER PRIMARY KEY)")
            conn.execute("INSERT INTO game_profiles VALUES (9)")
            conn.execute("CREATE TABLE support_inbox (admin_message_id INTEGER PRIMARY KEY)")
            conn.execute("INSERT INTO support_inbox VALUES (19)")
            SupportChat.init_db(conn)
            SupportChat.init_db(conn)
        self.enabled = True
        self.chat = 99
        self.admin = 99
        self.bot = FakeBot()
        self.support = SupportChat(db, env["get_webapp_user"], lambda: self.chat,
                                   lambda: self.bot, lambda: self.enabled, lambda: self.admin)
        app = web.Application(middlewares=[env["api_middleware"]])
        self.support.register(app)
        self.http = TestClient(TestServer(app))
        await self.http.start_server()

    async def asyncTearDown(self):
        await self.http.close()
        self.tmp.cleanup()

    async def create(self, uid=1, **extra):
        return await self.http.post(PATH, json={"text": "Проблема с заказом", **extra},
                                    headers=headers(uid))

    async def reply(self, *, author=99, chat=99, original=1001, own_bot=42, mid=2001):
        confirmations = []

        async def reply_text(text):
            confirmations.append(text)
        update = NS(effective_user=NS(id=author),
                    effective_message=NS(chat_id=chat, message_id=mid, text="Проверили заказ",
                                         caption=None, reply_text=reply_text,
                                         reply_to_message=NS(message_id=original,
                                                             from_user=NS(id=own_bot))))
        return await self.support.handle_admin_reply(update), confirmations

    async def test_auth_and_cors(self):
        response = await self.http.get(PATH, headers={"X-User-ID": "1"})
        self.assertEqual(response.status, 401)
        expired = await self.http.get(PATH, headers=headers(1, expired=True))
        self.assertEqual(expired.status, 401)
        forged = headers(1)
        forged["X-Telegram-Init-Data"] = forged["X-Telegram-Init-Data"].replace(
            "%22id%22%3A+1", "%22id%22%3A+2")
        self.assertEqual((await self.http.get(PATH, headers=forged)).status, 401)
        bad_origin = {**headers(1), "Origin": "https://wrong.invalid"}
        self.assertEqual((await self.http.get(PATH, headers=bad_origin)).status, 403)
        good = await self.http.get(PATH, headers=headers(1))
        self.assertEqual(good.status, 200)
        self.assertEqual(good.headers["Access-Control-Allow-Origin"], ORIGIN)
        self.assertIn("no-store", good.headers["Cache-Control"])

    async def test_post_reply_history_isolation_and_order_ownership(self):
        foreign = await self.create(2, order_id="a" * 32, client_id="same-abc123")
        self.assertEqual(foreign.status, 400)
        self.assertEqual(await foreign.json(), {"error": "invalid_order"})
        made = await self.create(1, order_id="a" * 32, client_id="same-abc123")
        self.assertEqual(made.status, 201)
        row = (await made.json())["message"]
        self.assertEqual((row["sender"], row["order_id"]), ("user", "a" * 32))
        self.assertNotIn("user_id", row)
        self.assertEqual(len(self.bot.sent), 1)
        self.assertEqual(self.bot.sent[0]["chat_id"], 99)
        self.assertFalse((await self.reply(author=1))[0])
        self.assertFalse((await self.reply(own_bot=8))[0])
        self.assertTrue((await self.reply())[0])
        self.assertTrue((await self.reply())[0])
        history = await self.http.get(PATH, headers=headers(1))
        messages = (await history.json())["messages"]
        self.assertEqual([item["sender"] for item in messages], ["user", "admin"])
        self.assertEqual(messages[1]["text"], "Проверили заказ")
        self.assertEqual(messages[1]["order_id"], row["order_id"])
        other = await self.http.get(PATH, headers=headers(2))
        self.assertEqual((await other.json())["messages"], [])
        with self.db() as conn:
            self.assertEqual(conn.execute("SELECT id FROM game_profiles").fetchone()[0], 9)
            self.assertEqual(conn.execute("SELECT admin_message_id FROM support_inbox").fetchone()[0], 19)
            self.assertEqual(conn.execute("SELECT count(*) FROM orders").fetchone()[0], 1)

    async def test_idempotent_retries_and_limits(self):
        a = await self.create(client_id="retry-bbb123")
        b = await self.create(client_id="retry-bbb123")
        self.assertEqual((a.status, b.status), (201, 200))
        self.assertEqual(await a.json(), await b.json())
        self.assertEqual(len(self.bot.sent), 1)
        self.assertEqual((await self.create(client_id="retry-bbb123", text="Other")).status, 400)
        self.assertEqual((await self.create(client_id="short")).status, 400)
        self.assertEqual((await self.create(text=" ")).status, 400)
        self.assertEqual((await self.create(text="Z" * 1501)).status, 400)
        self.assertEqual((await self.create(text="Z" * 20001)).status, 413)
        for _ in range(4):
            self.assertEqual((await self.create()).status, 201)
        self.assertEqual((await self.create()).status, 429)
        self.assertEqual((await self.create(2)).status, 201)

    async def test_delivery_failure_and_retry(self):
        self.bot.fail = True
        failed = await self.create(client_id="retry-me123")
        self.assertEqual(failed.status, 503)
        self.assertEqual((await (await self.http.get(PATH, headers=headers(1))).json())["messages"], [])
        self.assertEqual((await self.create(client_id="retry-me123")).status, 429)
        with self.db() as conn:
            conn.execute("UPDATE miniapp_support_messages SET notification_ts = 0")
        self.bot.fail = False
        self.assertEqual((await self.create(client_id="retry-me123")).status, 201)
        self.assertEqual(len((await (await self.http.get(PATH, headers=headers(1))).json())["messages"]), 1)

    async def test_disabled_and_group_guard(self):
        self.enabled = False
        self.assertEqual((await self.create()).status, 503)
        self.assertEqual((await self.http.get(PATH, headers=headers(1))).status, 503)
        self.enabled, self.chat, self.admin = True, -99, 0
        self.assertEqual((await self.create()).status, 503)
        self.admin = 99
        self.assertEqual((await self.create()).status, 201)
        self.assertFalse((await self.reply(chat=-99, author=3))[0])
        self.assertTrue((await self.reply(chat=-99, author=99))[0])


if __name__ == "__main__":
    unittest.main()

