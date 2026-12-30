"""Standalone browser-only storefront on the bot server. Never mount in the Mini App."""
import asyncio
import base64
import hashlib
import json
from pathlib import Path
import re
import secrets
from urllib.parse import urlencode, urlsplit
from aiohttp import web, ClientSession, ClientTimeout, BasicAuth
from .providers import require, Problem, equal
from .wallet import registered

ROOT = Path(__file__).resolve().parents[1]
ISSUER = "https://oauth.telegram.org"
COOKIE = "__Host-mirohodec"
NONCE = "__Host-miro-login"
STORE_RETURN = "__Host-miro-store-return"
STATIC = re.compile(r"(?:retail/web/|design/amber/|gifts/|game2?/)[A-Za-z0-9_./-]+\.(?:js|mjs|css|svg|webp|png|woff2?|html|jpg|json|mp3|ogg)|shop-display\.js|winter-tree-pixabay\.png")


def digest(s):
    return hashlib.sha256(s.encode()).hexdigest()


class BrowserAuth:
    def __init__(self, wallet, origin, client, secret, *, scope="openid profile telegram:bot_access"):
        import jwt
        self.tx = wallet.tx
        self.client, self.secret, self.scope = client, secret, scope
        self.redirect = origin + "/uzs/return"
        self.keys = jwt.PyJWKClient(ISSUER + "/.well-known/jwks.json", timeout=5)

    def begin(self):
        verifier = secrets.token_urlsafe(48)
        state = secrets.token_urlsafe(32)
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
        with self.tx() as db:
            db.execute("""INSERT INTO w_sessions(digest,purpose,expires)
                          VALUES(?,'nonce',now()+interval '5 minutes')""", (digest(state+":"+verifier),))
        return verifier, ISSUER+"/auth?"+urlencode(dict(client_id=self.client,redirect_uri=self.redirect,
            scope=self.scope,response_type="code",state=state,
            code_challenge=challenge,code_challenge_method="S256"))

    def consume(self, state, verifier):
        require(len(state)==43 and len(verifier)==64)
        with self.tx() as db:
            require(db.execute("""DELETE FROM w_sessions WHERE digest=? AND purpose='nonce'
                      AND expires>now() RETURNING digest""", (digest(state+":"+verifier),)).fetchone())

    def verify(self, raw):
        import jwt
        require(isinstance(raw,str) and len(raw)<16384)
        key=self.keys.get_signing_key_from_jwt(raw)
        require(key.algorithm_name in ("RS256","ES256","EdDSA","ES256K"))
        user=jwt.decode(raw,key.key,algorithms=[key.algorithm_name],issuer=ISSUER,
                        audience=self.client,options={"require":["exp","iat","aud","iss","sub","id"]})
        uid=user["id"]
        require(type(uid) is int and 0<uid<2**53)
        return uid

    async def exchange(self, code, verifier):
        require(code and len(code)<4096)
        async with ClientSession(timeout=ClientTimeout(total=8),trust_env=False) as client:
            async with client.post(ISSUER+"/token",auth=BasicAuth(self.client,self.secret),
                    data=dict(grant_type="authorization_code",code=code,client_id=self.client,redirect_uri=self.redirect,
                              code_verifier=verifier),allow_redirects=False) as res:
                require(res.status==200)
                raw=(await res.json())["id_token"]
        return await asyncio.to_thread(self.verify,raw)

    def issue(self, uid):
        sid=secrets.token_urlsafe(32)
        with self.tx() as db:
            registered(db,uid,"ru")
            db.execute("""INSERT INTO w_sessions(digest,uid,expires,purpose)
                       VALUES(?,?,now()+interval '12 hours','session')""",(digest(sid),uid))
        return sid

    def identity(self,sid,logout=False):
        require(sid and len(sid)==43,"Войдите через Telegram.",401)
        with self.tx() as db:
            key=digest(sid)
            row=db.execute("""SELECT uid FROM w_sessions WHERE digest=? AND purpose='session'
                             AND expires>now()""",(key,)).fetchone()
            require(row,"Сессия истекла. Войдите снова.",401)
            if logout:
                db.execute("DELETE FROM w_sessions WHERE digest=?",(key,))
            return row["uid"]


def render_store(*,demo=False):
    """Reuse the approved page, art, categories, RU/UZ, games and navigation."""
    page=(ROOT/"index.html").read_text(encoding="utf8")
    for file in ("mini", "wallet-preview"):
        page=re.sub(r'<script src="\./retail/web/'+file+r'\.js[^"]*"></script>',"",page)
    page=page.replace('<script src="https://telegram.org/js/telegram-web-app.js"></script>',"")
    page=page.replace('const API_BASE = "https://starsshopbot27.onrender.com";','const API_BASE = location.origin;')
    page=page.replace('<!-- s27:orders -->' ,'<section class="s27" id="mwOrders"></section>')
    marker='<script src="./retail/web/preview.js'
    assert page.count(marker)==1
    page=page.replace(marker,'<script src="./retail/web/wallet.js?v=28"'+(' data-demo="true"' if demo else '')+
                      '></script>\n'+marker)
    return page


