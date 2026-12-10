const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const base=path.resolve(__dirname,'..');
const injection=`{
 const pos=new THREE.Vector3();let last;const itemsId='copper_ore';
 const clear=()=>{for(const d of [...drops])consumeDrop(d,d.userData.count)};
 const sceneBlock=(x,y,z,type)=>{const old=blocks.get(key(x,y,z));if(old)removeBlockNoSave(old);if(type)addBlock(x,y,z,type)};
 function setup(){
  clear();const x=Math.round(camera.position.x),z=Math.round(camera.position.z),y=Math.max(14,heightAt(x,z)+5);pos.set(x,y+.5,z);
  for(let a=-5;a<=5;a++)for(let b=-5;b<=5;b++){
   sceneBlock(x+a,y,z+b,'stone');
   for(let h=1;h<=4;h++)sceneBlock(x+a,y+h,z+b,null)
  }
  camera.position.copy(pos);camera.position.y+=EYE_HEIGHT;yaw=0;pitch=0;updateLook();
  gameMode='survival';playerDead=false;inventory[itemsId]=1;selected=items.findIndex(row=>row[0]===itemsId);
 }
 function sample(d){let peak=d.position.y;for(let i=0;i<100&&!d.userData.grounded;i++){advanceDrop(d,1/90);peak=Math.max(peak,d.position.y)}return {peak:peak-pos.y,distance:Math.hypot(d.position.x-pos.x,d.position.z-pos.z)}}
 window.pickupQA={setup,launch(){
  last=drops.find(d=>d.userData.type===itemsId);if(!last)return {ok:false,error:'no thrown item'};
  const high=last.position.y-pos.y,velocity=last.userData.vy,q=sample(last);
  const ref=dropItem(itemsId,1,camera.position),old=sample(ref);
  return {ok:last.userData.toss&&inventory[itemsId]===0&&high>1&&velocity>1.1&&q.peak>old.peak+.5&&q.distance>old.distance+.7&&!dropInPickupReach(last,pos.x,pos.y,pos.z),high,velocity,remaining:inventory[itemsId],...q,old}
 },check(){
  setup();clear();const {x,y,z}=pos;
  sceneBlock(x+2,y+.5,z,'stone');
  const d=dropItem(itemsId,1,new THREE.Vector3(x+2,y+1.14,z));d.position.set(x+2,y+1.14,z);d.userData.createdAt=performance.now()-2000;d.userData.grounded=true;inventory[itemsId]=0;
  const sameRange=dropInPickupReach(d,x,y,z);
  sceneBlock(x+1,y+.5,z,'stone');sceneBlock(x+1,y+1.5,z,'stone');
  updateDroppedItems(0);const blocked=drops.includes(d)&&inventory[itemsId]===0;
  sceneBlock(x+1,y+.5,z,null);sceneBlock(x+1,y+1.5,z,null);
  updateDroppedItems(0);const picked=!drops.includes(d)&&inventory[itemsId]===1;
  const sent=[],conn={peer:'pickup-guest',open:true,send:p=>sent.push(p)};
  const g=makeRemotePlayer(conn.peer,'steve');g.position.copy(pos);g.rotation.y=0;
  camera.position.x-=4;onlineRole='host';onlineConnections.set(conn.peer,conn);
  onlineHandleData(conn,{type:'drop-request',drop:{type:itemsId,count:1,x,y:y+EYE_HEIGHT,z,thrown:true,toss:true}});
  const packet=sent.find(p=>p.type==='drop-spawn')?.drop;
  const guestThrow=packet?.toss===true&&packet.vy>2.5;
  const toss=drops.find(obj=>obj.userData.netId===packet?.id);if(toss)consumeDrop(toss,1);
  const loot=dropItem(itemsId,1,new THREE.Vector3(x+2,y+1.14,z));loot.position.set(x+2,y+1.14,z);loot.userData.createdAt=performance.now()-2000;
  const claim={type:'drop-remove',id:loot.userData.netId,claim:1};
  sceneBlock(x+1,y+.5,z,'stone');sceneBlock(x+1,y+1.5,z,'stone');
  onlineHandleData(conn,claim);const guestBlocked=drops.includes(loot)&&!sent.some(p=>p.grant);
  sceneBlock(x+1,y+.5,z,null);sceneBlock(x+1,y+1.5,z,null);
  onlineHandleData(conn,claim);const guestPicked=!drops.includes(loot)&&sent.some(p=>p.grant?.type===itemsId);
  onlineRole='client';receiveDrop(packet);const remote=drops.find(o=>o.userData.netId===packet.id);
  const guestSync=remote?.userData.toss===true&&remote.userData.vz===packet.vz;
  onlineConnections.delete(conn.peer);onlineRole='offline';return {sameRange,blocked,picked,guestThrow,guestBlocked,guestPicked,guestSync}
 }};
}
`;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || chromium.executablePath(),args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:812,height:375},hasTouch:true,isMobile:true,deviceScaleFactor:2});
  const errs=[]; page.on('pageerror',e=>errs.push(e.message));page.on('console',m=>{if(m.text().includes('Block World startup failed'))errs.push(m.text())});
  await page.route('**/*',async r=>{const u=new URL(r.request().url());if(u.hostname!=='bw.test')return r.abort();const p=path.join(base,u.pathname);if(!fs.existsSync(p))return r.fulfill({status:404,body:''});if(u.pathname.endsWith('game.html'))return r.fulfill({body:fs.readFileSync(p,'utf8').replace('applyAndSaveSettings();window.__blockWorldEngineReady',injection+'\napplyAndSaveSettings();window.__blockWorldEngineReady'),contentType:'text/html; charset=utf-8'});return r.fulfill({path:p,contentType:'application/javascript'});});
  await page.goto('http://bw.test/game2/game.html');await page.waitForFunction(()=>window.__blockWorldEngineReady,{timeout:20000});
  await page.click('#createWorld');await page.click('#newWorld');await page.locator('#worldSize').selectOption({index:0});await page.locator('#worldSeed').fill('pickup-v50-smoke');await page.click('#startWorld');await page.waitForFunction(()=>readBlockWorldChallengeStats([]).inWorld);
  await page.evaluate(()=>pickupQA.setup());await page.locator('#dropBtn').dispatchEvent('click');
  const phone=await page.evaluate(()=>pickupQA.launch());assert.ok(phone.ok,JSON.stringify(phone));
  await page.evaluate(()=>pickupQA.setup());await page.keyboard.press('q');
  const keyboard=await page.evaluate(()=>pickupQA.launch());assert.ok(keyboard.ok,JSON.stringify(keyboard));
  const results=await page.evaluate(()=>pickupQA.check());
  for(const [k,v] of Object.entries(results))assert.equal(v,true,k);
  assert.deepEqual(errs,[]);console.log({phone,keyboard,results});
 } finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
