const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const base=path.resolve(__dirname,'..'), relay=process.env.PORTAL_TEST_RELAY, origin=relay?new URL(relay.replace(/^ws/,'http')).origin:'http://bw.test';
const inject=`{
 const connFor=(peer)=>({peer,open:true,send:p=>window.portalTransport(peer,p)});
 let connection;
 window.portalQA={
  host(){onlineRole='host';onlineWorldReady=true;onlinePlayerId='host';onlinePeer={disconnected:false};connection=connFor('guest');onlineConnections.set('guest',connection);onlineSendWorld(connection)},
  guest(){onlineRole='client';onlinePlayerId='guest';onlinePeer={disconnected:false};guestStorage=new Map();guestRestoring=true;connection=connFor('host');onlineConnections.set('host',connection);lastRoomPacket=performance.now()},
  packet(p){lastRoomPacket=performance.now();onlineHandleData(connection,p)},
  async realHost(){await startOnlineHost();},
  async realGuest(code){document.querySelector('#roomCodeInput').value=code;await joinOnlineRoom();},
  roomId(){return onlinePlayerId},
  room(){return {dim:worldDimension(),position:camera.position.toArray(),loading:!document.querySelector('#portalLoading').hidden,ready:onlineWorldReady,playing:onlineRole,authority:localDimensionAuthority,peers:[...remotePlayers.keys()]}},
  build(){
   const x=Math.round(camera.position.x),z=Math.round(camera.position.z),y=Math.max(14,heightAt(x,z)+5);
   const f={x,y,z,axis:'x'};
   for(let u=-2;u<=3;u++)for(let v=-1;v<=3;v++)for(let dz=-1;dz<=1;dz++){
    const ax=x+u,ay=y+v,az=z+dz,old=blocks.get(key(ax,ay,az));
    if(old)removeBlockNoSave(old);
    if(v===-1)addBlock(ax,ay,az,'stone');
   }
   for(let u=0;u<2;u++)for(const v of [-1,3]){let old=blocks.get(key(...portalPos(f,u,v)));if(old)removeBlockNoSave(old);addBlock(...portalPos(f,u,v),'obsidian')}
   for(let v=0;v<3;v++)for(const u of [-1,2])addBlock(...portalPos(f,u,v),'obsidian');
   paintPortal(f);
   saveEdits();
  },
  clickPortal(){
   const [k]=portalBlocks;const m=blocks.get(k);return interactVillageBlock({object:m})
  },
  walk(){
   const [k]=portalBlocks;const p=blocks.get(k).position;
   camera.position.set(p.x,p.y-.5+EYE_HEIGHT,p.z-.8);yaw=Math.PI;velocityY=0;portalCooldown=0;updateLook();keys.KeyW=true
  },
  mark(){
   const x=Math.round(camera.position.x)+2,y=Math.round(camera.position.y)+2,z=Math.round(camera.position.z);
   const old=blocks.get(key(x,y,z));if(old)removeBlockNoSave(old);
   addBlock(x,y,z,'diamond_block');saveEdits();return [x,y,z]
  },
  at([x,y,z]){return currentType(x,y,z)},
  checkFrame(){return [...portalBlocks].some(k=>{const [x,y,z]=k.split(',').map(Number);return findPortal(x,y,z,true)})}
 };
}\n`;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||chromium.executablePath(),args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const pages={}, errors=[];
 try{
  const host=pages.host=await browser.newPage({viewport:{width:812,height:375},hasTouch:true,isMobile:true});
  const guest=pages.guest=await browser.newPage({viewport:{width:812,height:375},hasTouch:true,isMobile:true});
  for(const [who,page] of Object.entries(pages)){
   page.on('console',m=>{if(m.type()==='error')console.log(who+': '+m.text())});page.on('pageerror',e=>{errors.push(who+': '+e.message);console.log(who+': '+e.stack)});
   if(relay)await page.addInitScript(uid=>window.Telegram={WebApp:{initData:uid}},who==='host'?'101':'102');
   else await page.exposeBinding('portalTransport',(_source,peer,p)=>pages[peer].evaluate(value=>portalQA.packet(value),p).catch(e=>errors.push(e.message)));
   await page.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();const p=path.join(base,u.pathname);if(!fs.existsSync(p))return r.fulfill({status:404,body:''});if(u.pathname.endsWith('game.html'))return r.fulfill({body:fs.readFileSync(p,'utf8').replace('wss://starsshopbot27.onrender.com/api/game/blockworld/relay',relay||'wss://starsshopbot27.onrender.com/api/game/blockworld/relay').replace('applyAndSaveSettings();window.__blockWorldEngineReady',inject+'\napplyAndSaveSettings();window.__blockWorldEngineReady'),contentType:'text/html; charset=utf-8'});return r.fulfill({path:p,contentType:'application/javascript'})});
   await page.goto(origin+'/game2/game.html');await page.waitForFunction(()=>window.__blockWorldEngineReady,{},{timeout:14000});
  }
  await host.click('#createWorld');await host.click('#newWorld');await host.locator('#worldSize').selectOption({index:0});await host.locator('#worldSeed').fill('portal-v52-qa');await host.click('#startWorld');await host.waitForFunction(()=>readBlockWorldChallengeStats([]).inWorld);
  console.log('engine loaded');await host.evaluate(()=>portalQA.build());
  if(relay){
   await host.evaluate(()=>portalQA.realHost());await host.waitForFunction(()=>portalQA.room().ready);
   const code=await host.evaluate(()=>portalQA.roomId());await guest.evaluate(code=>portalQA.realGuest(code),code);
  }else{await guest.evaluate(()=>portalQA.guest());await host.evaluate(()=>portalQA.host())}
  await guest.waitForFunction(()=>portalQA.room().ready&&portalQA.checkFrame());console.log('guest present');
  const hostId=await host.evaluate(()=>portalQA.roomId()), guestId=await guest.evaluate(()=>portalQA.roomId());
  await host.evaluate(()=>portalQA.clickPortal());
  assert.equal(await host.evaluate(()=>portalQA.room().loading),false,'click does not travel');
  await host.evaluate(()=>portalQA.walk());
  await host.waitForFunction(()=>portalQA.room().loading);
  await host.waitForFunction(()=>portalQA.room().dim==='nether'&&!portalQA.room().loading);
  console.log('host crossed');assert.equal(await guest.evaluate(()=>portalQA.room().dim),'overworld','guest did not move');
  assert.equal(await guest.evaluate(()=>portalQA.room().authority),guestId,'guest becomes simulation authority');
  let local=await guest.evaluate(()=>portalQA.mark());
  await guest.evaluate(()=>portalQA.walk());
  await guest.waitForFunction(()=>portalQA.room().loading);
  await guest.waitForFunction(()=>portalQA.room().dim==='nether'&&!portalQA.room().loading);
  assert.equal(await host.evaluate(()=>portalQA.room().dim),'nether','host did not move when guest moved');
  await host.waitForFunction(id=>portalQA.room().peers.includes(id),guestId);
  await guest.waitForFunction(id=>portalQA.room().peers.includes(id),hostId);
  await host.evaluate(()=>portalQA.walk());
  await host.waitForFunction(()=>portalQA.room().dim==='overworld'&&!portalQA.room().loading);
  assert.equal(await host.evaluate(p=>portalQA.at(p),local),'diamond_block','guest edit survives dimension handoff');
  assert.equal(await guest.evaluate(()=>portalQA.room().dim),'nether','guest remains in Nether');
  await guest.evaluate(()=>portalQA.walk());
  await guest.waitForFunction(()=>portalQA.room().dim==='overworld'&&!portalQA.room().loading);
  await host.waitForFunction(id=>portalQA.room().peers.includes(id),guestId);
  assert.deepEqual(errors,[]);
  console.log('Passed: two browser players keep separate worlds, walk-only loading, regroup, and checkpointed guest edits survive.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
