рке</h3>'+history(s.review||[],true);
    }else{
      const expiresAt=w?(Date.parse(w.expires_at||w.expiresAt)||0):0;
      body='<div class="s27wallet-hero"><small>Баланс</small><strong>'+esc(moneyUZS(s.balance||0))+'</strong></div>'+
       (w?'<h3>Ожидание оплаты</h3>'+row("Сумма",moneyUZS(w.amount))+
        '<div id="practiceCountdown" role="timer" style="text-align:center;font-size:27px;font-weight:800">10:00</div>'+row("Реквизиты / Ссылка для оплаты",w.details)+
        btn("practice-submit:"+w.id,"Я оплатил"):'<form id="practiceCreate"><label>Сумма (сум)<input id="practiceAmount" type="number" min="1000" max="1000000" step="1000" inputmode="numeric" value="100000" required></label><button class="s27wallet-close" type="submit">Продолжить</button></form>')+
       '<h3>Мои заявки</h