
import os
import re
import json
import hmac
import time
import uuid
import hashlib
import logging
import asyncio
import sqlite3

from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qsl

import aiohttp
from aiohttp import web
from channel_admin import install_channel_admin
from menu_messages import show_private_menu
from blockworld_relay import make_blockworld_relay
from gift_metadata import gift_metadata

from telegram import (
    Update,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    ReplyKeyboardMarkup,
    KeyboardButton,
    WebAppInfo,
    BotCommand,
)

from telegram.ext import (
    Application,
    CommandHandler,
    CallbackQueryHandler,
    MessageHandler,
    ConversationHandler,
    ContextTypes,
    TypeHandler,
    ApplicationHandlerStop,
    filters,
)


# =========================================================
# CONFIG
# =========================================================

logging.basicConfig(
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    level=logging.INFO,
)

# The Telegram HTTP client embeds the bot token in the request URL.
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)
logger = logging.getLogger(__name__)

BOT_TOKEN = os.getenv("BOT_TOKEN", "")
ADMIN_CHAT_ID = os.getenv("ADMIN_CHAT_ID", "")

SUPPORT_USERNAME = os.getenv(
    "SUPPORT_USERNAME",
    "mr_mirohodec",
).lstrip("@")

IFRAGMENT_API_KEY = os.getenv("IFRAGMENT_API_KEY", "")
IFRAGMENT_WEBHOOK_SECRET = os.getenv(
    "IFRAGMENT_WEBHOOK_SECRET",
    "",
)

IFRAGMENT_BASE_URL = os.getenv(
    "IFRAGMENT_BASE_URL",
    "https://api.ifragment.com/v1",
).rstrip("/")

PAYMENT_DETAILS = os.getenv("PAYMENT_DETAILS", "")

SHOP_URL = "https://8chjnbpm2p-ui.github.io/stars-shop-27/"
SHOP_ORIGIN = "https://8chjnbpm2p-ui.github.io"

DB_PATH = os.getenv("DB_PATH", "orders.db")

WEBHOOK_PATH = "/ifragment/webhook"

PACKAGES = {
    "50": {
        "stars": 50,
        "price": 11000,
    },
    "100": {
        "stars": 100,
        "price": 22000,
    },
    "250": {
        "stars": 250,
        "price": 55000,
    },
    "500": {
        "stars": 500,
        "price": 110000,
    },
}

PREMIUM_PACKAGES = {
    "3": {
        "months": 3,
        "price": 170000,
        "package_id": "premium_3",
    },
    "6": {
        "months": 6,
        "price": 225000,
        "package_id": "premium_6",
    },
    "12": {
        "months": 12,
        "price": 399000,
        "package_id": "premium_12",
    },
}

CHOOSE_PACKAGE, ENTER_USERNAME, CHOOSE_PREMIUM, ENTER_PREMIUM_USERNAME = range(4)

telegram_app = None


# =========================================================
# DATABASE
# =========================================================

def db():
    connection = sqlite3.connect(
        DB_PATH,
        timeout=20,
    )

    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA busy_timeout = 20000")

    return connection


