ce(admin?"admin":"buyer",err.message)}
      });
      return;
    }
    if(e.target.id!=="miniRecipient")return;
    const fields=Object.fromEntries(new FormData(e.target)), rev=generation;
    run(async()=>{
      const o=await api("quote",{sku:selected.id,fields,version:selected.version,attempt});
      if(rev===generation&&modal.open)confirm(o);
    });
  });
  modal.addEventListener("close",()=>{if(!modal.open){++generation;modal.replaceChildren();clearTimeout(voucherTimer);clearInterval(practiceTick)}});
  const refresh=()=>{if(!document.hidden&&!busy&&!modal.open&&!el("orderPanel").classList.contains("hidden"))orders()};
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&modal.querySelector("code"))modal.close();else refresh()});
  setInterval(refresh,15000);
  