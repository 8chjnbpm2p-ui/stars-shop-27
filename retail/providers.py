"""Wire contracts only. No live write transport is shipped or selected by the demo."""
import hashlib
import hmac
import json
import os
import re
import ssl
import time
from http.client import HTTPSConnection
from urllib.parse import parse_qsl, quote


class Problem(Exception):
    """Only messages built from constants may cross the API boundary."""
    def __init__(self, message="Операция недоступна.", code=409):
        self.code = code
        super().__init__(message)


class Uncertain(Exception):
    """No reliable provider result. Do not issue another purchase/refund."""


class Declined(Exception):
    """Definitive refusal BEFORE a debit."""


def require(condition, text="Доступ запрещён.", code=403):
    if not condition:
        raise Problem(text, code)


def equal(a, b):
    return bool(a and b and isinstance(a, str) and isinstance(b, str)
                and hmac.compare_digest(a.encode(), b.encode()))


def mac(key, body):
    return hmac.new(key.encode(), body, hashlib.sha256).hexdigest()


def telegram_user(raw, token, now=None):
    """https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app"""
    require(token and isinstance(raw, str) and 0 < len(raw) <= 8192)
    try:
        pairs = parse_qsl(raw, keep_blank_values=True, strict_parsing=True,
                          max_num_fields=32, errors="strict")
        data = dict(pairs)
        require(len(data) == len(pairs))
        require(all(re.fullmatch("[a-z_]+", k) and "\n" not in v for k, v in pairs))
        received = data.pop("hash")
        check = "\n".join(f"{k}={data[k]}" for k in sorted(data))
        key = hmac.digest(b"WebAppData", token.encode(), "sha256")
        require(equal(hmac.digest(key, check.encode(), "sha256").hex(), received))
        age = (time.time() if now is None else now) - int(data["auth_date"])
        require(-15 <= age <= 300)
        uid = json.loads(data["user"])["id"]
        require(type(uid) is int and 0 < uid < 2**53)
        return uid
    except (TypeError, KeyError, ValueError, RecursionError):
        raise Problem("Некорректные данные Telegram.", 403) from None


def yupay_signature(key, timestamp, delivery, event, raw):
    data = "\n".join((timestamp, delivery, event, hashlib.sha256(raw).hexdigest()))
    return mac(key, data.encode())


def check_yupay(headers, raw, key):
    h = {k.lower(): v for k, v in headers.items()}
    timestamp, did, event, signatures = (
        h.get("x-yupay-" + k, "") for k in ("timestamp", "delivery", "event", "key-signature"))
    require(key and re.fullmatch("[0-9]{1,12}", timestamp)
            and abs(time.time() - int(timestamp)) <= 300)
    require(re.fullmatch(r"[\x21-\x7e]{1,200}", did) and event in
            ("order.status_changed", "balance.credited", "webhook.test"))
    expected = yupay_signature(key, timestamp, did, event, raw)
    require(any(equal(expected, s.strip()) for s in signatures.split(",")))
    return did, event


def check_telegram(headers, secret):
    h = {k.lower(): v for k, v in headers.items()}
    require(equal(h.get("x-telegram-bot-api-secret-token"), secret))


class ReadOnlyYuPay:
    """Future opt-in audit only. Fixed origin, no proxy, redirects or body/error logging."""
    def __init__(self):
        self._key = os.environ["YUPAY_API_KEY"]
        require(self._key.startswith("ypk_") and self._key.isascii()
                and self._key.isprintable())

    def __call__(self, method, route, data=None):
        # No HTTP write is possible even if the environment contains a production key.
        require(method == "GET" and data is None and re.fullmatch(
            r"/merchant/v2/(?:me|telegram|(?:topups|vouchers)(?:/[a-zA-Z0-9_-]+)?|orders/[a-zA-Z0-9_-]+)", route))
        conn = HTTPSConnection("api.yupay.uz", timeout=5, context=ssl.create_default_context())
        try:
            conn.request("GET", route, headers={"Authorization": "Bearer " + self._key,
                                                 "Accept": "application/json"})
            res = conn.getresponse()
            if res.status != 200:
                raise Uncertain()
            return json.loads(res.read(4_194_304))
        except Exception:
            raise Uncertain() from None
        finally:
            conn.close()