def init_db():
    parent = Path(DB_PATH).parent

    if str(parent) not in ("", "."):
        parent.mkdir(
            parents=True,
            exist_ok=True,
        )

    with db() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS orders (
                id TEXT PRIMARY KEY,
                buyer_id INTEGER NOT NULL,
                username TEXT NOT NULL,
                package_id TEXT NOT NULL,
                quantity INTEGER NOT NULL,
                price INTEGER NOT NULL,
                status TEXT NOT NULL,
                ifragment_id TEXT,
                created_at TEXT NOT NULL
            )
        """)

        columns = {
            row[1]
            for row in conn.execute(
                "PRAGMA table_info(orders)"
            ).fetchall()
        }

        if "product" not in columns:
            conn.execute("""
                ALTER TABLE orders
                ADD COLUMN product TEXT NOT NULL DEFAULT 'STARS'
            """)

        if "months" not in columns:
            conn.execute("""
                ALTER TABLE orders
                ADD COLUMN months INTEGER
            """)

        conn.execute("""
            CREATE TABLE IF NOT EXISTS webhook_events (
                event_id TEXT PRIMARY KEY,
                received_at TEXT NOT NULL
            )
        """)

        conn.execute("""
            CREATE TABLE IF NOT EXISTS game_profiles (
                user_id INTEGER PRIMARY KEY,
                nickname TEXT NOT NULL COLLATE NOCASE UNIQUE,
                current_world INTEGER NOT NULL DEFAULT 1,
                unlocked_world INTEGER NOT NULL DEFAULT 1,
                completed_quests INTEGER NOT NULL DEFAULT 0,
                merged_count INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT NOT NULL
            )
        """)

        conn.execute("""
            CREATE TABLE IF NOT EXISTS game_friendships (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                requester_id INTEGER NOT NULL,
                addressee_id INTEGER NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending',
                created_at TEXT NOT NULL,
                UNIQUE(requester_id, addressee_id),
                CHECK(requester_id != addressee_id)
            )
        """)

        conn.execute("""
            CREATE INDEX IF NOT EXISTS idx_game_friendships_addressee
            ON game_friendships (addressee_id, status)
        """)

        conn.execute("""
            CREATE TABLE IF NOT EXISTS support_inbox (
                admin_message_id INTEGER PRIMARY KEY,
                user_id INTEGER NOT NULL,
                created_at TEXT NOT NULL
            )
        """)

        conn.execute("""
            CREATE INDEX IF NOT EXISTS idx_orders_buyer_created
            ON orders (buyer_id, created_at)
        """)


def get_order(order_id):
    with db() as conn:
        return conn.execute(
            """
            SELECT *
            FROM orders
            WHERE id = ?
            """,
            (order_id,),
        ).fetchone()


def update_order(order_id, status, ifragment_id=None):
    with db() as conn:
        if ifragment_id:
            conn.execute(
                """
                UPDATE orders
                SET status = ?, ifragment_id = ?
                WHERE id = ?
                """,
                (
                    status,
                    ifragment_id,
                    order_id,
                ),
            )
        else:
            conn.execute(
                """
                UPDATE orders
                SET status = ?
                WHERE id = ?
                """,
                (
                    status,
                    order_id,
                ),
            )


def order_to_dict(order):
    product = str(
        order["product"] or "STARS"
    ).upper()

    return {
        "id": order["id"],
        "username": order["username"],
        "package_id": order["package_id"],
        "product": product,
        "quantity": (
            order["quantity"]
            if product == "STARS"
            else None
        ),
        "months": order["months"],
        "price": order["price"],
        "status": order["status"],
        "ifragment_id": order["ifragment_id"],
        "created_at": order["created_at"],
    }


# Эти статусы не показываем в истории покупок.
HIDDEN_ORDER_STATUSES = {
    "FAILED",
    "REJECTED",
    "CANCELLED",
    "CANCELED",
    "API_ERROR",
}


def is_hidden_order(order):
    status = str(
        order["status"] or ""
    ).upper()

    return status in HIDDEN_ORDER_STATUSES


# =========================================================
# HELPERS
# =========================================================

def format_price(price):
    return f"{int(price):,}".replace(",", " ") + " сум"


def package_text(package_id):
    package = PACKAGES[package_id]

    return (
        f"{package['stars']} Telegram Stars — "
        f"{format_price(package['price'])}"
    )


def product_text(order):
    product = str(
        order["product"] or "STARS"
    ).upper()

    if product == "PREMIUM":
        return (
            f"Telegram Premium — "
            f"{order['months']} мес."
        )

    return f"{order['quantity']} Telegram Stars"


def admin_id():
    try:
        return int(ADMIN_CHAT_ID)
    except (TypeError, ValueError):
        return None


async def send_admin_message(text, reply_markup=None):
    target = admin_id()

    if not target:
        logger.error("ADMIN_CHAT_ID не настроен.")
        raise RuntimeError("ADMIN_CHAT_ID не настроен.")

    await telegram_app.bot.send_message(
        chat_id=target,
        text=text,
        reply_markup=reply_markup,
    )


def valid_username(value):
    username = str(
        value or ""
    ).strip().lstrip("@")

    if not re.fullmatch(
        r"[A-Za-z0-9_]{5,32}",
        username,
    ):
        return None

    return "@" + username


def valid_order_id(value):
    return bool(
        re.fullmatch(
            r"[a-f0-9]{32}",
            str(value or ""),
        )
    )


# =========================================================
# TELEGRAM WEB APP AUTH
# =========================================================

def verify_telegram_init_data(init_data):
    if not BOT_TOKEN or not init_data:
        return None

    try:
        parsed = dict(
            parse_qsl(
                init_data,
                keep_blank_values=True,
            )
        )

        received_hash = parsed.pop(
            "hash",
            None,
        )

        if not received_hash:
            return None

        data_check_string = "\n".join(
            f"{key}={value}"
            for key, value in sorted(parsed.items())
        )

        secret_key = hmac.new(
            b"WebAppData",
            BOT_TOKEN.encode(),
            hashlib.sha256,
        ).digest()

        calculated_hash = hmac.new(
            secret_key,
            data_check_string.encode(),
            hashlib.sha256,
        ).hexdigest()

        if not hmac.compare_digest(
            calculated_hash,
            received_hash,
        ):
            return None

        auth_date = int(
            parsed.get("auth_date", "0")
        )

        now = int(time.time())

        if (
            auth_date <= 0
            or auth_date > now + 60
            or now - auth_date > 86400
        ):
            return None

        user_data = json.loads(
            parsed.get("user", "{}")
        )

        user_id = int(
            user_data.get("id", 0)
        )

        if user_id <= 0:
            return None

        return {
            "id": user_id,
            "first_name": user_data.get(
                "first_name",
                "",
            ),
            "username": user_data.get(
                "username",
                "",
            ),
        }

    except (
        ValueError,
        TypeError,
        json.JSONDecodeError,
    ):
        return None


def get_webapp_user(request):
    authorization = request.headers.get(
        "Authorization",
        "",
    )

    init_data = ""

    if authorization.startswith("tma "):
        init_data = authorization[4:].strip()

    if not init_data:
        init_data = request.headers.get(
            "X-Telegram-Init-Data",
            "",
        )

    return verify_telegram_init_data(init_data)


# =========================================================
# HTTP / CORS
# =========================================================

@web.middleware
async def api_middleware(request, handler):
    origin = request.headers.get(
        "Origin",
        "",
    )

    # Separate same-origin browser API. Its own middleware rejects Mini App credentials.
    if request.path.startswith("/uzs/") or request.path == "/api/wallet/yupay":
        return await handler(request)
    if origin and origin != SHOP_ORIGIN:
        return web.json_response(
            {"error": "Origin not allowed"},
            status=403,
        )

    if request.method == "OPTIONS":
        response = web.Response(status=204)

    else:
        try:
            response = await handler(request)

        except web.HTTPException as exc:
            response = exc

        except Exception:
            logger.exception("Ошибка HTTP endpoint")

            response = web.json_response(
                {"error": "Внутренняя ошибка сервера"},
                status=500,
            )

    if origin == SHOP_ORIGIN:
        response.headers["Access-Control-Allow-Origin"] = SHOP_ORIGIN
        response.headers["Vary"] = "Origin"

        response.headers["Access-Control-Allow-Methods"] = (
            "GET, POST, OPTIONS"
        )

        response.headers["Access-Control-Allow-Headers"] = (
            "Content-Type, Authorization, X-Telegram-Init-Data"
        )

    return response


def api_user_or_error(request):
    user = get_webapp_user(request)

    if not user:
        return None, web.json_response(
            {
                "error": (
                    "Не удалось проверить Telegram. "
                    "Открой магазин внутри Telegram."
                )
            },
            status=401,
        )

    return user, None


# Block World: the Metered credential API key stays on the server.
_blockworld_turn_cache = None
_blockworld_turn_cache_until = 0.0
_blockworld_turn_lock = asyncio.Lock()


# Only exact outgoing one-time Block World invites are retained.
# No chat contents or unrelated messages are stored. Records expire automatically.
_bw_invite_messages = {}
_bw_invite_completed = {}
_bw_invite_lock = asyncio.Lock()
_BW_INVITE_TTL = 30 * 60
_BW_INVITE_TEXT = "🎮 Block World — одноразовое приглашение (15 минут)"

def bw_invite_prune():
    now = time.monotonic()
    for key, value in list(_bw_invite_messages.items()):
        if value[0] <= now:
            _bw_invite_messages.pop(key, None)
    for key, expires in list(_bw_invite_completed.items()):
        if expires <= now:
            _bw_invite_completed.pop(key, None)

def bw_invite_key(text, username):
    if not text or not username:
        return None
    link = r"https://t\.me/" + re.escape(username) + r"\?start=bw_(BW[A-Z0-9]{4,20})_([A-F0-9]{24})"
    label = re.escape(_BW_INVITE_TEXT)
    match = re.fullmatch(r"\s*" + link + r"\s+" + label + r"\s*", text, re.IGNORECASE)
    if match is None:
        match = re.fullmatch(r"\s*" + label + r"\s+" + link + r"\s*", text, re.IGNORECASE)
    return (match.group(1).upper(), match.group(2).upper()) if match else None

async def bw_delete_exact_invites(key):
    # Caller holds the lock. IDs come exclusively from Telegram business updates,
    # never from an API request. Scope is the authenticated sending account.
    record = _bw_invite_messages.get(key)
    if record is None:
        return 0, 0
    expires, messages = record
    deleted = failed = 0
    for connection_id, message_id in list(messages):
        try:
            connection = await telegram_app.bot.get_business_connection(connection_id)
            if not connection.is_enabled or connection.user.id != key[0]:
                failed += 1
                continue
            if hasattr(telegram_app.bot, "delete_business_messages"):
                ok = await telegram_app.bot.delete_business_messages(
                    business_connection_id=connection_id, message_ids=[message_id]
                )
            else:
                async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=8)) as session:
                    async with session.post(
                        f"https://api.telegram.org/bot{BOT_TOKEN}/deleteBusinessMessages",
                        json={"business_connection_id": connection_id, "message_ids": [message_id]},
                    ) as response:
                        result = await response.json()
                        ok = response.status == 200 and result.get("ok") is True
            if ok:
                messages.discard((connection_id, message_id))
                deleted += 1
            else:
                failed += 1
        except Exception as exc:
            logger.warning("Block World invite deletion unavailable: %s", type(exc).__name__)
            failed += 1
    if not messages:
        _bw_invite_messages.pop(key, None)
    return deleted, failed

async def bw_business_invite_update(update, context):
    msg = update.business_message or update.edited_business_message
    if msg is None:
        return
    try:
        if update.edited_business_message is not None and msg.business_connection_id:
            async with _bw_invite_lock:
                for key, record in list(_bw_invite_messages.items()):
                    record[1].discard((msg.business_connection_id, msg.message_id))
                    if not record[1]:
                        _bw_invite_messages.pop(key, None)
        match = bw_invite_key(msg.text, context.bot.username)
        if not match or not msg.business_connection_id or not msg.from_user or msg.chat.type != "private":
            return
        connection = await context.bot.get_business_connection(msg.business_connection_id)
        if not connection.is_enabled or msg.from_user.id != connection.user.id:
            return
        key = (connection.user.id, *match)
        async with _bw_invite_lock:
            bw_invite_prune()
            if key not in _bw_invite_messages:
                if len(_bw_invite_messages) >= 2000:
                    return
                _bw_invite_messages[key] = (time.monotonic() + _BW_INVITE_TTL, set())
            messages = _bw_invite_messages[key][1]
            if len(messages) < 8:
                messages.add((msg.business_connection_id, msg.message_id))
            if key in _bw_invite_completed:
                await bw_delete_exact_invites(key)
    except Exception as exc:
        logger.warning("Block World invite tracking unavailable: %s", type(exc).__name__)
    finally:
        # Business-chat messages must not enter the ordinary shop conversation.
        raise ApplicationHandlerStop

async def api_blockworld_invite_used(request):
    user, error = api_user_or_error(request)
    if error is not None:
        return error
    try:
        data = await request.json()
        room, ticket = data.get("room"), data.get("ticket")
        if not isinstance(room, str) or not isinstance(ticket, str):
            raise ValueError()
        if not re.fullmatch(r"BW[A-Z0-9]{4,20}", room) or not re.fullmatch(r"[A-F0-9]{24}", ticket):
            raise ValueError()
    except (ValueError, TypeError, AttributeError):
        return web.json_response({"error": "Invalid invite"}, status=400)
    key = (user["id"], room, ticket)
    async with _bw_invite_lock:
        bw_invite_prune()
        if key not in _bw_invite_completed and len(_bw_invite_completed) >= 2000:
            return web.json_response({"error": "Invite cleanup busy"}, status=503)
        _bw_invite_completed[key] = time.monotonic() + _BW_INVITE_TTL
        deleted, failed = await bw_delete_exact_invites(key)
    return web.json_response({"deleted": deleted, "failed": failed, "pending": not deleted and not failed})

async def api_blockworld_invite_info(request):
    user, error = api_user_or_error(request)
    if error is not None:
        return error
    username = telegram_app.bot.username if telegram_app is not None else ""
    if not username or not re.fullmatch(r"[A-Za-z0-9_]{5,32}", username):
        return web.json_response({"error": "Bot unavailable"}, status=503)
    return web.json_response({"botUsername": username}, headers={"Cache-Control": "no-store"})


async def api_blockworld_turn(request):
    user, error = api_user_or_error(request)
    if error is not None:
        return error

    app_name = os.getenv("BLOCKWORLD_METERED_APP", "").strip()
    api_key = os.getenv("BLOCKWORLD_METERED_API_KEY", "").strip()
    headers = {"Cache-Control": "no-store"}
    if not app_name or not api_key:
        # Alternative for an existing TURN account, configured privately in Render.
        turn_urls = [
            value for value in re.split(r"[\s,;]+", os.getenv("BLOCKWORLD_TURN_URLS", "").strip())
            if value.startswith(("turn:", "turns:"))
        ]
        turn_username = os.getenv("BLOCKWORLD_TURN_USERNAME", "").strip()
        turn_password = os.getenv("BLOCKWORLD_TURN_PASSWORD", "")
        if turn_urls and turn_username and turn_password:
            return web.json_response({
                "iceServers": [{"urls": turn_urls, "username": turn_username, "credential": turn_password}]
            }, headers=headers)
        return web.json_response({"error": "TURN not configured"}, status=503, headers=headers)
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9-]{0,62}", app_name):
        return web.json_response({"error": "TURN app name invalid"}, status=503, headers=headers)

    global _blockworld_turn_cache, _blockworld_turn_cache_until
    async with _blockworld_turn_lock:
        if _blockworld_turn_cache is not None and time.monotonic() < _blockworld_turn_cache_until:
            return web.json_response({"iceServers": _blockworld_turn_cache}, headers=headers)
        try:
            url = f"https://{app_name}.metered.live/api/v1/turn/credentials"
            async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=8)) as session:
                async with session.get(url, params={"apiKey": api_key}, allow_redirects=False) as response:
                    if response.status != 200:
                        return web.json_response({"error": "TURN provider unavailable"}, status=502, headers=headers)
                    payload = await response.json()
            servers = []
            for entry in payload if isinstance(payload, list) else []:
                if not isinstance(entry, dict):
                    continue
                urls = entry.get("urls", [])
                urls = [urls] if isinstance(urls, str) else urls
                if not isinstance(urls, list):
                    continue
                urls = [u for u in urls if isinstance(u, str) and u.startswith(("stun:", "stuns:", "turn:", "turns:"))]
                stun_urls = [u for u in urls if u.startswith(("stun:", "stuns:"))]
                turn_urls = [u for u in urls if u.startswith(("turn:", "turns:"))]
                if stun_urls:
                    servers.append({"urls": stun_urls})
                if turn_urls and isinstance(entry.get("username"), str) and entry["username"] and isinstance(entry.get("credential"), str) and entry["credential"]:
                    servers.append({"urls": turn_urls, "username": entry["username"], "credential": entry["credential"]})
            if not any("credential" in entry for entry in servers):
                return web.json_response({"error": "No TURN credentials available"}, status=502, headers=headers)
            _blockworld_turn_cache = servers
            _blockworld_turn_cache_until = time.monotonic() + 30
            return web.json_response({"iceServers": servers}, headers=headers)
        except (aiohttp.ClientError, asyncio.TimeoutError, ValueError):
            # Do not log provider URLs, which contain the API key.
            return web.json_response({"error": "TURN provider unavailable"}, status=502, headers=headers)


async def read_json(request):
    try:
        data = await request.json()

        if not isinstance(data, dict):
            raise ValueError("JSON должен быть объектом")

        return data

    except (
        json.JSONDecodeError,
        ValueError,
        TypeError,
    ):
        raise web.HTTPBadRequest(
            text="Некорректный JSON"
        )


# =========================================================
# GAME SOCIAL API
# =========================================================

def valid_game_nickname(value):
    nickname = str(value or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9_]{3,16}", nickname):
        return None
    return nickname


def game_profile_dict(row):
    return {
        "nickname": row["nickname"],
        "current_world": int(row["current_world"]),
        "unlocked_world": int(row["unlocked_world"]),
        "completed_quests": int(row["completed_quests"]),
        "merged_count": int(row["merged_count"]),
        "updated_at": row["updated_at"],
    }


async def api_game_profile(request):
    user, error = api_user_or_error(request)
    if error:
        return error

    body = await read_json(request)
    nickname = valid_game_nickname(body.get("nickname"))
    if not nickname:
        return web.json_response(
            {"error": "Ник должен содержать 3–16 символов: латинские буквы, цифры или _."},
            status=400,
        )

    progress = body.get("progress") or {}
    current_world = max(1, min(9, int(progress.get("currentWorld", 1) or 1)))
    unlocked_world = max(current_world, min(9, int(progress.get("unlockedWorld", 1) or 1)))
    completed_quests = max(0, min(1000, int(progress.get("completedQuests", 0) or 0)))
    merged_count = max(0, min(100000000, int(progress.get("mergedCount", 0) or 0)))
    now = datetime.now(timezone.utc).isoformat()

    try:
        with db() as conn:
            existing = conn.execute(
                "SELECT user_id FROM game_profiles WHERE user_id = ?",
                (user["id"],),
            ).fetchone()
            collision = conn.execute(
                "SELECT user_id FROM game_profiles WHERE nickname = ? COLLATE NOCASE AND user_id != ?",
                (nickname, user["id"]),
            ).fetchone()
            if collision:
                return web.json_response({"error": "Этот ник уже занят. Выбери другой."}, status=409)

            if existing:
                conn.execute("""
                    UPDATE game_profiles
                    SET nickname = ?,
                        current_world = ?,
                        unlocked_world = MAX(unlocked_world, ?),
                        completed_quests = ?,
                        merged_count = ?,
                        updated_at = ?
                    WHERE user_id = ?
                """, (nickname, current_world, unlocked_world, completed_quests, merged_count, now, user["id"]))
            else:
                conn.execute("""
                    INSERT INTO game_profiles
                    (user_id, nickname, current_world, unlocked_world, completed_quests, merged_count, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                """, (user["id"], nickname, current_world, unlocked_world, completed_quests, merged_count, now))
    except (ValueError, TypeError):
        return web.json_response({"error": "Некорректные данные прогресса."}, status=400)
    except sqlite3.IntegrityError:
        return web.json_response({"error": "Этот ник уже занят. Выбери другой."}, status=409)

    with db() as conn:
        row = conn.execute("SELECT * FROM game_profiles WHERE user_id = ?", (user["id"],)).fetchone()
    return web.json_response({"profile": game_profile_dict(row)})


async def api_game_friends(request):
    user, error = api_user_or_error(request)
    if error:
        return error

    with db() as conn:
        own = conn.execute("SELECT * FROM game_profiles WHERE user_id = ?", (user["id"],)).fetchone()
        if not own:
            return web.json_response({"error": "Сначала придумай игровой ник в профиле."}, status=409)

        friends = conn.execute("""
            SELECT p.* FROM game_profiles p
            JOIN game_friendships f
              ON ((f.requester_id = ? AND f.addressee_id = p.user_id)
               OR (f.addressee_id = ? AND f.requester_id = p.user_id))
            WHERE f.status = 'accepted'
            ORDER BY p.nickname COLLATE NOCASE
        """, (user["id"], user["id"])).fetchall()

        incoming = conn.execute("""
            SELECT f.id, p.nickname FROM game_friendships f
            JOIN game_profiles p ON p.user_id = f.requester_id
            WHERE f.addressee_id = ? AND f.status = 'pending'
            ORDER BY f.created_at DESC
        """, (user["id"],)).fetchall()

        outgoing = conn.execute("""
            SELECT p.nickname FROM game_friendships f
            JOIN game_profiles p ON p.user_id = f.addressee_id
            WHERE f.requester_id = ? AND f.status = 'pending'
            ORDER BY f.created_at DESC
        """, (user["id"],)).fetchall()

    return web.json_response({
        "profile": game_profile_dict(own),
        "friends": [game_profile_dict(row) for row in friends],
        "incoming": [{"id": row["id"], "nickname": row["nickname"]} for row in incoming],
        "outgoing": [row["nickname"] for row in outgoing],
    })


async def api_game_friend_search(request):
    user, error = api_user_or_error(request)
    if error:
        return error
    body = await read_json(request)
    nickname = valid_game_nickname(body.get("nickname"))
    if not nickname:
        return web.json_response({"error": "Введи ник из 3–16 символов."}, status=400)

    with db() as conn:
        row = conn.execute(
            "SELECT * FROM game_profiles WHERE nickname = ? COLLATE NOCASE AND user_id != ?",
            (nickname, user["id"]),
        ).fetchone()
    if not row:
        return web.json_response({"error": "Игрок с таким ником не найден."}, status=404)
    # До принятия заявки показываем только ник; прогресс доступен друзьям.
    return web.json_response({"player": {"nickname": row["nickname"]}})


async def api_game_friend_request(request):
    user, error = api_user_or_error(request)
    if error:
        return error
    body = await read_json(request)
    nickname = valid_game_nickname(body.get("nickname"))
    if not nickname:
        return web.json_response({"error": "Проверь игровой ник."}, status=400)

    now = datetime.now(timezone.utc).isoformat()
    with db() as conn:
        target = conn.execute(
            "SELECT user_id FROM game_profiles WHERE nickname = ? COLLATE NOCASE",
            (nickname,),
        ).fetchone()
        if not target:
            return web.json_response({"error": "Игрок не найден. Попроси его сначала создать ник."}, status=404)
        target_id = int(target["user_id"])
        if target_id == user["id"]:
            return web.json_response({"error": "Нельзя добавить самого себя."}, status=400)

        existing = conn.execute("""
            SELECT id, status FROM game_friendships
            WHERE (requester_id = ? AND addressee_id = ?)
               OR (requester_id = ? AND addressee_id = ?)
        """, (user["id"], target_id, target_id, user["id"])).fetchone()

        if existing:
            if existing["status"] == "accepted":
                return web.json_response({"message": "Вы уже друзья."})
            if existing["status"] == "pending":
                return web.json_response({"message": "Заявка уже отправлена или ожидает твоего ответа."})
            conn.execute("DELETE FROM game_friendships WHERE id = ?", (existing["id"],))

        conn.execute("""
            INSERT INTO game_friendships
            (requester_id, addressee_id, status, created_at)
            VALUES (?, ?, 'pending', ?)
        """, (user["id"], target_id, now))
    return web.json_response({"message": "Заявка в друзья отправлена."})


async def api_game_friend_respond(request):
    user, error = api_user_or_error(request)
    if error:
        return error
    body = await read_json(request)
    try:
        request_id = int(body.get("request_id", 0))
    except (TypeError, ValueError):
        request_id = 0
    accept = body.get("accept") is True

    with db() as conn:
        row = conn.execute("""
            SELECT id FROM game_friendships
            WHERE id = ? AND addressee_id = ? AND status = 'pending'
        """, (request_id, user["id"])).fetchone()
        if not row:
            return web.json_response({"error": "Заявка не найдена или уже обработана."}, status=404)
        if accept:
            conn.execute("UPDATE game_friendships SET status = 'accepted' WHERE id = ?", (request_id,))
        else:
            conn.execute("DELETE FROM game_friendships WHERE id = ?", (request_id,))
    return web.json_response({"message": "Заявка принята." if accept else "Заявка отклонена."})


# =========================================================
# IFRAGMENT API
# =========================================================

async def ifragment_request(method, path, **kwargs):
    if not IFRAGMENT_API_KEY:
        raise RuntimeError(
            "Не настроен IFRAGMENT_API_KEY."
        )

    headers = kwargs.pop(
        "headers",
        {},
    )

    headers["X-API-Key"] = IFRAGMENT_API_KEY

    timeout = aiohttp.ClientTimeout(total=20)

    async with aiohttp.ClientSession(
        timeout=timeout,
    ) as session:

        async with session.request(
            method,
            IFRAGMENT_BASE_URL + path,
            headers=headers,
            **kwargs,
        ) as response:

            body = await response.text()

            if response.status < 200 or response.status >= 300:
                logger.error(
                    "iFragment API error %s: %s",
                    response.status,
                    body[:1000],
                )

                raise RuntimeError(
                    f"iFragment API вернул ошибку {response.status}"
                )

            try:
                return json.loads(body) if body else {}

            except json.JSONDecodeError:
                raise RuntimeError(
                    "iFragment вернул некорректный JSON."
                )


async def check_recipient(
    username,
    product="STARS",
    months=None,
):
    product = str(
        product or "STARS"
    ).upper()

    params = {
        "username": username.lstrip("@"),
        "product": product,
    }

    if product == "PREMIUM":
        if months not in (3, 6, 12):
            raise ValueError(
                "Для Premium выбери 3, 6 или 12 месяцев."
            )

        params["months"] = months

    elif product != "STARS":
        raise ValueError("Неизвестный продукт.")

    result = await ifragment_request(
        "GET",
        "/recipients/lookup",
        params=params,
    )

    data = result.get(
        "data",
        result,
    )

    return (
        bool(
            data.get("found")
            and data.get("eligible")
        ),
        data.get("name"),
    )


async def create_ifragment_order(order):
    order_id = order["id"]

    product = str(
        order["product"] or "STARS"
    ).upper()

    payload = {
        "product": product,
        "username": order["username"].lstrip("@"),
        "externalId": order_id,
    }

    if product == "PREMIUM":
        payload["months"] = int(
            order["months"]
        )

    else:
        payload["quantity"] = int(
            order["quantity"]
        )

    result = await ifragment_request(
        "POST",
        "/orders",
        headers={
            "Idempotency-Key": f"stars-shop-{order_id}",
            "Content-Type": "application/json",
        },
        json=payload,
    )

    data = result.get(
        "data",
        result,
    )

    supplier_order_id = data.get("id")

    status = str(
        data.get("status", "QUEUED")
    ).upper()

    update_order(
        order_id,
        status,
        supplier_order_id,
    )

    return status, supplier_order_id


# =========================================================
# MINI APP API: CHECK RECIPIENT
# =========================================================

async def api_check_recipient(request):
    user, error = api_user_or_error(request)

    if error:
        return error

    body = await read_json(request)

    username = valid_username(
        body.get("username")
    )

    product = str(
        body.get("product", "STARS")
    ).upper()

    months = body.get("months")

    if not username:
        return web.json_response(
            {"error": "Проверь Telegram username."},
            status=400,
        )

    if product not in ("STARS", "PREMIUM"):
        return web.json_response(
            {"error": "Неизвестный продукт."},
            status=400,
        )

    if product == "PREMIUM":
        try:
            months = int(months)

        except (TypeError, ValueError):
            months = 0

        if months not in (3, 6, 12):
            return web.json_response(
                {
                    "error": (
                        "Выбери Premium на 3, 6 или 12 месяцев."
                    )
                },
                status=400,
            )

    try:
        eligible, recipient_name = await check_recipient(
            username,
            product,
            months,
        )

    except Exception:
        logger.exception(
            "Ошибка проверки получателя через Mini App"
        )

        return web.json_response(
            {
                "error": (
                    "Не удалось проверить получателя. "
                    "Попробуй позже."
                )
            },
            status=502,
        )

    if not eligible:
        message = (
            "Premium нельзя подарить этому аккаунту. "
            "Возможно, Premium уже активен или аккаунт не подходит."
            if product == "PREMIUM"
            else "Получатель не найден или не подходит для Stars."
        )

        return web.json_response(
            {
                "eligible": False,
                "username": username,
                "name": recipient_name,
                "product": product,
                "months": months,
                "error": message,
            },
            status=404,
        )

    return web.json_response({
        "eligible": True,
        "username": username,
        "name": recipient_name,
        "product": product,
        "months": months,
        "message": "Получатель проверен.",
    })


# =========================================================
# MINI APP API: CREATE ORDER
# =========================================================

async def api_create_order(request):
    user, error = api_user_or_error(request)

    if error:
        return error

    if not PAYMENT_DETAILS:
        return web.json_response(
            {
                "error": (
                    "Оплата временно не настроена. "
                    "Не отправляй деньги."
                )
            },
            status=503,
        )

    body = await read_json(request)

    product = str(
        body.get("product", "STARS")
    ).upper()

    username = valid_username(
        body.get("username")
    )

    if not username:
        return web.json_response(
            {"error": "Проверь Telegram username."},
            status=400,
        )

    if product == "STARS":
        package_id = str(
            body.get("package_id")
            or body.get("quantity")
            or ""
        ).strip()

        if package_id not in PACKAGES:
            return web.json_response(
                {"error": "Неизвестный пакет Stars."},
                status=400,
            )

        package = PACKAGES[package_id]

        quantity = package["stars"]
        months = None
        price = package["price"]

    elif product == "PREMIUM":
        try:
            months = int(
                body.get("months", 0)
            )

        except (TypeError, ValueError):
            months = 0

        if months not in (3, 6, 12):
            return web.json_response(
                {
                    "error": (
                        "Выбери Premium на 3, 6 или 12 месяцев."
                    )
                },
                status=400,
            )

        package = PREMIUM_PACKAGES[
            str(months)
        ]

        package_id = package["package_id"]
        quantity = 0
        price = package["price"]

    else:
        return web.json_response(
            {"error": "Неизвестный продукт."},
            status=400,
        )

    try:
        eligible, recipient_name = await check_recipient(
            username,
            product,
            months,
        )

    except Exception:
        logger.exception(
            "Ошибка проверки получателя при создании заказа"
        )

        return web.json_response(
            {
                "error": (
                    "Не удалось проверить получателя. "
                    "Заказ не создан."
                )
            },
            status=502,
        )

    if not eligible:
        message = (
            "Premium нельзя подарить этому аккаунту. "
            "Возможно, Premium уже активен или аккаунт не подходит."
            if product == "PREMIUM"
            else "Получатель не найден или не подходит для Stars."
        )

        return web.json_response(
            {"error": message},
            status=400,
        )

    order_id = uuid.uuid4().hex

    with db() as conn:
        conn.execute(
            """
            INSERT INTO orders (
                id,
                buyer_id,
                username,
                package_id,
                quantity,
                price,
                status,
                created_at,
                product,
                months
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                order_id,
                user["id"],
                username,
                package_id,
                quantity,
                price,
                "WAITING_PAYMENT",
                datetime.now(timezone.utc).isoformat(),
                product,
                months,
            ),
        )

    order_info = {
        "id": order_id,
        "username": username,
        "product": product,
        "quantity": (
            quantity
            if product == "STARS"
            else None
        ),
        "months": months,
        "price": price,
        "status": "WAITING_PAYMENT",
        "recipient_name": recipient_name,
    }

    return web.json_response(
        {
            "success": True,
            "order": order_info,
            "payment_details": PAYMENT_DETAILS,
            "message": (
                "Заказ создан. После перевода сообщи об оплате."
            ),
        },
        status=201,
    )


