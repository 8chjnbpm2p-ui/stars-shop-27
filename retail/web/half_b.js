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
    show(title,html+paymentMethods()+practiceEntry()+`<a class="s27wallet-close" style="display:block;text-align:center;text-decoration:none;box-sizing:border-box" href="${balanceSite}" target="_blank" rel="noopener noreferrer" data-mini="balance-site">${t("Баланс на сайте","Saytdagi balans")}</a>`);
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
    show(o.display?.name||t("Подтверждение","Tasdiqlash"),
      row(t("Сумма","Narxi"),num(o.xtr)+" XTR")+
      row(t("Получатель","Qabul qiluvchi"),Object.values(o.fields||{}).map(esc).join(" · "))+
      btn("buy:"+o.sku,t("Оплатить Stars","Stars bilan to‘lash"))+
      btn("shop",t("Назад","Orqaga"),true));
  }
  async function orders(){
    const current=generation;
    try{
      const data=await api("orders");
      if(generation!==current)return;
      ordersRev=data.rev||0;
      const list=(data.orders||[]).map(o=>`<article class="mwItem">${row(badge(o.status),num(o.xtr||o.amount)+" XTR")}
        <small>${date(o.created)} · ${esc(o.id)}</small>
        ${o.status==="DELIVERED"&&o.category==="rb"?btn("voucher:"+o.id,t("Код карты","Karta kodi"),true):""}
        </article>`).join("")||`<p>${t("Заказов пока нет.","Buyurtmalar yo‘q.")}</p>`;
      out.innerHTML=`<h3>${t("Мои заказы","Buyurtmalarim")}</h3>`+list;
    }catch(e){
      if(generation===current)out.innerHTML=`<p role="alert">${esc(e.message)}</p>`;
    }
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
    run(async()=>{
      busy=true;try{
        if(cmd==="close"){modal.close();return}
        if(cmd==="wallet"){await wallet(Number(id||0));return}
        if(cmd==="practice"){await practice(arg==="admin"?"admin":"buyer");return}
        if(cmd==="practice-admin"){await practice("admin");return}
        if(cmd==="practice-submit"){await depositApi("/submit",{id:arg});await practice("buyer",t("Подано на проверку.","Tekshiruvga yuborildi."));return}
        if(cmd==="practice-approve"||cmd==="practice-reject"){await depositApi("/decide",{id:arg,accept:cmd==="practice-approve"});await practice("admin",cmd==="practice-approve"?"Заявка подтверждена.":"Отклонена.");return}
        if(cmd==="buy"){await api("buy",{sku:arg,attempt});await orders();modal.close();return}
        if(cmd==="orders"){await orders();return}
        if(cmd==="shop"){modal.close();return}
        if(cmd==="balance-site"){return}
        if(cmd==="voucher"){const v=await api("voucher",{id:arg});if(document.hidden)return;show(t("Код карты","Karta kodi"),v.codes.map(c=>`<code>${esc(c)}</code>`).join(""));voucherTimer=setTimeout(()=>modal.close(),30000);return}
        if(cmd==="xolis-test"){show(t("Тест","Sinov"),`<p>${t("Тестовая оплата недоступна в Mini App.","Sinov to‘lovi Mini Appda mavjud emas.")}</p>`+btn("wallet",t("Назад","Orqaga"),true));return}
      }catch(e){show(t("Ошибка","Xato"),`<p role="alert">${esc(e.message)}</p>`+btn("orders",t("Мои заказы","Buyurtmalarim")));}
      finally{busy=false}
    });
  });
  modal.addEventListener("submit",e=>{
    e.preventDefault();
    if(e.target.id==="practiceSettings"||e.target.id==="practiceCreate"){
      const admin=e.target.id==="practiceSettings";
      run(async()=>{
        try{
          if(admin)await depositApi("/settings",{details:modal.querySelector("#practiceDetails").value});
          else await depositApi("/create",{amount:Number(modal.querySelector("#practiceAmount").value)});
          await practice(admin?"admin":"buyer",admin?"Реквизиты сохранены на сервере.":"");
        }catch(err){await practice(admin?"admin":"buyer",err.message)}
      });
      return;
    }
    if(e.target.id!=="miniRecipient")return;
    const fields=Object.fromEntries(new FormData(e.target)), rev=generation;
    run(async()=>{
      const o=await api("quote",{sku:selected.id,fields,version:selected.version,attempt});
      if(rev===generation&&modal.open)confirm(o);
    });
  });
  modal.addEventListener("close",()=>{if(!modal.open){++generation;modal.replaceChildren();clearTimeout(voucherTimer);clearInterval(practiceTick)}});
  const refresh=()=>{if(!document.hidden&&!busy&&!modal.open&&!el("orderPanel").classList.contains("hidden"))orders()};
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&modal.querySelector("code"))modal.close();else refresh()});
  setInterval(refresh,15000);
  window.MiroWallet={offers,orders,banner,xtr:true};
})();
