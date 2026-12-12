const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const base=path.resolve(__dirname,'..');
const injection=`
window.enchantQA={open(){
 const x=Math.round(camera.position.x),z=Math.round(camera.position.z),y=Math.floor(camera.position.y)-1;
 this.pos=[x,y,z];
 const old=blocks.get(key(x,y,z));if(old)removeBlockNoSave(old);
 addBlock(x,y,z,'enchanting_table');const station=blocks.get(key(x,y,z));
 camera.position.set(x+1,y+1.9,z);
 for(const [id] of enchantableBase)inventory[id]=0;
 inventory.diamond_sword=1;inventory.lapis=10;setExperience(410);
 itemDurability.diamond_sword=83;syncInventoryStacks();const slot=items.findIndex(i=>i?.[0]==='diamond_sword');
 items[23]=items[slot];if(slot!==23)items[slot]=null;selected=0;
 openSurvivalStation(station.userData);
 const parts=specialBoxes('enchanting_table');
 return {blocks:parts.length,pages:parts.filter(row=>row[6]===3).length,offers:document.querySelectorAll('.ench-offer').length,enabled:document.querySelectorAll('.ench-offer:not(:disabled)').length};
},after(){return {lapis:inventory.lapis,level:Math.floor(experience/10),enchanted:inventory[enchantedID('sharpness',1,'diamond_sword')],slot:items[23]?.[0],wear:itemDurability[enchantedID('sharpness',1,'diamond_sword')]}},bedAndGlow(){
 const [x,y,z]=this.pos;
 const baseY=y+8;
 const place=(a,b,c,type)=>{ const prev=blocks.get(key(a,b,c));if(prev)removeBlockNoSave(prev);if(type)addBlock(a,b,c,type) };
 const rotations=[];
 for(const [i,[dir,[dx,dz]]] of Object.entries(Object.entries(blockDirections).filter(([k])=>['px','nx','pz','nz'].includes(k)))){
  const bx=x+Number(i)*3,bz=z;
  place(bx,baseY,bz,'bed_'+dir+'_foot');place(bx+dx,baseY,bz+dz,'bed_'+dir+'_head');
  const foot={x:bx,y:baseY,z:bz,dx,dz},mob={g:new THREE.Group(),legs:[new THREE.Group()]};
  const player=new THREE.Group(),face=new THREE.Vector3(0,0,-1),head=new THREE.Vector3(0,1.64,0);
  residentSetSleep(mob,foot);applyRemoteSleepPose(player,foot,0);applyRemoteSleepPose(player,foot,1000);
  const target=new THREE.Vector3(bx+dx*1.29,baseY+.27,bz+dz*1.29);
  rotations.push({up:face.clone().applyEuler(mob.g.rotation).y,remoteUp:face.clone().applyEuler(player.rotation).y,
   pillow:head.clone().applyEuler(mob.g.rotation).add(mob.g.position).distanceTo(target),height:mob.g.position.y-baseY});
 }
 const lx=x,lz=z+6, ly=y+8;
 for(let dx=-2;dx<=2;dx++)for(let dz=-2;dz<=2;dz++)for(let dy=-6;dy<=3;dy++)place(lx+dx,ly+dy,lz+dz,null);
 place(lx,ly,lz,'glowstone');
 const light=[...blockLightSources().values()].flat().filter(q=>q.x===lx&&q.y===ly&&q.z===lz);
 const open=[1,2,3,4,5].map(d=>warmLightAt(lx,ly-d,lz,light));
 place(lx,ly-1,lz,'stone');const behind=warmLightAt(lx,ly-2,lz,light);
 return {rotations,open,behind};
},brew(){
 const [x,y,z]=this.pos;const old=blocks.get(key(x,y,z));if(old)removeBlockNoSave(old);
 addBlock(x,y,z,'brewing_stand');openSurvivalStation(blocks.get(key(x,y,z)).userData);
}};
`;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || chromium.executablePath(),args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:812,height:375},hasTouch:true,isMobile:true,deviceScaleFactor:2});
  const errs=[]; page.on('pageerror',e=>errs.push(e.message));page.on('console',m=>{if(m.text().includes('Block World startup failed'))errs.push(m.text())});
  await page.route('**/*',async r=>{const u=new URL(r.request().url());if(u.hostname!=='bw.test')return r.abort();const p=path.join(base,u.pathname);if(!fs.existsSync(p))return r.fulfill({status:404,body:''});if(u.pathname.endsWith('game.html'))return r.fulfill({body:fs.readFileSync(p,'utf8').replace('applyAndSaveSettings();window.__blockWorldEngineReady',injection+'\napplyAndSaveSettings();window.__blockWorldEngineReady'),contentType:'text/html; charset=utf-8'});return r.fulfill({path:p,contentType:'application/javascript'});});
  await page.goto('http://bw.test/game2/game.html');await page.waitForFunction(()=>window.__blockWorldEngineReady,{timeout:20000});
  await page.click('#createWorld');await page.click('#newWorld');await page.locator('#worldSize').selectOption({index:0});await page.locator('#worldSeed').fill('pickup-v50-smoke');await page.click('#startWorld');await page.locator('#mainMenu').waitFor({state:'hidden'});

  const out=await page.evaluate(()=>enchantQA.open());
  assert.deepEqual(out,{blocks:6,pages:2,offers:5,enabled:1});
  assert.match(await page.locator('.ench-stats').innerText(),/Лазурит/);
  assert.equal(await page.locator('.ench-list').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),3);
  if(process.env.BW_ENCHANT_IMAGE)await page.screenshot({path:process.env.BW_ENCHANT_IMAGE});
  await page.locator('.ench-offer').first().click();
  const after=await page.evaluate(()=>enchantQA.after());
  assert.deepEqual(after,{lapis:9,level:40,enchanted:1,slot:'ench_sharpness_1_diamond_sword',wear:83});
  await page.locator('#survivalClose').click();
  assert.equal(await page.locator('#survivalStation').isVisible(),false);
  const {rotations,open,behind}=await page.evaluate(()=>enchantQA.bedAndGlow());
  assert.equal(rotations.length,4);
  for(const p of rotations){assert(p.up>.999&&p.remoteUp>.999,'resident and online player lie face up');assert(p.pillow<.01&&p.height>.2,'resident rests at the pillow');}
  assert(open[0]>.7&&open[4]>.1&&open.every((v,i)=>!i||v<open[i-1]),'a ceiling lamp fades smoothly downward');
  assert.equal(behind,0,'a solid intervening block occludes the lamp');
  await page.evaluate(()=>enchantQA.brew());
  assert.equal(await page.locator('#survivalStation').evaluate(el=>el.classList.contains('enchanting')),false);
  assert.match(await page.locator('#survivalHint').innerText(),/бутылочку у воды/);
  assert.deepEqual(errs,[]);console.log('Enchanting: phone layout, book model, locked tiers, same-slot result and wear; four bed directions, light falloff and occlusion, brewing.');
 } finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
