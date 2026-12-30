const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const base=path.resolve(__dirname,'..'),origin='https://bw.test';
const hook=`
 window.recipeQA={
  setup(){
   window.requestAnimationFrame=()=>0;
   for(const id of Object.keys(inventory)) inventory[id]=0;
   Object.assign(inventory,{wood:3,planks:5,crimson_planks:2,stone:8,stick:2});
   restoreItemSlots(['wood','planks','crimson_planks','stone','stick']);
   renderInventory();
  },
  recipe(name){return recipes.findIndex(r=>r.name===name)},
  state(){return {inventory: {...inventory},cells:craftCells.slice(),counts:cellCounts().slice(),stock:inventoryWithCraft(),recipe:currentRecipe()?.name,workbench:workbenchOpen}},
  openBench(){
   const x=Math.round(camera.position.x)+2,y=Math.round(camera.position.y-1),z=Math.round(camera.position.z);
   const m=blocks.get(key(x,y,z));if(m)removeBlockNoSave(m);addBlock(x,y,z,'crafting_table');
   openWorkbench({object:blocks.get(key(x,y,z))});
  },
  reRender(){renderInventory()},
  drawStats(){return [...surfaces.values()].filter(b=>b.mesh?.visible).map(b=>[b.mesh.id,b.mesh.instanceMatrix.version,b.mesh.geometry.attributes.bwCornerGlow?.version||0])},
  rebuild(){batchesDirty=true;refreshRenderBatches();return this.drawStats()},
  performance(){
   this.rebuild();const before=this.drawStats();let elapsed=0;
   for(let i=0;i<3;i++){const start=performance.now();this.rebuild();elapsed+=performance.now()-start}
   const after=this.drawStats(),prior=new Map(before.map(b=>[b[0],b]));
   return {batches:before.length,reuploaded:after.filter(b=>prior.get(b[0])?.[1]!==b[1]||prior.get(b[0])?.[2]!==b[2]).length,elapsed}
  }
 };
`;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||chromium.executablePath(),args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const p=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true,deviceScaleFactor:2});
  p.setDefaultTimeout(60000);const errors=[];p.on('pageerror',e=>{
   // Existing storefront eval error in retail/web/mini.js is outside Block World.
   if(e.stack?.includes('/retail/web/mini.js'))return;errors.push(e.message);console.error('pageerror',e.stack)
  });
  await p.route('**/*',async route=>{const u=new URL(route.request().url()),f=path.join(base,u.pathname);if(u.origin!==origin||!fs.existsSync(f))return route.abort();
   if(u.pathname==='/game2/game.html'){let html=fs.readFileSync(process.env.BW_BASE_FILE||f,'utf8');return route.fulfill({contentType:'text/html',body:html.replace('applyAndSaveSettings();window.__blockWorldEngineReady',hook+'\napplyAndSaveSettings();window.__blockWorldEngineReady')})}
   return route.fulfill({path:f});
  });
  await p.goto(origin+'/index.html');await p.evaluate(()=>{showPage('game');openLibraryGame2()});
  const iframe=await (await p.locator('#libraryGameFrame2 iframe').elementHandle()).contentFrame();
  await iframe.waitForURL('**/game2/game.html?*');
  await iframe.waitForFunction(()=>window.__blockWorldEngineReady);
  await iframe.locator('#createWorld').tap();await iframe.locator('#newWorld').tap();
  await iframe.selectOption('#worldSize','small');await iframe.fill('#worldSeed','recipe-grid-v74');await iframe.locator('#startWorld').tap();
  await iframe.locator('#mainMenu').waitFor({state:'hidden'});await iframe.waitForTimeout(500);
  await iframe.evaluate(()=>recipeQA.setup());
  const perf=await iframe.evaluate(()=>recipeQA.performance());
  assert.ok(perf.batches>0,JSON.stringify(perf));console.log('Identical terrain batches, 3 rebuilds:',perf);
  if(process.env.BW_BASE_FILE)return;
  assert.equal(perf.reuploaded,0);
  await iframe.locator('#inventoryBtn').tap();
  assert.ok(await iframe.locator('#inventoryGrid .invslot').count()>=27,'bag rendered on first open');
  const select=async name=>{const i=await iframe.evaluate(name=>recipeQA.recipe(name),name);assert.ok(i>=0,name);return iframe.locator('[data-recipe-index="'+i+'"]').tap()};
  const state=()=>iframe.evaluate(()=>recipeQA.state());
  assert.equal(await iframe.locator('#craftLabel').textContent(),'Крафт');
  assert.equal(await iframe.locator('#recipeBook em').filter({hasText:/[23]×[23]/}).count(),0);
  // Click book: one ingredient in the grid, nothing created yet.
  await select('4 доски');
  let s=await state();assert.deepEqual([s.inventory.wood,s.inventory.planks,s.stock.wood,s.cells.filter(Boolean),s.recipe],[2,5,3,['wood'],'4 доски']);
  assert.equal(await iframe.locator('#craftOutput').isEnabled(),true);
  // Moving the same ingredients and selecting a slot does not rebuild the book.
  await iframe.evaluate(()=>{window.recipeCardNode=document.querySelector('[data-recipe-index]');recipeQA.reRender()});
  assert.equal(await iframe.evaluate(()=>window.recipeCardNode===document.querySelector('[data-recipe-index]')),true);
  await select('4 доски');s=await state();assert.deepEqual([s.inventory.wood,s.inventory.planks,s.cells.filter(Boolean)],[2,5,['wood']]);
  await iframe.locator('#craftOutput').tap();s=await state();
  assert.deepEqual([s.inventory.wood,s.inventory.planks,s.cells.filter(Boolean)],[2,9,[]]);
  assert.equal(await iframe.locator('#craftOutput').isDisabled(),true);
  // Replacing a prefilled recipe gives old ingredients back; wrong station changes nothing.
  await select('4 палки');s=await state();assert.equal(s.inventory.planks,7);
  await select('Верстак');s=await state();assert.equal(s.inventory.planks,5);assert.equal(s.inventory.crafting_table,0);
  await select('Печь');assert.deepEqual((await state()).cells,s.cells);
  await iframe.locator('#closeInventory').tap();
  s=await state();assert.deepEqual([s.inventory.planks,s.cells.filter(Boolean)],[9,[]]);
  // A real 3x3 station with the actual workbench UI and shaped output.
  await iframe.evaluate(()=>recipeQA.openBench());await iframe.locator('#inventory.open').waitFor();
  assert.equal(await iframe.locator('#craftLabel').textContent(),'Верстак');
  await select('Печь');s=await state();
  assert.deepEqual([s.inventory.stone,s.inventory.furnace,s.cells.filter(Boolean).length,s.cells[4],s.recipe],[0,0,8,null,'Печь']);
  await iframe.locator('#craftOutput').tap();s=await state();assert.deepEqual([s.inventory.furnace,s.cells.filter(Boolean)],[1,[]]);
  await iframe.locator('#closeInventory').tap();await iframe.evaluate(()=>window.saveBlockWorldNow());
  const saved=await state();await Promise.all([p.waitForEvent('framenavigated',{predicate:f=>f===iframe}),iframe.evaluate(()=>location.reload())]);await iframe.waitForLoadState('domcontentloaded');await iframe.waitForFunction(()=>window.__blockWorldEngineReady);
  s=await state();assert.equal(s.inventory.wood,saved.inventory.wood);assert.equal(s.inventory.planks,saved.inventory.planks);assert.equal(s.inventory.furnace,1);
  assert.deepEqual(errors,[]);
  console.log('PASS storefront+mobile: recipe selection, explicit single craft, station validation, returned ingredients, card reuse, save/reload.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
