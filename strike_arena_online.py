"""Authenticated, ephemeral two-player relay for STRIKE ARENA casual duels.

Host client runs the isolated game simulation. No shop data, payment
credentials, database, rankings, prizes, purchases or other games accessed.
Only signed Telegram profile names and bounded game packets are relayed.
"""
import asyncio
import json
import math
import re
import secrets
import time
import unicodedata
from collections import defaultdict, deque

from aiohttp import web, WSMsgType

ROOM = re.compile(r"SA[0-9A-F]{24}")
LIMITS = {"duel": (5, 10, 15), "party": (15, 25, 40)}
MAX_SOCKETS = 64
MAX_PACKET = 16000
WAIT_TTL = 300
READY_TTL = 45
MATCH_TTL = 250
SECONDS = 180
# Compact numeric actor snapshot. Names, equipment type and teams are taken
# from the authenticated match config, never accepted in arbitrary states.
ACTOR_NUM = {
    "x": (-22, 22), "z": (-27, 27), "y": (-1, 10), "yaw": (-4, 4), "pitch": (-1.5, 1.5),
    "vx": (-12, 12), "vz": (-12, 12), "vy": (-30, 12), "recovery": (0, 1.0),
    "duck": (0, 1.01), "aim": (0, 1.01), "pace": (0, 1.01), "lean": (-.15, .15),
    "traveled": (0, 2500), "respawn": (0, 4), "hp": (0, 100), "shield": (0, 40.1),
    "cooldown": (0, 2), "reload": (0, 3), "change": (0, 1), "kick": (0, 1.01),
    "flash": (0, 1), "pain": (0, 1), "protection": (0, 2.5),
}
ACTOR_INT = {
    "score": (0, 40), "falls": (0, 40), "helps": (0, 40), "damage": (0, 10000),
    "shots": (0, 3000), "hits": (0, 3000), "streak": (0, 40), "bestStreak": (0, 40),
    "active": (0, 1),
}
# Protocol 1: fixed-order arrays instead of repeating 35 field names
# for every actor at 20 Hz. Validated identically to the legacy JSON format.
PACK_FIELDS = tuple("x z y yaw pitch vx vz vy duck aim pace lean traveled respawn hp shield cooldown reload change recovery kick flash pain protection score falls helps damage shots hits streak bestStreak active alive grounded".split())
INPUT_BOOLS = ("aim", "duck", "fire", "firePressed", "swap", "jump", "reload", "autoFire")
EVENT_KINDS = frozenset(("change", "load", "ready", "jump", "land", "step", "pulse", "hit", "point", "spawn", "end"))


def num(v, low, high):
    return type(v) in (float, int) and math.isfinite(v) and low <= v <= high


def integer(v, low, high):
    return type(v) is int and low <= v <= high


def identity(user, raw):
    name = str(user.get("first_name") or user.get("username") or "Игрок")
    name = " ".join("".join(c for c in name[:128] if not unicodedata.category(c).startswith("C")).split())[:24] or "Игрок"
    primary = raw.get("primary", 0)
    return {
        "name": name,
        "primary": primary if integer(primary, 0, 3) else 0,
        "autoFire": raw.get("autoFire") is True,
    }


def input_packet(p):
    seq = p.get("seq")
    if not integer(seq, 1, 50000):
        return None
    d = p.get("input")
    if not isinstance(d, dict):
        return None
    out = {}
    for k, low, high in (("x", -2, 2), ("z", -2, 2), ("turn", -9, 9), ("look", -9, 9)):
        v = d.get(k, 0)
        if not num(v, low, high):
            return None
        out[k] = float(v)
    for k in INPUT_BOOLS:
        v = d.get(k, False)
        if type(v) is not bool:
            return None
        out[k] = v
    return {"type": "input", "seq": seq, "input": out}


def actor_packet(p):
    if not isinstance(p, dict):
        return None
    a = {}
    for k, (low, high) in ACTOR_NUM.items():
        v = p.get(k)
        if not num(v, low, high):
            return None
        a[k] = v
    for k, (low, high) in ACTOR_INT.items():
        v = p.get(k)
        # the damage tally may be fractional after shield recharge
        if not (num(v, low, high) if k == "damage" else integer(v, low, high)):
            return None
        a[k] = v
    for k in ("alive", "grounded"):
        if type(p.get(k)) is not bool:
            return None
        a[k] = p[k]
    slots = p.get("slots")
    if not isinstance(slots, list) or len(slots) != 2:
        return None
    a["slots"] = []
    for m in slots:
        if not isinstance(m, dict) or not integer(m.get("id"), 0, 3) or not integer(m.get("left"), 0, 40) or not integer(m.get("reserve"), 0, 200):
            return None
        a["slots"].append({k: m[k] for k in ("id", "left", "reserve")})
    return a


