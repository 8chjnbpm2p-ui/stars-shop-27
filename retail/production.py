"""Explicit production wiring. This module never starts a bot, reads a secret or sends on import.

The deployment owner must separately approve reseller rights, local merchant eligibility
and the Telegram payment flow before enabling a live runtime. The default is off.
"""
import json
from datetime import datetime, timezone
from pathlib import Path
from .audit import rates
from .catalog import money
from .storefront import pin
from .engine import Shop
from .integration import Runtime, TelegramTransport
from .ledger import PostgresLedger
from .providers import require, Problem
from .yupay_transport import YuPayTransport

RATE_FIELDS = {
    "xtr": ("XTR_REWARD_USD", "PAYMENT_FEE", "FIXED_FEE_USD", "WITHDRAWAL_FEE",
            "DEPOSIT_UZS_PER_USD", "PAYOUT_UZS_PER_USD", "BUYER_UZS_PER_XTR", "TARGET_MARGIN"),
    "uzs": ("DEPOSIT_UZS_PER_USD", "S27_UZS_FEE", "S27_UZS_FIXED_FEE", "TARGET_MARGIN"),
}


def verify_terms(registry, env, channel):
    """Fail closed on missing, expired or different merchant terms, even on a zero fee."""
    msg = "Проверьте согласование способа оплаты, комиссий и курса."
    permit = {"xtr": "telegram_xtr_allowed", "uzs": "standalone_uzs_allowed"}
    require(channel in permit and reviewed(registry) and registry.get(permit[channel]) is True, msg, 503)
    terms = registry.get("payment_terms")
    require(isinstance(terms, dict) and isinstance(terms.get(channel), dict), msg, 503)
    for key in RATE_FIELDS[channel]:
        authorised, actual = terms[channel].get(key), env.get(key)
        require(isinstance(authorised, str) and isinstance(actual, str) and
                money(authorised) == money(actual), msg, 503)


def reviewed(registry, now=None):
    now = now or datetime.now(timezone.utc)
    try:
        until = datetime.fromisoformat(registry["valid_until"])
        return bool(until.tzinfo and until > now and
            all(registry[k] is True for k in ("authorized","reviewed_for_region_and_age","payment_allowed")) and
            isinstance(registry["ceilings"],dict) and registry["ceilings"])
    except (KeyError,TypeError,ValueError):
        return False

def inspect_config(env):
    """No secret values are returned. Fail closed if user opted in with incomplete config."""
    if env.get("S27_LIVE_ENABLED") != "1":
        return None
    needed = ("S27_DATABASE_URL","YUPAY_API_KEY","BOT_TOKEN","S27_ADMIN_USER_ID",
            "S27_TELEGRAM_WEBHOOK_SECRET","S27_LOW_DEPOSIT_USD","S27_REVIEWED_CATALOG",
            "XTR_REWARD_USD","PAYMENT_FEE","FIXED_FEE_USD","TARGET_MARGIN","WITHDRAWAL_FEE",
            "DEPOSIT_UZS_PER_USD","PAYOUT_UZS_PER_USD","BUYER_UZS_PER_XTR")
    require(all(env.get(k) for k in needed),"Реальный магазин не настроен.",503)
    try:
        registry = json.loads(Path(env["S27_REVIEWED_CATALOG"]).read_text("utf-8"))
        require(reviewed(registry), "Нет действующего согласования каталога и оплаты.",503)
        verify_terms(registry, env, "xtr")
        registry=pin(registry)
        pricing=rates(env)
        pricing.price(money("1.00"))  # validates every required rate; no network
        ledger=PostgresLedger(env["S27_DATABASE_URL"])
        admin=int(env["S27_ADMIN_USER_ID"])
        require(admin>0 and int(env["ADMIN_CHAT_ID"])==admin)
        return registry, pricing, ledger, admin, money(env["S27_LOW_DEPOSIT_USD"])
    except Problem:
        raise
    except Exception:
        raise Problem("Настройки запуска не прошли проверку.",503) from None

def build_runtime(env, bot, loop):
    cfg=inspect_config(env)
    if cfg is None:return None
    approved,pricing,ledger,admin,threshold=cfg
    transport=YuPayTransport(env["YUPAY_API_KEY"],allow_orders=True)
    def checked(method,route,data=None):
        # Renewed catalogue/merchant approval is required for new debits even after startup.
        if method=="POST" and route.endswith("/orders"):
            require(reviewed(approved),"Согласование поставщика истекло. Выдача приостановлена.",503)
        return transport(method,route,data)
    shop=Shop(ledger,checked,approved,pricing,admin,threshold,
              env["S27_TELEGRAM_WEBHOOK_SECRET"],env["YUPAY_API_KEY"],TelegramTransport(bot,loop))
    return Runtime(shop,env["BOT_TOKEN"])
