"""Connect to the existing bot. Standalone UZS wallet defaults to disabled."""
import asyncio
import json
import logging
from pathlib import Path
import re

from .catalog import money
from .storefront import pin
from .integration import TelegramTransport
from .ledger import PostgresLedger
from .production import reviewed, verify_terms
from .providers import require, Problem
from .wallet import Wallet
from .direct_checkout import DirectWallet, payment_url
from .wallet_http import BrowserAuth, WebWallet
from .yupay_transport import YuPayTransport

logger = logging.getLogger(__name__)


def build_wallet(env, bot, loop, admin):
    if env.get("S27_WALLET_ENABLED") != "1":
        return None
    try:
        origin=env["S27_WEB_ORIGIN"].rstrip("/")
        require(re.fullmatch(r"https://[a-z0-9.-]+(?::[0-9]{1,5})?",origin)
                and origin!="https://8chjnbpm2p-ui.github.io")
        owner=int(env.get("S27_ADMIN_USER_ID") or admin)
        require(owner==admin and owner>0)
        direct=env.get("S27_DIRECT_CHECKOUT") == "1"
        require(direct or env["S27_OIDC_SECRET"].strip())
        client=env["S27_OIDC_CLIENT_ID"]
        require(client.isdigit() and client == env["BOT_TOKEN"].split(":")[0])
        registry=json.loads(Path(env["S27_REVIEWED_CATALOG"]).read_text(encoding="utf8"))
        verify_terms(registry, env, "uzs")
        registry=pin(registry)
        def allowed():
            return (reviewed(registry) and registry.get("standalone_uzs_allowed") is True
                    and bool(registry.get("retail_uzs")))
        require(allowed() and env.get("S27_WALLET_FULFILL")=="1")
        key=env["YUPAY_API_KEY"]
        supplier=YuPayTransport(key,allow_orders=True)
        def checked(method,path,data=None):
            if method=="POST" and path.endswith("/orders"):
                require(allowed(), "Пересмотрите условия реализации.",503)
            return supplier(method,path,data)
        cls=DirectWallet if direct else Wallet
        wallet=cls(PostgresLedger(env["S27_DATABASE_URL"]),checked,registry,owner,
                      money(env["DEPOSIT_UZS_PER_USD"]),money(env["TARGET_MARGIN"]),
                      money(env["S27_UZS_FEE"]),money(env["S27_UZS_FIXED_FEE"]),
                      low=money(env["S27_LOW_DEPOSIT_USD"]),permitted=allowed)
        if direct:
            from .balance_site import WidgetAuth
            from .direct_site import DirectWebWallet
            secret=env.get("S27_OIDC_SECRET","")
            auth=(BrowserAuth(wallet,origin,client,secret,scope="openid profile") if secret.strip()
                  else WidgetAuth(wallet,origin,client,"",scope="openid profile"))
            # Host must independently match the verified official Xolis merchant link.
            link=payment_url(env["S27_XOLIS_PAYMENT_URL"],env["S27_XOLIS_PAYMENT_HOST"])
            bank={"ru":"Оплата через Xolis", "uz":"Xolis orqali to‘lov", "payment_url":link}
            with wallet.tx() as db:
                db.execute("SELECT id FROM w_direct_orders LIMIT 0")
        else:
            auth=BrowserAuth(wallet,origin,client,env["S27_OIDC_SECRET"])
            bank={lang:env["S27_BANK_INSTRUCTIONS_"+lang.upper()].strip() for lang in ("ru","uz")}
            require(all(0<len(s)<=500 for s in bank.values()))
        return WalletRuntime((DirectWebWallet if direct else WebWallet)(wallet,origin,auth,key,instructions=bank),TelegramTransport(bot,loop))
    except Exception:
        raise RuntimeError("Не пройдена проверка конфигурации UZS. Реальные покупки отключены.") from None


def money_text(v):
    return f"{int(v):,}".replace(","," ")


