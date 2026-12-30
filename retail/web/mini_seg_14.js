e="display:block;text-align:center;text-decoration:none;box-sizing:border-box" href="${balanceSite}" target="_blank" rel="noopener noreferrer" data-mini="balance-site">${t("Баланс на сайте","Saytdagi balans")}</a>`);
  }
  function recipient(p){
    selected=p;attempt=nonce();
    const fields=p.fields.map(f=>`<label>${esc(f.label)}${f.options?.length?
      `<select name="${esc(f.key)}" required>${f.options.map(s=>`<option>${esc(s)}</option>`).join("")}</select>`:
      `<input name="${esc(f.key)}" required inputmode="${f.type==="number"?"numeric":"text"}" maxlength="64" autocomplete="off" autocapitalize="none" spellcheck="false">`}</label>`).join("");
    show(p.display.name,row(t("Сумма","Narxi"),num(p.xtr)+" XTR")+
      `<form id="miniRecipient">${fields}<p>${p.category==="rb"?t("Пров