class YuPay:
    """https://api.yupay.uz/merchant/openapi-v2.json. Transport injected only on the server."""
    def __init__(self, request):
        self.request = request

    def get(self, path):
        return self.request("GET", "/merchant/v2/" + path)

    def profile(self):
        return self.get("me")

    def telegram(self):
        return self.get("telegram")

    def brands(self):
        return self.get("topups")["brands"]

    def topups(self, slug):
        return self.get("topups/" + quote(slug, safe=""))

    def vouchers(self, slug=None):
        if slug is None:
            return self.get("vouchers")["brands"]
        return self.get("vouchers/" + quote(slug, safe=""))

    @staticmethod
    def codes(status):
        delivery = status.get("delivery")
        require(status["status"] == "delivered" and status.get("failure_reason") is None
                and isinstance(delivery, dict) and delivery.get("artifact_kind") == "voucher_code")
        artifact = delivery["artifact"]
        require(isinstance(artifact, dict) and (("code" in artifact) != ("codes" in artifact)))
        codes = [artifact["code"]] if "code" in artifact else artifact["codes"]
        require(isinstance(codes, list) and 0 < len(codes) <= 64 and
                all(isinstance(v, str) and 0 < len(v.strip()) <= 512 and v.isprintable() for v in codes))
        return codes

    def check(self, item, fields):
        if item.kind == "voucher":
            # No login or player check exists for a bearer code. Validate the selected region.
            require(fields == {"region": item.region}, "Выберите регион карты.", 422)
            return "Владельцу заказа"
        if item.category == "tg":
            path, data = "telegram/check-username", {"username": fields["username"]}
        else:
            path = "topups/" + quote(item.brand, safe="") + "/check"
            data = {field["role"]: fields[field["key"]] for field in item.fields}
        result = self.request("POST", "/merchant/v2/" + path, data)
        name = result.get("name")
        require(result.get("status") == "valid" and not result.get("reason")
                and isinstance(name, str) and 0 < len(name.strip()) <= 100 and name.isprintable(),
                "Поставщик не подтвердил ник и регион. Проверьте данные.", 422)
        return name.strip()

    @staticmethod
    def purchase_intent(item, fields, oid):
        body = dict(order_id=oid, max_price=format(item.cost, ".2f"))
        if item.kind == "voucher":
            return "/merchant/v2/vouchers/orders", dict(body, sku_id=item.id)
        if item.category == "tg":
            body.update(username=fields["username"], **{item.kind: item.units})
            return "/merchant/v2/telegram/orders", body
        body.update(sku_id=item.id, fields=fields)
        return "/merchant/v2/topups/orders", body

    def submit(self, path, body):
        require(path in ("/merchant/v2/telegram/orders", "/merchant/v2/topups/orders",
                         "/merchant/v2/vouchers/orders"))
        return self.request("POST", path, body)

    def status(self, oid):
        return self.get("orders/" + quote(oid, safe=""))


class Stars:
    """Telegram Bot API method builders. The sandbox records these in its local queue."""
    @staticmethod
    def invoice(row):
        return "sendInvoice", dict(chat_id=row["uid"], title=row["name"][:32],
                                   description=row["name"][:255], payload=row["id"],
                                   currency="XTR", provider_token="",
                                   prices=[{"label": row["name"], "amount": row["xtr"]}])

    @staticmethod
    def precheckout(query, ok):
        params = dict(pre_checkout_query_id=query["id"], ok=ok)
        if not ok:
            params["error_message"] = "Предложение изменилось. Обновите заказ в магазине."
        return "answerPreCheckoutQuery", params

    @staticmethod
    def refund(uid, charge):
        return "refundStarPayment", dict(user_id=uid, telegram_payment_charge_id=charge)

    @staticmethod
    def message(uid, text, oid=None):
        payload = dict(chat_id=uid, text=text)
        if oid:
            payload["reply_markup"] = {"inline_keyboard": [[
                {"text": caption, "callback_data": action + ":" + oid}
                for action, caption in (("approve", "Подтвердить"), ("reject", "Отклонить"))]]}
        return "sendMessage", payload
