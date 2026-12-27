"""Local test harness. Never imports bot.py, loads secrets or connects to Telegram."""
import hashlib
import hmac
import json
import secrets
import time
from urllib.parse import urlencode
from .engine import Shop, get, transaction
from .providers import Problem, equal, require, telegram_user
from .simulator import DemoSupplier, DEMO_ADMIN, DEMO_PRICING, LOW


class Demo:
    def __init__(self, path, *, fixture=None):
        self.supplier = fixture or DemoSupplier(path)
        self.shop = Shop(path, self.supplier, self.supplier.registry, DEMO_PRICING,
                         DEMO_ADMIN, LOW, secrets.token_hex(24), secrets.token_hex(24),
                         self.supplier.bot)
        self._token = secrets.token_hex(32)
        self._code = secrets.token_hex(6)
        self._elevated = {}

    def authenticate(self, cookie):
        # A random, unguessable local guest identity. Never trust a uid/admin flag in a request.
        new = False
        if not cookie or len(cookie) != 64 or not all(c in "0123456789abcdef" for c in cookie):
            cookie, new = secrets.token_hex(32), True
        sid = hashlib.sha256(cookie.encode()).hexdigest()
        if self._elevated.get(sid, 0) > time.time():
            uid = DEMO_ADMIN
        else:
            uid = int(sid[:12], 16) + 100_000_000
        # Exercise the same verifier with a locally signed Telegram fixture.
        data = {"auth_date": str(int(time.time())), "user": json.dumps({"id": uid})}
        key = hmac.digest(b"WebAppData", self._token.encode(), "sha256")
        check = "\n".join(f"{k}={data[k]}" for k in sorted(data))
        data["hash"] = hmac.digest(key, check.encode(), "sha256").hex()
        return telegram_user(urlencode(data), self._token), cookie, new

    def elevate(self, code):
        require(equal(code, self._code), "Неверный код из окна запуска.", 403)
        cookie = secrets.token_hex(32)
        self._elevated[hashlib.sha256(cookie.encode()).hexdigest()] = time.time()+7200
        return cookie

    def logout(self, cookie):
        self._elevated.pop(hashlib.sha256(cookie.encode()).hexdigest(), None)

    def update(self, **event):
        raw = json.dumps(dict(update_id=secrets.randbits(52), **event)).encode()
        return self.shop.telegram({"X-Telegram-Bot-Api-Secret-Token": self.shop.tg_secret}, raw)

    def pay(self, uid, oid):
        with transaction(self.shop.path) as db:
            row = get(db, oid)
            require(uid == row["uid"])
            if row["charge"]:
                return True
        invoice = self.shop.invoice(uid, oid)
        fields = dict(currency=invoice["currency"], total_amount=invoice["prices"][0]["amount"],
                      invoice_payload=invoice["payload"])
        sender = {"id": uid}
        q = {"id": secrets.token_hex(10), "from": sender, **fields}
        if self.update(pre_checkout_query=q) is not True:
            raise Problem("Проверьте состояние заявки и выберите пакет заново.")
        self.shop.drain()
        success = dict(**fields, telegram_payment_charge_id="test_" + oid,
                       provider_payment_charge_id="")
        return self.update(message={"from": sender, "successful_payment": success})

    def tick(self):
        self.shop.tick()
        # DEMO ONLY. Real XTR receipts are not evidence of a USD settlement.
        with transaction(self.shop.path) as db:
            db.execute("""UPDATE orders SET settled=CASE WHEN state='DELIVERED' THEN proceeds ELSE '0' END
                       WHERE state IN ('DELIVERED','REFUNDED') AND settled IS NULL""")

    def action(self, uid, path, body):
        shop = self.shop
        if path == "/test/catalog":
            return dict(items=shop.listing(), admin=uid == DEMO_ADMIN)
        if path == "/test/orders":
            return shop.orders(uid)
        if path == "/test/quote":
            require(set(body) == {"sku", "version", "fields", "attempt"}
                    and isinstance(body["sku"], str) and isinstance(body["version"], str),
                    "Проверьте параметры.", 400)
            return shop.quote(uid, **body)
        if path == "/test/voucher":
            return shop.reveal(uid, body["id"])
        if path == "/test/pay":
            return self.pay(uid, body["id"])
        if path == "/test/admin":
            return dict(**shop.dashboard(uid), mode=self.supplier.mode)
        if path == "/test/mode":
            shop.guard(uid)
            require(body["mode"] in ("normal", "timeout", "refund", "empty"))
            self.supplier.mode = body["mode"]
            return True
        if path == "/test/decision":
            return shop.decide(uid, body["id"], body["action"])
        raise Problem("Страница не найдена.", 404)
