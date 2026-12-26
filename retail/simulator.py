"""Offline fixtures only. Fictional amounts, brands, IDs, options and recipient names.
There is no network fallback, no bank and no path to a production credential."""
from contextlib import contextmanager
import hashlib
import json
import sqlite3
import time
from uuid import UUID
from .catalog import D, Pricing, money
from .providers import Declined, Uncertain, require

DEMO_ADMIN = 7000001
DEMO_PRICING = Pricing(D("0.01"), D("0.03"), D("0.02"),
                       withdrawal=D("0.02"), deposit_uzs_per_usd=D("13500"),
                       payout_uzs_per_usd=D("13000"), buyer_uzs_per_xtr=D("185"))
LOW = D("10")
ITEMS = {
    "pubg": [("UC", "60 UC", "0.72"), ("UC", "325 UC", "3.50"),
             ("Подписки", "Prime · 30 дней", "1.03"), ("Пропуски", "Royale Pass", "4.90"),
             ("Спецпредложения", "Набор · 120 + 12 UC", "1.37")],
    "ml": [("Алмазы", "86 алмазов", "1.06"), ("Алмазы", "172 алмаза", "2.05"),
           ("Подписки", "Недельный пропуск", "1.54"),
           ("Спецпредложения", "Набор · 50 + 5 алмазов", "0.64")],
    "gi": [("Кристаллы", "60 кристаллов", "0.75"), ("Кристаллы", "330 кристаллов", "3.80"),
           ("Благословение", "Благословение полой луны", "3.85"),
           ("Спецпредложения", "Набор · 300 + 60 кристаллов", "4.10")]
}
RULES = {
    "pubg": [("player_id", "number", r"^[0-9]{6,12}$", "Player ID", [])],
    "ml": [("user_id", "number", r"^[0-9]{5,12}$", "User ID", []),
           ("zone_id", "number", r"^[0-9]{3,6}$", "Zone ID", [])],
    "gi": [("uid", "number", r"^[0-9]{9,10}$", "UID", []),
           ("server", "text", None, "Сервер", ["Asia", "Europe", "America", "TW/HK/MO"])]
}


@contextmanager
def transaction(path):
    db = sqlite3.connect(path, timeout=10)
    db.row_factory = sqlite3.Row
    try:
        with db:
            db.execute("BEGIN IMMEDIATE")
            yield db
    finally:
        db.close()


