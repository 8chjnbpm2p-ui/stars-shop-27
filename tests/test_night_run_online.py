
import asyncio
import sqlite3
import unittest
from aiohttp import web
from night_run_online import RecordStore, install_night_run, validate_progress, TRACKS, track_id, SCHEMA, pursuit_update, validate_offline_record, public_identity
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
                return {"id":{"one":1,"two":2,"three":3}[token], "first_name":{"one":"Bogdan","two":"Друг\u202e","three":"Other"}[token], "username":"bogdan_test" if token=="one" else ""}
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
    async def test_lobby_displays_selected_vehicle_without_exposing_private_data(self):
        from night_run_online import vehicle_view, MODELS
        self.assertEqual(len(MODELS),42)
        for bad in [None,1,{},{"carId":["mx5"]},{"carId":"unknown"}]:
            self.assertEqual(vehicle_view(bad),{"carId":"vortex","tuningVisuals":{}})
        for model in MODELS:
            self.assertEqual(vehicle_view({"carId":model})["carId"],model)
        setup={"carId":"mx5","credits":9,"stats":{"speed":1.17},"tuningVisuals":{
            "wheels":3,"brakes":5,"spoiler":4,"paint":2,"interior":-1,
            "bodykit":True,"cooling":"3","gear":None,"unrelated":[]}}
        host=await self.ws({"initData":"one","mode":"create","track":1,"condition":"sunset","vehicle":setup})
        r=await self.packet(host,"room")
        guest=await self.ws({"initData":"two","mode":"join","code":r["code"],
                             "condition":"rain","vehicle":{"carId":"r34"}})
        h=await self.packet(host,"room")
        g=await self.packet(guest,"room")
        self.assertEqual(g["condition"],"sunset")
        self.assertEqual(g["players"],h["players"])
        self.assertEqual(g["players"][0]["vehicle"],{"carId":"mx5","tuningVisuals":{"wheels":3,"brakes":5,"paint":2}})
        self.assertEqual(h["players"][1]["vehicle"],{"carId":"r34","tuningVisuals":{}})
        self.assertEqual(set(h["players"][0]),{"id","role","name","vehicle"})
        await guest.close()
        await host.close()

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
        self.assertFalse(result["rematch"]) # old clients retain one-race behavior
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
    async def test_rematch_same_room_and_new_track_after_elimination(self):
        host = await self.ws({"initData":"one", "mode":"create", "track":2, "rematch":True})
        first = await self.packet(host,"room")
        guest = await self.ws({"initData":"two", "mode":"join", "code":first["code"], "rematch":True})
        h = await self.packet(host,"room"); g = await self.packet(guest,"room")
        self.assertTrue(h["rematch"] and g["rematch"])
        await host.send_json({"type":"start"})
        start = await self.packet(host,"start"); await self.packet(guest,"start")
        await asyncio.sleep(3.55)
        # Host crashes while the guest is still running. Neither socket leaves.
        await host.send_json({"type":"finish","d":12,"x":1.8,"speed":25,"time":.5,"done":"caught"})
        self.assertEqual((await self.packet(guest,"peer"))["player"]["done"],"caught")
        await self.packet(host,"ranked")
        await guest.send_json({"type":"progress","d":18,"x":5.4,"speed":30,"time":.6,"done":""})
        self.assertEqual((await self.packet(host,"peer"))["player"]["d"],18)
        await guest.send_json({"type":"finish","d":20,"x":5.4,"speed":30,"time":.7,"done":"caught"})
        for ws in (host,guest):
            end = await self.packet(ws,"result")
            self.assertTrue(end["rematch"])
            self.assertEqual(end["winner"],g["id"])
            room = await self.packet(ws,"room")
            self.assertEqual((room["code"],room["phase"],len(room["players"])),(first["code"],"wait",2))
        # Guest cannot change the room map; host can, without reconnecting.
        await guest.send_json({"type":"track","track":7})
        await host.send_json({"type":"track","track":4})
        for ws in (host,guest):
            room=await self.packet(ws,"room")
            self.assertEqual(room["track"],4)
            self.assertEqual(room["code"],first["code"])
        await host.send_json({"type":"start"})
        for ws in (host,guest):
            next_start=await self.packet(ws,"start")
            self.assertEqual(next_start["track"],4)
            self.assertGreater(next_start["revision"],start["revision"])
        await asyncio.sleep(3.55)
        # Prior finish/distance state was reset; smaller distances are valid.
        await guest.send_json({"type":"progress","d":2,"x":5.4,"speed":10,"time":.3,"done":""})
        self.assertEqual((await self.packet(host,"peer"))["player"]["d"],2)
        await guest.send_json({"type":"finish","d":4,"x":5.4,"speed":15,"time":.4,"done":"caught"})
        await host.send_json({"type":"finish","d":6,"x":1.8,"speed":20,"time":.5,"done":"caught"})
        for ws in (host,guest):
            self.assertEqual((await self.packet(ws,"result"))["winner"],h["id"])
            self.assertEqual((await self.packet(ws,"room"))["code"],first["code"])
        await guest.close(); await host.close()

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
        async def progress(ws,d,elapsed,x=0,speed=40):
            await ws.send_json({"type":"progress","d":d,"x":x,"speed":speed,"time":elapsed,"done":""})
        await host.send_json({"type":"start"})
        await changed(guest_id,1)
        for ws,seen in [(host,seen_h),(guest,seen_g)]:
            p=await take(ws,"start",seen)
            self.assertEqual((p["targetId"],p["revision"]),(guest_id,1))
        await asyncio.sleep(4.05)
        # 40 m/s equal pace, interleaved snapshots from both sockets. In
        # particular guest's .6s sample arrives before host's .6s sample:
        # raw distances differ by 8m, but projected positions match.
        for elapsed in (.2,.4):
            await progress(host,40*elapsed,elapsed,-1.8)
            await take(guest,"peer",seen_g)
            await progress(guest,40*elapsed,elapsed,1.8)
            await take(host,"peer",seen_h)
            await asyncio.sleep(.10)
        await progress(guest,24,.6,1.8)
        await take(host,"peer",seen_h)
        await progress(host,24,.6,-1.8)
        await take(guest,"peer",seen_g)
        await asyncio.sleep(.10)
        # The guest actually leads by >2.5m at the common .8s time.
        await progress(guest,35,.8,1.8,speed=45)
        await take(host,"peer",seen_h)
        await changed(host_id,2)
        # Host's raw distance briefly exceeds the older guest snapshot but
        # common-time positions remain within the deadband. No flicker.
        await progress(host,36,.9,-1.8)
        await take(guest,"peer",seen_g)
        await asyncio.sleep(.10)
        await progress(host,43.6,1.0,-1.8)
        await take(guest,"peer",seen_g)
        await asyncio.sleep(.10)
        # Guest has now stalled for .3s. Extrapolation caps at .25s, so
        # host's >2.5m real lead transfers the patrol back to the guest.
        await progress(host,51,1.1,-1.8)
        await take(guest,"peer",seen_g)
        await changed(guest_id,3)
        # The trailing guest is caught; remaining active host becomes target.
        await guest.send_json({"type":"finish","d":40,"x":1.8,"speed":25,"time":.9,"done":"caught"})
        await take(host,"peer",seen_h)
        await changed(host_id,4)
        await host.send_json({"type":"finish","d":52,"x":-1.8,"speed":25,"time":1.2,"done":"caught"})
        await take(guest,"peer",seen_g)
        await changed(None,5)
        for ws,seen in [(host,seen_h),(guest,seen_g)]:
            result=await take(ws,"result",seen)
            self.assertEqual(result["winner"],host_id)
            self.assertEqual([(p["targetId"],p["revision"]) for p in seen if p["type"]=="pursuit"],
                             [(guest_id,1),(host_id,2),(guest_id,3),(host_id,4),(None,5)])
        await host.close();await guest.close()
    async def test_pursuit_projection_is_bounded_for_stalled_snapshot(self):
        host={"id":"H","role":"host","finished":False,"state":{"d":0,"time":0,"speed":80}}
        guest={"id":"G","role":"guest","finished":False,"state":{"d":40,"time":1,"speed":40}}
        room={"mode":"create","track":0,"players":{"H":host,"G":guest},"target_id":"G","pursuit_revision":1}
        # Unbounded extrapolation would put H at 80m; capped H=20m is trailing.
        self.assertEqual(pursuit_update(room),{"type":"pursuit","targetId":"H","revision":2})
        host["finished"]=True
        self.assertEqual(pursuit_update(room),{"type":"pursuit","targetId":"G","revision":3})
    async def test_offline_sync_signed_identity_and_best_separate_from_live(self):
        from hashlib import sha256
        import hmac
        own=hmac.new(b"synthetic-key", b"night-run:1",sha256).hexdigest()[:16].upper()
        self.store.put(0,own,2400,55)
        self.store.put(0,"LEGACY",2400,60)
        endpoint="/api/game/night-run/records/sync"
        headers={**self.header,"X-Telegram-Init-Data":"one"}
        records=[{"track":0,"distance":2400,"time":45,"username":"forged"},
                 {"track":2,"distance":1500,"time":None},
                 {"track":1,"distance":101,"time":90}]
        r=await self.client.post(endpoint,json={"records":records},headers=headers)
        self.assertEqual(r.status,200)
        self.assertEqual(await r.json(),{"accepted":[0,2],"rejected":[{"track":1,"reason":"incomplete_track"}],"source":"offline"})
        # A slower replay is accepted but cannot worsen a best.
        for row in ({"track":0,"distance":2400,"time":50},
                    {"track":2,"distance":1500,"time":45},
                    {"track":2,"distance":1500,"time":None}):
            r=await self.client.post(endpoint,json={"records":[row]},headers=headers)
            self.assertEqual((await r.json())["accepted"],[row["track"]])
        r=await self.client.get("/api/game/night-run/leaderboard/0",headers=headers)
        data=await r.json()
        self.assertEqual(data["entries"][0],{"rank":1,"name":"@bogdan_test","username":"bogdan_test",
            "distance":2400,"time":45.0,"you":True,"source":"offline"})
        self.assertEqual(data["live_entries"][0]["time"],55)
        self.assertEqual(data["live_entries"][0]["source"],"live")
        self.assertEqual(data["entries"][1]["name"],"Racer-LEGACY")
        # Live tie wins, while both underlying records are preserved.
        self.store.put(0,own,2400,45)
        r=await self.client.get("/api/game/night-run/leaderboard/0",headers=headers)
        self.assertEqual((await r.json())["entries"][0]["source"],"live")
        r=await self.client.get("/api/game/night-run/leaderboard/2",headers=headers)
        self.assertEqual((await r.json())["entries"][0]["time"],45)
        other={**self.header,"X-Telegram-Init-Data":"two"}
        r=await self.client.post(endpoint,json={"records":[{"track":2,"distance":1800,"time":None}]},headers=other)
        self.assertEqual(r.status,200)
        r=await self.client.get("/api/game/night-run/leaderboard/2",headers=headers)
        e=(await r.json())["entries"][0]
        self.assertEqual((e["name"],e["time"],e["source"],e["you"]),("Друг",None,"offline",False))

    async def test_offline_sync_auth_and_permanent_rejections(self):
        endpoint="/api/game/night-run/records/sync"
        data={"records":[{"track":0,"distance":2400,"time":1},
                         {"track":2,"distance":1,"time":None},
                         {"track":3,"distance":6000,"time":None},
                         {"track":7,"distance":100,"time":100}]}
        r=await self.client.post(endpoint,json=data,headers=self.header)
        self.assertEqual(r.status,401)
        r=await self.client.post(endpoint,json=data,headers={"Origin":"https://evil.example","X-Telegram-Init-Data":"one"})
        self.assertEqual(r.status,403)
        headers={**self.header,"X-Telegram-Init-Data":"one"}
        r=await self.client.post(endpoint,json=data,headers=headers)
        self.assertEqual(r.status,200)
        self.assertEqual(await r.json(),{"accepted":[2],"rejected":[
            {"track":0,"reason":"impossible_speed"},{"track":3,"reason":"invalid_time"},{"track":7,"reason":"incomplete_track"}],"source":"offline"})
        r=await self.client.post(endpoint,json={"records":[{"track":2,"distance":100,"time":None},{"track":2,"distance":200,"time":None}]},headers=headers)
        self.assertEqual(r.status,400)
        r=await self.client.post(endpoint,data=b"[" + b" "*9000,headers=headers)
        self.assertEqual(r.status,413)
        for malformed in ({"track":True,"distance":100,"time":1},{"track":2,"distance":float("nan"),"time":1},
                          {"track":2,"distance":100,"time":float("inf")},{"track":2,"distance":-1,"time":None},
                          {"track":0,"distance":2400,"time":True},{}):
            self.assertIsNone(validate_offline_record(malformed)[0])
        self.assertEqual(public_identity({"first_name":"A\u202e\nB","username":"bad space"}),("AB",""))
if __name__ == "__main__":
    unittest.main(verbosity=2)
