"""Durable PostgreSQL transitions, reconciliation and outbox. SQLite for tests only."""
import json
import re
import secrets
import time
from .catalog import D, catalogue, profile, money
from .providers import (Problem, Uncertain, Declined, YuPay, Stars, check_yupay,
                        check_telegram, require)
from .ledger import transaction

SCHEMA = """
CREATE TABLE IF NOT EXISTS orders(
 id TEXT PRIMARY KEY, uid INTEGER NOT NULL, attempt TEXT NOT NULL, created INTEGER,
 sku TEXT, name TEXT, category TEXT, fields TEXT, nick TEXT, version TEXT,
 cost TEXT, xtr INTEGER, proceeds TEXT, state TEXT, expires INTEGER, hold INTEGER DEFAULT 0,
 charge TEXT UNIQUE, intent TEXT, stage TEXT, supplier_id TEXT UNIQUE, charged TEXT,
 supplier_return TEXT, settled TEXT, note TEXT DEFAULT '', UNIQUE(uid,attempt)
);
CREATE TABLE IF NOT EXISTS events(
 source TEXT, delivery TEXT, PRIMARY KEY(source,delivery)
);
CREATE TABLE IF NOT EXISTS audit(
 seq INTEGER PRIMARY KEY, at INTEGER, oid TEXT, message TEXT
);
CREATE TABLE IF NOT EXISTS outbox(
 seq INTEGER PRIMARY KEY, oid TEXT, method TEXT, args TEXT, status TEXT DEFAULT 'queued'
);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS payments(
 charge TEXT PRIMARY KEY, oid TEXT, uid INTEGER, xtr INTEGER, state TEXT
);
CREATE INDEX IF NOT EXISTS list_by_owner ON orders(uid,created);
CREATE INDEX IF NOT EXISTS by_state ON orders(state);
"""
LABELS = {
    "WAIT_PAYMENT": "Ожидает оплаты", "PAID": "Оплачено", "WAIT_ADMIN": "Ожидает подтверждения",
    "PROCESSING": "В обработке", "DELIVERED": "Выполнено", "FAILED": "Ошибка",
    "CHECK_REFUND": "Проверяем возврат поставщика", "REFUNDING": "Возвращаем Stars",
    "REFUNDED": "Возвращено", "EXPIRED": "Нужно выбрать пакет заново"
}
CHANGED = "Предложение изменилось. Выберите пакет заново."
PENDING = ("PROCESSING", "CHECK_REFUND")


def now():
    return int(time.time())


def get(db, oid):
    row = db.execute("SELECT * FROM orders WHERE id=?", (oid,)).fetchone()
    require(row, "Заказ не найден.", 404)
    return row


def log(db, oid, text):
    db.execute("INSERT INTO audit(at,oid,message) VALUES(?,?,?)", (now(), oid, text))


def enqueue(db, oid, call):
    method, args = call
    db.execute("INSERT INTO outbox(oid,method,args) VALUES(?,?,?)",
               (oid, method, json.dumps(args, ensure_ascii=False)))


def mark(db, source, delivery):
    return db.execute("INSERT OR IGNORE INTO events VALUES(?,?)",
                      (source, delivery)).rowcount == 1


def change(db, oid, state, note=""):
    db.execute("UPDATE orders SET state=?,note=? WHERE id=?", (state, note, oid))
    log(db, oid, LABELS[state] + (" · " + note if note else ""))
    if state not in ("WAIT_PAYMENT", "PAID", "EXPIRED"):
        row = get(db, oid)
        enqueue(db, oid, Stars.message(row["uid"], f"№ {oid} · {row['name']}\n{LABELS[state]}"))


def held(db, exclude=""):
    # Precheckout commitments are soft holds. Hard reservations end when the debit is observed.
    rows = db.execute("""SELECT cost FROM orders WHERE id<>? AND
        (state='WAIT_ADMIN' OR (state='WAIT_PAYMENT' AND hold>?) OR
        (state='PROCESSING' AND charged IS NULL))""", (exclude, now()))
    # PostgreSQL's shared deposit includes reservations of the independent web shop.
    extra = db.wallet_holds() if hasattr(db, "wallet_holds") else D(0)
    return sum((D(row[0]) for row in rows), D(0)) + extra


