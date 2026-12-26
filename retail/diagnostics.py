"""Opt-in, server-only connectivity verification; never buys or accepts payments."""
import logging
from uuid import uuid4
from .ledger import PostgresLedger
from .providers import YuPay
from .yupay_transport import YuPayTransport

_log = logging.getLogger(__name__)

class _RollbackCheck(Exception):
    pass

def database_check(dsn, ledger_cls=PostgresLedger):
    # A disposable event is inserted and then rolled back, not a customer order.
    ledger = ledger_cls(dsn)
    ref = "preflight-" + uuid4().hex
    try:
        with ledger.transaction() as db:
            db.executescript("")
            db.execute("INSERT OR IGNORE INTO events VALUES(?,?)", ("preflight", ref))
            row = db.execute("SELECT 1 FROM events WHERE source=? AND delivery=?",
                             ("preflight", ref)).fetchone()
            if row is None:
                return False
            raise _RollbackCheck()
    except _RollbackCheck:
        with ledger.transaction() as db:
            return db.execute("SELECT 1 FROM events WHERE source=? AND delivery=?",
                              ("preflight", ref)).fetchone() is None

def provider_check(key, transport_cls=YuPayTransport):
    api = YuPay(transport_cls(key, allow_orders=False))
    profile = api.profile()
    telegram = api.telegram()
    brands = api.brands()
    vouchers = api.vouchers()
    return (profile.get("status") == "active"
            and isinstance(telegram.get("premium"), list)
            and isinstance(telegram.get("stars"), dict)
            and isinstance(brands, list) and isinstance(vouchers, list))

def run_preflight(env, *, db_check=database_check, yu_check=provider_check):
    # Explicitly disabled whenever live processing is active.
    if env.get("S27_PREFLIGHT") != "1" or env.get("S27_LIVE_ENABLED") == "1":
        return None
    result = {}
    for name, secret, check in (
        ("database", "S27_DATABASE_URL", db_check),
        ("yupay", "YUPAY_API_KEY", yu_check),
    ):
        try:
            result[name] = "ok" if env.get(secret) and check(env[secret]) else "failed"
        except Exception:
            result[name] = "failed"
        # Never log connection strings, keys, exception text, balances or provider bodies.
        _log.info("S27_PREFLIGHT %s=%s", name, result[name])
    return result
