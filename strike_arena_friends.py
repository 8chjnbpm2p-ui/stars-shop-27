"""Private, opt-in STRIKE ARENA social graph; no access to the shop or other games.

Friendships persist in dedicated tables; presence and lobby invites expire in
server memory. Only signed Telegram identities may act. Friends see an in-game
status, never a room code without a deliberate invitation or a Telegram contact
list. No notifications outside the game and no financial functionality.
"""
from __future__ import annotations

import asyncio
from collections import defaultdict, deque
import inspect
import json
import logging
import os
from pathlib import Path
import re
import secrets
import sqlite3
import time
import unicodedata
from urllib.parse import urlsplit

from aiohttp import web

LOG = logging.getLogger(__name__)
CODE = re.compile(r"SF[0-9A-F]{20}")
REQUEST = re.compile(r"SR[0-9A-F]{20}")
INVITE = re.compile(r"SI[0-9A-F]{20}")
ROOM = re.compile(r"SA[0-9A-F]{24}")
HANDLE = re.compile(r"[A-Za-z0-9_]{5,32}")
PRESENCE_TTL = 30
INVITE_TTL = 120
MAX_FRIENDS = 100
MAX_PENDING = 20
MAX_ONLINE = 2048
MAX_INVITES = 1024
MAX_PER_TARGET = 10
MAX_REQUEST_BYTES = 4096
MAX_CALLS = 30
MAX_CALLERS = 4096
STATUSES = ("online", "lobby", "playing", "offline")
PROFILES = "strike_arena_friend_profiles_v1"
EDGES = "strike_arena_friend_edges_v1"
SCHEMA = (
    f"""CREATE TABLE IF NOT EXISTS {PROFILES} (
        uid TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL, username TEXT NOT NULL, handle TEXT NOT NULL,
        photo_url TEXT NOT NULL DEFAULT ''
    )""",
    f"""CREATE TABLE IF NOT EXISTS {EDGES} (
        low TEXT NOT NULL, high TEXT NOT NULL, requester TEXT NOT NULL,
        code TEXT NOT NULL UNIQUE, state TEXT NOT NULL CHECK(state IN ('pending','accepted')),
        updated_at DOUBLE PRECISION NOT NULL, PRIMARY KEY(low,high)
    )""",
    f"CREATE INDEX IF NOT EXISTS strike_arena_friend_ids_v1 ON {EDGES}(high,state)",
    f"CREATE INDEX IF NOT EXISTS strike_arena_friend_handle_v1 ON {PROFILES}(handle)",
)


class SocialError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.message, self.status = message, status


def _photo_url(value):
    # Telegram shares photo_url through signed WebAppUser only if its privacy
    # settings allow it. Accept official avatar paths, never an arbitrary URL.
    # The server does not download or proxy the image.
    if not isinstance(value, str) or len(value) > 2048 or not value.lower().startswith("https://"):
        return ""
    if any(ord(c) < 33 or ord(c) == 127 for c in value):
        return ""
    try:
        u = urlsplit(value)
        host = (u.hostname or "").lower()
        if u.scheme != "https" or u.username or u.password or u.port is not None or u.fragment:
            return ""
        if host in ("t.me","telegram.me"):
            if not re.fullmatch(r"/i/userpic/\d+/[A-Za-z0-9_-]+(?:\.[A-Za-z0-9]+)?",u.path):
                return ""
        elif host in ("telesco.pe","telegram.org") or re.fullmatch(r"(?:cdn\d*|[a-z]s\d+)\.(?:telesco\.pe|telegram\.org)",host):
            if not re.fullmatch(r"/file/[A-Za-z0-9_./~+%=-]+",u.path):
                return ""
        else:
            return ""
        return value
    except (ValueError, TypeError):
        return ""


def _identity(user):
    name = user.get("first_name")
    name = "".join(c for c in name[:128] if not unicodedata.category(c).startswith("C")) if isinstance(name, str) else ""
    name = " ".join(name.split())[:48] or "Игрок"
    handle = user.get("username", "")
    return name, handle if isinstance(handle, str) and HANDLE.fullmatch(handle) else "", _photo_url(user.get("photo_url"))


def _peer(row):
    return {"code": row[0], "name": row[1], "username": row[2]}


