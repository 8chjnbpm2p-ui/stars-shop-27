"""Automatic YuPay delivery for paid cart orders.

State lives per unit inside cart_orders.items, so no new table is needed:
queued -> sent -> done | refunded, or manual (the owner decides).
"sent" is committed before the only purchase request; afterwards we only read status.
A unit is never bought above what the customer paid for it. Voucher codes are never stored or logged.
"""
from __future__ import annotations

import asyncio
import html
import json
import logging
import os
import re
import secrets
import time
from contextlib import closing
from datetime import datetime, timezone
from decimal import Decimal, ROUND_CEILING

from retail.providers import Declined, Uncertain, YuPay
from retail.yupay_transport import YuPayTransport

import cart_routes as cart

logger = logging.getLogger(__name__)
STUCK_AFTER = 1800  # seconds without a clear answer before the owner is asked to check
INTERVAL = 30
REFUNDED_REASONS = ("fulfillment_failed_refunded", "order_failed")

PUBG_NAMES = {
    "Firearm Materials Pack": "Upgradable Firearm Materials Pack",
    "Elite Pass · уровни 1–50": "Elite Pass LV1-50",
    "Elite Pass · уровни 1–100": "Elite Pass LV1-100",
    "Elite Pass Plus · уровни 1–100": "Elite Pass Plus LV1-100",
    **{f"{p} · {n} мес.": f"{p} ({n} Month{'s' if n > 1 else ''})"
       for p in ("Prime", "Prime Plus") for n in (1, 3, 6, 12)},
}
# Storefront totals that the supplier lists as "base + bonus".
ML_NAMES = {55: "50 + 5 Diamonds", 86: "86 Diamonds (78 + 8)", 165: "150 + 15 Diamonds",
            172: "172 Diamonds (156 + 16)", 257: "257 Diamonds (234 + 23)", 275: "250 + 25 Diamonds",
            344: "344 Diamonds (310 + 34)", 565: "500 + 65 Diamonds", 706: "706 Diamonds (625 + 81)",
            2195: "2195 Diamonds (1860 + 335)", 3688: "3688 Diamonds (3099 + 589)",
            **{n: f"{n} Diamonds" for n in (429, 514, 878, 963, 1060, 1412, 1498, 1928, 2539, 4394, 6944, 9994)}}
GI_SERVERS = {"Asia": {"asia", "osasia"}, "Europe": {"europe", "eu", "oseuro", "euro"},
              "America": {"america", "usa", "na", "osusa"},
              "TW/HK/MO": {"twhkmo", "oscht", "sar", "cht"}}


class NeedsOwner(Exception):
    """Constant, owner-readable reason why a unit cannot be bought automatically."""


def target(line):
    """(kind, supplier brand, supplier name or quantity) for a storefront line, or None."""
    cat, group, name = line["cat"], line["group"], line["name"]
    number = re.match(r"(\d+)", name)
    number = int(number.group(1)) if number else 0
    if cat == "tg" and group == "Stars" and number:
        return "stars", None, number
    premium = re.fullmatch(r"Premium · (\d+) мес\.", name)
    if cat == "tg" and premium:
        return "premium_months", None, int(premium.group(1))
    if cat == "pubg":
        return "topup", "pubg-mobile", PUBG_NAMES.get(name, name)
    if cat == "ml":
        if name.endswith("💎"):
            supplier = ML_NAMES.get(number)
            return ("topup", "mobile-legends", supplier) if supplier else None
        return "topup", "mobile-legends", name
    if cat == "gi":
        if name == "Благословение полой луны":
            return "topup", "genshin-impact", "Blessing of the Welkin Moon"
        return "topup", "genshin-impact", f"{number} Genesis Crystals"
    if cat == "rb" and number:
        return "voucher", "roblox", f"{number} Robux"
    return None


def enabled():
    return bool(os.getenv("YUPAY_API_KEY")) and os.getenv("S27_AUTO_DELIVERY", "1") != "0"


def uzs_per_usd():
    return Decimal(os.getenv("S27_UZS_PER_USD") or "12200")


def make_api():
    return YuPay(YuPayTransport(os.environ["YUPAY_API_KEY"], allow_orders=True))


def server_value(field, chosen):
    """Match the buyer's Genshin server to exactly one of the supplier's choices."""
    found = []
    for option in field.get("options") or []:
        pair = (option.get("value"), option.get("label")) if isinstance(option, dict) else (option, None)
        names = {re.sub(r"[^a-z]", "", str(x).lower()) for x in pair if x}
        if names & GI_SERVERS[chosen]:
            found.append(str(pair[0]))
    if len(found) != 1:
        raise NeedsOwner("не удалось сопоставить сервер Genshin")
    return found[0]