def vector(v):
    if not isinstance(v, dict) or not all(num(v.get(k), -150, 150) for k in ("x", "y", "z")):
        return None
    return {k: v[k] for k in ("x", "y", "z")}


def event_packet(p, actor_count):
    if not isinstance(p, dict) or not isinstance(p.get("kind"), str) or p["kind"] not in EVENT_KINDS:
        return None
    kind = p["kind"]
    q = {"kind": kind}
    if kind == "end":
        return {**q, "winner": p["winner"]} if integer(p.get("winner"), -1, 1) else None
    if not integer(p.get("id"), 0, actor_count - 1):
        return None
    q["id"] = p["id"]
    if kind == "pulse":
        origin, end = vector(p.get("origin")), vector(p.get("end"))
        if origin is None or end is None or not integer(p.get("weapon"), 0, 3) or not integer(p.get("hit"), -1, actor_count - 1):
            return None
        q.update(origin=origin, end=end, weapon=p["weapon"], hit=p["hit"])
    if kind in ("hit", "point"):
        if not integer(p.get("victim"), 0, actor_count - 1) or p["id"] == p["victim"]:
            return None
        q["victim"] = p["victim"]
        if kind == "point":
            if not integer(p.get("weapon"), 0, 3):
                return None
            q["weapon"] = p["weapon"]
        else:
            if not num(p.get("amount"), 0, 100) or type(p.get("blocked")) is not bool or type(p.get("eliminated")) is not bool:
                return None
            q.update(amount=p["amount"], blocked=p["blocked"], eliminated=p["eliminated"])
    return q


def pack_snapshot(p):
    return {**p, "pack": 1, "actors": [
        [*(a[k] for k in PACK_FIELDS), [[m[k] for k in ("id", "left", "reserve")] for m in a["slots"]]]
        for a in p["actors"]
    ]}


def unpack_snapshot(p):
    actors = p.get("actors")
    if not isinstance(actors, list) or len(actors) > 10:
        return None
    out = []
    for row in actors:
        if not isinstance(row, list) or len(row) != len(PACK_FIELDS) + 1:
            return None
        slots = row[-1]
        if not isinstance(slots, list) or len(slots) != 2 or any(not isinstance(m, list) or len(m) != 3 for m in slots):
            return None
        out.append({**dict(zip(PACK_FIELDS, row[:-1])), "slots": [dict(zip(("id", "left", "reserve"), m)) for m in slots]})
    return {**p, "actors": out}


