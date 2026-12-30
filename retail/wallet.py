"""UZS orders in the standalone storefront. No payment amounts from the browser at checkout."""
import hashlib
import json
import re
import secrets
from collections import Counter
from decimal import Decimal as D, ROUND_CEILING
from .catalog import catalogue, profile, money
from .engine import held, mark, available_stock
from .providers import Problem, Declined, YuPay, check_yupay, require

CHANGED = "Предложение изменилось. Проверьте корзину заново."
DEPOSIT = "Недостаточно средств на депозите поставщика. Продажа приостановлена."
CHECK = "Проверяем выдачу у поставщика. Повторный заказ не нужен."


def token():
    return secrets.token_hex(16)


def ceil(v):
    return int(v.to_integral_value(rounding=ROUND_CEILING))


def audit(db, action, ref, uid=None):
    db.execute("INSERT INTO w_audit(actor,action,ref) VALUES(?,?,?)", (uid, action, ref))


def balance(db, uid):
    return int(db.execute("SELECT coalesce(sum(amount),0) FROM w_entries WHERE uid=?", (uid,)).fetchone()[0])


def notice(db, key, uid, body, topup=None):
    db.execute("""INSERT INTO w_notices(id,uid,body,topup) VALUES(?,?,?,?)
                  ON CONFLICT(id) DO NOTHING""", (key, uid, body, topup))


def tr(db, uid, ru, uz):
    row = db.execute("SELECT lang FROM w_customers WHERE uid=?", (uid,)).fetchone()
    return uz if row and row[0] == "uz" else ru


def load_cart(db, uid):
    return db.execute("""SELECT rev,items,updated>now()-interval '5 minutes' AS fresh
                         FROM w_carts WHERE uid=? FOR UPDATE""", (uid,)).fetchone()


def store_cart(db, uid, items):
    rev = token()
    db.execute("""UPDATE w_carts SET rev=?,items=?::jsonb,updated=now() WHERE uid=?""",
               (rev, json.dumps(items, ensure_ascii=False), uid))
    return rev


def registered(db, uid, lang):
    require(type(uid) is int and 0 < uid < 2**53 and lang in ("ru", "uz"))
    db.execute("""INSERT INTO w_customers(uid,lang) VALUES(?,?)
                  ON CONFLICT(uid) DO UPDATE SET lang=excluded.lang""", (uid, lang))
    db.execute("INSERT INTO w_carts(uid,rev,items) VALUES(?,?,'[]') ON CONFLICT(uid) DO NOTHING", (uid, token()))


def summary(db, uid):
    cart = load_cart(db, uid)
    require(cart, "Войдите в магазин.", 401)
    return dict(balance=balance(db, uid), cart=cart, uid=uid)


def admin_snapshot(tx, page=0):
    """Owner-only callers supply authenticated access; never reads supplier credentials."""
    require(type(page) is int and 0 <= page <= 100000,"Проверьте страницу.",400)
    with tx() as db:
        out={"more":False}
        queries={
            "requests":"""SELECT id,uid,amount,bank_ref,bank_ref AS reference,state,created FROM w_topups
                        ORDER BY (state='pending') DESC,created DESC,id""",
            "clients":"""SELECT c.uid,coalesce(sum(e.amount),0)::bigint AS balance FROM w_customers c
                        LEFT JOIN w_entries e ON e.uid=c.uid GROUP BY c.uid ORDER BY c.created DESC,c.uid""",
            "orders":"""SELECT id,uid,item->>'name' AS name,state,price,updated AS created
                        FROM w_lines ORDER BY updated DESC,id""",
            "log":"SELECT actor,ref,action,created FROM w_audit ORDER BY seq DESC",
        }
        for key,query in queries.items():
            rows=db.execute(query+" LIMIT 21 OFFSET ?",(20*page,)).fetchall()
            out["more"] |= len(rows)>20
            out[key]=[dict(r,created=r["created"].isoformat()) if "created" in r else dict(r) for r in rows[:20]]
        out["net"]=int(db.execute("SELECT coalesce(sum(amount),0) FROM w_entries").fetchone()[0])
        return out


