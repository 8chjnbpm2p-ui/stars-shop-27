;
      ordersRev=data.rev||0;
      const list=(data.orders||[]).map(o=>`<article class="mwItem">${row(badge(o.status),num(o.xtr||o.amount)+" XTR")}
        <small>${date(o.created)} · ${esc(o.id)}</small>
        ${o.status==="DELIVERED"&&o.category==="rb"?btn("voucher:"+o.id,t("Код карты","Karta kodi"),true):""}
        </article>`).join("")||`<p>${t("Заказов пока нет.","Buyurtmalar yo‘q.")}</p>`;
      out.innerHTML=`<h3>${t("Мои заказы","Buyurtmalarim")}</h3>`+list;
    }catch(e){
      if(generation===current)out.innerHTML=`<p role="alert">${esc(e.message)}</p>`;
    }
  }
  function run(fn){
    if(busy)return;
    busy=true;
    Promise.resolve().then(fn).catch(()=>{}).finally(()=>{busy=false});
  }
  open?.addEventListener("click",()=>{run(async()=>{await wallet(0);});});
  docume