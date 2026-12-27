/* Read-only gallery. All names are public collection/model references; no cart or checkout. */
(() => {
  "use strict";
  const host=document.getElementById("giftCollections");
  const source=window.S27GiftCollections;
  if(!host||!document.getElementById("s27Store")||!Array.isArray(source))return;
  const rows=source.filter(r=>typeof r.name==="string"&&Array.isArray(r.models)&&r.models.length);
  const api="https://api.changes.tg", cdn="https://cdn.changes.tg/gifts", github="https://cdn.jsdelivr.net/gh/ssamy2/TelegramGiftsAssests@main";
  const enc=s=>encodeURIComponent(s).replace(/'/g,"%27");
  const raw="https://raw.githubusercontent.com/ssamy2/TelegramGiftsAssests/main";
  const slug=s=>s.toLowerCase().replace(/['’]/g,"").replace(/[^a-z0-9 -]/g,"").trim().replace(/ +/g,"_");
  const alias={"Santa Hat":"шапка санты","Holiday Drink":"горячий напиток какао","Party Sparkler":"бенгальский огонь","Candy Cane":"леденец трость","Xmas Stocking":"рождественский носок","Ginger Cookie":"пряник","Jingle Bells":"колокольчики","Cookie Heart":"сердце печенье","Winter Wreath":"венок","Snow Globe":"снежный шар","Snow Mittens":"варежки","Sleigh Bell":"бубенчик","Hanging Star":"звезда","Liberty Figure":"статуя свободы","Creamy Bowl":"мороженое","Toy Bear":"медведь мишка","Plush Pepe":"пепе","Money Pot":"копилка","Pretty Posy":"букет","Scared Cat":"кот кошка"};
  const words={ru:{title:"Коллекции",search:"Найти подарок",more:"Показать ещё",back:"← Все подарки",empty:"Подарки не найдены",models:"Модели",missing:"Нет изображения",note:"Модели для просмотра. Наличие и цены не подтверждены.",credit:"Изображения и данные: @GiftChanges и TelegramGiftsAssests",found:"Найдено",collection:"коллекций",variant:"вариантов",all:"Все коллекции"},uz:{title:"Kolleksiyalar",search:"Sovg‘ani topish",more:"Yana ko‘rsatish",back:"← Barcha sovg‘alar",empty:"Sovg‘alar topilmadi",models:"Modellar",missing:"Rasm mavjud emas",note:"Modellar ko‘rish uchun. Mavjudligi va narxi tasdiqlanmagan.",credit:"Rasmlar va ma’lumotlar: @GiftChanges va TelegramGiftsAssests",found:"Topildi",collection:"kolleksiya",variant:"variant",all:"Barcha kolleksiyalar"}};
  const lang=()=>document.documentElement.lang==="uz"?"uz":"ru", t=k=>words[lang()][k];
  const count=n=>lang()==="uz"?n+" variant":n+" "+(n%100>=11&&n%100<=14?"вариантов":n%10===1?"вариант":n%10>=2&&n%10<=4?"варианта":"вариантов");
  const node=(tag,cls,label)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(label!==undefined)e.textContent=label;return e;};
  const button=(cls,label)=>{const e=node("button",cls,label);e.type="button";e.dataset.giftBrowse="1";return e;};
  const art=(row,model)=>{const wrap=node("div","gc-art");const img=node("img");img.alt="";img.loading="lazy";img.decoding="async";img.referrerPolicy="no-referrer";
    const orig=api+"/original/"+enc(row.name)+".png?size=256";
    const path=model!==undefined&&row.asset?"/models/"+row.asset+"/"+slug(model)+".webp":row.asset?"/webp/by_name/"+row.asset+".webp":"";
    const variants=model!==undefined?[path?github+path:"",path?raw+path:"",cdn+"/models/"+enc(row.name)+"/png/"+enc(model)+".png",api+"/model/"+enc(row.name)+"/"+enc(model)+".png?size=256"]:[path?github+path:"",path?raw+path:"",orig,cdn+"/models/"+enc(row.name)+"/png/"+enc(row.models[0])+".png",api+"/model/"+enc(row.name)+"/"+enc(row.models[0])+".png?size=256"];
    const urls=variants.filter(Boolean);let index=0;
    img.addEventListener("error",()=>{index+=1;if(index<urls.length)img.src=urls[index];else{img.remove();wrap.classList.add("gc-art-missing");wrap.append(node("small","",t("missing")));}});
    wrap.append(img);img.src=urls[0];return wrap;};
  let query="",shown=24,selected=null,scrollBack=0;
  const head=node("div","gc-head"), title=node("h2","gc-title"), info=node("p","gc-meta");
  const search=node("input","gc-search");search.type="search";search.autocomplete="off";search.setAttribute("aria-label",t("search"));
  const grid=node("div","gc-grid");const more=button("gc-more",t("more"));
  const note=node("p","gc-note",t("note"));const credit=node("p","gc-credit",t("credit"));
  head.append(title,info);host.append(head,search,grid,more,note,credit);
  const norm=s=>s.toLowerCase().replace(/ё/g,"е").replace(/['’]/g,"");
  const filtered=()=>{const q=norm(query.trim());return q?rows.filter(r=>norm(r.name+" "+(alias[r.name]||"")).includes(q)):rows;};
  const replaceCards=()=>{grid.replaceChildren();let visible=filtered();
    if(!visible.length){grid.append(node("p","gc-empty",t("empty")));more.hidden=true;return;}
    for(const row of visible.slice(0,shown)){const card=button("gc-card");card.dataset.giftCollection=row.name;card.setAttribute("aria-label",row.name+", "+count(row.models.length));card.append(art(row),node("strong","gc-name",row.name),node("span","gc-badge",count(row.models.length)));card.addEventListener("click",()=>open(row));grid.append(card);}
    more.hidden=shown>=visible.length;};
  function showCollections(restore=false){selected=null;head.replaceChildren(title,info);title.textContent=t("title");info.textContent=(query?t("found")+": "+filtered().length:rows.length+" "+t("collection"))+" · "+rows.reduce((n,r)=>n+r.models.length,0)+" "+t("variant");search.hidden=false;search.placeholder=t("search");search.setAttribute("aria-label",t("search"));search.value=query;more.textContent=t("more");grid.classList.remove("gc-variants");note.textContent=t("note");credit.textContent=t("credit");replaceCards();if(restore)requestAnimationFrame(()=>window.scrollTo({top:scrollBack,behavior:"instant"}));}
  function open(row){scrollBack=window.scrollY;selected=row;const back=button("gc-back",t("back"));back.addEventListener("click",()=>showCollections(true));title.textContent=row.name;info.textContent=count(row.models.length);head.replaceChildren(back,title,info);search.hidden=true;more.hidden=true;grid.replaceChildren();grid.classList.add("gc-variants");
    for(const model of row.models){const card=node("article","gc-card gc-model");card.setAttribute("aria-label",model);card.append(art(row,model),node("strong","gc-name",model),node("span","gc-model-label",t("models")));grid.append(card);}
    note.textContent=t("note");credit.textContent=t("credit");host.scrollIntoView({block:"start",behavior:"instant"});}
  search.addEventListener("input",()=>{query=search.value;shown=24;showCollections();});
  more.addEventListener("click",()=>{shown+=24;replaceCards();});
  document.getElementById("amberLanguage")?.addEventListener("change",()=>setTimeout(()=>{if(selected)open(selected);else showCollections();},0));
  showCollections();
})();
