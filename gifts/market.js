(() => {
  "use strict";
  const field = id => document.getElementById(id);
  const form = field("marketRequest");
  const list = field("marketList");
  if (!form || !list) return;

  const recipientField = field("marketRecipient");
  const draft = field("marketDraft");
  const draftText = field("marketDraftText");
  const error = field("marketError");
  const copyStatus = field("marketCopyStatus");
  const wantedField=field("marketWanted");
  const detailsField=field("marketDetails");
  const filters=field("marketFilters");
  const facets={model:field("marketModel"),background:field("marketBg"),symbol:field("marketSymbol")};
  const sort=field("marketSort");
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
  const visibleLots = () => lots.filter(({row})=>giftIsCurrent(row));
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
    draft.hidden=true;
    draftText.value="";
    error.hidden=true;
    copyStatus.textContent="";
  }
  for (const input of [recipientField,wantedField,detailsField]) input.addEventListener("input",wipeDraft);
  function showError(message, input) {
    error.textContent=message;
    error.hidden=false;
    input.focus();
  }
  form.addEventListener("submit", event => {
    event.preventDefault();
    wipeDraft();
    if (!selection || form.hidden) return;
    const {lot,title}=selection;
    if (lot && !visibleLots().some(item=>item.lot.url===lot.url)) {
      showError("Лот больше не подтверждён. Выбери другой подарок.",recipientField);
      return;
    }
    const clean=(str,max)=>String(str??"").replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim().slice(0,max);
    const wanted=lot ? title : clean(wantedField.value,80);
    const details=lot ? "" : clean(detailsField.value,120);
    if (!wanted) {showError("Напиши название или коллекцию подарка.",wantedField);return;}
    const recipient=recipientField.value.trim().replace(/^@/,"");
    if (!/^[a-zA-Z0-9_]{5,32}$/.test(recipient)) {
      showError("Введи Telegram username: от 5 до 32 букв, цифр или знаков подчёркивания.",recipientField);
      return;
    }
    const target=lot ? wanted+" №"+lot.id+"\nЛот: "+lot.url : wanted+(details?"\nПожелания: "+details:"");
    draftText.value="Здравствуйте! Можете подобрать этот подарок на Fragment, проверить возможность передачи и подтвердить итоговую цену в Stars?\nПодарок: "+target+"\nПолучатель: @"+recipient;
    draft.hidden=false;
    field("marketDraftTitle").focus();
    draft.scrollIntoView({block:"nearest"});
  });

  field("marketCopy").addEventListener("click", async () => {
    if (draft.hidden || !draftText.value) return;
    try {
      await navigator.clipboard.writeText(draftText.value);
      copyStatus.textContent="Скопировано. Вставь текст в чат магазина.";
    } catch {
      draftText.focus();
      draftText.select();
      copyStatus.textContent="Текст выделен. Нажми «Копировать» на клавиатуре или в меню.";
    }
  });

  field("marketChat").addEventListener("click", event => {
    const tg=window.Telegram?.WebApp;
    if (!tg?.platform || tg.platform==="unknown" || typeof tg.openTelegramLink!=="function") return;
    try { tg.openTelegramLink(event.currentTarget.href);event.preventDefault(); } catch { /* fallback link */ }
  });

  function openRequest(title,lot=null,button=null) {
    wipeDraft();
    for (const option of list.querySelectorAll(".market-lot")) option.setAttribute("aria-pressed",String(option===button));
    selection={lot,title};
    field("marketSelection").textContent=lot?title+" · № "+lot.id:"Подбор на Fragment";
    field("marketPreferences").hidden=Boolean(lot);
    wantedField.value=lot?"":title;detailsField.value="";
    form.hidden=false;
    form.scrollIntoView({block:"nearest"});
    if (lot) recipientField.focus({preventScroll:true});
    else if (!title) wantedField.focus({preventScroll:true});
  }
  field("marketPickFlame").addEventListener("click",()=>openRequest("Chill Flame"));
  field("marketPickAny").addEventListener("click",()=>openRequest(""));
  function price(row) {if(Number.isSafeInteger(row.estimateUzs)&&row.estimateUzs>0&&row.estimateUzs<=100000000)return row.estimateUzs;return Number.isSafeInteger(row.stars)&&row.stars>0&&row.stars<=1000000?row.stars:null;}
  function labelValue(x) {return typeof x==="string"?x.trim().slice(0,48):"";}
  function renderLots() {
    list.replaceChildren();
    const current=visibleLots();
    let matches=current.filter(({row})=>Object.entries(facets).every(([key,select])=>!select.value||select.value===labelValue(row[key])));
    if (sort.value!=="default") matches.sort((a,b)=>{
      const x=price(a.row),y=price(b.row);
      return x===null?(y===null?0:1):y===null?-1:sort.value==="asc"?x-y:y-x;
    });
    for (const {row,lot} of matches) display(row,lot);
    if(selection?.lot&&!current.some(item=>item.lot.url===selection.lot.url)){selection=null;form.hidden=true;wipeDraft();}
    const status=field("marketCatalogStatus");
    status.textContent=matches.length?"Лоты и цены уточняются перед оплатой.":
      current.length?"По этим фильтрам ничего нет. Измени фильтры или запроси подбор.":
      "Подтверждённых лотов пока нет. Можно запросить подбор без оплаты.";
  }
  for (const select of [sort,...Object.values(facets)]) select.addEventListener("change",renderLots);
  function display(row, lot) {
    const title=String(row.title ?? "").trim();
    if (!title || title.length>56) return;
    const button=node("button","market-lot");button.type="button";
    button.setAttribute("aria-label",title+", проверить наличие");
    button.setAttribute("aria-pressed",String(selection?.lot?.url===lot.url));
    const art=node("span","market-lot-art");art.setAttribute("aria-hidden","true");
    const noArt=()=>node("small","market-noart","Фото недоступно");
    const slug=lot.url.match(/^https:\/\/fragment\.com\/gift\/([a-z0-9]+-[0-9]+)$/i)?.[1];
    const src=localImage(row.image)||(row.fragment && slug ? "https://nft.fragment.com/gift/"+slug+".medium.jpg" : "");
    if (src) {
      const img=node("img");img.alt="";img.loading="lazy";img.referrerPolicy="no-referrer";img.src=src;
      img.addEventListener("error",()=>img.replaceWith(noArt()));
      art.replaceChildren(img);
    } else art.append(noArt());
    const content=node("span","market-lot-copy");
    content.append(node("strong","",title));
    content.append(node("small","market-lot-id","№ "+lot.id));
    if (row.fragment && price(row)!==null && Number.isSafeInteger(row.estimateRub) && row.estimateRub>0) {
      const prefix="Ориентир: ";
      const money=node("small","market-lot-price",prefix+(window.StarsDisplay?.formatPrice(row.estimateUzs,row.estimateRub) ?? row.estimateUzs+" сум"));
      money.dataset.priceUzs=row.estimateUzs;money.dataset.priceRub=row.estimateRub;money.dataset.pricePrefix=prefix;
      content.append(money);
    } else if (price(row)!==null) {
      content.append(node("small","",new Intl.NumberFormat("ru").format(row.stars)+" ⭐ · ориентир"));
    } else content.append(node("small","","Цена по запросу"));
    content.append(node("small","","Проверить наличие"));
    button.append(art,content);
    button.addEventListener("click",()=>openRequest(title,lot,button));
    list.append(button);
  }

  async function load() {
    if (loading || Date.now()-loadedAt<300000) return;
    loading=true;
    const status=field("marketCatalogStatus");
    status.textContent="Загружаю витрину…";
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
      for (const [key,select] of Object.entries(facets)) {
        const old=select.value;
        while (select.options.length>1) select.remove(1);
        for (const value of [...new Set(visibleLots().map(({row})=>labelValue(row[key])).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ru"))) {
          const option=node("option","",value);option.value=value;select.append(option);
        }
        if ([...select.options].some(option=>option.value===old))select.value=old;
        select.disabled=select.options.length===1;
      }
      filters.hidden=!visibleLots().length;
      renderLots();
      loadedAt=Date.now();
    } catch {
      renderLots();
      status.textContent="Каталог не загрузился. Заявку на подбор всё равно можно оставить.";
    } finally { loading=false; }
  }
  field("shopTabNFT")?.addEventListener("click",load);
  setInterval(()=>{if(!document.hidden&&!shelf?.classList.contains("hidden"))void load();},300000);
})();
