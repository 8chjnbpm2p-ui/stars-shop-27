ие баланса","Balansni to‘ldirish"),`<p role="status">${t("Загрузка…","Yuklanmoqda…")}</p>`);
    try{
      const s=await loadDepositState();
      renderDeposit(view,s,message);
    }catch(e){show(t("Пополнение баланса","Balansni to‘ldirish"),`<p role="alert">${esc(e.message)}</p>`+btn("wallet","Назад",true));}
  }
  async function wallet(page=0){
    const current=generation;
    const title=t("Баланс","Balans");
    let data=null;try{data=await api("wallet?page="+page)}catch{}
    let dep=null;try{dep=await loadDepositState()}catch{}
    if(generation!==current||!modal.open)return;
    const mainBalance=data?Number(data.balance)||0:0;
    const depositBalance=dep?Number(dep.balance)||0:0;
    const shown=mainBalance+depositBalance;
    const items=data?[...data.operations,...data.reques