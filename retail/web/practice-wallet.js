/* Deposit requests for balance top-up. Local cache + shared structure for server sync. */
(function(root){
  'use strict';
  const KEY='s27.deposit.wallet.v2',TTL=600000;
  const fresh=()=>({v:2,details:'',balance:0,orders:[]});
  const copy=s=>JSON.parse(JSON.stringify(s));
  function details(raw){
    const value=String(raw??'').trim();
    if(!value)throw Error('Укажите реквизиты или ссылку для оплаты.');
    if(value.length>200)throw Error('Слишком длинные реквизиты (макс. 200 символов).');
    return value;
  }
  function change(s,action,data={},now=Date.now()){
    const next=copy(s);
    for(const o of next.orders)if(o.status==='waiting'&&now>=o.expiresAt)o.status='expired';
    if(action==='get')return next;
    if(action==='settings'){next.details=details(data.details);return next}
    if(action==='create'){
      if(!Number.isSafeInteger(data.amount)||data.amount<1000||data.amount>1000000)throw Error('Введите сумму от 1 000 до 1 000 000.');
      if(!next.details)throw Error('Сначала задайте реквизиты в админ-панели.');
      if(next.orders.some(o=>o.status==='waiting'))return next;
      if(next.orders.length>=200)throw Error('Журнал заявок заполнен.');
      const id='D-'+String(now)+'-'+Math.random().toString(36).slice(2,8);
      next.orders.unshift({id,amount:data.amount,details:next.details,createdAt:now,expiresAt:now+TTL,status:'waiting'});
      return next;
    }
    const o=next.orders.find(o=>o.id===data.id);
    if(!o)throw Error('Заявка не найдена.');
    if(action==='submit'){
      if(o.status==='review'||o.status==='credited'||o.status==='rejected')return next;
      if(o.status!=='waiting')throw Error('Время истекло.');
      o.status='review';return next;
    }
    if(action==='approve'||action==='reject'){
      if(o.status==='credited'||o.status==='rejected')return next;
      if(o.status!=='review')throw Error('Заявка ещё не отправлена.');
      o.status=action==='approve'?'credited':'rejected';
      if(action==='approve')next.balance+=o.amount;
      return next;
    }
    throw Error('Неизвестная операция.');
  }
  class Local{
    constructor(storage){this.storage=storage;this.memory=fresh()}
    call(action,data={}){
      let state=this.memory;
      try{
        const raw=this.storage?.getItem(KEY);
        if(raw){const x=JSON.parse(raw);if((x?.v===1||x?.v===2)&&Array.isArray(x.orders)&&Number.isSafeInteger(x.balance)&&x.balance>=0)state=x}
        else{
          const old=this.storage?.getItem('s27.practice.wallet.v1');
          if(old){const x=JSON.parse(old);if(x?.v===1&&Array.isArray(x.orders)){state={v:2,details:x.details||'',balance:x.balance|0,orders:x.orders}}}
        }
      }catch{}
      this.memory=change(state,action,data);
      try{this.storage?.setItem(KEY,JSON.stringify(this.memory))}catch{}
      return copy(this.memory);
    }
  }
  const api={KEY,TTL,fresh,details,change,Local};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.S27PracticeWallet=Object.freeze(api);
})(typeof globalThis==='object'?globalThis:this);
