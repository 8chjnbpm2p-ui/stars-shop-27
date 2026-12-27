"""Explicitly reviewed SKU/recipient mappings. New or changed schemas stay hidden."""
import hashlib
import json
import re
from dataclasses import dataclass, asdict
from decimal import Decimal as D, ROUND_CEILING
from uuid import UUID
from .providers import require, Problem

CATEGORIES = ("tg", "pubg", "ml", "gi", "rb")
USER = r"^@?[A-Za-z][A-Za-z0-9_]{4,31}$"


def money(s):
    require(isinstance(s, str) and re.fullmatch(r"[0-9]{1,10}(?:\.[0-9]{1,12})?", s),
            "Неверная сумма у поставщика.", 503)
    return D(s)


@dataclass(frozen=True)
class Pricing:
    usd_per_star: D
    fee: D
    fixed_usd: D
    margin: D = D("0.08")
    withdrawal: D = D("0")
    # Required even if two currencies are quoted in USD. The deposit can have a spread.
    deposit_uzs_per_usd: D = D("0")
    payout_uzs_per_usd: D = D("0")
    buyer_uzs_per_xtr: D = D("0")

    def gross(self, xtr):
        return self.usd_per_star * xtr * self.payout_uzs_per_usd / self.deposit_uzs_per_usd

    def net(self, xtr):
        return self.gross(xtr) * (1 - self.fee) * (1 - self.withdrawal) - self.fixed_usd

    def price(self, cost):
        retain = (1 - self.fee) * (1 - self.withdrawal) - self.margin
        require(self.usd_per_star.is_finite() and self.usd_per_star > 0 and
                0 <= self.fee < 1 and 0 <= self.withdrawal < 1 and self.fixed_usd >= 0
                and self.deposit_uzs_per_usd > 0 and self.payout_uzs_per_usd > 0
                and self.buyer_uzs_per_xtr > 0 and self.margin >= D("0.08")
                and retain > 0 and cost > 0, "Для расчёта недостаточно данных.", 503)
        raw = (cost + self.fixed_usd) / (self.gross(1) * retain)
        xtr = int(raw.to_integral_value(rounding=ROUND_CEILING))
        require(0 < xtr <= 2**31-1 and self.net(xtr) - cost >= self.gross(xtr)*self.margin,
                "Недоступная цена.", 503)
        return xtr


@dataclass(frozen=True)
class Offer:
    id: str
    name: str
    category: str
    group: str
    cost: D
    fields: list
    brand: str = ""
    kind: str = ""
    units: int = 0
    region: str = ""
    display: dict | None = None

    def public(self, pricing, balance):
        xtr = pricing.price(self.cost)
        # Detect changes even when two different USD prices round to the same XTR.
        fingerprint = json.dumps([asdict(self), xtr, str(pricing.net(xtr))],
                                 sort_keys=True, default=str).encode()
        return dict(id=self.id, name=self.name, category=self.category, group=self.group,
                    fields=[{k: f[k] for k in ("key", "label", "type", "options")}
                            for f in self.fields],
                    version=hashlib.sha256(fingerprint).hexdigest(), xtr=xtr,
                    available=balance >= self.cost, display=self.display)

    def validate(self, supplied):
        msg = "Проверьте данные получателя."
        require(type(supplied) is dict and set(supplied) == {f["key"] for f in self.fields}, msg, 422)
        clean = {}
        for f in self.fields:
            v = supplied[f["key"]]
            require(isinstance(v, str) and 0 < len(v) <= 64 and v.isprintable()
                    and v == v.strip() and re.fullmatch(f["pattern"], v, re.ASCII)
                    and (not f["options"] or v in f["options"]), msg, 422)
            clean[f["key"]] = v
        return clean


def approved_fields(raw, rules, category):
    """Use only reviewed, bounded regexes and exact public identifier fields.
    A registry entry is keyed by SKU, never by substring matching a product name."""
    count = 1 if category == "pubg" else 2
    roles = ["player_id", "server_id"][:count]
    if not isinstance(raw, list) or len(raw) != count or len(rules) != count:
        return []
    by_key = {f["key"]: f for f in raw}
    result = []
    for role, rule in zip(roles, rules):
        key, typ, pattern, label, choices = rule
        f = by_key.get(key)
        if (not f or not re.fullmatch(r"[a-zA-Z][a-zA-Z0-9_]{0,40}", key)
                or re.search("pass|token|secret|email|auth|otp|code|login|phone", key, re.I)
                or typ not in ("number", "text") or typ != f["type"] or f["required"] is not True
                or f.get("pattern") != pattern or not (pattern or choices)):
            return []
        result.append(dict(key=key, role=role, label=label, type=typ,
                           pattern=pattern or r".{1,64}", options=choices))
    return result if len({f["key"] for f in result}) == count else []