# =========================================================
# PAYMENT NOTIFICATION
# =========================================================

async def notify_admin_payment(order):
    keyboard = InlineKeyboardMarkup([
        [
            InlineKeyboardButton(
                "✅ Подтвердить заказ",
                callback_data=f"paid_{order['id']}",
            ),
        ],
        [
            InlineKeyboardButton(
                "🧑 Я сам",
                callback_data=f"manual_{order['id']}",
            ),
        ],
        [
            InlineKeyboardButton(
                "❌ Отклонить",
                callback_data=f"reject_{order['id']}",
            ),
        ],
    ])

    await send_admin_message(
        "💳 Покупатель сообщил об оплате!\n\n"
        f"Заказ: {order['id']}\n"
        f"Товар: {product_text(order)}\n"
        f"Сумма: {format_price(order['price'])}\n"
        f"Получатель: {order['username']}\n"
        f"Покупатель Telegram ID: {order['buyer_id']}\n\n"
        "⚠️ Проверь реальное поступление денег в банке "
        "перед подтверждением.",
        reply_markup=keyboard,
    )


# =========================================================
# MINI APP API: REPORT PAYMENT
# =========================================================

async def api_report_payment(request):
    user, error = api_user_or_error(request)

    if error:
        return error

    order_id = request.match_info.get(
        "order_id",
        "",
    )

    if not valid_order_id(order_id):
        return web.json_response(
            {"error": "Некорректный номер заказа."},
            status=400,
        )

    order = get_order(order_id)

    if (
        not order
        or order["buyer_id"] != user["id"]
    ):
        return web.json_response(
            {"error": "Заказ не найден."},
            status=404,
        )

    with db() as conn:
        result = conn.execute(
            """
            UPDATE orders
            SET status = 'PAYMENT_REPORTED'
            WHERE id = ?
              AND buyer_id = ?
              AND status = 'WAITING_PAYMENT'
            """,
            (
                order_id,
                user["id"],
            ),
        )

        if result.rowcount != 1:
            current = get_order(order_id)

            return web.json_response(
                {
                    "error": (
                        "Заявка уже отправлена или заказ обработан."
                    ),
                    "status": (
                        current["status"]
                        if current
                        else "UNKNOWN"
                    ),
                },
                status=409,
            )

    try:
        await notify_admin_payment(
            get_order(order_id)
        )

    except Exception:
        logger.exception(
            "Не удалось отправить заявку администратору"
        )

        update_order(
            order_id,
            "WAITING_PAYMENT",
        )

        return web.json_response(
            {
                "error": (
                    "Не удалось отправить заявку. "
                    "Попробуй ещё раз."
                )
            },
            status=503,
        )

    return web.json_response({
        "success": True,
        "status": "PAYMENT_REPORTED",
        "message": "Заявка отправлена администратору.",
    })


