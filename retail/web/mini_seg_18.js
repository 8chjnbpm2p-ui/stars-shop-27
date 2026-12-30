"practice-approve"||cmd==="practice-reject"){await depositApi("/decide",{id:arg,accept:cmd==="practice-approve"});await practice("admin",cmd==="practice-approve"?"Заявка подтверждена.":"Отклонена.");return}
        if(cmd==="buy"){await api("buy",{sku:arg,attempt});await orders();modal.close();return}
        if(cmd==="orders"){await orders();return}
        if(cmd==="shop"){modal.close();return}
        if(cmd==="balance-site"){return}
        if(cmd==="voucher"){const v=await api("voucher",{id:arg});if(document.hidden)return;show(t("Код карты","Karta kodi"),v.codes.map(c=>`<code>${esc(c)}</code>`).join(""));voucherTimer=setTimeout(()=>modal.close(),30000);return}
        if(cmd==="xolis-test"){show(t("Тест","Sinov"),`<p>${t("Тестовая оплата недоступна в Mini App.","Sinov to‘lovi Mini App