def _token(prefix):
    return prefix + secrets.token_hex(10).upper()


class FriendsStore:
    """Independent SQLite/Postgres persistence, no shop models imported."""
    def __init__(self, dsn="", sqlite_path="strike_arena_friends.db"):
        self.dsn = dsn
        self.sqlite_path = str(sqlite_path)
        self._schema_ready = False

    def _connect(self):
        if self.dsn:
            import psycopg
            conn = psycopg.connect(self.dsn, connect_timeout=5)
        else:
            Path(self.sqlite_path).parent.mkdir(parents=True, exist_ok=True)
            conn = sqlite3.connect(self.sqlite_path, timeout=5)
        return conn

    def _sql(self, text):
        if not self.dsn:
            return text
        # The production role has only DML access to the separately
        # provisioned private game schema; never rely on its search_path.
        for table in (PROFILES, EDGES):
            text = re.sub(r"\b" + table + r"\b", "strike_arena_private." + table, text)
        return text.replace("?", "%s")

    def _run(self, fn):
        conn = self._connect()
        try:
            with conn:
                if not self.dsn and not self._schema_ready:
                    for stmt in SCHEMA:
                        conn.execute(stmt)
                    columns = {r[1] for r in conn.execute(f"PRAGMA table_info({PROFILES})")}
                    if "photo_url" not in columns:
                        conn.execute(f"ALTER TABLE {PROFILES} ADD COLUMN photo_url TEXT NOT NULL DEFAULT ''")
                result = fn(lambda q, p=(): conn.execute(self._sql(q), p))
            self._schema_ready = True
            return result
        finally:
            conn.close()

    def enable(self, uid, name, username, photo_url=""):
        def do(sql):
            # A conflict on uid retains the original random share code.
            sql(f"""INSERT INTO {PROFILES}(uid,code,name,username,handle,photo_url)
                    VALUES(?,?,?,?,?,?) ON CONFLICT(uid) DO NOTHING""",
                (uid, _token("SF"), name, username, username.lower(), photo_url))
            sql(f"""UPDATE {PROFILES} SET name=?,username=?,handle=?,photo_url=?
                    WHERE uid=? AND (name<>? OR username<>? OR photo_url<>?)""",
                (name, username, username.lower(), photo_url, uid, name, username, photo_url))
            return True
        return self._run(do)

    def refresh(self, uid, name, username, photo_url=""):
        def do(sql):
            result = sql(f"SELECT code FROM {PROFILES} WHERE uid=?", (uid,)).fetchone()
            if result:
                sql(f"""UPDATE {PROFILES} SET name=?,username=?,handle=?,photo_url=?
                        WHERE uid=? AND (name<>? OR username<>? OR photo_url<>?)""",
                    (name, username, username.lower(), photo_url, uid, name, username, photo_url))
            return bool(result)
        return self._run(do)

    def snapshot(self, uid):
        def do(sql):
            own = sql(f"SELECT code,name,username FROM {PROFILES} WHERE uid=?", (uid,)).fetchone()
            if not own:
                return None
            rows = sql(f"""
                SELECT e.code,e.state,e.requester,p.uid,p.code,p.name,p.username,p.photo_url
                FROM {EDGES} e JOIN {PROFILES} p
                    ON p.uid=CASE WHEN e.low=? THEN e.high ELSE e.low END
                WHERE e.low=? OR e.high=? ORDER BY e.updated_at DESC
            """, (uid,uid,uid)).fetchall()
            return _peer(own), rows
        return self._run(do)

    def find(self, target, active):
        """A code may be shared out of band; usernames only match current active users.
        No fuzzy or roster enumeration. Ambiguous stale usernames never resolve.
        """
        def do(sql):
            code = target.upper()
            if CODE.fullmatch(code):
                row = sql(f"SELECT uid FROM {PROFILES} WHERE code=?", (code,)).fetchone()
                return row[0] if row else None
            handle = target.removeprefix("@")
            if HANDLE.fullmatch(handle):
                rows = sql(f"SELECT uid FROM {PROFILES} WHERE handle=?", (handle.lower(),)).fetchall()
                matches = [r[0] for r in rows if r[0] in active]
                return matches[0] if len(matches) == 1 else None
            return None
        return self._run(do)

    def create_request(self, uid, peer):
        if uid == peer:
            return False
        low, high = sorted((uid, peer))
        def do(sql):
            profiles = sql(f"SELECT uid FROM {PROFILES} WHERE uid=? OR uid=?", (uid, peer)).fetchall()
            if len(profiles) != 2:
                return False
            if sql(f"SELECT 1 FROM {EDGES} WHERE low=? AND high=?", (low,high)).fetchone():
                return False
            for person in (uid, peer):
                count = sql(f"SELECT COUNT(*) FROM {EDGES} WHERE (low=? OR high=?) AND state='accepted'",
                            (person,person)).fetchone()[0]
                pending = sql(f"SELECT COUNT(*) FROM {EDGES} WHERE (low=? OR high=?) AND state='pending'",
                              (person,person)).fetchone()[0]
                if count >= MAX_FRIENDS or pending >= MAX_PENDING:
                    return False
            sql(f"""INSERT INTO {EDGES}(low,high,requester,code,state,updated_at)
                    VALUES(?,?,?,?,'pending',?) ON CONFLICT(low,high) DO NOTHING""",
                (low,high,uid,_token("SR"),time.time()))
            return True
        return self._run(do)

    def decide(self, uid, code, action):
        def do(sql):
            row = sql(f"SELECT low,high,requester,state FROM {EDGES} WHERE code=?", (code,)).fetchone()
            if not row or uid not in row[:2] or row[3] != "pending":
                return False
            own = uid == row[2]
            if action == "cancel" and not own or action != "cancel" and own:
                return False
            if action == "accept":
                for person in row[:2]:
                    count = sql(f"SELECT COUNT(*) FROM {EDGES} WHERE (low=? OR high=?) AND state='accepted'",
                                (person,person)).fetchone()[0]
                    if count >= MAX_FRIENDS:
                        return False
                sql(f"UPDATE {EDGES} SET state='accepted',updated_at=? WHERE code=?", (time.time(),code))
            else:
                sql(f"DELETE FROM {EDGES} WHERE code=?", (code,))
            return True
        return self._run(do)

    def accepted(self, uid, peer_code):
        def do(sql):
            row = sql(f"SELECT uid FROM {PROFILES} WHERE code=?", (peer_code,)).fetchone()
            if not row or row[0] == uid:
                return None
            low,high=sorted((uid,row[0]))
            accepted=sql(f"SELECT 1 FROM {EDGES} WHERE low=? AND high=? AND state='accepted'", (low,high)).fetchone()
            return row[0] if accepted else None
        return self._run(do)

    def remove(self, uid, peer_code):
        def do(sql):
            row=sql(f"SELECT uid FROM {PROFILES} WHERE code=?", (peer_code,)).fetchone()
            if not row or row[0]==uid:
                return False
            low,high=sorted((uid,row[0]))
            removed=sql(f"DELETE FROM {EDGES} WHERE low=? AND high=? AND state='accepted'", (low,high))
            return removed.rowcount == 1
        return self._run(do)


