"""Credit balance top-ups from the card's UZCARD INFO e-mails.

Off until S27_MAIL_USER, S27_MAIL_PASSWORD and S27_MAIL_SENDER are all set. A transfer is credited only when
the mail is authenticated, the card matches the payment details, the amount equals exactly one open request
and the same bank operation was never used before. Everything else stays with the owner.
"""
from __future__ import annotations

import asyncio
import email
import hashlib
import html
import imaplib
import logging
import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from email import policy
from email.utils import parseaddr

from cart_routes import credit, money

logger = logging.getLogger(__name__)
TASHKENT = timezone(timedelta(hours=5))
INTERVAL = 20
LATE = timedelta(hours=2)  # how long after a request a transfer may still be matched
INCOMING = re.compile(
    r"Perevod na kartu:[^:]{0,80}?(\d{2}\.\d{2}\.\d{2}) (\d{2}:\d{2}),\s*karta \*+(\d{4})\.\s*"
    r"summa:\s*(\d+)\.00 UZS\s*balans:\s*(\d+\.\d{2}) UZS")


def settings():
    values = [os.getenv(k, "").strip() for k in ("S27_MAIL_USER", "S27_MAIL_PASSWORD", "S27_MAIL_SENDER")]
    return tuple(values) if all(values) else None


def unique_amount(conn, amount, now):
    """Add 1–99 sum so the transfer can be told apart from every other recent request."""
    since = (now - timedelta(hours=24)).strftime("%Y-%m-%dT%H:%M:%SZ")
    used = {int(r["amount"]) for r in conn.execute(
        "SELECT amount FROM deposits WHERE created_at>=? OR status IN ('waiting','review')", (since,)).fetchall()}
    free = [amount + n for n in range(1, 100) if amount + n not in used]
    return secrets.choice(free) if free else amount


def authentic(message, sender):
    """The From address must match and Gmail itself must have verified its domain."""
    if parseaddr(str(message.get("From", "")))[1].lower() != sender.lower():
        return False
    # Only the topmost header is added by the receiving server; lower ones can be forged.
    results = message.get_all("Authentication-Results") or [""]
    top = " ".join(str(results[0]).split()).lower()
    if not top.startswith("mx.google.com;"):
        return False
    full = sender.lower().rsplit("@", 1)[1]
    domain = re.escape(full)
    # A DKIM signature of the parent organisation (uzcard.uz for info.uzcard.uz) is also its own mail.
    signer = "(?:%s|%s)" % (domain, re.escape(".".join(full.split(".")[-2:])))
    end = r"(?![a-z0-9.-])"
    return any(re.search(p + (signer if kind == "dkim" else domain) + end, part) and part.strip().startswith(kind + "=pass")
               for part in top.split(";")[1:]
               for kind, p in (("dmarc", r"header\.from="), ("dkim", r"header\.(?:i=@|d=)"),
                               ("spf", r"smtp\.mailfrom=(?:[^ @;]+@)?")))


def transfers(message):
    """Incoming transfers named in the mail; the Uzbek and Russian copies count once."""
    text = ""
    for part in message.walk():
        if part.get_content_type() in ("text/plain", "text/html"):
            body = part.get_content()
            if part.get_content_type() == "text/html":
                body = html.unescape(re.sub(r"<[^>]+>", " ", body))
            text += " " + body
    found = {}
    for date, clock, card, amount, balance in INCOMING.findall(" ".join(text.split())):
        when = datetime.strptime(f"{date} {clock}", "%d.%m.%y %H:%M").replace(tzinfo=TASHKENT)
        key = "tx:" + hashlib.sha256(f"{date} {clock}|{card}|{amount}|{balance}".encode()).hexdigest()
        found[key] = {"key": key, "when": when, "card": card, "amount": int(amount)}
    return list(found.values())


def _time(value):
    return datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)


def _open(conn, now):
    since = (now - LATE - timedelta(minutes=10)).strftime("%Y-%m-%dT%H:%M:%SZ")
    return conn.execute("SELECT * FROM deposits WHERE status IN ('waiting','review','expired') AND created_at>=?",
                        (since,)).fetchall()


def has_open(db, now=None):
    with db() as conn:
        return bool(_open(conn, now or datetime.now(timezone.utc)))


