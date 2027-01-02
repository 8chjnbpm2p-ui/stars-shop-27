import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace
import time

from aiohttp import web
from aiohttp.test_utils import TestServer,TestClient
from strike_arena_friends import FriendsStore,install_strike_friends

ORIGIN="https://example.test"
PATH="/api/game/strike-arena/friends"
ROOM_CODE="SA"+"A"*24

class FriendsTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.dir=tempfile.TemporaryDirectory()
        self.path=Path(self.dir.name)/'friends.db'
        self.room_open=True
        self.friends=FriendsStore(sqlite_path=self.path)
        self.names={1:{"id":1,"first_name":"Alpha","username":"alpha_1"},
                    2:{"id":2,"first_name":"Bravo","username":"bravo_2"},
                    3:{"id":3,"first_name":"Other","username":"other_3"},
                    4:{"id":4,"first_name":"<img src=x onerror=alert(1)>","username":"fourth"}}
        self.verify=lambda token:self.names.get(int(token.split(':')[-1])) if token.startswith('signed:') and token.split(':')[-1].isdigit() else None
        def room(code,uid):
            if self.room_open and code==ROOM_CODE and uid==1:
                return {"code":code,"mode":"duel","members":1,"capacity":2}
            return None
        self.room=room
        self.app=web.Application()
        install_strike_friends(self.app,self.verify,ORIGIN,self.room,self.friends)
        self.client=TestClient(TestServer(self.app));await self.client.start_server()
    async def asyncTearDown(self):
        await self.client.close();self.dir.cleanup()
    async def call(self,uid,action,http_status=200,origin=ORIGIN,**payload):
        headers={"Origin":origin}
        if uid is not None:headers["X-Telegram-Init-Data"]=f"signed:{uid}"
        r=await self.client.post(PATH,headers=headers,json={"action":action,**payload})
        result=await r.json()
        self.assertEqual(r.status,http_status,result)
        return result
    async def register(self,*uids):
        return {uid:(await self.call(uid,'enable'))['me']['code'] for uid in uids}
    async def pair(self,a,b,codes):
        await self.call(a,'request',target=codes[b])
        rows=(await self.call(b,'sync'))['incoming']
        req=next(r for r in rows if r['code']==codes[a])
        return (await self.call(b,'accept',request=req['request']))
    async def test_auth_and_opt_in(self):
        await self.call(None,'sync',401)
        await self.call(1,'sync',403,origin='https://evil.test')
        self.assertFalse((await self.call(1,'sync'))['registered'])
        await self.call(1,'request',403,target='@bravo_2')
        codes=await self.register(1,2)
        self.assertRegex(codes[1],r'^SF[0-9A-F]{20}$')
        self.assertNotEqual(codes[1],codes[2])
        self.assertEqual((await self.call(1,'enable'))['me']['code'],codes[1])
        self.assertNotIn('uid',(await self.call(1,'sync'))['me'])
    async def test_mutual_friendship_and_identity_privacy(self):
        codes=await self.register(1,2,3)
        await self.call(1,'request',target='@bravo_2')
        await self.call(1,'request',target=codes[2])
        a=await self.call(1,'sync');b=await self.call(2,'sync');other=await self.call(3,'sync')
        self.assertEqual(len(a['outgoing']),1);self.assertEqual(len(b['incoming']),1)
        self.assertNotIn('name',a['outgoing'][0]);self.assertEqual(a['friends'],[])
        self.assertEqual(other['incoming']+other['friends'],[])
        req=b['incoming'][0]['request']
        self.assertEqual(b['incoming'][0]['name'],'Alpha')
        await self.call(1,'accept',409,request=req)
        await self.call(3,'accept',409,request=req)
        b=await self.call(2,'accept',request=req)
        self.assertEqual(b['friends'][0]['code'],codes[1])
        a=await self.call(1,'sync');self.assertEqual(a['friends'][0]['name'],'Bravo')
        await self.call(2,'sync',status='playing')
        self.assertEqual((await self.call(1,'sync'))['friends'][0]['status'],'playing')
        await self.call(2,'offline',status='offline')
        self.assertEqual((await self.call(1,'sync'))['friends'][0]['status'],'offline')
        await self.call(1,'remove',friend=codes[2])
        self.assertEqual((await self.call(2,'sync'))['friends'],[])
    async def test_signed_avatar_visible_only_to_mutual_friends_and_cleared_when_unavailable(self):
        photo = "https://t.me/i/userpic/320/Example123.jpg"
        self.names[2]["photo_url"] = photo
        self.names[1]["photo_url"] = "https://t.me.evil.test/i/userpic/320/No.jpg"
        codes = await self.register(1,2,3)
        await self.call(2,"request",target=codes[1])
        pending = (await self.call(1,"sync"))["incoming"][0]
        self.assertNotIn("photo_url",pending)
        self.assertNotIn(photo,str(await self.call(3,"sync")))
        await self.call(1,"accept",request=pending["request"])
        a = await self.call(1,"sync")
        self.assertEqual(a["friends"][0]["photo_url"],photo)
        b = await self.call(2,"sync")
        self.assertEqual(b["friends"][0]["photo_url"],"")
        # A packet cannot assert a different photo, and a missing signed photo
        # clears the old one rather than keeping a potentially private image.
        self.names[2].pop("photo_url")
        await self.call(2,"sync",photo_url=photo)
        self.assertEqual((await self.call(1,"sync"))["friends"][0]["photo_url"],"")
        await self.call(1,"remove",friend=codes[2])
        self.assertFalse((await self.call(1,"sync"))["friends"])

    async def test_immediate_presence_on_game_entry_lobby_match_exit(self):
        current=[100.]
        clock=SimpleNamespace(monotonic=lambda:current[0],time=time.time)
        with patch("strike_arena_friends.time",clock):
            codes=await self.register(1,2)
            await self.pair(1,2,codes)
            await self.call(2,"offline")
            async def status(): return (await self.call(1,"sync"))["friends"][0]["status"]
            self.assertEqual(await status(),"offline")
            for mode in ("online","lobby","playing"):
                await self.call(2,"sync",status=mode)
                self.assertEqual(await status(),mode)
            current[0]+=31
            self.assertEqual(await status(),"offline")
            await self.call(2,"sync",status="online")
            self.assertEqual(await status(),"online")
            await self.call(2,"offline")
            self.assertEqual(await status(),"offline")

    async def test_exact_username_is_active_only_and_code_works_offline(self):
        codes=await self.register(1,2)
        await self.call(2,'offline')
        self.assertFalse((await self.call(1,'request',target='@bravo_2'))['outgoing'])
        self.assertTrue((await self.call(1,'request',target=codes[2]))['outgoing'])
        b=await self.call(2,'sync');req=b['incoming'][0]['request']
        await self.call(2,'decline',request=req)
        self.assertEqual((await self.call(1,'sync'))['outgoing'],[])
    async def test_lobby_invites_are_member_checked_and_recipient_only(self):
        codes=await self.register(1,2,3)
        await self.call(1,'invite',403,friend=codes[2],room=ROOM_CODE)
        await self.pair(1,2,codes)
        await self.call(2,'invite',409,friend=codes[1],room=ROOM_CODE)
        await self.call(1,'invite',friend=codes[2],room=ROOM_CODE)
        await self.call(1,'invite',friend=codes[2],room=ROOM_CODE)
        b=await self.call(2,'sync');self.assertEqual(len(b['invites']),1)
        self.assertNotIn('room',b['invites'][0]);self.assertNotIn(ROOM_CODE,str(b))
        code=b['invites'][0]['invite']
        await self.call(3,'invite-accept',404,invite=code)
        self.assertEqual((await self.call(2,'invite-accept',invite=code))['join']['code'],ROOM_CODE)
        await self.call(2,'invite-accept',404,invite=code)
        await self.call(1,'invite',friend=codes[2],room=ROOM_CODE)
        code=(await self.call(2,'sync'))['invites'][0]['invite']
        self.room_open=False
        await self.call(2,'invite-accept',409,invite=code)
        self.assertEqual((await self.call(2,'sync'))['invites'],[])
    async def test_presence_and_invites_expire_and_rate_is_bounded(self):
        current=[100.]
        clock=SimpleNamespace(monotonic=lambda:current[0],time=time.time)
        with patch("strike_arena_friends.time",clock):
            codes=await self.register(1,2)
            await self.pair(1,2,codes)
            await self.call(1,'invite',friend=codes[2],room=ROOM_CODE)
            invite=(await self.call(2,'sync'))['invites'][0]['invite']
            current[0]+=56.
            self.assertEqual((await self.call(1,'sync'))['friends'][0]['status'],'offline')
            current[0]+=67.
            await self.call(2,'invite-accept',404,invite=invite)
            for _ in range(29):await self.call(2,'sync')
            await self.call(2,'sync',429)
    async def test_real_relay_friends_invite_joins_party_room(self):
        from strike_arena_online import make_strike_arena_relay
        relay_app=web.Application()
        relay=make_strike_arena_relay(self.verify,ORIGIN)
        relay_app.router.add_get("/api/game/strike-arena/relay",relay)
        install_strike_friends(relay_app,self.verify,ORIGIN,relay.room_info,FriendsStore(sqlite_path=self.path))
        connected=TestClient(TestServer(relay_app));await connected.start_server()
        async def social(uid,action,**kw):
            r=await connected.post(PATH,headers={"Origin":ORIGIN,"X-Telegram-Init-Data":f"signed:{uid}"},json={"action":action,**kw})
            data=await r.json();self.assertEqual(r.status,200,data);return data
        host=peer=None
        try:
            a=await social(1,"enable");b=await social(2,"enable")
            await social(1,"request",target=b["me"]["code"])
            incoming=(await social(2,"sync"))["incoming"][0]
            await social(2,"accept",request=incoming["request"])
            host=await connected.ws_connect("/api/game/strike-arena/relay",headers={"Origin":ORIGIN})
            await host.send_json({"type":"auth","initData":"signed:1","mode":"create","variant":"party","limit":25,"difficulty":2})
            lobby=await host.receive_json(timeout=3)
            self.assertEqual(lobby["type"],"lobby");self.assertEqual(lobby["capacity"],5)
            await social(1,"invite",friend=b["me"]["code"],room=lobby["code"])
            invitation=(await social(2,"sync"))["invites"][0]
            self.assertEqual(invitation["mode"],"party")
            joined=(await social(2,"invite-accept",invite=invitation["invite"]))["join"]["code"]
            self.assertEqual(joined,lobby["code"])
            peer=await connected.ws_connect("/api/game/strike-arena/relay",headers={"Origin":ORIGIN})
            await peer.send_json({"type":"auth","initData":"signed:2","mode":"join","code":joined})
            result=await peer.receive_json(timeout=3)
            self.assertEqual(result["code"],joined);self.assertEqual(len(result["players"]),2)
            result=await host.receive_json(timeout=3)
            self.assertEqual(len(result["players"]),2)
        finally:
            if peer:await peer.close()
            if host:await host.close()
            await connected.close()
    async def test_friend_graph_persists_without_presence(self):
        codes=await self.register(1,2)
        await self.pair(1,2,codes)
        app=web.Application()
        install_strike_friends(app,self.verify,ORIGIN,self.room,FriendsStore(sqlite_path=self.path))
        other=TestClient(TestServer(app));await other.start_server()
        try:
            r=await other.post(PATH,headers={"Origin":ORIGIN,"X-Telegram-Init-Data":"signed:1"},json={"action":"sync"})
            result=await r.json()
            self.assertEqual(result['me']['code'],codes[1])
            self.assertEqual(result['friends'][0]['code'],codes[2])
            self.assertEqual(result['friends'][0]['status'],'offline')
        finally:await other.close()
class PostgresScopeTest(unittest.TestCase):
    def test_postgres_does_not_create_tables_and_qualifies_queries(self):
        from unittest.mock import MagicMock
        store=FriendsStore(dsn="test")
        conn=MagicMock()
        with patch.object(store,"_connect",return_value=conn):
            store.refresh("1","Alpha","alpha_1")
            queries=[c.args[0] for c in conn.execute.call_args_list]
            self.assertTrue(queries)
            self.assertTrue(all("strike_arena_private.strike_arena_friend_profiles_v1" in q for q in queries))
            self.assertTrue(all("CREATE" not in q and "?" not in q for q in queries))
            self.assertTrue(all("%s" in q for q in queries))

if __name__=="__main__":unittest.main()
