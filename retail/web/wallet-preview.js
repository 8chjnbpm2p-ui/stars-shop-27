(()=>{"use strict";
const b=document.getElementById("s27WalletOpen"),d=document.getElementById("s27WalletDialog");
if(!b||!d)return;
const t=(ru,uz)=>document.documentElement.lang==="uz"?uz:ru;
const cash=n=>Number(n).toLocaleString("ru-RU");
const methods=[["Click","C","#2479ce"],["Payme","P","#00a5b9"],["Uzum","U","#6c4de5"],["Paynet","P","#21a166"]];
const title=()=>d.querySelector("#s27WalletTitle");
let amount=0;
function head(name,back=false){return '<div class="s27wallet-heading">'+(back?'<button class="s27wallet-x" type="button" data-wallet-back aria-label="'+t("Назад","Orqaga")+'">‹</button>':'')+'<h2 id="s27WalletTitle">'+name+'</h2><button class="s27wallet-x" type="button" data-wallet-close aria-label="'+t("Закрыть","Yopish")+'">×</button></div>'}
function home(){
 d.dataset.walletStage="home";
 d.innerHTML=head(t("Кошелёк","Hamyon"))+
 '<div class="s27wallet-hero"><small>'+t("Баланс магазина","Do‘kon balansi")+'</small><strong>— <span>UZS</span></strong><span class="s27wallet-badge">'+t("Не подключён","Ulanmagan")+'</span></div>'+
 '<button type="button" class="s27wallet-action s27wallet-action-primary" data-wallet-topup><i>+</i><span><b>'+t("Пополнить кошелёк","Hamyonni to‘ldirish")+'</b><small>'+t("Выбрать сумму и способ","Miqdor va usulni tanlash")+'</small></span><em>›</em></button>'+
 '<button type="button" class="s27wallet-action" data-wallet-history><i>◷</i><span><b>'+t("История операций","Operatsiyalar tarixi")+'</b><small>'+t("Ваши заказы","Buyurtmalaringiz")+'</small></span><em>›</em></button>';
}
function topup(){
 d.dataset.walletStage="topup";
 d.innerHTML=head(t("Пополнение","To‘ldirish"),true)+
 '<label class="s27wallet-amount"><small>'+t("Сумма пополнения","To‘ldirish miqdori")+'</small><div><input type="number" min="1000" max="100000000" step="1" inputmode="numeric" value="'+(amount||"")+'" placeholder="0" aria-label="'+t("Сумма в сумах","So‘mdagi miqdor")+'"><b>UZS</b></div></label>'+
 '<div class="s27wallet-presets">'+[50000,100000,250000,500000,1000000].map(n=>'<button type="button" data-wallet-amount="'+n+'" aria-pressed="'+(amount===n)+'">'+cash(n)+'</button>').join("")+'</div>'+
 '<h3 class="s27wallet-subheading">'+t("Способ оплаты","To‘lov usuli")+'</h3><div class="s27wallet-methods">'+methods.map(([name,letter,color])=>'<button type="button" class="s27wallet-method" disabled><img class="s27wallet-method-icon" src="./design/amber/payment-icons/'+name.toLowerCase()+'.png" alt="" width="34" height="34"><span><b>'+name+'</b><small>Humo · Uzcard</small></span><em>'+t("Не подключён","Ulanmagan")+'</em></button>').join("")+
 '<button type="button" class="s27wallet-method" disabled><i style="--method-color:#c79a33"><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M7 15h4M15 15h2"/></svg></i><span><b>'+t("Перевод на карту","Kartaga o‘tkazma")+'</b><small>Humo · Uzcard</small></span><em>'+t("Недоступно","Mavjud emas")+'</em></button></div>'+
 '<div class="s27wallet-notice">'+t("Приём платежей ещё не подключён. Деньги не переводите.","To‘lovlar hali ulanmagan. Pul o‘tkazmang.")+'</div>'+
 '<button type="button" disabled class="s27wallet-close s27wallet-disabled">'+t("Оплата недоступна","To‘lov mavjud emas")+'</button>';
 d.scrollTop=0;
}
b.addEventListener("click",()=>{amount=0;home();if(!d.open)d.showModal()});
d.addEventListener("input",e=>{if(e.target.matches(".s27wallet-amount input")){amount=Math.max(0,Math.min(100000000,Number(e.target.value)||0));d.querySelectorAll("[data-wallet-amount]").forEach(x=>x.setAttribute("aria-pressed",String(Number(x.dataset.walletAmount)===amount)))}});
d.addEventListener("click",e=>{
 const c=e.target.closest("button");
 if(c&&c.hasAttribute("data-wallet-close")){d.close();return}
 if(c&&c.hasAttribute("data-wallet-back")){home();return}
 if(c&&c.hasAttribute("data-wallet-topup")){topup();return}
 if(c&&c.hasAttribute("data-wallet-history")){d.close();if(typeof window.showPage==="function")window.showPage("orders");return}
 if(c&&c.hasAttribute("data-wallet-amount")){amount=Number(c.dataset.walletAmount);let input=d.querySelector(".s27wallet-amount input");if(input)input.value=amount;d.querySelectorAll("[data-wallet-amount]").forEach(x=>x.setAttribute("aria-pressed",String(x===c)));return}
 if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close()}
});
})();
