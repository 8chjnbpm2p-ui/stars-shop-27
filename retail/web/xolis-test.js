/* Same project, explicit sandbox. Static demo state never reaches production ledger. */
(()=>{
  'use strict';
  const $=id=>document.getElementById(id);
  if(!window.S27XolisMode||window.S27XolisMode.isTelegramContext(window)){
    $('blocked').hidden=false;return;
  }
  const core=window.S27XolisSandbox;
  const server=location.origin==='https://starsshopbot27.onrender.com'&&location.pathname.startsWith('/uzs/xolis-test/');
  let storage=null;try{storage=localStorage}catch{}
  const local=new core.LocalSandbox(storage);
  const provider=server?{async call(action,data={}){
    const r=await fetch('/uzs/xolis-test/api/'+action,{method:'POST',credentials:'same-origin',cache:'no-store',
      redirect:'error',headers:{'Content-Type':'application/json','X-Shop':'xolis-test'},body:JSON.stringify(data)});
    const out=await r.json().catch(()=>({}));if(!r.ok)throw Error(out.error||'Тестовый сервер недоступен.');return out;
  }}:local;
  $('back').href=server?'/uzs/':'./';
  $('modeInfo').textContent=server?'Серверный тест доступен только владельцу. Настройки и заявки не меняют реальные деньги.':'Локальный тест админки в этом браузере. Настройки и заявки не отправляются в рабочий магазин.';
  $('app').hidden=false;
  const format=new Intl.NumberFormat('ru-RU'),money=v=>format.format(v)+' сум',labels={waiting:'Ожидает оплаты',review:'На проверке',credited:'Зачислено · тест',rejected:'Отклонено',expired:'Истекло'};
  let state=core.fresh(),busy=false,qrKey='',view='buyer',statusTimer;
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
  const action=(text,cls,fn)=>{const b=el('button',cls,text);b.type='button';b.onclick=fn;return b};
  const notify=text=>{clearTimeout(statusTimer);$('status').textContent=text;statusTimer=setTimeout(()=>{$('status').textContent=''},4800)};
  async function call(action,data={},message=''){
    if(busy)return;busy=true;
    try{state=await provider.call(action,data);render();if(message)notify(message)}
    catch(e){notify(e.message||'Ошибка тестирования.');try{state=await provider.call('get');render()}catch{}}
    finally{busy=false}
  }
  function role(next){
    view=next;$('buyer').hidden=next!=='buyer';$('admin').hidden=next!=='admin';
    $('buyerTab').setAttribute('aria-selected',String(next==='buyer'));
    $('adminTab').setAttribute('aria-selected',String(next==='admin'));
    if(next==='admin')$('link').value=state.link;
    call('get');
  }
  function preset(){
    const amount=Number($('amount').value);
    document.querySelectorAll('[data-amount]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.amount)===amount)));
  }
  function qr(url){
    if(qrKey===url)return;qrKey=url;$('qr').replaceChildren();
    try{
      const verified=core.validateLink(url),code=window.qrcode(0,'M');code.addData(verified,'Byte');code.make();
      const n=code.getModuleCount(),unit=4,pad=4,c=el('canvas');c.width=c.height=(n+pad*2)*unit;
      c.setAttribute('aria-label','QR-код тестовой ссылки');const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='#111';
      for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(code.isDark(y,x))ctx.fillRect((x+pad)*unit,(y+pad)*unit,unit,unit);
      $('qr').append(c);
    }catch{$('qr').append(el('p','fine','QR недоступен. Используйте тестовую ссылку.'))}
  }
  function row(o,admin=false){
    const r=el('article','row'),top=el('div','row-top');
    top.append(el('strong','',money(o.amount)),el('span','pill '+o.status,labels[o.status]||'Неизвестно'));
    r.append(top,el('small','',o.id+' · '+new Date(o.createdAt).toLocaleString('ru-RU')));
    if(admin&&o.status==='review'){
      const a=el('div','actions');
      a.append(action('Подтвердить · тест','primary',()=>call('decide',{id:o.id,accept:true},'Тестовая заявка подтверждена.')),
               action('Отклонить','secondary',()=>call('decide',{id:o.id,accept:false},'Тестовая заявка отклонена.')));
      r.append(a);
    }
    return r;
  }
  const waiting=()=>state.orders.find(x=>x.status==='waiting');
  function tick(){
    const o=waiting();if(!o)return;
    const left=Math.max(0,Math.ceil((o.expiresAt-Date.now())/1000));
    $('timer').textContent=String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0');
    $('paid').disabled=left<=0;
    $('openLink').classList.toggle('disabled',left<=0);
    if(left<=0){$('openLink').removeAttribute('href');call('get')}
  }
  function render(){
    $('balance').textContent=money(state.balance);const w=waiting();
    $('wait').hidden=!w;$('setup').hidden=!!w;
    if(w){
      $('waitingAmount').textContent=money(w.amount);$('reference').textContent=w.id;
      $('openLink').href=core.validateLink(w.link);$('paid').onclick=()=>call('submit',{id:w.id},'Тестовая заявка отправлена в админку.');
      qr(w.link);tick();
    }else{qrKey='';$('qr').replaceChildren();$('openLink').removeAttribute('href')}
    const orders=state.orders,$orders=$('orders'),pending=orders.filter(x=>x.status==='review');
    $orders.replaceChildren(...(orders.length?orders.map(o=>row(o)):[el('p','fine','Новых тестовых заявок нет.')]));
    $('pendingCount').textContent=pending.length;
    $('queue').replaceChildren(...(pending.length?pending.map(o=>row(o,true)):[el('p','fine','Нет заявок на проверке.')]));
    $('adminHistory').replaceChildren(...(orders.length?orders.map(o=>row(o)):[el('p','fine','Журнал пока пуст.')]));
    if(view==='admin'&&document.activeElement!==$('link'))$('link').value=state.link;
    preset();
  }
  $('buyerTab').onclick=()=>role('buyer');$('adminTab').onclick=()=>role('admin');
  $('presets').onclick=e=>{const b=e.target.closest('[data-amount]');if(b){$('amount').value=b.dataset.amount;preset()}};
  $('amount').oninput=preset;
  $('create').onclick=()=>call('create',{amount:Number($('amount').value)});
  $('save').onclick=()=>call('settings',{link:$('link').value},'Тестовая ссылка сохранена.');
  $('reset').onclick=()=>{if(confirm('Очистить только тестовый баланс и тестовые заявки?'))call('reset',{},'Тестовые данные очищены.')};
  window.addEventListener('storage',e=>{if(!server&&e.key===core.KEY)call('get')});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)call('get')});
  setInterval(tick,250);
  if(server)setInterval(()=>{if(!document.hidden)call('get')},5000);
  render();call('get');
})();
