const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const base=path.resolve(__dirname,'..'),origin='http://localhost';
const hook=`
window.containerQA={
 prepare(){
  window.requestAnimationFrame=()=>0;
  const pos=playerHitFeet(),x=Math.round(pos.x),y=Math.ceil(pos.y)+1,z=Math.round(pos.z);
  function place(a,t){const existing=blocks.get(key(a,y,z));if(existing)removeBlockNoSave(existing);addBlock(a,y,z,t)}
  place(x,'chest');place(x+1,'chest_px');place(x+2,'furnace');
  this.p={x,y,z,furnace:key(x+2,y,z)};
  const k=key(x,y,z);chestSlots(k)[0]={id:'stone',count:12};chestSlots(k)[1]={id:'coal',count:3};
  addItem('iron_ore',3);addItem('coal',12);
 },
 viewModels(){
  const axe=thickItemModel('iron_axe',true),bow=createHeldBowModel('bow');
  const shaft=bow.children[9],strings=bow.children.slice(6,8),rows=[];
  for(const t of [0,.2,.4,.6,.8,1]){
   bow.userData.pose(t,true);
   const v=new THREE.Vector3(0,1,0).applyQuaternion(shaft.quaternion);
   rows.push({z:shaft.position.z,ax:v.x,ay:v.y,az:v.z,x:shaft.position.x,stringsOnAxis:strings.every(m=>Math.abs(m.position.x-shaft.position.x)<1e-8)});
  }
  const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(-.3,.24,-.14));
  bow.userData.aim(q,1);
  const aimError=q.clone().multiply(bow.quaternion).angleTo(new THREE.Quaternion());
  bow.userData.pose(0,false);
  const resident=spawnMob(this.p.x,this.p.z,'villager','v1_0');
  const skinPixel=(face,x,y)=>Array.from(mobSkin('villager','head',face).image.getContext('2d').getImageData(x,y,1,1).data).slice(0,3);
  resident.g.updateMatrixWorld(true);
  const result={rows,aimError,released:!shaft.visible,axeX:axe.children[0].position.x,villagerHeight:Math.max(...resident.g.children.filter(o=>o.isMesh).map(o=>new THREE.Box3().setFromObject(o).max.y))-resident.g.position.y,frontEye:skinPixel('front',4,7),side:skinPixel('side',4,7)};
  removeMob(resident);
  return result;
 },
 golem(){
  closeChest();for(const m of [...mobs])removeMob(m);
  const x=0,y=24,z=0;
  camera.position.set(x,y+.5+EYE_HEIGHT,z);streamChunks(true);
  for(let dx=-7;dx<=7;dx++)for(let dz=-7;dz<=7;dz++){
   if(!isChunkLoadedAt(dx,dz))continue;
   for(let dy=0;dy<=3;dy++){const old=blocks.get(key(dx,y+dy,dz));if(old)removeBlockNoSave(old)}
   addBlock(dx,y,dz,'stone');
  }
  const v={id:1,x,y,z};villagePlans=[v];
  savedWorldMeta.villageMobs={};worldDays=8;dayTime=dawnPhase;
  const visit=()=>{lastVillageUpdate=-Infinity;tickVillageResidents(worldNow());return mobs.filter(m=>m.golem)};
  const [g]=visit();
  if(!g)throw Error('No golem at village test square');
  const spawnedClear=!mobHitsBlocks(g,g.g.position.x,g.g.position.y,g.g.position.z);
  const at=g.g.position.clone();
  addBlock(Math.round(at.x),y+1,Math.round(at.z),'planks');
  const blocked=mobHitsBlocks(g,at.x,at.y,at.z);
  const awayPlayer={x:-12,y:y+.5,z:-12,dist:20};
  const moved=mobRecover(g,awayPlayer,4000)&&g.g.position.distanceTo(at)>.2;
  camera.position.set(45,y+.5+EYE_HEIGHT,45);const retained=visit()[0]===g;
  camera.position.set(x,y+.5+EYE_HEIGHT,z);const same=visit().length===1&&visit()[0]===g;
  hitVillageMob(g,101,4500);
  const day0=visit().length;
  worldDays+=4;const day4=visit().length;
  worldDays++;const after=visit();
  return {spawnedClear,blocked,moved,retained,same,day0,day4,day5:after.length,newInstance:after[0]!==g,id:after[0]?.id};
 },
 chest(){openChest(this.p)},
 furnace(){closeChest();openFurnace({object:blocks.get(this.p.furnace)})},
 index(id){return items.findIndex(s=>s?.[0]===id&&inventory[id]>0)},
 swapInfo(){return {input:furnaceInput,fuel:furnaceFuel}},
 recipeState(){return {lapis:recipes.some(r=>r.name==='Лазурит из руды'),clock:recipes.some(r=>r.out.clock===1),axe:itemSprite('iron_axe')!==itemSprite('iron_shovel')}}
};`;
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 const p=await b.newPage({viewport:{width:845,height:430},hasTouch:true,isMobile:true}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url()),f=path.join(base,u.pathname);if(u.origin!==origin||!fs.existsSync(f))return r.abort();
  if(u.pathname.endsWith('/game.html'))return r.fulfill({contentType:'text/html',body:fs.readFileSync(f,'utf8').replace('applyAndSaveSettings();window.__blockWorldEngineReady',hook+'\napplyAndSaveSettings();window.__blockWorldEngineReady')});
  return r.fulfill({path:f,contentType:'application/javascript'})
 });
 await p.goto(origin+'/game2/game.html');await p.waitForFunction(()=>window.__blockWorldEngineReady);
 await p.locator('#createWorld').tap();await p.locator('#newWorld').tap();await p.selectOption('#worldSize',{index:0});await p.fill('#worldSeed','bw55-containers');await p.locator('#startWorld').tap();
 await p.locator('#mainMenu').waitFor({state:'hidden'});await p.evaluate(()=>{containerQA.prepare();containerQA.chest()});
 await p.evaluate(()=>{for(const [k,v] of Object.entries({'--bw-device-left':'47px','--bw-device-right':'47px','--bw-content-top':'48px','--bw-device-bottom':'20px'}))document.documentElement.style.setProperty(k,v)});
 const metrics=()=>p.evaluate(()=>{
  const panel=document.querySelector('#chestPanel'),a=panel.getBoundingClientRect(),store=document.querySelector('#chestStorage'),inv=document.querySelector('#chestPlayer');
  const b=store.getBoundingClientRect(),c=inv.getBoundingClientRect();
  return {top:a.top,bottom:a.bottom,left:a.left,right:a.right,overflow:panel.scrollHeight-panel.clientHeight,sxs:b.right<c.left+1,n:store.children.length,m:inv.children.length,navHidden:panel.querySelector('.chest-nav').hidden};
 });
 for(const viewport of [{width:845,height:430},{width:667,height:290}]){
  await p.setViewportSize(viewport);
  const a=await metrics();
  assert.ok(a.top>=47 && a.bottom<=viewport.height-19 && a.left>=46 && a.right<=viewport.width-46,JSON.stringify(a));
  assert.ok(a.sxs && a.overflow<=1,JSON.stringify(a));assert.deepEqual([a.n,a.m,a.navHidden],[54,36,true]);
 }
 await p.setViewportSize({width:390,height:700});
 const portrait=await metrics();assert.ok(!portrait.sxs&&portrait.top>=47&&portrait.bottom<681);
 await p.setViewportSize({width:845,height:430});
 const slot=(i)=>p.locator('#chestStorage .chest-slot').nth(i);
 await slot(0).tap();assert.equal(await slot(0).getAttribute('aria-pressed'),'true');
 await slot(2).tap();assert.equal(await slot(2).getAttribute('title'),await slot(2).getAttribute('aria-label'));assert.equal(await slot(2).locator('small').textContent(),'12');
 await slot(2).tap();await slot(1).tap();assert.equal(await slot(1).locator('small').textContent(),'12');assert.equal(await slot(2).locator('small').textContent(),'3');
 await p.locator('#chestPlayer [data-chest-item="iron_ore"]').tap();await slot(8).tap();assert.equal(await slot(8).locator('small').textContent(),'3');
 await p.evaluate(()=>containerQA.furnace());
 const idx=await p.evaluate(()=>containerQA.index('coal')), invSlot=(n)=>p.locator('#inventory .invslot[data-item-index="'+n+'"]').filter({visible:true}).first();
 const empty=await p.locator('#inventory .invslot.empty').filter({visible:true}).evaluateAll((els,i)=>Number(els.find(e=>Number(e.dataset.itemIndex)!==i)?.dataset.itemIndex),idx);
 assert.notEqual(idx,empty);await invSlot(idx).tap();await invSlot(empty).tap();
 assert.equal(await p.evaluate(()=>containerQA.index('coal')),empty);
 await invSlot(empty).tap();await p.locator('#furnaceFuelSlot').tap();assert.equal((await p.evaluate(()=>containerQA.swapInfo())).fuel,'coal');
 assert.deepEqual(await p.evaluate(()=>containerQA.recipeState()),{lapis:false,clock:true,axe:true});
 const visuals=await p.evaluate(()=>containerQA.viewModels());
 assert.ok(visuals.aimError<1e-6&&visuals.released&&visuals.axeX>.1);
 assert.ok(visuals.villagerHeight<=2&&visuals.villagerHeight>=1.8);
 assert.deepEqual(visuals.frontEye,[57,121,71]);assert.notDeepEqual(visuals.side,visuals.frontEye);
 for(const [i,row] of visuals.rows.entries()){
  assert.ok(Math.abs(row.ax)<1e-8&&Math.abs(row.ay)<1e-8&&Math.abs(row.az+1)<1e-8&&row.stringsOnAxis);
  if(i)assert.ok(row.z>visuals.rows[i-1].z);
 }
 assert.deepEqual(await p.evaluate(()=>containerQA.golem()),{spawnedClear:true,blocked:true,moved:true,retained:true,same:true,day0:0,day4:0,day5:1,newInstance:true,id:'g1'});
 assert.equal(await p.locator('.equip.shield').count(),0);assert.deepEqual(errors,[]);
 console.log('Container UI: select, move, swap, exact deposit, furnace reorder/fuel, recipes, axes and removed placeholder.');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
