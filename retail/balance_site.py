"""Independent read-only UZS balance viewer. No payment or supplier endpoints."""
import asyncio
import json
import logging
import gzip
import io
from urllib.request import Request, urlopen
from jwt import PyJWKClient
from jwt.exceptions import PyJWKClientConnectionError
import re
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
log = logging.getLogger("retail.balance_site")

class LoginProblem(Problem):
    def __init__(self, reason, status=403):
        super().__init__("Войдите снова.", status)
        self.reason = reason

def check(condition, reason):
    if not condition:
        raise LoginProblem(reason)

def browser_key_valid(value):
    return isinstance(value,str) and re.fullmatch(r"[A-Za-z0-9_-]{43}",value) is not None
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
.amount-picker{border:0;padding:0;margin:0;min-width:0;position:relative}.amount-picker legend{font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:#73706b;font-weight:700;margin:0 0 9px}.amount-radio{position:absolute;width:1px;height:1px;opacity:0;clip-path:inset(50%)}.amount-readout{margin:0 0 12px;border:1px solid #ddd8ce;background:#f8f6f1;border-radius:16px;padding:17px 15px;display:flex;justify-content:space-between;align-items:baseline;gap:7px}.amount-readout span{display:none;font-weight:800;font-size:32px;letter-spacing:-1px;line-height:1.15}.amount-readout small{color:#807767;font-weight:600}.amount-options{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.amount-options label{display:grid;place-items:center;min-height:46px;padding:8px 3px;border-radius:12px;border:1px solid #ddd8ce;background:#f8f6f1;font-size:clamp(12px,3.6vw,15px);font-weight:750;white-space:nowrap;cursor:pointer}.amount-options label:active{transform:scale(.97)}.amount-hint{font-size:13px;margin:9px 0 0;color:#75716b;line-height:1.4}.payment-button{margin-top:16px}.payment-button:disabled{background:#eee7d9;color:#837d71;opacity:1}
#amount-50:checked~.amount-readout .amount-50{display:inline}#amount-50:checked~.amount-options label[for="amount-50"]{border-color:#e0a321;background:#fff1ca;color:#765007;box-shadow:inset 0 0 0 1px #e0a321}#amount-50:focus-visible~.amount-options label[for="amount-50"]{outline:2px solid #b17b15;outline-offset:2px}
#amount-100:checked~.amount-readout .amount-100{display:inline}#amount-100:checked~.amount-options label[for="amount-100"]{border-color:#e0a321;background:#fff1ca;color:#765007;box-shadow:inset 0 0 0 1px #e0a321}#amount-100:focus-visible~.amount-options label[for="amount-100"]{outline:2px solid #b17b15;outline-offset:2px}
#amount-250:checked~.amount-readout .amount-250{display:inline}#amount-250:checked~.amount-options label[for="amount-250"]{border-color:#e0a321;background:#fff1ca;color:#765007;box-shadow:inset 0 0 0 1px #e0a321}#amount-250:focus-visible~.amount-options label[for="amount-250"]{outline:2px solid #b17b15;outline-offset:2px}
#amount-500:checked~.amount-readout .amount-500{display:inline}#amount-500:checked~.amount-options label[for="amount-500"]{border-color:#e0a321;background:#fff1ca;color:#765007;box-shadow:inset 0 0 0 1px #e0a321}#amount-500:focus-visible~.amount-options label[for="amount-500"]{outline:2px solid #b17b15;outline-offset:2px}
#amount-1000:checked~.amount-readout .amount-1000{display:inline}#amount-1000:checked~.amount-options label[for="amount-1000"]{border-color:#e0a321;background:#fff1ca;color:#765007;box-shadow:inset 0 0 0 1px #e0a321}#amount-1000:focus-visible~.amount-options label[for="amount-1000"]{outline:2px solid #b17b15;outline-offset:2px}
@media(prefers-color-scheme:dark){.amount-picker legend,.amount-hint{color:#bcb9bf}.amount-readout,.amount-options label{background:#202024;border-color:#414147}.amount-readout small{color:#c1bcb1}.payment-button:disabled{background:#38352e;color:#aaa394}#amount-50:checked~.amount-options label[for="amount-50"]{border-color:#ffbf35;background:#403520;color:#ffd477;box-shadow:inset 0 0 0 1px #ffbf35}#amount-100:checked~.amount-options label[for="amount-100"]{border-color:#ffbf35;background:#403520;color:#ffd477;box-shadow:inset 0 0 0 1px #ffbf35}#amount-250:checked~.amount-options label[for="amount-250"]{border-color:#ffbf35;background:#403520;color:#ffd477;box-shadow:inset 0 0 0 1px #ffbf35}#amount-500:checked~.amount-options label[for="amount-500"]{border-color:#ffbf35;background:#403520;color:#ffd477;box-shadow:inset 0 0 0 1px #ffbf35}#amount-1000:checked~.amount-options label[for="amount-1000"]{border-color:#ffbf35;background:#403520;color:#ffd477;box-shadow:inset 0 0 0 1px #ffbf35}}</style><main><header><span class="star">★</span>Mirohodec Shop</header>"""+body+"</main></html>"

def page(body,status=200):
    return web.Response(text=layout(body),status=status,content_type="text/html",headers=HEADERS)

def login_page(ready, message="", status=200):
    return page('<div class="hero"><span>Баланс</span><strong>— сум</strong></div><section class="panel"><h2>Войти в аккаунт</h2><p class="muted">Твой баланс в Telegram и на сайте общий.</p>'+
       ('<p class="muted">'+escape(message)+'</p>' if message else '')+
       ('<form method="post" action="/uzs/login"><button>Войти через Telegram</button></form>' if ready else '<button disabled>Вход через Telegram</button><p class="muted fine">Вход ещё подключается.</p>')+
       '</section>',status)

def topup_preview():
    amounts=[50,100,250,500,1000]
    radio=''.join(f'<input class="amount-radio" type="radio" name="amount" id="amount-{a}" value="{a*1000}"'+(' checked' if a==100 else '')+'>' for a in amounts)
    readout=''.join(f'<span class="amount-{a}">{a*1000:,}</span>'.replace(',', ' ') for a in amounts)
    options=''.join(f'<label for="amount-{a}">{a*1000:,}</label>'.replace(',', ' ') for a in amounts)
    return ('<section class="panel"><h2>Пополнение</h2><fieldset class="amount-picker"><legend>Сумма</legend>'+radio+
            '<div class="amount-readout" aria-hidden="true">'+readout+'<small>UZS</small></div>'+
            '<div class="amount-options">'+options+'</div></fieldset>'+
            '<button class="payment-button" disabled>Оплатить</button><p class="amount-hint">Приём платежей ещё не подключён.</p></section>')

def signed_page(data,owner=False):
    labels={"topup":"Пополнение","purchase":"Покупка","refund":"Возврат"}
    items=''.join('<div class="row"><span>'+escape(labels.get(r["kind"],"Операция"))+'</span><b>'+escape(fmt(r["amount"]))+'</b></div>' for r in data["operations"])
    return page('<div class="hero"><span>Баланс</span><strong>'+escape(fmt(data["balance"]))+'</strong></div>'+topup_preview()+'<section class="panel"><h2>Операции</h2>'+
                  (items or '<p class="muted">Операций пока нет.</p>')+'</section><form method="post" action="/uzs/logout"><button class="secondary">Выйти</button></form>'+('<section class="panel"><h2>Xolis · тест</h2><p class="muted">Изолированная админка, без реальной оплаты.</p><a href="/uzs/xolis-test/">Открыть тестирование</a></section>' if owner else ''))


class TelegramKeys(PyJWKClient):
    """Retrieve the official key set even when a CDN returns gzip to urllib."""
    def fetch_data(self):
        try:
            request=Request(self.uri,headers={"Accept":"application/json","Accept-Encoding":"identity"})
            with urlopen(request,timeout=self.timeout,context=getattr(self,"ssl_context",None)) as response:
                if response.geturl()!=self.uri or response.status!=200:
                    raise ValueError("Unexpected key endpoint")
                raw=response.read(65537)
                if len(raw)>65536:
                    raise ValueError("Key set too large")
                if raw.startswith(b"\x1f\x8b"):
                    with gzip.GzipFile(fileobj=io.BytesIO(raw)) as stream:
                        raw=stream.read(65537)
                if len(raw)>65536:
                    raise ValueError("Key set too large")
                data=json.loads(raw.decode("utf-8"))
                if not isinstance(data,dict) or not isinstance(data.get("keys"),list):
                    raise ValueError("Invalid key set")
        except Exception as exc:
            log.warning("Telegram public key fetch failed: %s",type(exc).__name__)
            raise PyJWKClientConnectionError("Telegram keys unavailable") from None
        if self.jwk_set_cache is not None:
            self.jwk_set_cache.put(data)
        return data


class WidgetAuth(BrowserAuth):
    """Official Telegram JS Login: signature, audience and one-time nonce, no client secret."""
    def __init__(self,*args,**kwargs):
        super().__init__(*args,**kwargs)
        self.keys=TelegramKeys(ISSUER+"/.well-known/jwks.json",timeout=8)

    def challenge(self, browser_key):
        nonce = secrets.token_urlsafe(32)
        with self.tx() as db:
            db.execute("""DELETE FROM w_sessions WHERE purpose='nonce' AND expires<=now()""")
            db.execute("""INSERT INTO w_sessions(digest,purpose,expires)
                          VALUES(?,'nonce',now()+interval '5 minutes')""",
                       (digest("widget:"+browser_key+":"+nonce),))
        return nonce

    def accept(self, raw, nonce, browser_key):
        import jwt
        check(isinstance(raw,str) and 0<len(raw)<=16384,"TOKEN")
        check(browser_key_valid(browser_key),"COOKIE")
        check(browser_key_valid(nonce),"NONCE")
        try:
            header=jwt.get_unverified_header(raw)
            check(header.get("alg")=="RS256" and isinstance(header.get("kid"),str) and 0<len(header["kid"])<=256,"TOKEN")
        except LoginProblem:
            raise
        except Exception:
            raise LoginProblem("TOKEN") from None
        try:
            key = self.keys.get_signing_key(header["kid"])
        except Exception as exc:
            log.warning("Telegram login key lookup: %s",type(exc).__name__)
            raise LoginProblem("KEYS") from None
        check(key.algorithm_name=="RS256","ALGORITHM")
        try:
            claims = jwt.decode(raw,key.key,algorithms=["RS256"],issuer=ISSUER,
                leeway=15,options={"require":["exp","iat","aud","iss","sub","id","nonce"],"verify_aud":False})
        except Exception as exc:
            log.warning("Telegram login token verification: %s",type(exc).__name__)
            raise LoginProblem("SIGNATURE") from None
        # Validate audience exactly, including Telegram's numeric identifier representation.
        audience=claims["aud"]
        accepted = [audience] if not isinstance(audience,list) else audience
        check(bool(accepted) and all(type(v) in (str,int) for v in accepted)
              and [str(v) for v in accepted]==[str(self.client)],"AUDIENCE")
        uid = claims["id"]
        if isinstance(uid,str) and re.fullmatch(r"[1-9][0-9]{0,15}",uid):
            uid=int(uid)
        check(type(uid) is int and 0<uid<2**53,"USER")
        check(isinstance(claims["nonce"],str) and equal(claims["nonce"],nonce),"NONCE")
        with self.tx() as db:
            check(db.execute("""DELETE FROM w_sessions WHERE digest=? AND purpose='nonce'
                  AND expires>now() RETURNING digest""",
                  (digest("widget:"+browser_key+":"+nonce),)).fetchone(),"EXPIRED")
        return self.issue(uid)


def widget_page(client, nonce, browser_key):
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
        headers:{"Content-Type":"application/json"},body:JSON.stringify({id_token:result.id_token,nonce:config.nonce})});
      if(!response.ok){const error=await response.json().catch(()=>({}));status.textContent="Не удалось войти. Код: "+(error.code||response.status)+". Обнови страницу.";button.disabled=false;return;}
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
    result.set_cookie(NONCE,browser_key,httponly=True,secure=True,samesite="Lax",path="/",max_age=900)
    return result


class BalanceSite:
    def __init__(self,ledger,auth,origin=ORIGIN,*,owner=None):
        self.ledger,self.auth,self.origin=ledger,auth,origin
        self.owner=owner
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

    async def sign_in_page(self,request):
        if isinstance(self.auth,WidgetAuth):
            browser_key=request.cookies.get(NONCE,"")
            if not browser_key_valid(browser_key): browser_key=secrets.token_urlsafe(32)
            nonce=await asyncio.to_thread(self.auth.challenge,browser_key)
            return widget_page(self.auth.client,nonce,browser_key)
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
                        return await self.sign_in_page(request)
                    try:
                        uid=await asyncio.to_thread(self.auth.identity,sid)
                    except Problem:
                        return await self.sign_in_page(request)
                    return signed_page(await asyncio.to_thread(statement,self.ledger,uid,0),owner=uid==self.owner)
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
                    check(type(data) is dict and set(data)=={"id_token","nonce"},"BODY")
                    sid=await asyncio.to_thread(self.auth.accept,data["id_token"],data["nonce"],request.cookies.get(NONCE,""))
                    result=web.json_response({"ok":True},headers=HEADERS)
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
            if request.path=="/uzs/widget-return":
                code=getattr(e,"reason","REQUEST")
                log.warning("Telegram login rejected: %s (HTTP %s)",code,e.code)
                return web.json_response({"ok":False,"code":code},status=e.code,headers=HEADERS)
            if e.code in (401,403,400):
                return login_page(bool(self.auth),"Войдите через Telegram заново.",e.code)
            return page('<section class="panel"><p class="muted">Сервис временно недоступен.</p></section>',e.code)
        except Exception as exc:
            if request.path=="/uzs/widget-return":
                log.warning("Telegram login error: %s",type(exc).__name__)
                return web.json_response({"ok":False,"code":"SERVER"},status=503,headers=HEADERS)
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
    owner=None
    try:
        actor=int(env.get("ADMIN_CHAT_ID") or "")
        configured=int(env.get("S27_ADMIN_USER_ID") or actor)
        if actor>0 and actor==configured:owner=actor
    except (ValueError,TypeError):
        pass
    BalanceSite(ledger,auth,owner=owner).install(app)
    if auth and owner:
        from .xolis_sandbox import XolisTestSite
        XolisTestSite(auth,owner,ORIGIN).install(app)
