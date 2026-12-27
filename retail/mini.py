"""Authenticated, read-only UZS statement in Telegram. No UZS payment route or deep link."""
import asyncio
from aiohttp import web
from .providers import telegram_user, Problem, require
from .ledger import PostgresLedger
from .wallet import balance


def statement(ledger, uid, page):
    require(type(uid) is int and 0 < uid < 2**53)
    require(type(page) is int and 0 <= page <= 100000, "Проверьте страницу.", 400)
    with ledger.transaction() as db:
        total = balance(db, uid)
        entries = db.execute("""SELECT kind,amount,ref,created FROM w_entries WHERE uid=?
                            ORDER BY seq DESC LIMIT 21 OFFSET ?""", (uid, page*20)).fetchall()
        pending = db.execute("""SELECT id,amount,state,created FROM w_topups WHERE uid=?
                            AND state!='credited' ORDER BY created DESC,id LIMIT 5""", (uid,)).fetchall()
    def safe(row):
        return dict(row, created=row["created"].isoformat())
    return dict(balance=total, operations=list(map(safe,entries[:20])),
                requests=list(map(safe,pending)) if not page else [], more=len(entries)>20)


def install_statement(app, token, ledger):
    slots = asyncio.Semaphore(4)
    async def get(request):
        headers = {"Cache-Control":"private, no-store", "X-Content-Type-Options":"nosniff"}
        try:
            uid = telegram_user(request.headers.get("X-Telegram-Init-Data",""),token)
            require(set(request.query)<= {"page"} and len(request.query)<=1, "Проверьте запрос.",400)
            raw = request.query.get("page","0")
            require(raw.isascii() and raw.isdecimal() and len(raw)<=6,"Проверьте страницу.",400)
            require(ledger is not None and not slots.locked(),"Кошелёк временно недоступен.",503)
            async with slots:
                result = await asyncio.to_thread(statement,ledger,uid,int(raw))
            return web.json_response(result, headers=headers)
        except Problem as error:
            return web.json_response({"error":str(error)}, status=error.code, headers=headers)
        except Exception:
            return web.json_response({"error":"Не удалось обновить баланс."},status=503,headers=headers)
    app.router.add_get("/api/retail/wallet",get,allow_head=False)


def install_owner_test(app, token, owner):
    """Return only the simulation seed to the authenticated owner; never access a ledger."""
    try:
        owner = int(owner)
    except (TypeError, ValueError):
        owner = 0

    async def seed(request):
        headers = {"Cache-Control":"private, no-store", "X-Content-Type-Options":"nosniff"}
        try:
            uid = telegram_user(request.headers.get("X-Telegram-Init-Data",""), token)
            require(owner > 0 and uid == owner, "Доступ только владельцу.", 403)
        except Problem:
            return web.json_response({"error":"Доступ только владельцу."}, status=403, headers=headers)
        return web.json_response({"mode":"simulation","test_balance":1000000,"currency":"UZS"}, headers=headers)

    app.router.add_get("/api/retail/owner-test", seed, allow_head=False)


def install_mini(app, env):
    dsn=env.get("S27_DATABASE_URL")
    install_statement(app,env["BOT_TOKEN"], PostgresLedger(dsn) if dsn else None)
    install_owner_test(app, env["BOT_TOKEN"], env.get("ADMIN_CHAT_ID"))
