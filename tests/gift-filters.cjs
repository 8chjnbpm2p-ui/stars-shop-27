const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {chromium,devices}=require("playwright");
const root=path.resolve(__dirname,".."),origin="https://stars-test.invalid";
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox"]});
 try{
  for(const width of [320,390,430,768]){
   const page=await browser.newPage({...devices["iPhone 13"],viewport:{width,height:820}});
   const errors=[];
   page.on("pageerror",e=>errors.push(e.message));
   await page.addInitScript(()=>{
    const checkedAt=new Date().toISOString();
    window.S27GiftMarketComparison={source:"https://bubble.gifts/en/gift-prices/",checkedAt,byCollection:{santahat:{checkedAt,telegramFloorGram:13.25,sourceUrl:"https://bubble.gifts/en/gift-prices/santa-hat/"}},rarityByCollection:{santahat:{checkedAt,sourceUrl:"https://example.invalid/public-verified-rarity",models:{"Warm Winter":0.5,"Monosnow":1.5}}}};
   });
   await page.route("**/*",route=>{
    const u=new URL(route.request().url());
    if(u.hostname==="telegram.org")return route.fulfill({body:"",contentType:"application/javascript"});
    if(u.hostname==="starsshopbot27.onrender.com"){
      if(u.pathname==="/api/cart/features")return route.fulfill({json:{gifts:true},headers:{"access-control-allow-origin":"*"}});
      return route.fulfill({status:404,body:"",headers:{"access-control-allow-origin":"*"}});
    }
    if(u.origin!==origin)return route.abort();
    const file=path.join(root,u.pathname==="/"?"/index.html":u.pathname);
    if(u.pathname==="/gifts/market-comparison.js")return route.fulfill({body:"",contentType:"application/javascript"});
    if(u.pathname==="/gifts/fragment-data.js"&&(width===768||width===430))return route.fulfill({body:fs.readFileSync(file,"utf8")+";window.S27FragmentLots.byCollection.santahat.checkedAt=new Date().toISOString();"+(width===430?";window.S27FragmentLots.refresh={status: 'unavailable',attemptedAt:new Date().toISOString()};":";delete window.S27FragmentLots.refresh;"),contentType:"application/javascript"});
    if(fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});
    return route.fulfill({status:404,body:""});
   });
   await page.goto(origin+"/");
   await page.locator("#s27Store [data-id=tg]").tap();
   await page.locator("#shopTabNFT").tap();
   const host=page.locator("#giftCollections");
   const summary=host.locator(".gc-filter-summary");
   await summary.tap();
   await host.locator('[data-gift-filter="backdrop"]').fill("Jade Green");
   const santa=host.locator('[data-gift-collection="Santa Hat"]');
   await santa.tap();
   let lots=host.locator(".gc-lot");
   assert.equal(await lots.count(),1);
   assert.match(await lots.first().innerText(),/Warm Winter/);
   assert.equal(await host.locator(".gc-market-host, .gc-market-compare").count(),0);
   await host.locator('[data-gift-filter="model"]').fill("Monosnow");
   assert.equal(await lots.count(),0);
   await host.locator(".gc-filter-reset").tap();
   assert.ok(await lots.count()>=10);
   await host.locator(".gc-sort").selectOption("rarity");
   assert.match(await lots.nth(0).innerText(),/Warm Winter/);
   assert.match(await lots.nth(1).innerText(),/Monosnow/);
   assert.match(await lots.nth(2).innerText(),/Редкость —/);
   await host.locator('[data-gift-filter="number"]').fill("#30151");
   assert.equal(await lots.count(),1);
   assert.match(await lots.first().innerText(),/30151/);
   await lots.first().tap();
   const dialog=host.locator(".gc-detail");
   assert.ok(await dialog.isVisible());
   assert.equal(await dialog.locator(".gc-market-compare").count(),0);
   assert.doesNotMatch(await dialog.innerText(),/Цены на рынке|разные лоты и валюты|github.com/);
   if(width===768){
     assert.ok(await dialog.locator(".gc-buy").isVisible());
     await dialog.locator(".gc-buy").tap();
     assert.match(await dialog.locator(".gc-buy").innerText(),/В корзине/);
   }else{
     assert.match(await dialog.innerText(),/Архив/);
     assert.equal(await dialog.locator(".gc-buy").count(),0);
   }
   await dialog.locator(".gc-detail-close").tap();
   await host.locator(".gc-filter-reset").tap();
   await host.locator(".gc-back").tap();
   await host.locator('[data-gift-collection="Holiday Drink"]').tap();
   assert.equal(await host.locator(".gc-market-host, .gc-market-compare").count(),0);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert.deepEqual(errors,[]);
   await page.close();
   console.log("PASS",width);
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
