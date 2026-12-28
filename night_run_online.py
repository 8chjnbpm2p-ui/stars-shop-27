"""Night Run: authenticated, separate two-player rooms and casual per-route records.

Nothing here accesses shop orders, balances, or personal Telegram details in public
packets. Rooms are temporary, and records are one best value per anonymous racer.
The relay validates plausible monotonic client progress; it is not an authoritative
anti-cheat simulation and the leaderboard is not suitable for prizes.
"""
import asyncio
import hashlib
import hmac
import json
import logging
import math
import re
import secrets
import sqlite3
import time
from pathlib import Path
from collections import defaultdict, deque

from aiohttp import web, WSMsgType

LOGGER = logging.getLogger(__name__)
TRACKS = (2400, 4200, None, 6000, 8500, 10000, 12000, 15000)
# Mirrors the stable route IDs and upgrade caps in game/night-run/sim.js.
REACH = (47, 53, 51, 50, 46, 52, 59, 49)
MAX_SPEED = 96
CODE = re.compile(r"NR[0-9A-F]{8}")
MAX_SOCKETS = 64
MAX_MESSAGE = 16384
MAX_SECONDS = 1800
MAX_DISTANCE = MAX_SECONDS * MAX_SPEED
TOP_SIZE = 20
PURSUIT_HYSTERESIS = 2.5
PURSUIT_MAX_PROJECT_SECONDS = .25

SCHEMA = """
CREATE TABLE IF NOT EXISTS night_run_records_v1 (
    track INTEGER NOT NULL CHECK (track >= 0 AND track <= 2),
    racer_id TEXT NOT NULL,
    distance REAL NOT NULL,
    elapsed REAL NOT NULL,
    updated_at REAL NOT NULL,
    PRIMARY KEY (track, racer_id)
)
"""


# Keep the deployed v1 schema and its records untouched; a second dedicated
# table extends the set of tracks without altering existing SQLite/Postgres
# constraints or requiring an outage/migration. All older rankings remain live.
SCHEMA_LONG = SCHEMA.replace("night_run_records_v1", "night_run_records_long_v1").replace(
    "track >= 0 AND track <= 2", "track >= 3 AND track <= 7"
)


class RecordStore:
    """Only accesses the two dedicated ranking tables; never a payment table."""
    def __init__(self, dsn="", sqlite_path="night_run_records.db"):
        self.dsn = dsn
        self.sqlite_path = str(sqlite_path)

    def _connect(self):
        if self.dsn:
            import psycopg
            return psycopg.connect(self.dsn, connect_timeout=5)
        Path(self.sqlite_path).parent.mkdir(parents=True, exist_ok=True)
        return sqlite3.connect(self.sqlite_path, timeout=5)

    def _sql(self, query):
        return query.replace("?", "%s") if self.dsn else query

    @staticmethod
    def _table(track):
        if track_id(track) is None:
            raise ValueError("Invalid Night Run track")
        return ("night_run_records_v1", SCHEMA) if track < 3 else ("night_run_records_long_v1", SCHEMA_LONG)

    def put(self, track, racer_id, distance, elapsed):
        table, schema = self._table(track)
        q = f"""
            INSERT INTO {table}
            (track,racer_id,distance,elapsed,updated_at) VALUES (?,?,?,?,?)
            ON CONFLICT (track,racer_id) DO UPDATE SET
                distance=excluded.distance,elapsed=excluded.elapsed,
                updated_at=excluded.updated_at
            WHERE (excluded.track=2 AND excluded.distance > {table}.distance)
               OR (excluded.track<>2 AND excluded.elapsed < {table}.elapsed)
        """
        conn = self._connect()
        try:
            with conn:
                conn.execute(schema)
                conn.execute(self._sql(q), (track, racer_id, distance, elapsed, time.time()))
        finally:
            conn.close()

    def top(self, track):
        table, schema = self._table(track)
        order = "distance DESC, elapsed ASC" if track == 2 else "elapsed ASC"
        conn = self._connect()
        try:
            with conn:
                conn.execute(schema)
                return conn.execute(
                    self._sql(f"SELECT racer_id,distance,elapsed FROM {table} WHERE track=? ORDER BY " + order + ",racer_id ASC LIMIT ?"),
                    (track, TOP_SIZE),
                ).fetchall()
        finally:
            conn.close()


