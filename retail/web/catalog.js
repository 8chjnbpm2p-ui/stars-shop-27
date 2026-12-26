/* Loaded only by the local extension points in the original Stars Shop 27 page. */
(() => {
  "use strict";
  const $ = s => document.querySelector(s);
  const live = window.StarsRetailMode === "production";
  const webapp = window.Telegram?.WebApp;
  const artwork = name => new URL("./retail/web/"+name, document.baseURI).href;
  const store = $("#s27Store"), orders = $("#s27Orders");
  const brands = {tg:"Telegram", pubg:"PUBG Mobile", ml:"Mobile Legends", gi:"Genshin Impact", rb:"Roblox"};
  const esc = v => String(v).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const usd = v => v == null ? "—" : Number(v).toLocaleString("ru-RU",
    {minimumFractionDigits:2,maximumFractionDigits:6})+" $";
  const xtr = v => Number(v).toLocaleString("ru-RU") + " XTR";
  const date = t => new Date(t*1000).toLocaleString("ru-RU",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});
  const icon = (c, cls="") => `<img class="${cls}" alt="" src="${artwork(c+".svg")}">`;
  const chevron = `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6" stroke="currentColor" stroke-width="2.3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const back = (action="home", title="Назад") => `<button type="button" class="r-back" data-r="${action}"><svg width="20" height="20" viewBox="0 0 24 24"><path d="M19 12H5m6-6-6 6 6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>${title}</button>`;
  const note = s => `<div class="r-info">${s}</div>`;
  const row = (label, value) => `<div class="r-line"><span>${label}</span><strong>${value}</strong></div>`;
  const button = (text, act, id="", secondary=false) => `<button type="button" class="r-cta ${secondary?"r-gray":""}" data-r="${act}" data-id="${esc(id)}">${text}</button>`;
  const warn = live ? `<p class="r-muted">Оплата в Telegram Stars. Проверяйте получателя перед оплатой.</p>` : `<p class="r-muted">Тестовые товары и цены. Деньги не списываются.</p>`;
  let view="home", category="", items=[], item, admin=false, rev=0, busy=false, history=[], panel="waiting", last="";
  const adminRoot = document.createElement("div");
  adminRoot.id = "s27Profile";
  adminRoot.className = "s27";
  $("#profilePage").append(adminRoot);
  if (!live) {
  $(".app>.header").insertAdjacentHTML("beforeend",'<span class="r-badge">Тестовый режим</span>');
  $(".amber-faq").innerHTML = [
    ["Как проверить покупку?","Выберите пакет и введите вымышленный ID или username. Для проверки ошибки введите нули вместо игрового ID."],
    ["Какие данные нужны?","Только открытый идентификатор и, если требуется, сервер. Никому не сообщайте пароли и коды входа."],
    ["Как проходит оплата?","В тестовой версии платёж в Telegram Stars имитируется. Скриншоты не подтверждают оплату. Переводить деньги не нужно."],
    ["Где проверить статус?","В разделе «Заказы». После оплаты ждём решения администратора, затем подтверждения поставщика."],
    ["Как проходит возврат?","При отказе до выдачи возврат оформляется сразу. При сбое выдачи сначала проверяем возврат поставщика на депозит, затем возврат Stars."]
  ].map(([q,a])=>`<details><summary>${q}</summary><p>${a}</p></details>`).join("");
  $(".amber-support-copy").textContent="В тестовом режиме обращения в рабочий чат отключены.";
  $(".support-cta").remove();
  }
  const toast = document.createElement("div");
  toast.className="r-toast"; toast.setAttribute("role","alert"); toast.hidden=true;
  document.body.append(toast);
  let timer;
  function message(s) {
    clearTimeout(timer); toast.textContent=s; toast.hidden=false;
    timer=setTimeout(()=>toast.hidden=true,4700);
  }
  async function api(path,data) {
    if(live && !webapp?.initData)throw Object.assign(new Error("Откройте магазин внутри Telegram."),{code:403});
    if(live && ["login","logout","mode"].includes(path))throw Object.assign(new Error("Недоступно."),{code:403});
    const options={headers:live?{"Authorization":"tma "+webapp.initData}:{"X-S27":"local"},cache:"no-store"};
    if(data){options.method="POST";options.headers["Content-Type"]="application/json";options.body=JSON.stringify(data);}
    const route=live?API_BASE+"/api/retail/"+(path==="pay"?"invoice":path):"/test/"+path;
    const response=await fetch(route,options);
    const result=await response.json();
    if(!response.ok) throw Object.assign(new Error(result.error),{code:response.status});
    return result;
  }
  function enter(name) {
    $("#shopPage").classList.toggle("r-telegram", name==="category"&&category==="tg");
    conceal();
    view=name; rev++; last=""; window.scrollTo(0,0);
    $("#profilePage").classList.toggle("r-expanded",["admin","login"].includes(view));
    return rev;
  }
  function syncProfile() {
    adminRoot.innerHTML=button("Администратор","manager","",true);
  }
  function show(page) {
    enter(({shop:"home",orders:"orders"})[page] || page);
    if(page==="shop") {home(); refresh().catch(unavailable);}
    if(page==="orders"){orders.innerHTML="<h1>Заказы</h1>";refresh().catch(unavailable);}
    if(page==="profile") syncProfile();
  }
  window.StarsRetail = {show};
  function home() {
    const subtitles={tg:"Stars, Premium и подарки",pubg:"UC, Prime, Royale Pass",ml:"Алмазы и подписки",gi:"Кристаллы и благословение",rb:"Подарочные карты"};
    const titles={tg:"Telegram",pubg:"PUBG<br>Mobile",ml:"Mobile<br>Legends",gi:"Genshin<br>Impact",rb:"Roblox"};
    const descriptions={tg:"Stars, Premium<br>и подарки",pubg:"UC, Prime<br>и Royale Pass",ml:"Алмазы<br>и пропуски",gi:"Кристаллы<br>и благословение",rb:"Подарочные карты"};
    store.innerHTML=`<h1>Магазин</h1><div class="r-grid s27-claude-grid">${Object.entries(brands).map(([c,title])=>{
      const groups=[...new Set(items.filter(o=>o.category===c).map(o=>o.group))];
      const full={tg:2,pubg:4,ml:3,gi:3,rb:1};
      const desc=groups.length>=full[c]?subtitles[c]:(groups.length?groups.join(", "):
         (c==="tg"?"Архив подарков":"Нет доступных товаров"));
      const label=groups.length>=full[c]?descriptions[c]:esc(desc);
      return `<button type="button" class="r-card s27-claude-card" data-r="category" data-id="${c}" aria-label="${esc(title+", "+desc)}">
        <span class="s27-claude-art"><img class="r-cover" alt="" src="${artwork(c+"-claude-v2.svg")}" loading="eager" decoding="async"></span>
        <span class="s27-claude-copy"><b>${titles[c]}</b><small>${label}</small></span>${c==="rb"?'<span class="s27-claude-go" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M5 11L11 5M6 5h5v5"/></svg></span>':""}</button>`
    }).join("")}</div>`;
  }
  const templates = new Map();
  for (const c of document.querySelectorAll("#shopPage .products .card")){
    const m=c.querySelector("button").getAttribute("onclick")?.match(/select(Stars|Premium)\((\d+)\)/);
    if(m)templates.set(m[1].toLowerCase()+"-"+m[2],c.cloneNode(true));
  }
  function telegramPage(list) {
    store.innerHTML=back();
    for(const kind of ["Stars","Premium"]){
      const products=$("#shop"+kind+"Category .products");
      const cards=[];
      for (const o of list.filter(x=>x.group===kind)){
        const clone=templates.get(o.id)?.cloneNode(true);
        if(!clone)continue;
        const btn=clone.querySelector("button"),price=clone.querySelector(".price");
        delete price.dataset.priceUzs;delete price.dataset.priceRub;
        price.textContent=o.available?xtr(o.xtr):"Недоступно";
        btn.removeAttribute("onclick");btn.dataset.r="select";btn.dataset.id=o.id;
        btn.setAttribute("aria-label","Выбрать "+o.name);btn.disabled=!o.available;
        cards.push(clone);
      }
      products.replaceChildren(...cards);
      $("#shopTab"+kind).hidden=!cards.length;
    }
    const tabs=[...document.querySelectorAll("#shopPage .shop-tabs button")];
    const active=tabs.find(t=>t.classList.contains("active")&&!t.hidden)||tabs.find(t=>!t.hidden);
    active.click();
  }
  $("#shopPage .shop-tabs").addEventListener("click",()=>{
    if(!$("#shopPage").classList.contains("r-telegram"))return;
    $("#shopIntro h1").textContent="Telegram";
    $("#shopIntro .subtitle").textContent=$("#shopTabNFT").classList.contains("active")?"Подарки · архив Fragment":(live?"Звёзды и Premium":"Тестовые цены в Stars. Без списаний.");
  });
  function categoryPage() {
    const list=items.filter(o=>o.category===category);
    if(category==="tg")return telegramPage(list);
    const groups=[...new Set(list.map(o=>o.group))];
    store.innerHTML=back()+`<div class="r-heading">${icon(category,"r-thumb r-"+category)}<h1>${brands[category]}</h1></div>`
      + (category==="rb"?note("Выберите регион и номинал карты. Код появится в вашем заказе. Прямого зачисления на игровой аккаунт нет."):"")
      + (groups.length?groups.map(g=>`<h2>${esc(g)}</h2><div class="r-paper r-packages">${
        list.filter(o=>o.group===g).map(o=>`<button type="button" data-r="select" data-id="${esc(o.id)}" ${o.available?"":"disabled"}>
        <span>${esc(o.name)}</span><span class="r-price">${o.available?xtr(o.xtr):"Недоступно"}</span>${chevron}</button>`).join("")}</div>`).join("")+warn
        :note("Пока нет доступных пакетов. Каталог обновляется автоматически."));
  }
  function recipient() {
    const once=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");
    store.innerHTML=back("catalog")+`<h1>${category==="rb"?"Регион карты":"Получатель"}</h1>
      <div class="r-paper r-product">${icon(category,"r-thumb r-"+category)}
      <div><span>${brands[category]}</span><strong>${esc(item.name)}</strong></div><b>${xtr(item.xtr)}</b></div>
      <form class="r-paper" id="r-recipient" data-once="${once}">${item.fields.map(f=>`
        <label>${esc(f.label)}${f.options.length?`<select name="${esc(f.key)}" required><option value="">${category==="rb"?"Подтвердите регион":"Выберите сервер"}</option>${f.options.map(o=>`<option>${esc(o)}</option>`).join("")}</select>`:
        `<input type="text" name="${esc(f.key)}" inputmode="${f.type==="number"?"numeric":"text"}" placeholder="${f.key==="username"?"@demo_user":"Введите "+esc(f.label)}" maxlength="64" autocomplete="off" autocapitalize="off" spellcheck="false" required>`}</label>`).join("")}
      <p class="r-muted">${category==="rb"?(live?"Сверьте регион с регионом аккаунта.":"Сверьте регион с регионом аккаунта. Тестовый код активировать нельзя."):(live?"Пароли и коды входа не нужны.":"Для теста используйте вымышленные данные. Пароли и коды входа не нужны.")}</p><button class="r-cta">${category==="rb"?"Проверить карту":"Проверить получателя"}</button></form>`;
  }
  function confirm(o) {
    const fields=Object.entries(o.fields).map(([k,v])=>row(esc(items.find(p=>p.id===item?.id)?.fields.find(f=>f.key===k)?.label||k),esc(v))).join("");
    store.innerHTML=back("catalog")+`<h1>Проверка заказа</h1>
      <div class="r-paper"><div class="r-heading">${icon(o.category,"r-thumb r-"+o.category)}<div>${brands[o.category]}<strong>${esc(o.name)}</strong></div></div>
      ${fields}${row(o.category==="rb"?"Доставка":(live?"Получатель":"Тестовый ник"),esc(o.nick))}${row("К оплате",xtr(o.xtr))}
      </div>${note("Выдача начнётся после проверки оплаты и подтверждения администратором.")}
      ${button((live?"Оплатить · ":"Имитировать оплату · ")+xtr(o.xtr),"pay",o.id)}${warn}`;
  }
  function orderEntry(o,manager=false) {
    const terminal=["DELIVERED","REFUNDED","EXPIRED"].includes(o.state);
    let details=`<div class="r-order-id">№ ${esc(o.id)} · ${date(o.created)}</div>`;
    if(manager){
      details+=row("Оплата",o.paid?xtr(o.xtr):"Ожидается")+row("Себестоимость",usd(o.cost))
         +row("Списано / возврат",usd(o.charged)+" / "+usd(o.returned))
         +row("Прибыль · план / факт",usd(o.estimate)+" / "+usd(o.actual));
    } else {
      details+=row("Получатель",esc(o.nick))+row("Данные",esc(Object.values(o.fields).join(" · ")));
    }
    if(!manager&&o.category==="rb"&&o.state==="DELIVERED"){
      details+=`<div class="r-guide">Настоящую карту активируют в браузере на roblox.com/redeem. Войдите в свой аккаунт, введите код и нажмите Redeem. ${live?"":"Тестовый код не работает."}</div>
      <div class="r-voucher">${button(live?"Показать код":"Показать тестовый код","reveal",o.id)}</div>`;
    }
    if(o.note)details+=note(esc(o.note));
    if(manager && o.state==="WAIT_ADMIN"){
      details+=`<div class="r-actions">${button("Подтвердить","approve",o.id)}${button("Отклонить","reject",o.id,true)}</div>`;
    } else if(!manager && o.state==="WAIT_PAYMENT") {
      details+=button("Проверить заказ","resume",o.id);
    }
    const hint=o.state==="WAIT_ADMIN"&&!manager?'<p class="r-muted">Платёж получен. Подтвердить заказ можно в профиле администратора.</p>':"";
    return `<article class="r-paper" data-order="${o.id}"><div class="r-heading">${icon(o.category,"r-thumb r-"+o.category)}
      <div><strong>${esc(o.name)}</strong><span class="r-state ${terminal?"r-finished":""}">${o.status}</span></div><b>${xtr(o.xtr)}</b></div>
      ${details}${hint}</article>`;
  }
  function orderPage() {
    orders.innerHTML=`<h1>Заказы</h1>`+(history.length?history.map(o=>orderEntry(o)).join(""):
      note("Здесь появятся ваши заказы и статусы выдачи.")+button("В магазин","home"));
  }
  function login() {
    enter("login");
    if(live){adminRoot.innerHTML=back("profile")+note("Раздел доступен только администратору.");return;}
    adminRoot.innerHTML=back("profile")+`<h1>Администратор</h1><form class="r-paper" id="r-login">
       <label>Код из окна запуска<input type="password" name="code" autocomplete="off" required></label>
       <button class="r-cta">Войти</button></form>`;
  }
  function dashboard(data) {
    const wait=data.orders.filter(o=>o.state==="WAIT_ADMIN");
    const led=`<div class="r-paper r-audit">${data.audit.map(a=>`<div>${esc(a.message)}<small>${date(a.at)} ${a.oid?" · № "+esc(a.oid):""}</small></div>`).join("")||"Действий пока нет"}</div>`;
    const list=panel==="waiting"?wait:data.orders;
    adminRoot.innerHTML=back("profile","В профиль")+`<h1>Администратор</h1>
      <div class="r-paper r-wallet"><span>Единый депозит${live?"":" · тест"}</span><strong>${usd(data.balance)}</strong>
      ${row("Доступно с учётом резерва",usd(data.free))}${row("Поступило",xtr(data.income))}${row("Возвращено",xtr(data.refunds))}</div>
      ${data.low?note("Мало средств или нет связи. Проверьте остаток у поставщика."):""}
      ${live?"":`<label class="r-scenario">Тестовый сценарий<select id="r-mode">${Object.entries({normal:"Успешная выдача",timeout:"Таймаут после списания",refund:"Ошибка и возврат",empty:"Пустой депозит"}).map(([v,t])=>`<option value="${v}" ${v===data.mode?"selected":""}>${t}</option>`).join("")}</select></label>`}
      <div class="r-tabs">${Object.entries({waiting:"Заявки · "+wait.length,all:"Все",audit:"Журнал"}).map(([v,t])=>`<button data-r="panel" data-id="${v}" aria-pressed="${panel===v}">${t}</button>`).join("")}</div>
      ${panel==="audit"?led:list.map(o=>orderEntry(o,true)).join("")||note("Нет заявок на подтверждение.")}
      ${button("Выйти из админки","logout","",true)}`;
  }


  async function refresh(force=false) {
    const seq=rev;
    const path=({orders:"orders",admin:"admin",home:"catalog",category:"catalog"})[view];
    if(!path)return;
    const data=await api(path);
    if(seq!==rev||document.hidden&&!force)return;
    const stamp=JSON.stringify(data);
    if(!force && stamp===last) return;
    last=stamp;
    if(view==="orders"){history=data;orderPage();}
    else if(view==="admin"){dashboard(data);}
    else {admin=data.admin;items=data.items;view==="home"?home():categoryPage();}
  }
  function unavailable(err) {
    if(["home","category"].includes(view)){
      last=""; items=[];view==="home"?home():categoryPage();
    }
    if(view==="admin" && err.code===403){admin=false;login();}
    message(err.code?err.message:(live?"Нет связи с сервером.":"Нет связи с тестовым сервером."));
  }
  function conceal(){
    for(const el of document.querySelectorAll(".r-voucher")){
      el.innerHTML=button(live?"Показать код":"Показать тестовый код","reveal",el.closest("article").dataset.order);
    }
  }
  async function act(action,id) {
    switch(action){
      case "home":return showPage("shop");
      case "profile":return showPage("profile");
      case "category":category=id;
      // falls through
      case "catalog":enter("category");categoryPage();return refresh();
      case "select":
        item=items.find(o=>o.id===id);
        if(item?.available){enter("recipient");recipient();}
        break;
      case "resume":{
        const order=history.find(o=>o.id===id);
        showPage("shop"); category=order.category;item=null;enter("confirm");confirm(order);break;
      }
      case "hide":return conceal();
      case "reveal":{
        const seq=rev;
        const el=orders.querySelector('[data-order="'+id+'"] .r-voucher');
        const result=await api("voucher",{id});
        if(seq===rev && !document.hidden && el?.isConnected){
          el.innerHTML=result.codes.map(c=>`<code class="r-code">${esc(c)}</code>`).join("")+button("Скрыть код","hide",id,true);
          setTimeout(conceal,30000);
        }
        break;
      }
      case "pay":{
        const seq=rev;
        await api("pay",{id});
        if(seq===rev){if(live)message("Счёт отправлен в чат бота. После оплаты статус обновится.");showPage("orders");}
        break;
      }
      case "manager":{
        const seq=rev, res=await api("catalog");
        if(seq!==rev)return;
        admin=res.admin;
        if(!admin)return login();
        enter("admin");panel="waiting";return refresh(true);
      }
      case "approve":case "reject":
        await api("decision",{id,action});
        panel="all";
        return refresh(true);
      case "logout":
        if(!live)await api("logout",{}); admin=false; return showPage("profile");
      case "panel":panel=id;return refresh(true);
    }
  }
  async function perform(el,run) {
    if(busy)return;
    busy=true;el.disabled=true;toast.hidden=true;
    try {await run();}
    catch(err){
      if(err.code===409 && ["recipient","confirm"].includes(view)){
        enter("category");categoryPage();await refresh(true).catch(unavailable);
      }
      if(err.code===403 && view==="admin")login();
      message(err.code?err.message:"Нет связи с сервером. Проверьте «Заказы».");
    } finally {busy=false;el.disabled=false;}
  }
  document.addEventListener("click",e=>{
    const b=e.target.closest(".s27 [data-r],#shopPage.r-telegram .products [data-r]");
    if(b)perform(b,()=>act(b.dataset.r,b.dataset.id));
  });
  document.addEventListener("submit",e=>{
    const form=e.target;
    if(!form.closest(".s27"))return;
    e.preventDefault();
    const fields=Object.fromEntries(new FormData(form)), seq=rev;
    perform(form.querySelector("button"),async()=>{
      if(form.id==="r-login"){
        await api("login",fields);
        if(seq===rev){admin=true;panel="waiting";enter("admin");await refresh(true);}
      } else {
        const result=await api("quote",{sku:item.id,version:item.version,attempt:form.dataset.once,fields});
        if(seq===rev){enter("confirm");confirm(result);}
      }
    });
  });
  document.addEventListener("change",e=>{
    if(e.target.id==="r-mode")perform(e.target,async()=>{
      await api("mode",{mode:e.target.value});await refresh(true);
    });
  });
  show("shop");
  setInterval(()=>{if(!document.hidden&&!busy)refresh().catch(unavailable);},live?30000:2200);
  window.addEventListener("pagehide",conceal);
  document.addEventListener("visibilitychange",()=>{conceal();if(!document.hidden&&!busy)refresh(true).catch(unavailable);});
})();
