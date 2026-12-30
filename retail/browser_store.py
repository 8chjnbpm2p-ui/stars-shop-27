"""Public browser storefront, separate from the Telegram Mini App.

All payment mutations use the existing reviewed Wallet runtime. If it is not
enabled, the storefront shares the existing authenticated read-only balance,
never displays bank instructions and cannot accept orders or deposits.
"""
import asyncio
import json
from pathlib import Path
import re
from urllib.parse import urlsplit
from aiohttp import web
from .providers import Problem, require
from .wallet_http import COOKIE, WebWallet
from .balance_site import ORIGIN
from .mini import statement
from .wallet import admin_snapshot

ROOT=Path(__file__).resolve().parents[1]
ASSET=re.compile(r"(?:browser-store|retail/web|design/amber|gifts)/[A-Za-z0-9_./-]+\.(?:js|mjs|css|svg|webp|png|woff2?|jpg|jpeg|json)")
CSP=("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
     "font-src 'self' data:; img-src 'self' blob: data: https://cdn.changes.tg https://api.changes.tg "
     "https://raw.githubusercontent.com https://cdn.jsdelivr.net https://nft.fragment.com https://fragment.com; "
     "connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'")
HEADERS={"X-Frame-Options":"DENY","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer",
         "Content-Security-Policy":CSP,"Cache-Control":"private, no-store"}

class BrowserStore:
    def __init__(self, *, runtime=None, balance_site=None, owner=None, root=ROOT):
        self.runtime=runtime
        self.balance_site=balance_site
        self.owner=owner if type(owner) is int and owner>0 else None
        self.root=Path(root).resolve()
        self.gate=asyncio.Semaphore(6)

    def install(self,app):
        app.router.add_get("/store",self.redirect)
        app.router.add_get("/store/",self.page)
        app.router.add_post("/store/api/{action}",self.runtime.http.handle if self.runtime else self.readonly)
        app.router.add_get("/store/{asset:.*}",self.asset)

    def guard(self, request):
        require(request.host==urlsplit(ORIGIN).netloc and not request.headers.get("X-Telegram-Init-Data")
                and not request.headers.get("Authorization")
                and request.headers.get("Sec-Fetch-Dest") not in ("iframe","frame")
                and "telegram" not in request.headers.get("User-Agent","").lower(),
                "Откройте магазин отдельно в браузере.",403)
        if request.method=="POST":
            require(request.headers.get("Origin")==ORIGIN and request.headers.get("X-Shop")=="web"
                    and request.content_type=="application/json","Неверный источник запроса.",403)

    async def redirect(self,request):
        raise web.HTTPFound("/store/")

    async def page(self,request):
        file=self.root/"store.html"
        if not file.is_file():
            raise web.HTTPNotFound()
        return web.FileResponse(file,headers=HEADERS)

    async def asset(self,request):
        name=request.match_info["asset"]
        if not ASSET.fullmatch(name) or ".." in name or "//" in name:
            raise web.HTTPNotFound()
        # The public storefront never loads Mini App purchasing or games scripts.
        if name.startswith("retail/web/") and name.endswith(".js") and name!="retail/web/preview-data.js":
            raise web.HTTPNotFound()
        file=(self.root/name).resolve()
        if not file.is_file() or not file.is_relative_to(self.root):
            raise web.HTTPNotFound()
        return web.FileResponse(file,headers={"X-Content-Type-Options":"nosniff"})

    async def readonly(self,request):
        try:
            self.guard(request)
            require(not self.gate.locked(),"Сервер занят. Повторите позже.",429)
            async with self.gate:
                raw=await WebWallet.bounded_body(request,8192)
                data=json.loads(raw)
                require(type(data) is dict,"Проверьте запрос.",400)
                action=request.match_info["action"]
                site=self.balance_site
                if site:site.guard(request)
                if action=="login" and not data:
                    require(site and site.auth,"Вход ещё подключается.",503)
                    return web.json_response({"url":"/uzs/"},headers=HEADERS)
                if action=="catalog":
                    raise Problem("Продажи пока отключены.",503)
                require(site and site.auth,"Вход ещё подключается.",503)
                if action not in ("account","history","logout","admin-list"):
                    raise Problem("Приём платежей и покупки пока отключены.",503)
                require(action!="logout" or not data,"Проверьте запрос.",400)
                uid=await asyncio.to_thread(site.auth.identity,request.cookies.get(COOKIE,""),action=="logout")
                owner=self.owner is not None and uid==self.owner
                if action=="admin-list":
                    require(owner,"Недостаточно прав.",403)
                    require(set(data)=={"page"},"Проверьте запрос.",400)
                    out=await asyncio.to_thread(admin_snapshot,site.ledger.transaction,data["page"])
                    return web.json_response(out,headers=HEADERS)
                if action=="logout" and not data:
                    result=web.json_response({"ok":True},headers=HEADERS)
                    result.del_cookie(COOKIE,path="/",secure=True)
                    return result
                if action=="account":
                    require(set(data)=={"lang"} and data["lang"] in ("ru","uz"),"Проверьте запрос.",400)
                    page=0
                else:
                    require(set(data)=={"page"},"Проверьте запрос.",400)
                    page=data["page"]
                record=await asyncio.to_thread(statement,site.ledger,uid,page)
                out=dict(uid=uid,balance=record["balance"],operations=record["operations"],
                         topups=record["requests"],orders=[],more=record["more"],
                         cart={"rev":None,"items":[]},instructions="",admin=owner,is_admin=owner,
                         payments_enabled=False,orders_enabled=False)
                return web.json_response(out,headers=HEADERS)
        except Problem as ex:
            return web.json_response({"error":str(ex)},status=ex.code,headers=HEADERS)
        except (ValueError,TypeError,KeyError,RecursionError):
            return web.json_response({"error":"Проверьте данные."},status=400,headers=HEADERS)
        except TimeoutError:
            return web.json_response({"error":"Время ожидания истекло."},status=408,headers=HEADERS)
        except Exception:
            return web.json_response({"error":"Сервис временно недоступен."},status=503,headers=HEADERS)
