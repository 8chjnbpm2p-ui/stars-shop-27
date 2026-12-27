(() => {
  "use strict";
  const field = id => document.getElementById(id);
  const sandbox = Boolean(field("s27Store"));
  const form = field("marketRequest");
  const list = field("marketList");
  if (!form || !list || (sandbox && field("giftCollections"))) return;

  if(sandbox){
    const draft=document.createElement("div");
    draft.id="marketPreviewDraft";
    draft.setAttribute("role","status");
    form.append(draft);
    form.querySelector(".market-button").textContent="Проверить черновик";
    form.querySelector(".market-note").textContent="Архив Fragment. Отправка и оплата отключены.";
    form.querySelector(".market-sheet-total").hidden=true;
    const hint=document.createElement("p");
    hint.className="r-info";
    hint.textContent="Архив витрины Fragment. Наличие не подтверждено, доступен только черновик.";
    list.before(hint);
  }
  const recipientField = field("marketRecipient");
  const error = field("marketError");
  const wantedField=field("marketWanted");
  const detailsField=field("marketDetails");
  const dialog=field("marketGiftDialog");
  const selfButton=field("marketSelf");
  const friendButton=field("marketFriend");
  let selfSelected=false;
  const ownUser=()=>{if(sandbox)return {username:"demo_user",first_name:"Тестовый профиль"};const app=window.Telegram?.WebApp;const user=app?.initData?app.initDataUnsafe?.user:null;return typeof user?.username==="string" && /^[A-Za-z0-9_]{5,32}$/.test(user.username)?user:null;};
  // Copy from a temporary, invisible control inside the modal so that iOS
  // can use its synchronous clipboard path without showing a draft or selection.
  function copyDraftSync(message) {
    if(typeof document.execCommand!=="function") return false;
    const active=document.activeElement;
    const buffer=document.createElement("textarea");
    buffer.value=message;
    buffer.readOnly=true;
    buffer.tabIndex=-1;
    buffer.setAttribute("aria-hidden","true");
    buffer.style.cssText="position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none;font-size:16px;padding:0;border:0";
    form.append(buffer);
    try {
      buffer.focus({preventScroll:true});
      buffer.select();
      buffer.setSelectionRange(0,message.length);
      return document.execCommand("copy");
    } catch { return false; }
    finally {
      buffer.blur();
      buffer.remove();
      active?.focus({preventScroll:true});
    }
  }
  function copyPreparedDraft(message) {
    if(copyDraftSync(message))return;
    try {
      if(typeof navigator.clipboard?.writeText==="function"){
        void navigator.clipboard.writeText(message).catch(()=>{});
      }
    } catch {}
  }

  let lots=[];
  let selection = null;
  let loadedAt = 0;
  const shelf = field("shopNFTCategory");
  const hour = 3600000;
  const giftIsCurrent = row => !row.fragment || (
    Date.parse(row.fragment.expiresAt)>Date.now() &&
    Date.parse(row.fragment.checkedAt)<=Date.now()+60000 &&
    Date.now()-Date.parse(row.fragment.checkedAt)<4*hour
  );
  // In local preview these are read-only archived examples, never purchasable inventory.
  const visibleLots = () => sandbox ? lots : lots.filter(({row})=>giftIsCurrent(row));
  let loading = false;

  function lotURL(raw) {
    const value = String(raw ?? "").trim();
    if (value.length < 12 || value.length > 256) return null;
    let u;
    try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : "https://" + value); }
    catch { return null; }
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    const slug = "([a-z][a-z0-9]{1,63}-[1-9][0-9]{0,11})";
    const prefix = u.hostname === "t.me" ? "nft" : u.hostname === "fragment.com" ? "gift" : "";
    const match = prefix && u.pathname.match(new RegExp("^/" + prefix + "/" + slug + "/?$", "i"));
    return match ? {url:"https://" + u.hostname + "/" + prefix + "/" + match[1], id:match[1].split("-").at(-1)} : null;
  }

  function localImage(value) {
    return typeof value === "string" && /^[a-z0-9_-]{1,50}\.(?:webp|png|jpe?g)$/i.test(value)
      ? "./gifts/art/" + value : "";
  }

  function node(tag,cls,text) {
    const el=document.createElement(tag);
    if (cls) el.className=cls;
    if (text) el.textContent=text;
    return el;
  }

  function wipeDraft() {
    error.hidden=true;
    if(sandbox)field("marketPreviewDraft").textContent="";
  }
  for (const input of [recipientField,wantedField,detailsField]) input.addEventListener("input",wipeDraft);
  function showError(message, input) {
    error.textContent=message;
    error.hidden=false;
    input.focus();
  }
  function pickRecipient(self) {
    wipeDraft();
    const user=self?ownUser():null;
    selfSelected=Boolean(user);
    selfButton.setAttribute("aria-pressed",String(selfSelected));
    friendButton.setAttribute("aria-pressed",String(!selfSelected));
    field("marketRecipientFields").hidden=selfSelected;
    field("marketOwnRecipient").hidden=!selfSelected;
    recipientField.value=user?"@"+user.username:"";
    if(user){
      field("marketOwnName").textContent=[user.first_name,user.last_name].filter(Boolean).join(" ")||"Мой аккаунт";
      field("marketOwnHandle").textContent="@"+user.username;
      const avatar=field("marketOwnAvatar");avatar.textContent="👤";
      if(typeof user.photo_url==="string" && /^https:\/\//i.test(user.photo_url)){
        const img=node("img");img.alt="";img.src=user.photo_url;
        img.addEventListener("error",()=>{avatar.textContent="👤";});avatar.replaceChildren(img);
      }
    } else if(self){
      error.textContent="Открой магазин из Telegram с @username или укажи получателя вручную.";
      error.hidden=false;
    }
  }
  selfButton.addEventListener("click",()=>pickRecipient(true));
  friendButton.addEventListener("click",()=>pickRecipient(false));
  field("marketClose").addEventListener("click",()=>dialog.close());
  dialog.addEventListener("click",e=>{if(e.target===dialog && (e.clientY<dialog.getBoundingClientRect().top || e.clientX<dialog.getBoundingClientRect().left || e.clientX>dialog.getBoundingClientRect().right))dialog.close();});
  dialog.addEventListener("close",()=>{selection=null;wipeDraft();for(const option of list.querySelectorAll(".market-lot"))option.setAttribute("aria-pressed","false");});
  form.addEventListener("submit", event => {
    event.preventDefault();
    wipeDraft();
    if (!selection || !dialog.open) return;
    const {lot,title}=selection;
    if (lot && !visibleLots().some(item=>item.lot.url===lot.url)) {
      showError("Лот больше не подтверждён. Выбери другой подарок.",recipientField);
      return;
    }
    const clean=(str,max)=>String(str??"").replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim().slice(0,max);
    const wanted=lot ? title : clean(wantedField.value,80);
    const details=lot ? "" : clean(detailsField.value,120);
    if (!wanted) {showError("Напиши название или коллекцию подарка.",wantedField);return;}
    const recipient=(selfSelected ? ownUser()?.username || "" : recipientField.value.trim().replace(/^@/,""));
    if (!/^[a-zA-Z0-9_]{5,32}$/.test(recipient)) {
      showError("Введи Telegram username: от 5 до 32 букв, цифр или знаков подчёркивания.",recipientField);
      return;
    }
    const target=lot ? wanted+" №"+lot.id+"\nЛот: "+lot.url : wanted+(details?"\nПожелания: "+details:"");
    const message="Здравствуйте! Хочу заказать подарок\nПодарок: "+target+"\nПолучатель: @"+recipient;
    if(sandbox){
      field("marketPreviewDraft").textContent="Черновик · сообщение не отправлено\n"+message;
      return;
    }
    const link="https://t.me/mr_mirohodec?text="+encodeURIComponent(message);
    const session=window.Telegram?.WebApp;
    // Telegram iOS may discard the prefilled text. Copy automatically as
    // a fallback, then open the chat immediately with the original draft link.
    copyPreparedDraft(message);
    if (session?.platform && session.platform!=="unknown" && typeof session.openTelegramLink==="function") {
      try {session.openTelegramLink(link);return;} catch { /* Link fallback. */ }
    }
    window.location.assign(link);
  });

  function openRequest(title,lot=null,button=null,row=null) {
    wipeDraft();
    for (const option of list.querySelectorAll(".market-lot")) option.setAttribute("aria-pressed",String(option===button));
    selection={lot,title};
    field("marketSelection").textContent=lot?title:"Подбор подарка";
    field("marketSheetSubtitle").textContent=lot?"№ "+lot.id:"Telegram";
    const art=field("marketSheetArt");art.replaceChildren();
    const image=button?.querySelector(".market-lot-art img");
    if(image){const img=node("img");img.alt="";img.src=image.src;img.addEventListener("error",()=>{art.textContent="🎁";});art.append(img);}
    else {const img=node("img");img.alt="";img.src="./design/amber/art/extra0.webp";art.append(img);}
    field("marketSheetPrice").textContent=row?.fragment && price(row)!==null ? (window.StarsDisplay?.formatPrice(row.estimateUzs,row.estimateRub) ?? new Intl.NumberFormat("ru").format(row.estimateUzs)+" сум") : "По запросу";
    field("marketPreferences").hidden=Boolean(lot);
    wantedField.value=lot?"":title;detailsField.value="";
    pickRecipient(Boolean(ownUser()));
    if(!dialog.open)dialog.showModal();
    dialog.scrollTop=0;
  }
  field("marketPickAny").addEventListener("click",()=>openRequest(""));
  function price(row) {if(Number.isSafeInteger(row.estimateUzs)&&row.estimateUzs>0&&row.estimateUzs<=100000000)return row.estimateUzs;return Number.isSafeInteger(row.stars)&&row.stars>0&&row.stars<=1000000?row.stars:null;}
  function renderLots() {
    list.replaceChildren();
    const current=visibleLots();
    for (const {row,lot} of current) display(row,lot);
    if(selection?.lot&&!current.some(item=>item.lot.url===selection.lot.url)){selection=null;if(dialog.open)dialog.close();wipeDraft();}
    const status=field("marketCatalogStatus");
    status.hidden=Boolean(current.length);
    status.textContent=current.length?"":"Подтверждённых лотов пока нет. Можно запросить подбор без оплаты.";
  }
  function display(row, lot) {
    const title=String(row.title ?? "").trim();
    if (!title || title.length>56) return;
    const button=node("button","market-lot");button.type="button";
    button.setAttribute("aria-label",title+", проверить наличие");
    button.setAttribute("aria-pressed",String(selection?.lot?.url===lot.url));
    const art=node("span","market-lot-art");art.setAttribute("aria-hidden","true");
    const noArt=()=>node("small","market-noart","Фото недоступно");
    const slug=lot.url.match(/^https:\/\/fragment\.com\/gift\/([a-z0-9]+-[0-9]+)$/i)?.[1];
    const src=sandbox?"./design/amber/art/extra0.webp":localImage(row.image)||(row.fragment && slug ? "https://nft.fragment.com/gift/"+slug+".medium.jpg" : "");
    if (src) {
      const img=node("img");img.alt="";img.loading="lazy";img.referrerPolicy="no-referrer";img.src=src;
      img.addEventListener("error",()=>img.replaceWith(noArt()));
      art.replaceChildren(img);
    } else art.append(noArt());
    const content=node("span","market-lot-copy");
    content.append(node("strong","",title));
    content.append(node("small","market-lot-id","№ "+lot.id));
    if (sandbox) content.append(node("small","","Архив"));
    else if (row.fragment && price(row)!==null && Number.isSafeInteger(row.estimateRub) && row.estimateRub>0) {
      const prefix="Ориентир: ";
      const money=node("small","market-lot-price",prefix+(window.StarsDisplay?.formatPrice(row.estimateUzs,row.estimateRub) ?? row.estimateUzs+" сум"));
      money.dataset.priceUzs=row.estimateUzs;money.dataset.priceRub=row.estimateRub;money.dataset.pricePrefix=prefix;
      content.append(money);
    } else if (price(row)!==null) {
      content.append(node("small","",new Intl.NumberFormat("ru").format(row.stars)+" ⭐ · ориентир"));
    } else content.append(node("small","","Цена по запросу"));
    content.append(node("small","","Проверить наличие"));
    button.append(art,content);
    button.addEventListener("click",()=>openRequest(title,lot,button,row));
    list.append(button);
  }

  async function load() {
    if (loading || Date.now()-loadedAt<300000) return;
    loading=true;
    const status=field("marketCatalogStatus");
    if (!visibleLots().length) {status.hidden=false;status.textContent="Загружаю витрину…";}
    try {
      const response=await fetch("./gifts/catalog.json",{cache:"no-cache"});
      if (!response.ok) throw new Error("catalog");
      const catalog=await response.json();
      if (!Array.isArray(catalog?.lots)) throw new Error("catalog");
      lots=[];
      const seen=new Set();
      for (const row of catalog.lots.slice(0,60)) {
        if (!row || typeof row!=="object") continue;
        const lot=lotURL(row.url);
        const title=typeof row.title==="string" ? row.title.trim() : "";
        if (!lot || seen.has(lot.url) || !title || title.length>56) continue;
        lots.push({row,lot});seen.add(lot.url);
      }
      renderLots();
      loadedAt=Date.now();
    } catch {
      renderLots();
      if (!visibleLots().length) status.textContent="Каталог не загрузился. Заявку на подбор всё равно можно оставить.";
    } finally { loading=false; }
  }
  field("shopTabNFT")?.addEventListener("click",load);
  setInterval(()=>{if(!document.hidden&&!shelf?.classList.contains("hidden"))void load();},300000);
})();
