/* Telegram Mini App. UZS is a read-only statement. New Stars checkout is disabled. */
(()=>{
  "use strict";
  const demo = document.currentScript.dataset.fixture === "local" && location.hostname==="127.0.0.1";
  const el = id=>document.getElementById(id);
  const modal=el("s27WalletDialog"), open=el("s27WalletOpen"), out=document.createElement("section");
  out.id="mwOrders"; out.className="s27"; el("orderPanel").prepend(out);
  const cartPanel=document.createElement("section"),historyPanel=document.createElement("section");
  cartPanel.id="s27CartPanel"; historyPanel.id="mwOrderHistory";
  out.append(cartPanel,historyPanel);
  const t=(ru,uz)=>document.documentElement.lang==="uz"?uz:ru;
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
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
    return [];
  }
  const moneyUZS=v=>num(v)+" сум";
  const balanceSite="https://starsshopbot27.onrender.com/uzs/";
  // The context check controls presentation only; never enables real payments.
  const telegramMode=()=>window.S27XolisMode?.isTelegramContext(window)??true;
  function paymentMethods(){
    if(telegramMode())return "";
    return `<section class="mwSiteMethods" aria-label="${t("Способы оплаты на сайте","Saytdagi to‘lov usullari")}">
      <h3>${t("Способы оплаты на сайте","Saytdagi to‘lov usullari")}</h3>
      <div class="s27wallet-methods">
        <button type="button" class="s27wallet-method mwCardChoice" data-mini="xolis-test"><i style="--method-color:#169d58">X</i><span><b>Xolis <small class="mwMethodCurrency">UZS</small></b><small>${t("Оплата по ссылке / QR","Havola / QR orqali to‘lov")}</small></span><em class="mwMethodPending">${t("Тест","Sinov")}</em></button>
      </div>
      <p class="s27wallet-notice">${t("Тестовая среда. Реальные платежи и баланс не затрагиваются.","Sinov muhiti. Haqiqiy to‘lovlar va balans o‘zgarmaydi.")}</p>
    </section>`;
  }

  // Пополнение баланса через сервер (/api/deposit/*): заявки между телефонами, уведомление админу.
  let practiceTick, depositCache=null;
  const depositBase=()=>{
    const base=(typeof API_BASE==="string"&&API_BASE)?API_BASE.replace(/\/$/,""):"https://starsshopbot27.onrender.com";
    return base+"/api/deposit";
  };
  async function depositApi(path,body){
    const raw=window.Telegram?.WebApp?.initData;
    if(!demo&&!raw)throw Error(t("Откройте магазин в Telegram.","Do‘konni Telegram orqali oching."));
    const headers=demo?{"X-Miro-Test":"local","Content-Type":"application/json"}:{"X-Telegram-Init-Data":raw,"Content-Type":"application/json"};
    const cfg={headers,credentials:"omit",cache:"no-store",redirect:"error"};
    if(body!==undefined)Object.assign(cfg,{method:"POST",body:JSON.stringify(body)});
    let res;try{res=await fetch(depositBase()+path,cfg)}catch{throw Error(t("Нет связи с сервером пополнения.","To‘ldirish serveriga ulanib bo‘lmadi."));}
    const data=await res.json().catch(()=>({}));
    if(res.status===401||res.status===403)throw Error(data.error||t("Нет доступа.","Ruxsat yo‘q."));
    if(!res.ok)throw Error(data.error||t("Ошибка сервера.","Server xatosi."));
    return data;
  }
  async function loadDepositState(){
    const data=await depositApi("/state");
    depositCache=data;
    return data;
  }
  const practiceEntry=()=>btn("practice",t("Пополнить баланс","Balansni to‘ldirish"));
  const copyField=(label,value,copyValue)=>`<div style="display:grid;gap:6px;min-width:0">
    <small>${esc(label)}</small>
    <div style="display:flex;align-items:center;gap:10px;min-width:0">
      <strong style="font-size:16px;min-width:0;flex:1;overflow-wrap:anywhere;white-space:pre-wrap">${esc(value)}</strong>
      <button type="button" class="s27wallet-close mwLite" data-mini="practice-copy" data-copy-value="${esc(copyValue)}" style="width:auto;flex-shrink:0;padding:9px 10px;font-size:12px">${t("Скопировать","Nusxalash")}</button>
    </div>
  </div>`;
  function waitingCard(w){
    return `<article class="mwItem" style="gap:14px;padding:16px;border-color:var(--amber-edge,#eae7de)">
      ${copyField(t("Сумма","Summa"),moneyUZS(w.amount),String(w.amount))}
      <small>${t("Переведите ровно эту сумму, до последнего сума.","Aynan shu summani, so‘migacha o‘tkazing.")}</small>
      <div style="height:1px;background:var(--amber-edge,#eae7de)"></div>
      ${copyField(t("Реквизиты / ссылка","Rekvizitlar / havola"),w.details,w.details)}
      <div style="border-radius:12px;background:var(--amber-soft,#fff3d5);color:var(--amber-ink,#3c2a0a);padding:10px;text-align:center">
        <small>${t("Осталось времени","Qolgan vaqt")}</small>
        <div id="practiceCountdown" role="timer" style="font-size:27px;font-weight:800;font-variant-numeric:tabular-nums">10:00</div>
      </div>
      <div role="status" id="practiceCopyStatus" aria-live="polite" style="font-size:13px;text-align:center;min-height:1em"></div>
    </article>`;
  }
  async function copyPractice(target){
    const value=target.getAttribute("data-copy-value")||"";
    let copied=false;
    try{
      if(!navigator.clipboard?.writeText)throw Error("clipboard");
      await navigator.clipboard.writeText(value);
      copied=true;
    }catch{
      const input=document.createElement("textarea");
      input.value=value;input.readOnly=true;
      input.style.cssText="position:fixed;left:0;top:0;opacity:0;pointer-events:none";
      modal.append(input);input.focus();input.select();input.setSelectionRange(0,input.value.length);
      try{copied=document.execCommand("copy")}catch{}
      input.remove();
    }
    if(!target.isConnected)return;
    const status=modal.querySelector("#practiceCopyStatus");
    if(copied){
      target.textContent=t("Скопировано!","Nusxalandi!");
      if(status)status.textContent=t("Скопировано!","Nusxalandi!");
      setTimeout(()=>{if(target.isConnected)target.textContent=t("Скопировать","Nusxalash")},1800);
    }else if(status)status.textContent=t("Не удалось скопировать. Выделите текст вручную.","Nusxalab bo‘lmadi. Matnni qo‘lda belgilang.");
  }
  const amountPresets=[10000,50000,100000,200000,500000,1000000];
  const formatAmount=value=>String(value).replace(/\B(?=(\d{3})+(?!\d))/g," ");
  const readAmount=input=>Number(input.value.replace(/\s/g,""));
  function amountForm(){
    return `<form id="practiceCreate">
      <label>${t("Сумма (сум)","Summa (so‘m)")}
        <input id="practiceAmount" type="text" inputmode="numeric" autocomplete="off" value="100 000" required>
      </label>
      <div aria-label="${t("Быстрый выбор суммы","Summani tez tanlash")}" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:4px 0 8px">
        ${amountPresets.map(value=>`<button type="button" data-mini="practice-amount:${value}" aria-pressed="${value===100000}" class="s27wallet-close ${value===100000?"":"mwLite"}" style="font-size:13px;white-space:nowrap;padding:11px 3px;min-width:0">${formatAmount(value)}</button>`).join("")}
      </div>
      <button class="s27wallet-close" type="submit">${t("Продолжить","Davom etish")}</button>
    </form>`;
  }
  function syncAmount(input, preset){
    const raw=preset===undefined?input.value.replace(/\s/g,""):String(preset);
    const caret=input.selectionStart??input.value.length;
    const digitsBefore=input.value.slice(0,caret).replace(/\s/g,"").length;
    const numeric=/^\d+$/.test(raw);
    if(numeric){
      input.value=formatAmount(raw);
      if(preset===undefined){
        let pos=0,count=0;
        while(pos<input.value.length&&count<digitsBefore){if(input.value[pos]!==" ")count++;pos++}
        input.setSelectionRange(pos,pos);
      }
    }
    const value=numeric?Number(raw):NaN;
    const valid=Number.isSafeInteger(value)&&value>=1000&&value<=1000000&&value%1000===0;
    input.setCustomValidity(input.value&&!valid?t("Введите сумму от 1 000 до 1 000 000, кратную 1 000.","1 000 dan 1 000 000 gacha, 1 000 ga karrali summa kiriting."):"");
    modal.querySelectorAll('[data-mini^="practice-amount:"]').forEach(button=>{
      const selected=valid&&Number(button.dataset.mini.split(":")[1])===value;
      button.setAttribute("aria-pressed",String(selected));
      button.classList.toggle("mwLite",!selected);
    });
    return valid;
  }
  function renderDeposit(view,s,message){
    clearInterval(practiceTick);
    const w=s.waiting||(s.orders||[]).find(o=>o.status==="waiting");
    const status={waiting:"Ожидает",review:"На проверке",credited:"Зачислено",rejected:"Отклонено",expired:"Истекло"};
    const history=(list,admin)=>list.map(o=>'<article class="mwItem">'+row(moneyUZS(o.amount),status[o.status]||"—")+
       '<small>'+esc(o.id)+'</small>'+(admin&&o.status==="review"?btn("practice-approve:"+o.id,"Подтвердить")+btn("practice-reject:"+o.id,"Отклонить",true):"")+'</article>').join("")||'<p>Заявок пока нет.</p>';
    // Server checks the signed Telegram user ID against ADMIN_ID; never trust initDataUnsafe for permissions.
    const isAdmin=s.is_admin===true;
    if(view==="admin"&&!isAdmin)view="buyer";
    const top=isAdmin?'<div class="mwPair">'+btn("practice","Покупатель",view==="admin")+btn("practice-admin","Админ-панель",view!=="admin")+'</div>':"";
    let body;
    if(view==="admin"){
      body='<form id="practiceSettings"><label>Реквизиты / Ссылка для оплаты<input id="practiceDetails" maxlength="200" required autocomplete="off" value="'+esc(s.details||"")+'" placeholder="Номер карты или ссылка на оплату"></label><p>Сохраняется на сервере и показывается всем покупателям.</p><button class="s27wallet-close" type="submit">Сохранить</button></form><h3>Заявки на проверке</h3>'+history(s.review||[],true);
    }else{
      const expiresAt=w?(Date.parse(w.expires_at||w.expiresAt)||0):0;
      body='<div class="s27wallet-hero"><small>Баланс</small><strong>'+esc(moneyUZS(s.balance||0))+'</strong></div>'+
       (w?'<h3>Ожидание оплаты</h3>'+waitingCard(w)+
        btn("practice-submit:"+w.id,"Я оплатил"):amountForm())+
       '<h3>Мои заявки</h3>'+history(s.orders||[],false);
    }
    show(t("Пополнение баланса","Balansni to‘ldirish"),top+(message?'<p role="status">'+esc(message)+'</p>':"")+body+btn("wallet","Назад",true));
    if(w&&view==="buyer"){
      const expiresAt=Date.parse(w.expires_at||w.expiresAt)||0;
      const update=()=>{const c=modal.querySelector("#practiceCountdown");if(!modal.open||!c){clearInterval(practiceTick);return}
        const left=Math.max(0,Math.ceil((expiresAt-Date.now())/1000));
        c.textContent=String(Math.floor(left/60)).padStart(2,"0")+":"+String(left%60).padStart(2,"0");
        if(!left){clearInterval(practiceTick);practice("buyer","Время истекло.");}};
      practiceTick=setInterval(update,250);update();
    }
  }
