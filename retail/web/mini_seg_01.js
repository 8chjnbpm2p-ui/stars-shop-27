ce=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,"0")).join("");
  const banner=demo?'<p class="r-info">Тестовый режим · Без оплаты и выдачи реальных товаров</p>':"";
  const btn=(act,title,muted=false)=>`<button type="button" class="s27wallet-close ${muted?"mwLite":""}" data-mini="${esc(act)}">${esc(title)}</button>`;
  const row=(left,right)=>`<div class="mwRow"><span>${esc(left)}</span><strong>${esc(right)}</strong></div>`;
  const labels={
    topup:["Пополнение","To‘ldirish"],purchase:["Покупка","Xarid"],refund:["Возврат","Qaytarish"],
    pending:["На проверке","Tekshiruvda"],rejected:["Отклонено","Rad etilgan"],
    WAIT_PAYMENT:["Ожидает оплаты","To‘lov kutilmoqda"],WAIT_ADMIN:["Ожидает подтверждения","Tasdiq kutilmoqda"],
    PAID:["Оплачен