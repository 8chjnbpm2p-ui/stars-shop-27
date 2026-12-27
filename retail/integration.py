"""Opt-in integration points for the existing aiohttp + python-telegram-bot application.
Transport is constructed only by the opt-in server configuration."""
import asyncio
import json
from .providers import Problem, require, telegram_user


class Runtime:
    def __init__(self, shop, bot_token):
        self.shop = shop
        self._token = bot_token

    def buyer(self, headers):
        auth = headers.get("Authorization", "")
        raw = auth[4:] if auth.startswith("tma ") else headers.get("X-Telegram-Init-Data", "")
        return telegram_user(raw, self._token)

    def dispatch(self, path, headers, data):
        uid = self.buyer(headers)
        if path == "catalog":
            return dict(items=self.shop.listing(), admin=uid == self.shop.admin)
        if path == "orders":
            return self.shop.orders(uid)
        if path == "admin":
            return self.shop.dashboard(uid)
        if path == "decision":
            return self.shop.decide(uid, data["id"], data["action"])
        if path == "voucher":
            return self.shop.reveal(uid, data["id"])
        if path == "quote":
            require(set(data) == {"sku","fields","version","attempt"}
                    and isinstance(data["sku"],str) and isinstance(data["version"],str))
            return self.shop.quote(uid, **data)
        if path == "invoice":
            # No endpoint accepts a screenshot, a client amount, a paid flag or a simulation.
            require(set(data) == {"id"})
            self.shop.invoice(uid, data["id"])
            return {"queued":True}
        raise Problem("Неизвестный маршрут.", 404)

    def install(self, web_app, telegram_app=None, *, polling_installed=False):
        from aiohttp import web

        async def endpoint(request):
            try:
                raw = await request.read()
                require(len(raw) <= 65536, "Запрос слишком большой.", 413)
                path = request.path.rsplit("/",1)[1]
                if path in ("telegram","yupay"):
                    wallet = getattr(self, "wallet", None)
                    handled = path=="yupay" and wallet and await asyncio.to_thread(
                        wallet.w.webhook,request.headers,raw,self.shop.yp_key,shared=True)
                    if not handled:
                        await asyncio.to_thread(getattr(self.shop,path),request.headers,raw)
                    result = {"ok":True}
                else:
                    body = json.loads(raw) if raw else {}
                    require(isinstance(body,dict))
                    result = await asyncio.to_thread(self.dispatch,path,request.headers,body)
                return web.json_response(result,headers={"Cache-Control":"no-store"})
            except Problem as exc:
                return web.json_response({"error":str(exc)},status=exc.code)
            except (ValueError,TypeError,KeyError,RecursionError):
                return web.json_response({"error":"Проверьте запрос."},status=400)
            except Exception:
                return web.json_response({"error":"Проверка временно недоступна."},status=503)

        for name in ("catalog","orders","admin"):
            web_app.router.add_get("/api/retail/"+name,endpoint)
        for name in ("quote","invoice","decision","voucher","yupay"):
            web_app.router.add_post("/api/retail/"+name,endpoint)
        if telegram_app is None:
            web_app.router.add_post("/api/retail/telegram",endpoint)
        elif not polling_installed:
            self.install_polling(telegram_app)

        async def worker():
            while True:
                try:
                    await asyncio.to_thread(self.shop.tick)
                except Exception:
                    # No payloads, Telegram IDs or secrets in the shared application logs.
                    await asyncio.sleep(2)
                await asyncio.sleep(1)

        async def lifecycle(app):
            task = asyncio.create_task(worker())
            try:
                yield
            finally:
                task.cancel()
                await asyncio.gather(task,return_exceptions=True)

        web_app.cleanup_ctx.append(lifecycle)

    @staticmethod
    def belongs(event):
        if "pre_checkout_query" in event:
            return str(event["pre_checkout_query"].get("invoice_payload","")).startswith("s27-")
        if "callback_query" in event:
            return str(event["callback_query"].get("data","")).startswith(("approve:s27-", "reject:s27-"))
        message = event.get("message",{})
        return (message.get("text") == "/paysupport" or
                str(message.get("successful_payment",{}).get("invoice_payload","")).startswith("s27-"))

    def install_polling(self, telegram_app):
        # Existing bot uses polling. Its authenticated Update is not an HTTP webhook.
        from telegram import Update
        from telegram.ext import ApplicationHandlerStop, TypeHandler

        async def receive(update, context):
            if not (update.pre_checkout_query or update.callback_query or update.message):
                return
            event = update.to_dict()
            if not self.belongs(event):
                return
            try:
                await asyncio.to_thread(self.shop.accept_bot_update,event)
                if update.pre_checkout_query:
                    # Do not wait for the supplier reconciliation loop to deliver this answer.
                    await asyncio.to_thread(self.shop.drain,checkout_only=True)
            except Exception:
                # Protect PTB logs. Orders with no confirmed payment remain blocked.
                await asyncio.to_thread(self.shop.report_update_error)
            raise ApplicationHandlerStop()

        telegram_app.add_handler(TypeHandler(Update, receive), group=-11)


class TelegramTransport:
    """Transport binding for an injected, already initialized PTB bot.
    Constructing a Runtime does not create this transport or send anything."""
    def __init__(self, bot, loop):
        self.bot, self.loop = bot, loop

    async def _invoke(self, name, args):
        from telegram import LabeledPrice, InlineKeyboardMarkup
        allowed = {"sendMessage":"send_message","sendInvoice":"send_invoice",
                   "answerPreCheckoutQuery":"answer_pre_checkout_query",
                   "refundStarPayment":"refund_star_payment","answerCallbackQuery":"answer_callback_query"}
        require(name in allowed)
        params = args.copy()
        if name == "sendInvoice":
            require(params["currency"] == "XTR" and params["provider_token"] == ""
                    and len(params["prices"]) == 1 and params["payload"].startswith("s27-"))
            params["prices"] = [LabeledPrice(**p) for p in params["prices"]]
        if "reply_markup" in params:
            params["reply_markup"] = InlineKeyboardMarkup.de_json(params["reply_markup"], self.bot)
        res = await getattr(self.bot,allowed[name])(**params)
        return res is True if name == "refundStarPayment" else bool(res)

    def __call__(self, method, args):
        # Only the outbox worker calls this function, never the event-loop thread.
        task = asyncio.run_coroutine_threadsafe(self._invoke(method,args),self.loop)
        return task.result(timeout=6)
