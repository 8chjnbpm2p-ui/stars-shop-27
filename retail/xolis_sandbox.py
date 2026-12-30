"""Owner-only, standalone-browser Xolis layout test. No real payment or wallet writes."""
import asyncio
from copy import deepcopy
import json
from pathlib import Path
import re
import threading
import time
from uuid import uuid4
from urllib.parse import urlsplit
from aiohttp import web
from .providers import require, Problem
from .wallet_http import COOKIE, WebWallet

ROOT=Path(__file__).resolve().parents[1]
TTL=600_000
BASE="/uzs/xolis-test/"
ASSETS=frozenset(("xolis-test.css","xolis-mode.js","xolis-sandbox-core.js","xolis-test.js",
                 "qrcode-generator.js","qrcode-generator.LICENSE.txt"))
HEADERS={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY",
         "Referrer-Policy":"no-referrer", "X-Robots-Tag":"noindex, nofollow",
         "Content-Security-Policy":"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'"}

def validate_link(value):
    require(isinstance(value,str) and 0<len(value.strip())<=1000,"Введите тестовую HTTPS-ссылку.",422)
    value=value.strip()
    require(not re.search(r"[\s\x00-\x1f\x7f\\]",value),"Некорректная ссылка.",422)
    u=urlsplit(value)
    require(u.hostname and not u.username and not u.password and (u.scheme=="https" or
            (u.scheme=="http" and u.hostname in {"localhost","127.0.0.1","::1"})),
            "Разрешены HTTPS-ссылки и HTTP на localhost.",422)
    return value

def fresh():
    return dict(v=1, link="https://example.com/?xolis-test", orders=[],balance=0)

class XolisTestState:
    """Ephemeral fixture, not a ledger. Only an authenticated owner can use the route."""
    def __init__(self):
        self.data=fresh()
        self.lock=threading.Lock()

    def apply(self,action,data,now=None):
        now=int(time.time()*1000) if now is None else now
        require(type(data) is dict,"Проверьте запрос.",400)
        with self.lock:
            s=deepcopy(self.data)
            for o in s["orders"]:
                if o["status"]=="waiting" and now>=o["expiresAt"]:
                    o["status"]="expired"
            if action in ("reset","get"):
                require(not data,"Проверьте запрос.",400)
                if action=="reset":s=fresh()
            elif action=="settings":
                require(set(data)=={"link"},"Проверьте запрос.",400)
                s["link"]=validate_link(data["link"])
            elif action=="create":
                require(set(data)=={"amount"} and type(data["amount"]) is int and
                        1000<=data["amount"]<=1000000,"Укажите от 1 000 до 1 000 000 UZS.",422)
                if not any(o["status"]=="waiting" for o in s["orders"]):
                    require(len(s["orders"])<100,"Очистите тестовый журнал.",429)
                    s["orders"].insert(0,dict(id="TEST-"+str(uuid4()),amount=data["amount"],link=validate_link(s["link"]),
                        createdAt=now,expiresAt=now+TTL,status="waiting"))
            elif action in ("submit","decide"):
                require(set(data)==({"id"} if action=="submit" else {"id","accept"}),"Проверьте запрос.",400)
                require(isinstance(data["id"],str),"Проверьте заявку.",400)
                o=next((o for o in s["orders"] if o["id"]==data["id"]),None)
                require(o,"Заявка не найдена.",404)
                if action=="submit":
                    if o["status"]=="waiting":
                        o.update(status="review",submittedAt=now)
                    elif o["status"]=="expired":
                        self.data=s
                        raise Problem("Время истекло. Создайте новую тестовую заявку.",409)
                else:
                    require(type(data["accept"]) is bool,"Укажите решение.",400)
                    if o["status"] not in ("credited","rejected"):
                        require(o["status"]=="review","Заявка ещё не отправлена.",409)
                        o.update(status="credited" if data["accept"] else "rejected",decidedAt=now)
                        if data["accept"]:s["balance"]+=o["amount"]
            else:
                raise Problem("Неизвестное действие.",404)
            self.data=s
            return deepcopy(s)

class XolisTestSite:
    def __init__(self,auth,owner,origin,root=ROOT):
        require(type(owner) is int and owner>0)
        self.auth,self.owner,self.origin=auth,owner,origin
        self.root=Path(root).resolve()
        self.sandbox=XolisTestState()
        self.gate=asyncio.Semaphore(4)

    def install(self,app):
        app.router.add_get(BASE,self.page)
        app.router.add_post(BASE+"api/{action}",self.api)
        app.router.add_get(BASE+"retail/web/{file}",self.asset)

    def guard(self,request):
        require(request.host==urlsplit(self.origin).netloc and
            not request.headers.get("X-Telegram-Init-Data") and not request.headers.get("Authorization") and
            request.headers.get("Sec-Fetch-Dest") not in ("iframe","frame") and
            "telegram" not in request.headers.get("User-Agent","").lower(),
            "Откройте тест отдельно в браузере.",403)
        if request.method=="POST":
            require(request.headers.get("Origin")==self.origin and request.headers.get("X-Shop")=="xolis-test"
                and request.content_type=="application/json","Неверный источник запроса.",403)
    async def identity(self,request):
        require(self.auth is not None,"Вход ещё не подключён.",503)
        uid=await asyncio.to_thread(self.auth.identity,request.cookies.get(COOKIE,""))
        require(uid==self.owner,"Только владелец магазина может запускать серверный тест.",403)
    async def page(self,request):
        try:
            self.guard(request);await self.identity(request)
            return web.FileResponse(self.root/"xolis-test.html",headers=HEADERS)
        except Problem as e:
            if e.code==401:raise web.HTTPSeeOther("/uzs/")
            return web.Response(text=str(e),status=e.code,headers=HEADERS)
    async def asset(self,request):
        name=request.match_info["file"]
        if name not in ASSETS:raise web.HTTPNotFound()
        p=self.root/"retail"/"web"/name
        if not p.is_file():raise web.HTTPNotFound()
        return web.FileResponse(p,headers={"X-Content-Type-Options":"nosniff"})
    async def api(self,request):
        try:
            self.guard(request)
            require(not self.gate.locked(),"Повторите позже.",429)
            async with self.gate:
                await self.identity(request)
                raw=await WebWallet.bounded_body(request,4096)
                state=self.sandbox.apply(request.match_info["action"],json.loads(raw))
                return web.json_response(state,headers=HEADERS)
        except Problem as e:
            return web.json_response({"error":str(e)},status=e.code,headers=HEADERS)
        except (TypeError,ValueError,KeyError):
            return web.json_response({"error":"Проверьте данные."},status=400,headers=HEADERS)
        except TimeoutError:
            return web.json_response({"error":"Время ожидания истекло."},status=408,headers=HEADERS)
        except Exception:
            return web.json_response({"error":"Тест временно недоступен."},status=503,headers=HEADERS)
