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
  let busy=false, selected, products=[], attempt="", generation=0, ordersRev=0, voucherTimer, test=null;
  const D=window.S27CartDemo;
  const seedValid=d=>d?.mode==="simulation"&&d.currency==="UZS"&&d.test_balance===1000000;
  const moneyUZS=v=>num(v)+" сум";
  const testPrices={},testLabels={};
  function show(title,body){
    ++generation;clearTimeout(voucherTimer);
    modal.innerHTML=`<div class="s27wallet-heading"><h2 id="s27WalletTitle">${esc(title)}</h2>
      <button class="s27wallet-x" type="button" data-mini="close" aria-label="${t("Закрыть","Yopish")}">×</button></div>
      <div class="mwBody">${banner}${test?`<div class="mwTestChip">${t("ТЕСТ · без реальных денег","TEST · haqiqiy pulsiz")}</div>`:""}${body}</div><div id="mwError" role="alert"></div>`;
    if(!modal.open)modal.showModal();
    modal.scrollTop=0;
  }
  async function api(path,body){
    if(test&&path!=="owner-test")throw Error(t("В тесте нет реальных операций.","Testda haqiqiy amaliyotlar yo‘q."));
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
    if(test){
      products=[];let seq=0;
      for(const [category,groups] of Object.entries(window.S27PreviewCatalogue||{}))for(const [group,items] of Object.entries(groups))for(const o of items){
        if(!Number.isSafeInteger(o.previewUzs)||o.previewUzs<=0)continue;
        const id="DEMO-SKU-"+(++seq);
        testPrices[id]=o.previewUzs;testLabels[id]={name:o.name,brand:category};
        products.push({id,sku:id,name:o.name,category,price:o.previewUzs,available:true,display:{category,group,name:o.name,uzs:o.previewUzs}});
      }
      return products;
    }
    const data=await api("catalog");
    products=data.items.map(x=>({...x,sku:x.id}));
    return products;
  }
  const maskedCard=()=>`<div class="mwMasked"><small>${test?t("ТЕСТ · UZCARD","TEST · UZCARD"):"UZCARD"}</small><strong>•••• &nbsp; •••• &nbsp; •••• &nbsp; ••••</strong><small>${t("Перевод недоступен","O‘tkazma mavjud emas")}</small></div>`;
  const testHistory=()=>test.history.length?test.history.map(o=>`<article class="mwItem">${row(o.type,(o.amount>0?"+":"")+moneyUZS(o.amount))}<small>${esc(o.id)}</small></article>`).join(""):`<p>${t("Операций пока нет","Amaliyotlar yo‘q")}</p>`;
  function testWallet(){
    show(t("Кошелёк","Hamyon"),`<div class="s27wallet-hero"><small>${t("Тестовый баланс","Test balansi")}</small><strong>${moneyUZS(test.balance)}</strong></div>`+
      btn("test-topup",t("Пополнить","To‘ldirish"))+btn("orders",t("Заказы","Buyurtmalar"),true)+
      `<h3>${t("История операций","Amaliyotlar tarixi")}</h3>`+testHistory()+btn("test-exit",t("Выйти из теста","Testdan chiqish"),true));
  }
  function testTopup(){
    const r=test.reservation, active=r&&Date.now()<r.expires;
    const form=`<label class="s27wallet-amount"><small>${t("Сумма пополнения","To‘ldirish summasi")}</small><div><input id="mwTestAmount" type="number" min="1000" max="100000000" inputmode="numeric" placeholder="0"><b>UZS</b></div></label><div class="s27wallet-presets">${[50000,100000,250000,500000,1000000].map(v=>`<button type="button" data-mini="test-preset:${v}">${num(v)}</button>`).join("")}</div>`+btn("test-reserve",t("Забронировать сумму","Summani band qilish"));
    const reservation=active?`<div class="mwReservation"><small>${t("Бронь","Band")} ${esc(r.id)}</small><strong>${moneyUZS(r.amount)}</strong><small>${t("Точная сумма","Aniq summa")}</small></div>`+maskedCard()+
      (r.status==="reserved"?btn("test-request",t("Имитировать оплату","To‘lovni sinash"))+btn("test-cancel",t("Отмена","Bekor qilish"),true):
      `<div class="mwItem"><b>${t("Ожидает проверки","Tekshiruvda")}</b><input id="mwTestVerified" type="number" inputmode="numeric" placeholder="${t("Введите сумму","Summani kiriting")}"></div>`+
      btn("test-credit",t("Подтвердить (тест)","Tasdiqlash (test)"))+btn("test-reject",t("Отклонить","Rad etish"),true)):"";
    show(t("Пополнение","To‘ldirish"),btn("test-wallet","← "+t("Кошелёк","Hamyon"),true)+(!active?form:reservation));
  }
  function testError(s){el("mwError").textContent=s}
  function testConfirm(p){
    show(p.display.name,row(t("К оплате","Jami"),moneyUZS(p.price))+row(t("Баланс","Balans"),moneyUZS(test.balance))+
      btn("test-buy:"+p.id,t("Тестовая покупка","Test xaridi"))+btn("close",t("Отмена","Bekor qilish"),true));
  }
  function testOrders(){
    out.innerHTML=`<h3>${t("Тестовые заказы","Test buyurtmalari")}</h3>`+(test.orders.length?test.orders.map(o=>`<article class="mwItem">${row(o.items.map(i=>i.name).join(", "),moneyUZS(o.total))}<small>${esc(o.id)}</small><b>${esc(o.status)}</b>${o.status==="Ожидает проверки"?btn("test-order-approve:"+o.id,t("Выдать (тест)","Berish (test)"),true)+btn("test-order-reject:"+o.id,t("Возврат (тест)","Qaytarish (test)"),true):""}</article>`).join(""):`<p>${t("Заказов пока нет","Buyurtmalar yo‘q")}</p>`)+btn("shop",t("В магазин","Do‘konga"),true);
  }
  async function wallet(page=0){
    if(test)return testWallet();
    const title=t("Кошелёк","Hamyon");
    show(title,`<p role="status">${t("Проверяем баланс…","Balans tekshirilmoqda…")}</p>`);
    const current=generation;
    const [statement,permission]=await Promise.allSettled([api("wallet?page="+page),demo?Promise.resolve(null):api("owner-test")]);
    if(generation!==current||!modal.open)return;
    const data=statement.status==="fulfilled"?statement.value:null;
    const canTest=permission.status==="fulfilled"&&seedValid(permission.value);
    const items=data?[...data.operations,...data.requests].sort((a,b)=>Date.parse(b.created)-Date.parse(a.created)):[];
    const html=`<div class="s27wallet-hero"><small>${t("Баланс магазина","Do‘kon balansi")}</small><strong>${data?moneyUZS(data.balance):"— UZS"}</strong></div>`+
      maskedCard()+(canTest?btn("test-start",t("Пополнить · тест","To‘ldirish · test")):"")+
      btn("orders",t("Мои заказы","Buyurtmalarim"),true)+`<h3>${t("Операции","Amaliyotlar")}</h3>`+
      items.map(r=>`<article class="mwItem">${row(badge(r.kind||r.state),num(r.amount)+" UZS")}<small>${date(r.created)} · ${esc(r.kind==="purchase"?r.ref.slice(0,10):(r.ref||r.id))}</small></article>`).join("")+
      (items.length?"":`<p>${data?t("Операций пока нет.","Hali amaliyotlar yo‘q."):t("Не удалось загрузить баланс.","Balans yuklanmadi.")}</p>`)+
      '<div class="mwPair">'+(page?btn("wallet:"+(page-1),"←",true):"")+btn("wallet:"+page,t("Обновить","Yangilash"),true)+(data?.more?btn("wallet:"+(page+1),"→",true):"")+"</div>";
    show(title,html);
  }
  function recipient(p){
    selected=p;attempt=nonce();
    const fields=p.fields.map(f=>`<label>${esc(f.label)}${f.options?.length?
      `<select name="${esc(f.key)}" required>${f.options.map(s=>`<option>${esc(s)}</option>`).join("")}</select>`:
      `<input name="${esc(f.key)}" required inputmode="${f.type==="number"?"numeric":"text"}" maxlength="64" autocomplete="off" autocapitalize="none" spellcheck="false">`}</label>`).join("");
    show(p.display.name,row(t("Сумма","Narxi"),num(p.xtr)+" XTR")+
      `<form id="miniRecipient">${fields}<p>${p.category==="rb"?t("Проверьте регион карты. Код появится в заказах.","Karta hududini tekshiring. Kod buyurtmalarda chiqadi."):t("Нужен только публичный ID. Не вводите пароли и коды.","Faqat ochiq ID kerak. Parol va kod kiritmang.")}</p>
      <button class="s27wallet-close" type="submit">${t("Проверить","Tekshirish")}</button></form>`);
  }
  function confirm(o){
    show(t("Проверьте заказ","Buyurtmani tekshiring"),
      `<div class="mwItem"><b>${esc(o.name)}</b><small>${Object.values(o.fields).map(esc).join(" · ")}</small></div>`+
      row(t("Получатель","Oluvchi"),o.nick)+row(t("К оплате","Jami"),num(o.xtr)+" XTR")+
      `<p>${t("Бот пришлёт счёт в чат. После оплаты заказ проверит владелец.","Bot chatga hisob yuboradi. To‘lovdan keyin egasi buyurtmani tekshiradi.")}</p>`+
      btn("invoice:"+o.id,demo?"Имитировать оплату":t("Получить счёт в Stars","Stars hisobini olish"))+
      btn("close",t("Отмена","Bekor qilish"),true));
  }
  async function orders(){
    const rev=++ordersRev;if(test){testOrders();return;}
    try{
      const list=await api("orders");
      if(rev!==ordersRev)return;
      out.innerHTML=`<h3>${t("Заказы в Stars","Stars buyurtmalari")}</h3>`+(list.length?list.map(o=>
        `<article class="mwItem">${row(o.name,num(o.xtr)+" XTR")}<small>${esc(o.nick)} · ${date(o.created*1000)}</small>
        <b>${badge(o.state)}</b><small>${esc(o.id)}</small>${o.state==="WAIT_PAYMENT"?btn("resume:"+o.id,t("Проверить счёт","Hisobni tekshirish"),true):""}
        ${o.state==="DELIVERED"&&o.category==="rb"?btn("voucher:"+o.id,t("Показать код","Kodni ko‘rish"),true):""}</article>`).join(""):
        `<p>${t("Заказов пока нет.","Hozircha buyurtma yo‘q.")}</p>`);
    }catch(e){if(rev===ordersRev)out.innerHTML=`<p>${t("Заказы пока недоступны.","Buyurtmalar hozircha mavjud emas.")}</p>`}
    if(rev===ordersRev)out.insertAdjacentHTML("beforeend",btn("refresh",t("Обновить","Yangilash"),true)+btn("shop",t("В магазин","Do‘konga"),true));
  }
  async function run(task){
    if(busy)return;
    busy=true;modal.setAttribute("aria-busy","true");
    try{await task()}catch(e){
      show(t("Проверка","Tekshiruv"),`<p role="alert">${esc(e.message)}</p>`+btn("orders",t("Заказы","Buyurtmalar"))+btn("close",t("Закрыть","Yopish"),true));
    }finally{busy=false;modal.removeAttribute("aria-busy")}
  }
  document.addEventListener("click",ev=>{
    const b=ev.target.closest("[data-mini],[data-sku],#s27WalletOpen");
    if(!b||b.disabled)return;
    ev.preventDefault();
    const [cmd,id]=(b===open?"wallet":b.dataset.mini||"buy").split(":");
    if(cmd==="close"){modal.close();return}
    run(async()=>{
      if(cmd==="wallet")return wallet(Number(id||0));
      if(cmd==="test-start"){
        const data=await api("owner-test");
        if(!seedValid(data)||!D)throw Error(t("Тестовый режим недоступен.","Test rejimi mavjud emas."));
        test=D.blank();test.balance=data.test_balance;test.history.push({id:"DEMO-START",type:"Начальный тестовый баланс",amount:test.balance,at:Date.now()});
        window.MiroWallet.xtr=false;window.MiroWallet.testing=true;open.querySelector("span").textContent=t("Тест · баланс","Test · balans");
        showPage("shop");return testWallet();
      }
      if(cmd.startsWith("test-")){
        if(!test)return;
        if(cmd==="test-exit"){
          test=null;products=[];window.MiroWallet.xtr=true;window.MiroWallet.testing=false;open.querySelector("span").textContent=t("Баланс","Balans");modal.close();showPage("shop");return;
        }
        if(cmd==="test-wallet")return testWallet();
        if(cmd==="test-topup")return testTopup();
        if(cmd==="test-preset"){const field=el("mwTestAmount");if(field)field.value=id;return;}
        if(cmd==="test-reserve"){
          const v=Number(el("mwTestAmount")?.value);if(!D.reserve(test,v))return testError(t("Введите сумму от 1 000 сум.","1 000 so‘mdan kiriting."));
          return testTopup();
        }
        if(cmd==="test-request"){if(!D.request(test,test.reservation?.id))return testError(t("Бронь истекла.","Band muddati tugadi."));return testTopup();}
        if(cmd==="test-credit"){
          const r=test.reservation,v=Number(el("mwTestVerified")?.value);
          if(!r||!D.confirm(test,r.id,v))return testError(t("Сумма не совпадает или бронь истекла.","Summa mos emas yoki muddat tugadi."));
          return testWallet();
        }
        if(cmd==="test-reject"){D.reject(test,test.reservation?.id);return testTopup();}
        if(cmd==="test-cancel"){if(test.reservation?.status==="reserved")test.reservation=null;return testTopup();}
        if(cmd==="test-buy"){
          const p=products.find(o=>o.id===id);
          if(!p||test.balance<p.price)return testError(t("Недостаточно тестового баланса.","Test balansi yetarli emas."));
          test.cart={};if(!D.change(test,id,1,testPrices)||!D.buy(test,testPrices,testLabels))return testError(t("Покупка не выполнена.","Xarid bajarilmadi."));
          modal.close();showPage("orders");return;
        }
        if(cmd==="test-order-approve"||cmd==="test-order-reject"){
          D.decideOrder(test,id,cmd.endsWith("approve")?"approve":"reject");return testOrders();
        }
        return;
      }
      if(cmd==="buy"){
        const p=products.find(o=>o.sku===b.dataset.sku);
        if(p?.available){if(test)testConfirm(p);else recipient(p);}
        return;
      }
      if(cmd==="orders"||cmd==="shop"){modal.close();showPage(cmd);return}
      if(cmd==="refresh")return orders();
      if(cmd==="resume"){
        const o=(await api("orders")).find(x=>x.id===id);
        if(o?.state==="WAIT_PAYMENT")confirm(o);else await orders();
      }
      if(cmd==="invoice"){
        await api("invoice",{id});
        show(t("Счёт в Stars","Stars hisobi"),`<p role="status">${demo?"Тестовая оплата принята":t("Счёт запрошен. Проверьте чат с ботом и статус заказа. Повторно оплачивать заказ не нужно.","Hisob so‘raldi. Bot chatini va buyurtma holatini tekshiring. Qayta to‘lamang.")}</p>`+btn("orders",t("Мои заказы","Buyurtmalarim")));
      }
      if(cmd==="voucher"){
        const v=await api("voucher",{id});
        if(document.hidden)return;
        show(t("Код карты","Karta kodi"),v.codes.map(c=>`<code>${esc(c)}</code>`).join(""));
        voucherTimer=setTimeout(()=>modal.close(),30000);
      }
    });
  });
  modal.addEventListener("submit",e=>{
    e.preventDefault();
    if(e.target.id!=="miniRecipient")return;
    const fields=Object.fromEntries(new FormData(e.target)), rev=generation;
    run(async()=>{
      const o=await api("quote",{sku:selected.id,fields,version:selected.version,attempt});
      if(rev===generation&&modal.open)confirm(o);
    });
  });
  modal.addEventListener("close",()=>{if(!modal.open){++generation;modal.replaceChildren();clearTimeout(voucherTimer)}});
  const refresh=()=>{if(!document.hidden&&!busy&&!modal.open&&!el("orderPanel").classList.contains("hidden"))orders()};
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&modal.querySelector("code"))modal.close();else refresh()});
  setInterval(refresh,15000);
  window.MiroWallet={offers,orders,banner,xtr:true,testing:false};
})();
