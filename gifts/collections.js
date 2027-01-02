/* Fragment listing snapshot and inquiry gallery. No payment, checkout, or automatic sending. */
(() => {
  "use strict";
  const host=document.getElementById("giftCollections");
  const source=window.S27GiftCollections;
  if(!host||!document.getElementById("s27Store")||!Array.isArray(source))return;
  const snapshot=window.S27FragmentLots;
  if(!snapshot||!snapshot.byCollection)return;
  const collectionSlug=s=>s.toLowerCase().replace(/[^a-z0-9]/g,"");
  const rows=source.filter(r=>typeof r.name==="string"&&Array.isArray(r.models)&&r.models.length).map(r=>({...r,slug:collectionSlug(r.name)}));
  const reference=new Map();
  const snapshotListings=r=>{const group=snapshot.byCollection[r.slug],seen=new Set();return (group?.lots||[]).filter(l=>{if(!Array.isArray(l)||!/^[1-9][0-9]*$/.test(l[0])||!Number.isSafeInteger(l[1])||l[1]<=0||typeof l[3]!=="string"||!l[3].trim())return false;const key=l[3].normalize("NFKC").trim().toLowerCase();if(seen.has(key))return false;seen.add(key);return true;}).map(l=>({slug:r.slug+"-"+l[0],number:l[0],uzs:l[1],model:l[3],backdrop:l[4],symbol:l[5],checkedAt:group.checkedAt}));};
  const listings=row=>{
    const byId=new Map(snapshotListings(row).map(l=>[l.slug,l]));
    for(const item of reference.get(row.slug)||[]){
      const snapshotLot=byId.get(item.slug);
      // The currently displayed price has priority. Neither source is a payment quote.
      byId.set(item.slug,snapshotLot?{...item,...snapshotLot,referenceUzs:item.uzs}:item);
    }
    return [...byId.values()].sort((a,b)=>a.uzs-b.uzs);
  };
  const money=(lot,prefix="")=>prefix+(window.StarsDisplay?.formatPrice(lot.uzs)||new Intl.NumberFormat("ru-RU").format(lot.uzs)+" сум");
  const api="https://api.changes.tg", cdn="https://cdn.changes.tg/gifts", github="https://cdn.jsdelivr.net/gh/ssamy2/TelegramGiftsAssests@main";
  const enc=s=>encodeURIComponent(s).replace(/'/g,"%27");
  const raw="https://raw.githubusercontent.com/ssamy2/TelegramGiftsAssests/main";
  const slug=s=>s.toLowerCase().replace(/['’]/g,"").replace(/[^a-z0-9 -]/g,"").trim().replace(/ +/g,"_");
  const alias={"Santa Hat":"шапка санты","Holiday Drink":"горячий напиток какао","Party Sparkler":"бенгальский огонь","Candy Cane":"леденец трость","Xmas Stocking":"рождественский носок","Ginger Cookie":"пряник","Jingle Bells":"колокольчики","Cookie Heart":"сердце печенье","Winter Wreath":"венок","Snow Globe":"снежный шар","Snow Mittens":"варежки","Sleigh Bell":"бубенчик","Hanging Star":"звезда","Liberty Figure":"статуя свободы","Creamy Bowl":"мороженое","Toy Bear":"медведь мишка","Plush Pepe":"пепе","Money Pot":"копилка","Pretty Posy":"букет","Scared Cat":"кот кошка"};
  const words={ru:{title:"Коллекции",search:"Найти подарок",more:"Показать ещё",back:"← Все подарки",empty:"Подарки не найдены",models:"Модели",missing:"Нет изображения",note:"Модели для просмотра. Наличие и цены не подтверждены.",credit:"Изображения и данные: @GiftChanges и TelegramGiftsAssests",found:"Найдено",collection:"коллекций",variant:"вариантов",all:"Все коллекции"},uz:{title:"Kolleksiyalar",search:"Sovg‘ani topish",more:"Yana ko‘rsatish",back:"← Barcha sovg‘alar",empty:"Sovg‘alar topilmadi",models:"Modellar",missing:"Rasm mavjud emas",note:"Modellar ko‘rish uchun. Mavjudligi va narxi tasdiqlanmagan.",credit:"Rasmlar va ma’lumotlar: @GiftChanges va TelegramGiftsAssests",found:"Topildi",collection:"kolleksiya",variant:"variant",all:"Barcha kolleksiyalar"}};
  const lang=()=>document.documentElement.lang==="uz"?"uz":"ru", t=k=>words[lang()][k];
  const count=n=>lang()==="uz"?n+" lot":n+" "+(n%100>=11&&n%100<=14?"лотов":n%10===1?"лот":n%10>=2&&n%10<=4?"лота":"лотов");
  const node=(tag,cls,label)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(label!==undefined)e.textContent=label;return e;};
  const button=(cls,label)=>{const e=node("button",cls,label);e.type="button";e.dataset.giftBrowse="1";return e;};
  const art=(row,model)=>{const wrap=node("div","gc-art");const img=node("img");img.alt="";img.loading="lazy";img.decoding="async";img.referrerPolicy="no-referrer";
    const orig=api+"/original/"+enc(row.name)+".png?size=256";
    const path=model!==undefined&&row.asset?"/models/"+row.asset+"/"+slug(model)+".webp":row.asset?"/webp/by_name/"+row.asset+".webp":"";
    const variants=model!==undefined?[path?github+path:"",path?raw+path:"",cdn+"/models/"+enc(row.name)+"/png/"+enc(model)+".png",api+"/model/"+enc(row.name)+"/"+enc(model)+".png?size=256"]:[path?github+path:"",path?raw+path:"",orig,cdn+"/models/"+enc(row.name)+"/png/"+enc(row.models[0])+".png",api+"/model/"+enc(row.name)+"/"+enc(row.models[0])+".png?size=256"];
    const urls=variants.filter(Boolean);let index=0;
    img.addEventListener("error",()=>{index+=1;if(index<urls.length)img.src=urls[index];else{img.remove();wrap.classList.add("gc-art-missing");wrap.append(node("small","",t("missing")));}});
    wrap.append(img);img.src=urls[0];return wrap;};
  const tr=(r,u)=>lang()==="uz"?u:r;
  const priceNode=(lot,cls,prefix="")=>{const e=node("span",cls,money(lot,prefix));e.dataset.priceUzs=String(lot.uzs);e.dataset.pricePrefix=prefix;return e;};
  const dated=iso=>{const x=new Date(iso);return Number.isFinite(x.getTime())?new Intl.DateTimeFormat(lang()==="uz"?"uz-UZ":"ru-RU",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit",timeZone:"Asia/Tashkent"}).format(x):"—";};
  const description=()=>tr("Цены ориентировочные по котировкам Fragment. Наличие уточняется перед покупкой.","Narxlar Fragment kotirovkalari asosida taxminiy. Mavjudligi xariddan oldin tekshiriladi.");
  const creditText=()=>tr("Лоты: Fragment. Изображения коллекций: @GiftChanges и TelegramGiftsAssests.","Lotlar: Fragment. Kolleksiya rasmlari: @GiftChanges va TelegramGiftsAssests.");
  const seeds=window.S27FragmentMetadata||{}, metadataCache=new Map();
  function validMetadata(m){if(!m||typeof m.image!=="string"||!["model","backdrop","symbol"].every(k=>typeof m[k]==="string"&&m[k].length>0&&m[k].length<100))return false;
    try{const u=new URL(m.image);return u.protocol==="https:"&&/^cdn[0-9]*\.telesco\.pe$/.test(u.hostname)&&u.pathname.startsWith("/file/")&&!u.username&&!u.password;}catch{return false;}}
  function getMetadata(lot){const seed=seeds[lot.slug];if(validMetadata(seed))return Promise.resolve(seed);if(metadataCache.has(lot.slug))return metadataCache.get(lot.slug);
    const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),65000);
    const p=fetch("https://starsshopbot27.onrender.com/api/gifts/metadata?slug="+encodeURIComponent(lot.slug),{credentials:"omit",signal:ac.signal,referrerPolicy:"no-referrer"}).then(r=>{if(!r.ok)throw Error();return r.json();}).then(m=>validMetadata(m)?m:null).catch(()=>null).finally(()=>clearTimeout(timer));metadataCache.set(lot.slug,p);return p;}
  const imgFor=lot=>{const wrap=node("div","gc-nft-art gc-image-loading"),img=node("img");img.alt="";img.loading="lazy";img.decoding="async";img.referrerPolicy="no-referrer";
    const original=["https://nft.fragment.com/gift/"+lot.slug+".medium.jpg","https://nft.fragment.com/gift/"+lot.slug+".webp"];let urls=[],i=0;
    const missing=()=>{img.remove();wrap.classList.remove("gc-image-loading");wrap.classList.add("gc-art-missing");wrap.append(node("small","",t("missing")));};
    img.addEventListener("load",()=>wrap.classList.remove("gc-image-loading"));
    img.addEventListener("error",()=>{if(++i<urls.length)img.src=urls[i];else missing();});
    wrap.append(img);
    getMetadata(lot).then(m=>{urls=[m?.image,...original].filter(Boolean);img.src=urls[0];}).catch(()=>{urls=original;img.src=urls[0];});
    return wrap;};
  // The optional public market snapshot is independent of actual cart pricing.
  // Values must retain their source, currency, metric and timestamp.
  const comparison=()=>window.S27GiftMarketComparison||{};
  const checked=iso=>typeof iso==="string"&&Number.isFinite(Date.parse(iso))&&Date.parse(iso)<=Date.now()+60000;
  const fresh=iso=>checked(iso)&&Date.now()-Date.parse(iso)<4*60*60*1000;
  const orderable=lot=>fresh(lot.checkedAt)&&!(snapshot.refresh?.status==="unavailable"&&checked(snapshot.refresh.attemptedAt)&&Date.parse(snapshot.refresh.attemptedAt)>=Date.parse(lot.checkedAt));
  const rarity=(row,lot)=>{
    if(!lot)return null;
    const group=comparison().rarityByCollection?.[row.slug];
    if(!group||!checked(group.checkedAt)||!group.sourceUrl)return null;
    try{const url=new URL(group.sourceUrl);if(url.protocol!=="https:"||url.username||url.password)return null;}catch{return null;}
    const value=group.models?.[lot.model];
    return typeof value==="number"&&Number.isFinite(value)&&value>0&&value<=100?value:null;
  };
  const rarityText=value=>new Intl.NumberFormat(lang()==="uz"?"uz-UZ":"ru-RU",{maximumFractionDigits:3}).format(value)+"%";
  const marketBox=(row,lots)=>{
    const box=node("section","gc-market-compare");
    box.append(node("strong","gc-market-title",tr("Цены на рынке","Bozor narxlari")));
    const matrix=node("div","gc-market-values");
    const own=node("div","gc-market-value");
    own.append(node("small","",tr("Магазин · от","Do‘kon · dan")));
    if(lots.length){
      const lowest=lots.reduce((a,b)=>a.uzs<=b.uzs?a:b);
      own.append(priceNode(lowest,"gc-market-price"),node("small","",tr("Fragment · ","Fragment · ")+dated(lowest.checkedAt)+(orderable(lowest)?"":tr(" · Архив"," · Arxiv"))));
    }else own.append(node("b","",tr("Нет данных","Ma’lumot yo‘q")));
    const market=node("div","gc-market-value");
    market.append(node("small","",tr("Telegram · от","Telegram · dan")));
    const record=comparison().byCollection?.[row.slug];
    let valid=false;
    if(record&&checked(record.checkedAt)&&typeof record.telegramFloorGram==="number"&&Number.isFinite(record.telegramFloorGram)&&record.telegramFloorGram>0){
      try{
        const u=new URL(record.sourceUrl);
        if(u.protocol==="https:"&&!u.username&&!u.password){
          valid=true;
          market.append(node("b","gc-market-price",new Intl.NumberFormat(lang()==="uz"?"uz-UZ":"ru-RU",{maximumFractionDigits:4}).format(record.telegramFloorGram)+" GRAM"));
          const rate=comparison().conversion;
          if(rate&&checked(rate.checkedAt)&&Number.isFinite(rate.uzsPerGram)&&rate.uzsPerGram>0){
            market.append(node("small","", "≈ "+new Intl.NumberFormat(lang()==="uz"?"uz-UZ":"ru-RU",{maximumFractionDigits:0}).format(record.telegramFloorGram*rate.uzsPerGram)+tr(" сум"," so‘m")));
            market.append(node("small","",tr("Курс Binance / ЦБ · ","Binance / MB kursi · ")+dated(rate.checkedAt)));
          }
          market.append(node("small","",u.hostname+" · "+dated(record.checkedAt)+(fresh(record.checkedAt)?"":tr(" · Архив"," · Arxiv"))));
        }
      }catch{}
    }
    if(!valid)market.append(node("b","",tr("Нет данных","Ma’lumot yo‘q")));
    matrix.append(own,market);box.append(matrix);
    box.append(node("small","gc-market-caption",tr("Минимумы всей коллекции, разные лоты и валюты. Не цена этого экземпляра.","Butun kolleksiya minimumlari, turli lot va valyutalar. Bu nusxaning narxi emas.")));
    return box;
  };
  let query="",shown=24,selected=null,scrollBack=0,sort="default";
  const traits={model:"",backdrop:"",symbol:"",number:""};
  const traitLabels=()=>({model:tr("Модель","Model"),backdrop:tr("Фон","Fon"),symbol:tr("Узор","Naqsh"),number:tr("Номер","Raqam")});
  const traitActive=()=>Object.values(traits).some(v=>v.trim());
  const matchLot=lot=>Object.entries(traits).every(([k,v])=>!v.trim()||(k==="number"?String(lot.number).includes(v.trim().replace(/^#\s*/,"")):norm(String(lot[k]||"")).includes(norm(v.trim()))));
  const filteredLots=row=>listings(row).filter(matchLot);
  const sortLots=(row,lots)=>{
    const result=[...lots];
    if(sort==="price-desc")result.sort((a,b)=>b.uzs-a.uzs);
    else if(sort==="rarity")result.sort((a,b)=>(rarity(row,a)??Infinity)-(rarity(row,b)??Infinity)||a.uzs-b.uzs);
    else result.sort((a,b)=>a.uzs-b.uzs);
    return result;
  };
  const head=node("div","gc-head"), title=node("h2","gc-title"), info=node("p","gc-meta");
  const search=node("input","gc-search");search.type="search";search.autocomplete="off";search.setAttribute("aria-label",t("search"));
  const controls=node("section","gc-filters");
  const filterPanel=node("details","gc-filter-panel");
  const filterSummary=node("summary","gc-filter-summary");
  const filterFields=node("div","gc-filter-fields");
  const filterInputs={};
  for(const key of Object.keys(traits)){
    const label=node("label","gc-filter-field");
    const caption=node("span","");
    const input=node("input","gc-filter-input");input.type="search";input.autocomplete="off";input.maxLength=90;
    if(key==="number"){input.inputMode="numeric";input.maxLength=20;}
    input.dataset.giftFilter=key;filterInputs[key]={caption,input};
    input.addEventListener("input",()=>{traits[key]=input.value;shown=24;updateControls();selected?renderLots(selected):showCollections();});
    label.append(caption,input);filterFields.append(label);
  }
  const reset=button("gc-filter-reset","");reset.addEventListener("click",()=>{for(const [key,{input}] of Object.entries(filterInputs)){traits[key]="";input.value="";}sort="default";shown=24;updateControls();selected?renderLots(selected):showCollections();});
  filterFields.append(reset);filterPanel.append(filterSummary,filterFields);
  const sortSelect=node("select","gc-sort");
  sortSelect.setAttribute("aria-label",tr("Сортировка","Saralash"));
  sortSelect.addEventListener("change",()=>{sort=sortSelect.value;selected?renderLots(selected):showCollections();});
  controls.append(filterPanel,sortSelect);
  const compareHost=node("div","gc-market-host");compareHost.hidden=true;
  function updateControls(){
    const active=Object.values(traits).filter(v=>v.trim()).length;
    filterSummary.textContent=tr("Фильтры","Filtrlar")+(active?" · "+active:"");
    for(const [key,{caption,input}] of Object.entries(filterInputs)){caption.textContent=traitLabels()[key];input.placeholder=key==="number"?"#123":tr("Любой","Barchasi");}
    reset.textContent=tr("Сбросить","Tozalash");
    const options=[["default",tr("По умолчанию","Standart")],["price-asc",tr("Цена ↑","Narx ↑")],["price-desc",tr("Цена ↓","Narx ↓")],["rarity",tr("Редкость модели","Model noyobligi")]];
    sortSelect.replaceChildren(...options.map(([value,label])=>{const option=node("option","",label);option.value=value;return option;}));sortSelect.value=sort;
    sortSelect.setAttribute("aria-label",tr("Сортировка","Saralash"));
  }
  const grid=node("div","gc-grid"), more=button("gc-more",t("more"));
  const note=node("p","gc-note",description()), credit=node("p","gc-credit",creditText());
  const dialog=node("dialog","gc-detail");dialog.setAttribute("aria-label",tr("Информация о лоте","Lot haqida ma’lumot"));
  host.append(head,search,controls,compareHost,grid,more,note,credit,dialog);
  const norm=s=>s.toLowerCase().replace(/ё/g,"е").replace(/['’]/g,"");
  const filtered=()=>{const q=norm(query.trim());const visible=rows.filter(r=>(!q||norm(r.name+" "+(alias[r.name]||"")).includes(q))&&(!traitActive()||filteredLots(r).length));
    if(sort==="default")return visible;
    const metric=row=>{const ll=filteredLots(row);return sort==="rarity"?Math.min(...ll.map(l=>rarity(row,l)??Infinity)):ll.length?Math.min(...ll.map(l=>l.uzs)):Infinity;};
    return visible.sort((a,b)=>{const x=metric(a),y=metric(b);if(x===y)return a.name.localeCompare(b.name);if(!Number.isFinite(x))return 1;if(!Number.isFinite(y))return -1;return sort==="price-desc"?y-x:x-y;});
  };
  let lotTotal=rows.reduce((n,r)=>n+listings(r).length,0);
  const replaceCards=()=>{grid.replaceChildren();let visible=filtered();
    if(!visible.length){grid.append(node("p","gc-empty",t("empty")));more.hidden=true;return;}
    for(const row of visible.slice(0,shown)){const lots=filteredLots(row),card=button("gc-card");card.dataset.giftCollection=row.name;card.setAttribute("aria-label",row.name+", "+count(lots.length));card.append(art(row),node("strong","gc-name",row.name));
      if(lots.length){card.append(priceNode(lots[0],"gc-badge",tr("от ","dan ")),node("span","gc-model-label",count(lots.length)));}else{card.append(node("span","gc-model-label",tr("Нет лотов","Lotlar yo‘q")));}
      card.addEventListener("click",()=>open(row));grid.append(card);}
    more.hidden=shown>=visible.length;};
  function showCollections(restore=false){selected=null;compareHost.hidden=true;updateControls();head.replaceChildren(title,info);title.textContent=t("title");info.textContent=(query||traitActive()?t("found")+": "+filtered().length:rows.length+" "+t("collection"))+" · "+count(query||traitActive()?filtered().reduce((n,r)=>n+filteredLots(r).length,0):lotTotal);search.hidden=false;search.placeholder=t("search");search.setAttribute("aria-label",t("search"));search.value=query;more.textContent=t("more");grid.classList.remove("gc-variants");note.textContent=description()+" "+tr("Обновлено: ","Yangilangan: ")+dated(snapshot.checkedAt)+(fresh(snapshot.checkedAt)?"":tr(" · Архивная витрина"," · Arxiv vitrinası"));credit.textContent=creditText();replaceCards();if(restore)requestAnimationFrame(()=>window.scrollTo({top:scrollBack,behavior:"instant"}));}
  function open(row){
    scrollBack=window.scrollY;selected=row;const back=button("gc-back",t("back"));back.addEventListener("click",()=>showCollections(true));
    title.textContent=row.name;head.replaceChildren(back,title,info);search.hidden=true;more.hidden=true;grid.classList.add("gc-variants");updateControls();renderLots(row);
    host.scrollIntoView({block:"start",behavior:"instant"});
  }
  function renderLots(row){
    const all=listings(row),lots=sortLots(row,filteredLots(row));info.textContent=count(lots.length)+" · Fragment";
    compareHost.hidden=false;compareHost.replaceChildren(marketBox(row,all));grid.replaceChildren();
    if(!lots.length)grid.append(node("p","gc-empty",tr("По этим фильтрам лотов нет.","Bu filtrlarga mos lotlar yo‘q.")));
    for(const lot of lots){
      const card=button("gc-card gc-model gc-lot");card.setAttribute("aria-label",row.name+" "+lot.model+" №"+lot.number+", "+money(lot));
      card.append(imgFor(lot),node("strong","gc-name",lot.model),node("small","gc-lot-id","#"+lot.number),priceNode(lot,"gc-badge"));
      const r=rarity(row,lot);
      if(r!==null)card.append(node("small","gc-rarity",tr("Модель ","Model ")+rarityText(r)));
      else if(sort==="rarity")card.append(node("small","gc-rarity",tr("Редкость —","Noyoblik —")));
      if(!orderable(lot))card.append(node("small","gc-archived",tr("Архив","Arxiv")));
      card.addEventListener("click",()=>detail(row,lot));grid.append(card);
    }
    note.textContent=description()+(all.length?" "+tr("Проверено: ","Tekshirildi: ")+dated(all[0].checkedAt)+(fresh(all[0].checkedAt)?"":tr(" · Архив"," · Arxiv")):"");
    credit.textContent=creditText();
  }
  let detailSeq=0;
  // The storefront and the server deploy separately: offer buying only once the server can take the order.
  let canBuy=false;
  fetch("https://starsshopbot27.onrender.com/api/cart/features",{credentials:"omit",cache:"no-store"}).then(r=>r.ok?r.json():null).then(f=>{canBuy=f?.gifts===true;}).catch(()=>{});
  function detail(row,lot){
    const seq=++detailSeq;dialog.replaceChildren();const close=button("gc-detail-close","×");close.setAttribute("aria-label",tr("Закрыть","Yopish"));close.addEventListener("click",()=>dialog.close());
    const heading=node("h2","gc-detail-title",row.name+" #"+lot.number),picture=imgFor(lot),price=priceNode(lot,"gc-detail-price"),stamp=node("p","gc-detail-stamp",tr("Ориентир от ","Taxminiy narx: ")+dated(lot.checkedAt));
    if(lot.referenceUzs&&lot.referenceUzs!==lot.uzs){
      stamp.textContent+=tr(" · Оценка в каталоге "," · Katalogdagi baho ")+money({uzs:lot.referenceUzs})+
        tr(". Уточните цену и наличие.",". Narx va mavjudligini aniqlang.");
    }
    const attrs=node("div","gc-attrs");
    const renderAttrs=m=>{attrs.replaceChildren();for(const [key,label] of [["model",tr("Модель","Model")],["backdrop",tr("Фон","Fon")],["symbol",tr("Узор","Naqsh")]]){const line=node("div","gc-attr");line.append(node("span","",label),node("strong","",typeof m[key]==="string"&&m[key]?m[key]:"—"));attrs.append(line);}const verifiedRarity=rarity(row,m);if(verifiedRarity!==null){const ref=comparison().rarityByCollection[row.slug];let site="";try{site=new URL(ref.repoModels?.includes(m.model)?ref.additionalSourceUrl:ref.sourceUrl).hostname+" · ";}catch{}attrs.append(node("small","gc-rarity",tr("Редкость модели: ","Model noyobligi: ")+rarityText(verifiedRarity)+" · "+site+dated(ref.checkedAt)));}};renderAttrs(lot);
    const giftName=row.name+" #"+lot.number;
    const buy=button("gc-contact gc-buy","");
    const paintBuy=added=>{buy.textContent=added?tr("В корзине ✓","Savatda ✓"):tr("В корзину · ","Savatga · ")+money(lot);buy.disabled=added;};
    paintBuy(window.S27Cart?.hasGift(giftName));
    buy.addEventListener("click",()=>{if(canBuy&&orderable(lot)&&window.S27Cart?.addGift(giftName,lot.uzs))paintBuy(true);});
    const hint=node("p","gc-detail-stamp",tr("Оплата с баланса в корзине. Если лот уже продан, деньги вернутся на баланс.","To‘lov savatdagi balansdan. Lot sotilgan bo‘lsa, pul balansga qaytadi."));
    if(!orderable(lot))hint.textContent=tr("Архивный лот: заказ доступен после свежей проверки наличия.","Arxiv loti: yangi mavjudlik tekshiruvidan keyin buyurtma qilish mumkin.");
    else if(!canBuy)hint.textContent=tr("Покупка временно недоступна.","Xarid vaqtincha mavjud emas.");
    if(!orderable(lot))stamp.textContent+=tr(" · Архивная оценка, наличие не подтверждено."," · Arxivdagi baho, mavjudligi tasdiqlanmagan.");
    dialog.append(close,heading,picture,price,stamp,attrs,marketBox(row,listings(row)),...(canBuy&&orderable(lot)?[buy]:[]),hint);if(!dialog.open)dialog.showModal();
    getMetadata(lot).then(m=>{if(seq===detailSeq&&dialog.open&&m)renderAttrs(m);});
  }
  search.addEventListener("input",()=>{query=search.value;shown=24;showCollections();});
  more.addEventListener("click",()=>{shown+=24;replaceCards();});
  document.getElementById("amberLanguage")?.addEventListener("change",()=>setTimeout(()=>{if(selected)open(selected);else showCollections();},0));
  showCollections();
  fetch("./gifts/catalog.json",{credentials:"omit",cache:"no-cache"}).then(r=>r.ok?r.json():null).then(data=>{
    if(!Array.isArray(data?.lots))return;
    for(const item of data.lots){
      const ref=/^https:\/\/fragment\.com\/gift\/([a-z0-9]+)-([1-9][0-9]*)$/.exec(item?.url);
      if(!ref||!Number.isSafeInteger(item.estimateUzs)||item.estimateUzs<=0||
         typeof item.title!=="string"||collectionSlug(item.title)!==ref[1]||typeof item.model!=="string")continue;
      const group=reference.get(ref[1])||[];
      group.push({slug:ref[1]+"-"+ref[2],number:ref[2],uzs:item.estimateUzs,model:item.model,
        backdrop:item.background,symbol:item.symbol,checkedAt:item.fragment?.checkedAt});
      reference.set(ref[1],group);
    }
    lotTotal=rows.reduce((n,r)=>n+listings(r).length,0);
    if(selected)renderLots(selected);else showCollections();
  }).catch(()=>{ /* The packaged marketplace snapshot remains usable. */ });
})();
