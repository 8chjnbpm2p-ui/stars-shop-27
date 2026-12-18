"""Private Mini App support; the legacy Telegram /support bridge is unchanged."""
import asyncio
import json
import logging
import re
import sqlite3
import time
from contextlib import closing
from datetime import datetime, timezone

from aiohttp import web


LOG = logging.getLogger(__name__)
PATH = "/api/support/messages"
MAX_TEXT = 1500
MAX_BODY = 20000
CLIENT_ID = re.compile(r"[A-Za-z0-9_-]{8,80}\Z")
ORDER_ID = re.compile(r"[a-fA-F0-9]{32}\Z")
CACHE_HEADERS = {"Cache-Control": "no-store, private"}


def _response(payload, status=200, **headers):
    return web.json_response(payload, status=status, headers={**CACHE_HEADERS, **headers})


def _error(code, status, **headers):
    return _response({"error": code}, status, **headers)


def _now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _message(row):
    return {key: row[key] for key in ("id", "sender", "text", "created_at", "order_id")}


def _clean_text(value):
    if not isinstance(value, str):
        return None
    text = value.strip()
    if not text or len(text) > MAX_TEXT:
        return None
    # Reject lone surrogates and control characters except ordinary whitespace.
    if any(0xD800 <= ord(c) <= 0xDFFF or (ord(c) < 32 and c not in "\n\r\t") for c in text):
        return None
    return text


