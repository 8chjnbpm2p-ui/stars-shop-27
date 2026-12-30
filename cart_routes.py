"""Cart checkout from the UZS balance. Delivery is manual: cart items have no supplier SKU."""
from __future__ import annotations

import html
import json
import logging
import re
import secrets
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

from aiohttp import web
from telegram import InlineKeyboardButton, InlineKeyboardMarkup, Update
from telegram.ext import ContextTypes

logger = logging.getLogger(__name__)
CATALOG_FILE = Path(__file__).parent / "retail" / "web" / "preview-data.js"
BRANDS = {"tg": "Telegram", "pubg": "PUBG Mobile", "ml": "Mobile Legends", "gi": "Genshin Impact", "rb": "Roblox"}
# category -> (field, label, pattern)
FIELDS = {
    "tg": [("username", "Telegram username", r"@?[A-Za-z0-9_]{4,32}")],
    "pubg": [("pubg_id", "PUBG ID", r"[0-9]{5,20}")],
    "ml": [("ml_id", "ML Player ID", r"[0-9]{4,20}"), ("ml_zone", "ML Zone ID", r"[0-9]{3,8}")],
    "gi": [("gi_uid", "Genshin UID", r"[0-9]{8,10}"), ("gi_server", "Сервер", r"Asia|Europe|America|TW/HK/MO")],
}
STATUS = {"NEW": "Заказ принят, ожидайте выдачи", "DONE": "Выполнен", "REJECTED": "Отклонён, деньги возвращены"}


class CartError(Exception):
    def __init__(self, message, status=400, **extra):
        super().__init__(message)
        self.status, self.extra = status, extra


def money(value):
    return f"{int(value):,}".replace(",", " ") + " сум"


def load_catalog(path=CATALOG_FILE):
    """Server prices come from the same file the storefront shows. Client prices are never used."""
    text = Path(path).read_text(encoding="utf-8")
    data = json.loads(text[text.index("=", text.index("window.S27PreviewCatalogue")) + 1:].strip().rstrip(";"))
    catalog = {}
    for cat, groups in data.items():
        for group, items in groups.items():
            for item in items:
                price = item.get("previewUzs")
                if cat in BRANDS and type(price) is int and price > 0:
                    catalog[(cat, group, item["name"])] = price
    return catalog


def price_cart(catalog, items):
    if not isinstance(items, list) or not 0 < len(items) <= 50:
        raise CartError("Корзина пуста или слишком большая.")
    lines, seen = [], set()
    for item in items:
        if not isinstance(item, dict):
            raise CartError("Некорректный товар.")
        key = tuple(str(item.get(k, "")) for k in ("cat", "group", "name"))
        qty = item.get("qty")
        if key not in catalog:
            raise CartError("Товар больше не продаётся. Обновите магазин.", 409)
        if key in seen or type(qty) is not int or not 1 <= qty <= 99:
            raise CartError("Проверьте количество товаров.")
        seen.add(key)
        lines.append({"cat": key[0], "group": key[1], "name": key[2], "qty": qty, "price": catalog[key]})
    return lines, sum(x["price"] * x["qty"] for x in lines)


def check_recipient(lines, values):
    values = values if isinstance(values, dict) else {}
    result = {}
    for cat in dict.fromkeys(x["cat"] for x in lines):
        for key, label, pattern in FIELDS.get(cat, []):
            value = str(values.get(key, "")).strip()
            if not re.fullmatch(pattern, value):
                raise CartError(f"Проверьте поле «{label}».", 422)
            result[key] = value
    return result


def balance_of(conn, uid):
    row = conn.execute("SELECT balance FROM user_balances WHERE user_id=?", (uid,)).fetchone()
    return int(row["balance"]) if row else 0


def get_order(conn, order_id):
    row = conn.execute("SELECT * FROM cart_orders WHERE id=?", (order_id,)).fetchone()
    if not row:
        return None
    order = dict(row)
    order["items"] = json.loads(order["items"])
    order["recipient"] = json.loads(order["recipient"])
    return order


