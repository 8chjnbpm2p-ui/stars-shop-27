const assert=require("node:assert/strict"),path=require("node:path"),fs=require("node:fs");
const { chromium,devices }=require("playwright");
const root=path.resolve(__dirname,".."),origin="https://stars-test.invalid";
async function fixture(browser,mode,useLandscape=false){
 const page=await browser.newPage({...devices["iPhone 13"],viewport:useLandscape?{width:844,height:390}:{width:390,height:844}});
 const errors=[],writes=[];
 page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/*",route=>{
  const rq=route.request(),u=new URL(rq.url());
  if(!["GET","HEAD"].includes(rq.method()))writes.push(rq.method()+" "+u.pathname);
  if(u.pathname==="/js/telegram-web-app.js")return route.fulfill({body:"",contentType:"application/javascript"});
  if(u.origin!==origin)return route.abort();
  if(u.pathname==="/")return route.fulfill({path:path.join(root,"index.html"),contentType:"text/html"});
  if(u.pathname==="/shop-display.js"&&fs.existsSync(path.join(root,"shop-display.js")))return route.fulfill({path:path.join(root,"shop-display.js"),contentType:"application/javascript"});
  if(u.pathname.endsWith("/game.html"))return route.fulfill({body:"<!doctype html><title>Game fixture</title>",contentType:"text/html"});
  return route.abort();
 });
 await page.addInitScript(({mode,landscape})=>{
  const handlers={};window.calls={full:0,exit:0,expand:0,ready:0};
  window.emit=(name,ev)=>handlers[name]?.forEach(fn=>fn(ev));
  if(mode==="no-api")return;
  window.Telegram={WebApp:{
   platform:mode==="browser"?"unknown":"ios",initData:mode==="browser"?"":"test-telegram-data",
   initDataUnsafe:{},MainButton:{hide(){}},BackButton:{hide(){}},viewportHeight:innerHeight,
   ready(){calls.ready++},expand(){calls.expand++},disableVerticalSwipes(){},isVersionAtLeast(){return mode!=="old"},
   isFullscreen:mode==="already",
   safeAreaInset:{top:landscape?0:59,bottom:landscape?21:34,left:landscape?59:0,right:landscape?59:0},
   contentSafeAreaInset:{top:49,bottom:0,left:0,right:0},
   onEvent(e,f){(handlers[e]||=[]).push(f)},
   requestFullscreen(){calls.full++;
    if(mode==="failure")return emit("fullscreenFailed",{error:"UNSUPPORTED"});
    if(mode==="tap"&&calls.full===1)return emit("fullscreenFailed",{error:"NOT_ALLOWED"});
    this.isFullscreen=true;emit("fullscreenChanged");
   },
   exitFullscreen(){calls.exit++;this.isFullscreen=false;emit("fullscreenChanged")}
  }};
 },{mode,landscape:useLandscape});
 await page.goto(origin+"/");
 return {page,errors,writes};
}
async function state(p){
 return p.evaluate(()=>({calls:{...calls},full:document.documentElement.classList.contains("stars-fullscreen"),nav:getComputedStyle(document.querySelector(".bottom-nav")).paddingBottom,brand:document.querySelector(".header").getBoundingClientRect().top,left:document.querySelector(".header").getBoundingClientRect().left,viewport:{w:innerWidth,sw:document.documentElement.scrollWidth}}));
}
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox"]});
 try {
 let {page:p,errors,writes}=await fixture(b,"ok");
 let s=await state(p);assert.equal(s.calls.full,1);assert.equal(s.full,true);assert.ok(s.brand>=108);assert.equal(s.nav,"44px");
 await p.evaluate(()=>{Telegram.WebApp.contentSafeAreaInset.top=64;emit("contentSafeAreaChanged")});
 assert.ok((await state(p)).brand>s.brand);
 await p.locator("#navProfile").tap();assert.equal(await p.locator("#profilePage").isVisible(),true);
 await p.evaluate(()=>openVpnPage());assert.ok((await p.locator("#vpnPage>.back-button").boundingBox()).y>=123);
 await p.locator("#vpnPage>.back-button").tap();await p.locator("#navGame").tap();
 assert.ok((await p.locator(".game-library-heading").boundingBox()).y>=123);
 await p.locator(".game-library-card-main").tap();
 assert.ok((await p.locator("#libraryGameFrame iframe").boundingBox()).y>=123);
 await p.locator("#gameNavToggle").tap();await p.locator("#navGame").tap();
 await p.locator(".block-world-card").tap();assert.ok(await p.locator("#libraryGameFrame2").isVisible());
 await p.evaluate(()=>closeLibraryGame2());assert.equal((await state(p)).calls.exit,0);
 assert.equal((await state(p)).calls.full,1);
 await p.evaluate(()=>{Telegram.WebApp.isFullscreen=false;emit("fullscreenChanged")});
 assert.equal((await state(p)).full,false);
 await p.locator(".block-world-card").tap();assert.equal((await state(p)).calls.full,1);
 assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);await p.close();
 for(const mode of ["browser","old","no-api","already","failure","tap"]){
  const res=await fixture(b,mode,mode==="already");p=res.page;s=await state(p);
  assert.equal(s.calls.full,["failure","tap"].includes(mode)?1:0,mode);
  assert.equal(s.full,mode==="already",mode);
  if(mode==="already"){assert.ok(s.left>=59);assert.equal(s.viewport.sw,s.viewport.w);}
  if(mode==="failure"||mode==="tap"){await p.locator("#navGame").tap();await p.locator(".block-world-card").tap();s=await state(p);assert.equal(s.calls.full,mode==="tap"?2:1,mode);assert.equal(s.full,mode==="tap",mode);}
  assert.deepEqual(res.errors,[]);assert.deepEqual(res.writes,[]);await p.close();
 }
 console.log("Stars Shop fullscreen: launch, safe area events, profile/VPN/Lo/Block World navigation, older clients and failure; no backend writes.");
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exitCode=1;});
