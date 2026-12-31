/* Existing storefront. Public data sets the presentation only. Server-authorized matches enable checkout. */
(() => {
  "use strict";
  const root = document.getElementById("s27Store");
  if (!root) return;
  const shopPage = document.getElementById("shopPage");
  const data = window.S27PreviewCatalogue || {};
  const brands = {
    tg: ["Telegram","Stars, Premium и подарки"],
    pubg: ["PUBG Mobile","UC, Prime и Royale Pass"],
    ml: ["Mobile Legends","Алмазы и пропуски"],
    gi: ["Genshin Impact","Кристаллы и благословение"],
    rb: ["Roblox","Подарочные карты"]
  };
  const esc = x => String(x).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const chevron = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6" stroke="currentColor" stroke-width="2.3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const back = '<button type="button" class="r-back" data-home>← Все категории</button>';
  const wallet = window.MiroWallet;
  const t=(a,b)=>document.documentElement.lang==="uz"?b:a;
  let generation=0;
  const identity=(cat,group,row)=>JSON.stringify([cat,group,row.name,row.previewUzs]);
  // A local selection of public catalogue items, never an order or payment.
  const catalog=new Map();
  for(const [cat,groups] of Object.entries(data)){
    if(!Object.hasOwn(brands,cat))continue;
    for(const [group,items] of Object.entries(groups)){
      if(!Array.isArray(items))continue;
      for(const item of items)if(item&&item.available!==false&&typeof item.name==="string"&&Number.isSafeInteger(item.previewUzs)&&item.previewUzs>0){
        catalog.set(identity(cat,group,item),{cat,group,name:item.name,price:item.previewUzs});
      }
    }
  }
  const cart=new Map();
  const cartKey="s27-local-cart-v1";
  // Gift lots come from the gallery, not the price list; the server re-checks every price.
  const giftGroup="Подарки";
  const maxQty=item=>item.group===giftGroup?1:99;
  const giftSlug=name=>{const [title,number]=String(name).split(" #");return title.toLowerCase().replace(/[^a-z0-9]/g,"")+"-"+number;};
  function registerGift(name,price){
    if(typeof name!=="string"||!/^.{1,60} #[1-9][0-9]*$/.test(name)||!Number.isSafeInteger(price)||price<=0)return null;
    const key=identity("tg",giftGroup,{name,previewUzs:price});
    catalog.set(key,{cat:"tg",group:giftGroup,name,price});
    return key;
  }
  try{
    for(const [key,n] of JSON.parse(sessionStorage.getItem(cartKey)||"[]")){
      const saved=JSON.parse(key);
      if(saved[0]==="tg"&&saved[1]===giftGroup)registerGift(saved[2],saved[3]);
      if(catalog.has(key)&&Number.isSafeInteger(n)&&n>0&&n<=99)cart.set(key,n);
    }
  }catch{}
  const cartCount=()=>[...cart.values()].reduce((sum,n)=>sum+n,0);
  const cartTotal=()=>[...cart].reduce((sum,[key,n])=>sum+catalog.get(key).price*n,0);
  const cartPanel=document.getElementById("s27CartPanel"),historyPanel=document.getElementById("mwOrderHistory");
  const navBadge=document.getElementById("s27NavCartBadge"),navTarget=document.querySelector("#navOrders .s27-nav-cart-icon");
  const trashIcon='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14m-12 0 1 13h8l1-13M9 7V4h6v3m-5 4v5m4-5v5"/></svg>';
  let cartView="cart",cartHead=null;
  let paying=false,payWaiting=false,payError="";
  const requestKey="s27-checkout-id";
  const recipient={username:window.Telegram?.WebApp?.initDataUnsafe?.user?.username||""};
  const recipientFields={
    tg:[["username","Telegram username","text"]],
    pubg:[["pubg_id","PUBG ID","numeric"]],
    ml:[["ml_id","Mobile Legends Player ID","numeric"],["ml_zone","Mobile Legends Zone ID","numeric"]],
    gi:[["gi_uid","Genshin UID","numeric"],["gi_server",t("Сервер Genshin","Genshin serveri"),"select"]]
  };
  // Remember only editable game IDs on this device, scoped to the current Telegram account.
  // This is a local UI preference; it never creates orders or changes payment state.
  const gameIdFields={pubg:["pubg_id"],ml:["ml_id","ml_zone"],gi:["gi_uid","gi_server"]};
  const gameServers=["Asia","Europe","America","TW/HK/MO"];
  const tgUserId=String(window.Telegram?.WebApp?.initDataUnsafe?.user?.id||"");
  const recipientStoreKey=/^\d{1,20}$/.test(tgUserId)?"s27-recipient-v1:"+tgUserId:"";
  const remembered={};
  const validRecipient=(name,value)=>typeof value==="string"&&(name==="gi_server"?gameServers.includes(value):/^\d{1,33}$/.test(value));
  try{
    if(recipientStoreKey){
      const saved=JSON.parse(localStorage.getItem(recipientStoreKey)||"{}");
      for(const [cat,fields] of Object.entries(gameIdFields)){
        if(fields.every(name=>validRecipient(name,saved?.[cat]?.[name])))remembered[cat]=Object.fromEntries(fields.map(name=>[name,saved[cat][name]]));
      }
    }
  }catch{}
  function persistRecipient(cat){
    const fields=gameIdFields[cat];
    if(!fields||!recipientStoreKey)return;
    if(fields.every(name=>validRecipient(name,recipient[name])))remembered[cat]=Object.fromEntries(fields.map(name=>[name,recipient[name]]));
    else delete remembered[cat];
    let stored=false;
    try{localStorage.setItem(recipientStoreKey,JSON.stringify(remembered));stored=true}catch{}
    const hint=cartPanel?.querySelector('[data-recipient-hint="'+cat+'"]');
    if(hint)hint.textContent=!stored?t("Не удалось сохранить ID","ID saqlanmadi"):remembered[cat]?t("ID сохранён на этом устройстве","ID ushbu qurilmada saqlandi"):t("ID запомнится на этом устройстве","ID ushbu qurilmada saqlanadi");
  }
  const recipientMeta={
    tg:{tag:"@",name:"Telegram",labels:{username:t("Имя пользователя","Foydalanuvchi nomi")},placeholders:{username:"username"}},
    pubg:{tag:"PUBG",name:"PUBG Mobile",labels:{pubg_id:"Player ID"},placeholders:{pubg_id:t("Введите ID","ID kiriting")}},
    ml:{tag:"ML",name:"Mobile Legends",labels:{ml_id:"Player ID",ml_zone:"Zone ID"},placeholders:{ml_id:t("Введите ID","ID kiriting"),ml_zone:t("ID зоны","Zona ID")}},
    gi:{tag:"GI",name:"Genshin Impact",labels:{gi_uid:"UID",gi_server:t("Сервер","Server")},placeholders:{gi_uid:t("Введите UID","UID kiriting")}}
  };
  const recipientAvatar=cat=>"./retail/web/recipient-"+cat+".webp";
  const tgName=value=>String(value||"").trim().replace(/^@/,"").toLowerCase();
  let tgCheckSeq=0,tgLookupName="",tgProfile=null,tgCheckBusy=false,tgCheckMessage="",tgCheckError=false;
  function ownTelegramProfile(){
    const own=window.Telegram?.WebApp?.initDataUnsafe?.user;
    if(!own?.username||tgName(own.username)!==tgName(recipient.username))return null;
    return {name:[own.first_name,own.last_name].filter(Boolean).join(" ")||own.username,username:own.username,photo:own.photo_url,own:true};
  }
  function telegramProfileMarkup(){
    const p=tgProfile||ownTelegramProfile();if(!p)return "";
    const name=String(p.name||p.username).slice(0,100),nick=String(p.username||recipient.username).replace(/^@/,"").slice(0,32);
    let photo="";try{const u=new URL(p.photo);if(u.protocol==="https:")photo=u.href}catch{}
    const initials=name.trim().split(/\s+/).slice(0,2).map(x=>Array.from(x)[0]||"").join("").toUpperCase()||"@";
    return `<div class="s27-tg-profile"><span class="s27-tg-profile-avatar">${photo?`<img data-avatar-fallback="${recipientAvatar("tg")}" src="${esc(photo)}" alt="" referrerpolicy="no-referrer">`:esc(initials)}</span><div class="s27-tg-profile-text"><b>${esc(name)}</b><small>@${esc(nick)}</small></div><span class="s27-tg-profile-badge">${tgProfile?t("Найден","Topildi"):t("Ваш профиль","Profilingiz")}</span></div>`;
  }
  function telegramProducts(){
    const groups=new Set([...cart.keys()].map(k=>catalog.get(k)).filter(x=>x.cat==="tg").map(x=>x.group));
    return {stars:groups.has("Stars"),premium:groups.has("Подписка"),gift:groups.has(giftGroup)};
  }
  function premiumNotice(){
    if(!telegramProducts().premium)return "";
    const own=window.Telegram?.WebApp?.initDataUnsafe?.user;
    if(ownTelegramProfile()&&own?.is_premium===true)return t("У этого аккаунта уже есть Premium. Подарочная подписка может быть недоступна до окончания текущей.","Bu akkauntda Premium bor. Sovg‘a obunasi joriy obuna tugamaguncha mavjud bo‘lmasligi mumkin.");
    return t("Если у получателя уже активен Premium, подарочная подписка может не активироваться до его окончания. Проверка ника не подтверждает доступность подписки.","Qabul qiluvchida Premium faol bo‘lsa, sovg‘a obunasi u tugamaguncha faollashmasligi mumkin. Username tekshiruvi obuna mavjudligini tasdiqlamaydi.");
  }
  function telegramCheckMarkup(){
    const types=telegramProducts();
    return `<div class="s27-tg-product-tags">${types.stars?`<span class="s27-tg-product-tag stars"><img src="./design/amber/art/s0.webp" alt="">Stars</span>`:""}${types.premium?`<span class="s27-tg-product-tag premium"><img src="./retail/web/premium-3.webp" alt="">Premium</span>`:""}${types.gift?`<span class="s27-tg-product-tag">🎁 ${t("Подарок","Sovg‘a")}</span>`:""}</div>
      <div class="s27-tg-recipient-caption"><strong>${t("Получатель","Qabul qiluvchi")}</strong>${types.stars&&types.premium?`<small>${t("Один аккаунт для Stars и Premium","Stars va Premium uchun bitta akkaunt")}</small>`:""}</div>
      <div class="s27-tg-recipient-profile" data-tg-recipient-profile>${telegramProfileMarkup()}</div>
      <div class="s27-tg-recipient-input"><label for="s27CartTelegramName">${t("Имя пользователя","Foydalanuvchi nomi")}</label>
      <div class="s27-tg-check-row"><input id="s27CartTelegramName" data-recipient="username" inputmode="text" maxlength="33" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="username" value="${esc(recipient.username||"")}"><button type="button" class="s27-tg-check-btn" data-tg-recipient-check ${tgCheckBusy?"disabled":""}>${tgCheckBusy?t("Проверяем…","Tekshirilmoqda…"):t("Проверить","Tekshirish")}</button></div>
      <small data-tg-check-message role="status" ${tgCheckError?'data-error="true"':""}>${esc(tgCheckMessage)}</small></div>
      ${types.premium?`<div class="s27-premium-note" data-premium-note><span aria-hidden="true">!</span><div><b>Premium</b><small data-premium-note-text>${esc(premiumNotice())}</small></div></div>`:""}`;
  }
  function paintTelegramCheck(){
    const profile=cartPanel?.querySelector("[data-tg-recipient-profile]");if(profile)profile.innerHTML=telegramProfileMarkup();
    const status=cartPanel?.querySelector("[data-tg-check-message]");if(status){status.textContent=tgCheckMessage;status.dataset.error=String(tgCheckError);}
    const button=cartPanel?.querySelector("[data-tg-recipient-check]");if(button){button.disabled=tgCheckBusy;button.textContent=tgCheckBusy?t("Проверяем…","Tekshirilmoqda…"):t("Проверить","Tekshirish");}
    const premium=cartPanel?.querySelector("[data-premium-note-text]");if(premium)premium.textContent=premiumNotice();
  }
  function resetTelegramCheck(){
    if(tgLookupName!==tgName(recipient.username)){
      ++tgCheckSeq;tgLookupName=tgName(recipient.username);tgProfile=null;tgCheckBusy=false;tgCheckMessage="";tgCheckError=false;
    }
    paintTelegramCheck();
  }
  async function checkTelegramRecipient(){
    const username=tgName(recipient.username),raw=window.Telegram?.WebApp?.initData;
    const generation=++tgCheckSeq;tgLookupName=username;tgProfile=null;tgCheckError=false;
    if(!/^[a-z0-9_]{5,32}$/.test(username)){tgCheckMessage=t("Введите корректный username.","To‘g‘ri username kiriting.");tgCheckError=true;paintTelegramCheck();return;}
    const own=ownTelegramProfile();
    if(own&&raw){tgCheckMessage=t("Это ваш аккаунт Telegram.","Bu sizning Telegram akkauntingiz.");paintTelegramCheck();return;}
    if(!raw){tgCheckMessage=t("Откройте магазин в Telegram.","Do‘konni Telegram orqali oching.");tgCheckError=true;paintTelegramCheck();return;}
    tgCheckBusy=true;tgCheckMessage="";paintTelegramCheck();
    try{
      // The authenticated server checks the username using YuPay's non-purchase validation endpoint.
      const res=await fetch(API_BASE.replace(/\/$/,"")+"/api/cart/recipient-check",{method:"POST",credentials:"omit",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json","X-Telegram-Init-Data":raw},body:JSON.stringify({username})});
      const data=await res.json().catch(()=>({}));
      if(generation!==tgCheckSeq||username!==tgName(recipient.username))return;
      if(!res.ok||data.eligible!==true||tgName(data.username)!==username)throw Error(data.error||t("Не удалось проверить получателя.","Qabul qiluvchi tekshirilmadi."));
      tgProfile={name:data.name||username,username:data.username,photo:data.photo_url};
      tgCheckMessage=t("Получатель найден.","Qabul qiluvchi topildi.");
    }catch(error){if(generation===tgCheckSeq){tgCheckError=true;tgCheckMessage=String(error.message||t("Не удалось проверить получателя.","Qabul qiluvchi tekshirilmadi.")).slice(0,180);}}
    finally{if(generation===tgCheckSeq){tgCheckBusy=false;paintTelegramCheck();}}
  }
  function recipientForm(){
    const cats=[...new Set([...cart.keys()].map(key=>catalog.get(key).cat))];
    const groups=cats.map(cat=>{
      const fields=recipientFields[cat],meta=recipientMeta[cat];if(!fields||!meta)return "";
      if(remembered[cat])for(const [name] of fields)if(recipient[name]===undefined)recipient[name]=remembered[cat][name]||"";
      const inputs=cat==="tg"?telegramCheckMarkup():fields.map(([name,label,type])=>{
        const value=esc(recipient[name]||"");
        const caption=esc(meta.labels[name]||label);
        if(type==="select")return `<label><span>${caption}</span><select data-recipient="${name}"><option value="">${t("Выберите","Tanlang")}</option>${gameServers.map(o=>`<option ${recipient[name]===o?"selected":""}>${o}</option>`).join("")}</select></label>`;
        return `<label><span>${caption}</span><input data-recipient="${name}" inputmode="${type}" maxlength="33" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="${esc(meta.placeholders[name]||"")}" value="${value}"></label>`;
      }).join("");
      const remember=recipientStoreKey&&gameIdFields[cat];
      const avatar=recipientAvatar(cat);
      return `<section class="s27-recipient-group" data-recipient-group="${cat}">
        <div class="s27-recipient-top"><span class="s27-recipient-icon" aria-hidden="true"><img src="${esc(avatar)}" alt=""></span><b>${meta.name}</b>${remember?`<button type="button" class="s27-recipient-reset" data-recipient-reset="${cat}">${t("Очистить","Tozalash")}</button>`:""}</div>
        <div class="s27-recipient-fields${fields.length>1?" s27-recipient-pair":""}">${inputs}</div>
        ${remember?`<small class="s27-recipient-hint" data-recipient-hint="${cat}">${remembered[cat]?t("ID сохранён на этом устройстве","ID ushbu qurilmada saqlandi"):t("ID запомнится на этом устройстве","ID ushbu qurilmada saqlanadi")}</small>`:""}
      </section>`;
    }).join("");
    return groups?`<div class="mwItem s27-cart-recipient">${groups}</div>`:"";
  }
  function checkoutId(){
    let id="";try{id=sessionStorage.getItem(requestKey)||""}catch{}
    if(!id){
      id=checkoutId.memory||Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,"0")).join("");
      try{sessionStorage.setItem(requestKey,id)}catch{}
    }
    return checkoutId.memory=id;
  }
  function forgetCheckoutId(){checkoutId.memory="";try{sessionStorage.removeItem(requestKey)}catch{}}
  // Read-only wake probe. Never retry the checkout POST itself.
  async function waitForCheckoutServer(){
    const deadline=Date.now()+90000;
    const health=API_BASE.replace(/\/$/,"")+"/health";
    while(Date.now()<deadline){
      const controller=new AbortController();
      const timer=setTimeout(()=>controller.abort(),Math.min(20000,deadline-Date.now()));
      try{
        const response=await fetch(health,{method:"GET",credentials:"omit",cache:"no-store",redirect:"error",signal:controller.signal});
        const result=response.ok?await response.json():null;
        if(result?.status==="ok")return;
      }catch{}finally{clearTimeout(timer)}
      const remaining=deadline-Date.now();
      if(remaining>0)await new Promise(resolve=>setTimeout(resolve,Math.min(1800,remaining)));
    }
    throw Error(t("Сервер пока не запустился. Попробуйте ещё раз. Оплата не отправлена.","Server hali ishga tushmadi. Qayta urinib ko‘ring. To‘lov yuborilmadi."));
  }
  async function pay(){
    if(paying||!cart.size)return;
    paying=true;payWaiting=true;payError="";updateCart();
    try{
      const raw=window.Telegram?.WebApp?.initData;
      if(!raw)throw Error(t("Откройте магазин в Telegram.","Do‘konni Telegram orqali oching."));
      const items=[...cart].map(([key,qty])=>{const [cat,group,name]=JSON.parse(key);return {cat,group,name,qty}});
      await waitForCheckoutServer();
      payWaiting=false;updateCart();
      let res;
      try{
        res=await fetch(API_BASE.replace(/\/$/,"")+"/api/cart/checkout",{method:"POST",credentials:"omit",cache:"no-store",redirect:"error",
          headers:{"X-Telegram-Init-Data":raw,"Content-Type":"application/json"},
          body:JSON.stringify({request_id:checkoutId(),items,total:cartTotal(),recipient})});
      }catch{throw Error(t("Нет связи. Нажмите «Оплатить» ещё раз: повторного списания не будет.","Aloqa yo‘q. Yana bosing: pul ikki marta yechilmaydi."))}
      const data=await res.json().catch(()=>({}));
      if(data.code==="insufficient"){
        wallet?.notice(t("Недостаточно средств","Mablag‘ yetarli emas"),
          t("Баланс","Balans")+": "+priceText0(data.balance)+". "+t("К оплате","To‘lov")+": "+priceText0(data.total)+".",true);
        return;
      }
      if(!res.ok||!data.order_id)throw Error(data.error||t("Не удалось оплатить. Попробуйте ещё раз.","To‘lov amalga oshmadi."));
      cart.clear();forgetCheckoutId();
      wallet?.notice(t("Заказ принят, ожидайте выдачи...","Buyurtma qabul qilindi, kuting..."),
        t("Номер заказа","Buyurtma raqami")+": "+data.order_id+". "+t("Списано","Yechildi")+": "+priceText0(data.total)+".");
      wallet?.orders();
    }catch(error){payError=error.message}
    finally{paying=false;payWaiting=false;updateCart()}
  }
  const priceText0=value=>Number(value||0).toLocaleString("ru-RU")+" сум";
  const numberLabel=n=>document.documentElement.lang==="uz"?n+" ta mahsulot":
    n+" "+(n%100>=11&&n%100<=14?"товаров":n%10===1?"товар":n%10>=2&&n%10<=4?"товара":"товаров");
  function displayCartName(item){
    const n=Number(String(item.name).match(/^\d+/)?.[0]);
    if(item.cat==="ml"&&item.group==="Алмазы"&&Number.isFinite(n)){
      const end=n%100>=11&&n%100<=14?"алмазов":n%10===1?"алмаз":n%10>=2&&n%10<=4?"алмаза":"алмазов";
      return n.toLocaleString("ru-RU")+" "+end;
    }
    if(item.cat==="rb")return item.name.replace(/\s+\(карта\)$/,"");
    return item.name;
  }
  function itemArt(item){
    if(item.group===giftGroup)return '<img alt="" referrerpolicy="no-referrer" src="https://nft.fragment.com/gift/'+esc(giftSlug(item.name))+'.medium.jpg">';
    if(item.cat==="tg"){
      // Use the exact WebP artwork already displayed on each Telegram package card.
      const n=Number(String(item.name).match(/\d+/)?.[0]);
      const smallStars={50:"s0",100:"s1",250:"s2",500:"s3"};
      const largeStars=[1000,2000,5000,10000,15000];
      const premium=[3,6,12];
      let src="";
      if(item.group==="Stars"){
        if(smallStars[n])src="./design/amber/art/"+smallStars[n]+".webp";
        else if(largeStars.includes(n))src="./retail/web/stars-"+n+".webp";
      }else if(premium.includes(n))src="./retail/web/premium-"+n+".webp";
      if(src)return '<img alt="" src="'+esc(src)+'">';
      return '<img alt="" src="./design/amber/art/logo.svg">';
    }
    const section=(gameTabs[item.cat]||[]).find(tab=>tab[0]===item.group);
    return gameArt(item.cat,section?.[4]||"gift",item.name,item.group);
  }
  function selectCartView(view){
    cartView=view==="history"?"history":"cart";
    if(cartPanel)cartPanel.hidden=cartView!=="cart";
    if(historyPanel)historyPanel.hidden=cartView!=="history";
    cartHead?.querySelectorAll("button[data-cart-tab]").forEach(button=>{
      const active=button.dataset.cartTab===cartView;
      button.setAttribute("aria-selected",String(active));
      button.tabIndex=active?0:-1;
    });
  }
  function setupCartHead(){
    if(!cartPanel||!historyPanel)return;
    cartHead=document.createElement("section");cartHead.id="s27CartHead";
    cartHead.innerHTML=`<div class="s27-cart-heading"><h1>${t("Корзина","Savat")}</h1><span class="s27-cart-total-count" data-cart-heading-count></span></div>
      <div class="s27-cart-tabs" role="tablist" aria-label="${t("Корзина и заказы","Savat va buyurtmalar")}">
        <button type="button" role="tab" id="s27CartTab" data-cart-tab="cart" aria-controls="s27CartPanel">${t("Корзина","Savat")}</button>
        <button type="button" role="tab" id="s27HistoryTab" data-cart-tab="history" aria-controls="mwOrderHistory">${t("История заказов","Buyurtmalar tarixi")}</button>
      </div>`;
    cartPanel.before(cartHead);
    cartPanel.setAttribute("role","tabpanel");cartPanel.setAttribute("aria-labelledby","s27CartTab");
    historyPanel.setAttribute("role","tabpanel");historyPanel.setAttribute("aria-labelledby","s27HistoryTab");
    function activate(button,focus=false){
      if(!button)return;
      selectCartView(button.dataset.cartTab);
      if(focus)button.focus();
      if(cartView==="history")wallet?.orders();
    }
    cartHead.addEventListener("click",event=>activate(event.target.closest("button[data-cart-tab]")));
    cartHead.addEventListener("keydown",event=>{
      if(!["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;
      if(!event.target.closest("button[data-cart-tab]"))return;
      event.preventDefault();
      const selected=event.key==="Home"?"cart":event.key==="End"?"history":cartView==="cart"?"history":"cart";
      activate(cartHead.querySelector('[data-cart-tab="'+selected+'"]'),true);
    });
    selectCartView("cart");
  }
  function cardStepper(key,n,scope){
    const encoded=esc(key);
    return `<div class="s27-cart-step ${scope}">
      <button type="button" data-cart-action="minus" data-cart-key="${encoded}" aria-label="${t("Уменьшить количество","Kamaytirish")}">−</button>
      <b data-step-count>${n}</b>
      <button type="button" data-cart-action="plus" data-cart-key="${encoded}" aria-label="${t("Увеличить количество","Ko‘paytirish")}" ${catalog.has(key)&&n>=maxQty(catalog.get(key))?"disabled":""}>+</button>
      </div>`;
  }
  // Display-only balance preview from the existing signed read-only state endpoint.
  // Never disable payment or replace its server-side checks; no money is moved here.
  let cartPreviewBalance=null,cartBalanceCheckedAt=0,cartBalancePending=false;
  function isCartVisible(){
    return !!cartPanel&&!cartPanel.hidden&&!document.getElementById("orderPanel")?.classList.contains("hidden");
  }
  function paintCartBalance(){
    const el=cartPanel?.querySelector("[data-cart-balance-note]");if(!el)return;
    const missing=cartPreviewBalance===null?0:cartTotal()-cartPreviewBalance;
    el.hidden=missing<=0;
    el.querySelector("strong").textContent=t("Недостаточно средств","Mablag‘ yetarli emas");
    el.querySelector("small").textContent=missing>0?t("Не хватает ","Yetishmaydi: ")+priceText0(missing):"";
  }
  async function refreshCartBalance(force=false){
    if(!isCartVisible()||!cart.size||paying||cartBalancePending)return;
    const raw=window.Telegram?.WebApp?.initData;
    if(!raw||(!force&&Date.now()-cartBalanceCheckedAt<12000))return;
    cartBalancePending=true;
    try{
      const res=await fetch(API_BASE.replace(/\/$/,"")+"/api/deposit/state",{method:"GET",headers:{"X-Telegram-Init-Data":raw,"Content-Type":"application/json"},credentials:"omit",cache:"no-store",redirect:"error"});
      if(!res.ok)throw Error("state unavailable");
      const data=await res.json();
      cartPreviewBalance=Number.isSafeInteger(data.balance)&&data.balance>=0?data.balance:null;
    }catch{cartPreviewBalance=null}
    finally{cartBalancePending=false;cartBalanceCheckedAt=Date.now();paintCartBalance()}
  }
  function updateCart(){
    try{sessionStorage.setItem(cartKey,JSON.stringify([...cart]))}catch{}
    const count=cartCount();
    if(navBadge){navBadge.hidden=!count;navBadge.textContent=count>99?"99+":String(count);}
    const headingCount=cartHead?.querySelector("[data-cart-heading-count]");
    if(headingCount){headingCount.hidden=!count;headingCount.textContent=numberLabel(count);}
    document.querySelectorAll("button[data-display]").forEach(button=>{
      const key=button.dataset.display,item=catalog.get(key);
      if(!item)return;
      const n=cart.get(key)||0;
      button.classList.add("s27-cart-add");
      button.setAttribute("aria-label",t("В корзину","Savatga")+" · "+item.name);
      button.innerHTML=bag+"<span>"+t("В корзину","Savatga")+"</span>";
      let step=button.nextElementSibling;
      if(!step?.classList.contains("s27-card-step")){
        button.insertAdjacentHTML("afterend",cardStepper(key,n,"s27-card-step"));
        step=button.nextElementSibling;
      }
      step.hidden=!n;button.hidden=!!n;
      step.querySelector("[data-step-count]").textContent=String(n);
      step.querySelector('[data-cart-action="plus"]').disabled=n>=maxQty(item);
    });
    if(!cartPanel)return;
    const list=[...cart].map(([key,n])=>{
      const item=catalog.get(key),encoded=esc(key);
      return `<article class="s27-cart-item">
        <div class="s27-cart-thumb" data-category="${esc(item.cat)}">${itemArt(item)}</div>
        <div class="s27-cart-info">
          <div class="s27-cart-line"><div class="s27-cart-product"><strong>${esc(displayCartName(item))}</strong><small>${esc(brands[item.cat][0])}</small></div><b>${esc(priceText(item.price*n))}</b></div>
          <div class="s27-cart-controls">${cardStepper(key,n,"s27-list-step")}
          <button type="button" class="s27-cart-remove" data-cart-action="remove" data-cart-key="${encoded}" aria-label="${t("Удалить","O‘chirish")}">${trashIcon}</button></div>
        </div>
      </article>`;
    }).join("");
    cartPanel.innerHTML=list?`<div class="s27-cart-list">${list}</div>${recipientForm()}<div class="mwItem s27-cart-summary"><div class="mwRow"><div class="s27-summary-caption"><span>${t("Итого","Jami")}</span><small>${esc(numberLabel(cartCount()))}</small></div><strong>${esc(priceText(cartTotal()))}</strong></div>
      <div class="s27-cart-balance-note" data-cart-balance-note role="status" hidden><span aria-hidden="true">!</span><div><strong></strong><small></small></div></div>
      ${payError?`<p role="alert">${esc(payError)}</p>`:""}
      ${payWaiting?`<p role="status" aria-live="polite" style="margin:4px 0;color:inherit;font-size:13px;line-height:1.4">${t("Подключаемся к серверу. Если он спит, подождите около минуты.","Serverga ulanmoqdamiz. U uxlayotgan bo‘lsa, taxminan bir daqiqa kuting.")}</p>`:""}
      <button type="button" class="s27wallet-close s27-cart-checkout" data-cart-action="pay" aria-busy="${paying}" ${paying?"disabled":""}>${payWaiting?t("Подключение…","Ulanmoqda…"):paying?t("Оплата…","To‘lanmoqda…"):t("Оплатить ","To‘lash ")+esc(priceText(cartTotal()))}<svg class="s27-checkout-arrow" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h13m-5-5 5 5-5 5"/></svg></button></div>`:
      `<div class="s27-cart-empty">${bag}<h3>${t("Корзина пуста","Savat bo‘sh")}</h3><p>${t("Добавьте товары из каталога","Katalogdan mahsulot qo‘shing")}</p></div>`;
    if(paying)cartPanel.querySelectorAll("[data-recipient],[data-recipient-reset],[data-tg-recipient-check]").forEach(control=>{control.disabled=true;});
    if(!cart.size){cartPreviewBalance=null;cartBalanceCheckedAt=0;}
    paintCartBalance();void refreshCartBalance();
  }
  let flying=0;
  function flyToCart(card,item){
    if(!card||!navTarget||flying>=4||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const art=card.querySelector(".r-game-pack-art,.pack-art")||card;
    const from=art.getBoundingClientRect(),to=navTarget.getBoundingClientRect();
    if(!from.width||!to.width||typeof Element.prototype.animate!=="function")return;
    const chip=document.createElement("div");
    chip.className="s27-cart-flight";chip.setAttribute("aria-hidden","true");chip.innerHTML=itemArt(item);
    const x=from.left+from.width/2-30,y=from.top+from.height/2-30;
    const dx=to.left+to.width/2-30-x,dy=to.top+to.height/2-30-y;
    chip.style.left=x+"px";chip.style.top=y+"px";document.body.append(chip);flying++;
    const animation=chip.animate([
      {transform:"translate3d(0,0,0) scale(1)",opacity:1,offset:0},
      {transform:`translate3d(${dx*.4+28}px,${dy*.35-42}px,0) scale(.76)`,opacity:1,offset:.4},
      {transform:`translate3d(${dx}px,${dy}px,0) scale(.21)`,opacity:.16,offset:1}
    ],{duration:490,easing:"cubic-bezier(.18,.7,.35,1)",fill:"forwards"});
    let done=false;
    const finish=()=>{if(done)return;done=true;chip.remove();flying=Math.max(0,flying-1);
      navBadge?.animate([{transform:"scale(1)"},{transform:"scale(1.32)"},{transform:"scale(1)"}],{duration:215,easing:"ease-out"});
    };
    animation.onfinish=finish;animation.oncancel=finish;setTimeout(finish,700);
  }
  function changeCart(key,delta,card=null){
    const item=catalog.get(key);if(!item||paying)return;
    const before=cart.get(key)||0,n=Math.min(maxQty(item),Math.max(0,before+delta));
    if(n===before)return;
    if(n>before&&card)flyToCart(card,item);
    if(n)cart.set(key,n);else cart.delete(key);
    forgetCheckoutId();payError="";
    updateCart();
  }
  shopPage.addEventListener("click",event=>{
    const adjust=event.target.closest("button[data-cart-action]");
    if(adjust&&adjust.closest(".s27-card-step")&&!adjust.disabled){
      event.preventDefault();event.stopPropagation();
      changeCart(adjust.dataset.cartKey,adjust.dataset.cartAction==="plus"?1:-1,adjust.closest(".r-game-pack,.card"));return;
    }
    const card=event.target.closest(".r-game-pack,.card");
    const add=event.target.closest("button[data-display]")||card?.querySelector("button[data-display]");
    if(add&&catalog.has(add.dataset.display)&&!add.disabled){
      event.preventDefault();event.stopPropagation();changeCart(add.dataset.display,1,card);
    }
  });
  cartPanel?.addEventListener("click",event=>{
    const button=event.target.closest("button[data-cart-action]");
    if(!button||button.disabled)return;
    if(button.dataset.cartAction==="pay"){void pay();return}
    if(paying)return;
    const key=button.dataset.cartKey;
    if(button.dataset.cartAction==="remove"){cart.delete(key);forgetCheckoutId();payError="";updateCart();return}
    changeCart(key,button.dataset.cartAction==="plus"?1:-1);
  });
  function updateRecipientInput(event){
    const name=event.target.dataset?.recipient;
    if(!name)return;
    recipient[name]=event.target.value.trim();
    const cat=event.target.closest("[data-recipient-group]")?.dataset.recipientGroup;
    if(cat)persistRecipient(cat);
    if(cat==="tg")resetTelegramCheck();
  }
  cartPanel?.addEventListener("input",updateRecipientInput);
  cartPanel?.addEventListener("change",updateRecipientInput);
  cartPanel?.addEventListener("click",event=>{
    const check=event.target.closest("button[data-tg-recipient-check]");
    if(check&&!check.disabled&&!paying)void checkTelegramRecipient();
  });
  cartPanel?.addEventListener("error",event=>{
    const img=event.target;
    if(img?.dataset?.avatarFallback&&img.getAttribute("src")!==img.dataset.avatarFallback)img.src=img.dataset.avatarFallback;
  },true);
  cartPanel?.addEventListener("click",event=>{
    const reset=event.target.closest("button[data-recipient-reset]");
    if(!reset||paying)return;
    const cat=reset.dataset.recipientReset;
    if(!gameIdFields[cat])return;
    for(const name of gameIdFields[cat]){
      recipient[name]="";
      const field=cartPanel.querySelector('[data-recipient="'+name+'"]');if(field)field.value="";
    }
    persistRecipient(cat);
    cartPanel.querySelector('[data-recipient="'+gameIdFields[cat][0]+'"]')?.focus();
  });
  function buttons(id){
    return [...(id==="tg"?shopPage:root).querySelectorAll(id==="tg"?"#shopStarsCategory button[data-display],#shopPremiumCategory button[data-display]":"button[data-display]")];
  }
  function refreshCards(id){
    ++generation;
    for(const button of buttons(id)){
      const item=catalog.get(button.dataset.display);
      delete button.dataset.sku;
      button.disabled=!item;
      button.closest(".card,.r-game-pack")?.querySelector(".mwStars")?.remove();
      button.classList.toggle("s27-stock-unavailable",!item);
      if(!item)button.textContent=t("Временно недоступно","Vaqtincha mavjud emas");
      else if(id==="tg")button.textContent=t("В корзину","Savatga");
      button.setAttribute("aria-label",item?t("В корзину","Savatga")+" · "+item.name:t("Временно недоступно","Vaqtincha mavjud emas"));
    }
    updateCart();
  }
  const resetTop=()=>{window.scrollTo({top:0,left:0,behavior:"instant"});if(document.scrollingElement)document.scrollingElement.scrollTop=0;};
  function home(){
    ++generation; activeGame=null;
    shopPage.classList.remove("r-telegram");
    const titles = {tg:"Telegram",pubg:"PUBG<br>Mobile",ml:"Mobile<br>Legends",gi:"Genshin<br>Impact",rb:"Roblox"};
    const descriptions = {tg:"Stars, Premium<br>и подарки",pubg:"UC, Prime<br>и Royale Pass",ml:"Алмазы<br>и пропуски",gi:"Кристаллы<br>и благословение",rb:"Подарочные карты"};
    root.innerHTML=(wallet?.banner||'')+'<div class="r-grid s27-claude-grid">'+Object.entries(brands).map(([id,v])=>
      '<button type="button" class="r-card s27-claude-card" data-id="'+id+'" aria-label="'+esc(v[0]+", "+v[1])+'"><span class="s27-claude-art"><img alt="" class="r-cover" src="./retail/web/'+id+(id==='tg'?'-claude-v2.svg':'-claude-v3.svg')+'" loading="eager"></span><span class="s27-claude-copy"><b>'+titles[id]+(id==="ml"?'<span class="s27-ml-global">GLOBAL</span>':'')+'</b><small>'+descriptions[id]+'</small></span>'+(id==="rb"?'<span class="s27-claude-go" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M5 11L11 5M6 5h5v5"/></svg></span>':'')+'</button>'
    ).join("")+'</div>';
    updateCart();
    resetTop();
  }
  const priceText=value=>Number.isSafeInteger(value)&&value>0?value.toLocaleString("ru-RU")+" сум":"Цена уточняется";
  const starsPrices=new Map((data.tg?.Stars||[]).map(o=>[o.name.match(/^([0-9]+) Stars$/)?.[1],o.previewUzs]));
  const premiumPrices=new Map((data.tg?.["Подписка"]||[]).map(o=>[o.name.match(/([0-9]+) мес/)?.[1],o.previewUzs]));
  // Keep the original gold Telegram hero, tabs and illustrated cards.
  function lockCard(card) {
    const price=card.querySelector(".price");
    if(price){
      delete price.dataset.priceUzs; delete price.dataset.priceRub; delete price.dataset.pricePrefix;
      const amount=card.querySelector(".amount")?.textContent||"";
      const quantity=amount.replace(/[^0-9]/g,"");
      const value=card.classList.contains("star-pack")?starsPrices.get(quantity):premiumPrices.get(quantity);
      const group=card.classList.contains("star-pack")?"Stars":"Подписка";
      const row=data.tg?.[group]?.find(o=>o.name.match(/\d+/)?.[0]===quantity);
      if(row)card.querySelector("button").dataset.display=identity("tg",group,row);
      price.textContent=priceText(value);price.title="Цена витрины";
    }
    const buy=card.querySelector("button");
    if(buy){buy.removeAttribute("onclick");buy.disabled=true;buy.setAttribute("aria-label","Пока недоступно");buy.textContent="Недоступно";}
  }
  let telegramPrepared=false;
  function telegramCategory(){
    shopPage.classList.add("r-telegram");
    root.innerHTML=back;
    if(!telegramPrepared){
      const stars=document.querySelector("#shopStarsCategory .products");
      const existing=[...stars.querySelectorAll(".card")];
      const sizes=new Set(existing.map(c=>c.querySelector(".amount strong").textContent.trim()));
      for(const option of data.tg?.Stars||[]){
        const quantity=option.name.match(/^([0-9]+) Stars$/)?.[1];
        if(!quantity||sizes.has(quantity))continue;
        const card=existing.at(-1).cloneNode(true);
        card.classList.add("s27-large-pack");
        const art=card.querySelector(".pack-art");
        if(art && ["1000","2000","5000","10000","15000"].includes(quantity)){art.classList.remove("pack-500");art.classList.add("pack-"+quantity);}
        card.querySelector(".amount strong").textContent=Number(quantity).toLocaleString("ru-RU");
        lockCard(card);
        stars.append(card);sizes.add(quantity);
      }
      for(const card of shopPage.querySelectorAll("#shopStarsCategory .card,#shopPremiumCategory .card"))lockCard(card);
      // Archive only. Never let the inherited gift panel start a request.
      const gifts=document.getElementById("shopNFTCategory"), list=document.getElementById("marketList");
      const allowBrowse=b=>Boolean(b?.closest("#giftCollections")&&b.hasAttribute("data-gift-browse"));
       const lockGifts=()=>{gifts.querySelectorAll("button").forEach(b=>{if(allowBrowse(b))return;b.disabled=true;if(b.classList.contains("market-lot"))b.setAttribute("aria-label",b.querySelector("strong")?.textContent+" · архив");});};
      new MutationObserver(lockGifts).observe(list,{childList:true,subtree:true});
      gifts.addEventListener("click",e=>{const b=e.target.closest("button");if(b&&!allowBrowse(b)){e.preventDefault();e.stopImmediatePropagation();}},true);
      gifts.addEventListener("submit",e=>{e.preventDefault();e.stopImmediatePropagation();},true);
      lockGifts();
      telegramPrepared=true;
    }
    shopPage.querySelectorAll(".shop-tabs button").forEach(b=>{b.disabled=false;});
    showShopCategory("stars");
    refreshCards("tg");
    resetTop();
  }
  const gameTabs={
    pubg:[
      ["UC","UC","UC","Игровая валюта PUBG Mobile.","currency"],
      ["Prime","Prime","Prime","Подписки Prime и Prime Plus.","pass"],
      ["Наборы и паки","Наборы","Наборы","Игровые наборы и специальные паки.","gift"],
      ["Royal Pass","Royale Pass","Royale Pass","Пропуски и награды сезона.","pass"],
      ["WOW Coins — режим World of Wonder","WOW Coins","WOW Coins","Валюта режима World of Wonder.","coin"]
    ],
    ml:[
      ["Алмазы","Алмазы","Алмазы","Игровая валюта Mobile Legends.","currency"],
      ["Пропуски и наборы","Пропуски","Пропуски","Еженедельные и ежемесячные наборы.","pass"]
    ],
    gi:[
      ["Кристаллы Сотворения","Кристаллы","Кристаллы","Кристаллы Сотворения для Genshin Impact.","currency"],
      ["Благословение полой луны","Благословение","Благословение","Благословение полой луны.","pass"]
    ],
    rb:[["Подарочные карты","Карты","Подарочные карты","Карты пополнения Robux.","gift"]]
  };
  const genericArt={
    pass:'<svg viewBox="0 0 120 100" aria-hidden="true"><rect x="23" y="17" width="74" height="69" rx="13" fill="currentColor" opacity=".25"/><rect x="30" y="10" width="69" height="72" rx="12" fill="currentColor"/><path d="M42 27h44M42 63h44" stroke="#fff" stroke-width="3" opacity=".75"/><path d="m64 31 4.8 10 11 1.8-8 7.7 1.8 11-9.6-5.2-9.7 5.2 1.8-11-8-7.7 11-1.8Z" fill="#fff" opacity=".9"/></svg>',
    gift:'<svg viewBox="0 0 120 100" aria-hidden="true"><rect x="17" y="24" width="90" height="60" rx="11" fill="currentColor" opacity=".25"/><rect x="13" y="15" width="90" height="60" rx="11" fill="currentColor"/><path d="M13 38h90M58 15v60" stroke="#fff" stroke-width="5" opacity=".8"/><path d="M57 37c-31-2-27-27-11-17l12 17 12-17c16-10 20 15-11 17" fill="none" stroke="#fff" stroke-width="4" stroke-linejoin="round"/></svg>',
    coin:'<svg viewBox="0 0 120 100" aria-hidden="true"><circle cx="64" cy="50" r="36" fill="currentColor" opacity=".3"/><circle cx="57" cy="46" r="35" fill="currentColor"/><circle cx="57" cy="46" r="28" fill="none" stroke="#fff" stroke-width="2" opacity=".75"/><path d="m57 25 7 15 16 2-12 12 3 16-14-8-14 8 3-16-12-12 16-2Z" fill="#fff" opacity=".9"/></svg>'
  };
  const bag='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14l1.2 12a2 2 0 0 1-2 2H5.8a2 2 0 0 1-2-2zM8.3 8V6.1a3.7 3.7 0 0 1 7.4 0V8M12 12v5m-2.5-2.5h5"/></svg>';
  function robuxCardArt(productName){
    const raw=Number(String(productName||"").match(/^\d+/)?.[0]);
    if(!Number.isFinite(raw))return '<img alt="" src="./retail/web/robux-gold.png" loading="eager">';
    const tier=raw<500?1:raw<2000?2:raw<10000?3:4;
    const amount=raw.toLocaleString("ru-RU");
    let stacks="";for(let k=tier-1;k>0;k--)stacks+='<rect x="'+(10+k*6)+'" y="'+(17-k*4)+'" width="246" height="154" rx="19" fill="#29292d" stroke="#c4a76b" stroke-width="1.5"/>';
    return '<svg class="r-robux-art" viewBox="0 0 280 180" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">'+stacks+'<rect x="10" y="17" width="246" height="154" rx="19" fill="#1c1c21" stroke="#c4a76b" stroke-width="1.5"/><image href="./retail/web/robux-gold.png" x="99" y="25" width="68" height="68"/><text x="133" y="121" text-anchor="middle" fill="#f7d78a" font-size="31" font-weight="800" font-family="system-ui,sans-serif">'+esc(amount)+'</text><path d="M24 145H242" stroke="#514630"/><text x="133" y="159" text-anchor="middle" fill="#cbb17b" font-size="12" font-weight="700" letter-spacing="2" font-family="system-ui,sans-serif">ROBUX</text></svg>';
  }
  function gameArt(id,kind,productName,sectionKey){
    if(id==="pubg"&&kind!=="currency"){
      let path="";
      if(sectionKey==="Prime"){
        const level=({"Prime · 1 мес.":1,"Prime Plus · 1 мес.":2,"Prime · 3 мес.":3,"Prime Plus · 3 мес.":4,"Prime · 6 мес.":5,"Prime Plus · 6 мес.":6,"Prime · 12 мес.":7,"Prime Plus · 12 мес.":8})[productName];
        path=productName==null?"prime-hero":level?"prime-"+level:"";
      }else if(sectionKey==="Royal Pass"){
        const level=productName==null?3:({"Elite Pass · уровни 1–50":1,"Elite Pass · уровни 1–100":2,"Elite Pass Plus · уровни 1–100":3})[productName];
        if(level)path="royale-"+level;
      }else if(sectionKey==="Наборы и паки"){
        const level=productName==null?1:({"First Purchase Pack":1,"Weekly Deal Pack 1":2,"Firearm Materials Pack":3,"Weekly Mythic Emblem Value Pack":4,"Weekly Deal Pack 2":5,"Mythic Emblem Pack":6})[productName];
        if(level)path="pack-"+level;
      }else if(kind==="coin"){
        const level=productName==null?6:({"60 WOW Coins":1,"325 WOW Coins":2,"660 WOW Coins":3,"1800 WOW Coins":4,"3850 WOW Coins":5,"8100 WOW Coins":6})[productName];
        if(level)path="wow-"+level;
      }
      if(path)return '<img class="r-pubg-art" alt="" src="./retail/web/pubg-'+path+'.webp" loading="eager">';
    }
    if(id==="gi"){
      const n=Number(String(productName||"").match(/^\d+/)?.[0]);
      const level=kind==="pass"?7:productName==null?6:({"60":1,"330":2,"1090":3,"2240":4,"3880":5,"8080":6})[n];
      if(level)return '<img alt="" src="./retail/web/gi-crystal-'+level+'.png" loading="eager">';
    }
    if(id==="rb"&&kind==="gift")return robuxCardArt(productName);
    if(id==="ml"&&kind==="pass"){
      const level=productName==null?3:({"Super Value Pass":1,"Weekly Elite Pack":2,"Weekly Diamond Pass":3,"Monthly Elite Pack":4,"Twilight Pass":5})[productName];
      if(level)return '<img alt="" src="./retail/web/ml-pass-'+level+'.png" loading="eager" style="border-radius:10px">';
    }
    if(id==="ml"&&kind==="currency"){
      const n=Number(String(productName||"").match(/^\d+/)?.[0]);
      const level=productName==null?8:({"55":1,"86":2,"165":2,"172":2,"257":3,"275":3,"344":3,"429":4,"514":4,"565":4,"706":4,"878":4,"963":4,"1060":5,"1412":5,"1498":5,"1928":5,"2195":6,"2539":6,"3688":6,"4394":7,"6944":7,"9994":8})[n];
      if(level)return '<img alt="" src="./retail/web/ml-diamond-'+level+'.png" loading="eager">';
    }
    if(id==="pubg"&&kind==="currency"){
      const level=productName==null?6:({"60 UC":1,"325 UC":2,"660 UC":3,"1800 UC":4,"3850 UC":5,"8100 UC":6})[productName];
      if(level)return '<img alt="" src="./retail/web/pubg-uc-'+level+'.png" loading="eager">';
    }
    return kind==="currency"?'<img alt="" src="./retail/web/'+id+'.svg" loading="eager">':genericArt[kind]||genericArt.gift;
  }
  let activeGame=null;
  function category(id,tabIndex=0) {
    if(!Object.hasOwn(brands,id))return;
    if(id==="tg"){activeGame=null;telegramCategory();const tab=["stars","premium","nft"][tabIndex];if(tab&&tab!=="stars"){showShopCategory(tab);resetTop();}return;}
    shopPage.classList.remove("r-telegram");
    const tabs=gameTabs[id]||[],section=tabs[tabIndex];
    if(!section)return;
    activeGame=id;
    const [key,shortTitle,title,subtitle,kind]=section;
    let options=data[id]?.[key]||[];
    if(id==="pubg"&&key==="Prime")options=[...options].sort((a,b)=>{
      const score=o=>Number(o.name.match(/\d+/)?.[0])*2+(o.name.includes("Plus")?1:0);
      return score(a)-score(b);
    });
    root.innerHTML=back+
      '<div class="r-game-view" data-game="'+id+'" data-subsection="'+tabIndex+'"><div class="r-game-hero"><div class="r-game-hero-copy"><small>'+esc(brands[id][0])+(id==="ml"?'<span class="s27-ml-global">GLOBAL</span>':'')+'</small><h1>'+esc(title)+'</h1><p>'+esc(subtitle)+'</p></div><div class="r-game-hero-art">'+gameArt(id,kind,undefined,key)+'</div></div>'+
      '<div class="r-game-tabs" role="tablist" aria-label="Тип товара">'+tabs.map((t,i)=>'<button type="button" role="tab" aria-selected="'+String(i===tabIndex)+'" data-game-tab="'+i+'">'+esc(t[1])+'</button>').join("")+'</div>'+

      '<div class="r-game-grid" role="tabpanel">'+(options.length?options.map(o=>{
        let name=String(o.name).replace(/^([0-9]{4,})(?=\s)/,n=>Number(n).toLocaleString("ru-RU"));
        if(id==="rb")name=name.replace(/\s+\(карта\)$/, "");
        if(id==="pubg"&&key==="Royal Pass")name=name.replace("уровни ","");
        if(id==="ml"&&kind==="currency"){const n=Number(String(o.name).match(/^\d+/)?.[0]);if(Number.isFinite(n)){const ending=n%100>=11&&n%100<=14?"алмазов":n%10===1?"алмаз":n%10>=2&&n%10<=4?"алмаза":"алмазов";name=n.toLocaleString("ru-RU")+" "+ending;}}
        return '<article class="r-game-pack'+(name.length>18?' r-game-long':'')+'"><div class="r-game-pack-art" aria-hidden="true">'+gameArt(id,kind,o.name,key)+'</div><strong class="r-game-name">'+esc(name)+'</strong><span class="r-game-price" title="Цена витрины">'+esc(priceText(o.previewUzs))+'</span><button type="button" class="r-game-buy" data-display="'+esc(identity(id,key,o))+'" disabled aria-label="Пока недоступно">'+bag+'</button></article>';
      }).join(""):'<p class="r-muted">Пока недоступно</p>')+'</div></div>';
    refreshCards(id);
    resetTop();
    const current=root.querySelector('[aria-selected="true"][data-game-tab]');
    current?.scrollIntoView({block:"nearest",inline:"center"});
  }
  root.addEventListener("click",e=>{
    if(e.target.closest("[data-home]")){activeGame=null;home();return;}
    const tab=e.target.closest("[data-game-tab]");
    if(tab&&activeGame){category(activeGame,Number(tab.dataset.gameTab));return;}
    const card=e.target.closest(".r-card");
    if(card)category(card.dataset.id);
  });
  window.S27Cart={
    hasGift:name=>[...cart.keys()].some(key=>catalog.get(key).group===giftGroup&&catalog.get(key).name===name),
    addGift(name,price){
      if(paying)return false;
      if(this.hasGift(name))return true;
      const key=registerGift(name,price);
      if(!key)return false;
      changeCart(key,1);return cart.has(key);
    }
  };
  // Existing profile, game library, VPN, support and historical order UI stay intact.
  window.StarsRetail={show(page){
    ++generation;
    if(page==="shop")home();
    if(page==="orders" && wallet){selectCartView("cart");cartBalanceCheckedAt=0;updateCart();wallet.orders();return;}
    if(page==="orders"){setOrderTab("active");loadOrders();}
  }};
  // Old purchase controls are hidden by CSS and disabled, preventing accidental use.
  document.querySelectorAll("#shopPage> :not(#s27Store) button,#purchasePanel button,#paymentPanel button").forEach(b=>b.disabled=true);
  setupCartHead();
  // On mobile, keep the recipient fields unobstructed while the software keyboard is open.
  const cartTouch=()=>matchMedia("(any-pointer: coarse)").matches||/^(ios|android)$/i.test(window.Telegram?.WebApp?.platform||"");
  const isRecipientField=el=>!!el?.matches?.("#s27CartPanel .s27-cart-recipient :is(input,select)");
  const viewportHeight=()=>{
    const h=[window.visualViewport?.height,window.innerHeight,window.Telegram?.WebApp?.viewportHeight].filter(v=>Number.isFinite(v)&&v>0);
    return h.length?Math.min(...h):window.innerHeight;
  };
  let cartStableHeight=viewportHeight(),cartFieldEditing=false,cartKeyboardShrunk=false;
  function showCartKeyboardEditing(active){
    cartFieldEditing=active;
    document.documentElement.classList.toggle("s27-recipient-editing",active);
    if(!active)cartKeyboardShrunk=false;
  }
  function beginCartKeyboardEditing(event){
    if(!cartTouch()||!isRecipientField(event.target)||!isCartVisible())return;
    if(!cartFieldEditing){cartStableHeight=Math.max(cartStableHeight,viewportHeight());cartKeyboardShrunk=false;}
    showCartKeyboardEditing(true);
  }
  function syncCartKeyboardViewport(){
    const height=viewportHeight();
    if(!isCartVisible()||!isRecipientField(document.activeElement)){
      showCartKeyboardEditing(false);cartStableHeight=Math.max(cartStableHeight,height);return;
    }
    if(!cartFieldEditing)return;
    if(cartStableHeight-height>100)cartKeyboardShrunk=true;
    if(cartKeyboardShrunk&&cartStableHeight-height<45){showCartKeyboardEditing(false);cartStableHeight=height;}
  }
  cartPanel?.addEventListener("focusin",beginCartKeyboardEditing);
  cartPanel?.addEventListener("pointerdown",beginCartKeyboardEditing);
  cartPanel?.addEventListener("focusout",()=>setTimeout(syncCartKeyboardViewport,0));
  window.visualViewport?.addEventListener("resize",syncCartKeyboardViewport);
  window.addEventListener("resize",syncCartKeyboardViewport);
  window.addEventListener("orientationchange",()=>{showCartKeyboardEditing(false);cartStableHeight=viewportHeight();});
  try{window.Telegram?.WebApp?.onEvent?.("viewportChanged",syncCartKeyboardViewport)}catch{}
  document.addEventListener("visibilitychange",()=>{if(!document.hidden){syncCartKeyboardViewport();void refreshCartBalance(true)}});
  document.getElementById("s27WalletDialog")?.addEventListener("close",()=>void refreshCartBalance(true));
  const launch=new URLSearchParams(window.location.search);
  const first=launch.get("section"), tab=Number(launch.get("tab")||0);
  if(first && Object.hasOwn(brands,first) && Number.isInteger(tab) && tab>=0 &&
     (first==="tg"?tab<3:tab<(gameTabs[first]?.length||0))){category(first,tab);}else{home();}
})();