class WebWallet:
    def __init__(self,wallet,origin,auth,api_key,*,demo=False,instructions=None):
        self.instructions=instructions or {}
        self.wallet,self.origin,self.auth,self._key=wallet,origin,auth,api_key
        self.demo=demo
        self.page=render_store(demo=demo)
        self.limit=asyncio.Semaphore(6)
        # Bound queued work before authentication, database access, or body parsing.
        self.admission=asyncio.Semaphore(8)
        self.webhook_admission=asyncio.Semaphore(2)
        self.budget={}
        self.catalog_lock=asyncio.Lock()
        self.cached=None
        self.until=0
        self.cookie="mw-test" if demo else COOKIE
        self.nonce="mw-login-test" if demo else NONCE

    def install(self,app):
        app.router.add_get("/uzs/",self.handle)
        app.router.add_get("/uzs/return",self.handle)
        app.router.add_post("/uzs/api/{action}",self.handle)
        app.router.add_get("/uzs/{asset:.*}",self.asset)
        app.router.add_post("/api/wallet/yupay",self.handle)

    async def asset(self,request):
        name=request.match_info["asset"]
        if not STATIC.fullmatch(name) or ".." in name or "//" in name:
            raise web.HTTPNotFound()
        path=(ROOT/name).resolve()
        if not path.is_file() or not path.is_relative_to(ROOT):
            raise web.HTTPNotFound()
        return web.FileResponse(path,headers={"X-Content-Type-Options":"nosniff"})

    def throttle(self, action, who):
        import time
        minute=int(time.monotonic()//60)
        if minute!=self.budget.get("window"):
            self.budget={"window":minute}
        key=(who,action)
        count=self.budget.get(key,0)+1
        require(count<={"login":25,"catalog":50,"edit":22,"checkout":10,"global":180,"webhook":120}.get(action,90),
                "Слишком много запросов. Попробуйте через минуту.",429)
        self.budget[key]=count

    @staticmethod
    async def bounded_body(request, limit):
        if request.content_length is not None:
            require(request.content_length <= limit,"Запрос слишком большой.",413)
        body=bytearray()
        async with asyncio.timeout(5):
            async for chunk in request.content.iter_chunked(min(4096,limit+1)):
                body.extend(chunk)
                require(len(body)<=limit,"Запрос слишком большой.",413)
        return bytes(body)

    async def handle(self, request):
        webhook=request.path=="/api/wallet/yupay"
        gate=self.webhook_admission if webhook else self.admission
        try:
            self.throttle("webhook" if webhook else "global","site")
            require(not gate.locked(),"Сервер занят. Повторите позже.",429)
            async with gate:
                return await self._handle(request)
        except Problem as exc:
            return web.json_response({"error":str(exc)},status=exc.code,
                headers={"Cache-Control":"no-store","Retry-After":"60"})

    async def _handle(self, request):
        try:
            if request.path=="/api/wallet/yupay":
                raw=await self.bounded_body(request,65536)
                await asyncio.to_thread(self.wallet.webhook,request.headers,raw,self._key)
                return web.json_response({"ok":True})
            require(request.host==urlsplit(self.origin).netloc and
                    not request.headers.get("X-Telegram-Init-Data") and not request.headers.get("Authorization")
                    and request.headers.get("Sec-Fetch-Dest") not in ("iframe","frame") and
                    "telegram" not in request.headers.get("User-Agent","").lower())
            if request.path=="/uzs/":
                result=web.Response(text=self.page,content_type="text/html")
                result.headers["Content-Security-Policy"]=("default-src 'self'; script-src 'self' 'unsafe-inline'; "
                    "style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' blob: data: https://cdn.changes.tg https://api.changes.tg https://raw.githubusercontent.com https://cdn.jsdelivr.net https://nft.fragment.com; "
                    "frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'")
            elif request.path=="/uzs/return":
                verifier=request.cookies.get(self.nonce,"")
                await asyncio.to_thread(self.auth.consume,request.query["state"],verifier)
                uid=await self.auth.exchange(request.query["code"],verifier)
                sid=await asyncio.to_thread(self.auth.issue,uid)
                store_return=equal(request.cookies.get(STORE_RETURN,""),digest(verifier+":store"))
                result=web.Response(status=303,headers={"Location":"/store/" if store_return else "/uzs/"})
                result.del_cookie(STORE_RETURN,path="/",secure=not self.demo)
                result.del_cookie(self.nonce,path="/",secure=not self.demo)
                result.set_cookie(self.cookie,sid,httponly=True,secure=not self.demo,samesite="Strict",path="/",max_age=43200)
            else:
                require(equal(request.headers.get("Origin",""),self.origin)
                        and request.content_type=="application/json" and request.headers.get("X-Shop")=="web")
                raw=await self.bounded_body(request,8192)
                require(0 < len(raw), "Проверьте запрос.",400)
                data=json.loads(raw)
                require(type(data) is dict)
                action=request.match_info["action"]
                store=request.path.startswith("/store/api/")
                async with self.limit:
                    if action=="login":
                        self.throttle(action,"site")
                        verifier,url=await asyncio.to_thread(self.auth.begin)
                        result=web.json_response(dict(url=url))
                        result.set_cookie(self.nonce,verifier,httponly=True,samesite="Lax",path="/",secure=not self.demo,max_age=300)
                        if store:
                            result.set_cookie(STORE_RETURN,digest(verifier+":store"),httponly=True,
                                             samesite="Lax",path="/",secure=not self.demo,max_age=300)
                        else:
                            result.del_cookie(STORE_RETURN,path="/",secure=not self.demo)
                    elif action=="catalog":
                        self.throttle("catalog","site")
                        require(self.wallet.permitted(), "Продажи приостановлены.", 503)
                        # Only share the public, read-only listing. An edit, checkout or
                        # dispatch always needs a new authoritative merchant response.
                        async with self.catalog_lock:
                            clock=asyncio.get_running_loop().time
                            if self.cached is None or clock()>=self.until:
                                self.cached=await asyncio.to_thread(self.wallet.listing)
                                self.until=clock()+12
                            result=web.json_response({"items":self.cached})
                    else:
                        uid=await asyncio.to_thread(self.auth.identity,request.cookies.get(self.cookie),action=="logout")
                        self.throttle(action,uid)
                        out=await asyncio.to_thread(self.dispatch,action,uid,data,store=store)
                        result=web.json_response(out)
                        if action=="logout":
                            result.del_cookie(self.cookie,path="/",secure=not self.demo)
        except Problem as exc:
            result=web.json_response({"error":str(exc)},status=exc.code)
        except TimeoutError:
            result=web.json_response({"error":"Время ожидания истекло."},status=408)
        except (ValueError,KeyError,TypeError,RecursionError):
            result=web.json_response({"error":"Проверьте данные."},status=400)
        except Exception:
            result=web.json_response({"error":"Проверка временно недоступна."},status=503)
        result.headers.update({"Cache-Control":"private, no-store","X-Frame-Options":"DENY",
                               "Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"})
        return result

    def dispatch(self,action,uid,data,*,store=False):
        w=self.wallet
        if action=="account" and set(data)=={"lang"}:
            enabled=w.permitted()
            result=dict(w.account(uid,data["lang"]), instructions=(
                self.instructions.get(data["lang"],"") if enabled else ""))
            if store:
                result.update(is_admin=uid==w.owner,admin=uid==w.owner,payments_enabled=enabled,orders_enabled=enabled)
            return result
        if store and action=="admin-list" and set(data)=={"page"}:
            return w.admin_topups(uid,data["page"])
        if store and action=="admin-decide" and set(data)=={"id","accept","amount","reference"}:
            w.guard(uid)
            require(isinstance(data["id"],str) and re.fullmatch(r"M[A-F0-9]{14}",data["id"])
                    and type(data["accept"]) is bool and type(data["amount"]) is int
                    and isinstance(data["reference"],str)
                    and re.fullmatch(r"[A-Z0-9]{6,64}",data["reference"]),
                    "Сверьте сумму и номер банковской операции.",422)
            return {"state":w.decide(uid,data["id"],data["accept"],
                              expected_amount=data["amount"],expected_reference=data["reference"])}
        if action=="history" and set(data)=={"page"}:
            return w.history(uid,data["page"])
        if action=="request" and set(data)=={"amount","reference","attempt"}:
            return w.request(uid,**data)
        if action=="edit" and set(data) in ({"rev","action"},{"rev","action","index"},
                                             {"rev","action","sku","fields","version"}):
            return w.edit(uid,**data)
        if action=="checkout" and set(data)=={"rev"}:
            return w.checkout(uid,data["rev"])
        if action=="voucher" and set(data)=={"id"}:
            return w.reveal(uid,data["id"])
        if action=="logout":
            return {"ok":True}
        raise Problem("Проверьте запрос.",400)