def available_stock(db, quantities, exclude=""):
    if not quantities:
        return {}
    # Always called under the same lock as deposit reservation and checkout.
    used = db.wallet_quantities() if hasattr(db, "wallet_quantities") else {}
    for row in db.execute("""SELECT sku,count(*) AS qty FROM orders WHERE id<>? AND
            (state='WAIT_ADMIN' OR (state='WAIT_PAYMENT' AND hold>?) OR
            (state='PROCESSING' AND charged IS NULL)) GROUP BY sku""", (exclude, now())):
        used[row["sku"]] = used.get(row["sku"], 0) + row["qty"]
    return {sku:q-used.get(sku, 0) if type(q) is int else 0 for sku,q in quantities.items()}


def public(row, admin=False):
    data = {k: row[k] for k in ("id", "created", "name", "category", "xtr", "state", "note")}
    data["status"] = LABELS[row["state"]]
    if not admin:
        data.update(nick=row["nick"], fields=json.loads(row["fields"]))
    else:
        actual = None
        if row["state"] == "DELIVERED" and row["settled"] is not None:
            actual = str(D(row["settled"]) - D(row["charged"]))
        if row["state"] == "REFUNDED" and row["settled"] is not None:
            actual = str(D(row["settled"]) - D(row["charged"] or "0") + D(row["supplier_return"] or "0"))
        data.update(cost=row["cost"], charged=row["charged"], returned=row["supplier_return"],
                    paid=bool(row["charge"]), estimate=str(D(row["proceeds"])-D(row["cost"])),
                    actual=actual)
    return data


