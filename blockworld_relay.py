"""Authenticated Block World WebSocket relay. Rooms are temporary, not persistent."""
import asyncio
import json
import re
import time
import secrets
from collections import Counter
from aiohttp import web, WSMsgType

ROOM = re.compile(r"BW[A-Z0-9]{4,20}")
INVITE_TOKEN = re.compile(r"[A-F0-9]{24}")
MAX_MESSAGE = 2 * 1024 * 1024
MAX_SOCKETS = 96
BROWSER_INVITE_TTL = 15 * 60
MAX_BROWSER_INVITES = 24

# Keep the relay fail-closed and reserve authoritative updates for the host.
BASE_MESSAGES = frozenset({
    "world-edits", "player", "player-hit", "chat", "drop-request",
    "drop-spawn", "drop-remove", "leave",
})
HOST_MESSAGES = BASE_MESSAGES | {
    "world-init", "full", "sleep-status", "chest-sync", "furnace-sync",
    "arrow-spawn", "arrow-stop", "arrow-damage", "invite-invalid",
}
GUEST_MESSAGES = BASE_MESSAGES | {
    "sleep-vote", "chest-request", "furnace-request", "bow-shot", "invite-joined",
}

def make_blockworld_relay(verify, allowed_origin):
    rooms = {}
    accounts = Counter()
    sockets = set()

    async def send(ws, packet):
        if ws.closed:
            return False
        try:
            await asyncio.wait_for(ws.send_str(json.dumps(packet, ensure_ascii=False, separators=(",", ":"), allow_nan=False)), 5)
            return True
        except (ConnectionError, asyncio.TimeoutError, ValueError, RuntimeError):
            return False

    async def handler(request):
        if request.headers.get("Origin") != allowed_origin:
            return web.json_response({"error": "Origin not allowed"}, status=403)
        if len(sockets) >= MAX_SOCKETS:
            return web.json_response({"error": "Game server busy"}, status=503)
        ws = web.WebSocketResponse(heartbeat=40, max_msg_size=MAX_MESSAGE, compress=False)
        sockets.add(ws)
        uid = None
        room = None
        peer = None
        counted = False
        browser_grant = None
        try:
            await ws.prepare(request)
            msg = await ws.receive(timeout=10)
            if msg.type != WSMsgType.TEXT or len(msg.data) > 16000:
                return ws
            try:
                auth = json.loads(msg.data)
            except ValueError:
                return ws
            if not isinstance(auth, dict) or auth.get("type") != "auth":
                return ws
            host_code = auth.get("host")
            if "browserInvite" in auth:
                grant = auth["browserInvite"]
                code = grant.get("room") if isinstance(grant, dict) else None
                token = grant.get("token") if isinstance(grant, dict) else None
                candidate = rooms.get(code) if isinstance(code, str) and ROOM.fullmatch(code) else None
                if (
                    host_code is not None
                    or not candidate
                    or candidate["host"].closed
                    or not isinstance(token, str)
                    or not INVITE_TOKEN.fullmatch(token)
                    or candidate["browser_invites"].get(token, 0) <= time.monotonic()
                ):
                    await send(ws, {"type": "error", "code": "browser-invite-invalid", "message": "Ссылка для браузера недействительна, использована или просрочена. Попроси новую."})
                    return ws
                browser_grant = (candidate, token)
            else:
                init_data = auth.get("initData")
                user = verify(init_data) if isinstance(init_data, str) else None
                if not user:
                    await send(ws, {"type": "error", "code": "auth", "message": "Открой игру через Telegram или попроси хозяина прислать ссылку для браузера."})
                    return ws
                uid = user["id"]
                if accounts[uid] >= 3:
                    await send(ws, {"type": "error", "code": "busy", "message": "Закрой лишние окна игры."})
                    return ws
                accounts[uid] += 1
                counted = True
            if host_code is not None:
                if not isinstance(host_code, str) or not ROOM.fullmatch(host_code) or host_code in rooms:
                    await send(ws, {"type": "error", "code": "room", "message": "Не удалось создать комнату."})
                    return ws
                peer = host_code
                room = {"code": host_code, "host": ws, "guests": {}, "browser_invites": {}}
                rooms[host_code] = room
            else:
                peer = "P" + secrets.token_hex(12)
            if not await send(ws, {"type": "ready", "id": peer}):
                return ws
            window_start = time.monotonic()
            messages = 0
            byte_count = 0
            async for msg in ws:
                if msg.type != WSMsgType.TEXT:
                    if msg.type in (WSMsgType.CLOSE, WSMsgType.CLOSED, WSMsgType.ERROR):
                        break
                    continue
                now = time.monotonic()
                if now - window_start >= 1:
                    window_start, messages, byte_count = now, 0, 0
                messages += 1
                byte_count += len(msg.data.encode("utf-8"))
                if messages > 240 or byte_count > 4 * MAX_MESSAGE:
                    await send(ws, {"type": "error", "code": "rate", "message": "Слишком много игровых данных."})
                    break
                try:
                    p = json.loads(msg.data)
                except ValueError:
                    continue
                if not isinstance(p, dict):
                    continue
                kind = p.get("type")
                if kind == "browser-invite-create" and room is not None and room["host"] is ws:
                    request_id = p.get("requestId")
                    if not isinstance(request_id, str) or not INVITE_TOKEN.fullmatch(request_id):
                        continue
                    invites = room["browser_invites"]
                    for key, expiry in list(invites.items()):
                        if expiry <= now:
                            invites.pop(key, None)
                    if len(invites) >= MAX_BROWSER_INVITES:
                        await send(ws, {"type": "browser-invite", "requestId": request_id, "message": "Слишком много активных ссылок. Подожди, пока одна будет использована или истечёт."})
                        continue
                    token = secrets.token_hex(12).upper()
                    invites[token] = now + BROWSER_INVITE_TTL
                    if not await send(ws, {"type": "browser-invite", "requestId": request_id, "token": token}):
                        break
                elif kind == "join" and room is None:
                    code = p.get("room")
                    candidate = rooms.get(code) if isinstance(code, str) else None
                    if browser_grant is not None and (
                        candidate is not browser_grant[0]
                        or "inviteToken" in p
                        or candidate["browser_invites"].get(browser_grant[1], 0) <= now
                    ):
                        await send(ws, {"type": "error", "code": "browser-invite-invalid", "message": "Эта ссылка больше не даёт доступ к комнате. Попроси новую."})
                        break
                    if not candidate or candidate["host"].closed:
                        await send(ws, {"type": "error", "code": "peer-unavailable", "message": "Комната не найдена. Хозяин должен быть в игре."})
                        break
                    if len(candidate["guests"]) >= 7:
                        await send(ws, {"type": "error", "code": "full", "message": "Комната заполнена."})
                        break
                    connection = {"type": "connection", "peer": peer}
                    if "inviteToken" in p:
                        token = p["inviteToken"]
                        if not isinstance(token, str) or not INVITE_TOKEN.fullmatch(token):
                            await send(ws, {"type": "error", "code": "invite-invalid", "message": "Некорректная ссылка приглашения."})
                            break
                        connection["inviteToken"] = token
                    if browser_grant is not None:
                        candidate["browser_invites"].pop(browser_grant[1], None)
                    room = candidate
                    room["guests"][peer] = ws
                    if not await send(ws, {"type": "joined", "peer": code}):
                        break
                    if not await send(room["host"], connection):
                        break
                elif kind == "data" and room is not None:
                    target = p.get("peer")
                    data = p.get("data")
                    if not isinstance(target, str) or not isinstance(data, dict):
                        continue
                    dtype = data.get("type")
                    if not isinstance(dtype, str):
                        continue
                    if peer == room["code"]:
                        if dtype not in HOST_MESSAGES:
                            continue
                        dest = room["guests"].get(target)
                    else:
                        if target != room["code"] or dtype not in GUEST_MESSAGES:
                            continue
                        dest = room["host"]
                        if dtype == "player":
                            data["id"] = peer
                        if dtype == "leave":
                            data["id"] = peer
                    if dest:
                        delivered = await send(dest, {"type": "data", "peer": peer, "data": data})
                        if not delivered:
                            await dest.close(code=1011, message=b'Game connection lost')
                            if peer != room["code"]:
                                break
                elif kind == "disconnect" and room is not None:
                    if peer == room["code"]:
                        target = p.get("peer")
                        dest = room["guests"].get(target) if isinstance(target, str) else None
                        if dest:
                            await dest.close()
                    else:
                        break
        except (asyncio.TimeoutError, ConnectionError):
            pass
        finally:
            if room:
                if peer == room["code"]:
                    if rooms.get(peer) is room:
                        rooms.pop(peer, None)
                    guests = list(room["guests"].values())
                    room["guests"].clear()
                    async def close_guest(guest):
                        await send(guest, {"type": "error", "code": "host-left", "message": "Хозяин закрыл комнату."})
                        await guest.close(code=1000, message=b'Host left')
                    await asyncio.gather(*(close_guest(guest) for guest in guests), return_exceptions=True)
                else:
                    room["guests"].pop(peer, None)
                    await send(room["host"], {"type": "closed", "peer": peer})
            if counted:
                accounts[uid] -= 1
                if not accounts[uid]:
                    accounts.pop(uid, None)
            sockets.discard(ws)
            await ws.close()
        return ws

    return handler
