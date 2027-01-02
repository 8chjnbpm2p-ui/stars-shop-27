  async function practice(view="buyer",message=""){
    show(t("Пополнение баланса","Balansni to‘ldirish"),`<p role="status">${t("Загрузка…","Yuklanmoqda…")}</p>`);
    try{
      const s=await loadDepositState();
      renderDeposit(view,s,message);
    }catch(e){show(t("Пополнение баланса","Balansni to‘ldirish"),`<p role="alert">${esc(e.message)}</p>`+btn("wallet","Назад",true));}
  }
  async function wallet(page=0){
    const title=t("Баланс","Balans");
    show(title,`<p role="status">${t("Загрузка…","Yuklanmoqda…")}</p>`);
    const current=generation;
    let data=null;try{data=await api("wallet?page="+page)}catch{}
    let dep=null;try{dep=await loadDepositState()}catch{}
    if(generation!==current||!modal.open)return;
    if(!data){
      show(title,`<p>${t("Не удалось загрузить баланс.","Balans yuklanmadi.")}</p>`);
      return;
    }
    const mainBalance=Number(data.balance)||0;
    const depositBalance=dep?Number(dep.balance)||0:0;
    const shown=mainBalance+depositBalance;
    const items=[...data.operations,...data.requests].sort((a,b)=>Date.parse(b.created)-Date.parse(a.created));
    const html=`<div class="s27wallet-hero"><small>${t("Баланс","Balans")}</small><strong>${moneyUZS(shown)}</strong></div>`+
      (items.length?`<h3>${t("Операции","Amaliyotlar")}</h3>`:"")+
      items.map(r=>`<article class="mwItem">${row(badge(r.kind||r.state),num(r.amount)+" UZS")}<small>${date(r.created)} · ${esc(r.kind==="purchase"?r.ref.slice(0,10):(r.ref||r.id))}</small></article>`).join("")+
      (page||data?.more?'<div class="mwPair">'+(page?btn("wallet:"+(page-1),"←",true):"")+(data?.more?btn("wallet:"+(page+1),"→",true):"")+"</div>":"");
    show(title,html+practiceEntry());
  }
  // The history endpoints are read-only. Older servers can return plain-text 405.
  let historyRequest=0;
  async function getHistory(path){
    const raw=window.Telegram?.WebApp?.initData;
    if(!demo&&!raw)throw Error(t("Откройте магазин в Telegram.","Do‘konni Telegram orqali oching."));
    const headers=demo?{"X-Miro-Test":"local"}:{"X-Telegram-Init-Data":raw};
    const res=await fetch((demo?"/local/stars/orders":API_BASE+path),{headers,credentials:"omit",cache:"no-store",redirect:"error"});
    if(!res.ok){
      const err=Error(res.status===401||res.status===403?t("Откройте магазин в Telegram заново.","Telegramda do‘konni qayta oching."):t("История заказов временно недоступна.","Buyurtmalar tarixi vaqtincha mavjud emas."));
      err.status=res.status;throw err;
    }
    const data=await res.json().catch(()=>null);
    const rows=Array.isArray(data)?data:data?.orders;
    if(!Array.isArray(rows))throw Error(t("Не удалось загрузить историю.","Tarix yuklanmadi."));
    return {rows,rev:data?.rev||0};
  }
  async function retailHistory(){
    try{
      const result=await getHistory("/api/retail/orders");
      return {...result,live:true};
    }catch(err){
      if(err.status!==404&&err.status!==405)throw err;
      const result=await getHistory("/api/retail/order-history");
      return {...result,live:false};
    }
  }
  function historyIcon(name,category){
    const s=String(name||"").toLowerCase(),cat=String(category||"").toLowerCase();
    let type="order",group=t("Заказ","Buyurtma"),svg='<rect x="9" y="7" width="22" height="28" rx="4" fill="#f4bd52"/><path d="M15 15h10M15 21h10M15 27h7" stroke="#8e621d" stroke-width="2.4" stroke-linecap="round"/>';
    if(/stars|зв[её]зд/.test(s)){type="stars";group="Telegram Stars";svg='<path d="m20 3 5.1 11 12 1.7-8.7 8.5 2.1 12-10.5-5.7-10.6 5.7 2.1-12L2.8 15.7l12-1.7z" fill="#ffb923" stroke="#d89510" stroke-width="1"/><path d="m20 3-5.2 11-12 1.7 17.2 5.3z" fill="#ffe783"/><path d="m20 21 10.5 15.2-2.1-12 8.7-8.5z" fill="#ed9e08"/><path d="m20 21-9.4 15.2L20 30.5l10.5 5.7z" fill="#ffc84b"/>';}
    else if(/💎|алмаз|diamond/.test(s)&&(!cat||cat==="ml")||cat==="ml"){type="diamond";group="Mobile Legends";svg='<path d="M2 15 10 5h20l8 10-18 22z" fill="#4ba9ed" stroke="#1b78bf" stroke-width="1"/><path d="m2 15 18 22L13 15z" fill="#2586d3"/><path d="m38 15-18 22 7-22z" fill="#1377ce"/><path d="M10 5h20l-3 10H13z" fill="#a6e5ff"/><path d="m2 15 8-10 3 10zm36 0-8-10-3 10z" fill="#6ed0ff"/><path d="m13 15 7 22 7-22z" fill="#6ecbff"/><path d="M7 10h9M20 7h6" stroke="#e3f8ff" stroke-width="1.7" stroke-linecap="round"/>';}
    else if(/premium/.test(s)){type="premium";group="Telegram Premium";svg='<path d="m20 3 5 11 12 2-9 8 2 12-10-6-10 6 2-12-9-8 12-2z" fill="#8b80ef" stroke="#7462cd" stroke-width="1"/><path d="m20 3-5 11-12 2 17 5z" fill="#d9caff"/><path d="m20 21 10 15-2-12 9-8z" fill="#6052c8"/>';}
    else if(/\buc\b|pubg|royal|elite pass/.test(s)||cat==="pubg"){type="uc";group="PUBG Mobile";}
    else if(/robux|roblox/.test(s)||cat==="rb"){type="robux";group="Roblox";}
    else if(/genshin|welkin|crystal/.test(s)||cat==="gi"){type="genshin";group="Genshin Impact";}
    else if(/#\d+/.test(s)){type="gift";group=t("Подарок Telegram","Telegram sovg‘asi");}
    const n=Number(String(name||"").match(/^\s*(\d+)/)?.[1]||0);
    let photo="";
    if(type==="stars"){
      const smallStars={50:"s0",100:"s1",250:"s2",500:"s3"};
      if(smallStars[n])photo="./design/amber/art/"+smallStars[n]+".webp";
      else if([1000,2000,5000,10000,15000].includes(n))photo="./retail/web/stars-"+n+".webp";
    }else if(type==="diamond"){
      const level=({55:1,86:2,165:2,172:2,257:3,275:3,344:3,429:4,514:4,565:4,706:4,878:4,963:4,1060:5,1412:5,1498:5,1928:5,2195:6,2539:6,3688:6,4394:7,6944:7,9994:8})[n];
      if(level)photo="./retail/web/ml-diamond-"+level+".png";
      else {const passes={"super value pass":1,"weekly elite pack":2,"weekly diamond pass":3,"monthly elite pack":4,"twilight pass":5};const pass=Object.keys(passes).find(k=>s.startsWith(k));if(pass)photo="./retail/web/ml-pass-"+passes[pass]+".png";}
    }else if(type==="premium"){
      const months=Number(s.match(/\b(3|6|12)\b/)?.[1]||0);if(months)photo="./retail/web/premium-"+months+".webp";
    }
    const fallback='<svg width="34" height="34" viewBox="0 0 40 40" aria-hidden="true">'+svg+'</svg>';
    return {type,group,svg:photo?'<img class="s27-history-photo" src="'+esc(photo)+'" alt="">':fallback};
  }
  function historyTone(status){
    if(["COMPLETED","DONE","DELIVERED"].includes(status))return "done";
    if(["REJECTED","REFUNDED"].includes(status))return "refund";
    if(["FAILED","EXPIRED"].includes(status))return "error";
    return "pending";
  }
  const historyCheck=tone=>tone==="done"?"✓":tone==="refund"?"↩︎":tone==="error"?"!":"◷";
  async function orders(){
    const request=++historyRequest;
    const title=`<div class="mwRow"><h3>${t("Мои заказы","Buyurtmalarim")}</h3>${btn("orders",t("Обновить","Yangilash"),true)}</div>`;
    if(!historyPanel.hasChildNodes())historyPanel.innerHTML=title+`<p role="status">${t("Загрузка…","Yuklanmoqda…")}</p>`;
    const raw=window.Telegram?.WebApp?.initData;
    if(!demo&&!raw){historyPanel.innerHTML=title+`<p role="status">${t("История доступна в Telegram.","Tarix Telegramda mavjud.")}</p>`;return;}
    const results=await Promise.allSettled([retailHistory(),...(demo?[]:[getHistory("/api/orders?limit=100"),getHistory("/api/cart/orders")])]);
    if(request!==historyRequest)return;
    const entries=new Map();
    const retail=results[0];
    if(retail.status==="fulfilled"){
      ordersRev=retail.value.rev;
      for(const o of retail.value.rows){
        if(!o||typeof o.id!=="string")continue;
        entries.set(o.id,{...o,status:o.status||o.state,created:o.created,kind:"xtr",voucher:retail.value.live&&o.status==="DELIVERED"&&o.category==="rb"});
      }
    }
    const legacy=results[1];
    if(legacy?.status==="fulfilled"){
      for(const o of legacy.value.rows){
        if(!o||typeof o.id!=="string"||entries.has(o.id))continue;
        const name=o.product==="PREMIUM"?"Telegram Premium · "+(o.months||"")+" мес.":(o.quantity||"")+" Telegram Stars";
        entries.set(o.id,{...o,name,created:o.created_at,kind:"uzs",voucher:false});
      }
    }
    const cartResult=results[2];
    if(cartResult?.status==="fulfilled"){
      for(const o of cartResult.value.rows){
        if(o&&typeof o.id==="string")entries.set(o.id,{...o,kind:"uzs",voucher:false});
      }
    }
    if(results.every(result=>result.status==="rejected")){
      historyPanel.innerHTML=title+`<p role="alert">${t("Не удалось загрузить историю. Попробуйте обновить.","Tarix yuklanmadi. Yangilang.")}</p>`;
      return;
    }
    const list=[...entries.values()].sort((a,b)=>(Date.parse(b.created)||0)-(Date.parse(a.created)||0)).map(o=>{
      const amount=o.kind==="uzs"?o.price:(o.xtr??o.amount);
      const amountText=Number.isFinite(Number(amount))?num(amount)+(o.kind==="uzs"?" сум":" XTR"):"—";
      const created=Number.isFinite(Date.parse(o.created))?date(o.created)+" · ":"";
      const cartState={NEW:t("Принят, ожидайте выдачи","Qabul qilindi"),REJECTED:t("Отклонён, деньги возвращены","Rad etildi, pul qaytarildi")}[o.status];
      const state=cartState?cartState:o.status==="COMPLETED"||o.status==="DONE"?t("Выполнено","Bajarildi"):badge(o.status);
      const name=o.name||t("Заказ","Buyurtma"),kind=historyIcon(name,o.category),tone=historyTone(o.status);
      return `<article class="mwItem s27-history-card">
        <div class="s27-history-main">
          <div class="s27-history-icon" data-kind="${kind.type}">${kind.svg}</div>
          <div class="s27-history-info"><strong>${esc(name)}</strong><span>${esc(kind.group)}</span></div>
          <strong class="s27-history-price">${esc(amountText)}</strong>
        </div>
        <div class="s27-history-foot"><span class="s27-history-badge" data-tone="${tone}"><i aria-hidden="true">${historyCheck(tone)}</i>${esc(state)}</span><small class="s27-history-date">${esc(created.replace(/ · $/,""))}</small></div>
        <small class="s27-history-id">№ ${esc(o.id)}</small>
        ${o.voucher?btn("voucher:"+o.id,t("Код карты","Karta kodi"),true):""}</article>`;
    }).join("")||`<p>${t("Заказов пока нет.","Buyurtmalar yo‘q.")}</p>`;
    const partial=results.some(result=>result.status==="rejected")?`<p role="status">${t("Часть истории временно недоступна.","Tarixning bir qismi vaqtincha mavjud emas.")}</p>`:"";
    historyPanel.innerHTML=title+list+partial;
  }
  function run(fn){
    if(busy)return;
    busy=true;
    Promise.resolve().then(fn).catch(()=>{}).finally(()=>{busy=false});
  }
  open?.addEventListener("click",()=>{run(async()=>{await wallet(0);});});
  document.addEventListener("click",e=>{
    const target=e.target.closest("[data-mini]");
    if(!target||target.disabled)return;
    e.preventDefault();
    const raw=target.getAttribute("data-mini")||"";
    const [cmd,arg]=raw.includes(":")?[raw.slice(0,raw.indexOf(":")),raw.slice(raw.indexOf(":")+1)]:[raw,""];
    const id=arg;
    if(cmd==="practice-copy"){void copyPractice(target);return}
    if(cmd==="practice-amount"){
      const input=modal.querySelector("#practiceAmount");
      const value=Number(arg);
      if(input&&amountPresets.includes(value))syncAmount(input,value);
      return;
    }
    run(async()=>{
      busy=true;try{
        if(cmd==="close"){modal.close();return}
        if(cmd==="wallet"){await wallet(Number(id||0));return}
        if(cmd==="practice"){await practice(arg==="admin"?"admin":"buyer");return}
        if(cmd==="practice-admin"){await practice("admin");return}
        if(cmd==="practice-submit"){await depositApi("/submit",{id:arg});await practice("buyer",t("Подано на проверку.","Tekshiruvga yuborildi."));return}
        if(cmd==="practice-approve"||cmd==="practice-reject"){await depositApi("/decide",{id:arg,accept:cmd==="practice-approve"});await practice("admin",cmd==="practice-approve"?"Заявка подтверждена.":"Отклонена.");return}
        if(cmd==="orders"){await orders();return}
        if(cmd==="shop"){modal.close();return}
        if(cmd==="balance-site"){return}
        if(cmd==="voucher"){const v=await api("voucher",{id:arg});if(document.hidden)return;show(t("Код карты","Karta kodi"),v.codes.map(c=>`<code>${esc(c)}</code>`).join(""));voucherTimer=setTimeout(()=>modal.close(),30000);return}
        if(cmd==="xolis-test"){show(t("Тест","Sinov"),`<p>${t("Тестовая оплата недоступна в Mini App.","Sinov to‘lovi Mini Appda mavjud emas.")}</p>`+btn("wallet",t("Назад","Orqaga"),true));return}
      }catch(e){show(t("Ошибка","Xato"),`<p role="alert">${esc(e.message)}</p>`+btn("orders",t("Мои заказы","Buyurtmalarim")));}
      finally{busy=false}
    });
  });
  modal.addEventListener("input",e=>{
    if(e.target.id==="practiceAmount")syncAmount(e.target);
  });
  modal.addEventListener("submit",e=>{
    e.preventDefault();
    if(e.target.id==="practiceSettings"||e.target.id==="practiceCreate"){
      const admin=e.target.id==="practiceSettings";
      const amountInput=admin?null:modal.querySelector("#practiceAmount");
      if(!admin&&(!amountInput||!syncAmount(amountInput))){amountInput?.reportValidity();return;}
      run(async()=>{
        try{
          if(admin)await depositApi("/settings",{details:modal.querySelector("#practiceDetails").value});
          else await depositApi("/create",{amount:readAmount(amountInput)});
          await practice(admin?"admin":"buyer",admin?"Реквизиты сохранены на сервере.":"");
        }catch(err){await practice(admin?"admin":"buyer",err.message)}
      });
      return;
    }

  });
  modal.addEventListener("close",()=>{if(!modal.open){++generation;modal.replaceChildren();clearTimeout(voucherTimer);clearInterval(practiceTick)}});
  const refresh=()=>{if(!document.hidden&&!busy&&!modal.open&&!el("orderPanel").classList.contains("hidden"))orders()};
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&modal.querySelector("code"))modal.close();else refresh()});
  setInterval(refresh,15000);
  const notice=(title,text,topup=false)=>show(title,`<p role="status">${esc(text)}</p>`+(topup?btn("practice",t("Пополнить баланс","Balansni to‘ldirish")):btn("close",t("Понятно","Tushunarli"))));
  window.MiroWallet={offers,orders,notice,banner,xtr:false};
})();
