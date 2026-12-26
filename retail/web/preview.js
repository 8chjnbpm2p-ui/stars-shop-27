/* Read-only public storefront. No calls to checkout or supplier APIs. */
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
  const notice = '<div class="r-info">Каталог обновляется. Заказы и оплата временно недоступны.</div>';
  const resetTop=()=>{window.scrollTo({top:0,left:0,behavior:"instant"});if(document.scrollingElement)document.scrollingElement.scrollTop=0;};
  function home(){
    shopPage.classList.remove("r-telegram");
    const titles = {tg:"Telegram",pubg:"PUBG<br>Mobile",ml:"Mobile<br>Legends",gi:"Genshin<br>Impact",rb:"Roblox"};
    const descriptions = {tg:"Stars, Premium<br>и подарки",pubg:"UC, Prime<br>и Royale Pass",ml:"Алмазы<br>и пропуски",gi:"Кристаллы<br>и благословение",rb:"Подарочные карты"};
    root.innerHTML='<h1>Магазин</h1>'+notice+'<div class="r-grid s27-claude-grid">'+Object.entries(brands).map(([id,v])=>
      '<button type="button" class="r-card s27-claude-card" data-id="'+id+'" aria-label="'+esc(v[0]+", "+v[1])+'"><span class="s27-claude-art"><img alt="" class="r-cover" src="./retail/web/'+id+'-claude-v2.svg" loading="eager"></span><span class="s27-claude-copy"><b>'+titles[id]+'</b><small>'+descriptions[id]+'</small></span>'+(id==="rb"?'<span class="s27-claude-go" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M5 11L11 5M6 5h5v5"/></svg></span>':'')+'</button>'
    ).join("")+'</div>';
    resetTop();
  }
  const unavailable = '<span class="r-price" style="white-space:normal">Цена уточняется</span>';
  // Keep the original gold Telegram hero, tabs and illustrated cards.
  function lockCard(card) {
    const price=card.querySelector(".price");
    if(price){delete price.dataset.priceUzs; delete price.dataset.priceRub; delete price.dataset.pricePrefix; price.textContent="Цена уточняется";}
    const buy=card.querySelector("button");
    if(buy){buy.removeAttribute("onclick");buy.disabled=true;buy.setAttribute("aria-label","Пока недоступно");buy.textContent="Недоступно";}
  }
  let telegramPrepared=false;
  function telegramCategory(){
    shopPage.classList.add("r-telegram");
    root.innerHTML=back+'<span class="r-preview-pill">Оплата готовится</span>';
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
      const lockGifts=()=>{gifts.querySelectorAll("button").forEach(b=>{b.disabled=true;if(b.classList.contains("market-lot"))b.setAttribute("aria-label",b.querySelector("strong")?.textContent+" · архив");});};
      new MutationObserver(lockGifts).observe(list,{childList:true,subtree:true});
      gifts.addEventListener("click",e=>{if(e.target.closest("button")){e.preventDefault();e.stopImmediatePropagation();}},true);
      gifts.addEventListener("submit",e=>{e.preventDefault();e.stopImmediatePropagation();},true);
      lockGifts();
      telegramPrepared=true;
    }
    shopPage.querySelectorAll(".shop-tabs button").forEach(b=>{b.disabled=false;});
    showShopCategory("stars");
    resetTop();
  }
  function category(id) {
    if(!Object.hasOwn(brands,id))return;
    if(id==="tg")return telegramCategory();
    shopPage.classList.remove("r-telegram");
    const sections=data[id]||{};
    const special={tg:"Условия поставки Telegram проверяются. Подарки пока недоступны.",rb:"Продажа карт будет доступна только после подтверждения авторизации продавца."};
    root.innerHTML=back+'<div class="r-heading"><img alt="" class="r-thumb r-'+id+'" src="./retail/web/'+id+'.svg"><h1>'+brands[id][0]+'</h1></div>'+notice+
      (special[id]?'<p class="r-muted">'+special[id]+'</p>':'<p class="r-muted">Пакеты из каталога поставщика. Окончательная цена будет показана после подтверждения условий оплаты.</p>')+
      Object.entries(sections).map(([title,options])=>'<h2>'+esc(title)+'</h2><div class="r-paper r-packages">'+
      (options.length?options.map(o=>'<button type="button" disabled><span>'+esc(o.name)+'</span>'+unavailable+'</button>').join(""):'<div style="padding:16px 0">Пока недоступно</div>')+'</div>').join("");
    resetTop();
  }
  root.addEventListener("click",e=>{
    if(e.target.closest("[data-home]"))home();
    else {const card=e.target.closest(".r-card");if(card)category(card.dataset.id);}
  });
  // Existing profile, game library, VPN, support and historical order UI stay intact.
  window.StarsRetail={show(page){
    if(page==="shop")home();
    if(page==="orders"){setOrderTab("active");loadOrders();}
  }};
  // Old purchase controls are hidden by CSS and disabled, preventing accidental use.
  document.querySelectorAll("#shopPage> :not(#s27Store) button,#purchasePanel button,#paymentPanel button").forEach(b=>b.disabled=true);
  home();
})();