class Wallet:
    def __init__(self, ledger, transport, reviewed, owner, rate, margin, fee, fixed, *, low, permitted):
        require(type(owner) is int and 0 < owner < 2**53)
        require(0 < rate < 10**9 and 0 <= fee < 1 and 0 <= margin < 1-fee
                and 0 <= fixed <= 10**8 and low >= 0 and rate == rate.quantize(D(".0000000001")))
        self.tx = ledger.transaction
        self.api = YuPay(transport)
        self.owner, self.registry, self.permitted = owner, reviewed, permitted
        self.rate, self.margin, self.fee, self.fixed, self.low = rate, margin, fee, fixed, low

    def guard(self, actor):
        require(type(actor) is int and actor == self.owner)

    def account(self, uid, lang="ru"):
        with self.tx() as db:
            registered(db, uid, lang)
            return summary(db, uid)

    def request(self, uid, amount, reference, attempt):
        require(self.permitted(), "Пополнение временно отключено.", 503)
        require(type(amount) is int and 1000 <= amount <= 100_000_000
                and isinstance(attempt, str) and re.fullmatch("[a-f0-9]{32}", attempt)
                and isinstance(reference, str) and re.fullmatch(r"[a-zA-Z0-9-]{6,64}", reference),
                "Проверьте сумму и номер операции.", 422)
        ref = reference.upper().replace("-", "")
        require(len(ref) >= 6 and not re.fullmatch(r"[0-9]{13,19}", ref),
                "Нужен номер операции, не номер карты.", 422)
        with self.tx() as db:
            old = db.execute("SELECT * FROM w_topups WHERE uid=? AND attempt=?", (uid, attempt)).fetchone()
            if old:
                require(old["amount"] == amount and old["bank_ref"] == ref, CHANGED, 409)
                return {"id":old["id"],"state":old["state"]}
            require(not db.execute("""SELECT 1 FROM w_topups WHERE bank_ref=? AND
                (state='credited' OR (state='pending' AND uid=?))""", (ref, uid)).fetchone(),
                "Операция уже на проверке или учтена.", 409)
            require(db.execute("""SELECT count(*) FROM w_topups WHERE uid=?
                       AND (state='pending' OR created>now()-interval '1 hour')""", (uid,)).fetchone()[0] < 5,
                    "Слишком много заявок. Дождитесь проверки.", 429)
            tid = "M" + secrets.token_hex(7).upper()
            db.execute("INSERT INTO w_topups(id,uid,attempt,amount,bank_ref) VALUES(?,?,?,?,?)",
                       (tid, uid, attempt, amount, ref))
            audit(db, "requested", tid, uid)
            notice(db, "topup:"+tid, self.owner, self.ticket(tid, uid, amount, ref), tid)
            return {"id":tid,"state":"pending"}

    @staticmethod
    def ticket(tid, uid, amount, ref):
        return (f"Пополнение № {tid}\nКлиент {uid}\n{amount:,} UZS\nОперация {ref}\n"
                "Сверьте фактическое поступление, номер и сумму в банке. Скриншот не подтверждает оплату.")

    def decide(self, actor, tid, accept, *, expected_amount=None, expected_reference=None):
        self.guard(actor)
        require(type(accept) is bool)
        require((expected_amount is None and expected_reference is None) or
                (type(expected_amount) is int and isinstance(expected_reference,str)
                 and re.fullmatch(r"[A-Z0-9]{6,64}",expected_reference)),
                "Сверьте сумму и номер банковской операции.",422)
        with self.tx() as db:
            row = db.execute("SELECT * FROM w_topups WHERE id=? FOR UPDATE", (tid,)).fetchone()
            require(row, "Заявка не найдена.", 404)
            if expected_amount is not None:
                require(row["amount"]==expected_amount and row["bank_ref"]==expected_reference,
                        "Сумма или номер операции не совпадают.",409)
            if row["state"] != "pending":
                return row["state"]
            uid, amount = row["uid"], row["amount"]
            state = "credited" if accept else "rejected"
            if accept:
                require(not db.execute("SELECT 1 FROM w_topups WHERE bank_ref=? AND state='credited'",
                                      (row["bank_ref"],)).fetchone(), "Операция уже зачислена. Отклоните дубликат.", 409)
            db.execute("UPDATE w_topups SET state=?,decided=now(),actor=? WHERE id=?", (state, actor, tid))
            if accept:
                db.execute("INSERT INTO w_entries(uid,kind,ref,amount) VALUES(?,'topup',?,?)", (uid, tid, amount))
            audit(db, state, tid, actor)
            result = (tr(db, uid, "Зачислено", "Hisobga tushdi") if accept
                      else tr(db, uid, "Заявка отклонена", "So‘rov rad etildi"))
            notice(db, "decided:"+tid, uid, f"№ {tid} · {result} · {amount:,} UZS")
            return state

    def offers(self, quantities=None):
        require(self.permitted(), "Покупки временно отключены.", 503)
        items = {}
        for sku, offer in catalogue(self.api, self.registry, quantities=quantities).items():
            # The approved UZS sale price is pinned. Never raise a published price silently.
            price = self.registry.get("retail_uzs", {}).get(sku)
            if type(price) is not int or not 0 < price <= 100_000_000:
                continue
            cap = self.registry.get("ceilings", {}).get(sku)
            if not cap or price > money(cap):
                continue
            fees = ceil(price * self.fee + self.fixed)
            if price - fees - ceil(offer.cost * self.rate) < max(1, ceil(price * self.margin)):
                continue
            fingerprint = json.dumps([vars(offer), price, fees, self.rate], default=str, sort_keys=True)
            items[sku] = (offer, dict(sku=sku, name=offer.name, category=offer.category, group=offer.group,
                display=offer.display, price=price, version=hashlib.sha256(fingerprint.encode()).hexdigest(),
                fields=[{k:f[k] for k in ("key","label","type","options")} for f in offer.fields]), fees)
        return items

    def free(self, db):
        # Protected by the same transaction advisory lock as retail.engine's XTR holds.
        return profile(self.api) - held(db)

    remaining = staticmethod(available_stock)

    def listing(self):
        quantities = {}
        offers = self.offers(quantities)
        with self.tx() as db:
            free = self.free(db)
            stock = self.remaining(db, quantities)
        return [dict(item, available=free >= offer.cost and stock.get(offer.id,1)>0)
                for offer, item, _ in offers.values()]

    def validated(self, offers, sku, fields, version=None):
        require(isinstance(sku,str) and sku in offers, CHANGED, 409)
        offer, meta, fees = offers[sku]
        require(version is None or version == meta["version"], CHANGED, 409)
        fields = offer.validate(fields)
        nick = self.api.check(offer, fields)
        return (dict(sku=sku, name=offer.name, category=offer.category, price=meta["price"],
                     version=meta["version"], fields=fields, nick=nick), offer, fees)

    def edit(self, uid, rev, action, *, index=None, sku=None, fields=None, version=None):
        require(action in ("add","remove","refresh"), "Проверьте действие.", 422)
        with self.tx() as db:
            cart = load_cart(db, uid)
            require(cart and cart["rev"] == rev, CHANGED, 409)
            items = cart["items"]
        if action == "remove":
            require(type(index) is int and 0 <= index < len(items))
            items.pop(index)
        else:
            offers = self.offers()
            if action == "add":
                require(len(items) < 20 and isinstance(version,str), "Проверьте корзину.", 422)
                item, offer, _ = self.validated(offers, sku, fields, version)
                items.append(item)
            else:
                items = [self.validated(offers, x["sku"], x["fields"])[0] for x in items]
        with self.tx() as db:
            require(load_cart(db, uid)["rev"] == rev, CHANGED, 409)
            if action == "add":
                require(self.free(db) >= offer.cost, DEPOSIT, 409)
            store_cart(db, uid, items)
            return summary(db, uid)

    def checkout(self, uid, rev):
        require(isinstance(rev,str) and re.fullmatch("[a-f0-9]{32}",rev))
        with self.tx() as db:
            if db.execute("SELECT 1 FROM w_sales WHERE id=? AND uid=?", (rev,uid)).fetchone():
                return {"id":rev}
            cart = load_cart(db, uid)
            require(cart and cart["rev"] == rev and cart["fresh"] and cart["items"], CHANGED, 409)
            items = cart["items"]
        quantities = {}
        offers = self.offers(quantities)
        checked = [self.validated(offers, i["sku"], i["fields"], i["version"]) for i in items]
        require([a[0] for a in checked] == items, CHANGED, 409)
        total = sum(i["price"] for i in items)
        cost = sum(offer.cost for _,offer,_ in checked)
        with self.tx() as db:
            if db.execute("SELECT 1 FROM w_sales WHERE id=? AND uid=?", (rev,uid)).fetchone():
                return {"id":rev}
            locked = load_cart(db, uid)
            require(locked["rev"] == rev and locked["fresh"] and self.permitted(), CHANGED, 409)
            require(balance(db,uid) >= total, "Недостаточно средств на балансе.", 409)
            stock = self.remaining(db, quantities)
            for sku,qty in Counter(i["sku"] for i in items).items():
                require(stock.get(sku, qty) >= qty, "Недостаточно товара у поставщика.", 409)
            require(self.free(db) >= cost, DEPOSIT, 409)
            db.execute("INSERT INTO w_sales(id,uid,amount) VALUES(?,?,?)", (rev,uid,total))
            for item, offer, fees in checked:
                # One immutable ID per unit, including multiple copies of the same SKU.
                oid = "s27-" + secrets.token_hex(10)
                db.execute("""INSERT INTO w_lines(id,sale,uid,item,price,cost,rate,fee)
                             VALUES(?,?,?,?::jsonb,?,?,?,?)""",
                           (oid,rev,uid,json.dumps(item,ensure_ascii=False),item["price"],offer.cost,self.rate,fees))
            db.execute("INSERT INTO w_entries(uid,kind,ref,amount) VALUES(?,'purchase',?,?)", (uid,rev,-total))
            store_cart(db, uid, [])
            audit(db, "purchased", rev, uid)
            return {"id":rev}

    @staticmethod
    def line(db, oid):
        return db.execute("SELECT * FROM w_lines WHERE id=? FOR UPDATE", (oid,)).fetchone()

    def _info(self, db, row, state, note=""):
        oid, uid = row["id"], row["uid"]
        audit(db, state + (":"+note if note else ""), oid)
        messages = {
            "delivered": ("Выполнено", "Bajarildi"),
            "review": (CHECK, "Yetkazish tekshirilmoqda. Qayta buyurtma bermang."),
            "refunded": (f"Возвращено {row['price']:,} UZS",f"{row['price']:,} UZS qaytarildi")
        }
        if state in messages:
            notice(db, state+":"+oid, uid, "№ "+oid+" · "+tr(db,uid,*messages[state]))
        if state in ("review","refunded"):
            notice(db, "owner:"+state+":"+oid, self.owner,
                   f"№ {oid} · {messages[state][0]} · {note}")

    def _refund(self, db, row, note):
        if row["state"] in ("delivered","refunded"):
            return
        oid = row["id"]
        db.execute("UPDATE w_lines SET state='refunded',note=?,updated=now() WHERE id=?", (note,oid))
        db.execute("INSERT INTO w_entries(uid,kind,ref,amount) VALUES(?,'refund',?,?)",
                   (row["uid"], oid, row["price"]))
        self._info(db, row, "refunded", note)

    def _uncertain(self, oid, note):
        with self.tx() as db:
            row = self.line(db, oid)
            if not row or row["state"] in ("delivered","refunded"):
                return
            state = "queued" if row["state"] == "queued" else "review"
            db.execute("""UPDATE w_lines SET state=?, note=?,checks=checks+1,updated=now(),
                       next_check=now()+least(900,10+checks*15)*interval '1 second' WHERE id=?""",
                       (state,note,oid))
            if row["note"] != note:
                self._info(db, row, "review", note)

    def dispatch(self, oid):
        with self.tx() as db:
            row = self.line(db, oid)
            if not row or row["state"] != "queued":
                return
        item = row["item"]
        try:
            meta, offer, _ = self.validated(self.offers(), item["sku"], item["fields"], item["version"])
            require(meta == item and row["cost"] == offer.cost, CHANGED, 409)
            path, intent = self.api.purchase_intent(offer, meta["fields"], oid)
            with self.tx() as db:
                locked = self.line(db, oid)
                if locked["state"] != "queued":
                    return
                # All unobserved debits, including this exact unit, are still reserved.
                require(self.free(db) >= 0, DEPOSIT, 409)
                require(self.permitted(), "Продажи остановлены.", 503)
                db.execute("""UPDATE w_lines SET state='sent',updated=now(),note='',
                              next_check=now()+interval '20 seconds' WHERE id=?""", (oid,))
                audit(db, "dispatch", oid)
        except Problem as e:
            if e.code in (409,422):
                with self.tx() as db:
                    locked = self.line(db, oid)
                    if locked["state"] == "queued":
                        self._refund(db, locked, "precheck")
                return
            self._uncertain(oid, "preflight")
            return
        except Exception:
            self._uncertain(oid, "unavailable")
            return

        # Commit SENT before the only purchase attempt. A crash/timeout may only trigger GET.
        try:
            self.api.submit(path, intent)
        except Declined:
            # Only a documented, explicit refusal before debit can take this branch.
            with self.tx() as db:
                row = self.line(db, oid)
                if row["state"] == "sent" and row["supplier_id"] is None:
                    self._refund(db, row, "declined")
            return
        except Exception:
            self._uncertain(oid,"timeout")
        self.reconcile(oid)

    def reconcile(self, oid):
        with self.tx() as db:
            row = self.line(db, oid)
            if not row or row["state"] not in ("sent","pending","review"):
                return
        try:
            status = self.api.status(oid)
            charged, returned = money(status["price_usd"]), money(status["refunded_usd"])
            state, reason, pid = status["status"], status["failure_reason"], status["yupay_order_id"]
            require(status["order_id"] == oid and isinstance(pid,str) and 0 < len(pid) <= 128
                    and (row["item"]["category"] == "tg" or status["sku_id"] == row["item"]["sku"])
                    and 0 < charged <= row["cost"] and 0 <= returned <= charged
                    and charged == charged.quantize(D(".01")) and returned == returned.quantize(D(".01")))
            delivered = state == "delivered" and reason is None and returned == 0
            if delivered and row["item"]["category"] == "rb":
                self.api.codes(status)  # Never persist voucher codes, including in notices.
            refunded = (state == "failed" and reason in ("fulfillment_failed_refunded","order_failed")
                        and returned == charged)
            pending = state in ("paid","fulfilling") and reason in (None,"fulfillment_delayed") and not returned
            with self.tx() as db:
                row = self.line(db, oid)
                if row["state"] in ("refunded","delivered"):
                    return
                require(row["supplier_id"] in (None,pid) and row["charged"] in (None,charged)
                        and (row["returned"] or 0) <= returned)
                db.execute("""UPDATE w_lines SET charged=?, returned=?, supplier_id=?, checks=checks+1,
                           updated=now(),next_check=now()+least(600,5+checks*5)*interval '1 second' WHERE id=?""",
                           (charged,returned,pid,oid))
                if refunded:
                    self._refund(db, row, "supplier_refund")
                else:
                    new = "delivered" if delivered else "pending" if pending else "review"
                    note = "reconciliation" if new == "review" else ""
                    db.execute("UPDATE w_lines SET state=?,note=? WHERE id=?", (new,note,oid))
                    if new != row["state"]:
                        self._info(db, row, new, note)
        except Exception:
            self._uncertain(oid, "status")

    def webhook(self, headers, raw, key, *, shared=False):
        delivery, event = check_yupay(headers, raw, key)
        body = json.loads(raw)
        require(isinstance(body,dict))
        with self.tx() as db:
            if event == "order.status_changed":
                oid = body["merchant_order_id"]
                r = self.line(db, oid)
                if not r and shared:
                    return False
                require(r and r["supplier_id"] in (None,body["order_id"]))
                if mark(db, "wallet-yupay", delivery) and r["state"] in ("sent","pending","review"):
                    db.execute("UPDATE w_lines SET next_check=now() WHERE id=?", (oid,))
            elif event == "balance.credited" and shared:
                return False
        return True

    def reveal(self, uid, oid):
        with self.tx() as db:
            r = self.line(db, oid)
            require(r and r["uid"] == uid and r["item"]["category"] == "rb" and r["state"] == "delivered")
        s = self.api.status(oid)
        require(s["order_id"] == oid and s["sku_id"] == r["item"]["sku"]
                and s["yupay_order_id"] == r["supplier_id"] and money(s["refunded_usd"]) == 0
                and money(s["price_usd"]) == r["charged"])
        return {"codes":self.api.codes(s)}

    def history(self, uid, page=0):
        require(type(page) is int and 0 <= page <= 100000)
        with self.tx() as db:
            out = summary(db,uid)
            for key, query in {
                "operations":"SELECT kind,ref,amount,created FROM w_entries WHERE uid=? ORDER BY seq DESC",
                "topups":"SELECT id,amount,state,created FROM w_topups WHERE uid=? ORDER BY created DESC,id",
                "orders":"""SELECT l.id,l.sale,l.item->>'name' AS name,l.item->>'nick' AS nick,
                            l.item->>'category' AS category,l.price,l.state,s.created FROM w_sales s
                            JOIN w_lines l ON l.sale=s.id WHERE s.uid=? ORDER BY s.created DESC,l.id"""
            }.items():
                rows = db.execute(query+" LIMIT 21 OFFSET ?",(uid,page*20)).fetchall()
                if len(rows)>20:
                    out["more"] = True
                out[key] = [dict(r,created=r["created"].isoformat()) for r in rows[:20]]
            return out

    def admin_topups(self, actor, page=0):
        self.guard(actor)
        return admin_snapshot(self.tx,page)

    def dashboard(self, actor, page=0):
        self.guard(actor)
        require(type(page) is int and 0 <= page <= 100000)
        try:
            cash = profile(self.api)
        except Exception:
            cash = None
        with self.tx() as db:
            sales = db.execute("""SELECT coalesce(sum(price-fee-ceil(charged*rate)) FILTER
                       (WHERE state='delivered'),0) AS profit, count(*) FILTER (WHERE state='review') AS waiting,
                       coalesce(sum(price) FILTER (WHERE state='refunded'),0) AS refunds FROM w_lines""").fetchone()
            out = dict(profit=int(sales["profit"]), refunds=int(sales["refunds"]), waiting=sales["waiting"],
                       deposit=cash, reserved=held(db),
                       net=int(db.execute("SELECT coalesce(sum(amount),0) FROM w_entries").fetchone()[0]))
            for key,query in {
                "clients":"""SELECT c.uid,coalesce(sum(e.amount),0)::bigint AS balance FROM w_customers c
                             LEFT JOIN w_entries e ON c.uid=e.uid GROUP BY c.uid ORDER BY c.created DESC,c.uid""",
                "orders":"""SELECT id,uid,item->>'name' AS name,state,price,cost,charged,returned,
                           price-fee-ceil(cost*rate) AS estimate,CASE WHEN state='delivered' THEN
                           price-fee-ceil(charged*rate) END AS profit FROM w_lines ORDER BY updated DESC,id""",
                "requests":"""SELECT id,uid,amount,bank_ref,state FROM w_topups
                              ORDER BY (state='pending') DESC,created DESC,id""",
                "log":"SELECT actor,ref,action,created FROM w_audit ORDER BY seq DESC"
            }.items():
                out[key]=db.execute(query+" LIMIT 6 OFFSET ?",(page*5,)).fetchall()
            return out

    def send_one(self, bot):
        with self.tx() as db:
            n = db.execute("""SELECT n.*, t.state FROM w_notices n LEFT JOIN w_topups t ON t.id=n.topup
                            WHERE n.sent IS NULL AND n.due<=now() ORDER BY n.due,n.id LIMIT 1""").fetchone()
            if not n:
                return False
            db.execute("""UPDATE w_notices SET due=now()+least(1800,30*(attempts+1))*interval '1 second',
                       attempts=attempts+1 WHERE id=?""",(n["id"],))
        args=dict(chat_id=n["uid"],text=n["body"])
        if n["topup"]:
            self.guard(n["uid"])
            if n["state"]=="pending":
                args["reply_markup"]={"inline_keyboard":[[
                    {"text":label, "callback_data":"mw:"+action+":"+n["topup"]}
                    for action,label in (("yes","Зачислить"),("no","Отклонить"))]]}
        if n["topup"] and n["state"]!="pending" or bot("sendMessage", args):
            with self.tx() as db:
                db.execute("UPDATE w_notices SET sent=now() WHERE id=?", (n["id"],))
        return True

    def work(self):
        with self.tx() as db:
            r = db.execute("""SELECT id,state FROM w_lines WHERE state NOT IN ('delivered','refunded')
                            AND next_check<=now() ORDER BY next_check,id LIMIT 1""").fetchone()
        if not r:
            return False
        (self.dispatch if r["state"] == "queued" else self.reconcile)(r["id"])
        return True

    def monitor(self):
        with self.tx() as db:
            db.execute("DELETE FROM w_sessions WHERE expires<=now()")
            try:
                low = self.free(db) < self.low
            except Exception:
                low = True
            if low:
                bucket = db.execute("SELECT floor(extract(epoch FROM now())/3600)::bigint").fetchone()[0]
                notice(db, f"low:{bucket}", self.owner, "YuPay · проверьте депозит и доступность API.")