def track_id(value):
    return value if type(value) is int and 0 <= value < len(TRACKS) else None


def number(v, lower, upper):
    return type(v) in (float, int) and lower <= v <= upper and math.isfinite(v)


def validate_progress(packet, player, elapsed, track, finish=False):
    """Validate bounds and monotonically plausible progress in game time."""
    if not isinstance(packet, dict):
        return None
    d, x = packet.get("d"), packet.get("x")
    speed, t = packet.get("speed"), packet.get("time")
    end = packet.get("done", "")
    if track_id(track) is None:
        return None
    limit_d = TRACKS[track] or MAX_DISTANCE
    # Maximum upgraded cruise + boost speed, not an arbitrary score allowance.
    speed_cap = min(95, REACH[track] * 1.18 + 24 * math.sqrt(1.25)) + 1
    if not (number(d, 0, limit_d + .2) and number(x, -5.7, 5.7)
            and number(speed, 0, speed_cap) and number(t, 0, MAX_SECONDS)
            and elapsed >= -.25 and t <= elapsed + 1 and d <= speed_cap * t + 10):
        return None
    if finish:
        if end not in ("escape", "caught") or t < .1:
            return None
        if end == "escape" and (track == 2 or d < limit_d - .2):
            return None
        if end == "caught" and track != 2 and d >= limit_d - .1:
            return None
    elif end != "":
        return None
    old = player["state"]
    dt = t - old["time"]
    if player["finished"] or dt < -.001 or d < old["d"] - .2 or d - old["d"] > speed_cap * max(dt, 0) + 4:
        return None
    return {"id": player["id"], "name": player["name"], "role": player["role"],
            "d": min(float(d), limit_d), "x": float(x), "speed": float(speed),
            "time": float(t), "done": end}


def pursuit_update(room):
    """Choose one active trailing racer from server-accepted progress only.

    On an initial tie P2 (guest) is pursued. Inside a 2.5m deadband preserve
    the existing target, so simultaneous packets don't flicker. Finished
    racers are never targets. The monotonic revision protects event ordering.
    """
    if room["mode"] != "create" or len(room["players"]) != 2:
        return None
    active = [p for p in room["players"].values() if not p["finished"]]
    current_id = room.get("target_id")
    current = next((p for p in active if p["id"] == current_id), None)
    # Packets from the two racers are staggered. Compare both at a common
    # accepted simulation time, extrapolating only the older snapshot and
    # only by 250ms. A delayed or stalled player cannot be projected ahead
    # indefinitely; speed itself was already validated by validate_progress.
    common_time = max((p["state"]["time"] for p in active), default=0.0)
    def position(p):
        state = p["state"]
        dt = min(PURSUIT_MAX_PROJECT_SECONDS, max(0.0, common_time - state["time"]))
        return min(TRACKS[room["track"]] or MAX_DISTANCE, state["d"] + dt * state["speed"])
    if not active:
        desired = None
    elif len(active) == 1:
        desired = active[0]["id"]
    elif current is None:
        desired = min(active, key=lambda p: (position(p), p["role"] != "guest"))["id"]
    else:
        other = next(p for p in active if p is not current)
        desired = other["id"] if position(current) - position(other) > PURSUIT_HYSTERESIS else current_id
    if desired == current_id:
        return None
    room["target_id"] = desired
    room["pursuit_revision"] = room.get("pursuit_revision", 0) + 1
    return {"type": "pursuit", "targetId": desired, "revision": room["pursuit_revision"]}


def winner(players, track):
    if not players or not all(p["finished"] for p in players):
        return None
    if len(players) == 1:
        return players[0]["id"]
    a, b = [p["state"] for p in players]
    def ranking(p):
        return (p["done"] == "escape", -p["time"] if p["done"] == "escape" else p["d"])
    if track == 2:
        key = lambda p: (p["d"],)
    else:
        key = ranking
    return None if key(a) == key(b) else (a if key(a) > key(b) else b)["id"]


