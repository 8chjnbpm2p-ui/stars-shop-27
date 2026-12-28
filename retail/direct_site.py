"""Keep the existing signed Telegram login page for independent direct checkout."""
import asyncio
from .balance_site import BalanceSite
from .wallet_http import WebWallet, COOKIE
from .providers import Problem

class DirectLoginSite(BalanceSite):
    def __init__(self, storefront):
        self.storefront=storefront
        super().__init__(None,storefront.auth,storefront.origin)

    async def handle(self,request):
        if request.path=="/uzs/" and request.cookies.get(COOKIE):
            try:
                self.guard(request)
                await asyncio.to_thread(self.auth.identity,request.cookies[COOKIE])
            except Problem:
                pass
            else:
                return await self.storefront.handle(request)
        return await super().handle(request)

class DirectWebWallet(WebWallet):
    def install(self,app):
        DirectLoginSite(self).install(app)
        app.router.add_post("/uzs/api/{action}",self.handle)
        app.router.add_get("/uzs/{asset:.*}",self.asset)
        app.router.add_post("/api/wallet/yupay",self.handle)
