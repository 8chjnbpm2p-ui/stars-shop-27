"""Local-only checkout walkthrough. Uses a disposable PostgreSQL DB, simulated bank and YuPay."""
import asyncio
import os
import sys
import tempfile
from pathlib import Path
from contextlib import ExitStack
from aiohttp import web

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from wallet_pg import cluster
from test_wallet import fixture
from retail.wallet_http import BrowserAuth,WebWallet
from retail.wallet_runtime import WalletRuntime
from retail.mini import statement
from retail.storefront import pin, inventory_report
from retail.providers import Problem
from retail.simulator import DEMO_ADMIN
from retail.prepare_frontend import render
from retail.demo import Demo
from datetime import datetime,timezone,timedelta
import html as markup

DEMO_ID=91001


def setup(stack):
    ledger=stack.enter_context(cluster())
    directory=stack.enter_context(tempfile.TemporaryDirectory())
    w,supplier=fixture(ledger,directory)
    # Synthetic supplier mappings only. Never read deployment credentials or approval files.
    registry=supplier.registry
    registry.update(authorized=True,reviewed_for_region_and_age=True,payment_allowed=True,
        valid_until=(datetime.now(timezone.utc)+timedelta(hours=3)).isoformat(),
        storefront_sha256=inventory_report()["storefront_sha256"],retail_uzs={},storefront={})
    for cat, entries in {
        "pubg":[("UC","60 UC"),("UC","325 UC")],
        "ml":[("Алмазы","86 💎"),("Алмазы","172 💎")],
        "gi":[("Кристаллы Сотворения","60 кристаллов"),("Кристаллы Сотворения","330 кристаллов"),
              ("Благословение полой луны","Благословение полой луны")],
    }.items():
        for sku,(group,name) in zip(supplier.inventory["test-"+cat]["skus"],entries):
            registry["storefront"][sku["sku_id"]]=[cat,group,name]
    sku=supplier.vouchers["test-rb-global"]["skus"][0]["sku_id"]
    registry["storefront"][sku]=["rb","Подарочные карты","100 Robux (карта)"]
    supplier.registry=w.registry=pin(registry)
    stars=Demo(ledger,fixture=supplier)
    from dataclasses import replace
    from decimal import Decimal
    stars.shop.pricing=replace(stars.shop.pricing,buyer_uzs_per_xtr=Decimal("115"))
    return ledger,w,stars


def demo(stack,port):
    local="http://127.0.0.1:"+str(port)
    ledger,w,stars=setup(stack)
    page=render().replace('<script src="https://telegram.org/js/telegram-web-app.js"></script>',"")
    page=page.replace('src="./retail/web/mini.js?', 'data-fixture="local" src="./retail/web/mini.js?')
    page=page.replace('const API_BASE = "https://starsshopbot27.onrender.com";','const API_BASE = "/blocked";')
    policy="default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'"
    auth=BrowserAuth(w,local,"demo","demo")
    storefront=WebWallet(w,local,auth,"mock",demo=True,instructions={
        "ru":"Учебная операция. Укажите номер DEMO12345. Никому не переводите деньги.",
        "uz":"Sinov uchun DEMO12345 raqamini yozing. Pul o‘tkazmang."})
    @web.middleware
    async def loopback(request,handler):
        if request.host!="127.0.0.1:"+str(port) or request.headers.get("Origin",local)!=local:
            raise web.HTTPForbidden()
        if request.path=="/":
            raise web.HTTPFound("/uzs/")
        if request.path=="/telegram/":
            return web.Response(text=page,content_type="text/html",headers={"Content-Security-Policy":policy})
        if request.path.startswith("/local/stars/"):
            if request.headers.get("X-Miro-Test")!="local":raise web.HTTPForbidden()
            path=request.path.rsplit("/",1)[-1]
            try:
                if path=="wallet":
                    data=await asyncio.to_thread(statement,ledger,DEMO_ID,int(request.query.get("page","0")))
                elif path in ("catalog","orders","quote","invoice","voucher"):
                    args=await request.json() if request.method=="POST" else {}
                    if path=="invoice":
                        if request.method!="POST" or set(args)!={"id"}:raise web.HTTPBadRequest()
                        await asyncio.to_thread(stars.pay,DEMO_ID,args["id"])
                        data={"queued":True}
                    else:
                        data=await asyncio.to_thread(stars.action,DEMO_ID,"/test/"+path,args)
                else:raise web.HTTPNotFound()
                return web.json_response(data,headers={"Cache-Control":"no-store"})
            except Problem as e:
                return web.json_response({"error":str(e)},status=e.code)
        if request.path=="/uzs/api/login":
            res=web.json_response({"url":"/uzs/"})
            res.set_cookie(storefront.cookie,auth.issue(DEMO_ID),httponly=True,samesite="Strict")
            return res
        if request.path=="/test-bank":
            if request.method=="POST":
                if request.headers.get("Origin")!=local:raise web.HTTPForbidden()
                form=await request.post()
                if form["id"].startswith("s27-"):
                    await asyncio.to_thread(stars.shop.decide,DEMO_ADMIN,form["id"],"approve" if form["action"]=="yes" else "reject")
                else:
                    await asyncio.to_thread(w.decide,w.owner,form["id"],form["action"]=="yes")
                raise web.HTTPSeeOther("/test-bank")
            req=w.dashboard(w.owner)["requests"]
            html="<meta charset=utf-8><h2>Учебный банк · Без переводов</h2>"
            html+='<p><a href="/telegram/">Магазин Stars</a> · <a href="/uzs/">Кошелёк UZS</a></p>'
            for order in stars.shop.orders(DEMO_ID):
                html+=f'<form method="post">{markup.escape(order["name"])} · {order["xtr"]} XTR · {order["status"]}'
                if order["state"]=="WAIT_ADMIN":
                    html+=f'<input type="hidden" name="id" value="{order["id"]}"><button name="action" value="yes">Подтвердить</button><button name="action" value="no">Отклонить</button>'
                html+='</form>'
            for r in req:
                html+=f'<form method="post">{r["id"]} · ID {r["uid"]} · {r["bank_ref"]} · {r["amount"]} UZS · {r["state"]}'
                if r["state"]=="pending":
                    html+=f'<input type="hidden" name="id" value="{r["id"]}"><button name="action" value="yes">Зачислить</button><button name="action" value="no">Отклонить</button>'
                html+='</form>'
            return web.Response(text=html+'<a href="/uzs/">В магазин</a>',content_type='text/html')
        res=await handler(request)
        if request.path=="/uzs/":
            res.headers["Content-Security-Policy"]=policy
            if not request.cookies.get(storefront.cookie):
                res.set_cookie(storefront.cookie,auth.issue(DEMO_ID),httponly=True,samesite="Strict")
        return res
    app=web.Application(middlewares=[loopback])
    app.router.add_get("/telegram/{asset:.*}",storefront.asset)
    async def worker():
        while True:
            await asyncio.to_thread(stars.shop.tick)
            await asyncio.sleep(1)
    async def lifespan(_app):
        task=asyncio.create_task(worker())
        try:yield
        finally:
            task.cancel()
            await asyncio.gather(task,return_exceptions=True)
    app.cleanup_ctx.append(lifespan)
    WalletRuntime(storefront,lambda *args:True).install(app)
    return app


if __name__=="__main__":
    port=int(os.getenv("PORT","8072"))
    with ExitStack() as stack:
        print(f"Магазин http://127.0.0.1:{port}/uzs/ · Учебный банк http://127.0.0.1:{port}/test-bank")
        web.run_app(demo(stack,port),host="127.0.0.1",port=port,access_log=None)
