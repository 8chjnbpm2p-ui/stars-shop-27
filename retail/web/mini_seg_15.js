ерьте регион карты. Код появится в заказах.","Karta hududini tekshiring. Kod buyurtmalarda chiqadi."):t("Нужен только публичный ID. Не вводите пароли и коды.","Faqat ochiq ID kerak. Parol va kod kiritmang.")}</p>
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
      if(generation!==current)return