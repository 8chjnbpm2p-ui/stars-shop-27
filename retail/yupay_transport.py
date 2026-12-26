"""Production wire transport, disabled unless the operator explicitly enables orders.
Read-only mode admits documented GETs and non-purchase player validation only;
no public or demo path selects this transport.
"""
import json
import re
import ssl
import threading
import time
from http.client import HTTPSConnection
from .providers import Declined, Problem, Uncertain, require
from .catalog import money

_GET = re.compile(r"/merchant/v2/(?:me|rates|telegram|(?:topups|vouchers)(?:/[a-zA-Z0-9_-]+)?|orders/[a-zA-Z0-9_-]+)")
_VALIDATE = re.compile(r"/merchant/v2/(?:telegram/check-username|topups/[a-zA-Z0-9_-]+/check)")
_ORDERS = {"/merchant/v2/" + v + "/orders" for v in ("telegram","topups","vouchers")}
_DECLINE = {"invalid_request","item_unavailable","insufficient_deposit","price_changed",
            "wrong_section","quantity_out_of_range","amount_out_of_range","margin_floor"}

class YuPayTransport:
    def __init__(self, key, *, allow_orders=False, connection=HTTPSConnection, clock=time.monotonic):
        require(isinstance(key,str) and key.startswith("ypk_") and key.isascii() and key.isprintable())
        self._key, self.allow_orders = key, allow_orders is True
        self._connection, self._clock = connection, clock
        self._lock = threading.Lock()
        self._until = 0

    def __repr__(self): return "YuPayTransport(<secret>)"

    def __call__(self, method, route, data=None):
        read = method == "GET" and data is None and _GET.fullmatch(route)
        check = method == "POST" and isinstance(data,dict) and _VALIDATE.fullmatch(route)
        debit = method == "POST" and route in _ORDERS
        if debit:
            require(self.allow_orders, "Реальная выдача отключена.", 503)
            require(isinstance(data,dict) and re.fullmatch(r"s27-[a-f0-9]{20}",str(data.get("order_id","")))
                    and re.fullmatch(r"[0-9]+\.[0-9]{2}",str(data.get("max_price","")))
                    and money(data["max_price"]) > 0, "Некорректный заказ.", 400)
        require(bool(read or check or debit), "Недоступный маршрут.", 403)
        if check:
            require(set(data) <= {"username","player_id","server_id"} and len(data) in (1,2)
                    and all(isinstance(v,str) and 0<len(v)<=64 and v.isprintable() for v in data.values()),
                    "Неверный получатель.", 422)
        with self._lock:
            if self._clock() < self._until:
                raise Uncertain()
        payload = json.dumps(data,ensure_ascii=False,separators=(",",":")).encode() if data is not None else None
        headers={"Authorization":"Bearer "+self._key, "Accept":"application/json"}
        if payload is not None: headers["Content-Type"]="application/json"
        conn=self._connection("api.yupay.uz",timeout=5,context=ssl.create_default_context())
        try:
            conn.request(method,route,body=payload,headers=headers)
            res=conn.getresponse()
            raw=res.read(4_194_305)
            if len(raw)>4_194_304: raise Uncertain()
            if res.status == 429:
                try: delay=max(1,min(3600,int(res.getheader("Retry-After","60"))))
                except ValueError: delay=60
                with self._lock: self._until=max(self._until,self._clock()+delay)
                raise Uncertain()
            body=json.loads(raw)
            if not isinstance(body,dict): raise Uncertain()
            if res.status in (200,201,202):
                return body
            if debit and res.status in (404,409,422) and body.get("code") in _DECLINE:
                # Explicit documented refusal; never classify copied error text or timeouts as refusal.
                raise Declined()
            if check and res.status in (404,422) and body.get("code") in _DECLINE:
                raise Problem("Поставщик не подтвердил получателя.",422)
            raise Uncertain()
        except (Declined,Problem,Uncertain):
            raise
        except Exception:
            raise Uncertain() from None
        finally:
            conn.close()
