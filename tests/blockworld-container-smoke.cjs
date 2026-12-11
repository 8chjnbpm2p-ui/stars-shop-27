const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const base=path.resolve(__dirname,'..'),origin='http://localhost';
const hook=`
window.containerQA={
 prepare(){
  window.requestAnimationFrame=()=>0;
  const pos=playerHitFeet(),x=Math.round(pos.x),y=Math.ceil(pos.y)+1,z=Math.round(pos.z);
  function place(a,t){const existing=blocks.get(key(a,y,z));if(existing)removeBlockNoSave(existing);addBlock(a,y,z,t)}
  place(x,'chest');place(x+1,'chest_left_px');place(x+2,'furnace');
  this.p={x,y,z,furnace:key(x+2,y,z)};
  const k=key(x,y,z);chestSlots(k)[0]={id:'stone',count:12};chestSlots(k)[1]={id:'coal',count:3};
  addItem('iron_ore',3);addItem('coal',12);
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
 assert.equal(await p.locator('.equip.shield').count(),0);assert.deepEqual(errors,[]);
 console.log('Container UI: select, move, swap, exact deposit, furnace reorder/fuel, recipes, axes and removed placeholder.');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
