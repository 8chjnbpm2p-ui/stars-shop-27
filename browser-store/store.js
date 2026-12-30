/* Independent browser catalogue: no Telegram Mini App SDK, game engine or automatic payment. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => {const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
  const asset="./retail/web/";
  const amber="./design/amber/art/";
  const money=n=>Number.isSafeInteger(n)&&n>=0?n.toLocaleString("ru-RU")+" сум":"Цена уточняется";
  const brands={
    tg:["Telegram","Stars, Premium и подарки"],pubg:["PUBG Mobile","UC, Prime, Royale Pass"],
    ml:["Mobile Legends","Алмазы и пропуски"],gi:["Genshin Impact","Кристаллы и благословение"],rb:["Roblox","Подарочные карты"]
  };
  const categoryData=window.S27PreviewCatalogue||{};
  const items=[];
  for(const [brand,groups] of Object.entries(categoryData)){
    if(!Object.hasOwn(brands,brand)||!groups||typeof groups!=="object")continue;
    for(const [group,rows] of Object.entries(groups)){
      if(!Array.isArray(rows))continue;
      for(const row of rows){
        if(!row||typeof row.name!=="string"||!Number.isSafeInteger(row.previewUzs)||row.previewUzs<=0)continue;
        items.push({key:JSON.stringify([brand,group,row.name,row.previewUzs]),brand,group,name:row.name,price:row.previewUzs});
      }
    }
  }
  const byKey=new Map(items.map(item=>[item.key,item]));
  const actualProducts=new Map();
  let activeBrand=null, activeGroup=null, query="", all=false, page="home", toastTimer;
  const basketKey="mirohodec-browser-list-v1";
  let localBasket={};
  try{
    const raw=JSON.parse(localStorage.getItem(basketKey)||"{}");
    if(raw&&typeof raw==="object"&&!Array.isArray(raw))for(const [k,n] of Object.entries(raw)){
      if(byKey.has(k)&&Number.isSafeInteger(n)&&n>0&&n<=9)localBasket[k]=n;
    }
  }catch{}
  const formatTitle=item=>{
    if(item.brand==="ml"&&item.group==="Алмазы")return item.name.replace(" 💎"," алмазов");
    return item.name.replace(/^(\d{4,})(?=\s)/,n=>Number(n).toLocaleString("ru-RU"));
  };
  const fallbackArt=brand=>asset+brand+".svg";
  function art(item){
    const n=Number(item.name.match(/^\d+/)?.[0]),g=item.group;
    if(item.brand==="tg"){
      if(g==="Stars")return ({50:amber+"s0.webp",100:amber+"s1.webp",250:amber+"s2.webp",500:amber+"s3.webp"})[n]||asset+"stars-"+n+".webp";
      const m=item.name.match(/(3|6|12) мес/);return m?asset+"premium-"+m[1]+".webp":amber+"extra3.webp";
    }
    const idx=items.filter(x=>x.brand===item.brand&&x.group===g).findIndex(x=>x.key===item.key)+1;
    if(item.brand==="pubg"){
      if(g==="UC")return asset+"pubg-uc-"+idx+".png";
      if(g==="Prime"){
        const m=Number(item.name.match(/\d+/)?.[0]),base=({1:1,3:3,6:5,12:7})[m];
        return asset+"pubg-prime-"+(base+(item.name.includes("Plus")?1:0))+".webp";
      }
      if(g==="Royal Pass")return asset+"pubg-royale-"+idx+".webp";
      if(g==="Наборы и паки")return asset+"pubg-pack-"+idx+".webp";
      if(g.startsWith("WOW Coins"))return asset+"pubg-wow-"+idx+".webp";
    }
    if(item.brand==="gi")return asset+"gi-crystal-"+(g==="Благословение полой луны"?7:idx)+".png";
    if(item.brand==="ml"){
      if(g!=="Алмазы")return asset+"ml-pass-"+idx+".png";
      const levels={55:1,86:2,165:2,172:2,257:3,275:3,344:3,429:4,514:4,565:4,706:4,878:4,963:4,1060:5,1412:5,1498:5,1928:5,2195:6,2539:6,3688:6,4394:7,6944:7,9994:8};
      return asset+"ml-diamond-"+(levels[n]||1)+".png";
    }
    if(item.brand==="rb")return asset+"robux-gold.png";
    return fallbackArt(item.brand);
  }
  function imgFor(item){const img=el("img");img.alt="";img.loading="lazy";img.decoding="async";img.src=art(item);img.addEventListener("error",()=>{img.src=fallbackArt(item.brand)},{once:true});return img;}
  function icon(id){const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");const use=document.createElementNS(svg.namespaceURI,"use");use.setAttribute("href","#i-"+id);svg.append(use);return svg;}
  const saveBasket=()=>{try{localStorage.setItem(basketKey,JSON.stringify(localBasket));}catch{}};
  const localRows=()=>Object.entries(localBasket).map(([k,n])=>[byKey.get(k),n]).filter(([i,n])=>i&&n>0);
  function toast(message){clearTimeout(toastTimer);$("toast").textContent=message;$("toast").hidden=false;toastTimer=setTimeout(()=>$("toast").hidden=true,2200);}
  function updateCount(){
    const server=window.BrowserCheckout;
    const count=server?.liveOrders?server.state.cart.items.length:localRows().reduce((s,[,n])=>s+n,0);
    document.querySelectorAll("[data-basket-count]").forEach(b=>b.textContent=String(count));
  }
  function add(item){
    const actual=actualProducts.get(item.key);
    if(actual?.available&&window.BrowserCheckout?.available&&(!window.BrowserCheckout.state||window.BrowserCheckout.liveOrders)){
      window.BrowserCheckout.recipient(actual);return;
    }
    if(window.BrowserCheckout?.liveOrders){toast("Этот товар пока недоступен для оплаты.");return;}
    if(Object.values(localBasket).reduce((s,n)=>s+n,0)>=20){toast("В списке не больше 20 товаров.");return;}
    const current=localBasket[item.key]||0;
    if(current>=9){toast("Не больше 9 одинаковых товаров.");return;}
    localBasket[item.key]=current+1;saveBasket();updateCount();renderProducts();toast("Добавлено в список");
  }
  function chooseBrand(id){
    activeBrand=id;activeGroup=null;all=true;query="";$("catalogSearch").value="";
    renderBrands();renderProducts();$("productSection").scrollIntoView({block:"start",behavior:"smooth"});
  }
  function renderBrands(){
    $("brandGrid").replaceChildren(...Object.entries(brands).map(([id,[label,desc]])=>{
      const b=el("button","brand-card");b.type="button";b.dataset.brand=id;b.setAttribute("aria-pressed",String(activeBrand===id));
      const wrap=el("span","brand-art"),img=el("img");img.alt="";img.src=asset+id+"-studio.webp";img.addEventListener("error",()=>img.src=fallbackArt(id),{once:true});wrap.append(img);
      b.append(wrap,el("strong","",label),el("small","",desc));b.addEventListener("click",()=>chooseBrand(id));return b;
    }));
  }
  function visibleItems(){
    const q=query.toLowerCase().trim();
    if(q)return items.filter(i=>(brands[i.brand][0]+" "+i.group+" "+i.name).toLowerCase().includes(q));
    if(activeBrand)return items.filter(i=>i.brand===activeBrand&&(!activeGroup||i.group===activeGroup));
    if(all)return items;
    const picks=["50 Stars","100 Stars","Premium · 3 мес.","660 UC","Weekly Diamond Pass","257 💎","Благословение полой луны","500 Robux (карта)"];
    return picks.map(name=>items.find(x=>x.name===name)).filter(Boolean);
  }
  function renderProducts(){
    const visible=visibleItems(),server=window.BrowserCheckout;
    $("productTitle").textContent=query?"Результаты поиска":activeGroup||brands[activeBrand]?.[0]||(all?"Все товары":"Популярное");
    $("productHint").textContent=visible.length+" товар"+(visible.length===1?"":visible.length>=2&&visible.length<=4?"а":"ов")+" · "+(server?.available?"Доступные товары проверены сервером":"Ориентировочные цены");
    $("allProducts").hidden=all&&!activeBrand&&!query;
    const tabs=$("groupTabs");tabs.hidden=!activeBrand||Boolean(query);tabs.replaceChildren();
    if(!tabs.hidden){
      const groups=[null,...new Set(items.filter(i=>i.brand===activeBrand).map(i=>i.group))];
      for(const g of groups){const b=el("button","",g||"Все");b.type="button";b.setAttribute("aria-pressed",String(g===activeGroup));b.addEventListener("click",()=>{activeGroup=g;renderProducts()});tabs.append(b);}
      if(activeBrand==="tg"){const b=el("button","","Подарки");b.type="button";b.addEventListener("click",()=>navigate("gifts"));tabs.append(b);}
    }
    const cards=visible.map(item=>{
      const live=actualProducts.get(item.key),canBuy=live?.available&&server?.available&&(!server.state||server.liveOrders);
      const card=el("article","product-card");card.dataset.product=item.key;
      const cover=el("div","product-art");cover.append(imgFor(item),el("small","label",canBuy?"В наличии":brands[item.brand][0]));
      const addButton=el("button","add-cart"+(localBasket[item.key]&&!server?.liveOrders?" selected":""),localBasket[item.key]&&!server?.liveOrders?"✓":"+");addButton.type="button";
      addButton.setAttribute("aria-label",(canBuy?"Выбрать получателя: ":"В список: ")+formatTitle(item));
      addButton.disabled=Boolean(server?.liveOrders&&!canBuy);addButton.addEventListener("click",()=>add(item));
      card.append(cover,el("strong","product-title",formatTitle(item)),el("span","product-price"+(canBuy?" live-price":""),money(canBuy?live.price:item.price)),addButton);return card;
    });
    $("productGrid").replaceChildren(...(cards.length?cards:[el("div","empty-state","Товары не найдены. Попробуй другое название.")]));
  }
  function changeQuantity(key,n){
    if(n<=0)delete localBasket[key];else if(n<=9&&Object.values(localBasket).reduce((s,n)=>s+n,0)-(localBasket[key]||0)+n<=20)localBasket[key]=n;
    saveBasket();updateCount();renderBasket();
  }
  function localInquiry(){
    return "Привет! Подскажи, пожалуйста, актуальную цену и наличие товаров:\n"+localRows().map(([i,n])=>brands[i.brand][0]+" — "+i.name+(n>1?" × "+n:"")).join("\n")+"\nИз браузерной витрины Mirohodec Shop.";
  }
  function renderLocalBasket(){
    const rows=localRows(),total=rows.reduce((s,[i,n])=>s+i.price*n,0);
    $("basketTotal").textContent=money(total);$("basketPriceLabel").textContent="Ориентировочная стоимость";$("basketHint").textContent="Оплата на сайте пока недоступна. Уточни наличие и окончательную цену с продавцом.";
    const els=rows.map(([item,n])=>{
      const row=el("article","basket-row"),copy=el("div","basket-item-copy"),controls=el("div","basket-controls");
      copy.append(el("b","",formatTitle(item)),el("small","",brands[item.brand][0]+" · "+money(item.price)));
      for(const [text,change,label] of [["−",-1,"Уменьшить количество"],["+",1,"Увеличить количество"]]){
        const b=el("button","",text);b.type="button";b.setAttribute("aria-label",label+" "+formatTitle(item));b.disabled=change>0&&(n>=9||Object.values(localBasket).reduce((s,n)=>s+n,0)>=20);
        b.addEventListener("click",()=>changeQuantity(item.key,n+change));controls.append(b);if(change<0)controls.append(el("span","",String(n)));
      }
      const del=el("button","","×");del.type="button";del.setAttribute("aria-label","Убрать "+formatTitle(item));del.addEventListener("click",()=>changeQuantity(item.key,0));controls.append(del);
      row.append(imgFor(item),copy,controls,el("strong","",money(item.price*n)));return row;
    });
    $("basketItems").replaceChildren(...(els.length?els:[el("div","empty-state","Ты пока ничего не выбрал.")]));
    const link=$("cartInquiry"),copy=$("copyInquiry");link.hidden=false;copy.hidden=false;$("cartNote").hidden=false;$("serverCartActions").hidden=true;
    link.classList.toggle("disabled",!rows.length);link.setAttribute("aria-disabled",String(!rows.length));link.href="https://t.me/mr_mirohodec?text="+encodeURIComponent(localInquiry());copy.disabled=!rows.length;
  }
  function renderBasket(){
    if(window.BrowserCheckout?.liveOrders)window.BrowserCheckout.renderBasket();
    else renderLocalBasket();
  }
  function navigate(next,{history=true}={}){
    if(!["home","gifts","basket","account","support"].includes(next))next="home";page=next;
    for(const section of document.querySelectorAll("[data-page]"))section.hidden=section.dataset.page!==next;
    document.querySelectorAll("[data-nav]").forEach(b=>b.setAttribute("aria-current",b.dataset.nav===next?"page":"false"));
    if(history&&location.hash!=="#"+next)window.history.pushState(null,"","#"+next);
    window.scrollTo({top:0,behavior:"instant"});
    if(next==="basket")renderBasket();
    if(next==="account")window.BrowserCheckout?.renderAccount();
    if(next==="gifts"&&!$("giftCollections").hasChildNodes()){
      const script=document.createElement("script");script.src="./gifts/collections.js";script.onerror=()=>$("giftCollections").textContent="Не удалось загрузить каталог подарков. Попробуй позже.";document.body.append(script);
    }
  }
  function matchProducts(rows){
    actualProducts.clear();
    for(const v of rows||[]){
      const d=v?.display;
      if(!d||!Number.isSafeInteger(v.price)||v.price<=0||typeof v.sku!=="string"||!Array.isArray(v.fields)||typeof v.version!=="string")continue;
      const key=JSON.stringify([d.category,d.group,d.name,d.uzs]);
      if(!byKey.has(key))continue;
      actualProducts.set(key,actualProducts.has(key)?null:v);
    }
    renderProducts();updateCount();renderBasket();
  }
  $("browseCatalogue").addEventListener("click",()=>$("catalogue").scrollIntoView({block:"start",behavior:"smooth"}));
  $("catalogSearch").addEventListener("input",e=>{query=e.target.value;activeBrand=null;activeGroup=null;all=Boolean(query);renderBrands();renderProducts()});
  $("allProducts").addEventListener("click",()=>{all=true;activeBrand=null;activeGroup=null;query="";$("catalogSearch").value="";renderBrands();renderProducts()});
  $("copyInquiry").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(localInquiry());toast("Список скопирован");}catch{toast("Не удалось скопировать. Открой черновик сообщения.");}});
  document.addEventListener("click",e=>{const b=e.target.closest("[data-nav]");if(b){e.preventDefault();navigate(b.dataset.nav);}});
  window.addEventListener("popstate",()=>navigate(location.hash.slice(1),{history:false}));
  window.BrowserStore={money,el,toast,icon,navigate,renderProducts,renderBasket,renderLocalBasket,updateCount,matchProducts,byKey,items,art,imgFor};
  renderBrands();renderProducts();updateCount();navigate(location.hash.slice(1)||"home",{history:false});
})();