class DemoSupplier:
    def __init__(self, path):
        self.path = str(path) + ".merchant"
        self.active, self.mode, self.nick, self.valid = True, "normal", "Orion", True
        self.stars = dict(unit_price_usd="0.008", min=50, max=1000, available=True)
        self.premium = [dict(months=n, price_usd=p, available=True)
                        for n, p in [(3, "8.50"), (6, "15.20"), (12, "25.90")]]
        self.registry = dict(stars=[50, 100, 250, 500], premium=[3, 6, 12], brands={})
        self.inventory = {}
        for i, (cat, rows) in enumerate(ITEMS.items()):
            slug = "test-" + cat
            brand = dict(slug=slug, name=cat, region="DEMO")
            self.inventory[slug] = dict(brand=brand, skus=[])
            rules = dict(category=cat, region="DEMO", skus={})
            self.registry["brands"][slug] = rules
            for j, (group, name, cost) in enumerate(rows):
                sku = str(UUID(int=1000 + i*10 + j))
                fields = [dict(key=k, type=t, required=True, pattern=p, label={"ru": label})
                          for k, t, p, label, _ in RULES[cat]]
                rules["skus"][sku] = dict(name=name, group=group, fields=RULES[cat])
                self.inventory[slug]["skus"].append(dict(
                    sku_id=sku, name=name, price_usd=cost, in_stock=True, stock=None, fields=fields))
        self.vouchers = {}
        self.registry["vouchers"] = {}
        for i, (region, n, cost) in enumerate([("Global · тест", 100, "0.97"),
                                               ("Global · тест", 500, "4.80"),
                                               ("США · тест", 800, "8.45")]):
            slug = "test-rb-" + ("global" if i < 2 else "us")
            sku, name = str(UUID(int=2000+i)), f"Карта · {n} Robux"
            brand = dict(slug=slug, name="Roblox Demo", region=region)
            self.vouchers.setdefault(slug, dict(brand=brand,skus=[]))["skus"].append(
                dict(sku_id=sku, name=name, price_usd=cost, in_stock=True, stock=5))
            self.registry["vouchers"].setdefault(slug, dict(region=region, brand_name=brand["name"],
                resale_verified=True, denominations={}))["denominations"][sku]=name
        # These limits are invented test fixtures, never defaults for the live price list.
        self.registry["ceilings"] = {
            **{s["sku_id"]: "1000000" for d in [*self.inventory.values(), *self.vouchers.values()]
               for s in d["skus"]},
            **{f"stars-{v}":"1000000" for v in self.registry["stars"]},
            **{f"premium-{v}":"1000000" for v in self.registry["premium"]}}
        with transaction(self.path) as db:
            db.execute("CREATE TABLE IF NOT EXISTS funds(id INTEGER PRIMARY KEY, usd TEXT)")
            db.execute("INSERT OR IGNORE INTO funds VALUES (1,'40.00')")
            db.execute("""CREATE TABLE IF NOT EXISTS issued(
                id TEXT PRIMARY KEY, digest TEXT, sku TEXT, usd TEXT, mode TEXT,
                created REAL, returned INTEGER DEFAULT 0)""")
            db.execute("CREATE TABLE IF NOT EXISTS refunds(charge TEXT PRIMARY KEY, uid INTEGER)")

    @staticmethod
    def _balance(db):
        return money(db.execute("SELECT usd FROM funds WHERE id=1").fetchone()[0])

    @staticmethod
    def _funds(db, usd):
        db.execute("UPDATE funds SET usd=? WHERE id=1", (format(usd, "f"),))

    def _cost(self, data):
        if "stars" in data:
            return money(self.stars["unit_price_usd"]) * data["stars"], "demo-stars"
        if "premium_months" in data:
            p = next(p for p in self.premium if p["months"] == data["premium_months"])
            return money(p["price_usd"]), "demo-premium"
        for detail in [*self.inventory.values(), *self.vouchers.values()]:
            for s in detail["skus"]:
                if s["sku_id"] == data["sku_id"] and s["in_stock"]:
                    return money(s["price_usd"]), data["sku_id"]
        raise Declined()

    def _submit(self, body):
        oid = body["order_id"]
        digest = hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()
        with transaction(self.path) as db:
            prev = db.execute("SELECT * FROM issued WHERE id=?", (oid,)).fetchone()
            if prev:
                if prev["digest"] != digest:
                    raise Uncertain()
            else:
                cost, sku = self._cost(body)
                cash = self._balance(db)
                if not self.active or cost > money(body["max_price"]) or cost > cash:
                    raise Declined()
                db.execute("INSERT INTO issued VALUES(?,?,?,?,?,?,0)",
                           (oid, digest, sku, str(cost), self.mode, time.time()))
                self._funds(db, cash - cost)
        if self.mode == "timeout":
            raise Uncertain()
        return self._status(oid)

    def _status(self, oid):
        with transaction(self.path) as db:
            row = db.execute("SELECT * FROM issued WHERE id=?", (oid,)).fetchone()
            if not row:
                raise Uncertain()
            age = time.time() - row["created"]
            mode = row["mode"]
            status, reason, returned = "fulfilling", None, row["returned"]
            if mode in ("refund", "pending"):
                reason = "fulfillment_failed"
                if (age >= 5 and mode == "refund") or returned:
                    status, reason = "failed", "fulfillment_failed_refunded"
                    if not returned:
                        self._funds(db, self._balance(db) + money(row["usd"]))
                        db.execute("UPDATE issued SET returned=1 WHERE id=?", (oid,))
                        returned = True
            elif age >= 4:
                status = "delivered"
            delivery = None
            if status == "delivered" and any(row["sku"] == s["sku_id"] for d in self.vouchers.values()
                                             for s in d["skus"]):
                delivery = {"artifact_kind":"voucher_code",
                            "artifact":{"code":"DEMO-NOT-VALID-" + hashlib.sha256(oid.encode()).hexdigest()[:10]}}
            return dict(order_id=oid, delivery=delivery, yupay_order_id="test-" + oid, sku_id=row["sku"],
                        status=status, price_usd=row["usd"], balance_usd=str(self._balance(db)),
                        failure_reason=reason, refunded_usd=row["usd"] if returned else "0.00")

    def __call__(self, method, route, data=None):
        path = route.removeprefix("/merchant/v2/")
        if method == "GET":
            if path == "me":
                with transaction(self.path) as db:
                    return dict(status="active" if self.active else "frozen",
                                balance_usd="0.00" if self.mode=="empty" else str(self._balance(db)), merchant_id="test", title="Demo")
            if path == "telegram":
                return dict(stars=self.stars, premium=self.premium)
            if path == "vouchers":
                return dict(brands=[d["brand"] for d in self.vouchers.values()])
            if path.startswith("vouchers/"):
                return self.vouchers[path.split("/")[1]]
            if path == "topups":
                return dict(brands=[d["brand"] for d in self.inventory.values()])
            if path.startswith("topups/"):
                return self.inventory[path.split("/")[1]]
            if path.startswith("orders/"):
                return self._status(path.split("/")[1])
        if method == "POST":
            if path in ("telegram/orders", "topups/orders", "vouchers/orders"):
                return self._submit(data)
            if path == "telegram/check-username" or path.endswith("/check"):
                v = data.get("username") or data["player_id"]
                if not self.valid or v.strip("0") == "" or "invalid" in v.lower():
                    return dict(status="invalid", name=None)
                return dict(status="valid", name=self.nick + " · " + v[-3:])
        raise Uncertain()

    def bot(self, method, params):
        # No outgoing calls. Simulate the Bot API once per Telegram charge.
        if method == "refundStarPayment":
            with transaction(self.path) as db:
                db.execute("INSERT OR IGNORE INTO refunds VALUES(?,?)",
                           (params["telegram_payment_charge_id"], params["user_id"]))
        else:
            require(method in ("sendMessage", "sendInvoice", "answerPreCheckoutQuery",
                               "answerCallbackQuery"))
        return True
