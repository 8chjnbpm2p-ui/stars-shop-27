const {chromium,devices}=require("playwright");
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const home=path.resolve(__dirname,".."),origin="https://loot.test";
const fixture={tutorialDone:true,skint:180,antiSkint:2,board:["ice_scale","ice_scale","stone_fragment","glowing_dust","dim_crystal","dim_crystal",null,null,null],boardValues:[10,10,10,10,10,10,0,0,0],completedQuests:[],acceptedQuests:[],unlockedWorld:1,currentWorld:1};
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox"]});
try{
 const page=await browser.newPage({...devices["iPhone 13"],viewport:{width:320,height:670}});
 page.setDefaultTimeout(7500);
 const errors=[];
 page.on("pageerror",err=>errors.push(err.message));
 await page.route("**/*",route=>{
  const u=new URL(route.request().url()),f=path.join(home,u.pathname);
  if(u.origin!==origin||!fs.existsSync(f)||!fs.statSync(f).isFile())return route.abort();
  const type={".html":"text/html",".css":"text/css",".js":"application/javascript",".svg":"image/svg+xml"}[path.extname(f)];
  return route.fulfill({path:f,contentType:type||"application/octet-stream"});
 });
 await page.addInitScript(saved=>{if(!localStorage.getItem("merge_worlds_save_v3"))localStorage.setItem("merge_worlds_save_v3",JSON.stringify(saved))},fixture);
 await page.goto(origin+"/game/game.html");
 const cell=i=>page.locator('.board-cell[data-index="'+i+'"]');
 assert.equal(await page.locator("#mergeBoard .item-icon svg").count(),0);
 assert.equal(await page.locator("#mergeBoard .item-icon").count(),6);
 assert.equal(await page.locator(".currency-skint img").getAttribute("src"),"https://i.postimg.cc/VLRYxRHq/IMG-1746.webp?v=20261112a");
 assert.equal(await page.locator(".currency-anti img").getAttribute("src"),"https://i.postimg.cc/0jvL2THf/IMG-1749.webp?v=20261112a");
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 const art=await page.evaluate(()=>{
  const ids=Object.keys(items), sprites=ids.map(id=>window.LoItemArt.sprite(id));
  return {count:ids.length,diverse:new Set(sprites).size,hasEmoji:sprites.some(x=>/\p{Extended_Pictographic}/u.test(x)),legacy:state.skint};
 });
 assert.ok(art.count>=100&&art.diverse>=90,JSON.stringify(art));
 assert.equal(art.hasEmoji,false);assert.equal(art.legacy,180);
 await page.locator("#loPairButton").tap();assert.equal(await page.locator(".lo-pair-target").count(),2);
 assert.match(await page.locator("#loPairStatus").textContent(),/кристалл/);
 await page.locator('[data-lo-route="relic"]').tap();
 const progress=()=>page.locator("#loExpeditionProgress").getAttribute("value");
 assert.equal(await progress(),"0");
 await cell(0).tap();await cell(1).tap();
 assert.equal(await progress(),"1");
 assert.match(await cell(1).locator(".item-icon").getAttribute("aria-label"),/Тусклый кристалл/);
 assert.equal(await cell(0).locator("svg").count(),0);
 await page.reload();assert.equal(await progress(),"1");
 await cell(2).tap();await cell(3).tap();
 assert.equal(await progress(),"2");
 const claim=page.locator("#loExpeditionClaim");await claim.tap();
 const now=await page.evaluate(()=>({coins:state.skint,count:state.mergedCount,claimed:state.expedition.claimed}));
 assert.deepEqual(now,{coins:230,count:2,claimed:true});
 await page.reload();assert.equal(await claim.isVisible(),false);
 assert.match(await page.locator("#loExpeditionStatus").textContent(),/Награда забрана/);
 const day=await page.evaluate(()=>{
  state.expedition.day="2001-1-1";renderExpedition();return [state.expedition.route,state.expedition.progress,state.expedition.claimed];
 });
 assert.deepEqual(day,[null,0,false]);
 assert.equal(await page.locator('[data-lo-route="trail"]').isVisible(),true);
 assert.deepEqual(errors,[]);
 console.log("Lo mobile: local art, hint, real touch merges, restored quest save, one reward and daily reset.");
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
