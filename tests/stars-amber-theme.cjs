const assert=require("node:assert/strict"),path=require("node:path"),fs=require("node:fs");
const { chromium,devices }=require("playwright");
const root=path.resolve(__dirname,".."),origin="https://amber-test.invalid";
const types={".html":"text/html",".css":"text/css",".js":"application/javascript",".json":"application/json",".svg":"image/svg+xml",".webp":"image/webp",".woff":"font/woff"};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox"]});
 try{
 for(const width of [320,390,480]){
  const page=await browser.newPage({...devices["iPhone 13"],viewport:{width,height:844}});
  const errors=[],liveBackend=[];page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",route=>{
   const request=route.request(),u=new URL(request.url());
   if(u.hostname==="starsshopbot27.onrender.com")liveBackend.push(request.method()+" "+u.pathname);
   if(u.pathname==="/js/telegram-web-app.js")return route.fulfill({body:"",contentType:"application/javascript"});
   if(u.origin!==origin||request.method()!=="GET")return route.abort();
   if(u.pathname.endsWith("/game.html"))return route.fulfill({body:"<!doctype html><title>Game fixture</title>",contentType:"text/html"});
   const p=path.join(root,u.pathname==="/"?"/index.html":u.pathname);
   if(!p.startsWith(root+path.sep)||!fs.existsSync(p)||!fs.statSync(p).isFile())return route.abort();
   return route.fulfill({path:p,contentType:types[path.extname(p)]||"application/octet-stream"});
  });
  await page.addInitScript(()=>{
   const h={};window.Telegram={WebApp:{
    platform:"ios",initData:"signed-test",initDataUnsafe:{user:{first_name:"Тестовый",username:"test_user"}},
    ready(){},expand(){},disableVerticalSwipes(){},isVersionAtLeast(){return true},
    requestFullscreen(){this.isFullscreen=true;h.fullscreenChanged?.forEach(f=>f())},
    isFullscreen:false,safeAreaInset:{top:59,bottom:34,left:0,right:0},contentSafeAreaInset:{top:49,bottom:0,left:0,right:0},
    onEvent(e,f){(h[e]||=[]).push(f)},MainButton:{hide(){}},BackButton:{hide(){}},openTelegramLink(){}
   }};
  });
  await page.goto(origin+"/");
  assert.equal(await page.locator("header [data-shop-currency]").count(),0);
  assert.equal(await page.locator("#profilePage [data-shop-currency]").count(),2);
  assert.equal(await page.locator("#shopStarsCategory .price").first().innerText(),"10 500 сум");
  const size=async s=>{const b=await page.locator(s).first().boundingBox();return [Math.round(b.width),Math.round(b.height)]};
  const starSize=await size("#shopStarsCategory .card"),hero=await size("#shopIntro");
  await page.locator("#shopTabPremium").tap();
  assert.equal(await page.locator("#shopIntro h1").innerText(),"Premium");
  assert.deepEqual(await size("#shopIntro"),hero);
  assert.deepEqual(await size("#shopPremiumCategory .card"),starSize);
  assert.deepEqual(await size("#shopPremiumCategory .card:nth-child(3)"),starSize);
  assert.deepEqual((await page.locator("#shopPremiumCategory .price").allTextContents()).map(x=>x.replace(/\s+/g," ")),["165 000 сум","225 000 сум","399 000 сум"]);
  await page.locator("#shopTabNFT").tap();
  assert.equal(await page.locator("#shopIntro h1").innerText(),"Подарки");
  assert.deepEqual(await size("#shopIntro"),hero);
  await page.locator("#navProfile").tap();
  assert.equal(await page.locator("#userDisplayName").innerText(),"Тестовый");
  assert.equal(await page.locator("#profilePage button[onclick=\"showPage('game')\"]").count(),1);
  assert.equal(await page.locator("#profilePage button[onclick=\"openVpnPage()\"]").count(),1);
  await page.locator('#profilePage [data-shop-currency="RUB"]').tap();
  await page.locator("#navShop").tap();await page.locator("#shopTabPremium").tap();
  assert.deepEqual((await page.locator("#shopPremiumCategory .price").allTextContents()).map(x=>x.replace(/\s+/g," ")),["1 120 ₽","1 530 ₽","2 710 ₽"]);
  await page.locator("#shopTabStars").tap();
  assert.equal(await page.locator("#shopStarsCategory .price").first().innerText(),"75 ₽");
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(width===390)await page.screenshot({path:"/tmp/stars-amber-390.png",fullPage:true});
  // Selection shows the already-existing recipient form; no actual order or payment.
  await page.locator("#shopStarsCategory button").first().tap();
  assert.ok(await page.locator("#purchasePanel").isVisible());
  assert.ok(await page.locator("#username").isEditable());
  await page.locator("#navSupport").tap();
  assert.equal(await page.locator(".amber-faq details").count(),5);
  await page.locator(".amber-faq summary").first().tap();
  assert.equal(await page.locator(".amber-faq details[open]").count(),1);
  assert.equal(await page.locator(".support-cta").getAttribute("href"),"https://t.me/mr_mirohodec");
  await page.locator("#navProfile").tap();await page.locator("#profilePage button[onclick=\"showPage('game')\"]").tap();
  assert.ok(await page.locator("#gameLibrary").isVisible());
  assert.equal(await page.locator("#gameLibrary .game-library-card").count(),2);
  await page.locator(".game-profile-back").tap();
  await page.locator("#profilePage button[onclick=\"openVpnPage()\"]").tap();
  assert.ok(await page.locator("#starsVpnPower").isVisible());
  assert.equal(Math.round((await page.locator("#starsVpnPower").boundingBox()).width),124);
  assert.deepEqual(liveBackend,[]);assert.deepEqual(errors,[]);
  console.log("PASS",width,"identical star/Premium cards and banners, actual prices/currency, existing recipient/profile/games/VPN/support; no backend calls");
  await page.close();
 }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1;});
