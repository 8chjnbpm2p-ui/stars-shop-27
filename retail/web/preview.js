/* Read-only public storefront. No calls to checkout or supplier APIs. */
(() => {
  "use strict";
  const root = document.getElementById("s27Store");
  if (!root) return;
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
  function home(){
    root.innerHTML='<h1>Магазин</h1>'+notice+'<div class="r-grid">'+Object.entries(brands).map(([id,v])=>
      '<button type="button" class="r-card" data-id="'+id+'"><span class="r-art r-'+id+'"><img alt="" class="r-cover" src="./retail/web/'+id+'-cover.svg" loading="eager"></span><span class="r-caption"><strong>'+v[0]+'</strong>'+chevron+'<small>'+v[1]+'</small></span></button>'
    ).join("")+'</div>';
  }
  const unavailable = '<span class="r-price" style="white-space:normal">Цена уточняется</span>';
  function category(id) {
    if(!Object.hasOwn(brands,id))return;
    const sections=data[id]||{};
    const special={tg:"Условия поставки Telegram проверяются. Подарки пока недоступны.",rb:"Продажа карт будет доступна только после подтверждения авторизации продавца."};
    root.innerHTML=back+'<div class="r-heading"><img alt="" class="r-thumb r-'+id+'" src="./retail/web/'+id+'.svg"><h1>'+brands[id][0]+'</h1></div>'+notice+
      (special[id]?'<p class="r-muted">'+special[id]+'</p>':'<p class="r-muted">Пакеты из каталога поставщика. Окончательная цена будет показана после подтверждения условий оплаты.</p>')+
      Object.entries(sections).map(([title,options])=>'<h2>'+esc(title)+'</h2><div class="r-paper r-packages">'+
      (options.length?options.map(o=>'<button type="button" disabled><span>'+esc(o.name)+'</span>'+unavailable+'</button>').join(""):'<div style="padding:16px 0">Пока недоступно</div>')+'</div>').join("");
    window.scrollTo(0,0);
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
