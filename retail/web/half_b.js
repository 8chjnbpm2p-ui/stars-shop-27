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
      return `<article class="mwItem"><strong>${esc(o.name||t("Заказ","Buyurtma"))}</strong>${row(state,amountText)}
        <small>${created}${esc(o.id)}</small>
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
