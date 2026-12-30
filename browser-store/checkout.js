/* Same-origin storefront adapter. Static Pages is always a read-only public catalogue.
   The server owns identity, permissions, authoritative prices, wallet and transactions.
   No card number, CVV, PIN, SMS code or wallet balance is accepted from the browser. */
(() => {
  "use strict";
  const S=window.BrowserStore;
  if(!S)return;
  const $=id=>document.getElementById(id),{el,money,toast,navigate}=S;
  const dialog=$("actionDialog"),content=$("dialogContent");
  const isSameOrigin=location.origin==="https://starsshopbot27.onrender.com"&&window===window.top&&!/tgWebApp(Data|Platform)=/.test(location.hash)&&!window.Telegram?.WebApp?.initData;
  const service={available:false,state:null,get liveOrders(){return this.available&&this.state?.orders_enabled===true},recipient,renderBasket,renderAccount};
  window.BrowserCheckout=service;
  let busy=false,historyPage=0,adminPage=0,loadedHistory=null,loadedAdmin=null,dialogSeq=0;
  let topupAttempt="";
  const nonce=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,"0")).join("");
  const names={queued:"В очереди",sent:"Передан поставщику",pending:"На проверке",credited:"Зачислено",rejected:"Отклонено",delivered:"Выполнено",refunded:"Возвращено",review:"Сверка",purchase:"Покупка",refund:"Возврат",topup:"Пополнение",requested:"Создана заявка"};
  const status=s=>names[s]||"Уточняется";
  const button=(label,cls="subtle-button",fn)=>{const b=el("button",cls,label);b.type="button";if(fn)b.addEventListener("click",fn);return b;};
  const getDate=x=>{const d=new Date(x);return Number.isFinite(d.getTime())?d.toLocaleString("ru-RU"): ""};
  const safeState=d=>{
    if(!d||!Number.isSafeInteger(d.uid)||d.uid<1||!Number.isSafeInteger(d.balance)||d.balance<0)throw Error("Не удалось проверить данные аккаунта.");
    if(d.orders_enabled===true&&(!d.cart||typeof d.cart.rev!=="string"||!Array.isArray(d.cart.items)))throw Error("Не удалось проверить корзину.");
    return {...d,cart:d.cart||{items:[],rev:"",fresh:false}};
  };
  async function api(action,body={}){
    if(!isSameOrigin)throw Error("Оплата доступна только в отдельном защищённом кабинете.");
    const r=await fetch("/store/api/"+action,{method:"POST",headers:{"Content-Type":"application/json","X-Shop":"web"},credentials:"same-origin",cache:"no-store",redirect:"error",body:JSON.stringify(body)});
    const d=await r.json().catch(()=>({}));
    if(r.status===401)throw Object.assign(Error("Войди через Telegram."),{login:true});
    if(!r.ok)throw Object.assign(Error(typeof d.error==="string"?d.error:"Сервис временно недоступен."),{changed:r.status===409});
    return d;
  }
  function show(title,children=[]){
    ++dialogSeq;
    const head=el("div","dialog-heading"),close=button("×","close-dialog",()=>dialog.close());
    close.setAttribute("aria-label","Закрыть");head.append(el("h2","",title),close);
    content.replaceChildren(head,...children,el("p","dialog-status",""));
    if(!dialog.open)dialog.showModal();
    dialog.scrollTop=0;return content.lastElementChild;
  }
  function error(message){
    if(!dialog.open)show("Магазин");
    content.querySelector(".dialog-status").textContent=message;
  }
  function login(){
    const a=el("a","accent-button full","Войти через Telegram");a.href="https://starsshopbot27.onrender.com/uzs/";
    if(service.available)a.addEventListener("click",async e=>{
      e.preventDefault();await run(async()=>{
        const d=await api("login");
        const u=new URL(d.url,location.origin);
        if(!((u.origin==="https://oauth.telegram.org")||(u.origin===location.origin&&u.pathname==="/uzs/"))||u.username||u.password)throw Error("Неверная ссылка входа.");
        location.assign(u.href);
      },{loginFallback:true});
    });
    show("Вход в магазин",[el("p","","Войди через официальный Telegram Login, чтобы открыть свой баланс и покупки."),a]);
  }
  async function run(fn,{loginFallback=false}={}){
    if(busy)return;
    const previous=dialogSeq;busy=true;dialog.setAttribute("aria-busy","true");
    const enabled=[...dialog.querySelectorAll("button:not(:disabled),input:not(:disabled),select:not(:disabled)")].filter(e=>!e.classList.contains("close-dialog"));
    enabled.forEach(e=>e.disabled=true);
    try{await fn()}
    catch(e){
      if(loginFallback){location.assign("https://starsshopbot27.onrender.com/uzs/");return}
      if(e.login){service.state=null;loadedHistory=loadedAdmin=null;S.updateCount();S.renderBasket();renderAccount();login();}
      else if(previous===dialogSeq||!dialog.open){
        error(e.message||"Сервис временно недоступен.");
        if(e.changed)content.append(button("Обновить данные","subtle-button full",()=>run(async()=>{await account();dialog.close();S.renderBasket();renderAccount()})));
      }
    }finally{busy=false;dialog.removeAttribute("aria-busy");enabled.forEach(e=>{if(e.isConnected)e.disabled=false})}
  }
  function setAccount(d){service.state=safeState(service.state&&d?.uid===service.state.uid?{...service.state,...d}:d);S.updateCount();S.renderProducts();S.renderBasket();renderAccount(false);}
  async function account(){setAccount(await api("account",{lang:"ru"}));}
  function serverRow(item,index){
    const row=el("article","basket-row"),copy=el("div","basket-item-copy"),img=el("img");
    img.alt="";img.src="./design/amber/art/extra0.webp";
    copy.append(el("b","",String(item.name||"Товар")),el("small","",String(item.nick||"Получатель проверяется")+" · "+money(item.price)));
    const remove=button("×","server-item-remove",()=>run(async()=>{setAccount(await api("edit",{rev:service.state.cart.rev,action:"remove",index}));}));
    remove.setAttribute("aria-label","Убрать "+item.name);row.append(img,copy,el("strong","",money(item.price)),remove);return row;
  }
  function renderBasket(){
    if(!service.liveOrders){S.renderLocalBasket();return}
    const {balance,cart}=service.state,total=cart.items.reduce((s,x)=>s+x.price,0);
    $("basketItems").replaceChildren(...(cart.items.length?cart.items.map(serverRow):[el("div","empty-state","Корзина аккаунта пока пуста.")]));
    $("basketTotal").textContent=money(total);$("basketPriceLabel").textContent="Цена проверена сервером";
    $("basketHint").textContent=cart.items.length?(balance<total?"Недостаточно средств. Не хватает "+money(total-balance)+".":"Средства будут списаны только после подтверждения покупки."):"Выбери доступный товар и укажи получателя. Цена и наличие проверяются сервером.";
    $("cartInquiry").hidden=true;$("copyInquiry").hidden=true;$("cartNote").hidden=true;
    const wrap=$("serverCartActions");wrap.hidden=false;wrap.replaceChildren();
    if(cart.items.length){
      wrap.append(el("small","muted","Баланс: "+money(balance)));
      const refresh=button("Проверить цену и наличие","subtle-button full",()=>run(async()=>{setAccount(await api("edit",{rev:cart.rev,action:"refresh"}));toast("Корзина обновлена")}));
      wrap.append(refresh);
      if(balance>=total&&cart.fresh)wrap.append(button("Оплатить "+money(total),"accent-button full",()=>confirmCheckout(cart.rev,total)));
      else if(balance<total&&service.state.payments_enabled&&service.state.instructions)wrap.append(button("Пополнить баланс","accent-button full",openTopup));
    }
  }
  function confirmCheckout(rev,total){
    const confirm=button("Подтвердить оплату","accent-button full",()=>run(async()=>{
      const answer=await api("checkout",{rev});
      // A stale account response must not trigger repeating the same purchase.
      show("Заказ принят",[el("p","","Номер заказа: "+String(answer.id||"")),el("p","","Проверь статус в истории. Повторять покупку не нужно."),button("Посмотреть заказы","accent-button full",()=>{dialog.close();navigate("account");loadHistory(0)})]);
      try{await account();await loadHistory(0)}catch{}
    }));
    show("Подтверди покупку",[el("p","","С баланса магазина будет списано "+money(total)+". Перед списанием сервер повторно проверит цену, получателя и наличие."),confirm]);
  }
  function recipient(item){
    if(!service.state){login();return}
    if(!service.liveOrders||!item?.available)return error("Покупки пока недоступны.");
    const form=el("form","recipient-form"),note=el("p","",item.category==="rb"?"Код появится в истории заказов. Убедись, что регион карты правильный.":"Укажи получателя для проверки. Пароль, почта, SMS-код не нужны.");
    for(const f of item.fields){
      if(typeof f.key!=="string"||!/^[a-zA-Z0-9_-]{1,48}$/.test(f.key))return error("Неверные поля товара.");
      const label=el("label","",f.label||f.key);let input;
      if(Array.isArray(f.options)&&f.options.length){input=el("select");for(const v of f.options){const o=el("option","",String(v));o.value=String(v);input.append(o);}}
      else {input=el("input");input.type="text";input.maxLength=64;input.inputMode=f.type==="number"?"numeric":"text";input.autocomplete="off";input.spellcheck=false;}
      input.name=f.key;input.required=true;label.append(input);form.append(label);
    }
    const submit=el("button","accent-button full","Добавить в корзину");submit.type="submit";form.append(note,submit);
    form.addEventListener("submit",e=>{
      e.preventDefault();const fields=Object.fromEntries(new FormData(form));
      run(async()=>{
        setAccount(await api("edit",{action:"add",sku:item.sku,version:item.version,fields,rev:service.state.cart.rev}));
        dialog.close();navigate("basket");toast("Получатель проверен");
      });
    });
    show(item.name,[el("p","",money(item.price)),form]);
  }
  function openTopup(){
    if(!service.state?.payments_enabled||!service.state?.instructions){error("Пополнение ещё не подключено.");return}
    // One idempotency key lives for this submission form and survives retries.
    topupAttempt=nonce();
    const instructions=el("div","bank-instructions",service.state.instructions),form=el("form"),amountLabel=el("label","","Сумма пополнения в UZS"),amount=el("input"),presets=el("div","preset-grid");
    amount.name="amount";amount.type="number";amount.inputMode="numeric";amount.min="50000";amount.max="1000000";amount.step="1";amount.required=true;amountLabel.append(amount);
    for(const value of [50000,100000,250000,500000,1000000]){
      const b=button(value.toLocaleString("ru-RU"),"",()=>{amount.value=String(value);markPreset()});b.dataset.amount=String(value);b.setAttribute("aria-pressed","false");presets.append(b);
    }
    const markPreset=()=>{presets.querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.amount===amount.value)))};
    amount.addEventListener("input",markPreset);
    const refLabel=el("label","","Номер операции в банковском приложении"),ref=el("input");ref.name="reference";ref.type="text";ref.autocomplete="off";ref.required=true;ref.minLength=6;ref.maxLength=64;refLabel.append(ref);
    const checkedLabel=el("label","checkbox-label"),checked=el("input");checked.type="checkbox";checked.required=true;checkedLabel.append(checked,el("span","","Я выполнил перевод по указанным реквизитам. Владелец сверит фактическое поступление в банке."));
    const submit=el("button","accent-button full","Я оплатил · отправить заявку");submit.type="submit";
    form.append(amountLabel,presets,refLabel,el("p","","Нужен только номер операции, не номер карты, не пароль, не код из SMS."),checkedLabel,submit);
    form.addEventListener("submit",e=>{
      e.preventDefault();
      const raw=ref.value.trim(),n=Number(amount.value);
      if(!Number.isSafeInteger(n)||n<50000||n>1000000||! /^[A-Za-z0-9-]{6,64}$/.test(raw)||/^[0-9]{13,19}$/.test(raw.replace(/-/g,""))){error("Проверь сумму и номер банковской операции.");return}
      run(async()=>{
        const answer=await api("request",{amount:n,reference:raw,attempt:topupAttempt});
        show("Заявка отправлена",[el("p","",String(answer.id||"")+" · "+status(answer.state)),el("p","","Баланс пополнится только после подтверждения фактического поступления владельцем. Не отправляй повторную заявку."),button("Перейти к балансу","accent-button full",()=>{dialog.close();navigate("account");loadHistory(0)})]);
        try{await loadHistory(0)}catch{}
      });
    });
    show("Пополнение банковским переводом",[el("p","","Открой своё банковское приложение и проверь реквизиты. Сайт не принимает данные твоей карты."),instructions,form]);
  }
  function historyRows(title,rows,render){
    const section=el("section","history-section");section.append(el("h3","",title));
    if(!rows?.length)section.append(el("p","muted","Пока нет записей."));
    else for(const row of rows)section.append(render(row));
    return section;
  }
  function historyRow(name,detail,sum){
    const row=el("div","history-entry"),copy=el("div");copy.append(el("b","",name),el("small","",detail));
    row.append(copy,el("strong","",sum));return row;
  }
  function renderHistory(data){
    const rows=$("accountHistory");rows.hidden=false;
    const sections=[
      historyRows("Заказы",data.orders,r=>{
        const row=historyRow(String(r.name||"Товар")+" · "+status(r.state),String(r.id||"")+" · "+getDate(r.created),money(r.price));
        if(r.category==="rb"&&r.state==="delivered"){const b=button("Показать код","subtle-button",()=>run(async()=>{const out=await api("voucher",{id:r.id});if(document.hidden)return;show("Код карты",(out.codes||[]).map(x=>el("code","bank-instructions",String(x))));const seq=dialogSeq;setTimeout(()=>{if(seq===dialogSeq&&dialog.open)dialog.close()},30000)}));row.append(b);}return row;
      }),
      historyRows("Пополнения",data.topups,r=>historyRow(status(r.state),String(r.id||"")+" · "+getDate(r.created),money(r.amount))),
      historyRows("Операции",data.operations,r=>historyRow(status(r.kind),getDate(r.created),(r.amount<0?"−":"")+money(Math.abs(r.amount))))
    ];
    const controls=el("div","actions-row");if(historyPage>0)controls.append(button("Назад","subtle-button",()=>loadHistory(historyPage-1)));controls.append(button("Обновить","subtle-button",()=>loadHistory(historyPage)));if(data.more)controls.append(button("Далее","subtle-button",()=>loadHistory(historyPage+1)));
    rows.replaceChildren(...sections,controls);
  }
  async function loadHistory(page=0){
    if(!service.state)return;
    try{const d=await api("history",{page});if(!service.state)return;service.state=safeState({...service.state,...d});historyPage=page;loadedHistory=d;S.updateCount();renderAccount(false);renderHistory(d);}
    catch(e){if(e.login){service.state=null;renderAccount(false);login()}else toast(e.message||"Не удалось загрузить историю.")}
  }
  function renderAccount(fetchHistory=true){
    const a=service.state,btn=$("openTopup");
    $("accountBalance").textContent=a?money(a.balance):"— сум";
    $("accountInfo").textContent=a?"Твой баланс в UZS. Операции сохраняются в защищённом журнале.":"Войди через официальный Telegram Login, чтобы посмотреть настоящий баланс.";
    $("accountLogin").hidden=Boolean(a);
    btn.hidden=!(a?.payments_enabled&&a?.instructions);$("accountRefresh").hidden=!a;$("accountLogout").hidden=!a;
    $("paymentStatus").textContent=a?.payments_enabled&&a?.instructions?"Ручная проверка перевода":"Подключение ещё не завершено";
    $("cardStatus").textContent=a?.payments_enabled&&a?.instructions?"Ручная сверка":"Подключается";
    $("paymentNote").textContent=a?.payments_enabled&&a?.instructions?"Пополнение по банковскому переводу подтверждает владелец после сверки поступления. Ввод данных банковской карты не требуется.":"Пополнение и оплата пока закрыты. Сайт не запрашивает данные банковской карты.";
    $("accountHistoryNotice").hidden=Boolean(a);$("accountHistory").hidden=!a;
    $("ownerPanel").hidden=a?.is_admin!==true;
    if(!a){$("accountHistory").replaceChildren();$("ownerDashboard").replaceChildren();return;}
    if(loadedHistory)renderHistory(loadedHistory);
    if(fetchHistory&&!$("accountPage").hidden)loadHistory(0);
    if(a.is_admin===true&&!$("accountPage").hidden){
      if(fetchHistory)loadAdmin(0);else if(loadedAdmin)renderAdmin(loadedAdmin);
    }
  }
  function confirmAdmin(row,accept){
    const confirmBox=el("input");confirmBox.type="checkbox";
    const note=el("label","checkbox-label");note.append(confirmBox,el("span","",accept?"Я самостоятельно проверил фактическое поступление, сумму и номер операции в банковском приложении.":"Я проверил заявку и хочу отклонить её."));
    const b=button(accept?"Подтвердить зачисление":"Отклонить заявку","accent-button full",()=>run(async()=>{
      if(!confirmBox.checked){error("Подтверди проверку заявки.");return}
      await api("admin-decide",{id:row.id,accept,amount:row.amount,reference:row.bank_ref});
      dialog.close();await loadAdmin(adminPage);toast(accept?"Заявка подтверждена":"Заявка отклонена");
    }));
    show(accept?"Зачислить баланс?":"Отклонить заявку?",[el("p","",String(row.id)+" · "+money(row.amount)+" · Операция "+String(row.bank_ref)),note,b]);
  }
  function renderAdmin(data){
    if(service.state?.is_admin!==true)return;
    const host=$("ownerDashboard"),rows=[];
    const stats=el("div","history-section");stats.append(el("h3","","Баланс клиентов"),el("strong","",money(data.net)),el("p","","Зачисление доступно только после ручной сверки. Один банковский перевод нельзя принять повторно."));rows.push(stats);
    rows.push(historyRows("Заявки",data.requests||[],r=>{
      const row=el("article","owner-row"),copy=el("div");
      copy.append(el("b","",String(r.id)+" · "+money(r.amount)),el("small","","Клиент "+String(r.uid)+" · Операция "+String(r.bank_ref)+" · "+status(r.state)));row.append(copy);
      if(r.state==="pending"&&service.state?.payments_enabled===true){
        const controls=el("div","owner-actions");controls.append(button("Подтвердить","accent-button",()=>confirmAdmin(r,true)),button("Отклонить","subtle-button",()=>confirmAdmin(r,false)));row.append(controls);
      }
      return row;
    }));
    rows.push(historyRows("Заказы",data.orders||[],r=>historyRow(String(r.name)+" · "+status(r.state),"№ "+String(r.id)+" · Клиент "+String(r.uid),money(r.price))));
    rows.push(historyRows("Балансы клиентов",data.clients||[],r=>historyRow("ID "+String(r.uid),"",money(r.balance))));
    rows.push(historyRows("Журнал",data.log||[],r=>historyRow(status(r.action),String(r.ref)+" · "+getDate(r.created),String(r.actor||"—"))));
    const paging=el("div","actions-row");if(adminPage>0)paging.append(button("Назад","subtle-button",()=>loadAdmin(adminPage-1)));if(data.more||["requests","orders","clients","log"].some(k=>data[k]?.length>=6))paging.append(button("Далее","subtle-button",()=>loadAdmin(adminPage+1)));rows.push(paging);host.replaceChildren(...rows);
  }
  async function loadAdmin(page=0){
    if(service.state?.is_admin!==true)return;
    try{const d=await api("admin-list",{page});adminPage=page;loadedAdmin=d;renderAdmin(d)}catch(e){if(e.login){service.state=null;renderAccount(false);login()}else toast(e.message||"Не удалось загрузить панель")}
  }
  $("openTopup").addEventListener("click",openTopup);
  $("accountRefresh").addEventListener("click",()=>run(async()=>{await account();await loadHistory(0);toast("Баланс обновлён")}));
  $("accountLogout").addEventListener("click",()=>run(async()=>{await api("logout");service.state=null;loadedHistory=loadedAdmin=null;renderAccount(false);S.updateCount();S.renderBasket();S.renderProducts();toast("Вы вышли из аккаунта")}));
  $("ownerRefresh").addEventListener("click",()=>loadAdmin(adminPage));
  $("accountLogin").addEventListener("click",e=>{if(service.available){e.preventDefault();login()}});
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&dialog.querySelector("code"))dialog.close()});
  if(!isSameOrigin){$("liveStoreLink").hidden=false;return;}
  // No transaction endpoints are called at load. Only authenticated account read,
  // and a public catalog query. Both may be disabled by the server.
  (async()=>{
    try{const catalog=await api("catalog");service.available=true;S.matchProducts(catalog.items||[])}catch{}
    try{await account()}catch{}
    renderAccount();
  })();
})();
