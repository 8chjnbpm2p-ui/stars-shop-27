
import asyncio
import sqlite3
import unittest
from aiohttp import web
from night_run_online import RecordStore, install_night_run, validate_progress, TRACKS, track_id, SCHEMA
from aiohttp.test_utils import TestServer,TestClient
class NightRunTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.origin="https://8chjnbpm2p-ui.github.io"
        self.header={"Origin":self.origin}
        self.keep=sqlite3.connect("file:nrtest?mode=memory&cache=shared",uri=True)
        self.store=RecordStore()
        self.store._connect=lambda:sqlite3.connect("file:nrtest?mode=memory&cache=shared",uri=True)
        def verify(token):
            if token in ('one','two','three'):
                return {"id":{"one":1,"two":2,"three":3}[token]}
        self.app=web.Application()
        install_night_run(self.app,verify,self.origin,"synthetic-key",self.store)
        self.client=TestClient(TestServer(self.app));await self.client.start_server()
    async def asyncTearDown(self):
        await self.client.close();self.keep.close()
    async def ws(self,auth):
        ws=await self.client.ws_connect('/api/game/night-run/relay',headers=self.header)
        await ws.send_json({"type":"auth",**auth})
        return ws
    async def packet(self,ws,kind):
        while True:
            p=await ws.receive_json(timeout=5)
            if p["type"]==kind:return p
    async def test_real_room_and_rank(self):
        bad=await self.ws({"initData":"bad","mode":"create","track":2})
        self.assertEqual((await self.packet(bad,"error"))["code"],"auth")
        await bad.close()
        host=await self.ws({"initData":"one","mode":"create","track":2})
        r=await self.packet(host,"room")
        self.assertEqual(r["track"],2);self.assertEqual(r["role"],"host")
        await host.send_json({"type":"start"})
        self.assertEqual((await self.packet(host,"error"))["code"],"waiting")
        guest=await self.ws({"initData":"two","mode":"join","code":r["code"]})
        g=await self.packet(guest,"room")
        h=await self.packet(host,"room")
        self.assertEqual(len(h["players"]),2);self.assertEqual(g["role"],"guest")
        self.assertNotEqual(g["id"],h["id"])
        extra=await self.ws({"initData":"three","mode":"join","code":r["code"]})
        self.assertEqual((await self.packet(extra,"error"))["code"],"full")
        await extra.close()
        await host.send_json({"type":"start"})
        start1=await self.packet(host,"start");start2=await self.packet(guest,"start")
        self.assertEqual(start1["startAt"],start2["startAt"])
        await asyncio.sleep(3.65)
        await host.send_json({"type":"progress","d":15,"x":1.8,"speed":30,"time":.5,"done":""})
        peer=await self.packet(guest,"peer");self.assertEqual(peer["player"]["d"],15)
        await guest.send_json({"type":"finish","d":12,"x":-1.8,"speed":24,"time":.5,"done":"caught"})
        await self.packet(guest,"ranked")
        await host.send_json({"type":"finish","d":18,"x":1.8,"speed":30,"time":.6,"done":"caught"})
        result=await self.packet(host,"result")
        self.assertEqual(result["winner"],h["id"])
        await self.packet(host,"ranked")
        for track,num in [(0,0),(1,0),(2,2)]:
            resp=await self.client.get('/api/game/night-run/leaderboard/'+str(track),headers={**self.header,"X-Telegram-Init-Data":"one"})
            self.assertEqual(resp.status,200)
            board=await resp.json()
            self.assertEqual(len(board["entries"]),num)
            if track==2:
                self.assertEqual(board["entries"][0]["distance"],18)
                self.assertTrue(board["entries"][0]["you"])
        unauth=await self.client.get('/api/game/night-run/leaderboard/2',headers=self.header)
        self.assertEqual(unauth.status,401)
        await host.close();await guest.close()
    async def test_solo_and_validation(self):
        solo=await self.ws({"initData":"one","mode":"solo","track":0})
        r=await self.packet(solo,"room");self.assertEqual(len(r["players"]),1)
        start=await solo.receive_json(timeout=5)
        self.assertEqual(start["type"],"start")
        self.assertNotIn("targetId",start)
        await solo.send_json({"type":"finish","d":2400,"x":1.8,"speed":70,"time":1,"done":"escape"})
        err=await self.packet(solo,"error");self.assertEqual(err["code"],"progress")
        await solo.close()
    async def test_finite_records_and_monotonic_validation(self):
        p={"id":"1","name":"Racer","role":"host","finished":False,"state":{"d":2300,"time":50}}
        self.assertIsNotNone(validate_progress({"d":2400,"x":0,"speed":60,"time":52,"done":"escape"},p,52,0,True))
        self.assertIsNone(validate_progress({"d":2250,"x":0,"speed":60,"time":52,"done":""},p,52,0))
        self.store.put(0,"ABC",2400,52)
        self.store.put(0,"ABC",2400,55)
        self.store.put(0,"DEF",2400,51)
        self.store.put(0,"ABC",2400,50)
        self.assertEqual([x[0] for x in self.store.top(0)],["ABC","DEF"])
        self.assertEqual(self.store.top(0)[0][2],50)
    async def test_long_route_compatibility_and_legacy_storage(self):
        self.assertEqual(TRACKS, (2400, 4200, None, 6000, 8500, 10000, 12000, 15000))
        self.assertIsNone(track_id(8))
        # Simulate a real existing deployed v1 ranking, then read the new routes.
        with self.keep:
            self.keep.execute(SCHEMA)
            self.keep.execute("INSERT INTO night_run_records_v1 VALUES (?,?,?,?,?)",
                              (0, "LEGACY", 2400, 51, 123))
        self.store.put(7, "POLAR", 15000, 267)
        self.store.put(7, "POLAR", 15000, 280)
        self.store.put(6, "DESERT", 12000, 182)
        self.assertEqual(self.store.top(0)[0][0], "LEGACY")
        self.assertEqual(self.store.top(7)[0][2], 267)
        self.assertEqual(self.store.top(6)[0][2], 182)
        self.assertFalse(self.store.top(4))
        for track in range(3,8):
            response=await self.client.get('/api/game/night-run/leaderboard/'+str(track),
                headers={**self.header,"X-Telegram-Init-Data":"one"})
            self.assertEqual(response.status,200)
            board=await response.json()
            self.assertEqual(board["track"],track)
            self.assertEqual(board["metric"],"time")
        host=await self.ws({"initData":"one","mode":"create","track":7})
        room=await self.packet(host,"room")
        guest=await self.ws({"initData":"two","mode":"join","code":room["code"]})
        self.assertEqual((await self.packet(guest,"room"))["track"],7)
        await self.packet(host,"room")
        await host.send_json({"type":"start"})
        self.assertEqual((await self.packet(host,"start"))["track"],7)
        self.assertEqual((await self.packet(guest,"start"))["track"],7)
        await asyncio.sleep(3.65)
        await host.send_json({"type":"progress","d":14,"x":1.8,"speed":30,"time":.5,"done":""})
        self.assertEqual((await self.packet(guest,"peer"))["player"]["d"],14)
        await host.send_json({"type":"finish","d":18,"x":1.8,"speed":30,"time":.6,"done":"caught"})
        await guest.send_json({"type":"finish","d":15,"x":-1.8,"speed":26,"time":.6,"done":"caught"})
        result=await self.packet(host,"result")
        self.assertEqual(result["winner"],room["id"])
        self.assertEqual(self.store.top(7)[0][0],"POLAR") # caught is not a finite-route record
        await host.close();await guest.close()
    async def test_barriers_allow_real_upgrades_but_reject_impossible_finish(self):
        p={"id":"1","name":"Racer","role":"host","finished":False,"state":{"d":11800,"time":180}}
        self.assertIsNotNone(validate_progress({"d":12000,"x":0,"speed":94.5,"time":182.3,"done":"escape"},p,182.3,6,True))
        self.assertIsNone(validate_progress({"d":12000,"x":0,"speed":99,"time":182.3,"done":"escape"},p,182.3,6,True))
        self.assertIsNone(validate_progress({"d":12000,"x":0,"speed":90,"time":181,"done":"escape"},p,181,6,True))
        self.assertIsNone(validate_progress({"d":11900,"x":0,"speed":80,"time":182.3,"done":"escape"},p,182.3,6,True))
    async def test_authoritative_pursuit_swaps_and_finished_players(self):
        host=await self.ws({"initData":"one","mode":"create","track":0})
        r=await self.packet(host,"room")
        guest=await self.ws({"initData":"two","mode":"join","code":r["code"]})
        g=await self.packet(guest,"room")
        h=await self.packet(host,"room")
        host_id, guest_id = h["id"], g["id"]
        seen_h, seen_g = [], []
        async def take(ws, kind, seen):
            while True:
                p=await ws.receive_json(timeout=5)
                seen.append(p)
                if p["type"]==kind:
                    return p
        async def changed(target,revision):
            for ws,seen in [(host,seen_h),(guest,seen_g)]:
                p=await take(ws,"pursuit",seen)
                self.assertEqual(p["targetId"],target)
                self.assertEqual(p["revision"],revision)
        async def progress(ws,d,elapsed,x=0):
            await ws.send_json({"type":"progress","d":d,"x":x,"speed":35,"time":elapsed,"done":""})
        await host.send_json({"type":"start"})
        await changed(guest_id,1)
        for ws,seen in [(host,seen_h),(guest,seen_g)]:
            p=await take(ws,"start",seen)
            self.assertEqual((p["targetId"],p["revision"]),(guest_id,1))
        await asyncio.sleep(4.05)
        # Host pulls ahead; pursuing guest remains the target.
        await progress(host,20,.5,-1.8)
        self.assertEqual((await take(guest,"peer",seen_g))["player"]["d"],20)
        # Guest edges ahead by 2m (inside deadband), then overtakes by 4m.
        await progress(guest,22,.6,1.8)
        await take(host,"peer",seen_h)
        await asyncio.sleep(.1)
        await progress(guest,24,.7,1.8)
        await take(host,"peer",seen_h)
        await changed(host_id,2)
        # Host leads by just 1m: no flicker. At +4m guest is pursued again.
        await progress(host,25,.7,-1.8)
        await take(guest,"peer",seen_g)
        await asyncio.sleep(.10)
        await progress(host,28,.8,-1.8)
        await take(guest,"peer",seen_g)
        await changed(guest_id,3)
        # The trailing guest is caught; remaining active host becomes target.
        await guest.send_json({"type":"finish","d":25,"x":1.8,"speed":25,"time":.8,"done":"caught"})
        await take(host,"peer",seen_h)
        await changed(host_id,4)
        await host.send_json({"type":"finish","d":29,"x":-1.8,"speed":25,"time":.9,"done":"caught"})
        await take(guest,"peer",seen_g)
        await changed(None,5)
        for ws,seen in [(host,seen_h),(guest,seen_g)]:
            result=await take(ws,"result",seen)
            self.assertEqual(result["winner"],host_id)
            self.assertEqual([(p["targetId"],p["revision"]) for p in seen if p["type"]=="pursuit"],
                             [(guest_id,1),(host_id,2),(guest_id,3),(host_id,4),(None,5)])
        await host.close();await guest.close()
if __name__ == "__main__":
    unittest.main(verbosity=2)
