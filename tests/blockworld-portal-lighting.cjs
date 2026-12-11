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
  build(offset=0){
   const x=Math.round(camera.position.x),z=Math.round(camera.position.z)+offset,y=Math.max(14,heightAt(x,z)+5);
   const f={x,y,z,axis:'x'};
   for(let u=-2;u<=3;u++)for(let v=-1;v<=3;v++)for(let dz=-1;dz<=1;dz++){
    const ax=x+u,ay=y+v,az=z+dz,old=blocks.get(key(ax,ay,az));
    if(old)removeBlockNoSave(old);
    if(v===-1)addBlock(ax,ay,az,'stone');
   }
   for(let u=0;u<2;u++)for(const v of [-1,3]){let old=blocks.get(key(...portalPos(f,u,v)));if(old)removeBlockNoSave(old);addBlock(...portalPos(f,u,v),'obsidian')}
   for(let v=0;v<3;v++)for(const u of [-1,2])addBlock(...portalPos(f,u,v),'obsidian');
   paintPortal(f);
   saveEdits();return f;
  },
  breakFrame(f){
   const [x,y,z]=portalPos(f,0,3),b=blocks.get(key(x,y,z));
   if(!b)throw new Error('frame must be loaded on breaking client');
   removeBlock(b);
   return {surface:currentType(...portalPos(f,0,0)),canTravel:!!findPortal(f.x,f.y,f.z,true)};
  },
  offload(f){lastStreamAt=Infinity;chunkQueue=[];for(const c of new Set([-1,0,1,2].map(u=>{const [x,,z]=portalPos(f,u,0);return chunkKey(x,z)})))unloadChunk(c)},
  frameStatus(f){return {surface:currentType(...portalPos(f,0,0)),loaded:isChunkLoadedAt(f.x,f.z)}},
  showFrame(f){
   const p=camera.position.clone();
   camera.position.set(f.x,f.y,f.z-3);visibilityDirty=true;
   updateBlockVisibility();while(visibilityQueue.length)processBlockVisibilityQueue();
   refreshRenderBatches();camera.position.copy(p);visibilityDirty=true;return this.geometry();
  },
  geometry(){
   const b=renderBatches.get('portal_x');
   return b&&{count:b.count,vertices:b.geometry.attributes.position.count,sides:b.material.side===THREE.DoubleSide,shadow:b.castShadow,alpha:b.material.opacity};
  },
  lightProbe(){
   const x=Math.round(camera.position.x), z=Math.round(camera.position.z)+3, y=Math.max(15,heightAt(x,z)+6);
   const original=camera.position.clone();
   for(const [dx,t] of [[0,'stone'],[1,'torch'],[4,'stone'],[5,'lantern'],[8,'stone'],[9,'torch'],[-1,'stone'],[-2,'stone'],[-4,'stone'],[-5,'stone'],[-6,'torch']]){
    const k=key(x+dx,y,z),old=blocks.get(k);if(old)removeBlockNoSave(old);addBlock(x+dx,y,z,t);
   }
   saveEdits();
   const before=()=>[0,4,8,-5].map(dx=>warmLightAt(x+dx,y,z,[...blockLightSources().values()].flat()));
   camera.position.set(x,y+1,z-13);visibilityDirty=true;updateBlockVisibility();
   while(visibilityQueue.length)processBlockVisibilityQueue();
   refreshRenderBatches();renderer.render(scene,camera);
   const distance=blocks.get(key(x+1,y,z)).position.distanceTo(camera.position);
   const batch=renderBatches.get('stone'), p=new THREE.Vector3(),m=new THREE.Matrix4(), c=new THREE.Color(), found=[];
   for(let i=0;i<batch.count;i++){batch.getMatrixAt(i,m);p.setFromMatrixPosition(m);if(p.y===y&&p.z===z&&[0,4,8,-5].includes(p.x-x)){batch.getColorAt(i,c);found.push([p.x-x,c.r])}}
   const far=before();
   camera.position.set(x,y+1,z-2);
   const near=before();
   const torch=blocks.get(key(x+1,y,z));removeBlock(torch);
   refreshRenderBatches();const after=before();
   camera.position.copy(original);updateLook();visibilityDirty=true;
   return {far,near,after,distance,found,glErrors:renderer.getContext().getError()};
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
   page.on('console',m=>{if(m.type()==='error'){console.log(who+': '+m.text());if(m.text().includes('Shader Error'))errors.push(m.text())}});page.on('pageerror',e=>{errors.push(who+': '+e.message);console.log(who+': '+e.stack)});
   if(relay)await page.addInitScript(uid=>window.Telegram={WebApp:{initData:uid}},who==='host'?'101':'102');
   else await page.exposeBinding('portalTransport',(_source,peer,p)=>pages[peer].evaluate(value=>portalQA.packet(value),p).catch(e=>errors.push(e.message)));
   await page.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();const p=path.join(base,u.pathname);if(!fs.existsSync(p))return r.fulfill({status:404,body:''});if(u.pathname.endsWith('game.html'))return r.fulfill({body:fs.readFileSync(p,'utf8').replace('wss://starsshopbot27.onrender.com/api/game/blockworld/relay',relay||'wss://starsshopbot27.onrender.com/api/game/blockworld/relay').replace('applyAndSaveSettings();window.__blockWorldEngineReady',inject+'\napplyAndSaveSettings();window.__blockWorldEngineReady'),contentType:'text/html; charset=utf-8'});return r.fulfill({path:p,contentType:'application/javascript'})});
   await page.goto(origin+'/game2/game.html');await page.waitForFunction(()=>window.__blockWorldEngineReady,{},{timeout:14000});
  }
  await host.click('#createWorld');await host.click('#newWorld');await host.locator('#worldSize').selectOption({index:0});await host.locator('#worldSeed').fill('portal-v52-qa');await host.click('#startWorld');await host.locator('#mainMenu').waitFor({state:'hidden'});
  console.log('engine loaded');const firstFrame=await host.evaluate(()=>portalQA.build());
  assert.deepEqual(await host.evaluate(f=>portalQA.showFrame(f),firstFrame),{count:6,vertices:4,sides:true,shadow:false,alpha:.82},'single non-shadowing two-sided plane per portal cell');
  const probe=await host.evaluate(()=>portalQA.lightProbe());
  assert.equal(probe.glErrors,0,'world shader rendered successfully');
  assert(probe.distance>10,'beyond old camera-light cutoff');
  assert.deepEqual(probe.far,probe.near,'light does not depend on viewing position');
  assert(probe.far.every(v=>v>.2),'each separated light works even beyond the mobile cap of 2');
  for(const dx of [0,4,8,-5])assert(probe.found.some(([slot,v])=>slot===dx&&v>.1),'light actually supplied to render batch '+dx);
  assert(probe.after[0]<probe.far[0]*.6&&probe.after[1]===probe.far[1],'removed light darkens its own area only');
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
  // Active guest breaks a frame whose block records are unloaded on the host.
  await host.evaluate(f=>portalQA.offload(f),firstFrame);
  assert.deepEqual(await host.evaluate(f=>portalQA.frameStatus(f),firstFrame),{surface:'portal_x',loaded:false});
  assert.deepEqual(await guest.evaluate(f=>portalQA.breakFrame(f),firstFrame),{surface:null,canTravel:false},'local break immediately deactivates');
  await host.waitForFunction(f=>portalQA.frameStatus(f).surface===null,firstFrame);
  assert.deepEqual(errors,[]);
  console.log('Passed: fixed distant mobile lighting, single planar rendering, portal travel, and immediate local/offloaded-host frame break.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