def place_order(db, catalog, user, body):
    """Debit and order are one transaction. A repeated request id returns the first order."""
    request_id = str(body.get("request_id") or "")
    if not re.fullmatch(r"[a-f0-9]{32}", request_id):
        raise CartError("Обновите магазин и повторите.")
    with closing(db()) as conn, conn:
        conn.execute("BEGIN IMMEDIATE")
        old = conn.execute("SELECT id FROM cart_orders WHERE user_id=? AND request_id=?",
                           (user["id"], request_id)).fetchone()
        if old:
            return get_order(conn, old["id"]), False, balance_of(conn, user["id"])
        lines, total = price_cart(catalog, body.get("items"))
        if body.get("total") != total:
            raise CartError("Цены изменились. Обновите магазин.", 409)
        recipient = check_recipient(lines, body.get("recipient"))
        paid = conn.execute("UPDATE user_balances SET balance=balance-? WHERE user_id=? AND balance>=?",
                            (total, user["id"], total))
        if paid.rowcount != 1:
            raise CartError("Недостаточно средств", 402, code="insufficient",
                            balance=balance_of(conn, user["id"]), total=total)
        order_id = "C-" + secrets.token_hex(5)
        conn.execute(
            "INSERT INTO cart_orders(id,user_id,username,request_id,items,recipient,total,status,created_at)"
            " VALUES(?,?,?,?,?,?,?,'NEW',?)",
            (order_id, user["id"], user.get("username") or "", request_id,
             json.dumps(lines, ensure_ascii=False), json.dumps(recipient, ensure_ascii=False), total,
             datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")))
        return get_order(conn, order_id), True, balance_of(conn, user["id"])


def decide_order(db, order_id, actor_id, accept):
    """Returns (order, changed). Rejection refunds the balance exactly once."""
    with closing(db()) as conn, conn:
        conn.execute("BEGIN IMMEDIATE")
        changed = conn.execute(
            "UPDATE cart_orders SET status=?, decided_at=?, actor_id=? WHERE id=? AND status='NEW'",
            ("DONE" if accept else "REJECTED", datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
             actor_id, order_id)).rowcount == 1
        order = get_order(conn, order_id)
        if changed and not accept:
            conn.execute("INSERT INTO user_balances(user_id,balance) VALUES(?,?) "
                         "ON CONFLICT(user_id) DO UPDATE SET balance=user_balances.balance+excluded.balance",
                         (order["user_id"], order["total"]))
        return order, changed


def admin_text(order):
    e = html.escape
    buyer = ("@" + order["username"]) if order["username"] else "без username"
    labels = {key: label for fields in FIELDS.values() for key, label, _ in fields}
    lines = [f"🛒 <b>Оплаченный заказ</b> <code>{order['id']}</code>", "",
             f"<b>Покупатель:</b> {e(buyer)} (<code>{order['user_id']}</code>)", "", "<b>Состав:</b>"]
    lines += [f"• {e(BRANDS[x['cat']])}: {e(x['name'])} × {x['qty']} = {money(x['price'] * x['qty'])}"
              for x in order["items"]]
    lines += ["", f"<b>Списано с баланса:</b> {money(order['total'])}"]
    if order["recipient"]:
        lines += ["", "<b>Получатель:</b>"]
        lines += [f"{e(labels[k])}: <code>{e(v)}</code>" for k, v in order["recipient"].items()]
    lines += ["", f"<b>Статус:</b> {STATUS[order['status']]}"]
    if order["status"] == "NEW":
        lines += ["Выдача вручную. Нажмите «Подтвердить» после выдачи."]
    return "\n".join(lines)


def admin_keyboard(order_id):
    return InlineKeyboardMarkup([[
        InlineKeyboardButton("✅ Подтвердить", callback_data=f"cart_yes_{order_id}"),
        InlineKeyboardButton("❌ Отклонить", callback_data=f"cart_no_{order_id}")]])


def pending_orders(conn, limit=10):
    rows = conn.execute("SELECT id FROM cart_orders WHERE status='NEW' ORDER BY created_at LIMIT ?",
                        (limit,)).fetchall()
    return [get_order(conn, r["id"]) for r in rows]


def install_cart_routes(web_app, *, db, admin_id, get_webapp_user, read_json, get_telegram_app):
    """db is the money database chosen by the caller."""
    try:
        catalog = load_catalog()
    except Exception:
        logger.exception("cart catalogue unavailable")
        catalog = {}

    async def api_checkout(request):
        user = get_webapp_user(request)
        if not user:
            return web.json_response({"error": "Откройте магазин в Telegram."}, status=401)
        body = await read_json(request)
        if not catalog:
            return web.json_response({"error": "Оплата временно недоступна."}, status=503)
        try:
            order, created, balance = place_order(db, catalog, user, body)
        except CartError as error:
            return web.json_response({"error": str(error), **error.extra}, status=error.status)
        if created:
            try:
                await get_telegram_app().bot.send_message(
                    chat_id=admin_id(), text=admin_text(order), parse_mode="HTML",
                    reply_markup=admin_keyboard(order["id"]))
            except Exception:
                # The order stays in the owner panel even if this message fails.
                logger.exception("notify admin order failed")
        return web.json_response({"ok": True, "order_id": order["id"], "total": order["total"], "balance": balance})

    async def api_orders(request):
        user = get_webapp_user(request)
        if not user:
            return web.json_response({"error": "Откройте магазин в Telegram."}, status=401)
        with closing(db()) as conn:
            ids = conn.execute("SELECT id FROM cart_orders WHERE user_id=? ORDER BY created_at DESC LIMIT 100",
                               (user["id"],)).fetchall()
            orders = [get_order(conn, r["id"]) for r in ids]
        return web.json_response({"orders": [{
            "id": o["id"], "status": o["status"], "price": o["total"], "created": o["created_at"],
            "name": ", ".join(f"{x['name']} × {x['qty']}" for x in o["items"])} for o in orders]})

    async def admin_action(update: Update, context: ContextTypes.DEFAULT_TYPE):
        query = update.callback_query
        if not admin_id() or query.from_user.id != admin_id():
            await query.answer("Нет доступа.", show_alert=True)
            return
        accept = query.data.startswith("cart_yes_")
        order_id = query.data.split("_", 2)[2]
        order, changed = decide_order(db, order_id, query.from_user.id, accept)
        if not order:
            await query.answer("Заказ не найден.", show_alert=True)
            return
        await query.answer("Готово" if changed else "Заказ уже обработан")
        await query.edit_message_text(admin_text(order), parse_mode="HTML")
        if not changed:
            return
        text = (f"✅ Заказ {order['id']} выполнен." if accept else
                f"❌ Заказ {order['id']} отклонён.\n{money(order['total'])} возвращены на баланс.")
        try:
            await context.bot.send_message(chat_id=order["user_id"], text=text)
        except Exception:
            logger.exception("notify buyer order failed")

    import yupay_probe
    yupay_probe.start()
    web_app.router.add_post("/api/cart/checkout", api_checkout)
    web_app.router.add_get("/api/cart/orders", api_orders)
    return admin_action
