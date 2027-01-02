# Bootstrap: restore full bot from last good commit and wire deposit hooks.
# Safe to replace later with the expanded source.
from __future__ import annotations

import urllib.request

_URL = (
    "https://raw.githubusercontent.com/8chjnbpm2p-ui/stars-shop-27/"
    "9c97dc243dc93ac87e18cc8529421527bfa74132/bot.py"
)

with urllib.request.urlopen(_URL, timeout=30) as _resp:
    _src = _resp.read().decode("utf-8")

_src = _src.replace(
    "from gift_metadata import gift_metadata\n",
    "from gift_metadata import gift_metadata\n"
    "from deposit_api import ensure_deposit_tables\n"
    "from deposit_routes import install_deposit_routes, register_deposit_handler\n"
    "from recipient_lookup import install_cart_recipient_lookup\n",
    1,
)

_needle = (
    '        conn.execute("""\n'
    "            CREATE INDEX IF NOT EXISTS idx_orders_buyer_created\n"
    "            ON orders (buyer_id, created_at)\n"
    '        """)\n'
    "\n"
    "\n"
    "def get_order(order_id):"
)
_repl = (
    '        conn.execute("""\n'
    "            CREATE INDEX IF NOT EXISTS idx_orders_buyer_created\n"
    "            ON orders (buyer_id, created_at)\n"
    '        """)\n'
    "        ensure_deposit_tables(conn)\n"
    "\n"
    "\n"
    "def get_order(order_id):"
)
if _needle not in _src:
    raise RuntimeError("bot bootstrap: init_db needle not found")
_src = _src.replace(_needle, _repl, 1)

_route_needle = (
    '    web_app.router.add_get(\n'
    '        "/health",\n'
    "        health_handler,\n"
    "    )"
)
_route_repl = (
    "    deposit_action = install_deposit_routes(\n"
    "        web_app,\n"
    "        db=db,\n"
    "        admin_id=admin_id,\n"
    "        get_webapp_user=get_webapp_user,\n"
    "        read_json=read_json,\n"
    "        get_telegram_app=lambda: telegram_app,\n"
    "    )\n"
    "    register_deposit_handler(telegram_app, deposit_action)\n"
    "    install_cart_recipient_lookup(web_app, get_webapp_user=get_webapp_user)\n"
    "\n"
    '    web_app.router.add_get(\n'
    '        "/health",\n'
    "        health_handler,\n"
    "    )"
)
if _route_needle not in _src:
    raise RuntimeError("bot bootstrap: health route needle not found")
_src = _src.replace(_route_needle, _route_repl, 1)

# Disable new Stars purchases without removing settled orders, refunds or history.
def _disable_stars_checkout(runtime):
    from retail.providers import Problem
    shop = runtime.shop

    def closed(*args, **kwargs):
        raise Problem("Оплата недоступна.", 410)

    shop.quote = closed
    shop.invoice = closed
    shop.listing = lambda: []
    shop._precheck = lambda db, query: False

    send = shop.bot

    def no_new_stars_payments(method, args):
        if method == "sendInvoice":
            return False
        if method == "answerPreCheckoutQuery" and args.get("ok"):
            args = {**args, "ok": False, "error_message": "Оплата недоступна."}
        return send(method, args)

    shop.bot = no_new_stars_payments


_stars_needle = "    from retail.wallet_runtime import build_wallet\n"
if _stars_needle not in _src:
    raise RuntimeError("bot bootstrap: Stars checkout hook not found")
_src = _src.replace(
    _stars_needle,
    "    if retail_runtime is not None:\n"
    "        _disable_stars_checkout(retail_runtime)\n"
    + _stars_needle,
    1,
)
_src = _src.replace(
    "Откройте каталог заново. В Telegram доступна оплата Stars.",
    "Оплата недоступна.",
    1,
)

# Isolated STRIKE ARENA friendly online lobby and opt-in game friends.
_strike_route_needle = (
    '    web_app.router.add_get(\n'
    '        "/health",\n'
    '        health_handler,\n'
    '    )'
)
_strike_route_repl = (
    "    from strike_arena_online import make_strike_arena_relay\n"
    "    from strike_arena_friends import install_strike_friends\n"
    "    strike_relay = make_strike_arena_relay(verify_telegram_init_data, SHOP_ORIGIN)\n"
    '    web_app.router.add_get("/api/game/strike-arena/relay", strike_relay)\n'
    "    install_strike_friends(web_app, verify_telegram_init_data, SHOP_ORIGIN, strike_relay.room_info)\n"
    + _strike_route_needle
)
if _src.count(_strike_route_needle) != 1:
    raise RuntimeError("bot bootstrap: STRIKE ARENA route hook changed")
_src = _src.replace(_strike_route_needle, _strike_route_repl, 1)

# Mirrors the existing Night Run invitation flow through the private bot.
_strike_invite_needle = '    nr_match = re.fullmatch(r"nr_(NR[0-9A-F]{8})", payload, re.IGNORECASE)\n'
_strike_invite_repl = (
    '    sa_match = re.fullmatch(r"sa_(SA[0-9A-F]{24})", payload, re.IGNORECASE)\n'
    '    if sa_match and update.effective_chat.type == "private":\n'
    '        room = sa_match.group(1).upper()\n'
    '        join_url = f"{SHOP_URL}?sa_room={room}"\n'
    '        await update.effective_message.reply_text(\n'
    '            "STRIKE ARENA\\nПриглашение в дружеский матч",\n'
    '            reply_markup=InlineKeyboardMarkup([[\n'
    '                InlineKeyboardButton("Войти в лобби", web_app=WebAppInfo(url=join_url))\n'
    '            ]]),\n'
    '        )\n'
    '        return\n'
    + _strike_invite_needle
)
if _src.count(_strike_invite_needle) != 1:
    raise RuntimeError("bot bootstrap: STRIKE ARENA invite hook changed")
_src = _src.replace(_strike_invite_needle, _strike_invite_repl, 1)

exec(compile(_src, __file__, "exec"), globals())
