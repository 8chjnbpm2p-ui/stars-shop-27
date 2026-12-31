"""Cart checkout from the UZS balance. Delivery: yupay_delivery.py, or by the owner."""
from __future__ import annotations

import html
import json
import logging
import re
import secrets
import time
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

from aiohttp import web
from telegram import InlineKeyboardButton, InlineKeyboardMarkup, Update
from telegram.ext import ContextTypes

logger = logging.getLogger(__name__)
CATALOG_FILE = Path(__file__).parent / "retail" / "web" / "preview-data.js"
GIFT_DIR = Path(__file__).parent / "gifts"
GIFTS = "Подарки"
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
                if item.get("available") is not False and cat in BRANDS and type(price) is int and price > 0:
                    catalog[(cat, group, item["name"])] = price
    try:
        for name, (price, _) in load_gifts().items():
            catalog[("tg", GIFTS, name)] = price
    except Exception:
        logger.exception("gift catalogue unavailable")
    return catalog


def _script_data(path, marker):
    text = path.read_text(encoding="utf-8")
    return json.loads(text[text.index("=", text.index(marker)) + 1:].strip().rstrip(";"))


def _slug(name):
    return re.sub(r"[^a-z0-9]", "", name.lower())


def load_gifts(folder=GIFT_DIR):
    """name -> (price, Fragment link), priced exactly as gifts/collections.js shows each lot."""
    collections = _script_data(folder / "collections-data.js", "window.S27GiftCollections")
    snapshot = _script_data(folder / "fragment-data.js", "window.S27FragmentLots")["byCollection"]
    names = {_slug(c["name"]): c["name"] for c in collections if c.get("models")}
    prices = {}
    estimates = json.loads((folder / "catalog.json").read_text(encoding="utf-8")).get("lots", [])
    for item in estimates:
        ref = re.fullmatch(r"https://fragment\.com/gift/([a-z0-9]+)-([1-9][0-9]*)", str(item.get("url")))
        price = item.get("estimateUzs")
        if (ref and ref[1] in names and type(price) is int and price > 0
                and _slug(str(item.get("title"))) == ref[1] and isinstance(item.get("model"), str)):
            prices[ref[1], ref[2]] = price
    for slug in names:
        seen = set()
        for lot in snapshot.get(slug, {}).get("lots", []):
            number, price, model = str(lot[0]), lot[1], str(lot[3]).strip().lower()
            if re.fullmatch(r"[1-9][0-9]*", number) and type(price) is int and price > 0 and model not in seen:
                seen.add(model)
                prices[slug, number] = price
    return {f"{names[slug]} #{number}": (price, f"https://fragment.com/gift/{slug}-{number}")
            for (slug, number), price in prices.items()}


def gift_link(line):
    name, _, number = line["name"].rpartition(" #")
    return f"https://fragment.com/gift/{_slug(name)}-{number}"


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


def credit(conn, uid, amount):
    conn.execute("INSERT INTO user_balances(user_id,balance) VALUES(?,?) "
                 "ON CONFLICT(user_id) DO UPDATE SET balance=user_balances.balance+excluded.balance",
                 (uid, int(amount)))


def units_of(order):
    return [u for line in order["items"] for u in line.get("units") or []]


def in_progress(order):
    """True while automatic delivery may still act, so the owner must not decide yet."""
    return order["status"] == "NEW" and any(
        u["s"] == "queued" or (u["s"] == "sent" and not u.get("stuck")) for u in units_of(order))


def save_units(conn, order):
    """Store unit states and close the order once every unit is delivered or refunded."""
    units = units_of(order)
    if units and all(u["s"] in ("done", "refunded") for u in units):
        order["status"] = "DONE" if any(u["s"] == "done" for u in units) else "REJECTED"
    conn.execute("UPDATE cart_orders SET items=?, status=? WHERE id=?",
                 (json.dumps(order["items"], ensure_ascii=False), order["status"], order["id"]))


def get_order(conn, order_id):
    row = conn.execute("SELECT * FROM cart_orders WHERE id=?", (order_id,)).fetchone()
    if not row:
        return None
    order = dict(row)
    order["items"] = json.loads(order["items"])
    order["recipient"] = json.loads(order["recipient"])
    return order


