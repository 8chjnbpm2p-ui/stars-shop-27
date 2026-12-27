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

DEMO_ID=91001


def demo(stack,port):
    local="http://127.0.0.1:"+str(port)
    w,supplier=fixture(stack.enter_context(cluster()),stack.enter_context(tempfile.TemporaryDirectory()))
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
        if request.path=="/uzs/api/login":
            res=web.json_response({"url":"/uzs/"})
            res.set_cookie(storefront.cookie,auth.issue(DEMO_ID),httponly=True,samesite="Strict")
            return res
        if request.path=="/test-bank":
            if request.method=="POST":
                if request.headers.get("Origin")!=local:raise web.HTTPForbidden()
                form=await request.post()
                w.decide(w.owner,form["id"],form["action"]=="yes")
            req=w.dashboard(w.owner)["requests"]
            html="<meta charset=utf-8><h2>Учебный банк · Без переводов</h2>"
            for r in req:
                html+=f'<form method="post">{r["id"]} · ID {r["uid"]} · {r["bank_ref"]} · {r["amount"]} UZS · {r["state"]}'
                if r["state"]=="pending":
                    html+=f'<input type="hidden" name="id" value="{r["id"]}"><button name="action" value="yes">Зачислить</button><button name="action" value="no">Отклонить</button>'
                html+='</form>'
            return web.Response(text=html+'<a href="/uzs/">В магазин</a>',content_type='text/html')
        res=await handler(request)
        if request.path=="/uzs/":
            if not request.cookies.get(storefront.cookie):
                res.set_cookie(storefront.cookie,auth.issue(DEMO_ID),httponly=True,samesite="Strict")
        return res
    app=web.Application(middlewares=[loopback])
    WalletRuntime(storefront,lambda *args:True).install(app)
    return app


if __name__=="__main__":
    port=int(os.getenv("PORT","8072"))
    with ExitStack() as stack:
        print(f"Магазин http://127.0.0.1:{port}/uzs/ · Учебный банк http://127.0.0.1:{port}/test-bank")
        web.run_app(demo(stack,port),host="127.0.0.1",port=port,access_log=None)
