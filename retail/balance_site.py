"""Independent read-only UZS balance viewer. No payment or supplier endpoints."""
import asyncio
from html import escape
from types import SimpleNamespace
from urllib.parse import urlsplit
from aiohttp import web
from .ledger import PostgresLedger
from .mini import statement
from .providers import Problem, require
from .wallet_http import BrowserAuth, COOKIE, NONCE

ORIGIN = "https://starsshopbot27.onrender.com"
HEADERS = {
    "Cache-Control": "private, no-store", "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://oauth.telegram.org; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
}

def fmt(n):
    return f"{int(n):,}".replace(",", " ") + " сум"

def layout(body):
    return """<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mirohodec Shop · Баланс</title>
<style> *{box-sizing:border-box}body{margin:0;background:#f8f6f1;color:#222;font:16px system-ui,sans-serif}main{max-width:540px;margin:auto;padding:24px}header{display:flex;align-items:center;gap:10px;font-size:22px;font-weight:800;margin:14px 0 28px}.star{font-size:34px;color:#ffbb32}.hero{background:linear-gradient(135deg,#fff0c6,#ffcf65);border-radius:24px;padding:24px;color:#392705;display:grid;gap:14px}.hero strong{font-size:36px;letter-spacing:-1px}.panel{margin-top:16px;padding:20px;border-radius:20px;border:1px solid #e6e1d8;background:#fff}.muted{color:#73706b;line-height:1.5}.row{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid #ece8df}.row span{overflow-wrap:anywhere}.row b{white-space:nowrap}button{width:100%;border:0;border-radius:14px;background:#ffbf35;color:#302109;font:700 16px system-ui;padding:14px;margin-top:12px;cursor:pointer}button:disabled{opacity:.55;cursor:default}.secondary{background:#eee9df}.fine{font-size:13px}.panel h2{margin:0 0 12px;font-size:19px}@media(prefers-color-scheme:dark){body{background:#17171a;color:#f4f2ef}.panel{background:#25252a;border-color:#38383e}.row{border-color:#38383e}.muted{color:#bebbc2}.secondary{background:#403b30;color:#f4eddf}.hero{background:linear-gradient(145deg,#302f37,#725429);color:#fff7e8}}
</style><main><header><span class="star">★</span>Mirohodec Shop</header>"""+body+"</main></html>"

def page(body,status=200):
    return web.Response(text=layout(body),status=status,content_type="text/html",headers=HEADERS)

def login_page(ready, message="", status=200):
    return page('<div class="hero"><span>Баланс</span><strong>— сум</strong></div><section class="panel"><h2>Войти в аккаунт</h2><p class="muted">Твой баланс в Telegram и на сайте общий.</p>'+
       ('<p class="muted">'+escape(message)+'</p>' if message else '')+
       ('<form method="post" action="/uzs/login"><button>Войти через Telegram</button></form>' if ready else '<button disabled>Вход через Telegram</button><p class="muted fine">Вход ещё подключается.</p>')+
       '</section>',status)

def signed_page(data):
    labels={"topup":"Пополнение","purchase":"Покупка","refund":"Возврат"}
    items=''.join('<div class="row"><span>'+escape(labels.get(r["kind"],"Операция"))+'</span><b>'+escape(fmt(r["amount"]))+'</b></div>' for r in data["operations"])
    return page('<div class="hero"><span>Баланс</span><strong>'+escape(fmt(data["balance"]))+'</strong></div><section class="panel"><h2>Операции</h2>'+
                  (items or '<p class="muted">Операций пока нет.</p>')+'</section><form method="post" action="/uzs/logout"><button class="secondary">Выйти</button></form>')

class BalanceSite:
    def __init__(self,ledger,auth,origin=ORIGIN):
        self.ledger,self.auth,self.origin=ledger,auth,origin
        self.gate=asyncio.Semaphore(6)
        self.window=-1
        self.count=0

    def install(self,app):
        app.router.add_get("/uzs/",self.handle,allow_head=False)
        app.router.add_post("/uzs/login",self.handle)
        app.router.add_get("/uzs/return",self.handle,allow_head=False)
        app.router.add_post("/uzs/logout",self.handle)

    def guard(self,request):
        require(request.host==urlsplit(self.origin).netloc and request.headers.get("Sec-Fetch-Dest") not in ("iframe","frame"),"Откройте сайт отдельно.",403)
        if request.method=="POST":
            require(request.headers.get("Origin")==self.origin,"Неверный источник запроса.",403)
        minute=int(asyncio.get_running_loop().time()//60)
        if minute!=self.window:
            self.window,self.count=minute,0
        self.count+=1
        require(self.count<=120 and not self.gate.locked(),"Попробуйте позже.",429)

    async def handle(self,request):
        try:
            self.guard(request)
            async with self.gate:
                path=request.path
                if path=="/uzs/":
                    if not self.auth:
                        return login_page(False)
                    sid=request.cookies.get(COOKIE,"")
                    if not sid:
                        return login_page(True)
                    try:
                        uid=await asyncio.to_thread(self.auth.identity,sid)
                    except Problem:
                        return login_page(True,"Сессия истекла. Войдите снова.")
                    return signed_page(await asyncio.to_thread(statement,self.ledger,uid,0))
                require(self.auth is not None,"Вход ещё подключается.",503)
                if path=="/uzs/login":
                    verifier,url=await asyncio.to_thread(self.auth.begin)
                    result=web.Response(status=303,headers=dict(HEADERS,Location=url))
                    result.set_cookie(NONCE,verifier,httponly=True,secure=True,samesite="Lax",path="/",max_age=300)
                    return result
                if path=="/uzs/return":
                    require(set(request.query)<={"state","code"} and len(request.query)==2,"Войдите снова.",400)
                    verifier=request.cookies.get(NONCE,"")
                    await asyncio.to_thread(self.auth.consume,request.query["state"],verifier)
                    uid=await self.auth.exchange(request.query["code"],verifier)
                    sid=await asyncio.to_thread(self.auth.issue,uid)
                    result=web.Response(status=303,headers=dict(HEADERS,Location="/uzs/"))
                    result.del_cookie(NONCE,path="/",secure=True)
                    result.set_cookie(COOKIE,sid,httponly=True,secure=True,samesite="Lax",path="/",max_age=43200)
                    return result
                if path=="/uzs/logout":
                    await asyncio.to_thread(self.auth.identity,request.cookies.get(COOKIE,""),True)
                    result=web.Response(status=303,headers=dict(HEADERS,Location="/uzs/"))
                    result.del_cookie(COOKIE,path="/",secure=True)
                    return result
                raise Problem("Страница не найдена.",404)
        except Problem as e:
            if e.code in (401,403,400):
                return login_page(bool(self.auth),"Войдите через Telegram заново.",e.code)
            return page('<section class="panel"><p class="muted">Сервис временно недоступен.</p></section>',e.code)
        except Exception:
            return page('<section class="panel"><p class="muted">Сервис временно недоступен.</p></section>',503)

def install_balance_site(app,env):
    ledger=PostgresLedger(env["S27_DATABASE_URL"]) if env.get("S27_DATABASE_URL") else None
    client=env.get("S27_OIDC_CLIENT_ID","")
    secret=env.get("S27_OIDC_SECRET","")
    token=env.get("BOT_TOKEN","")
    auth=None
    if ledger and client.isdecimal() and client==token.split(":")[0] and bool(secret.strip()):
        auth=BrowserAuth(SimpleNamespace(tx=ledger.transaction),ORIGIN,client,secret,scope="openid profile")
    BalanceSite(ledger,auth).install(app)
