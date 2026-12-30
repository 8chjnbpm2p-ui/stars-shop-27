da mavjud emas.")}</p>`+btn("wallet",t("Назад","Orqaga"),true));return}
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
        }catch(err){await practi