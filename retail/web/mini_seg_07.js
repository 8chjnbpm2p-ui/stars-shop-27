elegram.","Do‘konni Telegram orqali oching."));
    const headers=demo?{"X-Miro-Test":"local","Content-Type":"application/json"}:{"X-Telegram-Init-Data":raw,"Content-Type":"application/json"};
    const cfg={headers,credentials:"omit",cache:"no-store",redirect:"error"};
    if(body!==undefined)Object.assign(cfg,{method:"POST",body:JSON.stringify(body)});
    let res;try{res=await fetch(depositBase()+path,cfg)}catch{throw Error(t("Нет связи с сервером пополнения.","To‘ldirish serveriga ulanib bo‘lmadi."));}
    const data=await res.json().catch(()=>({}));
    if(res.status===401||res.status===403)throw Error(data.error||t("Нет доступа.","Ruxsat yo‘q."));
    if(!res.ok)throw Error(data.error||t("Ошибка сервера.","Server xatosi."));
    return data;
  }
  async function loadDepositState(){
 