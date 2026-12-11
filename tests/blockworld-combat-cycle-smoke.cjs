const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const origin='http://bw.test',base=path.resolve(__dirname,'..');
const hook=`
{
 let conn;
 window.cycleQA={
  link(id,role){onlineRole=role;onlineWorldReady=true;onlinePlayerId=id;onlinePeer={disconnected:false};conn={peer:id==='host'?'guest':'host',open:true,send:p=>window.bwSend(conn.peer,p)};onlineConnections.set(conn.peer,conn);lastRoomPacket=performance.now();},
  packet(p){lastRoomPacket=performance.now();onlineHandleData(conn,p)},
  pauseFrames(){window.requestAnimationFrame=()=>0},
  state(){const el=document.querySelector('#playerHurtV42'),g=[...remotePlayers.values()][0];return {hp:playerHealth,opacity:+el.style.opacity,hurt:playerHurtUntil,red:g?.userData.redUntil||0,burning:document.body.classList.contains('hazard-burning'),push:Math.hypot(playerPushX,playerPushZ)}},
  hit(target){attackUntil=0;return attackMob(center,{player:target})},
  position(){return playerHitFeet().toArray()},
  setPosition([x,y,z]){camera.position.set(x,y+EYE_HEIGHT,z);updateLook()},
  isNightAt(t){return isOverworldNight(t)},
  phase(t){dayTime=t;return [dayTime,worldDays]},
  bedChecks(){
   const x=Math.round(camera.position.x),y=Math.floor(camera.position.y)+1,z=Math.round(camera.position.z);
   const place=(x,t)=>{const m=blocks.get(key(x,y,z));if(m)removeBlockNoSave(m);addBlock(x,y,z,t)};
   place(x,'bed_px_foot');place(x+1,'bed_px_head');
   const b={x,y,z},feet={x,y:y+.02,z};
   dayTime=0;const noon=validSleepBed(b,feet);dayTime=.5;const midnight=validSleepBed(b,feet);
   dayTime=.74;const preDawn=validSleepBed(b,feet);dayTime=.77;const dawn=validSleepBed(b,feet);
   return [noon,midnight,preDawn,dawn];
  },
  hazard(kind){
   const x=Math.round(camera.position.x),y=Math.ceil(playerHitFeet().y),z=Math.round(camera.position.z);
   if(kind==='drown'){airTime=.01;lastDrown=-Infinity;updateWaterHud(true,.04)}
   else if(kind==='lava'){
    const old=blocks.get(key(x,y,z));if(old)removeBlockNoSave(old);
    addBlock(x,y,z,'lava_source');camera.position.set(x,y+EYE_HEIGHT,z);lastLavaDamage=-Infinity;checkNetherLava()
   }else{
    const old=blocks.get(key(x,y,z));if(old)removeBlockNoSave(old);
    addBlock(x,y,z,'fire');camera.position.set(x,y+EYE_HEIGHT,z);lastFireHurt=-Infinity;checkBlockFire(worldNow())
   }
   return this.state()
  }
 }
}
`;
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const pages={},errs=[],inFlight=[];
try{
 for(const id of ['host','guest']){
  const page=pages[id]=await browser.newPage({viewport:{width:580,height:385},hasTouch:true,isMobile:true});
  page.on('pageerror',err=>{errs.push(id+': '+err.message);console.error(err.stack)});
  page.on('console',m=>{if(m.type()==='error')console.error(m.text())});
  await page.exposeBinding('bwSend',(_source,peer,p)=>{const task=pages[peer].evaluate(packet=>cycleQA.packet(packet),p).catch(err=>errs.push(err.message));inFlight.push(task);return task});
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url()),p=path.join(base,u.pathname);
   if(u.origin!==origin||!fs.existsSync(p))return route.abort();
   if(u.pathname.endsWith('game.html'))return route.fulfill({contentType:'text/html',body:fs.readFileSync(p,'utf8').replace('applyAndSaveSettings();window.__blockWorldEngineReady',hook+'\napplyAndSaveSettings();window.__blockWorldEngineReady')});
   return route.fulfill({path:p,contentType:'application/javascript'});
  });
  await page.goto(origin+'/game2/game.html');await page.waitForFunction(()=>window.__blockWorldEngineReady,{}, {timeout:20000});
  for(const b of ['#createWorld','#newWorld'])await page.click(b);
  await page.selectOption('#worldSize',{index:0});await page.fill('#worldSeed','bw55-combat-cycle');
  await page.click('#startWorld');await page.locator('#mainMenu').waitFor({state:'hidden'});await page.evaluate(()=>cycleQA.pauseFrames());console.log(id+' world loaded');
 }
 const {host,guest}=pages;
 assert.deepEqual(await host.evaluate(()=>cycleQA.bedChecks()),[false,true,true,false]);
 assert.deepEqual(await host.evaluate(()=>[0,.24,.25,.5,.75,.77,.99].map(cycleQA.isNightAt)),[false,false,true,true,true,false,false]);
 await host.evaluate(()=>cycleQA.phase(0));
 const p=await host.evaluate(()=>cycleQA.position());
 await guest.evaluate(p=>cycleQA.setPosition([p[0]+.7,p[1],p[2]]),p);
 await host.evaluate(()=>cycleQA.link('host','host'));await guest.evaluate(()=>cycleQA.link('guest','client'));
 await host.evaluate(p=>cycleQA.packet({type:'player',id:'guest',x:p[0]+.7,y:p[1],z:p[2]}),p);
 await guest.evaluate(p=>cycleQA.packet({type:'player',id:'host',x:p[0],y:p[1],z:p[2]}),p);
 await host.evaluate(()=>cycleQA.hit('guest'));
 await Promise.all(inFlight.splice(0));assert.ok((await guest.evaluate(()=>cycleQA.state())).hp<20);
 const flash=await host.evaluate(()=>cycleQA.state());assert.ok(flash.red);
 await guest.evaluate(()=>cycleQA.hit('host'));
 await Promise.all(inFlight.splice(0));await Promise.all(inFlight.splice(0));assert.ok((await host.evaluate(()=>cycleQA.state())).hp<20);
 assert.ok((await guest.evaluate(()=>cycleQA.state())).red);
 const water=await host.evaluate(()=>cycleQA.hazard('drown'));assert.ok(water.hp<19&&water.opacity>0);
 const lava=await host.evaluate(()=>cycleQA.hazard('lava'));assert.ok(lava.hp<water.hp&&lava.burning);
 const fire=await guest.evaluate(()=>cycleQA.hazard('fire'));assert.ok(fire.hp<19&&fire.burning);
 assert.deepEqual(errs,[]);
 console.log('Cycle: bed at midnight and before dawn; PvP health and visible red both ways; drowning, fire and lava feedback.');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