def catalogue(api, approved, *, quantities=None):
    """No approval = no listings. Only available denominations from GET responses."""
    offers = {}
    if approved.get("stars") or approved.get("premium"):
        tg = api.telegram()
        ident = [dict(key="username", type="text", label="Username в Telegram",
                      pattern=USER, options=[])]
        stars = tg.get("stars")
        if stars and stars["available"] is True:
            for n in approved.get("stars", []):
                if stars["min"] <= n <= stars["max"]:
                    sku = "stars-" + str(n)
                    offers[sku] = Offer(sku, f"{n} Stars", "tg", "Stars",
                                        (money(stars["unit_price_usd"]) * n).quantize(D("0.01"), rounding=ROUND_CEILING),
                                        ident, kind="stars", units=n)
        for p in tg["premium"]:
            n = p["months"]
            if n in approved.get("premium", []) and p["available"] is True:
                sku = "premium-" + str(n)
                offers[sku] = Offer(sku, f"Premium · {n} мес.", "tg", "Premium",
                                    money(p["price_usd"]), ident, kind="premium_months", units=n)
    if approved.get("brands"):
        for b in api.brands():
            slug = b["slug"]
            rules = approved["brands"].get(slug)
            if not rules or b.get("region") != rules["region"]:
                continue
            cat = rules["category"]
            if cat not in CATEGORIES[1:4]:
                continue
            detail = api.topups(slug)
            if detail["brand"]["slug"] != slug or detail["brand"].get("region") != rules["region"]:
                continue
            for s in detail["skus"]:
                sku = s["sku_id"]
                rule = rules["skus"].get(sku)
                if (not rule or rule["name"] != s["name"] or not s["name"].strip()
                        or s["in_stock"] is not True or (s.get("stock") is not None and s["stock"] <= 0)):
                    continue
                fields = approved_fields(s.get("fields"), rule["fields"], cat)
                if fields and str(UUID(sku)) == sku and sku not in offers:
                    if quantities is not None and s.get("stock") is not None:
                        quantities[sku] = s["stock"]
                    offers[sku] = Offer(sku, s["name"], cat, rule["group"], money(s["price_usd"]),
                                        fields, brand=slug)
    if approved.get("vouchers"):
        for b in api.vouchers():
            slug = b["slug"]
            rule = approved["vouchers"].get(slug)
            if not rule or rule.get("resale_verified") is not True or not rule.get("region"):
                continue
            region = rule["region"]
            if b.get("region") != region or b["name"] != rule["brand_name"]:
                continue
            detail = api.vouchers(slug)
            brand = detail["brand"]
            if (brand["slug"], brand.get("region"), brand["name"]) != (slug, region, b["name"]):
                continue
            for s in detail["skus"]:
                sku = s["sku_id"]
                # Both face value and currency/units are part of the exact reviewed SKU name.
                if (not s["name"] or rule["denominations"].get(sku) != s["name"]
                        or s.get("fields") or s["in_stock"] is not True
                        or (s.get("stock") is not None and s["stock"] <= 0)
                        or sku in offers or str(UUID(sku)) != sku):
                    continue
                fields = [dict(key="region", label="Регион карты", type="text",
                               options=[region], pattern=r".{1,64}")]
                if quantities is not None and s.get("stock") is not None:
                    quantities[sku] = s["stock"]
                offers[sku] = Offer(sku, s["name"], "rb", region, money(s["price_usd"]),
                                    fields, brand=slug, kind="voucher", region=region)
    # The OpenAPI max_price contract allows at most two significant fractional digits.
    from .storefront import bind_offers
    valid = {sku:o for sku,o in offers.items() if o.cost > 0 and o.cost == o.cost.quantize(D("0.01"))}
    return bind_offers(valid, approved)


def profile(api):
    p = api.profile()
    if p["status"] != "active":
        raise Problem("Продажи приостановлены поставщиком.", 503)
    return money(p["balance_usd"])
