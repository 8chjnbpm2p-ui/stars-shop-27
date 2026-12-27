"""Independent read-only UZS balance viewer. No payment or supplier endpoints."""
import asyncio
import json
import secrets
from time import time
from html import escape
from types import SimpleNamespace
from urllib.parse import urlsplit
from aiohttp import web
from .ledger import PostgresLedger
from .mini import statement
from .providers import Problem, require, equal
from .wallet_http import BrowserAuth, COOKIE, NONCE, ISSUER, digest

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

class WidgetAuth(BrowserAuth):
    """Official Telegram JS Login: signature, audience and one-time nonce, no client secret."""
    def challenge(self):
        nonce = secrets.token_urlsafe(32)
        with self.tx() as db:
            db.execute("""INSERT INTO w_sessions(digest,purpose,expires)
                          VALUES(?,'nonce',now()+interval '5 minutes')""",(digest("widget:"+nonce),))
        return nonce

    def accept(self, raw, nonce):
        import jwt
        require(isinstance(raw,str) and 0<len(raw)<=16384 and isinstance(nonce,str) and len(nonce)==43,
                "Войдите снова.",403)
        try:
            key = self.keys.get_signing_key_from_jwt(raw)
            require(key.algorithm_name=="RS256", "Войдите снова.",403)
            claims = jwt.decode(raw,key.key,algorithms=["RS256"],issuer=ISSUER,audience=self.client,
                options={"require":["exp","iat","aud","iss","sub","id","nonce"]})
            uid = claims["id"]
            require(type(uid) is int and 0<uid<2**53 and isinstance(claims["nonce"],str)
                    and equal(claims["nonce"],nonce) and -15<=time()-claims["iat"]<=300,
                    "Войдите снова.",403)
        except Problem:
            raise
        except Exception:
            raise Problem("Войдите снова.",403) from None
        with self.tx() as db:
            require(db.execute("""DELETE FROM w_sessions WHERE digest=? AND purpose='nonce'
                   AND expires>now() RETURNING digest""",(digest("widget:"+nonce),)).fetchone(),
                   "Войдите снова.",403)
        return self.issue(uid)


def widget_page(client, nonce):
    csp = secrets.token_urlsafe(24)
    options = json.dumps({"client_id":int(client),"scope":["profile"],"nonce":nonce,"lang":"ru"})
    body = '<div class="hero"><span>Баланс</span><strong>— сум</strong></div><section class="panel"><h2>Войти в аккаунт</h2><p class="muted">Твой баланс в Telegram и на сайте общий.</p><button id="tg-login">Войти через Telegram</button><p id="tg-login-status" class="muted fine" role="status"></p></section>'
    body += '<script nonce="'+csp+'" src="https://oauth.telegram.org/js/telegram-login.js?6"></script>'
    body += '<script nonce="'+csp+'">const config='+options+';' + """
const button=document.getElementById("tg-login"), status=document.getElementById("tg-login-status");
button.addEventListener("click",()=>{
  if(!window.Telegram?.Login){status.textContent="Не удалось загрузить вход. Обнови страницу.";return;}
  button.disabled=true;status.textContent="Открываем Telegram…";
  try{Telegram.Login.auth(config,async result=>{
    if(!result?.id_token){status.textContent="Вход не завершён.";button.disabled=false;return;}
    try{
      const response=await fetch("/uzs/widget-return",{method:"POST",credentials:"same-origin",
        headers:{"Content-Type":"application/json"},body:JSON.stringify({id_token:result.id_token})});
      if(!response.ok)throw Error("login failed");
      location.replace("/uzs/");
    }catch{status.textContent="Не удалось войти. Обнови страницу.";button.disabled=false;}
  });}catch{status.textContent="Разреши открытие окна Telegram.";button.disabled=false;}
});
</script>"""
    result=page(body)
    result.headers["Content-Security-Policy"]=("default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-"+csp+
        "' https://oauth.telegram.org; connect-src 'self' https://oauth.telegram.org; frame-src https://oauth.telegram.org; "+
        "form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
    result.headers["Cross-Origin-Opener-Policy"]="same-origin-allow-popups"
    result.set_cookie(NONCE,nonce,httponly=True,secure=True,samesite="Lax",path="/",max_age=300)
    return result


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
        app.router.add_post("/uzs/widget-return",self.handle)

    def guard(self,request):
        require(request.host==urlsplit(self.origin).netloc and request.headers.get("Sec-Fetch-Dest") not in ("iframe","frame"),"Откройте сайт отдельно.",403)
        if request.method=="POST":
            require(request.headers.get("Origin")==self.origin,"Неверный источник запроса.",403)
        minute=int(asyncio.get_running_loop().time()//60)
        if minute!=self.window:
            self.window,self.count=minute,0
        self.count+=1
        require(self.count<=120 and not self.gate.locked(),"Попробуйте позже.",429)

    async def sign_in_page(self):
        if isinstance(self.auth,WidgetAuth):
            nonce=await asyncio.to_thread(self.auth.challenge)
            return widget_page(self.auth.client,nonce)
        return login_page(bool(self.auth))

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
                        return await self.sign_in_page()
                    try:
                        uid=await asyncio.to_thread(self.auth.identity,sid)
                    except Problem:
                        return await self.sign_in_page()
                    return signed_page(await asyncio.to_thread(statement,self.ledger,uid,0))
                require(self.auth is not None,"Вход ещё подключается.",503)
                if path=="/uzs/widget-return":
                    require(isinstance(self.auth,WidgetAuth) and request.content_type=="application/json",
                            "Войдите снова.",403)
                    require((request.content_length is None or request.content_length<=18000),
                            "Запрос слишком большой.",413)
                    raw=bytearray()
                    async with asyncio.timeout(5):
                        async for chunk in request.content.iter_chunked(4096):
                            raw.extend(chunk)
                            require(len(raw)<=18000,"Запрос слишком большой.",413)
                    data=json.loads(raw)
                    require(type(data) is dict and set(data)=={"id_token"},"Войдите снова.",403)
                    sid=await asyncio.to_thread(self.auth.accept,data["id_token"],request.cookies.get(NONCE,""))
                    result=web.json_response({"ok":True},headers=HEADERS)
                    result.del_cookie(NONCE,path="/",secure=True)
                    result.set_cookie(COOKIE,sid,httponly=True,secure=True,samesite="Lax",path="/",max_age=43200)
                    return result
                require(not isinstance(self.auth,WidgetAuth) or path=="/uzs/logout","Войдите через кнопку сайта.",403)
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
    client=env.get("S27_OIDC_CLIENT_ID") or "8999149594"
    secret=env.get("S27_OIDC_SECRET","")
    token=env.get("BOT_TOKEN","")
    auth=None
    if ledger and client.isdecimal() and client==token.split(":")[0]:
        if secret.strip():
            auth=BrowserAuth(SimpleNamespace(tx=ledger.transaction),ORIGIN,client,secret,scope="openid profile")
        else:
            auth=WidgetAuth(SimpleNamespace(tx=ledger.transaction),ORIGIN,client,"",scope="openid profile")
    BalanceSite(ledger,auth).install(app)
