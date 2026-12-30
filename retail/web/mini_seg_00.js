/* Telegram Mini App. UZS is a read-only statement. Invoices are issued by the bot in XTR. */
(()=>{
  "use strict";
  const demo = document.currentScript.dataset.fixture === "local" && location.hostname==="127.0.0.1";
  const el = id=>document.getElementById(id);
  const modal=el("s27WalletDialog"), open=el("s27WalletOpen"), out=document.createElement("section");
  out.id="mwOrders"; out.className="s27"; el("orderPanel").prepend(out);
  const t=(ru,uz)=>document.documentElement.lang==="uz"?uz:ru;
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const num=v=>Number(v).toLocaleString("ru-RU");
  const date=v=>new Date(v).toLocaleString("ru-RU",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
  const non