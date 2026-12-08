"""Exercise the relay over real WebSockets with synthetic Telegram identities."""
import unittest
from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer
from blockworld_relay import make_blockworld_relay

ORIGIN = "https://game.example"
ROOM = "BW0123456789AB"
OTHER = "BW1123456789AB"
RID = "A" * 24


class BrowserInviteTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        app = web.Application()
        app.router.add_get("/relay", make_blockworld_relay(
            lambda value: {"id": value} if value in ("host", "other", "friend") else None, ORIGIN))
        self.client = TestClient(TestServer(app))
        await self.client.start_server()

    async def asyncTearDown(self):
        await self.client.close()

    async def socket(self, **auth):
        ws = await self.client.ws_connect("/relay", headers={"Origin": ORIGIN})
        await ws.send_json({"type": "auth", **auth})
        return ws, await ws.receive_json(timeout=3)

    async def invite(self, host):
        await host.send_json({"type": "browser-invite-create", "requestId": RID})
        result = await host.receive_json(timeout=3)
        self.assertEqual(result["type"], "browser-invite")
        self.assertEqual(result["requestId"], RID)
        return result["token"]

    async def test_invite_is_single_use_and_guests_receive_world(self):
        host, ready = await self.socket(initData="host", host=ROOM)
        self.assertEqual(ready["id"], ROOM)
        token = await self.invite(host)
        grant = {"room": ROOM, "token": token}
        guest, ready = await self.socket(browserInvite=grant)
        self.assertEqual(ready["type"], "ready")
        await guest.send_json({"type": "join", "room": ROOM})
        self.assertEqual((await guest.receive_json(timeout=3))["type"], "joined")
        connection = await host.receive_json(timeout=3)
        self.assertEqual(connection, {"type": "connection", "peer": ready["id"]})
        await host.send_json({"type": "data", "peer": ready["id"],
                              "data": {"type": "world-init", "marker": "example"}})
        self.assertEqual((await guest.receive_json(timeout=3))["data"]["marker"], "example")
        _, replay = await self.socket(browserInvite=grant)
        self.assertEqual(replay["code"], "browser-invite-invalid")
        unused = await self.invite(host)
        await host.close()
        _, closed_invite = await self.socket(browserInvite={"room": ROOM, "token": unused})
        self.assertEqual(closed_invite["code"], "browser-invite-invalid")

    async def test_scope_and_telegram_unchanged(self):
        host, _ = await self.socket(initData="host", host=ROOM)
        await self.socket(initData="other", host=OTHER)
        _, unauthenticated = await self.socket(initData="")
        self.assertEqual(unauthenticated["code"], "auth")
        token = await self.invite(host)
        grant = {"room": ROOM, "token": token}
        _, invalid = await self.socket(browserInvite={"room": OTHER, "token": token})
        self.assertEqual(invalid["code"], "browser-invite-invalid")
        _, cannot_host = await self.socket(browserInvite=grant, host=OTHER)
        self.assertEqual(cannot_host["code"], "browser-invite-invalid")
        guest, _ = await self.socket(browserInvite=grant)
        await guest.send_json({"type": "join", "room": OTHER})
        self.assertEqual((await guest.receive_json(timeout=3))["code"], "browser-invite-invalid")
        friend, _ = await self.socket(initData="friend")
        original_token = "B" * 24
        await friend.send_json({"type": "join", "room": ROOM, "inviteToken": original_token})
        self.assertEqual((await friend.receive_json(timeout=3))["type"], "joined")
        self.assertEqual((await host.receive_json(timeout=3))["inviteToken"], original_token)
