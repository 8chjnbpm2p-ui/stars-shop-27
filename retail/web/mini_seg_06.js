l>${t("Оплата по ссылке / QR","Havola / QR orqali to‘lov")}</small></span><em class="mwMethodPending">${t("Тест","Sinov")}</em></button>
      </div>
      <p class="s27wallet-notice">${t("Тестовая среда. Реальные платежи и баланс не затрагиваются.","Sinov muhiti. Haqiqiy to‘lovlar va balans o‘zgarmaydi.")}</p>
    </section>`;
  }

  // Пополнение баланса через сервер (/api/deposit/*): заявки между телефонами, уведомление админу.
  let practiceTick, depositCache=null;
  const depositBase=()=>{
    const base=(typeof API_BASE==="string"&&API_BASE)?API_BASE.replace(/\/$/,""):"https://starsshopbot27.onrender.com";
    return base+"/api/deposit";
  };
  async function depositApi(path,body){
    const raw=window.Telegram?.WebApp?.initData;
    if(!demo&&!raw)throw Error(t("Откройте магазин в T