def install_strike_friends(app, verify, allowed_origin, room_info, store=None):
    """Call after the STRIKE ARENA relay has been installed.

    room_info(code, inviter_id) may be sync/async. It must return a room view
    only if the caller is still in a waiting, non-full lobby.
    """
    if store is None:
        store = FriendsStore(
            dsn=os.getenv("STRIKE_FRIENDS_DATABASE_URL") or os.getenv("S27_DATABASE_URL",""),
            sqlite_path=os.getenv("STRIKE_FRIENDS_DB_PATH") or str(Path(os.getenv("DB_PATH", "orders.db")).with_name("strike_arena_friends.db")),
        )
    db_lock = asyncio.Lock()
    calls = defaultdict(deque)
    presence = {}
    invites = {}
    def now():
        return time.monotonic()

    def clean():
        t = now()
        for uid, q in list(calls.items()):
            while q and t - q[0] >= 60:
                q.popleft()
            if not q:
                del calls[uid]
        for uid, (_, expires) in list(presence.items()):
            if expires <= t:
                del presence[uid]
        for iid, iv in list(invites.items()):
            if iv["expires"] <= t:
                del invites[iid]

    def response(data, status=200):
        return web.json_response(data,status=status,headers={"Cache-Control":"no-store"})

    def fail(message, status):
        raise SocialError(message,status)

    def who(request):
        token=request.headers.get("X-Telegram-Init-Data","")
        if not isinstance(token,str) or not token or len(token)>15000:
            return None
        try:
            user=verify(token)
        except Exception:
            return None
        if not isinstance(user,dict) or isinstance(user.get("id"), bool) or not isinstance(user.get("id"),int) or not 1<=user["id"]<=9007199254740991:
            return None
        return user

    def budget(uid):
        clean()
        if uid not in calls and len(calls)>=MAX_CALLERS:
            fail("Сервер друзей занят. Попробуй позже.",503)
        q=calls[uid]
        if len(q)>=MAX_CALLS:
            fail("Слишком много запросов. Подожди минуту.",429)
        q.append(now())

    async def room_view(code, inviter):
        view = room_info(code, int(inviter))
        if inspect.isawaitable(view):
            view = await view
        if not isinstance(view,dict) or view.get("code")!=code or view.get("mode") not in ("duel","party"):
            return None
        try:
            members, capacity = int(view["members"]),int(view["capacity"])
        except (ValueError,TypeError,KeyError):
            return None
        if not 1<=members<capacity<=5:
            return None
        return {"mode":view["mode"],"members":members,"capacity":capacity}

    async def snap(uid):
        data=await asyncio.to_thread(store.snapshot,uid)
        if not data:
            return {"registered":False,"friends":[],"incoming":[],"outgoing":[],"invites":[]}
        own, rows=data
        result={"registered":True,"me":own,"friends":[],"incoming":[],"outgoing":[],"invites":[]}
        accepted={}
        for code,state,requester,other,c,n,u,photo in rows:
            peer={"code":c,"name":n,"username":u}
            if state=="accepted":
                accepted[other]=peer
                state_now, expires = presence.get(other, ("offline", 0))
                result["friends"].append({**peer,"photo_url":_photo_url(photo),"status":state_now if expires>now() else "offline"})
            elif requester==uid:
                result["outgoing"].append({"request":code})
            else:
                result["incoming"].append({**peer,"request":code})
        # Deliberately do not include room codes here. Only acceptance reveals
        # the code to its intended recipient, if sender's lobby is still valid.
        for iid, iv in list(invites.items()):
            if iv["recipient"]!=uid:
                continue
            if iv["sender"] not in accepted:
                invites.pop(iid,None)
                continue
            room=await room_view(iv["room"],iv["sender"])
            if not room:
                invites.pop(iid,None)
                continue
            result["invites"].append({"invite":iid,**accepted[iv["sender"]],**room,
                                      "seconds":max(0,int(iv["expires"]-now()))})
        result["friends"].sort(key=lambda p: (p["status"]=="offline", p["name"].casefold()))
        return result

    async def handler(request):
        if request.headers.get("Origin") != allowed_origin:
            return response({"error":"Origin not allowed"},403)
        user=who(request)
        if not user:
            return response({"error":"Открой STRIKE ARENA через Telegram."},401)
        uid=str(user["id"])
        try:
            budget(uid)
            if request.content_length is not None and request.content_length>MAX_REQUEST_BYTES:
                fail("Запрос слишком большой.",413)
            data=bytearray()
            async for chunk in request.content.iter_chunked(1024):
                data.extend(chunk)
                if len(data)>MAX_REQUEST_BYTES:
                    fail("Запрос слишком большой.",413)
            try:
                packet=json.loads(data)
            except (ValueError,UnicodeError):
                fail("Неверный запрос.",400)
            if not isinstance(packet,dict):
                fail("Неверный запрос.",400)
            action=packet.get("action")
            if action not in ("enable","sync","offline","request","accept","decline","cancel","remove","invite","invite-accept","invite-decline"):
                fail("Неверная команда.",400)
            status=packet.get("status","online")
            if status not in STATUSES:
                fail("Неверный статус.",400)
            # All social mutations and snapshots serialize within this app; DB
            # primary/unique keys provide storage safety across process restarts.
            async with db_lock:
                clean()
                name, username, photo_url=_identity(user)
                registered=await asyncio.to_thread(store.refresh,uid,name,username,photo_url)
                if action=="enable" and not registered:
                    await asyncio.to_thread(store.enable,uid,name,username,photo_url)
                    registered=True
                if not registered:
                    if action=="sync":
                        return response(await snap(uid))
                    fail("Сначала включи раздел друзей.",403)
                if action=="offline" or status=="offline":
                    presence.pop(uid,None)
                elif uid in presence or len(presence)<MAX_ONLINE:
                    presence[uid]=(status,now()+PRESENCE_TTL)
                note=None
                joined=None
                if action=="request":
                    target=packet.get("target")
                    if not isinstance(target,str) or len(target)>40:
                        fail("Введи полный игровой код или @username.",400)
                    target=target.strip()
                    if not (CODE.fullmatch(target.upper()) or HANDLE.fullmatch(target.removeprefix("@"))):
                        fail("Введи полный игровой код или @username.",400)
                    other=await asyncio.to_thread(store.find,target,set(presence))
                    if other:
                        await asyncio.to_thread(store.create_request,uid,other)
                    # Generic even if target not participating / limit exceeded.
                    note="Если игрок доступен, запрос появится у него."
                elif action in ("accept","decline","cancel"):
                    code=packet.get("request")
                    if not isinstance(code,str) or not REQUEST.fullmatch(code):
                        fail("Запрос не найден.",404)
                    ok=await asyncio.to_thread(store.decide,uid,code,action)
                    if not ok:
                        fail("Запрос уже закрыт или лимит друзей достигнут.",409)
                elif action=="remove":
                    code=packet.get("friend")
                    if not isinstance(code,str) or not CODE.fullmatch(code) or not await asyncio.to_thread(store.remove,uid,code):
                        fail("Друг не найден.",404)
                elif action=="invite":
                    friend, room=packet.get("friend"),packet.get("room")
                    if not isinstance(friend,str) or not CODE.fullmatch(friend) or not isinstance(room,str) or not ROOM.fullmatch(room):
                        fail("Выбери друга и создай открытое лобби.",400)
                    other=await asyncio.to_thread(store.accepted,uid,friend)
                    if not other:
                        fail("Можно пригласить только принятого друга.",403)
                    if other not in presence:
                        fail("Друг сейчас не в игре.",409)
                    view=await room_view(room,uid)
                    if not view:
                        fail("Лобби не найдено или уже заполнено.",409)
                    if any(iv["sender"]==uid and iv["recipient"]==other and iv["room"]==room for iv in invites.values()):
                        note="Приглашение уже отправлено."
                    else:
                        received=sum(iv["recipient"]==other for iv in invites.values())
                        sent=sum(iv["sender"]==uid for iv in invites.values())
                        if len(invites)>=MAX_INVITES or min(MAX_PER_TARGET-received,MAX_PER_TARGET-sent)<=0:
                            fail("Слишком много активных приглашений.",429)
                        iid=_token("SI")
                        invites[iid]={"sender":uid,"recipient":other,"room":room,"expires":now()+INVITE_TTL}
                        note="Приглашение отправлено в игре."
                elif action in ("invite-accept","invite-decline"):
                    iid=packet.get("invite")
                    iv=invites.get(iid) if isinstance(iid,str) and INVITE.fullmatch(iid) else None
                    if not iv or iv["recipient"]!=uid:
                        fail("Приглашение уже недоступно.",404)
                    if action=="invite-accept":
                        # Check membership and vacancy again at time of use; relay
                        # remains authoritative and may reject a simultaneous join.
                        current=await snap(uid)
                        if not any(i["invite"]==iid for i in current["invites"]):
                            invites.pop(iid,None)
                            fail("Лобби больше недоступно.",409)
                        joined={"code":iv["room"]}
                    invites.pop(iid,None)
                result=await snap(uid)
                if note:
                    result["message"]=note
                if joined:
                    result["join"]=joined
                return response(result)
        except SocialError as exc:
            return response({"error":exc.message},exc.status)
        except Exception as exc:
            # Browser only gets a neutral message. Do not log credentials,
            # Telegram initData, names, friend codes or database strings.
            LOG.warning("STRIKE ARENA friends unavailable (%s)",type(exc).__name__)
            return response({"error":"Друзья временно недоступны. Попробуй позже."},503)

    app.router.add_post("/api/game/strike-arena/friends",handler)
    return handler