class Shop:
    def __init__(self, path, transport, approved, pricing, admin, threshold, tg_secret, yp_key, bot):
        self.path, self.api, self.approved, self.pricing = path, YuPay(transport), approved, pricing
        self.admin, self.threshold = admin, threshold
        self.tg_secret, self.yp_key, self.bot = tg_secret, yp_key, bot
        require(type(admin) is int and admin > 0 and tg_secret and yp_key)
        with transaction(path) as db:
            db.executescript(SCHEMA)
            # Never replay an ambiguous refund after a crash.
            db.execute("UPDATE outbox SET status='review' WHERE status='sending'")
            for r in db.execute("SELECT oid FROM outbox WHERE status='review'"):
                self.alert(db, r["oid"], "Проверьте незавершённую операцию бота")

    def alert(self, db, oid, text):
        if mark(db, "alert", oid + ":" + text):
            log(db, oid, text)
            enqueue(db, oid, Stars.message(self.admin, (f"№ {oid} · " if oid else "") + text))

    def guard(self, uid):
        require(type(uid) is int and uid == self.admin)

    def competitive(self, item):
        if "_display" in self.approved:
            from .production import reviewed
            if not reviewed(self.approved):
                return False
        cap = self.approved.get("ceilings", {}).get(item.id)
        if not cap:
            return False
        return self.pricing.price(item.cost) * self.pricing.buyer_uzs_per_xtr <= money(cap)

    def listing(self):
        with transaction(self.path) as db:
            cash = profile(self.api) - held(db)
            quantities = {}
            offers = catalogue(self.api, self.approved, quantities=quantities)
            stock = available_stock(db, quantities)
            return [item.public(self.pricing, cash) for item in offers.values()
                    if stock.get(item.id, 1)>0 and self.competitive(item)]

    def inspect(self, db, sku, version, fields, oid=""):
        quantities = {}
        item = catalogue(self.api, self.approved, quantities=quantities).get(sku)
        require(item and self.competitive(item) and
                available_stock(db, quantities, oid).get(sku, 1)>0, CHANGED, 409)
        offer = item.public(self.pricing, profile(self.api) - held(db, oid))
        require(offer["version"] == version, CHANGED, 409)
        require(offer["available"], "На депозите недостаточно средств. Покупка приостановлена.", 409)
        data = item.validate(fields)
        nick = self.api.check(item, data)
        return item, offer["xtr"], data, nick

    def quote(self, uid, sku, version, fields, attempt):
        require(type(uid) is int and uid > 0 and isinstance(attempt, str)
                and re.fullmatch("[a-f0-9]{32}", attempt), "Проверьте запрос.", 400)
        with transaction(self.path) as db:
            row = db.execute("SELECT * FROM orders WHERE uid=? AND attempt=?", (uid, attempt)).fetchone()
            if row:
                require((row["sku"], row["version"], json.loads(row["fields"])) ==
                        (sku, version, fields), "Заказ с таким номером уже создан.", 409)
                return public(row)
            item, xtr, data, nick = self.inspect(db, sku, version, fields)
            oid = "s27-" + secrets.token_hex(10)
            db.execute("""INSERT INTO orders(id,uid,attempt,created,sku,name,category,fields,nick,
                version,cost,xtr,proceeds,state,expires) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (oid, uid, attempt, now(), sku, item.name, item.category, json.dumps(data), nick,
                 version, str(item.cost), xtr, str(self.pricing.net(xtr)), "WAIT_PAYMENT", now()+600))
            change(db, oid, "WAIT_PAYMENT")
            return public(get(db, oid))

    def _fresh(self, db, row):
        item, xtr, fields, nick = self.inspect(db, row["sku"], row["version"],
                                               json.loads(row["fields"]), row["id"])
        require(nick == row["nick"] and D(row["cost"]) == item.cost and xtr == row["xtr"]
                and self.pricing.net(xtr) >= item.cost, CHANGED, 409)
        return self.api.purchase_intent(item, fields, row["id"])

    def invoice(self, uid, oid):
        with transaction(self.path) as db:
            row = get(db, oid)
            require(row["uid"] == uid)
            require(row["state"] == "WAIT_PAYMENT" and row["expires"] > now(), CHANGED, 409)
            self._fresh(db, row)
            if mark(db, "invoice", oid):
                enqueue(db, oid, Stars.invoice(row))
            return Stars.invoice(row)[1]

    def _precheck(self, db, q):
        oid = q["invoice_payload"]
        row = db.execute("SELECT * FROM orders WHERE id=?", (oid,)).fetchone()
        issued = db.execute("SELECT 1 FROM events WHERE source='invoice' AND delivery=?", (oid,)).fetchone()
        if not (issued and row and row["state"] == "WAIT_PAYMENT" and row["expires"] > now()
                and row["uid"] == q["from"]["id"] and row["hold"] <= now()
                and q["currency"] == "XTR" and type(q["total_amount"]) is int
                and q["total_amount"] == row["xtr"]):
            return False
        try:
            self._fresh(db, row)
        except (Problem, Uncertain):
            change(db, oid, "EXPIRED", CHANGED)
            return False
        db.execute("UPDATE orders SET hold=? WHERE id=?", (now()+600, oid))
        log(db, oid, "Проверка перед оплатой пройдена")
        return True

    def _payment(self, db, uid, p):
        amount, charge, oid = p["total_amount"], p["telegram_payment_charge_id"], p["invoice_payload"]
        require(p["currency"] == "XTR" and type(amount) is int and amount > 0
                and isinstance(charge, str) and 0 < len(charge) <= 512)
        row = get(db, oid)
        existing = db.execute("SELECT * FROM payments WHERE charge=?", (charge,)).fetchone()
        if existing:
            require((existing["uid"], existing["oid"], existing["xtr"]) == (uid, oid, amount))
            return
        db.execute("INSERT INTO payments VALUES(?,?,?,?,?)", (charge, oid, uid, amount, "received"))
        if not (row["uid"] == uid and row["state"] == "WAIT_PAYMENT" and row["xtr"] == amount
                and row["hold"] > now()):
            # A *new charge* on a spent invoice, wrong payer/amount or late payment.
            self.alert(db, oid, "Платёж вне заявки. Отдельный возврат XTR")
            self._refund(db, oid, uid, charge, extra=True)
            return
        db.execute("UPDATE orders SET charge=?,hold=0 WHERE id=?", (charge, oid))
        change(db, oid, "PAID")
        change(db, oid, "WAIT_ADMIN")
        enqueue(db, oid, Stars.message(self.admin,
            f"Оплачено · {amount} XTR\n{row['name']} · {row['cost']} USD\n№ {oid}", oid))

    def telegram(self, headers, raw):
        check_telegram(headers, self.tg_secret)
        update = json.loads(raw)
        if "callback_query" in update:
            self.guard(update["callback_query"]["from"]["id"])
        return self.accept_bot_update(update)

    def report_update_error(self):
        with transaction(self.path) as db:
            self.alert(db, "", "Требуется сверка события бота")

    def accept_bot_update(self, event):
        # Only after Telegram webhook authentication or via a trusted PTB Update.
        require(type(event["update_id"]) is int)
        if "pre_checkout_query" in event:
            require(str(event["pre_checkout_query"]["invoice_payload"]).startswith("s27-"))
        if "message" in event and "successful_payment" in event["message"]:
            require(str(event["message"]["successful_payment"]["invoice_payload"]).startswith("s27-"))
        with transaction(self.path) as db:
            if not mark(db, "telegram", str(event["update_id"])):
                return "duplicate"
            if "pre_checkout_query" in event:
                q = event["pre_checkout_query"]
                ok = self._precheck(db, q)
                enqueue(db, q["invoice_payload"], Stars.precheckout(q, ok))
                return ok
            if "callback_query" in event:
                q = event["callback_query"]
                uid = q["from"]["id"]
                self.guard(uid)
                action, oid = q["data"].split(":", 1)
                self._decide(db, oid, action)
                enqueue(db, oid, ("answerCallbackQuery", {"callback_query_id": q["id"]}))
            elif "message" in event:
                m = event["message"]
                if "successful_payment" in m:
                    self._payment(db, m["from"]["id"], m["successful_payment"])
                elif m.get("text") == "/paysupport":
                    enqueue(db, "", Stars.message(m["from"]["id"],
                        "Откройте «Поддержка» в Stars Shop и укажите номер заказа. Не присылайте пароли и коды."))
            return True

    def yupay(self, headers, raw):
        delivery, event = check_yupay(headers, raw, self.yp_key)
        body = json.loads(raw)
        with transaction(self.path) as db:
            if not mark(db, "yupay", delivery):
                return "duplicate"
            if event == "order.status_changed":
                oid = body["merchant_order_id"]
                row = get(db, oid)
                require(row["supplier_id"] in (None, body["order_id"]))
                if row["state"] in PENDING and row["stage"] == "sent":
                    self._poll(db, row)
            elif event == "balance.credited":
                self._balance(db)
        return True


    def _refund(self, db, oid, uid, charge, extra=False):
        if not mark(db, "refund", charge):
            return
        if not extra:
            change(db, oid, "REFUNDING")
        db.execute("UPDATE payments SET state='refunding' WHERE charge=?", (charge,))
        enqueue(db, oid, Stars.refund(uid, charge))

    def _cancel(self, db, row, reason):
        change(db, row["id"], "FAILED", reason)
        self.alert(db, row["id"], reason)
        self._refund(db, row["id"], row["uid"], row["charge"])

    def _decide(self, db, oid, action):
        require(action in ("approve", "reject"), "Неизвестная команда.", 400)
        row = get(db, oid)
        if row["state"] != "WAIT_ADMIN":
            return
        require(row["charge"])
        if action == "reject":
            log(db, oid, "Администратор отклонил заказ")
            self._refund(db, oid, row["uid"], row["charge"])
            return
        try:
            intent = self._fresh(db, row)
        except Problem as exc:
            if exc.code == 503:
                self.alert(db, oid, "Проверка поставщика недоступна")
                return
            self._cancel(db, row, str(exc))
            return
        log(db, oid, "Подтверждение администратора · резерв депозита")
        db.execute("UPDATE orders SET intent=?,stage='reserved' WHERE id=?", (json.dumps(intent), oid))
        change(db, oid, "PROCESSING")

    def decide(self, uid, oid, action):
        self.guard(uid)
        with transaction(self.path) as db:
            self._decide(db, oid, action)
            return public(get(db, oid), True)

    def _dispatch(self, oid):
        with transaction(self.path) as db:
            row = get(db, oid)
            if row["stage"] != "reserved" or row["state"] != "PROCESSING":
                return
            try:
                path, body = self._fresh(db, row)
                require([path, body] == json.loads(row["intent"]), CHANGED, 409)
            except Problem as exc:
                if exc.code == 503:
                    self.alert(db, oid, "Отправка приостановлена. Проверяем поставщика")
                    return
                self._cancel(db, row, str(exc))
                return
            # Commit BEFORE I/O. Even a crash here may lead ONLY to GET + manual investigation.
            db.execute("UPDATE orders SET stage='sent' WHERE id=?", (oid,))
            log(db, oid, "Передача поставщику")
        try:
            result = self.api.submit(path, body)
            require(result["order_id"] == oid)
        except Declined:
            with transaction(self.path) as db:
                row = get(db, oid)
                if row["state"] == "PROCESSING" and not row["charged"]:
                    self._cancel(db, row, "Поставщик отказал до списания")
            return
        except Exception:
            with transaction(self.path) as db:
                self.alert(db, oid, "Нет ответа на выдачу. Запрошен статус без повтора заказа")
        with transaction(self.path) as db:
            self._poll(db, get(db, oid))

    def _poll(self, db, row):
        if row["state"] not in PENDING or row["stage"] != "sent":
            return
        oid = row["id"]
        try:
            status = self.api.status(oid)
            charge, returned = money(status["price_usd"]), money(status["refunded_usd"])
            reason, state = status["failure_reason"], status["status"]
            pid = status["yupay_order_id"]
            require(status["order_id"] == oid and pid and row["supplier_id"] in (None, pid)
                    and (row["category"] == "tg" or row["sku"] == status["sku_id"])
                    and D(0) < charge <= D(row["cost"]) and D(0) <= returned <= charge
                    and (not row["charged"] or D(row["charged"]) == charge))
        except (Uncertain, KeyError, Problem, TypeError, ValueError):
            self.alert(db, oid, "Нет достоверного статуса. Нужна сверка с поставщиком")
            return
        db.execute("UPDATE orders SET supplier_id=?,charged=?,supplier_return=? WHERE id=?",
                   (pid, str(charge), str(returned), oid))
        if state == "delivered" and reason is None and returned == 0:
            if row["category"] == "rb":
                try:
                    self.api.codes(status)
                except (Problem, KeyError, TypeError):
                    self.alert(db, oid, "Код ещё недоступен. Продолжаем сверку")
                    return
            change(db, oid, "DELIVERED")
        elif (state == "failed" and reason in ("fulfillment_failed_refunded", "order_failed")
              and returned == charge):
            change(db, oid, "FAILED", "Поставщик вернул всю сумму")
            self.alert(db, oid, "Ошибка выдачи. Депозит восстановлен")
            self._refund(db, oid, row["uid"], row["charge"])
        elif state == "failed" or reason == "fulfillment_failed":
            self.alert(db, oid, "Ждём подтверждение возврата на депозит")
            if row["state"] != "CHECK_REFUND":
                change(db, oid, "CHECK_REFUND")
        elif reason or state not in ("paid", "fulfilling"):
            self.alert(db, oid, "Выдача задержана или статус неизвестен. Идёт проверка")

    def _balance(self, db):
        cash = profile(self.api)
        free = cash - held(db)
        prev = db.execute("SELECT value FROM settings WHERE key='low'").fetchone()
        low = free < self.threshold
        if low and (not prev or prev[0] == "0"):
            notice = "Низкий остаток депозита. Проверьте баланс вручную"
            enqueue(db, "", Stars.message(self.admin, notice))
            log(db, "", notice)
        db.execute("INSERT OR REPLACE INTO settings VALUES ('low',?)", (str(int(low)),))
        return cash, free

    def drain(self, *, checkout_only=False):
        for _ in range(100):
            with transaction(self.path) as db:
                job = db.execute("""SELECT * FROM outbox WHERE status='queued'
                    AND (?=0 OR method='answerPreCheckoutQuery')
                    ORDER BY (method='answerPreCheckoutQuery') DESC,seq LIMIT 1""",(int(checkout_only),)).fetchone()
                if not job:
                    return
                db.execute("UPDATE outbox SET status='sending' WHERE seq=?", (job["seq"],))
            args = json.loads(job["args"])
            try:
                ok = self.bot(job["method"], args) is True
            except Exception:
                ok = False
            with transaction(self.path) as db:
                db.execute("UPDATE outbox SET status=? WHERE seq=?",
                           ("done" if ok else "review", job["seq"]))
                if not ok:
                    self.alert(db, job["oid"], "Ответ бота не подтверждён. Нужна сверка")
                elif job["method"] == "refundStarPayment":
                    charge = args["telegram_payment_charge_id"]
                    db.execute("UPDATE payments SET state='refunded' WHERE charge=?", (charge,))
                    row = get(db, job["oid"])
                    if row["charge"] == charge and row["state"] == "REFUNDING":
                        change(db, row["id"], "REFUNDED")

    def tick(self):
        with transaction(self.path) as db:
            for row in db.execute("""SELECT id FROM orders WHERE state='WAIT_PAYMENT'
                                  AND expires<=? AND hold<=?""", (now(), now())).fetchall():
                change(db, row["id"], "EXPIRED")
            work = db.execute("""SELECT id,stage FROM orders
                              WHERE state IN ('PROCESSING','CHECK_REFUND')""").fetchall()
        for row in work:
            try:
                if row["stage"] == "reserved":
                    self._dispatch(row["id"])
                else:
                    with transaction(self.path) as db:
                        self._poll(db, get(db, row["id"]))
            except Exception:
                with transaction(self.path) as db:
                    self.alert(db, row["id"], "Ошибка сверки. Повторим проверку статуса")
        with transaction(self.path) as db:
            try:
                self._balance(db)
            except (Problem, Uncertain):
                self.alert(db, "", "Проверка баланса недоступна")
        self.drain()

    def orders(self, uid):
        with transaction(self.path) as db:
            return [public(r) for r in db.execute(
                "SELECT * FROM orders WHERE uid=? ORDER BY rowid DESC", (uid,))]

    def reveal(self, uid, oid):
        # A bearer code is never persisted in orders, outbox, public history or audit.
        with transaction(self.path) as db:
            row = get(db, oid)
            require(row["uid"] == uid and row["charge"] and row["category"] == "rb"
                    and row["state"] == "DELIVERED")
            payment = db.execute("SELECT uid,state FROM payments WHERE charge=?",
                                 (row["charge"],)).fetchone()
            require(payment and payment["uid"] == uid and payment["state"] == "received")
            s = self.api.status(oid)
            require(s["order_id"] == oid and s["yupay_order_id"] == row["supplier_id"]
                    and s["sku_id"] == row["sku"] and money(s["refunded_usd"]) == 0
                    and money(s["price_usd"]) == D(row["charged"]))
            codes = self.api.codes(s)
            log(db, oid, "Покупатель открыл ваучер")
            return {"codes": codes}

    def dashboard(self, uid):
        self.guard(uid)
        with transaction(self.path) as db:
            try:
                cash, free = self._balance(db)
            except (Problem, Uncertain):
                cash = free = None
            orders = [public(r, True) for r in db.execute("SELECT * FROM orders ORDER BY rowid DESC")]
            audit = [dict(r) for r in db.execute("SELECT * FROM audit ORDER BY seq DESC LIMIT 250")]
            income, refunds = db.execute("""SELECT coalesce(sum(xtr),0),
                coalesce(sum(CASE WHEN state='refunded' THEN xtr ELSE 0 END),0) FROM payments""").fetchone()
            return dict(balance=str(cash) if cash is not None else None,
                        free=str(free) if free is not None else None,
                        low=free is None or free < self.threshold,
                        income=income, refunds=refunds, orders=orders, audit=audit)
