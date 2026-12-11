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
  let selection = null;
  let loaded = false;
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
  recipientField.addEventListener("input",wipeDraft);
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
    const recipient=recipientField.value.trim().replace(/^@/,"");
    if (!/^[a-zA-Z0-9_]{5,32}$/.test(recipient)) {
      showError("Введи Telegram username: от 5 до 32 букв, цифр или знаков подчёркивания.",recipientField);
      return;
    }
    draftText.value="Здравствуйте! Проверьте наличие подарка, возможность передачи и цену в Stars.\nПодарок: " + title + " №" + lot.id + "\nЛот: " + lot.url + "\nПолучатель: @" + recipient;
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

  function display(row, lot) {
    const title=String(row.title ?? "").trim();
    if (!title || title.length>56) return;
    const button=node("button","market-lot");button.type="button";
    button.setAttribute("aria-label",title+", проверить наличие");
    button.setAttribute("aria-pressed","false");
    const art=node("span","market-lot-art","✦");art.setAttribute("aria-hidden","true");
    const src=localImage(row.image);
    if (src) {
      const img=node("img");img.alt="";img.loading="lazy";img.src=src;
      img.addEventListener("error",()=>art.replaceChildren("✦"));
      art.replaceChildren(img);
    }
    const content=node("span","market-lot-copy");
    content.append(node("strong","",title),node("small","","№ " + lot.id));
    if (Number.isSafeInteger(row.stars) && row.stars>0 && row.stars<=1000000) {
      content.append(node("small","",new Intl.NumberFormat("ru").format(row.stars)+" ⭐ · ориентир"));
    } else content.append(node("small","","Цена по запросу"));
    content.append(node("small","","Проверить наличие"));
    button.append(art,content);
    button.addEventListener("click",()=>{
      wipeDraft();
      for (const option of list.querySelectorAll(".market-lot")) option.setAttribute("aria-pressed",String(option===button));
      selection={lot,title};
      field("marketSelection").textContent=title+" · № "+lot.id;
      form.hidden=false;
      form.scrollIntoView({block:"nearest"});
      recipientField.focus({preventScroll:true});
    });
    list.append(button);
  }

  async function load() {
    if (loaded || loading) return;
    loading=true;
    const status=field("marketCatalogStatus");
    status.textContent="Загружаю витрину…";
    try {
      const response=await fetch("./gifts/catalog.json",{cache:"no-cache"});
      if (!response.ok) throw new Error("catalog");
      const catalog=await response.json();
      if (!Array.isArray(catalog?.lots)) throw new Error("catalog");
      const seen=new Set();
      for (const row of catalog.lots.slice(0,60)) {
        if (!row || typeof row!=="object") continue;
        const lot=lotURL(row.url);
        if (!lot || seen.has(lot.url)) continue;
        display(row,lot);seen.add(lot.url);
      }
      status.textContent=list.children.length ? "Лоты и цены уточняются перед оплатой." :
        "Подтверждённых лотов пока нет. Когда они появятся, их можно будет выбрать прямо здесь.";
      loaded=true;
    } catch {
      status.textContent="Каталог не загрузился. Открой вкладку чуть позже.";
    } finally { loading=false; }
  }
  field("shopTabNFT")?.addEventListener("click",load);
})();
