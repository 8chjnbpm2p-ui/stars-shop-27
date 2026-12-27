"""Join server-approved supplier IDs to the existing display catalogue. No CSV or JS execution."""
import hashlib
import json
from pathlib import Path
from .providers import require
from .catalog import money

ROOT = Path(__file__).resolve().parents[1]
DISPLAY = ROOT / 'retail/web/preview-data.js'


def display(path=DISPLAY):
    raw = path.read_text(encoding="utf-8").split("window.S27PreviewCatalogue=", 1)[1].strip()
    data = json.loads(raw.removesuffix(";"))
    require(set(data) == {"tg", "pubg", "ml", "gi", "rb"})
    items = {}
    for category, groups in data.items():
        for group, entries in groups.items():
            for row in entries:
                name, uzs = row["name"], row["previewUzs"]
                key = (category, group, name)
                require(key not in items and isinstance(name, str) and name
                        and type(uzs) is int and 0 < uzs <= 100_000_000)
                items[key] = uzs
    return items


def pin(registry, path=DISPLAY):
    """The signed-off file grants permissions and caps, never new storefront prices."""
    items = display(path)
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    require(registry.get("storefront_sha256") == digest, "Пересмотрите версию витрины.", 503)
    aliases = registry.get("storefront", {})
    require(isinstance(aliases, dict))
    selected, prices, caps, seen = {}, {}, {}, set()
    for sku, cap in registry["ceilings"].items():
        link = aliases.get(sku)
        if sku in {"stars-"+str(n) for n in registry.get("stars", [])}:
            link = ["tg", "Stars", sku.split("-")[1]+" Stars"]
        elif sku in {"premium-"+str(n) for n in registry.get("premium", [])}:
            link = ["tg", "Подписка", "Premium · "+sku.split("-")[1]+" мес."]
        if not link:
            continue
        require(isinstance(link, list) and len(link) == 3 and all(type(s) is str for s in link))
        key = tuple(link)
        require(key in items and key not in seen, "Проверьте соответствия товаров.", 503)
        if key[0] == "tg":
            require(sku.startswith(("stars-", "premium-")) and key[1] in ("Stars","Подписка"))
        seen.add(key)
        amount = items[key]
        if money(cap) < amount:
            continue
        configured = registry.get("retail_uzs", {}).get(sku, amount)
        if type(configured) is not int or amount != configured:
            continue
        selected[sku] = {"category":key[0], "group":key[1], "name":key[2], "uzs":amount}
        prices[sku], caps[sku] = amount, str(amount)
    require(prices, "Нет согласованных позиций витрины.", 503)
    return dict(registry, _display=selected, retail_uzs=prices, ceilings=caps)


def bind_offers(offers, registry):
    from dataclasses import replace
    if "_display" not in registry:
        return offers
    out = {}
    for sku, offer in offers.items():
        entry = registry["_display"].get(sku)
        if not entry or entry["category"] != offer.category:
            continue
        # The supplier title, brand, SKU and region were checked in catalogue().
        # Keep the supplier title on the order and additionally return the card identity.
        out[sku] = replace(offer, display=entry)
    return out


def inventory_report():
    gifts = json.loads((ROOT / "gifts/catalog.json").read_text("utf8"))["lots"]
    fragment = (ROOT / "gifts/fragment-data.js").read_text("utf8")
    market = json.loads(fragment.split("window.S27FragmentLots=", 1)[1].strip().removesuffix(";"))
    return dict(storefront_sha256=hashlib.sha256(DISPLAY.read_bytes()).hexdigest(),
                cards=len(display()), reference_gifts=len(gifts),
                collections=len(market["byCollection"]),
                snapshot_lots=sum(len(c["lots"]) for c in market["byCollection"].values()))


if __name__ == "__main__":
    print(json.dumps(inventory_report(), ensure_ascii=False))
