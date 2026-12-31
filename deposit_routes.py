"""HTTP routes and Telegram handlers for balance top-up."""
from __future__ import annotations
import html, logging, secrets
from datetime import datetime, timedelta, timezone
from aiohttp import web
from telegram import InlineKeyboardButton, InlineKeyboardMarkup, Update
from telegram.ext import CallbackQueryHandler, ContextTypes
from cart_routes import install_cart_routes, money
from money_db import money_db
import deposit_mail

logger = logging.getLogger(__name__)
TTL, MIN_A, MAX_A = 600, 1000, 1_000_000

def _now(): return datetime.now(timezone.utc)
def _iso(dt): return dt.strftime("%Y-%m-%dT%H:%M:%SZ")

def deposit_text(d):
    buyer = ("@" + d["username"]) if d["username"] else "без username"
    status = {"review": "На проверке", "credited": "✅ Зачислено", "rejected": "❌ Отклонено"}.get(d["status"], d["status"])
    return "\n".join([f"💰 <b>Заявка на пополнение</b> <code>{d['id']}</code>", "",
        f"<b>Покупатель:</b> {html.escape(buyer)} (<code>{d['user_id']}</code>)",
        f"<b>Сумма:</b> {money(d['amount'])}",
        f"<b>Реквизиты:</b> {html.escape(d['details'])}", "",
        f"<b>Статус:</b> {status}"])

def deposit_keyboard(dep_id):
    return InlineKeyboardMarkup([[InlineKeyboardButton("✅ Подтвердить", callback_data=f"dep_yes_{dep_id}"), InlineKeyboardButton("❌ Отклонить", callback_data=f"dep_no_{dep_id}")]])