def panel(wallet,uid,tab,page=0):
    from telegram import InlineKeyboardButton as B, InlineKeyboardMarkup as K
    d=wallet.dashboard(uid,page)
    titles={"requests":"Заявки", "clients":"Балансы","orders":"Заказы","log":"Журнал"}
    require(tab in titles)
    deposit=d["deposit"] if d["deposit"] is not None else "недоступен"
    lines=["Mirohodec Shop · "+titles[tab], f"YuPay · {deposit} USD   Резерв · {d['reserved']} USD",
           f"Баланс клиентов · {money_text(d['net'])} UZS",
           f"Прибыль по курсу заказа · {money_text(d['profit'])} UZS",
           f"Возвраты · {money_text(d['refunds'])} UZS   На сверке · {d['waiting']}"]
    buttons=[]
    for r in d[tab][:5]:
        lines.append("")
        if tab=="requests":
            st={"pending":"На проверке","credited":"Зачислено","rejected":"Отклонено"}[r["state"]]
            lines.append(f"{r['id']} · {st} · ID {r['uid']}\n{money_text(r['amount'])} UZS · {r['bank_ref']}")
            if r["state"]=="pending":
                buttons.append([B("Сверить "+r["id"],callback_data="mw:open:"+r["id"])])
        elif tab=="clients":
            lines.append(f"ID {r['uid']} · {money_text(r['balance'])} UZS")
        elif tab=="orders":
            st={"queued":"В очереди","sent":"Отправлено","pending":"В работе","review":"Сверка",
                "delivered":"Готово","refunded":"Возврат"}[r["state"]]
            lines.append(f"{r['id']} · {st}\nID {r['uid']} · {r['name'][:68]}\n"
                f"Цена {r['price']} UZS · Себестоимость {r['charged'] or r['cost']} USD\n"
                f"Прибыль · план {r['estimate']} · по выдаче {r['profit'] if r['profit'] is not None else '—'} UZS")
        else:
            lines.append(f"{r['created']:%d.%m %H:%M} UTC · {r['actor'] or 'Сервер'}\n{r['action']} · {r['ref']}")
    if not d[tab]:
        lines.append("\nЗаписей пока нет.")
    def button(label,name,n):
        return B(label,callback_data=f"mw:{name}:{n}")
    buttons.append(([button("‹",tab,page-1)] if page else [])+[button("Обновить",tab,page)]
                   +([button("›",tab,page+1)] if len(d[tab])>5 else []))
    buttons.extend([[button(titles[t],t,0) for t in pair] for pair in (("requests","clients"),("orders","log"))])
    buttons.append([B("← В панель владельца",callback_data="ca:owner_home")])
    return "\n".join(lines),K(buttons)


class WalletRuntime:
    def __init__(self, http, sender):
        self.http,self.w,self.sender=http,http.wallet,sender

    async def callback(self,update,context):
        from telegram import InlineKeyboardMarkup as K,InlineKeyboardButton as B
        q=update.callback_query
        uid=update.effective_user.id
        chat=update.effective_chat
        if not chat or chat.type!="private" or chat.id!=uid or uid!=self.w.owner:
            await q.answer("Только для владельца.",show_alert=True)
            return
        try:
            self.w.guard(uid)
            _,action,key=q.data.split(":",2)
            if action in ("yes","no"):
                state=await asyncio.to_thread(self.w.decide,uid,key,action=="yes")
                text=(("Оплата подтверждена" if key.startswith("D") else "Зачислено") if state=="credited" else "Отклонено")+" · "+key
                await q.answer(text)
                await q.edit_message_text(text,reply_markup=K([[B("К заявкам",callback_data="mw:requests:0")]]))
            elif action=="open":
                def ticket():
                    with self.w.tx() as db:
                        r=db.execute("SELECT * FROM w_topups WHERE id=? AND state='pending'",(key,)).fetchone()
                        require(r,"Заявка уже проверена.",409)
                        return self.w.ticket(key,r["uid"],r["amount"],r["bank_ref"])
                text=await asyncio.to_thread(ticket)
                await q.answer()
                await q.edit_message_text(text,reply_markup=K([[
                    B("Подтвердить" if key.startswith("D") else "Зачислить",callback_data="mw:yes:"+key),B("Отклонить",callback_data="mw:no:"+key)],
                    [B("Назад",callback_data="mw:requests:0")]]))
            else:
                await q.answer()
                text,kb=await asyncio.to_thread(panel,self.w,uid,action,int(key))
                await q.edit_message_text(text,reply_markup=kb)
        except Problem as exc:
            await q.answer(str(exc),show_alert=True)
        except Exception:
            logger.warning("Сбой панели UZS. Проверьте журнал перед повтором.")
            try:
                await q.answer("Проверьте статус в журнале.",show_alert=True)
            except Exception:
                pass

    def install_polling(self,app):
        from telegram.ext import CallbackQueryHandler
        app.add_handler(CallbackQueryHandler(self.callback,pattern=r"^mw:"),group=-14)

    def install(self,app,retail=None):
        self.http.install(app)
        if retail:
            retail.wallet=self
        async def worker(operation,period):
            while True:
                try:
                    active=await asyncio.to_thread(operation)
                except Exception:
                    logger.error("Операция кошелька отложена. Проверьте подключение.")
                    await asyncio.sleep(15)
                else:
                    await asyncio.sleep(.25 if active else period)
        async def lifecycle(app):
            tasks=[asyncio.create_task(worker(op,delay)) for op,delay in
                   ((self.w.work,3),(lambda:self.w.send_one(self.sender),3),(self.w.monitor,180))]
            try:
                yield
            finally:
                for t in tasks:t.cancel()
                await asyncio.gather(*tasks,return_exceptions=True)
        app.cleanup_ctx.append(lifecycle)
