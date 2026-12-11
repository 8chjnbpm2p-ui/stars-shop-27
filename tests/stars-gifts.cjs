const assert=require("node:assert/strict"),path=require("node:path");
const { chromium,devices }=require("playwright");
const root=path.resolve(__dirname,".."),origin="https://stars-test.invalid";
const goods=[{title:"Тест 1",url:"https://t.me/nft/LootBag-6207",stars:900},{title:"Тест 2",url:"https://fragment.com/gift/lootbag-6208?ignored=yes"},{title:"Тест 3",url:"https://t.me/nft/LootBag-6209",stars:1200},{title:"Сторонняя ссылка",url:"https://t.me.example/nft/LootBag-6209"}];
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox"]});
 try {
 for(const width of [320,390,768]){
  const page=await b.newPage({...devices["iPhone 13"],viewport:{width,height:820}});
  const errors=[],outside=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(()=>{window.fakeCopy="";Object.defineProperty(navigator,"clipboard",{value:{writeText(t){window.fakeCopy=t;return Promise.resolve()}}})});
  await page.route("**/*",route=>{
   const rq=route.request(),u=new URL(rq.url());
   if(u.pathname==="/js/telegram-web-app.js")return route.fulfill({body:"",contentType:"application/javascript"});
   if(u.hostname==="i.postimg.cc" && rq.method()==="GET")return route.abort(); // Existing shop artwork, not a market request.
   if(u.origin!==origin||rq.method()!=="GET"){outside.push(rq.method()+" "+u.hostname);return route.abort();}
   if(u.pathname==="/gifts/catalog.json"){
    if(width===768)return route.fulfill({status:503,body:""});
    return route.fulfill({json:{lots:width===390?goods:[]}});
   }
   const allowed={"/":"index.html","/shop-display.js":"shop-display.js","/gifts/market.js":"gifts/market.js","/gifts/market.css":"gifts/market.css"}[u.pathname];
   if(allowed)return route.fulfill({path:path.join(root,allowed)});
   return route.fulfill({status:404,body:""});
  });
  await page.goto(origin+"/");
  await page.locator("#shopTabNFT").tap();
  const shelf=page.locator("#shopNFTCategory");
  await page.locator("#marketCatalogStatus").getByText(/Подтверждённых|Лоты и цены|не загрузился/).waitFor();
  assert.equal(await shelf.isVisible(),true);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(width===390){
   const cards=await shelf.locator(".market-lot").all();assert.equal(cards.length,3);
   const ys=await Promise.all(cards.map(async q=>(await q.boundingBox()).y));assert.equal(new Set(ys).size,1);
   await cards[1].tap();
   assert.equal(await cards[1].getAttribute("aria-pressed"),"true");
   assert.equal(await page.locator("#marketSelection").textContent(),"Тест 2 · № 6208");
   const recipient=page.locator("#marketRecipient");
   const submit=page.getByRole("button",{name:"Подготовить заявку"});
   await recipient.fill("@@@test");await submit.tap();
   assert.equal(await page.locator("#marketError").isVisible(),true);
   assert.equal(await page.locator("#marketDraft").isVisible(),false);
   await recipient.fill("@example_user");await submit.tap();
   const draft=page.locator("#marketDraftText");assert.equal(await draft.isVisible(),true);
   assert.match(await draft.inputValue(),/Лот: https:\/\/fragment.com\/gift\/lootbag-6208\nПолучатель: @example_user/);
   await page.locator("#marketCopy").tap();
   assert.equal(await page.evaluate(()=>fakeCopy),await draft.inputValue());
   await recipient.fill("another_user");assert.equal(await draft.isVisible(),false);
  } else {
   assert.equal(await page.locator("#marketRequest").isVisible(),false);
   assert.equal(await page.locator(".market-lot").count(),0);
  }
  assert.equal(await page.locator("#marketLot").count(),0);
  assert.equal(await shelf.getByRole("button",{name:/оплатить|купить/i}).count(),0);
  await page.locator("#shopTabPremium").tap();assert.equal(await shelf.isVisible(),false);
  await page.locator("#shopTabStars").tap();assert.equal(await page.locator("#shopStarsCategory").isVisible(),true);
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
  await page.close();
 }
 console.log("Market: 3 columns, empty and failed catalogs, catalog validation, one-tap selection, editable draft and copy; no external requests or payment.");
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exitCode=1;});
