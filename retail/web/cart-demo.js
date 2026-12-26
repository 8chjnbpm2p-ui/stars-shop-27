(function (root, factory) {
  const api=factory(); if(typeof module==="object"&&module.exports)module.exports=api; else root.S27CartDemo=api;
})(typeof window!=="undefined"?window:globalThis,()=>{
  "use strict";
  const MAX=100000000, isInt=n=>Number.isSafeInteger(n), valid=n=>isInt(n)&&n>0&&n<=MAX;
  const blank=()=>({balance:0,cart:{},orders:[],history:[],reservation:null,seq:0});
  const total=(s,price)=>Object.entries(s.cart).reduce((sum,[k,n])=>sum+(price[k]||0)*n,0);
  function change(s,id,delta,price){if(!valid(price[id])||![1,-1].includes(delta))return false;
    let q=(s.cart[id]||0)+delta;if(q>99||q<0)return false;
    if(q===0)delete s.cart[id];else s.cart[id]=q;
    if(total(s,price)>MAX){if(q===1)delete s.cart[id];else s.cart[id]=q-1;return false;}return true;
  }
  function reserve(s,amount,now=Date.now()){
    if(!valid(amount)||amount<1000||s.balance+amount>MAX||s.reservation&&now<s.reservation.expires)return false;
    s.reservation={id:"DEMO-"+(++s.seq),amount,expires:now+15*60000,status:"reserved"};return true;
  }
  function request(s,id,now=Date.now()){const r=s.reservation;if(!r||r.id!==id||r.status!=="reserved"||now>=r.expires)return false;r.status="pending";return true;}
  function reject(s,id,now=Date.now()){const r=s.reservation;if(!r||r.id!==id||r.status!=="pending")return false;s.history.unshift({id:r.id,type:"Тестовая заявка отклонена",amount:0,at:now});s.reservation=null;return true;}
  function confirm(s,id,amount,now=Date.now()){
    const r=s.reservation;if(!r||r.id!==id||r.status!=="pending"||r.amount!==amount||now>=r.expires||s.balance+amount>MAX)return false;
    s.balance+=amount;s.history.unshift({id:r.id,type:"Тестовое пополнение",amount,at:now});s.reservation=null;return true;
  }
  function buy(s,price,labels,now=Date.now()){
    const sum=total(s,price),items=Object.entries(s.cart).map(([id,q])=>({id,q,name:labels[id]?.name,brand:labels[id]?.brand,price:price[id]}));
    if(!items.length||!valid(sum)||sum>s.balance||items.some(i=>!valid(i.price)||!i.name||!isInt(i.q)||i.q<1||i.q>99))return false;
    const order={id:"DEMO-"+(++s.seq),at:now,total:sum,items,status:"Ожидает проверки",recipient:"Тестовый получатель"};
    s.balance-=sum;s.cart={};s.orders.unshift(order);s.history.unshift({id:order.id,type:"Тестовая покупка",amount:-sum,at:now});return order;
  }
  function decideOrder(s,id,action,now=Date.now()){const o=s.orders.find(x=>x.id===id);if(!o||o.status!=="Ожидает проверки"||!["approve","reject"].includes(action))return false;
    if(action==="reject"){if(s.balance+o.total>MAX)return false;s.balance+=o.total;s.history.unshift({id:o.id,type:"Тестовый возврат",amount:o.total,at:now});o.status="Отклонён · тестовый возврат";}
    else{o.status="Тестовая выдача завершена";o.delivery="ДЕМО: поставщик имитирован";}
    o.reviewedAt=now;return true;
  }
  return {blank,total,change,reserve,request,reject,confirm,buy,decideOrder};
});
