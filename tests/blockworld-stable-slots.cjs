const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const base=path.resolve(__dirname,'..'),origin='https://bw.test';
const hook=`
 window.slotsQA={
  setup(){
   window.requestAnimationFrame=()=>0;
   for(const id of Object.keys(inventory))inventory[id]=0;
   Object.assign(inventory,{iron_axe:1,wood:3,stone:7,sand:2,bucket:3});
   const order=Array(36).fill(null);
   order[0]='iron_axe';order[3]='bucket';order[9]='stone';order[10]='sand';order[14]='wood';
   restoreItemSlots(order);selected=3;renderInventory();
  },
  state(){return {slots:itemSlotSnapshot(),held:heldItem(),active:selected,bucket:inventory.bucket,water:inventory.water_bucket,lava:inventory.lava_bucket,wood:inventory.wood,planks:inventory.planks}},
  positionFor(type,dx){
   const f=playerHitFeet(),x=Math.round(f.x)+dx,y=Math.floor(f.y)+2,z=Math.round(f.z);
   const p={x,y,z,kind:type};
   const old=blocks.get(key(x,y,z));if(old)removeBlockNoSave(old);
   if(type)addBlock(x,y,z,type+'_source');
   return p
  },
  collect(type){select(3);const p=this.positionFor(type,1);scoopBucket(p);return [this.state(),blocks.has(key(p.x,p.y,p.z))]},
  pour(type){const p=this.positionFor(null,2);pourBucket(type,p.x,p.y,p.z);return [this.state(),blocks.get(key(p.x,p.y,p.z))?.userData.type]},
  prepareCraft(){placeCraftStack(0,14)},
  savedOrder(){saveInventory();return savedWorlds.find(w=>w.id===activeWorldId)?.itemSlots},
  overflow(){
   this.setup();
   for(const id of Object.keys(inventory))inventory[id]=0;
   Object.assign(inventory,{bucket:64,stone:64*107});
   const slots=['bucket'];restoreItemSlots(slots);selected=0;renderInventory();
   const q=this.positionFor('water',1);scoopBucket(q);
   const blocked=[inventory.bucket,inventory.water_bucket,heldItem(),blocks.has(key(q.x,q.y,q.z))];
   inventory.bucket=1;syncInventoryStacks();scoopBucket(q);
   return {blocked,sameSlot:[selected,heldItem(),inventory.bucket,inventory.water_bucket,blocks.has(key(q.x,q.y,q.z))]};
  },
  reservedCraft(){
   this.setup();
   for(const id of Object.keys(inventory))inventory[id]=0;
   Object.assign(inventory,{wood:1,stone:64*107});
   const slots=Array(36).fill(null);slots[14]='wood';restoreItemSlots(slots);renderInventory();
   placeCraftStack(0,14);
   const before=inventorySpace('sand');
   clearCraftCells();renderInventory();
   return [before,inventory.wood,inventory.stone];
  },
  texture(){
   const data=mats.obsidian.map.image.getContext('2d').getImageData(0,0,16,16).data;
   return [new Set(Array.from({length:256},(_,i)=>data.slice(i*4,i*4+3).join(','))).size,Math.max(...Array.from({length:256},(_,i)=>Math.max(...data.slice(i*4,i*4+3))))];
  }
 };
`;
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const p=await browser.newPage({viewport:{width:845,height:430},hasTouch:true,isMobile:true}),errors=[];
  p.setDefaultTimeout(8000);p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{const u=new URL(r.request().url()),f=path.join(base,u.pathname);if(u.origin!==origin||!fs.existsSync(f))return r.abort();
   if(u.pathname.endsWith('/game.html'))return r.fulfill({contentType:'text/html',body:fs.readFileSync(f,'utf8').replace('applyAndSaveSettings();window.__blockWorldEngineReady',hook+'\napplyAndSaveSettings();window.__blockWorldEngineReady')});
   return r.fulfill({path:f,contentType:'application/javascript'});
  });
  await p.goto(origin+'/game2/game.html');await p.waitForFunction(()=>window.__blockWorldEngineReady);
  await p.locator('#createWorld').tap();await p.locator('#newWorld').tap();await p.selectOption('#worldSize',{index:0});await p.fill('#worldSeed','bw57-stable-slots');await p.locator('#startWorld').tap();
  await p.locator('#mainMenu').waitFor({state:'hidden'});
  await p.evaluate(()=>slotsQA.setup());
  await p.locator('#inventoryBtn').tap();
  const slot=i=>p.locator('#inventoryGrid [data-item-index="'+i+'"]');
  const box10=await slot(10).boundingBox(),box14=await slot(14).boundingBox();
  await slot(9).tap();await slot(13).tap();
  let s=await p.evaluate(()=>slotsQA.state());
  assert.deepEqual([s.slots[9],s.slots[10],s.slots[13],s.slots[14]],[null,'sand','stone','wood']);
  assert.deepEqual(await slot(10).boundingBox(),box10);assert.deepEqual(await slot(14).boundingBox(),box14);
  await p.evaluate(()=>slotsQA.prepareCraft());
  await p.locator('#craftOutput').tap();
  s=await p.evaluate(()=>slotsQA.state());
  assert.deepEqual([s.slots[0],s.slots[1],s.slots[3],s.slots[10],s.slots[13],s.slots[14],s.planks,s.wood],['iron_axe','planks','bucket','sand','stone','wood',4,2]);
  assert.deepEqual(await p.evaluate(()=>slotsQA.savedOrder()),s.slots);
  await p.locator('#closeInventory').tap();
  const afterCraft=s.slots;
  await p.reload();await p.waitForFunction(()=>window.__blockWorldEngineReady);
  assert.deepEqual((await p.evaluate(()=>slotsQA.state())).slots,afterCraft);
  await p.evaluate(()=>{window.requestAnimationFrame=()=>0;document.dispatchEvent(new Event('blockworld:continue'))});

  let [water,source]=await p.evaluate(()=>slotsQA.collect('water'));
  assert.deepEqual([water.active,water.held,water.bucket,water.water,source],[3,'water_bucket',2,1,false]);
  let [empty,poured]=await p.evaluate(()=>slotsQA.pour('water'));
  assert.deepEqual([empty.active,empty.held,empty.bucket,empty.water,poured],[3,'bucket',3,0,'water_source']);
  let [lava,lavaSource]=await p.evaluate(()=>slotsQA.collect('lava'));
  assert.deepEqual([lava.active,lava.held,lava.bucket,lava.lava,lavaSource],[3,'lava_bucket',2,1,false]);
  const [unfilled,placedLava]=await p.evaluate(()=>slotsQA.pour('lava'));
  assert.deepEqual([unfilled.active,unfilled.held,unfilled.bucket,unfilled.lava,placedLava],[3,'bucket',3,0,'lava_source']);
  assert.equal(unfilled.slots[13],'stone');assert.equal(unfilled.slots[10],'sand');
  assert.deepEqual(await p.evaluate(()=>slotsQA.reservedCraft()),[0,1,64*107]);
  assert.deepEqual(await p.evaluate(()=>slotsQA.overflow()),{blocked:[64,0,'bucket',true],sameSlot:[0,'water_bucket',0,1,false]});
  assert.deepEqual(await p.evaluate(()=>slotsQA.texture()),[8,125]);assert.deepEqual(errors,[]);
  console.log('Stable inventory cells and world save; craft hotbar; reserve; water, lava, full inventory and obsidian');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