# =========================================================
# MINI APP API: ORDER HISTORY
# =========================================================

async def api_order_history(request):
    user, error = api_user_or_error(request)

    if error:
        return error

    try:
        limit = int(
            request.query.get("limit", "5000")
        )

    except (ValueError, TypeError):
        limit = 5000

    limit = max(
        1,
        min(limit, 5000),
    )

    with db() as conn:
        rows = conn.execute(
            """
            SELECT *
            FROM orders
            WHERE buyer_id = ?
            ORDER BY created_at DESC
            LIMIT ?
            """,
            (
                user["id"],
                limit,
            ),
        ).fetchall()

    # Не показываем неуспешные и отменённые заказы.
    visible_orders = [
        order_to_dict(row)
        for row in rows
        if not is_hidden_order(row)
    ]

    return web.json_response({
        "orders": visible_orders,
    })


# =========================================================
# MINI APP API: SINGLE ORDER STATUS
# =========================================================

async def api_order_status(request):
    user, error = api_user_or_error(request)

    if error:
        return error

    order_id = request.match_info.get(
        "order_id",
        "",
    )

    if not valid_order_id(order_id):
        return web.json_response(
            {"error": "Некорректный номер заказа."},
            status=400,
        )

    order = get_order(order_id)

    if (
        not order
        or order["buyer_id"] != user["id"]
    ):
        return web.json_response(
            {"error": "Заказ не найден."},
            status=404,
        )

    if is_hidden_order(order):
        return web.json_response(
            {"error": "Заказ не найден."},
            status=404,
        )

    return web.json_response({
        "order": order_to_dict(order),
    })


# =========================================================
# TELEGRAM MENU
# =========================================================

SHOP_BUTTON_TEXT = "⭐ Открыть магазин"

CATALOG_MENU = {
    "tg": ("✈️ Telegram", (("⭐ Звёзды", 0), ("💎 Premium", 1), ("🎁 Подарки", 2))),
    "ml": ("💎 Mobile Legends", (("💠 Алмазы", 0), ("🎟 Пропуски", 1))),
    "pubg": ("🎮 PUBG Mobile", (("🪙 UC", 0), ("👑 Prime", 1), ("🎁 Наборы", 2), ("🎟 Royale Pass", 3), ("🪙 WOW Coins", 4))),
    "gi": ("✨ Genshin Impact", (("🔷 Кристаллы", 0), ("🌙 Благословение", 1))),
    "rb": ("🎮 Roblox", (("🎁 Подарочные карты", 0),)),
}
CATALOG_COMMANDS = {"telegram": "tg", "ml": "ml", "pubg": "pubg", "genshin": "gi", "roblox": "rb"}
CATALOG_BACK = "← Назад"
CATALOG_LABELS = {label: key for key, (label, _) in CATALOG_MENU.items()}
CATALOG_TEXTS = set(CATALOG_LABELS) | {CATALOG_BACK, "🛒 Купить звёзды", "💎 Купить Premium"} | {
    text for _, (_, categories) in CATALOG_MENU.items() for text, _ in categories
}
CATALOG_PATTERN = r"^(?:" + "|".join(re.escape(t) for t in sorted(CATALOG_TEXTS)) + r")$"