def snapshot_packet(p, room):
    if p.get("pack") == 1:
        p = unpack_snapshot(p)
        if p is None:
            return None
    ack = p.get("ack")
    t, remaining = p.get("t"), p.get("remaining")
    scores, actors, events = p.get("scores"), p.get("actors"), p.get("events")
    finished, winner = p.get("finished"), p.get("winner")
    n = 2 if room["mode"] == "duel" else 10
    seq = room["seq"]
    if not (isinstance(ack, list) and len(ack) == len(seq) and all(integer(v, 0, seq[i]) for i,v in enumerate(ack))
            and num(t, 0, SECONDS + 1) and num(remaining, 0, SECONDS)
            and isinstance(scores, list) and len(scores) == 2 and all(integer(v, 0, room["limit"]) for v in scores)
            and type(finished) is bool and (integer(winner, -1, 1) if finished else winner is None)
            and isinstance(actors, list) and len(actors) == n and isinstance(events, list) and len(events) <= 64):
        return None
    normalized = [actor_packet(a) for a in actors]
    e = [event_packet(a, n) for a in events]
    if any(v is None for v in normalized + e):
        return None
    teams = [normalized[:n//2], normalized[n//2:]]
    if [sum(a["score"] for a in side) for side in teams] != scores or [sum(a["falls"] for a in side) for side in teams] != scores[::-1]:
        return None
    if finished and winner != (-1 if scores[0] == scores[1] else int(scores[1] > scores[0])):
        return None
    if t + .001 < room["last_t"] or any(a < b for a, b in zip(scores, room["scores"])):
        return None
    return {"type": "snapshot", "ack": ack, "t": t, "remaining": remaining, "scores": scores,
            "actors": normalized, "events": e, "finished": finished, "winner": winner}


def make_strike_arena_relay(verify, allowed_origin, *, wait_ttl=WAIT_TTL, ready_ttl=READY_TTL, match_ttl=MATCH_TTL):
    rooms, accounts, sockets = {}, set(), set()
    connects = defaultdict(deque)

    async def send(ws, data):
        if ws is None or ws.closed:
            return False
        try:
            await asyncio.wait_for(ws.send_str(json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)), 3)
            return True
        except (ConnectionError, asyncio.TimeoutError, ValueError, RuntimeError):
            return False

    def room_info(code, inviter_id):
        room = rooms.get(code) if isinstance(code, str) and ROOM.fullmatch(code) else None
        if not room or room["phase"] != "waiting" or room["until"] <= time.monotonic() or len(room["players"]) >= room["capacity"]:
            return None
        if not any(p["uid"] == inviter_id for p in room["players"]):
            return None
        return {"code": room["code"], "mode": room["mode"], "members": len(room["players"]), "capacity": room["capacity"]}

    async def broadcast(room, packet, *, per_peer=None):
        calls = [(p["ws"], {**packet, **(per_peer(i) if per_peer else {})}) for i,p in enumerate(room["players"])]
        results = await asyncio.gather(*(send(ws, payload) for ws,payload in calls), return_exceptions=True)
        return all(v is True for v in results)

    async def broadcast_lobby(room):
        return await broadcast(room, {"type": "lobby", "code": room["code"], "mode": room["mode"], "capacity": room["capacity"],
            "limit": room["limit"], "players": [p["identity"] for p in room["players"]],
            "expiresIn": max(0, math.ceil(room["until"]-time.monotonic()))}, per_peer=lambda i:{"host": i==0})

    async def close_room(room, code, message):
        if rooms.get(room["code"]) is not room:
            return
        rooms.pop(room["code"], None)
        targets = [p["ws"] for p in room["players"]]
        await broadcast(room, {"type": "closed", "code": code, "message": message})
        await asyncio.gather(*(ws.close() for ws in targets if not ws.closed), return_exceptions=True)

    async def handler(request):
        if request.headers.get("Origin") != allowed_origin:
            return web.json_response({"error": "Origin not allowed"}, status=403)
        if len(sockets) >= MAX_SOCKETS:
            return web.json_response({"error": "Duel server busy"}, status=503)
        ws = web.WebSocketResponse(heartbeat=25, max_msg_size=MAX_PACKET, compress=True)
        sockets.add(ws)
        uid, room, role, counted = None, None, None, False
        try:
            await ws.prepare(request)
            msg = await ws.receive(timeout=10)
            if msg.type != WSMsgType.TEXT or len(msg.data.encode("utf-8")) > MAX_PACKET:
                return ws
            try:
                raw = json.loads(msg.data)
            except ValueError:
                return ws
            if (not isinstance(raw, dict) or raw.get("type") != "auth"
                    or not isinstance(raw.get("initData"), str) or len(raw["initData"]) > 15000):
                return ws
            try:
                user = verify(raw["initData"])
            except (TypeError, ValueError, KeyError):
                user = None
            if not user or not isinstance(user.get("id"), int):
                await send(ws, {"type": "error", "code": "auth", "message": "Открой игру через Telegram заново."})
                return ws
            uid = user["id"]
            now = time.monotonic()
            for user_id in list(connects):
                q = connects[user_id]
                while q and now - q[0] >= 60:
                    q.popleft()
                if not q:
                    connects.pop(user_id, None)
            if len(connects) >= 512 and uid not in connects:
                await send(ws, {"type": "error", "code": "busy", "message": "Сервер занят, попробуй позже."})
                return ws
            q = connects[uid]
            if len(q) >= 12 or uid in accounts:
                await send(ws, {"type": "error", "code": "busy", "message": "Закрой другое окно дуэли и попробуй снова."})
                return ws
            q.append(now)
            mode = raw.get("mode")
            member = {"ws": ws, "uid": uid, "identity": identity(user, raw), "ready": False, "pack": type(raw.get("pack")) is int and raw["pack"] == 1}
            if mode == "create":
                limit = raw.get("limit")
                variant = raw.get("variant", "duel")
                difficulty = raw.get("difficulty", 1)
                if (not isinstance(variant, str) or variant not in LIMITS or type(limit) is not int
                        or limit not in LIMITS[variant] or not integer(difficulty, 0, 2)):
                    return ws
                code = "SA" + secrets.token_hex(12).upper()
                while code in rooms:
                    code = "SA" + secrets.token_hex(12).upper()
                role = 0
                room = {"code": code, "players": [member], "limit": limit, "difficulty": difficulty,
                        "mode": variant, "capacity": 2 if variant == "duel" else 5,
                        "phase": "waiting", "until": now + wait_ttl, "seq": [], "last_t": 0, "scores": [0, 0]}
                rooms[code] = room
            elif mode == "join":
                code = raw.get("code")
                candidate = rooms.get(code) if isinstance(code, str) and ROOM.fullmatch(code) else None
                if (not candidate or candidate["phase"] != "waiting" or candidate["until"] <= now
                        or candidate["players"][0]["ws"].closed or len(candidate["players"])>=candidate["capacity"]):
                    await send(ws, {"type": "error", "code": "room", "message": "Комната закрыта, заполнена или ссылка истекла. Попроси новое приглашение."})
                    return ws
                room = candidate
                room["players"].append(member)
                role = len(room["players"]) - 1
            else:
                return ws
            accounts.add(uid)
            counted = True
            if not await broadcast_lobby(room):
                return ws
            window, nmsg, nbyte = now, 0, 0
            last_ping = -1e9
            while not ws.closed:
                # Check the room TTL frequently, including phase transitions
                # initiated by the other peer.
                now = time.monotonic()
                if room["until"] <= now:
                    await close_room(room, "expired", "Время комнаты истекло. Создай новую дуэль.")
                    break
                try:
                    msg = await ws.receive(timeout=max(.01, min(5, room["until"] - now)))
                except asyncio.TimeoutError:
                    continue
                if msg.type != WSMsgType.TEXT:
                    if msg.type in (WSMsgType.CLOSE, WSMsgType.CLOSED, WSMsgType.ERROR):
                        break
                    continue
                now = time.monotonic()
                if now - window >= 1:
                    window, nmsg, nbyte = now, 0, 0
                nmsg += 1
                nbyte += len(msg.data.encode("utf-8"))
                if nmsg > 160 or nbyte > 300000:
                    await close_room(room, "rate", "Слишком много игровых данных.")
                    break
                if rooms.get(code) is not room:
                    break
                try:
                    p = json.loads(msg.data)
                except ValueError:
                    continue
                if not isinstance(p, dict):
                    continue
                kind, phase = p.get("type"), room["phase"]
                if kind == "leave":
                    break
                if kind == "ping":
                    seq = p.get("seq")
                    if integer(seq, 1, 2147483647) and now-last_ping >= 1:
                        last_ping = now
                        if not await send(ws, {"type":"pong","seq":seq}):
                            return ws
                    continue
                # A guest may leave and rejoin before the match starts; after
                # start all role indices are immutable.
                role = room["players"].index(member)
                if kind == "start" and phase == "waiting" and role == 0:
                    if room["mode"] == "duel" and len(room["players"]) != 2:
                        continue
                    room["phase"], room["until"] = "prepare", now + ready_ttl
                    room["seq"] = [0 for _ in room["players"]]
                    packet = {"type": "match", "seed": secrets.randbits(32), "players": [p["identity"] for p in room["players"]],
                              "limit": room["limit"], "seconds": SECONDS, "mode": room["mode"], "difficulty": room["difficulty"]}
                    if not await broadcast(room, packet, per_peer=lambda i:{"role": i, "pack": 1 if room["players"][i]["pack"] else 0}):
                        return ws
                elif kind == "ready" and phase == "prepare":
                    member["ready"] = True
                    if all(v["ready"] for v in room["players"]):
                        room["phase"], room["until"] = "play", now + match_ttl
                        if not await broadcast(room, {"type": "go"}):
                            return ws
                elif phase == "play" and kind == "input" and role > 0:
                    p = input_packet(p)
                    if p is None or p["seq"] <= room["seq"][role]:
                        continue
                    room["seq"][role] = p["seq"]
                    if not await send(room["players"][0]["ws"], {**p, "role": role}):
                        return ws
                elif phase == "play" and kind == "snapshot" and role == 0:
                    if p.get("pack") == 1 and not member["pack"]:
                        continue
                    p = snapshot_packet(p, room)
                    if p is None:
                        continue
                    room["last_t"], room["scores"] = p["t"], p["scores"]
                    if p["finished"]:
                        room["phase"], room["until"] = "result", now + 90
                    packed = pack_snapshot(p) if any(v["pack"] for v in room["players"][1:]) else None
                    if not all(await asyncio.gather(*(send(v["ws"], packed if v["pack"] else p) for v in room["players"][1:]))):
                        return ws
        except (asyncio.TimeoutError, ConnectionError):
            pass
        finally:
            if room and rooms.get(room["code"]) is room:
                if room["phase"]=="waiting" and room["players"][0] is not member:
                    room["players"].remove(member)
                    await broadcast_lobby(room)
                else:
                    await close_room(room, "peer-left", "Хозяин закрыл комнату." if role == 0 else "Участник вышел из сетевого матча.")
            if counted:
                accounts.discard(uid)
            sockets.discard(ws)
            await ws.close()
        return ws

    handler.room_info = room_info
    return handler
