нить",true):"")+'</article>').join("")||'<p>Заявок пока нет.</p>';
    const top='<div class="mwPair">'+btn("practice","Покупатель",view==="admin")+btn("practice-admin","Админ-панель",view!=="admin")+'</div>';
    let body;
    if(view==="admin"){
      if(!s.is_admin){show(t("Пополнение баланса","Balansni to‘ldirish"),top+'<p role="alert">Доступ только администратору.</p>'+btn("wallet","Назад",true));return;}
      body='<form id="practiceSettings"><label>Реквизиты / Ссылка для оплаты<input id="practiceDetails" maxlength="200" required autocomplete="off" value="'+esc(s.details||"")+'" placeholder="Номер карты или ссылка на оплату"></label><p>Сохраняется на сервере и показывается всем покупателям.</p><button class="s27wallet-close" type="submit">Сохранить</button></form><h3>Заявки на прове