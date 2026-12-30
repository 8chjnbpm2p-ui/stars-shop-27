/* Telegram Mini App. UZS is a read-only statement. Invoices are issued by the bot in XTR. */
(()=>{
  "use strict";
  const demo = document.currentScript.dataset.fixture === "local" && location.hostname==="127.0.0.1";
  const el = id=>document.getElementById(id);
  const modal=el("s27WalletDialog"), open=el("s27WalletOpen"), out=document.createElement("section");
  out.id="mwOrders"; out.className="s27"; el("orderPanel").prepend(out);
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
    const data=await api("catalog");
    products=data.items.map(x=>({...x,sku:x.id}));
    return products;
  }
  const moneyUZS=v=>num(v)+" сум";
  const balanceSite="https://starsshopbot27.onrender.com/uzs/";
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

  // Пополнение баланса через сервер (/api/deposit/*)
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
  const practiceEntry=()=>'<section class="mwSiteMethods"><h3>'+t("Пополнение","To‘ldirish")+'</h3>'+
      btn("practice",t("Пополнение баланса","Balansni to‘ldirish"),true)+'</section>';