def place_order(db, catalog, user, body, automatic=None):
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
        for line in lines:
            if line["group"] != GIFTS:
                continue
            # A gift lot is one unique item: never sell it twice.
            taken = conn.execute("SELECT id FROM cart_orders WHERE status IN ('NEW','DONE') AND items LIKE ? LIMIT 1",
                                 ('%' + json.dumps(line["name"], ensure_ascii=False) + '%',)).fetchone()
            if line["qty"] != 1 or taken:
                raise CartError(f"Подарок {line['name']} уже продан. Уберите его из корзины.", 409)
        paid = conn.execute("UPDATE user_balances SET balance=balance-? WHERE user_id=? AND balance>=?",
                            (total, user["id"], total))
        if paid.rowcount != 1:
            raise CartError("Недостаточно средств", 402, code="insufficient",
                            balance=balance_of(conn, user["id"]), total=total)
        if automatic:
            for line in lines:
                unit = ({"s": "queued", "at": int(time.time())} if automatic(line)
                        else {"s": "manual", "why": "купите на Fragment" if line["group"] == GIFTS
                              else "нет такого товара у поставщика"})
                line["units"] = [dict(unit) for _ in range(line["qty"])]
        order_id = "C-" + secrets.token_hex(5)
        conn.execute(
            "INSERT INTO cart_orders(id,user_id,username,request_id,items,recipient,total,status,created_at)"
            " VALUES(?,?,?,?,?,?,?,'NEW',?)",
            (order_id, user["id"], user.get("username") or "", request_id,
             json.dumps(lines, ensure_ascii=False), json.dumps(recipient, ensure_ascii=False), total,
             datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")))
        return get_order(conn, order_id), True, balance_of(conn, user["id"])


def decide_order(db, order_id, actor_id, accept):
    """Returns (order, changed). Only units not yet delivered or refunded are touched, once."""
    with closing(db()) as conn, conn:
        conn.execute("BEGIN IMMEDIATE")
        order = get_order(conn, order_id)
        if not order or order["status"] != "NEW":
            return order, False
        if in_progress(order):
            order["busy"] = True
            return order, False
        refund = order["total"]
        if units_of(order):
            refund = 0
            for line in order["items"]:
                for unit in line.get("units") or []:
                    if unit["s"] not in ("done", "refunded"):
                        unit["s"] = "done" if accept else "refunded"
                        refund += 0 if accept else line["price"]
            save_units(conn, order)
        else:
            order["status"] = "DONE" if accept else "REJECTED"
        conn.execute("UPDATE cart_orders SET status=?, decided_at=?, actor_id=? WHERE id=?",
                     (order["status"], datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                      actor_id, order_id))
        if not accept:
            credit(conn, order["user_id"], refund)
            order["refunded_now"] = refund
        return order, True


def admin_text(order):
    e = html.escape
    buyer = ("@" + order["username"]) if order["username"] else "без username"
    labels = {key: label for fields in FIELDS.values() for key, label, _ in fields}
    lines = [f"🛒 <b>Оплаченный заказ</b> <code>{order['id']}</code>", "",
             f"<b>Покупатель:</b> {e(buyer)} (<code>{order['user_id']}</code>)", "", "<b>Состав:</b>"]
    lines += [f"• {e(BRANDS[x['cat']])}: {e(x['name'])} × {x['qty']} = {money(x['price'] * x['qty'])}"
              for x in order["items"]]
    lines += [f"🎁 {gift_link(x)}" for x in order["items"] if x.get("group") == GIFTS]
    lines += ["", f"<b>Списано с баланса:</b> {money(order['total'])}"]
    if order["recipient"]:
        lines += ["", "<b>Получатель:</b>"]
        lines += [f"{e(labels[k])}: <code>{e(v)}</code>" for k, v in order["recipient"].items()]
    lines += ["", f"<b>Статус:</b> {STATUS[order['status']]}"]
    if units_of(order):
        names = {"queued": "в очереди", "sent": "отправлено поставщику", "done": "выдано",
                 "manual": "нужна ручная выдача", "refunded": "деньги возвращены"}
        lines += ["", "<b>Выдача:</b>"]
        for x in order["items"]:
            for u in x.get("units") or []:
                why = f" — {e(u['why'])}" if u.get("why") and u["s"] != "done" else ""
                lines.append(f"• {e(x['name'])}: {names[u['s']]}{why}")
        lines = lines[:60]
    if order["status"] == "NEW":
        lines += ["", "Автовыдача идёт, пришлю результат." if in_progress(order) else
                  "Выдайте вручную и нажмите «Подтвердить», или «Отклонить» для возврата."]
    return "\n".join(lines)


def admin_keyboard(order_id):
    return InlineKeyboardMarkup([[
        InlineKeyboardButton("✅ Подтвердить", callback_data=f"cart_yes_{order_id}"),
        InlineKeyboardButton("❌ Отклонить", callback_data=f"cart_no_{order_id}")],
        [InlineKeyboardButton("🔁 Повторить автовыдачу", callback_data=f"cart_retry_{order_id}")]])


def retry_order(db, order_id):
    """Queue again the units that were never bought."""
    with closing(db()) as conn, conn:
        conn.execute("BEGIN IMMEDIATE")
        order = get_order(conn, order_id)
        if not order or order["status"] != "NEW":
            return 0
        count = 0
        for unit in units_of(order):
            if unit["s"] == "manual":
                unit.update(s="queued", at=int(time.time()))
                unit.pop("why", None)
                count += 1
        if count:
            save_units(conn, order)
        return count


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
    import yupay_delivery
    kick = yupay_delivery.install(web_app, db=db, admin_id=admin_id, get_telegram_app=get_telegram_app)

    async def api_checkout(request):
        user = get_webapp_user(request)
        if not user:
            return web.json_response({"error": "Откройте магазин в Telegram."}, status=401)
        body = await read_json(request)
        if not catalog:
            return web.json_response({"error": "Оплата временно недоступна."}, status=503)
        try:
            order, created, balance = place_order(
                db, catalog, user, body, automatic=yupay_delivery.target if yupay_delivery.enabled() else None)
        except CartError as error:
            return web.json_response({"error": str(error), **error.extra}, status=error.status)
        if created:
            try:
                await get_telegram_app().bot.send_message(
                    chat_id=admin_id(), text=admin_text(order), parse_mode="HTML",
                    reply_markup=None if in_progress(order) else admin_keyboard(order["id"]))
            except Exception:
                # The order stays in the owner panel even if this message fails.
                logger.exception("notify admin order failed")
            kick()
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
        order_id = query.data.split("_", 2)[2]
        if query.data.startswith("cart_retry_"):
            count = retry_order(db, order_id) if yupay_delivery.enabled() else 0
            await query.answer("Отправляю заново" if count else "Нечего повторять", show_alert=not count)
            if count:
                kick()
            return
        accept = query.data.startswith("cart_yes_")
        order, changed = decide_order(db, order_id, query.from_user.id, accept)
        if not order:
            await query.answer("Заказ не найден.", show_alert=True)
            return
        if order.get("busy"):
            await query.answer("Идёт автовыдача, подождите результат.", show_alert=True)
            return
        await query.answer("Готово" if changed else "Заказ уже обработан")
        await query.edit_message_text(admin_text(order), parse_mode="HTML")
        if not changed:
            return
        text = (f"✅ Заказ {order['id']} выполнен." if accept else
                f"❌ Заказ {order['id']} отклонён.\n{money(order.get('refunded_now', 0))} возвращены на баланс.")
        try:
            await context.bot.send_message(chat_id=order["user_id"], text=text)
        except Exception:
            logger.exception("notify buyer order failed")

    web_app.router.add_post("/api/cart/checkout", api_checkout)
    async def api_features(request):
        return web.json_response({"gifts": any(key[1] == GIFTS for key in catalog)})

    web_app.router.add_get("/api/cart/features", api_features)
    web_app.router.add_get("/api/cart/orders", api_orders)
    return admin_action