def catalog_keyboard(category=None):
    if category not in CATALOG_MENU:
        rows = [
            [CATALOG_MENU["tg"][0], CATALOG_MENU["ml"][0]],
            [CATALOG_MENU["pubg"][0], CATALOG_MENU["gi"][0]],
            [CATALOG_MENU["rb"][0]],
            ["🆘 Поддержка"],
        ]
    else:
        labels = [text for text, _ in CATALOG_MENU[category][1]]
        rows = [labels[i:i+2] for i in range(0, len(labels), 2)]
        rows.append([CATALOG_BACK, "🆘 Поддержка"])
    return ReplyKeyboardMarkup([[KeyboardButton(t) for t in row] for row in rows], resize_keyboard=True)


async def catalog_home(update: Update, context: ContextTypes.DEFAULT_TYPE):
    if update.effective_chat.type != "private":
        return
    context.user_data.pop("support_mode", None)
    context.user_data.pop("catalog_category", None)
    await show_private_menu(update.effective_message, context, db,
        "🛍 Выбери нужную категорию:",
        reply_markup=catalog_keyboard(), remove_input=not bool(update.callback_query),
    )


async def catalog_category_menu(update: Update, context: ContextTypes.DEFAULT_TYPE, category: str):
    if update.effective_chat.type != "private" or category not in CATALOG_MENU:
        return
    context.user_data.pop("support_mode", None)
    context.user_data["catalog_category"] = category
    await show_private_menu(update.effective_message, context, db,
        CATALOG_MENU[category][0] + "\nВыбери раздел:",
        reply_markup=catalog_keyboard(category), remove_input=not bool(update.callback_query),
    )


async def catalog_category_command(update: Update, context: ContextTypes.DEFAULT_TYPE):
    command = (update.effective_message.text or "").split()[0].split("@")[0].lstrip("/")
    category = CATALOG_COMMANDS.get(command)
    if category:
        await catalog_category_menu(update, context, category)


async def catalog_open_group(update: Update, context: ContextTypes.DEFAULT_TYPE, category: str, group_index: int):
    if update.effective_chat.type != "private" or category not in CATALOG_MENU:
        return
    context.user_data.pop("support_mode", None)
    groups = CATALOG_MENU[category][1]
    label = next((name for name, index in groups if index == group_index), None)
    if label is None:
        return
    context.user_data["catalog_category"] = category
    await show_private_menu(update.effective_message, context, db,
        CATALOG_MENU[category][0] + " · " + label + "\nОткрой каталог. Оплата пока готовится.",
        reply_markup=InlineKeyboardMarkup([[
            InlineKeyboardButton("🛍 Открыть раздел", web_app=WebAppInfo(url=f"{SHOP_URL}?section={category}&tab={group_index}"))
        ], [
            InlineKeyboardButton("← Назад", callback_data=f"catalog:back:{category}"),
            InlineKeyboardButton("🏠 Главное меню", callback_data="catalog:home"),
        ]]),
    )


async def catalog_menu_router(update: Update, context: ContextTypes.DEFAULT_TYPE):
    text = (update.effective_message.text or "").strip()
    if text == CATALOG_BACK:
        return await catalog_home(update, context)
    if text in CATALOG_LABELS:
        return await catalog_category_menu(update, context, CATALOG_LABELS[text])
    if text == "🛒 Купить звёзды":
        return await catalog_open_group(update, context, "tg", 0)
    if text == "💎 Купить Premium" and context.user_data.get("catalog_category") != "tg":
        return await catalog_open_group(update, context, "tg", 1)
    category = context.user_data.get("catalog_category")
    if category in CATALOG_MENU:
        for name, idx in CATALOG_MENU[category][1]:
            if text == name:
                return await catalog_open_group(update, context, category, idx)
    return await catalog_home(update, context)


async def catalog_return(update: Update, context: ContextTypes.DEFAULT_TYPE):
    if update.effective_chat.type != "private":
        return
    query = update.callback_query
    await query.answer()
    if query.data == "catalog:home":
        return await catalog_home(update, context)
    category = query.data.rsplit(":", 1)[-1]
    if category in CATALOG_MENU:
        return await catalog_category_menu(update, context, category)


async def catalog_prices(update: Update, context: ContextTypes.DEFAULT_TYPE):
    if update.effective_chat.type != "private":
        return
    context.user_data.pop("support_mode", None)
    await show_private_menu(update.effective_message, context, db,
        "💰 Цены уточняются. Актуальные товары можно посмотреть в каталоге.",
        reply_markup=InlineKeyboardMarkup([[
            InlineKeyboardButton("🛍 Открыть каталог", web_app=WebAppInfo(url=SHOP_URL))
        ], [InlineKeyboardButton("🏠 Главное меню", callback_data="catalog:home")]]),
    )



async def show_shop_link(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
):
    # A reply-keyboard Web App never receives Telegram account data.
    # Use an inline launch in this private chat instead.
    if update.effective_chat.type != "private":
        return
    await show_private_menu(update.effective_message, context, db,
        "🛍 Открывай магазин напрямую кнопкой ниже или через «Магазин» рядом с полем сообщения.",
        reply_markup=InlineKeyboardMarkup([[
            InlineKeyboardButton(
                "🛍 Открыть магазин",
                web_app=WebAppInfo(url=SHOP_URL),
            )
        ], [InlineKeyboardButton("🏠 Главное меню", callback_data="catalog:home")]]),
    )


async def start(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
):
    context.user_data.pop("support_mode", None)
    payload = context.args[0] if context.args else ""
    nr_match = re.fullmatch(r"nr_(NR[0-9A-F]{8})", payload, re.IGNORECASE)
    if nr_match and update.effective_chat.type == "private":
        room = nr_match.group(1).upper()
        invite_url = f"{SHOP_URL}?nr_room={room}"
        await update.effective_message.reply_text(
            f"🏎 Night Run\nПриглашение в гонку · {room}",
            reply_markup=InlineKeyboardMarkup([[
                InlineKeyboardButton(
                    "🏎 Войти в комнату",
                    web_app=WebAppInfo(url=invite_url),
                )
            ]]),
        )
        return
    match = re.fullmatch(r"bw_(BW[A-Z0-9]{4,20})(?:_([A-F0-9]{24}))?", payload, re.IGNORECASE)
    if match and update.effective_chat.type == "private":
        room = match.group(1).upper()
        ticket = (match.group(2) or "").upper()
        invite_url = f"{SHOP_URL}?bw_room={room}"
        if ticket:
            invite_url += f"&bw_ticket={ticket}"
        text = (
            "🎮 Block World\nОдноразовое приглашение. Действует 15 минут."
            if ticket else f"🎮 Block World\nКомната: {room}"
        )
        await update.effective_message.reply_text(
            text,
            reply_markup=InlineKeyboardMarkup([[
                InlineKeyboardButton(
                    "🎮 Войти в комнату",
                    web_app=WebAppInfo(url=invite_url),
                )
            ]]),
        )
        return
    context.user_data.pop("catalog_category", None)
    await show_private_menu(update.effective_message, context, db,
        "⭐ Добро пожаловать в Mirohodec Shop!\n\n"
        "Telegram Stars, Premium, подарки и игровой донат в одном месте.\n\n"
        "Выбери категорию в меню ниже.",
        reply_markup=catalog_keyboard(), permanent=True,
    )

async def prices(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
):
    lines = [
        "⭐ Цены Mirohodec Shop\n"
    ]

    for package_id in PACKAGES:
        lines.append(
            "⭐ " + package_text(package_id)
        )

    lines += [
        "",
        "💎 Telegram Premium",
    ]

    for months, package in PREMIUM_PACKAGES.items():
        lines.append(
            f"💎 {months} мес. — "
            f"{format_price(package['price'])}"
        )

    await update.effective_message.reply_text(
        "\n".join(lines)
    )


async def support(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
):
    if admin_id():
        context.user_data["support_mode"] = True
        await show_private_menu(update.effective_message, context, db,
            "🆘 Поддержка Mirohodec Shop\n\n"
            "Напиши, что случилось или какой у тебя вопрос. "
            "Я передам сообщения администратору, а его ответы доставлю сюда.\n\n"
            "Чтобы выйти из режима поддержки, отправь /cancel."
        )
        return

    if SUPPORT_USERNAME:
        keyboard = InlineKeyboardMarkup([[
            InlineKeyboardButton(
                "💬 Написать в поддержку",
                url=f"https://t.me/{SUPPORT_USERNAME}",
            )
        ]])
        text = (
            "🆘 Поддержка Mirohodec Shop\n\n"
            f"Связаться напрямую: @{SUPPORT_USERNAME}"
        )
    else:
        keyboard = None
        text = "Поддержка временно недоступна. Попробуй позже."

    await show_private_menu(update.effective_message, context, db,
        text,
        reply_markup=keyboard,
    )


async def support_router(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
):
    message = update.effective_message
    if not message:
        return

    # Ответ администратора на сообщение поддержки доставляется автору.
    target_admin = admin_id()
    if target_admin and message.chat_id == target_admin:
        replied = message.reply_to_message
        if not replied:
            return

        with db() as conn:
            ticket = conn.execute(
                "SELECT user_id FROM support_inbox WHERE admin_message_id = ?",
                (replied.message_id,),
            ).fetchone()

        if not ticket:
            return

        user_id = int(ticket["user_id"])
        try:
            await telegram_app.bot.send_message(
                chat_id=user_id,
                text=(
                    "💬 Ответ поддержки Mirohodec Shop:\n\n"
                    + (message.text or message.caption or "[Сообщение без текста]")
                ),
            )
            await message.reply_text("✅ Ответ отправлен клиенту.")
        except Exception:
            logger.exception("Не удалось отправить ответ поддержки пользователю %s", user_id)
            await message.reply_text("❌ Не удалось доставить ответ клиенту.")
        return

    # Обычные сообщения пользователей пересылаются администратору
    # только после явного входа в режим /support.
    if not context.user_data.get("support_mode"):
        return

    # Не отправляем саму кнопку открытия поддержки как обращение.
    if message.text in ("🆘 Поддержка",):
        return

    if message.text and message.text.startswith("/"):
        return

    user = update.effective_user
    display_name = " ".join(
        part for part in [user.first_name, user.last_name] if part
    ) or "Без имени"
    username = f"@{user.username}" if user.username else "не указан"
    body = message.text or message.caption or "[Пользователь отправил вложение]"

    try:
        admin_message = await telegram_app.bot.send_message(
            chat_id=target_admin,
            text=(
                "🆘 Новое обращение в поддержку Mirohodec Shop\n"
                f"👤 {display_name} ({username})\n"
                f"🆔 ID: {user.id}\n\n"
                f"{body}\n\n"
                "↩️ Ответь на это сообщение через Reply, "
                "и бот доставит ответ пользователю."
            ),
        )
        with db() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO support_inbox "
                "(admin_message_id, user_id, created_at) VALUES (?, ?, ?)",
                (
                    admin_message.message_id,
                    user.id,
                    datetime.now(timezone.utc).isoformat(),
                ),
            )
        await message.reply_text(
            "✅ Сообщение передано поддержке. Ответ придёт сюда."
        )
    except Exception:
        logger.exception("Не удалось передать обращение в поддержку")
        await message.reply_text(
            "❌ Не получилось отправить сообщение. Попробуй ещё раз позже."
        )


