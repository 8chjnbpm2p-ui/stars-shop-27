"""Actual aiohttp websocket integration + real JS Session-produced packets."""
import asyncio
import json
from pathlib import Path
import subprocess
import unittest

from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer

from strike_arena_online import make_strike_arena_relay, snapshot_packet, pack_snapshot, unpack_snapshot, ROOM

ORIGIN = "https://game.example.test"
GAME = Path(__file__).resolve().parents[1] / "game/strike-arena"
if not GAME.is_dir():
    GAME = Path(__file__).resolve().parents[2] / "game/strike-arena"


def verify(token):
    if token.startswith("test-") and token[5:].isdigit():
        i = int(token[5:])
        return {"id": i, "first_name": "Test " + str(i)}
    return None


def actual_fixtures(mode):
    p = subprocess.run(["node", "checks/duel-fixture.mjs", mode], cwd=GAME, check=True, text=True, capture_output=True)
    return [json.loads(l) for l in p.stdout.splitlines()]


class RelayedDuels(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.relay = make_strike_arena_relay(verify, ORIGIN, wait_ttl=3, ready_ttl=3)
        app = web.Application()
        app.router.add_get("/api/game/strike-arena/relay", self.relay)
        self.client = TestClient(TestServer(app))
        await self.client.start_server()
        self.sockets = []

    async def asyncTearDown(self):
        await asyncio.gather(*(w.close() for w in self.sockets), return_exceptions=True)
        await self.client.close()

    async def connect(self, uid, mode="create", variant="duel", code="", limit=5, compress=0, pack=0):
        ws = await self.client.ws_connect("/api/game/strike-arena/relay", headers={"Origin": ORIGIN}, compress=compress)
        self.sockets.append(ws)
        await ws.send_json({"type": "auth", "initData": uid, "mode": mode, "variant": variant,
                            "code": code, "limit": limit, "pack": pack, "difficulty": 2, "primary": 3, "autoFire": False})
        return ws

    async def receive(self, ws, kind):
        result = await ws.receive_json(timeout=3)
        self.assertEqual(result["type"], kind)
        return result

    async def test_duel_actual_relay_auth_input_state_finish(self):
        host = await self.connect("test-1")
        lobby = await self.receive(host, "lobby")
        code = lobby["code"]
        self.assertTrue(ROOM.fullmatch(code))
        self.assertEqual(self.relay.room_info(code, 1)["capacity"], 2)
        self.assertIsNone(self.relay.room_info(code, 99))
        guest = await self.connect("test-2", "join", code=code)
        h_lobby, g_lobby = await asyncio.gather(self.receive(host, "lobby"), self.receive(guest, "lobby"))
        self.assertEqual([p["name"] for p in h_lobby["players"]], ["Test 1", "Test 2"])
        self.assertFalse(g_lobby["host"])
        self.assertIsNone(self.relay.room_info(code, 1), "full")
        third = await self.connect("test-3", "join", code=code)
        self.assertEqual((await self.receive(third, "error"))["code"], "room")
        await guest.send_json({"type": "start"})  # only the host can start
        await host.send_json({"type": "start"})
        a,b = await asyncio.gather(self.receive(host, "match"),self.receive(guest, "match"))
        self.assertEqual((a["role"],b["role"]),(0,1))
        self.assertEqual(a["seed"],b["seed"])
        self.assertEqual(a["mode"],"duel")
        self.assertNotIn("initData",json.dumps(a))
        await asyncio.gather(host.send_json({"type":"ready"}),guest.send_json({"type":"ready"}))
        await asyncio.gather(self.receive(host,"go"),self.receive(guest,"go"))
        await guest.send_json({"type":"input","seq":1,"input":{"x":1,"turn":.1,"firePressed":True}})
        msg=await self.receive(host,"input")
        self.assertEqual(msg["role"],1);self.assertEqual(msg["seq"],1)
        self.assertTrue(msg["input"]["firePressed"])
        fixtures=await asyncio.to_thread(actual_fixtures,"duel")
        for sample in [fixtures[0],next(f for f in fixtures if any(e["kind"]=="point" for e in f["events"])),fixtures[-1]]:
            sample["ack"]=[0,1]
            await host.send_json(sample)
            recv=await self.receive(guest,"snapshot")
            self.assertEqual(recv["scores"],sample["scores"])
            self.assertEqual(recv["finished"],sample["finished"])
        self.assertTrue(recv["finished"]);self.assertEqual(recv["winner"],0)

    async def test_compression_and_authenticated_ping(self):
        host = await self.connect("test-40", variant="party", limit=15, compress=15)
        lobby=await self.receive(host,"lobby")
        self.assertGreater(host.compress,0)
        await host.send_json({"type":"ping","seq":42})
        self.assertEqual(await self.receive(host,"pong"),{"type":"pong","seq":42})
        guest=await self.connect("test-41","join",code=lobby["code"],compress=15)
        self.assertGreater(guest.compress,0)
        await asyncio.gather(self.receive(host,"lobby"),self.receive(guest,"lobby"))
        await host.send_json({"type":"start"})
        await asyncio.gather(self.receive(host,"match"),self.receive(guest,"match"))
        await asyncio.gather(host.send_json({"type":"ready"}),guest.send_json({"type":"ready"}))
        await asyncio.gather(self.receive(host,"go"),self.receive(guest,"go"))
        fixtures=await asyncio.to_thread(actual_fixtures,"party")
        packet=fixtures[0];packet["ack"]=[0,0]
        await host.send_json(packet)
        incoming=await self.receive(guest,"snapshot")
        self.assertEqual(len(incoming["actors"]),10)
        self.assertEqual(incoming["scores"],packet["scores"])

    async def test_compact_and_legacy_clients_in_one_party(self):
        host=await self.connect("test-50",variant="party",limit=15,pack=1)
        code=(await self.receive(host,"lobby"))["code"]
        old=await self.connect("test-51","join",code=code)
        await asyncio.gather(self.receive(host,"lobby"),self.receive(old,"lobby"))
        new=await self.connect("test-52","join",code=code,pack=1)
        roster=[host,old,new]
        await asyncio.gather(*(self.receive(x,"lobby") for x in roster))
        await host.send_json({"type":"start"})
        m=await asyncio.gather(*(self.receive(x,"match") for x in roster))
        self.assertEqual([x["pack"] for x in m],[1,0,1])
        await asyncio.gather(*(x.send_json({"type":"ready"}) for x in roster))
        await asyncio.gather(*(self.receive(x,"go") for x in roster))
        packet=(await asyncio.to_thread(actual_fixtures,"party"))[0];packet["ack"]=[0,0,0]
        packed=pack_snapshot(packet)
        self.assertLess(len(json.dumps(packed,separators=(",",":"))),len(json.dumps(packet,separators=(",",":")))*.55)
        await host.send_json(packed)
        a,b=await asyncio.gather(self.receive(old,"snapshot"),self.receive(new,"snapshot"))
        self.assertNotIn("pack",a);self.assertEqual(b["pack"],1)
        self.assertEqual(a["actors"],unpack_snapshot(b)["actors"])
        self.assertEqual(a["scores"],b["scores"])

    async def test_party_full_lobby_host_authority_and_guest_role(self):
        host=await self.connect("test-20",variant="party",limit=15)
        code=(await self.receive(host,"lobby"))["code"]
        roster=[host]
        for i in range(1,5):
            ws=await self.connect(f"test-{20+i}","join",code=code)
            roster.append(ws)
            lobbies=await asyncio.gather(*(self.receive(p,"lobby") for p in roster))
            self.assertEqual(len(lobbies[0]["players"]),i+1)
        crowded=await self.connect("test-25","join",code=code)
        self.assertEqual((await self.receive(crowded,"error"))["code"],"room")
        await host.send_json({"type":"start"})
        matches=await asyncio.gather(*(self.receive(p,"match") for p in roster))
        self.assertEqual([p["role"] for p in matches],list(range(5)))
        self.assertTrue(all(m["mode"]=="party" and m["difficulty"]==2 for m in matches))
        await asyncio.gather(*(p.send_json({"type":"ready"}) for p in roster))
        await asyncio.gather(*(self.receive(p,"go") for p in roster))
        await roster[4].send_json({"type":"input","seq":1,"role":1,"input":{"z":1,"jump":True}})
        packet=await self.receive(host,"input")
        self.assertEqual(packet["role"],4,"server supplies actual role, not the sender")
        fixtures=await asyncio.to_thread(actual_fixtures,"party")
        for sample in (fixtures[0],fixtures[-1]):
            sample["ack"]=[0,0,0,0,1]
            await host.send_json(sample)
            frames=await asyncio.gather(*(self.receive(p,"snapshot") for p in roster[1:]))
            self.assertTrue(all(f["scores"]==sample["scores"] and len(f["actors"])==10 for f in frames))
        self.assertTrue(frames[0]["finished"])

    async def test_unauthorized_wrong_origin_expiry_and_duplicate_account(self):
        bad=await self.client.get("/api/game/strike-arena/relay",headers={"Origin":"https://wrong.example"})
        self.assertEqual(bad.status,403)
        forged=await self.connect("fake")
        self.assertEqual((await self.receive(forged,"error"))["code"],"auth")
        host=await self.connect("test-31")
        code=(await self.receive(host,"lobby"))["code"]
        duplicate=await self.connect("test-31","join",code=code)
        self.assertEqual((await self.receive(duplicate,"error"))["code"],"busy")
        await asyncio.sleep(3.08)
        self.assertEqual((await self.receive(host,"closed"))["code"],"expired")
        expired=await self.connect("test-32","join",code=code)
        self.assertEqual((await self.receive(expired,"error"))["code"],"room")

    async def test_real_snapshots_each_frame_validated_to_final(self):
        for mode,n,limit in (("duel",2,5),("party",5,15)):
            room={"seq":[0]*n,"mode":mode,"limit":limit,"last_t":0,"scores":[0,0]}
            kinds=set()
            snapshots=await asyncio.to_thread(actual_fixtures,mode)
            for x in snapshots:
                a=snapshot_packet(x,room)
                self.assertIsNotNone(a,f"{mode} t={x['t']}")
                room["last_t"],room["scores"]=a["t"],a["scores"]
                kinds.update(e["kind"] for e in a["events"])
            self.assertTrue(a["finished"])
            self.assertTrue({"pulse","load","ready","point","end","spawn"} <= kinds)


if __name__=="__main__":
    unittest.main()
