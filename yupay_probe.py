"""One-off read-only look at the YuPay catalogue (GET requests only, nothing is bought)."""
import json
import logging
import os
import re
import threading

from retail.providers import YuPay
from retail.yupay_transport import YuPayTransport

log = logging.getLogger(__name__)


def _run():
    try:
        api = YuPay(YuPayTransport(os.environ["YUPAY_API_KEY"], allow_orders=False))
        me = api.profile()
        log.warning("YPCAT me status=%s balance_usd=%s", me.get("status"), me.get("balance_usd"))
        log.warning("YPCAT telegram %s", json.dumps(api.telegram(), ensure_ascii=False))
        for kind, brands, detail in (("topups", api.brands(), api.topups), ("vouchers", api.vouchers(), api.vouchers)):
            for b in brands:
                if not re.search("pubg|mobile.?legends|mlbb|genshin|roblox",
                                 f"{b.get('slug')} {b.get('name')}", re.I):
                    continue
                log.warning("YPCAT %s brand=%s name=%s region=%s", kind, b.get("slug"), b.get("name"), b.get("region"))
                for s in detail(b["slug"])["skus"]:
                    fields = [[f.get(k) for k in ("key", "type", "pattern")] for f in s.get("fields") or []]
                    log.warning("YPCAT sku %s|%s|%s|%s|%s|%s", b.get("slug"), s.get("sku_id"), s.get("name"),
                                s.get("price_usd"), s.get("in_stock"), json.dumps(fields, ensure_ascii=False))
        log.warning("YPCAT done")
    except Exception as error:
        log.error("YPCAT failed (%s)", type(error).__name__)


def start():
    if os.getenv("YUPAY_API_KEY"):
        threading.Thread(target=_run, daemon=True).start()
