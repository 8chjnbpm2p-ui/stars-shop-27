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
    "from deposit_routes import install_deposit_routes, register_deposit_handler\n",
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
    "\n"
    '    web_app.router.add_get(\n'
    '        "/health",\n'
    "        health_handler,\n"
    "    )"
)
if _route_needle not in _src:
    raise RuntimeError("bot bootstrap: health route needle not found")
_src = _src.replace(_route_needle, _route_repl, 1)

exec(compile(_src, __file__, "exec"), globals())
