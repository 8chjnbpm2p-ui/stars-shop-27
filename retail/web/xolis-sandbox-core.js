/* Isolated UI test only. No bank API, real funds, real wallet or Telegram account. */
(function(root){
  const TTL=10*60*1000,MIN=1000,MAX=1000000,KEY='s27.xolis.sandbox.v1';
  function validateLink(raw){
    if(typeof raw!=='string'||raw.trim().length>1000)throw Error('Введите тестовую ссылку HTTPS.');
    const url=new URL(raw.trim());
    const local=url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname);
    if((url.protocol!=='https:'&&!local)||url.username||url.password)throw Error('Разрешены HTTPS-ссылки и HTTP на localhost.');
    if(url.href.length>1000)throw Error('Ссылка слишком длинная.');
    return url.href;
  }
  const fresh=()=>({v:1,link:'https://example.com/?xolis-test',orders:[],balance:0});
  const copy=s=>JSON.parse(JSON.stringify(s));
  function expire(s,now){
    for(const o of s.orders)if(o.status==='waiting'&&now>=o.expiresAt)o.status='expired';
    return s;
  }
  function change(s,action,data={},now=Date.now(),newId=()=>crypto.randomUUID()){
    const out=expire(copy(s),now);
    if(action==='reset')return fresh();
    if(action==='get')return out;
    if(action==='settings'){out.link=validateLink(data.link);return out}
    if(action==='create'){
      if(!Number.isSafeInteger(data.amount)||data.amount<MIN||data.amount>MAX)throw Error('Укажите от 1 000 до 1 000 000 UZS.');
      const old=out.orders.find(o=>o.status==='waiting');if(old)return out;
      if(out.orders.length>=100)throw Error('Очистите тестовый журнал перед продолжением.');
      const id='TEST-'+newId();
      if(out.orders.some(o=>o.id===id))throw Error('Повтор идентификатора.');
      out.orders.unshift({id,amount:data.amount,link:validateLink(out.link),createdAt:now,expiresAt:now+TTL,status:'waiting'});
      return out;
    }
    const o=out.orders.find(x=>x.id===data.id);
    if(!o)throw Error('Заявка не найдена.');
    if(action==='submit'){
      if(o.status==='review'||o.status==='credited'||o.status==='rejected')return out;
      if(o.status!=='waiting')throw Error('Время истекло. Создайте новую тестовую заявку.');
      o.status='review';o.submittedAt=now;return out;
    }
    if(action==='decide'){
      if(typeof data.accept!=='boolean')throw Error('Укажите решение.');
      if(o.status==='credited'||o.status==='rejected')return out;
      if(o.status!=='review')throw Error('Заявка ещё не отправлена администратору.');
      o.status=data.accept?'credited':'rejected';o.decidedAt=now;
      if(data.accept)out.balance+=o.amount;
      return out;
    }
    throw Error('Неизвестное действие.');
  }
  class LocalSandbox{
    constructor(storage){this.storage=storage;this.memory=fresh()}
    get(){
      try{
        const raw=this.storage?.getItem(KEY);
        if(raw){const s=JSON.parse(raw);if(s.v===1&&Array.isArray(s.orders)&&Number.isSafeInteger(s.balance)&&s.balance>=0)this.memory=s}
      }catch{}
      return copy(this.memory);
    }
    async call(action,data={}){
      const update=()=>{
        const s=change(this.get(),action,data);
        this.memory=s;
        try{this.storage?.setItem(KEY,JSON.stringify(s))}catch{}
        return copy(s);
      };
      if(typeof navigator!=='undefined'&&navigator.locks?.request)return navigator.locks.request(KEY,update);
      return update();
    }
  }
  const api={TTL,MIN,MAX,KEY,validateLink,fresh,change,LocalSandbox};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.S27XolisSandbox=Object.freeze(api);
})(typeof globalThis==='object'?globalThis:this);