# =========================================================
# STARS PURCHASE FLOW
# =========================================================

async def buy(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
):
    buttons = []

    for package_id, package in PACKAGES.items():
        buttons.append([
            InlineKeyboardButton(
                f"⭐ {package['stars']} — "
                f"{format_price(package['price'])}",
                callback_data=f"pkg_{package_id}",
            )
        ])

    buttons.append([
        InlineKeyboardButton(
            "❌ Отмена",
            callback_data="cancel_order",
        )
    ])

    await update.effective_message.reply_text(
        "🛒 Выбери пакет звёзд:",
        reply_markup=InlineKeyboardMarkup(buttons),
    )

    return CHOOSE_PACKAGE


async def choose_package(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
):
    query = update.callback_query

    await query.answer()

    if query.data == "cancel_order":
        await query.edit_message_text(
            "Заказ отменён."
        )

        context.user_data.pop(
            "package_id",
            None,
        )

        return ConversationHandler.END

    package_id = query.data.removeprefix("pkg_")

    if package_id not in PACKAGES:
        await query.edit_message_text(
            "Неизвестный пакет."
        )

        return ConversationHandler.END

    context.user_data["package_id"] = package_id

    await query.edit_message_text(
        f"Выбрано: {package_text(package_id)}\n\n"
        "Отправь Telegram username получателя.\n"
        "Например: @username\n\n"
        "Не отправляй пароль или код входа."
    )

    return ENTER_USERNAME


async def enter_username(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
):
    username = valid_username(
        update.effective_message.text
    )

    if not username:
        await update.effective_message.reply_text(
            "Проверь username. Отправь его в формате @username."
        )

        return ENTER_USERNAME

    package_id = context.user_data.get(
        "package_id"
    )

    if package_id not in PACKAGES:
        await update.effective_message.reply_text(
            "Сессия заказа закончилась. Начни заново: /buy"
        )

        return ConversationHandler.END

    await update.effective_message.reply_text(
        "⏳ Проверяю получателя через iFragment..."
    )

    try:
        eligible, recipient_name = await check_recipient(
            username,
            "STARS",
        )

    except Exception:
        logger.exception(
            "Ошибка проверки получателя Stars"
        )

        await update.effective_message.reply_text(
            "Не удалось проверить получателя. Попробуй позже."
        )

        return ConversationHandler.END

    if not eligible:
        await update.effective_message.reply_text(
            "❌ Этот получатель не найден или не подходит для Stars."
        )

        return ConversationHandler.END

    if not PAYMENT_DETAILS:
        await update.effective_message.reply_text(
            "Оплата пока не настроена. Не отправляй деньги."
        )

        return ConversationHandler.END

    package = PACKAGES[package_id]
    order_id = uuid.uuid4().hex

    with db() as conn:
        conn.execute(
            """
            INSERT INTO orders (
                id,
                buyer_id,
                username,
                package_id,
                quantity,
                price,
                status,
                created_at,
                product,
                months
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'STARS', NULL)
            """,
            (
                order_id,
                update.effective_user.id,
                username,
                package_id,
                package["stars"],
                package["price"],
                "WAITING_PAYMENT",
                datetime.now(timezone.utc).isoformat(),
            ),
        )

    buyer_keyboard = InlineKeyboardMarkup([[
        InlineKeyboardButton(
            "✅ Я оплатил",
            callback_data=f"buyer_paid_{order_id}",
        )
    ]])

    await update.effective_message.reply_text(
        "✅ Получатель проверен!\n\n"
        f"Номер заказа: {order_id}\n"
        f"Пакет: {package_text(package_id)}\n"
        f"Получатель: {username}\n"
        f"Имя получателя: {recipient_name or 'не указано'}\n\n"
        "💳 Способ оплаты:\n"
        f"{PAYMENT_DETAILS}\n\n"
        "После перевода нажми «Я оплатил». "
        "Администратор проверит поступление денег.",
        reply_markup=buyer_keyboard,
    )

    context.user_data.pop(
        "package_id",
        None,
    )

    return ConversationHandler.END


# =========================================================
# PREMIUM PURCHASE FLOW
# =========================================================

async def buy_premium(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
):
    buttons = []

    for months, package in PREMIUM_PACKAGES.items():
        buttons.append([
            InlineKeyboardButton(
                f"💎 {months} мес. — "
                f"{format_price(package['price'])}",
                callback_data=f"premium_{months}",
            )
        ])

    buttons.append([
        InlineKeyboardButton(
            "❌ Отмена",
            callback_data="cancel_premium",
        )
    ])

    await update.effective_message.reply_text(
        "💎 Выбери срок Telegram Premium:",
        reply_markup=InlineKeyboardMarkup(buttons),
    )

    return CHOOSE_PREMIUM


async def choose_premium(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
):
    query = update.callback_query

    await query.answer()

    if query.data == "cancel_premium":
        await query.edit_message_text(
            "Заказ Premium отменён."
        )

        context.user_data.pop(
            "premium_months",
            None,
        )

        return ConversationHandler.END

    months_text = query.data.removeprefix(
        "premium_"
    )

    if months_text not in PREMIUM_PACKAGES:
        await query.edit_message_text(
            "Неизвестный срок Premium."
        )

        return ConversationHandler.END

    months = int(months_text)

    context.user_data["premium_months"] = months

    package = PREMIUM_PACKAGES[months_text]

    await query.edit_message_text(
        f"💎 Выбрано: Telegram Premium на {months} мес.\n"
        f"Стоимость: {format_price(package['price'])}\n\n"
        "Теперь отправь Telegram username получателя.\n"
        "Например: @username\n\n"
        "Не отправляй пароль или код входа."
    )

    return ENTER_PREMIUM_USERNAME


async def enter_premium_username(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
):
    username = valid_username(
        update.effective_message.text
    )

    if not username:
        await update.effective_message.reply_text(
            "❌ Проверь username. Отправь его в формате @username."
        )

        return ENTER_PREMIUM_USERNAME

    months = context.user_data.get(
        "premium_months"
    )

    if months not in (3, 6, 12):
        await update.effective_message.reply_text(
            "Сессия заказа закончилась. "
            "Начни заново: «💎 Купить Premium»."
        )

        return ConversationHandler.END

    if not PAYMENT_DETAILS:
        await update.effective_message.reply_text(
            "Оплата пока не настроена. Не отправляй деньги."
        )

        return ConversationHandler.END

    await update.effective_message.reply_text(
        "⏳ Проверяю возможность подарить Premium..."
    )

    try:
        eligible, recipient_name = await check_recipient(
            username,
            "PREMIUM",
            months,
        )

    except Exception:
        logger.exception(
            "Ошибка проверки получателя Premium"
        )

        await update.effective_message.reply_text(
            "Не удалось проверить получателя. Попробуй позже."
        )

        return ConversationHandler.END

    if not eligible:
        await update.effective_message.reply_text(
            "❌ Этому аккаунту нельзя подарить Premium. "
            "Возможно, подписка уже активна или аккаунт не подходит."
        )

        return ConversationHandler.END

    package = PREMIUM_PACKAGES[
        str(months)
    ]

    order_id = uuid.uuid4().hex

    with db() as conn:
        conn.execute(
            """
            INSERT INTO orders (
                id,
                buyer_id,
                username,
                package_id,
                quantity,
                price,
                status,
                created_at,
                product,
                months
            )
            VALUES (?, ?, ?, ?, 0, ?, ?, ?, 'PREMIUM', ?)
            """,
            (
                order_id,
                update.effective_user.id,
                username,
                package["package_id"],
                package["price"],
                "WAITING_PAYMENT",
                datetime.now(timezone.utc).isoformat(),
                months,
            ),
        )

    buyer_keyboard = InlineKeyboardMarkup([[
        InlineKeyboardButton(
            "✅ Я оплатил",
            callback_data=f"buyer_paid_{order_id}",
        )
    ]])

    await update.effective_message.reply_text(
        "✅ Получатель проверен!\n\n"
        f"Номер заказа: {order_id}\n"
        f"Товар: Telegram Premium — {months} мес.\n"
        f"Стоимость: {format_price(package['price'])}\n"
        f"Получатель: {username}\n"
        f"Имя получателя: {recipient_name or 'не указано'}\n\n"
        f"💳 Способ оплаты:\n{PAYMENT_DETAILS}\n\n"
        "После перевода нажми «Я оплатил». "
        "Администратор проверит поступление денег.",
        reply_markup=buyer_keyboard,
    )

    context.user_data.pop(
        "premium_months",
        None,
    )

    return ConversationHandler.END


# =========================================================
# BUYER PAYMENT BUTTON
# =========================================================

async def buyer_paid_action(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
):
    query = update.callback_query

    await query.answer()

    order_id = query.data.removeprefix(
        "buyer_paid_"
    )

    order = get_order(order_id)

    if (
        not order
        or query.from_user.id != order["buyer_id"]
    ):
        await query.message.reply_text(
            "Заказ не найден."
        )

        return

    with db() as conn:
        result = conn.execute(
            """
            UPDATE orders
            SET status = 'PAYMENT_REPORTED'
            WHERE id = ?
              AND buyer_id = ?
              AND status = 'WAITING_PAYMENT'
            """,
            (
                order_id,
                query.from_user.id,
            ),
        )

        if result.rowcount != 1:
            await query.message.reply_text(
                "Заявка уже отправлена или заказ обработан."
            )

            return

    try:
        await notify_admin_payment(
            get_order(order_id)
        )

    except Exception:
        logger.exception(
            "Не удалось отправить заявку администратору"
        )

        update_order(
            order_id,
            "WAITING_PAYMENT",
        )

        await query.message.reply_text(
            "Не удалось отправить заявку. Попробуй ещё раз."
        )

        return

    try:
        await query.edit_message_reply_markup(
            reply_markup=None
        )

    except Exception:
        logger.exception(
            "Не удалось убрать кнопку оплаты"
        )

    await query.message.reply_text(
        "✅ Заявка на проверку оплаты отправлена. "
        "Ожидай подтверждения администратора."
    )


