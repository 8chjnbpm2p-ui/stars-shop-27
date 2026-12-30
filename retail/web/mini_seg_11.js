3>'+history(s.orders||[],false);
    }
    show(t("Пополнение баланса","Balansni to‘ldirish"),top+(message?'<p role="status">'+esc(message)+'</p>':"")+body+btn("wallet","Назад",true));
    if(w&&view==="buyer"){
      const expiresAt=Date.parse(w.expires_at||w.expiresAt)||0;
      const update=()=>{const c=modal.querySelector("#practiceCountdown");if(!modal.open||!c){clearInterval(practiceTick);return}
        const left=Math.max(0,Math.ceil((expiresAt-Date.now())/1000));
        c.textContent=String(Math.floor(left/60)).padStart(2,"0")+":"+String(left%60).padStart(2,"0");
        if(!left){clearInterval(practiceTick);practice("buyer","Время истекло.");}};
      practiceTick=setInterval(update,250);update();
    }
  }
  async function practice(view="buyer",message=""){
    show(t("Пополнен