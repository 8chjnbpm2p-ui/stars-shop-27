const assert=require("node:assert/strict"),path=require("node:path");
const { chromium,devices }=require("playwright");
const root=path.resolve(__dirname,".."),origin="https://stars-test.invalid";
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox"]});
 try {
 for(const width of [320,390,768]){
  const page=await b.newPage({...devices["iPhone 13"],viewport:{width,height:820}});
  const errors=[],requests=[]; page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",route=>{
   const rq=route.request(),u=new URL(rq.url());
   if(u.hostname==="starsshopbot27.onrender.com"||rq.method()!=="GET")requests.push(rq.method()+" "+u.pathname);
   if(u.pathname==="/js/telegram-web-app.js")return route.fulfill({body:"",contentType:"application/javascript"});
   if(u.origin!==origin)return route.abort();
   if(u.pathname==="/")return route.fulfill({path:path.join(root,"index.html"),contentType:"text/html"});
   if(u.pathname==="/shop-display.js")return route.fulfill({path:path.join(root,"shop-display.js"),contentType:"application/javascript"});
   return route.abort();
  });
  await page.goto(origin+"/");
  const shelf=page.locator("#shopNFTCategory");
  assert.equal(await shelf.isVisible(),false);
  await page.locator("#shopTabNFT").tap();
  assert.equal(await shelf.isVisible(),true);
  assert.equal(await shelf.locator("svg").count(),2);
  const cards=await shelf.locator(".gift-card").all();
  assert.equal(cards.length,2);
  const [a,c]=await Promise.all(cards.map(x=>x.boundingBox()));
  assert.equal(a.y,c.y);assert.ok(c.x>a.x+a.width);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await shelf.getByRole("button",{name:/купить|оплатить/i}).count(),0);
  assert.equal(await shelf.locator(".gift-badge").count(),2);
  await cards[0].locator("summary").tap();assert.equal(await cards[0].locator(".gift-detail").isVisible(),true);
  assert.equal(await cards[1].locator(".gift-detail").isVisible(),false);
  await cards[0].locator("summary").tap();assert.equal(await cards[0].locator(".gift-detail").isVisible(),false);
  if(width===390&&process.env.GIFTS_SCREENSHOT)await page.screenshot({path:process.env.GIFTS_SCREENSHOT});
  await page.locator("#shopTabPremium").tap();assert.equal(await shelf.isVisible(),false);
  await page.locator("#shopTabStars").tap();assert.equal(await page.locator("#shopStarsCategory").isVisible(),true);
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  await page.close();
 }
 console.log("Two preview-only gift cards; touch details, Stars/Premium navigation, no overflow or backend calls.");
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exitCode=1;});