class SupportChat:
    def __init__(self, db, authenticate, admin_chat, bot, enabled, admin_user=None):
        self.db = db
        self.authenticate = authenticate
        self.admin_chat = admin_chat
        self.bot = bot
        self.enabled = enabled
        self.admin_user = admin_user

    @staticmethod
    def init_db(conn):
        conn.execute("""
            CREATE TABLE IF NOT EXISTS miniapp_support_messages (
                id INTEGER PRIMARY KEY,
                user_id INTEGER NOT NULL,
                sender TEXT NOT NULL CHECK(sender IN ('user', 'admin')),
                text TEXT NOT NULL,
                created_at TEXT NOT NULL,
                created_ts INTEGER NOT NULL,
                order_id TEXT,
                client_id TEXT,
                notification_state TEXT NOT NULL
                    CHECK(notification_state IN ('sending', 'sent', 'failed')),
                notification_ts INTEGER NOT NULL,
                admin_chat_id INTEGER,
                telegram_message_id INTEGER,
                UNIQUE(user_id, client_id),
                UNIQUE(admin_chat_id, telegram_message_id)
            )
        """)
        conn.execute("""
            CREATE INDEX IF NOT EXISTS miniapp_support_by_customer
            ON miniapp_support_messages(user_id, id DESC)
        """)
        conn.execute("""
            CREATE INDEX IF NOT EXISTS miniapp_support_by_rate
            ON miniapp_support_messages(user_id, sender, created_ts DESC)
        """)

    def register(self, app):
        app.router.add_get(PATH, self.history)
        app.router.add_post(PATH, self.post)

    def _target(self):
        try:
            chat = int(self.admin_chat())
            # A shared admin group must name the single human allowed to answer.
            user = int(self.admin_user()) if self.admin_user else chat
            if not user and chat > 0:
                user = chat
        except (ValueError, TypeError):
            return None
        if not chat or user <= 0 or (chat > 0 and user != chat):
            return None
        return chat, user

    def _history(self, user_id):
        with closing(self.db()) as conn:
            rows = conn.execute("""
                SELECT id, sender, text, created_at, order_id
                FROM miniapp_support_messages WHERE user_id = ?
                  AND notification_state = 'sent'
                ORDER BY id DESC LIMIT 100
            """, (user_id,)).fetchall()
            return [_message(row) for row in reversed(rows)]

    async def history(self, request):
        user = self.authenticate(request)
        if not user:
            return _error("unauthenticated", 401)
        if not self.enabled() or not self._target():
            return _error("temporarily_unavailable", 503)
        try:
            messages = await asyncio.to_thread(self._history, user["id"])
        except sqlite3.Error:
            LOG.error("Mini App support history could not be read")
            return _error("temporarily_unavailable", 503)
        return _response({"messages": messages})

    def _claim(self, user_id, text, order_id, client_id):
        timestamp = int(time.time())
        with closing(self.db()) as conn, conn:
            conn.execute("BEGIN IMMEDIATE")
            if client_id:
                prior = conn.execute("""
                    SELECT * FROM miniapp_support_messages WHERE user_id = ? AND client_id = ?
                """, (user_id, client_id)).fetchone()
                if prior:
                    if prior["text"] != text or prior["order_id"] != order_id:
                        return "invalid_client_id", None
                    if prior["notification_state"] == "sent":
                        return "sent", _message(prior)
                    if prior["notification_ts"] > timestamp - 60:
                        return "rate_limited", None
                    conn.execute("""
                        UPDATE miniapp_support_messages
                        SET notification_state = 'sending', notification_ts = ?
                        WHERE id = ?
                    """, (timestamp, prior["id"]))
                    return "notify", prior["id"]
            if order_id and not conn.execute(
                "SELECT 1 FROM orders WHERE buyer_id = ? AND id = ?",
                (user_id, order_id),
            ).fetchone():
                return "invalid_order", None
            hour_count, minute_count = conn.execute("""
                SELECT COUNT(*), COALESCE(SUM(created_ts > ?), 0)
                FROM miniapp_support_messages
                WHERE user_id = ? AND sender = 'user' AND created_ts > ?
            """, (timestamp - 60, user_id, timestamp - 3600)).fetchone()
            if hour_count >= 20 or minute_count >= 5:
                return "rate_limited", None
            current = conn.execute("""
                INSERT INTO miniapp_support_messages (
                    user_id, sender, text, created_at, created_ts, order_id, client_id,
                    notification_state, notification_ts
                ) VALUES (?, 'user', ?, ?, ?, ?, ?, 'sending', ?)
            """, (user_id, text, _now(), timestamp, order_id, client_id, timestamp))
            return "notify", current.lastrowid

    def _finish(self, message_id, admin_chat_id=None, telegram_message_id=None):
        with closing(self.db()) as conn, conn:
            conn.execute("""
                UPDATE miniapp_support_messages
                SET notification_state = ?, notification_ts = ?,
                    admin_chat_id = ?, telegram_message_id = ?
                WHERE id = ? AND notification_state = 'sending'
            """, ("sent" if telegram_message_id else "failed", int(time.time()),
                  admin_chat_id, telegram_message_id, message_id))
            row = conn.execute(
                "SELECT * FROM miniapp_support_messages WHERE id = ?", (message_id,),
            ).fetchone()
            return _message(row) if row and row["notification_state"] == "sent" else None

    async def post(self, request):
        user = self.authenticate(request)
        if not user:
            return _error("unauthenticated", 401)
        target = self._target()
        bot = self.bot() if self.enabled() and target else None
        if not bot:
            return _error("temporarily_unavailable", 503)
        try:
            body = bytearray()
            async for chunk in request.content.iter_chunked(4096):
                body.extend(chunk)
                if len(body) > MAX_BODY:
                    return _error("bad_json", 413)
            data = json.loads(body)
        except (ValueError, TypeError, UnicodeError):
            return _error("bad_json", 400)
        if not isinstance(data, dict) or set(data).difference({"text", "order_id", "client_id"}):
            return _error("bad_json", 400)
        text = _clean_text(data.get("text"))
        if text is None:
            return _error("invalid_text", 400)
        order_id = data.get("order_id")
        if order_id is not None:
            if not isinstance(order_id, str) or not ORDER_ID.fullmatch(order_id):
                return _error("invalid_order", 400)
            order_id = order_id.lower()
        client_id = data.get("client_id")
        if client_id is not None and (
            not isinstance(client_id, str) or not CLIENT_ID.fullmatch(client_id)
        ):
            return _error("invalid_client_id", 400)
        try:
            result, payload = await asyncio.to_thread(
                self._claim, user["id"], text, order_id, client_id,
            )
            if result == "sent":
                return _response({"message": payload})
            if result == "rate_limited":
                return _error(result, 429, **{"Retry-After": "60"})
            if result != "notify":
                return _error(result, 400)
            notice = (
                "🆘 Обращение из Stars Shop"
                + (f"\nЗаказ: {order_id}" if order_id else "")
                + "\n\n" + text + "\n\n↩️ Ответь через «Ответить», чтобы клиент увидел ответ в магазине."
            )
            try:
                sent = await asyncio.wait_for(
                    bot.send_message(chat_id=target[0], text=notice,
                                     disable_web_page_preview=True), timeout=12,
                )
                remote_id = sent.message_id
            except Exception:
                # No customer text, bot credentials, or request URL in logs.
                LOG.warning("Mini App support notification could not be sent")
                await asyncio.to_thread(self._finish, payload)
                return _error("temporarily_unavailable", 503)
            message = await asyncio.to_thread(self._finish, payload, target[0], remote_id)
            if not message:
                return _error("temporarily_unavailable", 503)
            return _response({"message": message}, status=201)
        except sqlite3.Error:
            LOG.error("Mini App support message could not be saved")
            return _error("temporarily_unavailable", 503)

    def _record_reply(self, chat_id, original_id, reply_id, text):
        with closing(self.db()) as conn, conn:
            original = conn.execute("""
                SELECT user_id, order_id FROM miniapp_support_messages
                WHERE admin_chat_id = ? AND telegram_message_id = ?
                    AND sender = 'user' AND notification_state = 'sent'
            """, (chat_id, original_id)).fetchone()
            if not original:
                return "not_for_us"
            if text is None:
                return "invalid_text"
            ts = int(time.time())
            conn.execute("""
                INSERT INTO miniapp_support_messages (
                    user_id, sender, text, created_at, created_ts, order_id,
                    notification_state, notification_ts, admin_chat_id, telegram_message_id
                ) VALUES (?, 'admin', ?, ?, ?, ?, 'sent', ?, ?, ?)
                ON CONFLICT(admin_chat_id, telegram_message_id) DO NOTHING
            """, (original["user_id"], text, _now(), ts, original["order_id"],
                  ts, chat_id, reply_id))
            return "sent"

    async def handle_admin_reply(self, update):
        target = self._target()
        message = update.effective_message
        author = update.effective_user
        if not self.enabled() or not target or not message or not author:
            return False
        replied = message.reply_to_message
        if (message.chat_id, author.id) != target or not replied or not replied.from_user:
            return False
        bot = self.bot()
        if not bot or replied.from_user.id != bot.id:
            return False
        try:
            result = await asyncio.to_thread(
                self._record_reply, target[0], replied.message_id, message.message_id,
                _clean_text(message.text or message.caption),
            )
        except sqlite3.Error:
            LOG.error("Mini App support reply could not be saved")
            await message.reply_text("❌ Не удалось сохранить ответ. Попробуй ещё раз.")
            return True
        if result == "not_for_us":
            return False
        if result == "invalid_text":
            await message.reply_text(f"Ответ должен быть текстом до {MAX_TEXT} символов.")
        else:
            await message.reply_text("✅ Ответ сохранён в чате покупателя.")
        return True