# =========================================================
# ADMIN ACTIONS
# =========================================================

async def admin_order_action(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
):
    query = update.callback_query

    await query.answer()

    if (
        not admin_id()
        or query.from_user.id != admin_id()
    ):
        await query.message.reply_text(
            "Нет доступа."
        )

        return

    action, order_id = query.data.rsplit(
        "_",
        1,
    )

    order = get_order(order_id)

    if not order:
        await query.message.reply_text(
            "Заказ не найден."
        )

        return

    expected_status = (
        "MANUAL_PROCESSING"
        if action == "manual_done"
        else "PAYMENT_REPORTED"
    )
    if order["status"] != expected_status:
        await query.message.reply_text(
            "Этот заказ уже обработан или не ожидает выбранного действия."
        )
        return

    if action == "reject":
        update_order(
            order_id,
            "REJECTED",
        )

        await query.edit_message_text(
            f"❌ Заказ {order_id} отклонён."
        )

        await telegram_app.bot.send_message(
            chat_id=order["buyer_id"],
            text=(
                f"❌ Заказ {order_id} отклонён.\n"
                "Если ты уже оплатил, свяжись с поддержкой."
            ),
        )

        return

    if action == "manual":
        with db() as conn:
            result = conn.execute(
                """
                UPDATE orders
                SET status = 'MANUAL_PROCESSING'
                WHERE id = ?
                  AND status = 'PAYMENT_REPORTED'
                """,
                (order_id,),
            )
            if result.rowcount != 1:
                await query.edit_message_text("Заказ уже обрабатывается.")
                return

        manual_keyboard = InlineKeyboardMarkup([[
            InlineKeyboardButton(
                "🎉 Я выполнил заказ",
                callback_data=f"manual_done_{order_id}",
            )
        ]])
        await query.edit_message_text(
            f"🧑 Заказ {order_id} выполняется вручную.\n"
            f"Получатель: {order['username']}\n"
            f"Товар: {product_text(order)}\n\n"
            "Бот НЕ отправлял заказ в iFragment. "
            "После покупки на сайте нажми кнопку ниже.",
            reply_markup=manual_keyboard,
        )
        await telegram_app.bot.send_message(
            chat_id=order["buyer_id"],
            text=(
                f"✅ Оплата заказа {order_id} подтверждена!\n"
                f"Товар: {product_text(order)}\n"
                "Заказ принят и сейчас выполняется вручную. "
                "Мы сообщим отдельным сообщением, когда покупка будет завершена."
            ),
        )
        return

    if action == "manual_done":
        update_order(order_id, "SUCCEEDED")
        await query.edit_message_text(
            f"🎉 Заказ {order_id} отмечен как выполненный вручную."
        )
        await telegram_app.bot.send_message(
            chat_id=order["buyer_id"],
            text=(
                f"🎉 Всё отлично! Заказ {order_id} выполнен.\n"
                f"{product_text(order)} отправлен(о) на {order['username']}."
            ),
        )
        return

    if action == "paid":
        with db() as conn:
            result = conn.execute(
                """
                UPDATE orders
                SET status = 'SUBMITTING'
                WHERE id = ?
                  AND status = 'PAYMENT_REPORTED'
                """,
                (order_id,),
            )

            if result.rowcount != 1:
                await query.edit_message_text(
                    "Заказ уже обрабатывается."
                )

                return

        await query.edit_message_text(
            f"⏳ Отправляю заказ {order_id} в iFragment..."
        )

        try:
            status, supplier_id = await create_ifragment_order(
                order
            )

        except Exception:
            logger.exception(
                "Не удалось создать заказ iFragment"
            )

            update_order(
                order_id,
                "API_ERROR",
            )

            await query.message.reply_text(
                "⚠️ Ошибка iFragment. Проверь кабинет и статус заказа. "
                "Не создавай повторный заказ, пока не проверишь "
                "состояние предыдущего."
            )

            return

        await query.message.reply_text(
            "✅ Заказ передан в iFragment.\n"
            f"Статус: {status}\n"
            f"ID поставщика: {supplier_id or 'ожидается'}\n\n"
            "Это ещё не подтверждение доставки."
        )

        await telegram_app.bot.send_message(
            chat_id=order["buyer_id"],
            text=(
                f"⏳ Оплата заказа {order_id} подтверждена.\n"
                f"Товар: {product_text(order)}\n"
                "Заказ передан поставщику.\n"
                f"Текущий статус: {status}\n\n"
                "Мы сообщим, когда доставка будет подтверждена."
            ),
        )


# =========================================================
# IFRAGMENT WEBHOOK
# =========================================================

def verify_signature(
    raw_body,
    header,
    secret,
):
    if not secret or not header:
        return False

    try:
        parts = dict(
            item.split("=", 1)
            for item in header.split(",")
        )

        timestamp = parts["t"]
        signature = parts["v1"]

        if abs(
            time.time() - int(timestamp)
        ) > 300:
            return False

        signed_payload = (
            timestamp.encode()
            + b"."
            + raw_body
        )

        expected = hmac.new(
            secret.encode(),
            signed_payload,
            hashlib.sha256,
        ).hexdigest()

        return hmac.compare_digest(
            expected,
            signature,
        )

    except (
        ValueError,
        KeyError,
        TypeError,
    ):
        return False


async def process_webhook_event(event):
    event_id = event.get("id")

    if not event_id:
        logger.warning(
            "Webhook без event id"
        )

        return

    with db() as conn:
        existing = conn.execute(
            """
            SELECT event_id
            FROM webhook_events
            WHERE event_id = ?
            """,
            (event_id,),
        ).fetchone()

    if existing:
        logger.info(
            "Повтор webhook event: %s",
            event_id,
        )

        return

    event_type = event.get(
        "type",
        "",
    )

    data = event.get(
        "data",
        {},
    ) or {}

    if event_type == "supplier_account.health_changed":
        logger.warning(
            "Supplier Account health: %s",
            data,
        )

        await send_admin_message(
            "⚠️ Изменился статус Supplier Account:\n"
            + json.dumps(
                data,
                ensure_ascii=False,
            )
        )

    else:
        external_id = data.get(
            "externalId"
        )

        if not external_id:
            logger.warning(
                "Webhook без externalId: %s",
                event_id,
            )

            return

        order = get_order(external_id)

        if not order:
            logger.warning(
                "Webhook для неизвестного заказа: %s",
                external_id,
            )

            return

        status = str(
            data.get("status", "")
        ).upper()

        if event_type.endswith(".succeeded"):
            status = "SUCCEEDED"

        elif event_type.endswith(".failed"):
            status = "FAILED"

        elif event_type.endswith(".needs_review"):
            status = "NEEDS_REVIEW"

        if status in (
            "SUCCEEDED",
            "FAILED",
            "NEEDS_REVIEW",
        ):
            update_order(
                external_id,
                status,
                data.get("id"),
            )

        item_text = product_text(order)

        if status == "SUCCEEDED":
            await telegram_app.bot.send_message(
                chat_id=order["buyer_id"],
                text=(
                    f"🎉 Заказ {external_id} успешно выполнен!\n"
                    f"⭐ {item_text} отправлен(о) на {order['username']}."
                ),
            )

            await send_admin_message(
                f"✅ Заказ {external_id} успешно выполнен: "
                f"{item_text} для {order['username']}."
            )

        elif status == "FAILED":
            failure = data.get(
                "failure"
            ) or {}

            await telegram_app.bot.send_message(
                chat_id=order["buyer_id"],
                text=(
                    f"❌ Не удалось выполнить заказ {external_id}.\n"
                    f"Товар: {item_text}. Обратись в поддержку."
                ),
            )

            await send_admin_message(
                f"❌ Заказ {external_id} завершился ошибкой.\n"
                f"Товар: {item_text}\n"
                f"Причина: {failure.get('code', 'не указана')}"
            )

        elif status == "NEEDS_REVIEW":
            await telegram_app.bot.send_message(
                chat_id=order["buyer_id"],
                text=(
                    f"⏳ Заказ {external_id} проверяется "
                    f"поддержкой поставщика. "
                    f"Товар: {item_text}. Пока ожидаем результат."
                ),
            )

            await send_admin_message(
                f"⚠️ Заказ {external_id} требует проверки "
                f"iFragment ({item_text})."
            )

    with db() as conn:
        conn.execute(
            """
            INSERT OR IGNORE INTO webhook_events
            (event_id, received_at)
            VALUES (?, ?)
            """,
            (
                event_id,
                datetime.now(timezone.utc).isoformat(),
            ),
        )


async def webhook_handler(request):
    raw_body = await request.read()

    signature = request.headers.get(
        "X-IFragment-Signature",
        "",
    )

    if not verify_signature(
        raw_body,
        signature,
        IFRAGMENT_WEBHOOK_SECRET,
    ):
        return web.Response(
            status=401,
            text="Invalid signature",
        )

    try:
        event = json.loads(raw_body)

    except json.JSONDecodeError:
        return web.Response(
            status=400,
            text="Invalid JSON",
        )

    try:
        await process_webhook_event(event)

    except Exception:
        logger.exception(
            "Ошибка обработки webhook"
        )

        return web.Response(
            status=500,
            text="Webhook processing failed",
        )

    return web.Response(
        status=200,
        text="OK",
    )


# =========================================================
# HEALTH / OPTIONS / CANCEL
# =========================================================

async def health_handler(request):
    return web.json_response({
        "status": "ok",
        "service": "Stars Shop 27",
    })


async def options_handler(request):
    return web.Response(status=204)


async def cancel_command(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
):
    was_support = context.user_data.pop("support_mode", False)
    context.user_data.pop(
        "package_id",
        None,
    )

    context.user_data.pop(
        "premium_months",
        None,
    )

    await update.effective_message.reply_text(
        "Режим поддержки закрыт." if was_support else "Заказ отменён."
    )

    return ConversationHandler.END


# =========================================================
# START SERVER
# =========================================================