def apply(db, transfer, now=None):
    """Credit the one request this transfer pays for. Returns that deposit row, or None."""
    now = now or datetime.now(timezone.utc)
    with db() as conn:
        conn.execute("BEGIN IMMEDIATE")
        if conn.execute("SELECT 1 AS x FROM deposit_settings WHERE key=?", (transfer["key"],)).fetchone():
            return None
        matches = []
        for row in _open(conn, now):
            made = _time(row["created_at"])
            cards = [re.sub(r"\D", "", c)[-4:] for c in re.findall(r"(?:\d[ -]?){16}", row["details"])]
            if (int(row["amount"]) == transfer["amount"] and transfer["card"] in cards
                    # The bank gives minutes only.
                    and made - timedelta(minutes=2) <= transfer["when"] <= made + LATE):
                matches.append(row)
        if len(matches) != 1:
            return None
        row = matches[0]
        changed = conn.execute(
            "UPDATE deposits SET status='credited', decided_at=?, actor_id=0 "
            "WHERE id=? AND status IN ('waiting','review','expired')",
            (now.strftime("%Y-%m-%dT%H:%M:%SZ"), row["id"])).rowcount
        if changed != 1:
            return None
        conn.execute("INSERT INTO deposit_settings(key,value) VALUES(?,?)", (transfer["key"], row["id"]))
        credit(conn, row["user_id"], row["amount"])
        return {"id": row["id"], "user_id": row["user_id"], "amount": int(row["amount"])}


def fetch(user, password, sender):
    """Recent mails from the bank, without changing their read state."""
    box = imaplib.IMAP4_SSL(os.getenv("S27_MAIL_HOST", "imap.gmail.com"), timeout=20)
    try:
        box.login(user, password)
        box.select("INBOX", readonly=True)
        since = (datetime.now(timezone.utc) - timedelta(days=1)).strftime("%d-%b-%Y")
        found = box.uid("search", None, "SINCE", since, "FROM", '"%s"' % sender.replace('"', ""))[1][0].split()
        messages = []
        for uid in found[-30:]:
            data = box.uid("fetch", uid, "(BODY.PEEK[])")[1]
            if data and isinstance(data[0], tuple):
                messages.append(email.message_from_bytes(data[0][1], policy=policy.default))
        return messages
    finally:
        try:
            box.logout()
        except Exception:
            pass


def check(db, sender, messages, warned, now=None):
    """Returns (credited deposits, amounts of new transfers whose mail failed verification)."""
    credited, suspicious = [], []
    for message in messages:
        try:
            found = transfers(message)
        except Exception as error:
            logger.warning("bank mail unreadable (%s)", type(error).__name__)
            continue
        ok = authentic(message, sender)
        for transfer in found:
            if not ok:
                if transfer["key"] not in warned:
                    warned.add(transfer["key"])
                    suspicious.append(transfer["amount"])
                continue
            deposit = apply(db, transfer, now)
            if deposit:
                credited.append(deposit)
    return credited, suspicious


def install(web_app, *, db, admin_id, get_telegram_app):
    async def tell(chat_id, text):
        try:
            await get_telegram_app().bot.send_message(chat_id=chat_id, text=text)
        except Exception:
            logger.exception("top-up message failed")

    async def forever():
        warned = set()
        while True:
            await asyncio.sleep(INTERVAL)
            try:
                if not await asyncio.to_thread(has_open, db):
                    continue
                user, password, sender = settings()
                messages = await asyncio.to_thread(fetch, user, password, sender)
                credited, suspicious = await asyncio.to_thread(check, db, sender, messages, warned)
                for d in credited:
                    await tell(d["user_id"], f"✅ Пополнение зачислено: {money(d['amount'])}.\nЗаявка: {d['id']}")
                    await tell(admin_id(), f"✅ Зачислено автоматически по письму банка: {money(d['amount'])}."
                                           f"\nЗаявка: {d['id']}")
                for amount in suspicious:
                    await tell(admin_id(), f"⚠️ Письмо о поступлении {money(amount)} не прошло проверку "
                                           "отправителя. Баланс не пополнен — проверьте в банке.")
            except Exception as error:
                # Never log mail content or credentials.
                logger.error("bank mail check failed (%s)", type(error).__name__)

    async def start(app):
        app["s27_mail_task"] = asyncio.get_running_loop().create_task(forever())

    logger.warning("auto top-up by bank mail: %s", "on" if settings() else "off")
    if settings() and hasattr(web_app, "on_startup"):
        web_app.on_startup.append(start)
