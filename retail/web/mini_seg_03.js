   <div class="mwBody">${banner}${body}</div><div id="mwError" role="alert"></div>`;
    if(!modal.open)modal.showModal();
  }
  async function api(path,body){
    const raw=window.Telegram?.WebApp?.initData;
    if(!demo&&!raw)throw Error(t("Откройте магазин в Telegram.","Do‘konni Telegram orqali oching."));
    const headers=demo?{"X-Miro-Test":"local"}:{"X-Telegram-Init-Data":raw};
    const cfg={headers,credentials:"omit",cache:"no-store",redirect:"error"};
    if(body)Object.assign(cfg,{method:"POST",body:JSON.stringify(body),headers:{...headers,"Content-Type":"application/json"}});
    let res;try{res=await fetch((demo?"/local/stars/":API_BASE+"/api/retail/")+path,cfg)}catch{throw Error(t("Сервис временно недоступен.","Xizmat vaqtincha mavjud emas."));}
    if(res.status===403||res.s