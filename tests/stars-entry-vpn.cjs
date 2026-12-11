const assert=require("node:assert/strict"),path=require("node:path");
const { chromium,devices }=require("playwright");
const root=path.resolve(__dirname,".."),origin="https://stars-test.invalid";
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox"]});
 try {
 for(const guest of [true,false]){
  const page=await b.newPage({...devices["iPhone 13"],viewport:{width:390,height:844}});
  const errors=[],backend=[]; page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",route=>{
   const request=route.request(),u=new URL(request.url());
   if(u.hostname==="starsshopbot27.onrender.com")backend.push(request.method()+" "+u.pathname);
   if(u.pathname==="/js/telegram-web-app.js")return route.fulfill({body:"",contentType:"application/javascript"});
   if(u.origin!==origin)return route.abort();
   if(u.pathname==="/")return route.fulfill({path:path.join(root,"index.html"),contentType:"text/html"});
   if(u.pathname==="/shop-display.js")return route.fulfill({path:path.join(root,"shop-display.js"),contentType:"application/javascript"});
   if(u.pathname.endsWith("/game.html"))return route.fulfill({body:"<!doctype html><title>Game fixture</title>",contentType:"text/html"});
   return route.abort();
  });
  await page.addInitScript(guest=>{
   const h={};window.opened=[];
   window.Telegram={WebApp:{
   platform:"ios",initData:guest?"":"signed-test",initDataUnsafe:guest?{}:{user:{first_name:"Тестовый",last_name:"Профиль",username:"test_user"}},
   ready(){},expand(){},disableVerticalSwipes(){},isVersionAtLeast(){return true},
   requestFullscreen(){this.isFullscreen=true;h.fullscreenChanged?.forEach(f=>f())},
   isFullscreen:false,safeAreaInset:{top:59,bottom:34,left:0,right:0},contentSafeAreaInset:{top:49,bottom:0,left:0,right:0},
   onEvent(e,f){(h[e]||=[]).push(f)},MainButton:{hide(){}},BackButton:{hide(){}},openTelegramLink(url){opened.push(url)}
   }};
  },guest);
  await page.goto(origin+"/");
  await page.evaluate(()=>selectStars(50));
  assert.equal(await page.locator("#shopPurchaseEntry").count(),0);
  assert.equal(await page.locator("#username").isEditable(),true);
  await page.locator("#navProfile").tap();
  assert.equal(await page.locator("#shopProfileEntry").count(),0);
  assert.equal(await page.locator("#userHandle").isVisible(),!guest);
  assert.equal(await page.locator("#userDisplayName").textContent(),guest?"Гостевой аккаунт":"Тестовый Профиль");
  await page.locator("#navShop").tap();
  await page.locator("#shopTabPremium").tap();
  const shown=()=>page.locator("#shopPremiumCategory .price").allTextContents().then(values=>values.map(x=>x.replace(/\s+/g," ")));
  assert.deepEqual(await shown(),["165 000 сум","225 000 сум","399 000 сум"]);
  await page.locator('[data-shop-currency="RUB"]').tap();
  assert.deepEqual(await shown(),["1 120 ₽","1 530 ₽","2 710 ₽"]);
  await page.locator("#shopTabStars").tap();
  assert.equal((await page.locator("#shopStarsCategory .price").first().textContent()).trim(),"75 ₽");
  await page.locator("#navProfile").tap();
  const vpnOpen=page.locator('#profilePage button[onclick="openVpnPage()"]');
  const orders=page.locator('#profilePage button[onclick="openOrderHistory()"]');
  assert.ok((await vpnOpen.boundingBox()).y>(await orders.boundingBox()).y);
  await vpnOpen.tap();
  assert.ok(await page.locator("#starsVpnPower").isVisible());
  const nav=await page.locator(".vpn-tabs").boundingBox(), device=await page.locator('[data-vpn-panel="home"] [data-current-device]').boundingBox();
  assert.ok(nav.y>0 && device.y>0,"device and navigation render");
  const back=await page.locator("#vpnPage>.back-button").boundingBox();
  assert.ok(back.y>=108 && back.y<130,"VPN starts just below Telegram controls");
  assert.equal(Math.round((await page.locator("#starsVpnPower").boundingBox()).width),124);
  assert.equal(await page.locator("#profilePage .profile-menu-card").last().locator("[onclick=\"openVpnPage()\"]").count(),1);
  await page.locator(".vpn-tabs [data-vpn-open=servers]").tap();
  assert.ok(await page.locator('[data-vpn-panel="servers"]').isVisible());
  assert.deepEqual(backend,[]);assert.deepEqual(errors,[]);
  await page.close();
 }
 console.log("Stars: guest profile, rounded Premium RUB display, signed session profile, original VPN at 390×844, no backend calls.");
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exitCode=1;});
