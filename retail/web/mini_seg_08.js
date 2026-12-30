   const data=await depositApi("/state");
    depositCache=data;
    return data;
  }
  const practiceEntry=()=>'<section class="mwSiteMethods"><h3>'+t("Пополнение","To‘ldirish")+'</h3>'+
      btn("practice",t("Пополнение баланса","Balansni to‘ldirish"),true)+'</section>';
  function renderDeposit(view,s,message){
    clearInterval(practiceTick);
    const w=s.waiting||(s.orders||[]).find(o=>o.status==="waiting");
    const status={waiting:"Ожидает",review:"На проверке",credited:"Зачислено",rejected:"Отклонено",expired:"Истекло"};
    const history=(list,admin)=>list.map(o=>'<article class="mwItem">'+row(moneyUZS(o.amount),status[o.status]||"—")+
       '<small>'+esc(o.id)+'</small>'+(admin&&o.status==="review"?btn("practice-approve:"+o.id,"Подтвердить")+btn("practice-reject:"+o.id,"Откло