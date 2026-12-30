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
  const back = '<button type="button" class="r-back" data-home>← В магазин</button>';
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
      for(const item of items)if(item&&typeof item.name==="string"&&Number.isSafeInteger(item.previewUzs)&&item.previewUzs>0){
        catalog.set(identity(cat,group,item),{cat,group,name:item.name,price:item.previewUzs});
      }
    }
  }
  const cart=new Map();
  const cartKey="s27-local-cart-v1";
  try{
    for(const [key,n] of JSON.parse(sessionStorage.getItem(cartKey)||"[]")){
      if(catalog.has(key)&&Number.isSafeInteger(n)&&n>0&&n<=99)cart.set(key,n);
    }
  }catch{}
  const cartCount=()=>[...cart.values()].reduce((sum,n)=>sum+n,0);
  const cartTotal=()=>[...cart].reduce((sum,[key,n])=>sum+catalog.get(key).price*n,0);
  const cartBar=()=>`<button type="button" class="s27-cart-jump" data-cart-open><span>🛍 ${t("Корзина","Savat")}</span><strong data-cart-count>${cartCount()}</strong><span data-cart-total>${priceText(cartTotal())}</span></button>`;
  function updateCart(){
    try{sessionStorage.setItem(cartKey,JSON.stringify([...cart]))}catch{}
    document.querySelectorAll("[data-cart-count]").forEach(n=>n.textContent=String(cartCount()));
    document.querySelectorAll("[data-cart-total]").forEach(n=>n.textContent=cartTotal()?priceText(cartTotal()):"0 сум");
    document.querySelectorAll("button[data-display]").forEach(button=>{
      if(!catalog.has(button.dataset.display))return;
      const n=cart.get(button.dataset.display)||0;
      button.classList.toggle("s27-added",n>0);
      button.setAttribute("aria-label",t("В корзину","Savatga")+" · "+catalog.get(button.dataset.display).name+(n?" · "+n:""));
      if(button.closest("#shopStarsCategory,#shopPremiumCategory"))button.textContent=n?t("В корзине · "+n,"Savatda · "+n):t("В корзину","Savatga");
      else{
        let tag=button.querySelector(".s27-cart-qty");
        if(n&&!tag){tag=document.createElement("span");tag.className="s27-cart-qty";button.append(tag)}
        if(tag){if(n)tag.textContent=String(n);else tag.remove()}
      }
    });
    const panel=document.getElementById("s27CartPanel");
    if(!panel)return;
    const list=[...cart].map(([key,n])=>{
      const item=catalog.get(key),encoded=esc(key);
      return `<article class="mwItem s27-cart-item"><small>${esc(brands[item.cat][0])} · ${esc(item.group)}</small>
        <div class="s27-cart-line"><strong>${esc(item.name)}</strong><b>${esc(priceText(item.price*n))}</b></div>
        <div class="s27-cart-controls"><div class="s27-cart-step"><button type="button" data-cart-action="minus" data-cart-key="${encoded}" aria-label="${t("Уменьшить количество","Kamaytirish")}">−</button><b>${n}</b><button type="button" data-cart-action="plus" data-cart-key="${encoded}" aria-label="${t("Увеличить количество","Ko‘paytirish")}" ${n>=99?"disabled":""}>+</button></div>
        <button type="button" class="s27-cart-remove" data-cart-action="remove" data-cart-key="${encoded}">${t("Удалить","O‘chirish")}</button></div>
        </article>`;
    }).join("");
    panel.innerHTML=`<div class="mwRow"><h3>${t("Корзина","Savat")} <span class="s27-cart-total-count">${cartCount()}</span></h3></div>`+
      (list?list+`<div class="mwItem s27-cart-summary"><div class="mwRow"><span>${t("Итого","Jami")}</span><strong>${esc(priceText(cartTotal()))}</strong></div>
        <small>${t("Предварительная сумма. Оплата пока недоступна.","Taxminiy summa. To‘lov hozircha mavjud emas.")}</small>
        <button type="button" class="s27wallet-close" disabled>${t("Оплатить","To‘lash")}</button></div>`:
        `<div class="mwItem"><p>${t("Добавьте товары из разных категорий.","Turli bo‘limlardan mahsulot qo‘shing.")}</p><button type="button" class="s27wallet-close mwLite" data-cart-shop>${t("В магазин","Do‘konga")}</button></div>`);
  }
  function changeCart(key,delta){
    if(!catalog.has(key))return;
    const n=Math.min(99,Math.max(0,(cart.get(key)||0)+delta));
    if(n)cart.set(key,n);else cart.delete(key);
    updateCart();
  }
  shopPage.addEventListener("click",event=>{
    const add=event.target.closest("button[data-display]");
    if(add&&catalog.has(add.dataset.display)&&!add.disabled){
      event.preventDefault();event.stopPropagation();changeCart(add.dataset.display,1);return;
    }
    if(event.target.closest("[data-cart-open]")){event.preventDefault();event.stopPropagation();showPage("orders");}
  });
  document.getElementById("s27CartPanel")?.addEventListener("click",event=>{
    if(event.target.closest("[data-cart-shop]")){showPage("shop");return}
    const button=event.target.closest("[data-cart-action]");
    if(!button||button.disabled)return;
    const key=button.dataset.cartKey;
    if(button.dataset.cartAction==="remove"){cart.delete(key);updateCart();return}
    changeCart(key,button.dataset.cartAction==="plus"?1:-1);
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
      if(id==="tg")button.textContent=item?t("В корзину","Savatga"):t("Недоступно","Mavjud emas");
      button.setAttribute("aria-label",item?t("В корзину","Savatga")+" · "+item.name:t("Недоступно","Mavjud emas"));
    }
    updateCart();
  }
  const resetTop=()=>{window.scrollTo({top:0,left:0,behavior:"instant"});if(document.scrollingElement)document.scrollingElement.scrollTop=0;};
  function home(){
    ++generation; activeGame=null;
    shopPage.classList.remove("r-telegram");
    const titles = {tg:"Telegram",pubg:"PUBG<br>Mobile",ml:"Mobile<br>Legends",gi:"Genshin<br>Impact",rb:"Roblox"};
    const descriptions = {tg:"Stars, Premium<br>и подарки",pubg:"UC, Prime<br>и Royale Pass",ml:"Алмазы<br>и пропуски",gi:"Кристаллы<br>и благословение",rb:"Подарочные карты"};
    root.innerHTML=(wallet?.banner||'')+cartBar()+'<div class="r-grid s27-claude-grid">'+Object.entries(brands).map(([id,v])=>
      '<button type="button" class="r-card s27-claude-card" data-id="'+id+'" aria-label="'+esc(v[0]+", "+v[1])+'"><span class="s27-claude-art"><img alt="" class="r-cover" src="./retail/web/'+id+(id==='tg'?'-claude-v2.svg':'-claude-v3.svg')+'" loading="eager"></span><span class="s27-claude-copy"><b>'+titles[id]+'</b><small>'+descriptions[id]+'</small></span>'+(id==="rb"?'<span class="s27-claude-go" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M5 11L11 5M6 5h5v5"/></svg></span>':'')+'</button>'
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
    root.innerHTML='<div class="s27-cart-toolbar">'+back+cartBar()+'</div>';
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
    root.innerHTML='<div class="s27-cart-toolbar">'+back+cartBar()+'</div>'+
      '<div class="r-game-view" data-game="'+id+'" data-subsection="'+tabIndex+'"><div class="r-game-hero"><div class="r-game-hero-copy"><small>'+esc(brands[id][0])+'</small><h1>'+esc(title)+'</h1><p>'+esc(subtitle)+'</p></div><div class="r-game-hero-art">'+gameArt(id,kind,undefined,key)+'</div></div>'+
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
  // Existing profile, game library, VPN, support and historical order UI stay intact.
  window.StarsRetail={show(page){
    ++generation;
    if(page==="shop")home();
    if(page==="orders" && wallet){updateCart();wallet.orders();return;}
    if(page==="orders"){setOrderTab("active");loadOrders();}
  }};
  // Old purchase controls are hidden by CSS and disabled, preventing accidental use.
  document.querySelectorAll("#shopPage> :not(#s27Store) button,#purchasePanel button,#paymentPanel button").forEach(b=>b.disabled=true);
  const launch=new URLSearchParams(window.location.search);
  const first=launch.get("section"), tab=Number(launch.get("tab")||0);
  if(first && Object.hasOwn(brands,first) && Number.isInteger(tab) && tab>=0 &&
     (first==="tg"?tab<3:tab<(gameTabs[first]?.length||0))){category(first,tab);}else{home();}
})();
