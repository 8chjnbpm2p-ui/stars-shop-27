tatus===401)throw Error(t("Откройте магазин в Telegram заново.","Telegramda do‘konni qayta oching."));
    if(res.status===404)throw Error(t("Продажи пока закрыты.","Savdo hozircha yopiq."));
    const data=await res.json();
    if(!res.ok)throw Error(t(data.error||"Сервис временно недоступен.","Ma’lumot, narx va holatni yangilang."));
    return data;
  }
  async function offers(){
    const data=await api("catalog");
    products=data.items.map(x=>({...x,sku:x.id}));
    return products;
  }
  const moneyUZS=v=>num(v)+" сум";
  const balanceSite="https://starsshopbot27.onrender.com/uzs/";
  // The context check controls presentation only; never enables real payments.
  const telegramMode=()=>window.S27XolisMode?.isTelegramContext(window)??true;
  function paymentMethods(){
    if(telegra