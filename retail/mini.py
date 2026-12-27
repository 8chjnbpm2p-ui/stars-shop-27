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


def order_history(ledger, uid):
    """Read only the authenticated user's own Stars orders, even with sales switched off."""
    require(type(uid) is int and 0 < uid < 2**53)
    with ledger.transaction() as db:
        rows = db.execute("""SELECT id,created,name,category,xtr,state,nick FROM orders
                            WHERE uid=? ORDER BY created_seq DESC LIMIT 100""", (uid,)).fetchall()
    return [dict(r) for r in rows]


def install_statement(app, token, ledger, *, orders_live=False):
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
    async def history(request):
        headers = {"Cache-Control":"private, no-store", "X-Content-Type-Options":"nosniff"}
        try:
            uid = telegram_user(request.headers.get("X-Telegram-Init-Data",""), token)
            require(not request.query, "Проверьте запрос.",400)
            require(ledger is not None and not slots.locked(), "Заказы временно недоступны.",503)
            async with slots:
                rows = await asyncio.to_thread(order_history, ledger, uid)
            return web.json_response({"orders":rows,"actions_available":orders_live},headers=headers)
        except Problem as error:
            return web.json_response({"error":str(error)},status=error.code,headers=headers)
        except Exception:
            return web.json_response({"error":"Не удалось загрузить заказы."},status=503,headers=headers)

    app.router.add_get("/api/retail/wallet",get,allow_head=False)
    app.router.add_get("/api/retail/order-history",history,allow_head=False)


def install_mini(app, env, *, orders_live=False):
    dsn=env.get("S27_DATABASE_URL")
    install_statement(app,env["BOT_TOKEN"], PostgresLedger(dsn) if dsn else None, orders_live=orders_live)
