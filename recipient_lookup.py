"""Authenticated, lookup-only YuPay route for the cart recipient UI.

No order, wallet, database, payment, or fulfilment code is invoked here.
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import time
from collections import OrderedDict, deque

from aiohttp import web

from retail.providers import Problem
from retail.yupay_transport import YuPayTransport


def install_cart_recipient_lookup(web_app, *, get_webapp_user, transport_factory=None):
    factory = transport_factory or (
        lambda: YuPayTransport(os.environ.get("YUPAY_API_KEY", ""), allow_orders=False)
    )
    transport = None
    last_by_user = OrderedDict()
    global_requests = deque()
    active = 0

    def reply(data, status=200):
        return web.json_response(data, status=status, headers={"Cache-Control": "no-store"})

    async def lookup(request):
        nonlocal transport, active
        user = get_webapp_user(request)
        if not user:
            return reply({"error": "Откройте магазин в Telegram."}, 401)
        if request.content_length is not None and request.content_length > 4096:
            return reply({"error": "Запрос слишком большой."}, 413)
        try:
            raw = await request.read()
            if len(raw) > 4096:
                return reply({"error": "Запрос слишком большой."}, 413)
            body = json.loads(raw)
            if not isinstance(body, dict) or set(body) != {"username"}:
                raise ValueError()
            username = body.get("username")
            if not isinstance(username, str):
                raise ValueError()
            username = username.strip().lstrip("@").lower()
            if not re.fullmatch(r"[a-z0-9_]{5,32}", username):
                raise ValueError()
        except (ValueError, TypeError):
            return reply({"error": "Проверьте Telegram username."}, 400)

        now = time.monotonic()
        uid = int(user["id"])
        while global_requests and now - global_requests[0] >= 60:
            global_requests.popleft()
        if (now - last_by_user.get(uid, -1e9) < 2
                or len(global_requests) >= 100 or active >= 6):
            return reply({"error": "Подождите немного и повторите проверку."}, 429)
        if transport is None:
            try:
                transport = factory()
            except Exception:
                return reply({"error": "Проверка через YuPay пока недоступна."}, 503)
        last_by_user[uid] = now
        last_by_user.move_to_end(uid)
        if len(last_by_user) > 2048:
            last_by_user.popitem(last=False)
        global_requests.append(now)
        active += 1
        try:
            result = await asyncio.to_thread(
                transport, "POST", "/merchant/v2/telegram/check-username",
                {"username": username},
            )
            name = result.get("name")
            if (result.get("status") != "valid" or result.get("reason")
                    or not isinstance(name, str) or not name.strip()
                    or len(name.strip()) > 100 or not name.isprintable()):
                return reply({"error": "Получатель не найден или не подтверждён."}, 422)
            return reply({"eligible": True, "username": username, "name": name.strip()})
        except Problem:
            return reply({"error": "YuPay не подтвердил получателя. Проверьте username."}, 422)
        except Exception:
            return reply({"error": "Проверка через YuPay временно недоступна. Повторите позже."}, 503)
        finally:
            active -= 1

    web_app.router.add_post("/api/cart/recipient-check", lookup)