def prepare(api, line, recipient):
    """Read-only supplier lookups. Returns (path, body without order_id/max_price, cost)."""
    plan = target(line)
    if not plan:
        raise NeedsOwner("нет такого товара у поставщика")
    kind, brand, what = plan
    if kind in ("stars", "premium_months"):
        info = api.telegram()
        if kind == "stars":
            stars = info.get("stars") or {}
            if not stars.get("available") or not stars["min"] <= what <= stars["max"]:
                raise NeedsOwner("нет в наличии у поставщика")
            cost = Decimal(stars["unit_price_usd"]) * what
        else:
            plans = [p for p in info.get("premium") or [] if p["months"] == what and p["available"]]
            if not plans:
                raise NeedsOwner("нет в наличии у поставщика")
            cost = Decimal(plans[0]["price_usd"])
        path, body = "/merchant/v2/telegram/orders", {"username": recipient["username"].lstrip("@"), kind: what}
    else:
        detail = api.vouchers(brand) if kind == "voucher" else api.topups(brand)
        skus = [s for s in detail["skus"] if s["name"] == what]
        if len(skus) != 1 or skus[0]["in_stock"] is not True:
            raise NeedsOwner("нет в наличии у поставщика")
        sku = skus[0]
        cost = Decimal(sku["price_usd"])
        if kind == "voucher":
            path, body = "/merchant/v2/vouchers/orders", {"sku_id": sku["sku_id"]}
        else:
            fields = {}
            for field in sku.get("fields") or []:
                key = field["key"]
                if key == "player_id":
                    fields[key] = recipient[{"pubg": "pubg_id", "ml": "ml_id", "gi": "gi_uid"}[line["cat"]]]
                elif key == "server" and line["cat"] == "ml":
                    fields[key] = recipient["ml_zone"]
                elif key == "server" and line["cat"] == "gi":
                    fields[key] = server_value(field, recipient["gi_server"])
                else:
                    raise NeedsOwner("поставщик требует новое поле получателя")
            path, body = "/merchant/v2/topups/orders", {"sku_id": sku["sku_id"], "fields": fields}
    cost = cost.quantize(Decimal("0.01"), rounding=ROUND_CEILING)
    if not cost > 0:
        raise NeedsOwner("поставщик не назвал цену")
    if cost * uzs_per_usd() > line["price"]:
        raise NeedsOwner(f"закупка ${cost} (~{cart.money(cost * uzs_per_usd())}) дороже цены продажи "
                         f"{cart.money(line['price'])}")
    if Decimal(api.profile()["balance_usd"]) < cost:
        raise NeedsOwner(f"на депозите YuPay не хватает ${cost}")
    return path, body, cost


def change_unit(db, order_id, index, number, expect, **values):
    """Atomically move one unit if it is still in state `expect`. Returns the order or None."""
    with closing(db()) as conn, conn:
        conn.execute("BEGIN IMMEDIATE")
        order = cart.get_order(conn, order_id)
        if not order or order["status"] != "NEW":
            return None
        unit = order["items"][index]["units"][number]
        if unit["s"] != expect:
            return None
        unit.update(values)
        if values.get("s") == "refunded":
            cart.credit(conn, order["user_id"], order["items"][index]["price"])
        cart.save_units(conn, order)
        return order


def admin_message(order, keyboard):
    return {"chat_id": "admin", "text": cart.admin_text(order), "parse_mode": "HTML",
            "reply_markup": cart.admin_keyboard(order["id"]) if keyboard else None}


def deliver(db, api, order_id, send):
    """One pass over an order. `send(message) -> bool` delivers a Telegram message."""
    with closing(db()) as conn:
        order = cart.get_order(conn, order_id)
    if not order or order["status"] != "NEW":
        return
    changed = False
    for index, line in enumerate(order["items"]):
        for number, unit in enumerate(line.get("units") or []):
            if unit["s"] == "queued":
                try:
                    path, body, cost = prepare(api, line, order["recipient"])
                except NeedsOwner as reason:
                    changed |= bool(change_unit(db, order_id, index, number, "queued", s="manual", why=str(reason)))
                    continue
                except Exception as error:
                    logger.warning("delivery preflight failed %s (%s)", order_id, type(error).__name__)
                    if time.time() - unit.get("at", 0) > STUCK_AFTER:
                        changed |= bool(change_unit(db, order_id, index, number, "queued", s="manual",
                                                    why="поставщик не отвечает"))
                    continue
                oid = "s27-" + secrets.token_hex(10)
                if not change_unit(db, order_id, index, number, "queued",
                                   s="sent", oid=oid, cost=str(cost), at=int(time.time())):
                    continue
                unit.update(s="sent", oid=oid, at=int(time.time()))
                try:
                    api.submit(path, dict(body, order_id=oid, max_price=format(cost, ".2f")))
                except Declined:
                    changed |= bool(change_unit(db, order_id, index, number, "sent", s="manual",
                                                why="поставщик отказал, деньги у него не списаны"))
                    continue
                except Exception as error:
                    logger.warning("delivery result unknown %s %s (%s)", order_id, oid, type(error).__name__)
            if unit["s"] == "sent":
                changed |= reconcile(db, api, order, index, number, unit, send)
    if changed:
        report(db, order_id, send)


