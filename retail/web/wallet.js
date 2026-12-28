/* Standalone only. All prices, revisions, recipients and balances come from PostgreSQL. */
(()=>{
  "use strict";
  const demo=document.currentScript.dataset.demo==="true";
  const direct=document.currentScript.dataset.direct==="true";
  const $=id=>document.getElementById(id), modal=$("s27WalletDialog"), open=$("s27WalletOpen");
  const lang=()=>document.documentElement.lang==="uz"?"uz":"ru";
  const t=(ru,uz)=>lang()==="uz"?uz:ru;
  const esc=v=>String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const cash=n=>Number(n).toLocaleString("ru-RU")+" UZS";
  const btn=(a,s,secondary=false)=>`<button type="button" class="s27wallet-close ${secondary?"mwLite":""}" data-mw="${esc(a)}">${esc(s)}</button>`;
  const amt=(label,n)=>`<div class="mwRow"><span>${esc(label)}</span><strong>${esc(cash(n))}</strong></div>`;
  const nonce=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,"0")).join("");
  const fmtDate=s=>new Date(s).toLocaleString(lang()==="uz"?"uz-UZ":"ru-RU",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
  const fields=o=>Object.values(o.fields).map(esc).join(" · ");
  const isMini=!!(window.Telegram?.WebApp?.initData||/tgWebApp(Data|Platform)=/.test(location.hash)||window!==top);
  const label=()=>t("Корзина","Savat");
  const banner=demo?'<div class="r-info">Тестовый режим · Без денежных переводов</div>':"";
  let state=null, products=[], active=null, busy=false, pending="", historyPage=0, tracking=null;
  function header(){
    const count=state?.cart.items.length||0;
    open.querySelector("span").textContent=count?label()+" · "+count:state?.direct?label():state?cash(state.balance):t("Баланс","Balans");
    open.setAttribute("aria-label",t("Кошелёк и корзина","Hamyon va savat"));
  }
  function show(title,html){
    modal.innerHTML=`<div class="s27wallet-heading"><h2 id="s27WalletTitle">${esc(title)}</h2><button type="button" class="s27wallet-x" aria-label="${t("Закрыть","Yopish")}" data-mw="close">×</button></div><div class="mwBody">${banner}${html}</div><div role="alert" id="mwError"></div>`;
    if(!modal.open)modal.showModal();
    modal.scrollTop=0;
  }
  async function api(action,body={}){
    if(isMini)throw Error(t("В Telegram для цифровых товаров используются Stars.","Telegramdagi raqamli mahsulotlar uchun Stars ishlatiladi."));
    const res=await fetch("./api/"+action,{method:"POST",headers:{"Content-Type":"application/json","X-Shop":"web"},credentials:"same-origin",cache:"no-store",body:JSON.stringify(body)});
    const data=await res.json();
    if(res.status===401){state=null;header();throw Object.assign(Error("login"),{login:true});}
    if(!res.ok)throw Object.assign(Error(data.error||"Ошибка"),{changed:res.status===409});
    return data;
  }
  async function account(){
    state=await api("account",{lang:lang()});
    header();
  }
  function login(){
    show(t("Вход в магазин","Do‘konga kirish"),`<p>${t("Войдите через Telegram, чтобы открыть свои заказы и баланс.","Buyurtmalar va balansni ko‘rish uchun Telegram orqali kiring.")}</p>`+btn("login",t("Войти через Telegram","Telegram orqali kirish")));
  }
  async function run(fn){
    if(busy)return;
    busy=true;
    modal.setAttribute("aria-busy","true");
    try{await fn();}
    catch(e){
      if(e.login){$("mwOrders").replaceChildren();login();return;}
      if(!modal.open)show(t("Магазин","Do‘kon"),"");
      $("mwError").textContent=lang()==="ru"?e.message:t("","Amal bajarilmadi. Ma’lumotlar, narx va balansni tekshiring.");
      if(e.changed)$("mwError").insertAdjacentHTML("beforeend",btn("sync",t("Проверить корзину","Savatni tekshirish"),true));
    }finally{busy=false;modal.removeAttribute("aria-busy");}
  }
  function follow(id){
    clearInterval(tracking);
    let ticks=0;
    tracking=setInterval(async()=>{
      if(!modal.open||++ticks>90){clearInterval(tracking);return}
      if(busy||document.hidden||!modal.querySelector("[data-mw=deposit]"))return;
      try{
        const fresh=await api("history",{page:0});
        const entry=fresh.topups.find(x=>x.id===id);
        if(!entry||entry.state==="pending"||!modal.open||busy||!modal.querySelector("[data-mw=deposit]"))return;
        clearInterval(tracking);
        state={...state,...fresh};header();wallet(badge(entry.state)+" · № "+entry.id);
      }catch{clearInterval(tracking)}
    },4000);
  }
  function wallet(note=""){
    const items=state.cart.items,total=items.reduce((s,i)=>s+i.price,0);
    const body=`${state.direct?"":`<div class="s27wallet-hero"><small>${t("Баланс магазина","Do‘kon balansi")} · ID ${esc(state.uid)}</small><strong>${cash(state.balance)}</strong></div>`}
     ${note?`<p role="status">${esc(note)}</p>`:""}
     <div class="mwPair">${state.instructions&&!state.direct?btn("deposit",t("Пополнить","To‘ldirish")):""}${btn("history",t("История","Tarix"),true)}</div>
     <h3>${label()} · ${items.length}</h3>`+
     items.map((i,k)=>`<section class="mwItem"><div class="mwRow"><b>${esc(i.name)}</b><button class="mwDelete" data-mw="del:${k}" aria-label="${t("Убрать","Olib tashlash")}">×</button></div>
         <div class="mwRow"><span>${esc(i.nick)}</span><strong>${cash(i.price)}</strong></div><small>${fields(i)}</small></section>`).join("")+
     (items.length?amt(t("К оплате","Jami"),total)+
       (!state.direct&&state.balance<total?amt(t("Не хватает","Yetishmaydi"),total-state.balance):"")+
       btn("refresh",t("Обновить цены и получателей","Narx va oluvchilarni yangilash"),true)+
       ((state.direct||state.balance>=total)&&state.cart.fresh?btn("checkout",t("Оплатить ","To‘lash ")+cash(total)):""):
       `<p>${t("Корзина пока пуста.","Savat hozircha bo‘sh.")}</p>`)+
       btn("close",t("К покупкам","Xaridlarni davom ettirish"),true)+btn("logout",t("Выйти из аккаунта","Hisobdan chiqish"),true);
    show(state.direct?label():t("Кошелёк","Hamyon"),body);
  }
  let directChoice=null,cardClock=null;
  function cardDetails(order){
    const c=order.card_payment;
    if(!c||c.enabled!==true||c.method!=="business_card_transfer"||typeof c.id!=="string"||!c.id||typeof c.recipient!=="string"||!c.recipient.trim()||typeof c.number!=="string"||!/^\d{16}$/.test(c.number.replace(/\s/g,""))||!Number.isFinite(Date.parse(c.expires_at))||Date.parse(c.expires_at)<=Date.now())return null;
    return c;
  }
  function cardPayment(order){
    const c=cardDetails(order);
    if(!c){directPayment(order);return;}
    const number=c.number.replace(/\s/g,""),formatted=number.replace(/(.{4})(?=.)/g,"$1 ");
    show(t("Ждём оплату","To‘lov kutilmoqda"),`
      <section class="mwPayAmount"><div class="mwPayCaption">${t("Сумма оплаты","To‘lov miqdori")}</div><div class="mwPayTotal"><strong>${Number(order.amount).toLocaleString("ru-RU")}</strong><span>UZS</span></div><small>№ ${esc(order.id)}</small></section>
      <section class="mwTransfer"><h3>${t("Переведите на карту","Kartaga o‘tkazing")}</h3><p>${t("Переведите точную сумму. Мы проверим фактическое поступление перед выполнением заказа.","Aniq summani o‘tkazing. Buyurtma bajarilishidan oldin to‘lov tekshiriladi.")}</p>
      <div class="mwTransferField"><small>${t("Карта","Karta")} · ${esc(c.network||"UZS")}</small><div class="mwTransferRow"><b class="mwTransferNumber">${esc(formatted)}</b><button type="button" class="mwCopy" data-mw-copy="${esc(number)}">${t("Копировать","Nusxalash")}</button></div></div>
      <div class="mwTransferField"><small>${t("Получатель","Qabul qiluvchi")}</small><b>${esc(c.recipient)}</b></div>
      <div class="mwTransferField"><small>${t("Сумма перевода","O‘tkazma miqdori")}</small><div class="mwTransferRow"><b class="mwTransferAmount">${cash(order.amount)}</b><button type="button" class="mwCopy" data-mw-copy="${esc(order.amount)}">${t("Копировать","Nusxalash")}</button></div></div>
      <div class="mwTransferRow"><small>${t("Осталось времени","Qolgan vaqt")}</small><b id="mwCardClock" class="mwTransferClock"></b></div>
      <p role="status" id="mwCopyStatus">${t("Ожидаем перевод","O‘tkazma kutilmoqda")}</p></section>
      <form id="mwDirect" data-order="${esc(order.id)}" data-method="business_card_transfer" data-payment-id="${esc(c.id)}"><label>${t("Номер операции","Operatsiya raqami")}<input required name="reference" minlength="6" maxlength="64" autocomplete="off"></label><button class="s27wallet-close">${t("Я оплатил","To‘ladim")}</button></form>`+btn("payment-methods",t("Назад","Orqaga"),true));
    clearInterval(cardClock);
    const tick=()=>{
      const clock=$("mwCardClock");
      if(!clock||!modal.open){clearInterval(cardClock);return;}
      const left=Math.max(0,Math.ceil((Date.parse(c.expires_at)-Date.now())/1000));
      clock.textContent=String(Math.floor(left/60)).padStart(2,"0")+":"+String(left%60).padStart(2,"0");
      if(left===0){clearInterval(cardClock);modal.querySelector("#mwDirect button").disabled=true;$("mwCopyStatus").textContent=t("Срок оплаты истёк. Создайте новый заказ.","To‘lov muddati tugadi. Yangi buyurtma yarating.");}
    };
    tick();cardClock=setInterval(tick,1000);
  }
  function directPayment(order){
    clearInterval(cardClock);directChoice=order;
    if(order.state!=="quoted") {show(t("Заказ","Buyurtma"),`<p>№ ${esc(order.id)} · ${badge(order.state)}</p>`+btn("history",t("Заказы","Buyurtmalar"),true));return;}
    if(!order.payment_url)throw Error(t("Оплата пока недоступна.","To‘lov mavjud emas."));
    const url=new URL(order.payment_url);
    if(url.protocol!=="https:")throw Error("Некорректная платёжная ссылка");
    show(t("Оплата заказа","Buyurtma to‘lovi"),`
      <section class="mwPayAmount"><div class="mwPayCaption">${t("Сумма оплаты","To‘lov miqdori")}</div><div class="mwPayTotal"><strong>${Number(order.amount).toLocaleString("ru-RU")}</strong><span>UZS</span></div><small>№ ${esc(order.id)}</small></section>
      <fieldset class="mwPayMethods"><legend class="mwPayCaption">${t("Способ оплаты","To‘lov usuli")}</legend>
        <label class="mwPayMethod"><input type="radio" name="mwPayMethod" value="xolis" checked><span class="mwPayIcon mwPayXolis" aria-hidden="true" style="overflow:hidden"><img src="https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/1b/6c/de/1b6cdec7-7cf1-bfec-820a-c0c711755b95/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png/512x512bb.png" alt="" referrerpolicy="no-referrer" width="44" height="44" style="display:block;width:100%;height:100%;object-fit:cover;border-radius:inherit"></span><span class="mwPayText"><b>Xolis <em>UZS</em></b><small>${t("Оплата по ссылке","Havola orqali to‘lov")}</small></span><span class="mwPayDot" aria-hidden="true"></span></label>
        <label class="mwPayMethod"><input type="radio" name="mwPayMethod" value="card" ${cardDetails(order)?"":"disabled"}><span class="mwPayIcon mwPayCard" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M7 15h4"/></svg></span><span class="mwPayText"><b>${t("Перевод на карту","Kartaga o‘tkazma")} <em>UZS</em></b><small>${cardDetails(order)?t("Перевод по реквизитам","Rekvizitlar orqali o‘tkazma"):t("Не подключён","Ulanmagan")}</small></span><span class="mwPayDot" aria-hidden="true"></span></label>
      </fieldset>
      <a class="s27wallet-close mwPayLink" href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">${t("Оплатить","To‘lash")} · ${cash(order.amount)}</a>
      <form id="mwDirect" data-order="${esc(order.id)}"><label>${t("Номер операции","Operatsiya raqami")}<input required name="reference" minlength="6" maxlength="64" autocomplete="off"></label><button class="s27wallet-close mwLite">${t("Я оплатил","To‘ladim")}</button></form>`+btn("history",t("Мои заказы","Buyurtmalar"),true));
  }
  function deposit(){
    pending=nonce();
    show(t("Пополнение","Balansni to‘ldirish"),`<p>${esc(state.instructions)}</p>
    <form id="mwDeposit"><label>${t("Сумма в UZS","Miqdor, UZS")}<input required type="number" inputmode="numeric" name="amount" min="1000" step="1" max="100000000"></label><div class="s27wallet-presets">${[50000,100000,250000,500000,1000000].map(n=>`<button type="button" data-mw-amount="${n}" aria-pressed="false">${n.toLocaleString("ru-RU")}</button>`).join("")}</div><div class="s27wallet-methods"><div class="s27wallet-method"><i style="--method-color:#c79a33">↔</i><span><b>${t("Сверка в банке","Bank orqali tekshirish")}</b><small>${t("Подтверждение владельцем по фактической операции","Egasi operatsiyani tekshiradi")}</small></span></div></div>
    <label>${t("Номер операции в банке","Bankdagi operatsiya raqami")}<input required name="reference" autocomplete="off" minlength="6" maxlength="64"></label>
    <p>${t("Укажите только номер операции. Не вводите номер карты, пароль или код из SMS. Зачисление после сверки в банке.","Faqat operatsiya raqamini yozing. Karta raqami, parol yoki SMS kodini kiritmang. Balans bank tekshiruvidan so‘ng to‘ldiriladi.")}</p>
    <button class="s27wallet-close">${t("Отправить заявку","Ariza yuborish")}</button></form>`+btn("wallet",t("Назад","Orqaga"),true));
  }
  function recipient(item){
    active=item;
    const inputs=item.fields.map(f=>{
      const name=esc(f.key);
      const title=f.key==="region"?t("Регион карты","Karta hududi"):f.key==="server"?t("Сервер","Server"):f.key==="username"?"Telegram username":esc(f.label);
      return `<label>${title}${f.options.length?`<select name="${name}" required>${f.options.map(v=>`<option>${esc(v)}</option>`).join("")}</select>`:
        `<input required maxlength="64" name="${name}" inputmode="${f.type==="number"?"numeric":"text"}" autocapitalize="none" autocomplete="off" spellcheck="false">`}</label>`;
    }).join("");
    show(item.name,amt(t("Стоимость","Narxi"),item.price)+`<form id="mwRecipient">${inputs}<p>${item.category==="rb"?t("Код появится в истории. Проверьте регион карты.","Kod tarixda ko‘rinadi. Karta hududini tekshiring."):t("Проверим получателя до оплаты. Пароль не нужен.","To‘lovdan oldin oluvchini tekshiramiz. Parol kerak emas.")}</p>
      <button class="s27wallet-close">${t("Добавить в корзину","Savatga qo‘shish")}</button></form>`);
  }
  const badges={
    quoted:["Ожидает оплаты","To‘lov kutilmoqda"],approved:["Оплата подтверждена","To‘lov tasdiqlandi"],queued:["В очереди","Navbatda"],sent:["Отправлен","Yuborildi"],pending:["На проверке","Tekshirilmoqda"],
    credited:["Зачислено","Hisobga tushdi"],rejected:["Отклонено","Rad etildi"],delivered:["Выполнено","Bajarildi"],
    refunded:["Возврат","Qaytarildi"],review:["Сверка","Tekshiruv"],purchase:["Покупка","Xarid"],refund:["Возврат","Qaytarish"],topup:["Пополнение","To‘ldirish"]
  };
  const badge=k=>t(...badges[k]);
  async function history(page=0,inside=true){
    const data=await api("history",{page});
    state={...state,...data};header();historyPage=page;
    const rows=data.orders.map(o=>`<div class="mwItem">${amt(o.name,o.price)}<div class="mwRow"><span>${esc(o.nick)}</span><b>${badge(o.state)}</b></div>
     <small>${fmtDate(o.created)} · ${esc(o.id)} · ${esc(o.sale.slice(0,10))}</small>
     ${o.category==="rb"&&o.state==="delivered"?btn("code:"+o.id,t("Показать код","Kodni ko‘rish"),true):""}</div>`).join("");
    const direct=(data.direct_orders||[]).map(o=>`<div class="mwItem">${amt(badge(o.state),o.amount)}<small>№ ${esc(o.id)}</small>${o.state==="quoted"?btn("direct:"+o.id,t("Оплатить заказ","To‘lash"),true):""}</div>`).join("");
    const body=`<h3>${t("Заказы","Buyurtmalar")}</h3>`+direct+(rows||`<p>${t("Здесь появятся заказы.","Buyurtmalar shu yerda ko‘rinadi.")}</p>`)+
       (inside&&!state.direct?`<h3>${t("Заявки","Arizalar")}</h3>`+data.topups.map(r=>`<div class="mwItem">${amt(badge(r.state),r.amount)}<small>${esc(r.id)} · ${fmtDate(r.created)}</small></div>`).join("")+
       `<h3>${t("Операции","Amaliyotlar")}</h3>`+data.operations.map(r=>`<div class="mwItem">${amt(badge(r.kind),r.amount)}<small>${fmtDate(r.created)} · ${esc(r.ref.slice(0,r.kind==="purchase"?10:28))}</small></div>`).join(""):"")+
       (page?btn("prev","←",true):"")+btn("reload",t("Обновить","Yangilash"),true)+(data.more?btn("next","→",true):"");
    if(inside)show(t("История","Tarix"),body+btn("wallet",t("Кошелёк","Hamyon"),true));
    else $("mwOrders").innerHTML=body;
  }
  function orders(){run(async()=>{await history(0,false);});}
  async function action(k){
    const [op,v]=k.split(":");
    switch(op){
      case "login": if(direct){location.assign("/uzs/");break;} location.assign((await api("login")).url);break;
      case "logout": await api("logout");state=null;$("mwOrders").replaceChildren();header();modal.close();showPage("shop");break;
      case "wallet":await account();wallet();break;
      case "deposit":
        await account();
        if(state.instructions)deposit();
        else wallet(t("Пополнение временно недоступно.","Balansni to‘ldirish vaqtincha mavjud emas."));
        break;
      case "history":await history();break;
      case "next":case "prev":case "reload":await history(historyPage+({next:1,prev:-1,reload:0})[op],modal.open);break;
      case "del":case "refresh":case "sync":{
        if(op==="sync"){await account();wallet();break;}
        Object.assign(state,await api("edit",{rev:state.cart.rev,action:op==="del"?"remove":"refresh",index:op==="del"?Number(v):undefined}));
        header();wallet();break;
      }
      case "checkout":{
        const order=await api("checkout",{rev:state.cart.rev});
        if(state.direct){directPayment(order);break;}
        await account();wallet(t("Заказ принят. Статус в истории.","Buyurtma qabul qilindi. Holati tarixda.")+" № "+order.id.slice(0,10));break;
      }
      case "direct": directPayment(await api("direct-status",{id:v}));break;
      case "payment-methods": if(directChoice)directPayment(directChoice);break;
      case "code":{
        const out=await api("voucher",{id:v}); if(document.hidden)return;
        setTimeout(()=>{if(modal.querySelector("code"))modal.close()},30000);
        show(t("Код карты","Karta kodi"),out.codes.map(code=>`<code>${esc(code)}</code>`).join("")+btn("history",t("История","Tarix"),true));
        break;
      }
    }
  }
  document.addEventListener("click",e=>{
    const target=e.target.closest("[data-mw],[data-sku],#s27WalletOpen");
    if(!target||target.disabled)return;
    e.preventDefault();
    if(target.dataset.mw==="close"){modal.close();return;}
    run(async()=>{
      if(target.dataset.sku){
        await account();const item=products.find(p=>p.sku===target.dataset.sku);if(item?.available)recipient(item);
      }else await action(target===open?"wallet":target.dataset.mw);
    });
  });
  modal.addEventListener("change",e=>{
    if(e.target.name==="mwPayMethod"&&e.target.value==="card"&&directChoice&&cardDetails(directChoice))cardPayment(directChoice);
  });
  modal.addEventListener("click",e=>{
    const copy=e.target.closest("[data-mw-copy]");
    if(copy){
      const status=$("mwCopyStatus");if(!navigator.clipboard?.writeText){status.textContent=t("Не удалось скопировать","Nusxalab bo‘lmadi");return;}
      navigator.clipboard.writeText(copy.dataset.mwCopy).then(()=>{if(status.isConnected)status.textContent=t("Скопировано","Nusxalandi")}).catch(()=>{if(status.isConnected)status.textContent=t("Не удалось скопировать","Nusxalab bo‘lmadi")});
      return;
    }
    const preset=e.target.closest("[data-mw-amount]");
    if(!preset)return;
    const input=modal.querySelector('#mwDeposit input[name="amount"]');
    if(!input)return;input.value=preset.dataset.mwAmount;
    modal.querySelectorAll("[data-mw-amount]").forEach(x=>x.setAttribute("aria-pressed",String(x===preset)));
  });
  modal.addEventListener("close",()=>{clearInterval(tracking);clearInterval(cardClock);if(!modal.open)modal.replaceChildren()});
  modal.addEventListener("input",e=>{
    if(e.target.name==="amount")modal.querySelectorAll("[data-mw-amount]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.mwAmount===e.target.value)));
  });
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&modal.querySelector("code"))modal.close()});
  modal.addEventListener("submit",e=>{
    e.preventDefault();const f=Object.fromEntries(new FormData(e.target));
    run(async()=>{
      if(e.target.id==="mwRecipient"){
        Object.assign(state,await api("edit",{action:"add",sku:active.sku,version:active.version,fields:f,rev:state.cart.rev}));
        header();wallet();
      }else if(e.target.id==="mwDirect"){
        const ans=await api("direct-submit",{id:e.target.dataset.order,reference:f.reference.trim(),...(e.target.dataset.method?{method:e.target.dataset.method,payment_id:e.target.dataset.paymentId}:{})});
        show(t("Заявка отправлена","Ariza yuborildi"),`<p>№ ${esc(ans.id)} · ${badge(ans.state)}</p>`+btn("history",t("Заказы","Buyurtmalar"),true));
      }else if(e.target.id==="mwDeposit"){
        const ans=await api("request",{amount:Number(f.amount),reference:f.reference.trim(),attempt:pending});
        wallet(badge(ans.state)+" · № "+ans.id);
        if(ans.state==="pending")follow(ans.id);
      }
    });
  });
  async function offers(){
    const data=await api("catalog");
    products=data.items;
    return products;
  }
  window.MiroWallet={offers,orders,banner};
  $("amberLanguage")?.addEventListener("change",header);
  account().catch(()=>header());
})();