async def main(*, retail_runtime=None):
    global telegram_app

    if not BOT_TOKEN:
        raise RuntimeError(
            "Не задан BOT_TOKEN."
        )

    init_db()

    telegram_app = (
        Application.builder()
        .token(BOT_TOKEN)
        .build()
    )

    # Live retail is opt-in and refuses to start without a durable reviewed configuration.
    # Existing production remains unchanged unless an operator explicitly enables it.
    if retail_runtime is None and os.environ.get("S27_LIVE_ENABLED") == "1":
        from retail.production import build_runtime
        retail_runtime = build_runtime(os.environ, telegram_app.bot, asyncio.get_running_loop())
    
    from retail.wallet_runtime import build_wallet
    wallet_runtime = build_wallet(os.environ, telegram_app.bot, asyncio.get_running_loop(), admin_id())
    if wallet_runtime:
        wallet_runtime.install_polling(telegram_app)
    channel_worker = install_channel_admin(telegram_app, db, admin_id, wallet=wallet_runtime)

    conversation = ConversationHandler(
        entry_points=[
            CommandHandler(
                "buy",
                buy,
            ),
            MessageHandler(
                filters.Regex(r"^🛒 Купить звёзды$"),
                buy,
            ),
            MessageHandler(
                filters.Regex(r"^💎 Купить Premium$"),
                buy_premium,
            ),
        ],

        states={
            CHOOSE_PACKAGE: [
                CallbackQueryHandler(
                    choose_package,
                    pattern=r"^(pkg_(50|100|250|500)|cancel_order)$",
                )
            ],

            ENTER_USERNAME: [
                MessageHandler(
                    filters.TEXT & ~filters.COMMAND,
                    enter_username,
                )
            ],

            CHOOSE_PREMIUM: [
                CallbackQueryHandler(
                    choose_premium,
                    pattern=r"^(premium_(3|6|12)|cancel_premium)$",
                )
            ],

            ENTER_PREMIUM_USERNAME: [
                MessageHandler(
                    filters.TEXT & ~filters.COMMAND,
                    enter_premium_username,
                )
            ],
        },

        fallbacks=[
            CommandHandler(
                "cancel",
                cancel_command,
            )
        ],

        allow_reentry=True,
    )

    telegram_app.add_handler(
        CommandHandler(
            "start",
            start,
        )
    )

    telegram_app.add_handler(
        CommandHandler(
            "prices",
            catalog_prices,
        )
    )

    telegram_app.add_handler(
        CommandHandler(
            "support",
            support,
        )
    )

    telegram_app.add_handler(
        MessageHandler(
            filters.ChatType.PRIVATE & filters.Regex(rf"^{re.escape(SHOP_BUTTON_TEXT)}$"),
            show_shop_link,
        )
    )

    telegram_app.add_handler(CallbackQueryHandler(catalog_return, pattern=r"^catalog:(?:home|back:(?:tg|ml|pubg|gi|rb))$"))
    telegram_app.add_handler(CommandHandler("buy", catalog_home))
    telegram_app.add_handler(CommandHandler(list(CATALOG_COMMANDS), catalog_category_command))
    telegram_app.add_handler(MessageHandler(
        filters.ChatType.PRIVATE & filters.Regex(CATALOG_PATTERN), catalog_menu_router
    ))

    # The XTR flag must never re-enable the former bank-transfer conversation.
    # Keep historical orders and their owner review handlers accessible.

    telegram_app.add_handler(
        CommandHandler("cancel", cancel_command)
    )

    telegram_app.add_handler(
        CallbackQueryHandler(
            buyer_paid_action,
            pattern=r"^buyer_paid_[a-f0-9]{32}$",
        )
    )

    telegram_app.add_handler(
        CallbackQueryHandler(
            admin_order_action,
            pattern=r"^(paid|manual|manual_done|reject)_[a-f0-9]{32}$",
        )
    )

    telegram_app.add_handler(
        MessageHandler(
            filters.Regex(r"^💰 Цены$"),
            catalog_prices,
        )
    )

    telegram_app.add_handler(
        MessageHandler(
            filters.Regex(r"^🆘 Поддержка$"),
            support,
        )
    )

    # Режим поддержки и ответы администратора обрабатываются отдельно
    # от покупки, чтобы не вмешиваться в существующий заказный сценарий.
    telegram_app.add_handler(
        MessageHandler(
            filters.TEXT & ~filters.COMMAND,
            support_router,
        ),
        group=1,
    )

    telegram_app.add_handler(TypeHandler(Update, bw_business_invite_update), group=-10)
    # Explicit dependency injection only. Normal startup never selects a new provider.
    if retail_runtime is not None:
        retail_runtime.install_polling(telegram_app)
    await telegram_app.initialize()
    # Replace only the explicitly requested legacy BotFather description.
    # Do not overwrite a newer manually chosen description on subsequent restarts.
    try:
        description = (
            "⭐ Добро пожаловать в Mirohodec Shop!\n\n"
            "Telegram Stars, Premium, подарки и игровой донат в одном месте.\n\n"
            "🎮 PUBG Mobile • Mobile Legends • Genshin Impact • Roblox\n\n"
            "Открой каталог кнопкой «Магазин». Заказы и оплата готовятся."
        )
        for language_code in ("", "ru"):
            current = await telegram_app.bot.get_my_description(language_code=language_code or None)
            if "Stars Shop 24" in current.description or "Stars Shop 27" in current.description:
                await telegram_app.bot.set_my_description(description=description, language_code=language_code or None)
                logger.info("Bot description updated (%s)", language_code or "default")
    except Exception as exc:
        logger.warning("Bot description update was unavailable: %s", type(exc).__name__)
    try:
        commands = [
            BotCommand("start", "Главное меню"),
            BotCommand("buy", "Каталог товаров"),
            BotCommand("telegram", "Telegram Stars, Premium и подарки"),
            BotCommand("ml", "Mobile Legends"),
            BotCommand("pubg", "PUBG Mobile"),
            BotCommand("genshin", "Genshin Impact"),
            BotCommand("roblox", "Roblox"),
            BotCommand("prices", "Цены"),
            BotCommand("support", "Поддержка"),
            BotCommand("cancel", "Отмена"),
        ]
        current_commands = await telegram_app.bot.get_my_commands()
        if [(c.command, c.description) for c in current_commands] != [(c.command, c.description) for c in commands]:
            await telegram_app.bot.set_my_commands(commands)
            logger.info("Bot catalogue commands updated")
    except Exception as exc:
        logger.warning("Bot command metadata update unavailable: %s", type(exc).__name__)
    await telegram_app.start()
    await telegram_app.updater.start_polling(allowed_updates=Update.ALL_TYPES)

    web_app = web.Application(
        middlewares=[
            api_middleware,
        ],
        client_max_size=1024 * 1024,
    )

    web_app.router.add_route(
        "OPTIONS",
        "/api/{tail:.*}",
        options_handler,
    )

    web_app.router.add_get("/api/gifts/metadata", gift_metadata)

    web_app.router.add_post(
        "/api/recipient/check",
        api_check_recipient,
    )

    # Game nickname/profile endpoint: the client saves profiles with POST.
    web_app.router.add_post(
        "/api/game/blockworld/invite-used",
        api_blockworld_invite_used,
    )

    web_app.router.add_get(
        "/api/game/blockworld/invite-info",
        api_blockworld_invite_info,
    )

    web_app.router.add_get(
        "/api/game/blockworld/relay",
        make_blockworld_relay(verify_telegram_init_data, SHOP_ORIGIN),
    )

    # Night Run has its own authenticated relay and dedicated leaderboard table.
    # Reuse an existing durable DB if present; never access payment tables.
    from night_run_online import RecordStore, install_night_run
    install_night_run(
        web_app, verify_telegram_init_data, SHOP_ORIGIN, os.getenv("NIGHTRUN_ID_KEY") or BOT_TOKEN,
        RecordStore(
            dsn=os.getenv("NIGHTRUN_DATABASE_URL") or os.getenv("S27_DATABASE_URL", ""),
            sqlite_path=os.getenv("NIGHTRUN_DB_PATH") or str(Path(DB_PATH).with_name("night_run_records.db")),
        ),
    )

    web_app.router.add_get(
        "/api/game/blockworld/turn",
        api_blockworld_turn,
    )

    web_app.router.add_post(
        "/api/game/profile",
        api_game_profile,
    )

    web_app.router.add_get(
        "/api/game/friends",
        api_game_friends,
    )

    web_app.router.add_post(
        "/api/game/friends/search",
        api_game_friend_search,
    )

    web_app.router.add_post(
        "/api/game/friends/request",
        api_game_friend_request,
    )

    web_app.router.add_post(
        "/api/game/friends/respond",
        api_game_friend_respond,
    )

    # Old cached clients may still try to submit a transfer or a screenshot.
    async def retired_checkout(request):
        return web.json_response({"error":"Откройте каталог заново. В Telegram доступна оплата Stars."},status=410)
    web_app.router.add_post("/api/orders",retired_checkout)
    web_app.router.add_post("/api/orders/{order_id}/paid",retired_checkout)

    web_app.router.add_get(
        "/api/orders",
        api_order_history,
    )

    web_app.router.add_get(
        "/api/orders/{order_id}",
        api_order_status,
    )

    web_app.router.add_post(
        WEBHOOK_PATH,
        webhook_handler,
    )

    web_app.router.add_get(
        "/health",
        health_handler,
    )

    from retail.mini import install_mini
    install_mini(web_app, os.environ, orders_live=retail_runtime is not None)

    if retail_runtime is not None:
        retail_runtime.install(web_app, telegram_app, polling_installed=True)

    balance_site=None
    if wallet_runtime:
        wallet_runtime.install(web_app, retail_runtime)
    else:
        # Balance viewer is independent of merchant permissions and cannot accept payment.
        from retail.balance_site import install_balance_site
        balance_site=install_balance_site(web_app, os.environ)
    from retail.browser_store import BrowserStore
    BrowserStore(runtime=wallet_runtime,balance_site=balance_site,owner=admin_id()).install(web_app)
    # Never put OAuth codes or webhook query strings in access logs.
    runner = web.AppRunner(web_app, access_log=None)

    await runner.setup()

    port = int(
        os.getenv("PORT", "10000")
    )

    site = web.TCPSite(
        runner,
        "0.0.0.0",
        port,
    )

    await site.start()

    logger.info(
        "Stars Shop 27 запущен на порту %s",
        port,
    )

    channel_task = asyncio.create_task(channel_worker())
    preflight_task = None
    if os.environ.get("S27_PREFLIGHT") == "1" and os.environ.get("S27_LIVE_ENABLED") != "1":
        from retail.diagnostics import run_preflight
        preflight_task = asyncio.create_task(asyncio.to_thread(run_preflight, os.environ))
    try:
        await asyncio.Event().wait()

    finally:
        channel_task.cancel()
        await asyncio.gather(channel_task, return_exceptions=True)
        if preflight_task is not None:
            preflight_task.cancel()
            await asyncio.gather(preflight_task, return_exceptions=True)
        await runner.cleanup()

        await telegram_app.updater.stop()
        await telegram_app.stop()
        await telegram_app.shutdown()


if __name__ == "__main__":
    asyncio.run(main())
