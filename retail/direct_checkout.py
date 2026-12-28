"""Standalone website checkout: Xolis charge reference + owner review.
Internal accounting uses the existing journal; no customer spendable top-ups.
No automatic bank confirmation; no supplier order on user claims alone.
"""
import json
import re
import secrets
from collections import Counter
from urllib.parse import urlsplit
from .wallet import Wallet, balance, audit, notice, registered, summary, load_cart, store_cart, CHANGED, DEPOSIT
from .providers import require


def reference(raw):
    require(isinstance(raw, str) and re.fullmatch(r'[a-zA-Z0-9-]{6,64}',raw), 'Введите номер операции Xolis.',422)
    normalized=raw.upper().replace('-','')
    require(len(normalized)>=6 and not re.fullmatch(r'[0-9]{13,19}', normalized), 'Нужен номер операции, не номер карты.',422)
    return normalized


def payment_url(raw, allowed_host):
    require(isinstance(raw,str) and 0<len(raw)<=2048 and not any(ord(c)<33 for c in raw))
    u=urlsplit(raw)
    require(u.scheme=='https' and u.hostname==allowed_host and not u.username and not u.password and u.port in (None,443))
    return raw


class DirectWallet(Wallet):
    direct = True

    def request(self,*args,**kwargs):
        require(False,'Пополнение отдельно отключено. Оформите заказ.',403)

    @staticmethod
    def ticket(tid,uid,amount,ref):
        if tid.startswith('D'):
            return f'Заказ № {tid}\nКлиент {uid}\n{amount:,} UZS\nОперация Xolis {ref}\nСверьте фактическое поступление и точную сумму в Xolis.'
        return Wallet.ticket(tid,uid,amount,ref)

    @staticmethod
    def public_order(row):
        return {k:row[k] for k in ('id','amount','state')}

    def _validate_snapshot(self, items):
        quantities={}
        offers=self.offers(quantities)
        checked=[self.validated(offers,i['sku'],i['fields'],i['version']) for i in items]
        require([x[0] for x in checked]==items,CHANGED,409)
        return checked,quantities

    def _stock(self,db,items,checked,quantities):
        stock=self.remaining(db,quantities)
        for sku,qty in Counter(i['sku'] for i in items).items():
            require(stock.get(sku,qty)>=qty,'Недостаточно товара у поставщика.',409)
        require(self.free(db)>=sum(o.cost for _,o,_ in checked),DEPOSIT,409)

    def checkout(self,uid,rev):
        require(self.permitted(),'Продажи приостановлены.',503)
        require(isinstance(rev,str) and re.fullmatch('[a-f0-9]{32}',rev))
        with self.tx() as db:
            old=db.execute('SELECT * FROM w_direct_orders WHERE uid=? AND cart_rev=?',(uid,rev)).fetchone()
            if old:return self.public_order(old)
            cart=load_cart(db,uid)
            require(cart and cart['rev']==rev and cart['fresh'] and cart['items'],CHANGED,409)
            items=cart['items']
        checked,qty=self._validate_snapshot(items)
        amount=sum(i['price'] for i in items)
        require(1000<=amount<=100_000_000)
        with self.tx() as db:
            old=db.execute('SELECT * FROM w_direct_orders WHERE uid=? AND cart_rev=?',(uid,rev)).fetchone()
            if old:return self.public_order(old)
            locked=load_cart(db,uid)
            require(locked and locked['rev']==rev and locked['fresh'] and locked['items']==items and self.permitted(),CHANGED,409)
            self._stock(db,items,checked,qty)
            oid='D'+secrets.token_hex(14).upper()
            db.execute('INSERT INTO w_direct_orders(id,uid,cart_rev,items,amount) VALUES(?,?,?,?::jsonb,?)',(oid,uid,rev,json.dumps(items,ensure_ascii=False),amount))
            audit(db,'direct_quoted',oid,uid)
            return dict(id=oid,amount=amount,state='quoted')

    def direct_status(self,uid,oid):
        with self.tx() as db:
            row=db.execute('SELECT * FROM w_direct_orders WHERE uid=? AND id=?',(uid,oid)).fetchone()
            require(row,'Заказ не найден.',404)
            return self.public_order(row)

    def submit_direct(self,uid,oid,raw_reference):
        ref=reference(raw_reference)
        with self.tx() as db:
            row=db.execute('SELECT * FROM w_direct_orders WHERE uid=? AND id=? FOR UPDATE',(uid,oid)).fetchone()
            require(row,'Заказ не найден.',404)
            if row['state']!='quoted':
                receipt=db.execute('SELECT bank_ref FROM w_topups WHERE id=?',(row['receipt'],)).fetchone()
                require(receipt and receipt['bank_ref']==ref,'Заказ уже отправлен.',409)
                return self.public_order(row)
            require(not db.execute("SELECT 1 FROM w_topups WHERE bank_ref=? AND state IN ('pending','credited')",(ref,)).fetchone(),'Номер операции уже указан.',409)
            require(db.execute("SELECT count(*) FROM w_direct_orders WHERE uid=? AND state='pending'",(uid,)).fetchone()[0]<5,'Дождитесь проверки заявок.',429)
            tid=oid
            db.execute('INSERT INTO w_topups(id,uid,attempt,amount,bank_ref) VALUES(?,?,?,?,?)',(tid,uid,row['cart_rev'],row['amount'],ref))
            db.execute("UPDATE w_direct_orders SET state='pending',receipt=? WHERE id=?",(tid,oid))
            audit(db,'direct_requested',oid,uid)
            notice(db,'topup:'+tid,self.owner,f"Заказ № {oid}\nКлиент {uid}\n{row['amount']:,} UZS\nОперация Xolis: {ref}\nСверьте реальное поступление и точную сумму в Xolis перед подтверждением.",tid)
            return dict(id=oid,amount=row['amount'],state='pending')

    def decide(self,actor,tid,accept):
        self.guard(actor)
        require(type(accept) is bool)
        if not isinstance(tid,str) or not re.fullmatch(r'D[0-9A-F]{28}',tid):
            return super().decide(actor,tid,accept)
        with self.tx() as db:
            d=db.execute('SELECT * FROM w_direct_orders WHERE receipt=?',(tid,)).fetchone()
            require(d,'Заказ не найден.',404)
            if d['state']!='pending':return 'credited' if d['state']=='approved' else 'rejected'
            items=d['items']
        checked,qty=self._validate_snapshot(items) if accept else (None,None)
        with self.tx() as db:
            d=db.execute('SELECT * FROM w_direct_orders WHERE receipt=? FOR UPDATE',(tid,)).fetchone()
            row=db.execute('SELECT * FROM w_topups WHERE id=? FOR UPDATE',(tid,)).fetchone()
            require(d and row)
            if d['state']!='pending':return 'credited' if d['state']=='approved' else 'rejected'
            require(row['state']=='pending' and row['uid']==d['uid'] and row['amount']==d['amount'] and d['items']==items)
            uid=d['uid']; amount=d['amount']; oid=d['id']
            if accept:
                require(self.permitted(),'Продажи приостановлены.',503)
                require(not db.execute("SELECT 1 FROM w_topups WHERE bank_ref=? AND state='credited'",(row['bank_ref'],)).fetchone(),'Операция уже учтена.',409)
                self._stock(db,items,checked,qty)
                require(sum(i['price'] for i in items)==amount)
                db.execute("UPDATE w_topups SET state='credited',decided=now(),actor=? WHERE id=?",(actor,tid))
                db.execute("INSERT INTO w_entries(uid,kind,ref,amount) VALUES(?,'topup',?,?)",(uid,tid,amount))
                db.execute('INSERT INTO w_sales(id,uid,amount) VALUES(?,?,?)',(oid,uid,amount))
                for item,offer,fees in checked:
                    lineid='s27-'+secrets.token_hex(10)
                    db.execute('INSERT INTO w_lines(id,sale,uid,item,price,cost,rate,fee) VALUES(?,?,?,?::jsonb,?,?,?,?)',(lineid,oid,uid,json.dumps(item,ensure_ascii=False),item['price'],offer.cost,self.rate,fees))
                db.execute("INSERT INTO w_entries(uid,kind,ref,amount) VALUES(?,'purchase',?,?)",(uid,oid,-amount))
                cart=load_cart(db,uid)
                if cart and cart['rev']==d['cart_rev']:store_cart(db,uid,[])
                db.execute("UPDATE w_direct_orders SET state='approved' WHERE id=?",(oid,))
                audit(db,'direct_approved',oid,actor)
                notice(db,'decided:'+tid,uid,f'Заказ № {oid}: оплата подтверждена, товар в обработке.')
                return 'credited'
            db.execute("UPDATE w_topups SET state='rejected',decided=now(),actor=? WHERE id=?",(actor,tid))
            db.execute("UPDATE w_direct_orders SET state='rejected' WHERE id=?",(oid,))
            audit(db,'direct_rejected',oid,actor)
            notice(db,'decided:'+tid,uid,f'Заказ № {oid}: оплата не подтверждена. Если деньги списались, обратитесь в поддержку для сверки и возврата.')
            return 'rejected'

    def history(self,uid,page=0):
        out=super().history(uid,page)
        with self.tx() as db:
            rows=db.execute('SELECT id,amount,state,created FROM w_direct_orders WHERE uid=? ORDER BY created DESC LIMIT 20 OFFSET ?',(uid,page*20)).fetchall()
            out['direct_orders']=[dict(r,created=r['created'].isoformat()) for r in rows]
        return out

    def _info(self,db,row,state,note=''):
        if state=='refunded' and row['sale'].startswith('D'):
            audit(db,'direct_refund_due:'+note,row['id'])
            notice(db,'refunded:'+row['id'],row['uid'],f"Заказ № {row['sale']}: требуется возврат {row['price']:,} UZS. Поддержка сверит возврат через Xolis.")
            notice(db,'owner:refunded:'+row['id'],self.owner,f"Верните покупателю через Xolis {row['price']:,} UZS. Заказ № {row['sale']}. Не отмечайте возврат до проверки.")
            return
        return super()._info(db,row,state,note)
