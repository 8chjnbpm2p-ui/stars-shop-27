/* Telegram Mini App. UZS is a read-only statement. Invoices are issued by the bot in XTR. */
(()=>{
  "use strict";
  const demo = document.currentScript.dataset.fixture === "local" && location.hostname==="127.0.0.1";
  const el = id=>document.getElementById(id);
  const modal=el("s27WalletDialog"), open=el("s27WalletOpen"), out=document.createElement("section");
  out.id="mwOrders"; out.className="s27"; el("orderPanel").prepend(out);
  const t=(ru,uz)=>document.documentElement.lang==="uz"?uz:ru;
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&","<":"<",">":">",'"':""","'":"&#39;"})[c]);
  const num=v=>Number(v).toLocaleString("ru-RU");
  const date=v=>new Date(v).toLocaleString("ru-RU",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
  const nonce=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,"0")).join("");
  const banner=demo?'<p class="r-info">Тестовый режим · Без оплаты и выдачи реальных товаров</p>':"";
  const btn=(act,title,muted=false)=>`<button type="button" class="s27wallet-close ${muted?"mwLite":""}" data-mini="${esc(act)}">${esc(title)}</button>`;
  const row=(left,right)=>`<div class="mwRow"><span>${esc(left)}</span><strong>${esc(right)}</strong></div>`;
  const labels={
    topup:["Пополнение","To‘ldirish"],purchase:["Покупка","Xarid"],refund:["Возврат","Qaytarish"],
    pending:["На проверке","Tekshiruvda"],rejected:["Отклонено","Rad etilgan"],
    WAIT_PAYMENT:["Ожидает оплаты","To‘lov kutilmoqda"],WAIT_ADMIN:["Ожидает подтверждения","Tasdiq kutilmoqda"],
    PAID:["Оплачено","To‘langan"],PROCESSING:["В обработке","Jarayonda"],DELIVERED:["Выполнено","Bajarildi"],
    FAILED:["Ошибка","Xato"],CHECK_REFUND:["Сверка возврата","Qaytarish tekshirilmoqda"],
    REFUNDING:["Возвращаем Stars","Stars qaytarilmoqda"],REFUNDED:["Возвращено","Qaytarildi"],
    EXPIRED:["Срок счёта истёк","Hisob muddati o‘tgan"]
  };
  const badge=k=>labels[k]?t(...labels[k]):t("Проверяем","Tekshiryapmiz");
  let busy=false, selected, products=[], attempt="", generation=0, ordersRev=0, voucherTimer;
  function show(title,body){
    ++generation;clearTimeout(voucherTimer);
    modal.innerHTML=`<div class="s27wallet-heading"><h2 id="s27WalletTitle">${esc(title)}</h2>
      <button class="s27wallet-x" type="button" data-mini="close" aria-label="${t("Закрыть","Yopish")}">×</button></div>
      <div class="mwBody">${banner}${body}</div><div id="mwError" role="alert"></div>`;
    if(!modal.open)modal.showModal();
  }
  async function api(path,body){
    const raw=window.Telegram?.WebApp?.initData;
    if(!demo&&!raw)throw Error(t("Откройте магазин в Telegram.","Do‘konni Telegram orqali oching."));
    const headers=demo?{"X-Miro-Test":"local"}:{"X-Telegram-Init-Data":raw};
    const cfg={headers,credentials:"omit",cache:"no-store",redirect:"error"};
    if(body)Object.assign(cfg,{method:"POST",body:JSON.stringify(body),headers:{...headers,"Content-Type":"application/json"}});
    let res;try{res=await fetch((demo?"/local/stars/":API_BASE+"/api/retail/")+path,cfg)}catch{throw Error(t("Сервис временно недоступен.","Xizmat vaqtincha mavjud emas."));}
    if(res.status===403||res.status===401)throw Error(t("Откройте магазин в Telegram заново.","Telegramda do‘konni qayta oching."));
    if(res.status===404)throw Error(t("Продажи пока закрыты.","Savdo hozircha yopiq."));
    const data=await res.json();
    if(!res.ok)throw Error(t(data.error||"Сервис временно недоступен.","Ma’lumot, narx va holatni yangilang."));
    return data;
  }
  async function offers(){
    const data=await api("catalog");
    products=data.items.map(x=>({...x,sku:x.id}));
    return products;
  }
  const moneyUZS=v=>num(v)+" сум";
  const balanceSite="https://starsshopbot27.onrender.com/uzs/";
  // The context check controls presentation only; never enables real payments.
  const telegramMode=()=>window.S27XolisMode?.isTelegramContext(window)??true;
  function paymentMethods(){
    if(telegramMode())return `<section class="mwSiteMethods" aria-label="${t("Оплата","To‘lov")}">
      <h3>${t("Способы оплаты","To‘lov usullari")}</h3>
      <div class="s27wallet-method" aria-disabled="true"><i style="--method-color:#e9ae25">⭐</i>
        <span><b>Telegram Stars</b><small>${t("Оплата цифровых покупок","Raqamli xaridlar uchun")}</small></span></div>
    </section>`;
    return `<section class="mwSiteMethods" aria-label="${t("Способы оплаты на сайте","Saytdagi to‘lov usullari")}">
      <h3>${t("Способы оплаты на сайте","Saytdagi to‘lov usullari")}</h3>
      <div class="s27wallet-methods">
        <button type="button" class="s27wallet-method mwCardChoice" data-mini="xolis-test"><i style="--method-color:#169d58">X</i><span><b>Xolis <small class="mwMethodCurrency">UZS</small></b><small>${t("Оплата по ссылке / QR","Havola / QR orqali to‘lov")}</small></span><em class="mwMethodPending">${t("Тест","Sinov")}</em></button>
      </div>
      <p class="s27wallet-notice">${t("Тестовая среда. Реальные платежи и баланс не затрагиваются.","Sinov muhiti. Haqiqiy to‘lovlar va balans o‘zgarmaydi.")}</p>
    </section>`;
  }

  // Пополнение баланса (реквизиты + таймер 10 мин + подтверждение админом).
  let practiceLocal, practiceTick;
  function practiceState(action="get",data={}){
    if(!practiceLocal){let storage;try{storage=localStorage}catch{}practiceLocal=new window.S27PracticeWallet.Local(storage)}
    return practiceLocal.call(action,data);
  }
  const practiceEntry=()=>'<section class="mwSiteMethods"><h3>'+t("Пополнение","To‘ldirish")+'</h3>'+
      btn("practice",t("Пополнение баланса","Balansni to‘ldirish"),true)+'</section>';
  function practice(view="buyer",message=""){
    clearInterval(practiceTick);
    const s=practiceState(),w=s.orders.find(o=>o.status==="waiting");
    const status={waiting:"Ожидает",review:"На проверке",credited:"Зачислено",rejected:"Отклонено",expired:"Истекло"};
    const history=(list,admin)=>list.map(o=>'<article class="mwItem">'+row(moneyUZS(o.amount),status[o.status]||"—")+
       '<small>'+esc(o.id)+'</small>'+(admin&&o.status==="review"?btn("practice-approve:"+o.id,"Подтвердить")+btn("practice-reject:"+o.id,"Отклонить",true):"")+'</article>').join("")||'<p>Заявок пока нет.</p>';
    const top='<div class="mwPair">'+btn("practice","Покупатель",view==="admin")+btn("practice-admin","Админ-панель",view!=="admin")+'</div>';
    let body;
    if(view==="admin"){
      body='<form id="practiceSettings"><label>Реквизиты / Ссылка для оплаты<input id="practiceDetails" maxlength="200" required autocomplete="off" value="'+esc(s.details)+'" placeholder="Номер карты или ссылка на оплату"></label><p>Эти данные увидит покупатель при пополнении. Сохраняются для всех заявок.</p><button class="s27wallet-close" type="submit">Сохранить</button></form><h3>Заявки на проверке</h3>'+history(s.orders.filter(o=>o.status==="review"),true);
    }else{
      body='<div class="s27wallet-hero"><small>Баланс</small><strong>'+esc(moneyUZS(s.balance))+'</strong></div>'+
       (w?'<h3>Ожидание оплаты</h3>'+row("Сумма",moneyUZS(w.amount))+
        '<div id="practiceCountdown" role="timer" style="text-align:center;font-size:27px;font-weight:800">10:00</div>'+row("Реквизиты / Ссылка для оплаты",w.details)+
        btn("practice-submit:"+w.id,"Я оплатил"):'<form id="practiceCreate"><label>Сумма (сум)<input id="practiceAmount" type="number" min="1000" max="1000000" step="1000" inputmode="numeric" value="100000" required></label><button class="s27wallet-close" type="submit">Продолжить</button></form>')+
       '<h3>Мои заявки</h3>'+history(s.orders,false);
    }
    show(t("Пополнение баланса","Balansni to‘ldirish"),top+(message?'<p role="status">'+esc(message)+'</p>':"")+body+btn("wallet","Назад",true));
    if(w&&view==="buyer"){
      const update=()=>{const c=modal.querySelector("#practiceCountdown");if(!modal.open||!c){clearInterval(practiceTick);return}
        const left=Math.max(0,Math.ceil((w.expiresAt-Date.now())/1000));
        c.textContent=String(Math.floor(left/60)).padStart(2,"0")+":"+String(left%60).padStart(2,"0");
        if(!left){clearInterval(practiceTick);practice("buyer","Время истекло.");}};
      practiceTick=setInterval(update,250);update();
    }
  }
  async function wallet(page=0){
    const title=t("Кошелёк","Hamyon");
    show(title,`<p role="status">${t("Проверяем баланс…","Balans tekshirilmoqda…")}</p>`);
    const current=generation;
    let data=null;try{data=await api("wallet?page="+page)}catch{}
    if(generation!==current||!modal.open)return;
    const local=practiceState();
    // Основной баланс: сервер + подтверждённые пополнения (суммы, доступные для покупок).
    const mainBalance=data?Number(data.balance)||0:0;
    const creditedLocal=Number(local.balance)||0;
    const shown=data?mainBalance+creditedLocal:creditedLocal;
    const items=data?[...data.operations,...data.requests].sort((a,b)=>Date.parse(b.created)-Date.parse(a.created)):[];
    const html=`<div class="s27wallet-hero"><small>${t("Баланс","Balans")}</small><strong>${moneyUZS(shown)}</strong></div>`+
      (items.length?`<h3>${t("Операции","Amaliyotlar")}</h3>`:"")+
      items.map(r=>`<article class="mwItem">${row(badge(r.kind||r.state),num(r.amount)+" UZS")}<small>${date(r.created)} · ${esc(r.kind==="purchase"?r.ref.slice(0,10):(r.ref||r.id))}</small></article>`).join("")+
      (!data&&!creditedLocal?`<p>${t("Не удалось загрузить баланс.","Balans yuklanmadi.")}</p>`:"")+
      (page||data?.more?'<div class="mwPair">'+(page?btn("wallet:"+(page-1),"←",true):"")+(data?.more?btn("wallet:"+(page+1),"→",true):"")+"</div>":"");
    show(title,html+paymentMethods()+practiceEntry()+`<a class="s27wallet-close" style="display:block;text-align:center;text-decoration:none;box-sizing:border-box" href="${balanceSite}" target="_blank" rel="noopener noreferrer" data-mini="balance-site">${t("Баланс на сайте","Saytdagi balans")}</a>`);
  }
  function recipient(p){
    selected=p;attempt=nonce();
    const fields=p.fields.map(f=>`<label>${esc(f.label)}${f.options?.length?
      `<select name="${esc(f.key)}" required>${f.options.map(s=>`<option>${esc(s)}</option>`).join("")}</select>`:
      `<input name="${esc(f.key)}" required inputmode="${f.type==="number"?"numeric":"text"}" maxlength="64" autocomplete="off" autocapitalize="none" spellcheck="false">`}</label>`).join("");
    show(p.display.name,row(t("Сумма","Narxi"),num(p.xtr)+" XTR")+
      `<form id="miniRecipient">${fields}<p>${p.category==="rb"?t("Проверьте регион карты. Код появится в заказах.","Karta hududini tekshiring. Kod buyurtmalarda chiqadi."):t("Нужен только публичный ID. Не вводите пароли и коды.","Faqat ochiq ID kerak. Parol va kod kiritmang.")}</p>
      <button class="s27wallet-close" type="submit">${t("Проверить","Tekshirish")}</button></form>`);
  }
  function confirm(o){
    show(t("Проверьте заказ","Buyurtmani tekshiring"),
      `<div class="mwItem"><b>${esc(o.name)}</b><small>${Object.values(o.fields).map(esc).join(" · ")}</small></div>`+
      row(t("Получатель","Oluvchi"),o.nick)+row(t("К оплате","Jami"),num(o.xtr)+" XTR")+
      `<p>${t("Бот пришлёт счёт в чат. После оплаты заказ проверит владелец.","Bot chatga hisob yuboradi. To‘lovdan keyin egasi buyurtmani tekshiradi.")}</p>`+
      btn("invoice:"+o.id,demo?"Имитировать оплату":t("Получить счёт в Stars","Stars hisobini olish"))+
      btn("close",t("Отмена","Bekor qilish"),true));
  }
  async function orders(){
    const rev=++ordersRev;
    try{
      const data=demo?{orders:await api("orders"),actions_available:true}:await api("order-history");
      const list=data.orders;
      if(rev!==ordersRev)return;
      out.innerHTML=list.length?`<h3>${t("Заказы","Buyurtmalar")}</h3>`+list.map(o=>
        `<article class="mwItem">${row(o.name,num(o.xtr)+" XTR")}<small>${esc(o.nick)} · ${date(o.created*1000)}</small>
        <b>${badge(o.state)}</b><small>${esc(o.id)}</small>${data.actions_available&&o.state==="WAIT_PAYMENT"?btn("resume:"+o.id,t("Проверить счёт","Hisobni tekshirish"),true):""}
        ${data.actions_available&&o.state==="DELIVERED"&&o.category==="rb"?btn("voucher:"+o.id,t("Показать код","Kodni ko‘rish"),true):""}</article>`).join(""):
        `<p>${t("Заказов пока нет.","Hozircha buyurtma yo‘q.")}</p>`;
    }catch(e){if(rev===ordersRev)out.innerHTML=`<p>${t("Не удалось загрузить заказы.","Buyurtmalar yuklanmadi.")}</p>`}
  }
  async function run(task){
    if(busy)return;
    busy=true;modal.setAttribute("aria-busy","true");
    try{await task()}catch(e){
      show(t("Проверка","Tekshiruv"),`<p role="alert">${esc(e.message)}</p>`+btn("orders",t("Заказы","Buyurtmalar"))+btn("close",t("Закрыть","Yopish"),true));
    }finally{busy=false;modal.removeAttribute("aria-busy")}
  }
  document.addEventListener("click",ev=>{
    const b=ev.target.closest("[data-mini],[data-sku],#s27WalletOpen");
    if(!b||b.disabled)return;
    const [cmd,id]=(b===open?"wallet":b.dataset.mini||"buy").split(":");
    if(cmd==="practice"||cmd==="practice-admin"||cmd.startsWith("practice-")){
      const admin=cmd==="practice-admin"||cmd==="practice-approve"||cmd==="practice-reject";
      try{
        if(cmd==="practice-submit")practiceState("submit",{id});
        if(cmd==="practice-approve")practiceState("approve",{id});
        if(cmd==="practice-reject")practiceState("reject",{id});
        practice(admin?"admin":"buyer",cmd==="practice-submit"?"Заявка отправлена на проверку.":cmd==="practice-approve"?"Сумма зачислена на баланс.":cmd==="practice-reject"?"Заявка отклонена.":"");
      }catch(e){practice(admin?"admin":"buyer",e.message)}
      return;
    }
    if(cmd==="xolis-test"){
      if(!telegramMode())window.location.assign(new URL("./xolis-test.html",window.location.href).href);
      return;
    }
    if(cmd==="balance-site"){
      if(window.Telegram?.WebApp?.openLink)window.Telegram.WebApp.openLink(balanceSite);
      else window.open(balanceSite,"_blank","noopener,noreferrer");
      return;
    }
    run(async()=>{
      if(cmd==="wallet")return wallet(Number(id||0));
      if(cmd==="buy"){
        const p=products.find(o=>o.sku===b.dataset.sku);
        if(p?.available)recipient(p);
        return;
      }
      if(cmd==="orders"||cmd==="shop"){modal.close();showPage(cmd);return}
      if(cmd==="refresh")return orders();
      if(cmd==="resume"){
        const o=(await api("orders")).find(x=>x.id===id);
        if(o?.state==="WAIT_PAYMENT")confirm(o);else await orders();
      }
      if(cmd==="invoice"){
        await api("invoice",{id});
        show(t("Счёт в Stars","Stars hisobi"),`<p role="status">${demo?"Тестовая оплата принята":t("Счёт запрошен. Проверьте чат с ботом и статус заказа. Повторно оплачивать заказ не нужно.","Hisob so‘raldi. Bot chatini va buyurtma holatini tekshiring. Qayta to‘lamang.")}</p>`+btn("orders",t("Мои заказы","Buyurtmalarim")));
      }
      if(cmd==="voucher"){
        const v=await api("voucher",{id});
        if(document.hidden)return;
        show(t("Код карты","Karta kodi"),v.codes.map(c=>`<code>${esc(c)}</code>`).join(""));
        voucherTimer=setTimeout(()=>modal.close(),30000);
      }
    });
  });
  modal.addEventListener("submit",e=>{
    e.preventDefault();
    if(e.target.id==="practiceSettings"||e.target.id==="practiceCreate"){
      const admin=e.target.id==="practiceSettings";
      try{
        practiceState(admin?"settings":"create",admin?{details:modal.querySelector("#practiceDetails").value}:{amount:Number(modal.querySelector("#practiceAmount").value)});
        practice(admin?"admin":"buyer",admin?"Сохранено.":"");
      }catch(err){practice(admin?"admin":"buyer",err.message)}
      return;
    }
    if(e.target.id!=="miniRecipient")return;
    const fields=Object.fromEntries(new FormData(e.target)), rev=generation;
    run(async()=>{
      const o=await api("quote",{sku:selected.id,fields,version:selected.version,attempt});
      if(rev===generation&&modal.open)confirm(o);
    });
  });
  modal.addEventListener("close",()=>{if(!modal.open){++generation;modal.replaceChildren();clearTimeout(voucherTimer);clearInterval(practiceTick)}});
  const refresh=()=>{if(!document.hidden&&!busy&&!modal.open&&!el("orderPanel").classList.contains("hidden"))orders()};
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&modal.querySelector("code"))modal.close();else refresh()});
  setInterval(refresh,15000);
  window.MiroWallet={offers,orders,banner,xtr:true};
})();