def reconcile(db, api, order, index, number, unit, send):
    order_id, oid, line = order["id"], unit["oid"], order["items"][index]
    try:
        status = api.status(oid)
        if status["order_id"] != oid:
            raise Uncertain()
        state, reason = status["status"], status.get("failure_reason")
        returned = Decimal(status.get("refunded_usd") or "0")
        if state == "delivered" and reason is None and returned == 0:
            if line["cat"] == "rb":
                codes = api.codes(status)
                text = (f"🎁 Ваш код Roblox — {html.escape(line['name'])} (заказ {order_id}):\n\n"
                        + "\n".join(f"<code>{html.escape(c)}</code>" for c in codes))
                # Not stored: if Telegram fails we read it from the supplier again next pass.
                if not send({"chat_id": order["user_id"], "text": text, "parse_mode": "HTML"}):
                    raise Uncertain()
            return bool(change_unit(db, order_id, index, number, "sent", s="done"))
        if state == "failed" and reason in REFUNDED_REASONS and returned == Decimal(status["price_usd"]):
            return bool(change_unit(db, order_id, index, number, "sent", s="refunded",
                                    why="поставщик не выполнил заказ"))
    except Exception as error:
        logger.warning("delivery status unknown %s %s (%s)", order_id, oid, type(error).__name__)
    if not unit.get("stuck") and time.time() - unit.get("at", 0) > STUCK_AFTER:
        return bool(change_unit(db, order_id, index, number, "sent", stuck=True,
                                why=f"нет ответа по заказу {oid} — проверьте его в кабинете YuPay"))
    return False


def report(db, order_id, send):
    """Tell buyer and owner once, when nothing automatic is left to do."""
    with closing(db()) as conn:
        order = cart.get_order(conn, order_id)
    units = [u for line in order["items"] for u in line.get("units") or []]
    if cart.in_progress(order):
        return
    refunded = sum(line["price"] for line in order["items"]
                   for u in line.get("units") or [] if u["s"] == "refunded")
    note = f"\n{cart.money(refunded)} возвращены на баланс." if refunded else ""
    if order["status"] != "NEW":
        text = (f"✅ Заказ {order_id} выполнен." if any(u["s"] == "done" for u in units)
                else f"❌ Заказ {order_id} не выполнен поставщиком.")
        send({"chat_id": order["user_id"], "text": text + note})
        send(admin_message(order, False))
    else:
        if note:
            send({"chat_id": order["user_id"], "text": f"По заказу {order_id}:" + note})
        send(admin_message(order, True))


def open_orders(db):
    with closing(db()) as conn:
        rows = conn.execute("SELECT id, items FROM cart_orders WHERE status='NEW' ORDER BY created_at").fetchall()
    return [r["id"] for r in rows
            if any(u["s"] in ("queued", "sent") for x in json.loads(r["items"]) for u in x.get("units") or [])]


def install(web_app, *, db, admin_id, get_telegram_app):
    """Returns kick(): run a delivery pass now. A background loop also runs it periodically."""
    lock, tasks = asyncio.Lock(), set()
    state = {"api": None}

    async def run():
        if not enabled():
            return
        async with lock:
            loop = asyncio.get_running_loop()
            state["api"] = state["api"] or make_api()

            async def post(message):
                message = dict(message)
                if message["chat_id"] == "admin":
                    message["chat_id"] = admin_id()
                await get_telegram_app().bot.send_message(**message)

            def send(message):
                try:
                    asyncio.run_coroutine_threadsafe(post(message), loop).result(30)
                    return True
                except Exception as error:
                    # Never log the message: it may hold a voucher code.
                    logger.error("delivery message failed (%s)", type(error).__name__)
                    return False

            for order_id in await asyncio.to_thread(open_orders, db):
                try:
                    await asyncio.to_thread(deliver, db, state["api"], order_id, send)
                except Exception:
                    logger.exception("delivery pass failed %s", order_id)

    def kick():
        task = asyncio.get_running_loop().create_task(run())
        tasks.add(task)
        task.add_done_callback(tasks.discard)

    async def forever():
        while True:
            try:
                await run()
            except Exception:
                logger.exception("delivery loop failed")
            await asyncio.sleep(INTERVAL)

    async def start(app):
        tasks.add(asyncio.get_running_loop().create_task(forever()))
        logger.warning("auto delivery %s", "on" if enabled() else "off")

    if hasattr(web_app, "on_startup"):
        web_app.on_startup.append(start)
    return kick
