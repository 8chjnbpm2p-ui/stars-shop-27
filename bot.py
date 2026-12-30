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

exec(compile(_src, __file__, "exec"), globals())