def install_night_run(app, verify, allowed_origin, public_key, store):
    rooms, active, sockets = {}, set(), set()
    rank_calls = defaultdict(deque)
    connect_calls = defaultdict(deque)
    rank_lock = asyncio.Semaphore(1)
    key = public_key.encode()

    def racer_id(uid):
        return hmac.new(key, ("night-run:" + str(uid)).encode(), hashlib.sha256).hexdigest()[:16].upper()

    def racer_name(rid):
        return "Racer-" + rid[:6]

    def packet_user(request):
        token = request.headers.get("X-Telegram-Init-Data", "")
        if not token:
            auth = request.headers.get("Authorization", "")
            if auth.startswith("tma "):
                token = auth[4:]
        return verify(token) if token and len(token) <= 15000 else None

    async def rank(request):
        if request.headers.get("Origin") != allowed_origin:
            return web.json_response({"error": "Origin not allowed"}, status=403)
        user = packet_user(request)
        if not user:
            return web.json_response({"error": "Open the game through Telegram"}, status=401)
        try:
            track = track_id(int(request.match_info["track"]))
        except (ValueError, KeyError):
            track = None
        if track is None:
            return web.json_response({"error": "Unknown track"}, status=400)
        now = time.monotonic()
        # Bounded map and per-account budget; do not retain a growing user list.
        for uid in list(rank_calls):
            q = rank_calls[uid]
            while q and now - q[0] >= 60:
                q.popleft()
            if not q:
                del rank_calls[uid]
        if len(rank_calls) >= 512 and user["id"] not in rank_calls:
            return web.json_response({"error": "Leaderboard busy"}, status=503)
        q = rank_calls[user["id"]]
        if len(q) >= 15:
            return web.json_response({"error": "Too many requests"}, status=429)
        q.append(now)
        try:
            async with rank_lock:
                records = await asyncio.to_thread(store.top, track)
        except Exception as exc:
            LOGGER.warning("Night Run leaderboard unavailable (%s)", type(exc).__name__)
            return web.json_response({"error": "Leaderboard unavailable"}, status=503)
        own = racer_id(user["id"])
        entries = [
            {"rank": index + 1, "name": racer_name(rid), "distance": math.floor(d),
             "time": round(t, 2), "you": rid == own}
            for index, (rid, d, t) in enumerate(records)
        ]
        return web.json_response({"track": track, "metric": "distance" if track == 2 else "time",
                                  "entries": entries}, headers={"Cache-Control": "no-store"})

    async def send(ws, data):
        if ws.closed:
            return False
        try:
            await asyncio.wait_for(ws.send_str(json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)), 2)
            return True
        except (ConnectionError, asyncio.TimeoutError, RuntimeError, ValueError):
            return False

    async def error(ws, code, message):
        await send(ws, {"type": "error", "code": code, "message": message})

    async def publish(room, data, omit=None):
        await asyncio.gather(*(send(p["ws"], data) for p in list(room["players"].values()) if p is not omit))

    async def room_state(room):
        players = [{"id": p["id"], "name": p["name"], "role": p["role"]} for p in room["players"].values()]
        # Deliver the guest's room state before showing the host a ready room.
        # Otherwise a fast host could start before the guest receives its room.
        for p in sorted(room["players"].values(), key=lambda p: p["role"] != "guest"):
            await send(p["ws"], {"type": "room", "code": room["code"], "track": room["track"],
                                 "role": p["role"], "id": p["id"], "phase": room["phase"], "players": players})

    def new_player(ws, uid, role):
        rid = racer_id(uid)
        name = racer_name(rid)
        return {"id": rid, "uid": uid, "name": name, "role": role, "ws": ws,
                "finished": False, "last_progress": 0.0, "invalid": 0,
                "state": {"id": rid, "name": name, "role": role,
                          "d": 0., "x": 1.8 if role == "guest" else -1.8, "speed": 24., "time": 0., "done": ""}}

    async def begin(room):
        # Reserve start synchronously. In friend races send the initial pursuit
        # before the countdown begins, so both clients already know their role.
        room["phase"] = "starting"
        initial = pursuit_update(room)
        if initial:
            await publish(room, initial)
        if rooms.get(room["code"]) is not room:
            return
        room["phase"] = "run"
        room["start_mono"] = time.monotonic() + 3
        start_at = int(time.time() * 1000) + 3000
        packet = {"type": "start", "track": room["track"],
                  "startAt": start_at, "serverNow": int(time.time() * 1000)}
        if initial:
            packet.update(targetId=initial["targetId"], revision=initial["revision"])
        await publish(room, packet)

    async def save_result(room, player):
        state = player["state"]
        if room["track"] != 2 and state["done"] != "escape":
            return
        try:
            async with rank_lock:
                await asyncio.to_thread(store.put, room["track"], player["id"], state["d"], state["time"])
            await send(player["ws"], {"type": "ranked", "track": room["track"]})
        except Exception as exc:
            LOGGER.warning("Night Run record could not be saved (%s)", type(exc).__name__)
            await send(player["ws"], {"type": "ranking-error", "message": "Leaderboard unavailable"})

    async def relay(request):
        if request.headers.get("Origin") != allowed_origin:
            return web.json_response({"error": "Origin not allowed"}, status=403)
        if len(sockets) >= MAX_SOCKETS:
            return web.json_response({"error": "Game server busy"}, status=503)
        ws = web.WebSocketResponse(heartbeat=25, max_msg_size=MAX_MESSAGE, compress=False)
        sockets.add(ws)
        uid = room = player = None
        counted = False
        try:
            await ws.prepare(request)
            msg = await ws.receive(timeout=10)
            if msg.type != WSMsgType.TEXT:
                return ws
            try:
                auth = json.loads(msg.data)
            except ValueError:
                return ws
            if not isinstance(auth, dict) or auth.get("type") != "auth":
                return ws
            token = auth.get("initData")
            user = verify(token) if isinstance(token, str) and len(token) <= 15000 else None
            if not user:
                await error(ws, "auth", "Открой игру через Telegram заново.")
                return ws
            uid = user["id"]
            now = time.monotonic()
            for old_uid in list(connect_calls):
                history = connect_calls[old_uid]
                while history and now - history[0] >= 60:
                    history.popleft()
                if not history:
                    del connect_calls[old_uid]
            if len(connect_calls) >= 512 and uid not in connect_calls:
                await error(ws, "busy", "Сервер гонок занят.")
                return ws
            history = connect_calls[uid]
            if len(history) >= 12:
                await error(ws, "rate", "Подожди минуту перед новым подключением.")
                return ws
            history.append(now)
            if uid in active:
                await error(ws, "busy", "Закрой другое окно Night Run.")
                return ws
            active.add(uid)
            counted = True
            mode = auth.get("mode")
            if mode in ("create", "solo"):
                track = track_id(auth.get("track"))
                if track is None:
                    await error(ws, "track", "Неизвестная трасса.")
                    return ws
                code = "NR" + secrets.token_hex(4).upper()
                while code in rooms:
                    code = "NR" + secrets.token_hex(4).upper()
                player = new_player(ws, uid, "host")
                room = {"code": code, "track": track, "phase": "wait", "mode": mode,
                        "players": {player["id"]: player}, "created": time.monotonic(), "start_mono": None,
                        "target_id": None, "pursuit_revision": 0}
                rooms[code] = room
            elif mode == "join":
                code = auth.get("code")
                candidate = rooms.get(code) if isinstance(code, str) and CODE.fullmatch(code) else None
                if not candidate or candidate["mode"] != "create" or candidate["phase"] != "wait":
                    await error(ws, "room", "Комната не найдена или гонка уже началась.")
                    return ws
                if len(candidate["players"]) != 1:
                    await error(ws, "full", "Комната уже заполнена.")
                    return ws
                room = candidate
                player = new_player(ws, uid, "guest")
                room["players"][player["id"]] = player
            else:
                await error(ws, "mode", "Неизвестный режим.")
                return ws
            await room_state(room)
            if room["mode"] == "solo":
                await begin(room)
            ticks = deque()
            while not ws.closed:
                # A finished player can wait for the other. The full room has a firm expiry.
                if time.monotonic() - room["created"] > MAX_SECONDS + 180:
                    await error(ws, "expired", "Время комнаты истекло.")
                    break
                msg = await ws.receive(timeout=180)
                if msg.type != WSMsgType.TEXT:
                    if msg.type in (WSMsgType.CLOSE, WSMsgType.CLOSED, WSMsgType.ERROR):
                        break
                    continue
                now = time.monotonic()
                while ticks and now - ticks[0] >= 1:
                    ticks.popleft()
                if len(ticks) >= 30:
                    await error(ws, "rate", "Слишком много игровых данных.")
                    break
                ticks.append(now)
                try:
                    packet = json.loads(msg.data)
                except ValueError:
                    continue
                if not isinstance(packet, dict):
                    continue
                kind = packet.get("type")
                if kind == "ping":
                    continue
                if kind == "start" and player["role"] == "host" and room["phase"] == "wait":
                    if len(room["players"]) != 2:
                        await error(ws, "waiting", "Сначала дождись друга.")
                    else:
                        await begin(room)
                elif kind in ("progress", "finish") and room["phase"] == "run":
                    finish = kind == "finish"
                    if not finish and now - player["last_progress"] < .08:
                        continue
                    if player["finished"]:
                        continue
                    state = validate_progress(packet, player, now - room["start_mono"], room["track"], finish)
                    if state is None:
                        player["invalid"] += 1
                        if player["invalid"] > 20 or finish:
                            await error(ws, "progress", "Результат не прошёл проверку.")
                            break
                        continue
                    player["last_progress"] = now
                    player["state"] = state
                    player["finished"] = finish
                    # Update authoritative pursuit and reserve the result before
                    # the first await: progress from another socket may interleave
                    # on I/O, but decisions always use both accepted snapshots.
                    change = pursuit_update(room)
                    result = None
                    if finish and all(p["finished"] for p in room["players"].values()):
                        room["phase"] = "end"
                        all_players = list(room["players"].values())
                        result = {"type": "result", "players": [p["state"] for p in all_players],
                                  "winner": winner(all_players, room["track"])}
                    await publish(room, {"type": "peer", "player": state}, omit=player)
                    if change:
                        await publish(room, change)
                    if result:
                        await publish(room, result)
                    if finish:
                        await save_result(room, player)
                elif kind == "leave":
                    break
        except (asyncio.TimeoutError, ConnectionError):
            pass
        finally:
            if room and player:
                if room["phase"] == "wait" and player["role"] == "guest":
                    room["players"].pop(player["id"], None)
                    if room["players"]:
                        await room_state(room)
                elif room["phase"] == "run" and player["finished"]:
                    # Keep a finished racer's state until their friend also finishes.
                    pass
                elif room["phase"] == "end":
                    if rooms.get(room["code"]) is room:
                        rooms.pop(room["code"], None)
                else:
                    if rooms.get(room["code"]) is room:
                        rooms.pop(room["code"], None)
                    await publish(room, {"type": "closed", "reason": "peer-left"}, omit=player)
                    for p in list(room["players"].values()):
                        if p is not player:
                            await p["ws"].close(code=1000, message=b"Night Run room ended")
            if counted:
                active.discard(uid)
            sockets.discard(ws)
            await ws.close()
        return ws

    async def cleanup(_app):
        await asyncio.gather(*(ws.close(code=1001) for ws in list(sockets)), return_exceptions=True)

    app.router.add_get("/api/game/night-run/relay", relay)
    app.router.add_get("/api/game/night-run/leaderboard/{track}", rank)
    app.on_shutdown.append(cleanup)