def install_deposit_routes(web_app, *, db, admin_id, get_webapp_user, read_json, get_telegram_app):
    db = money_db(db)

    def expire(conn, now=None):
        now = now or _now()
        conn.execute("UPDATE deposits SET status='expired' WHERE status='waiting' AND expires_at<=?", (_iso(now),))

    def details(conn):
        r = conn.execute("SELECT value FROM deposit_settings WHERE key='details'").fetchone()
        return (r["value"] if r else "") or ""

    def set_details(conn, value):
        value = str(value or "").strip()
        if not value or len(value) > 200:
            raise ValueError("Укажите реквизиты до 200 символов.")
        conn.execute("INSERT INTO deposit_settings(key,value) VALUES('details',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", (value,))
        return value

    def balance(conn, uid):
        r = conn.execute("SELECT balance FROM user_balances WHERE user_id=?", (uid,)).fetchone()
        return int(r["balance"]) if r else 0

    def credit(conn, uid, amount):
        conn.execute("INSERT INTO user_balances(user_id,balance) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET balance=user_balances.balance+excluded.balance", (uid, int(amount)))
        return balance(conn, uid)

    def rowd(row):
        if not row: return None
        return {"id": row["id"], "user_id": row["user_id"], "username": row["username"] or "", "amount": int(row["amount"]), "details": row["details"], "status": row["status"], "created_at": row["created_at"], "expires_at": row["expires_at"], "decided_at": row["decided_at"], "actor_id": row["actor_id"]}

    def list_user(conn, uid, limit=50):
        expire(conn)
        return [rowd(r) for r in conn.execute("SELECT * FROM deposits WHERE user_id=? ORDER BY created_at DESC LIMIT ?", (uid, limit)).fetchall()]

    def list_review(conn, limit=100):
        expire(conn)
        return [rowd(r) for r in conn.execute("SELECT * FROM deposits WHERE status='review' ORDER BY created_at ASC LIMIT ?", (limit,)).fetchall()]

    async def notify(deposit):
        target, app = admin_id(), get_telegram_app()
        if not target or not app: return
        try:
            await app.bot.send_message(chat_id=target, text=deposit_text(deposit), reply_markup=deposit_keyboard(deposit["id"]), parse_mode="HTML")
        except Exception:
            logger.exception("notify admin deposit failed")

    async def decide(dep_id, actor_id, accept):
        now = _now()
        with db() as conn:
            expire(conn, now)
            row = conn.execute("SELECT * FROM deposits WHERE id=?", (dep_id,)).fetchone()
            if not row: return {"error": "Заявка не найдена.", "status": 404}
            if row["status"] in ("credited", "rejected"): return rowd(row)
            if row["status"] != "review": return {"error": "Заявка ещё не отправлена на проверку.", "status": 400}
            st = "credited" if accept else "rejected"
            changed = conn.execute("UPDATE deposits SET status=?, decided_at=?, actor_id=? WHERE id=? AND status='review'", (st, _iso(now), actor_id, dep_id)).rowcount == 1
            if accept and changed: credit(conn, row["user_id"], row["amount"])
            row = conn.execute("SELECT * FROM deposits WHERE id=?", (dep_id,)).fetchone()
        deposit = rowd(row)
        if not changed: return deposit
        try:
            app = get_telegram_app()
            if app:
                msg = (f"✅ Пополнение подтверждено.\nСумма {deposit['amount']} сум зачислена на баланс.\nЗаявка: {deposit['id']}") if accept else (f"❌ Заявка на пополнение отклонена.\nСумма: {deposit['amount']} сум\nЗаявка: {deposit['id']}")
                await app.bot.send_message(chat_id=deposit["user_id"], text=msg)
        except Exception:
            logger.exception("notify user deposit failed")
        return deposit

    async def api_state(request):
        user = get_webapp_user(request)
        if not user: return web.json_response({"error": "Откройте магазин в Telegram."}, status=401)
        is_admin = bool(admin_id() and user["id"] == admin_id())
        with db() as conn:
            expire(conn)
            waiting = conn.execute("SELECT * FROM deposits WHERE user_id=? AND status='waiting' ORDER BY created_at DESC LIMIT 1", (user["id"],)).fetchone()
            return web.json_response({"details": details(conn), "balance": balance(conn, user["id"]), "is_admin": is_admin, "waiting": rowd(waiting), "orders": list_user(conn, user["id"]), "review": list_review(conn) if is_admin else []})

    async def api_settings(request):
        user = get_webapp_user(request)
        if not user: return web.json_response({"error": "Откройте магазин в Telegram."}, status=401)
        if not admin_id() or user["id"] != admin_id(): return web.json_response({"error": "Нет доступа."}, status=403)
        body = await read_json(request)
        try:
            with db() as conn: value = set_details(conn, body.get("details", ""))
        except ValueError as e:
            return web.json_response({"error": str(e)}, status=400)
        return web.json_response({"ok": True, "details": value})

    async def api_create(request):
        user = get_webapp_user(request)
        if not user: return web.json_response({"error": "Откройте магазин в Telegram."}, status=401)
        body = await read_json(request)
        try: amount = int(body.get("amount", 0))
        except (TypeError, ValueError): amount = 0
        if amount < MIN_A or amount > MAX_A:
            return web.json_response({"error": f"Введите сумму от {MIN_A} до {MAX_A}."}, status=400)
        now = _now(); expires = now + timedelta(seconds=TTL)
        dep_id = f"D-{int(now.timestamp()*1000)}-{secrets.token_hex(3)}"
        with db() as conn:
            conn.execute("BEGIN IMMEDIATE")
            expire(conn, now)
            det = details(conn)
            if not det: return web.json_response({"error": "Сначала задайте реквизиты в админ-панели."}, status=400)
            open_w = conn.execute("SELECT id FROM deposits WHERE user_id=? AND status='waiting'", (user["id"],)).fetchone()
            if open_w:
                row = conn.execute("SELECT * FROM deposits WHERE id=?", (open_w["id"],)).fetchone()
                return web.json_response({"ok": True, "deposit": rowd(row)})
            if deposit_mail.settings():
                amount = deposit_mail.unique_amount(conn, amount, now)
            conn.execute("INSERT INTO deposits(id,user_id,username,amount,details,status,created_at,expires_at) VALUES(?,?,?,?,?,'waiting',?,?)", (dep_id, user["id"], user.get("username") or "", amount, det, _iso(now), _iso(expires)))
            row = conn.execute("SELECT * FROM deposits WHERE id=?", (dep_id,)).fetchone()
        return web.json_response({"ok": True, "deposit": rowd(row)})

    async def api_submit(request):
        user = get_webapp_user(request)
        if not user: return web.json_response({"error": "Откройте магазин в Telegram."}, status=401)
        body = await read_json(request)
        dep_id = str(body.get("id") or "").strip()
        if not dep_id: return web.json_response({"error": "Не указана заявка."}, status=400)
        with db() as conn:
            expire(conn)
            row = conn.execute("SELECT * FROM deposits WHERE id=? AND user_id=?", (dep_id, user["id"])).fetchone()
            if not row: return web.json_response({"error": "Заявка не найдена."}, status=404)
            if row["status"] in ("review", "credited", "rejected"): return web.json_response({"ok": True, "deposit": rowd(row)})
            if row["status"] != "waiting": return web.json_response({"error": "Время истекло."}, status=400)
            conn.execute("UPDATE deposits SET status='review' WHERE id=? AND status='waiting'", (dep_id,))
            row = conn.execute("SELECT * FROM deposits WHERE id=?", (dep_id,)).fetchone()
        deposit = rowd(row)
        await notify(deposit)
        return web.json_response({"ok": True, "deposit": deposit})

    async def api_decide(request):
        user = get_webapp_user(request)
        if not user: return web.json_response({"error": "Откройте магазин в Telegram."}, status=401)
        if not admin_id() or user["id"] != admin_id(): return web.json_response({"error": "Нет доступа."}, status=403)
        body = await read_json(request)
        dep_id = str(body.get("id") or "").strip()
        if not dep_id: return web.json_response({"error": "Не указана заявка."}, status=400)
        result = await decide(dep_id, user["id"], bool(body.get("accept")))
        if isinstance(result, dict) and result.get("error"):
            return web.json_response(result, status=result.get("status", 400))
        return web.json_response({"ok": True, "deposit": result})

    async def admin_action(update: Update, context: ContextTypes.DEFAULT_TYPE):
        query = update.callback_query
        await query.answer()
        if not admin_id() or query.from_user.id != admin_id():
            await query.message.reply_text("Нет доступа."); return
        data = query.data or ""
        if data.startswith("dep_yes_"): accept, dep_id = True, data[8:]
        elif data.startswith("dep_no_"): accept, dep_id = False, data[7:]
        else: return
        result = await decide(dep_id, query.from_user.id, accept)
        if isinstance(result, dict) and result.get("error"):
            await query.edit_message_text(result["error"]); return
        await query.edit_message_text(deposit_text(result), parse_mode="HTML")

    web_app.router.add_get("/api/deposit/state", api_state)
    web_app.router.add_post("/api/deposit/settings", api_settings)
    web_app.router.add_post("/api/deposit/create", api_create)
    web_app.router.add_post("/api/deposit/submit", api_submit)
    web_app.router.add_post("/api/deposit/decide", api_decide)
    cart_action = install_cart_routes(web_app, db=db, admin_id=admin_id, get_webapp_user=get_webapp_user, read_json=read_json, get_telegram_app=get_telegram_app)
    deposit_mail.install(web_app, db=db, admin_id=admin_id, get_telegram_app=get_telegram_app)
    return admin_action, cart_action

def register_deposit_handler(telegram_app, actions):
    admin_deposit_action, cart_action = actions
    telegram_app.add_handler(CallbackQueryHandler(cart_action, pattern=r"^cart_(yes|no|retry)_C-[a-f0-9]{10}$"))
    telegram_app.add_handler(CallbackQueryHandler(admin_deposit_action, pattern=r"^dep_(yes|no)_"))
