const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const base=path.resolve(__dirname,'..');
const injection=`
window.fenceQA=()=>{
 const x=Math.round(camera.position.x),z=Math.round(camera.position.z),y=Math.max(15,heightAt(x,z)+5);
 function put(a,b,t){const k=key(x+a,y,z+b),m=blocks.get(k);if(m)removeBlockNoSave(m);if(t)addBlock(x+a,y,z+b,t)}
 const shape=()=>fenceShapeAt(x,y,z);
 for(const [a,b] of [[0,0],[1,0],[-1,0],[0,1],[0,-1]])put(a,b,null);
 put(0,0,'fence_x');const post=shape();put(1,0,'fence_z');put(-1,0,'fence');const line=shape();
 put(0,1,'fence');const tee=shape();put(0,-1,'fence');const cross=shape();
 const record=blocks.get(key(x,y,z)),list=[record],m=promoteBlock(record,list,0);
 visibleBlocks=list;batchesDirty=true;refreshRenderBatches();
 const batch=renderBatches.get(cross),visual=batch?.geometry.groups.length===9&&batch.material===planksMat;
 put(-1,0,null);const broken=shape();batchesDirty=true;refreshRenderBatches();
 const refreshed=m.geometry===blockGeometry(broken);
 return {post,line,tee,cross,broken,visual,refreshed,solid:blockCollisionBoxes(x,y,z)[0].extent.y===.75,same:mats.fence===mats.fence_x&&mats.fence===mats.fence_z};
};
`;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || chromium.executablePath(),args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:812,height:375},hasTouch:true,isMobile:true,deviceScaleFactor:2});
  const errs=[]; page.on('pageerror',e=>errs.push(e.message));page.on('console',m=>{if(m.text().includes('Block World startup failed'))errs.push(m.text())});
  await page.route('**/*',async r=>{const u=new URL(r.request().url());if(u.hostname!=='bw.test')return r.abort();const p=path.join(base,u.pathname);if(!fs.existsSync(p))return r.fulfill({status:404,body:''});if(u.pathname.endsWith('game.html'))return r.fulfill({body:fs.readFileSync(p,'utf8').replace('applyAndSaveSettings();window.__blockWorldEngineReady',injection+'\napplyAndSaveSettings();window.__blockWorldEngineReady'),contentType:'text/html; charset=utf-8'});return r.fulfill({path:p,contentType:'application/javascript'});});
  await page.goto('http://bw.test/game2/game.html');await page.waitForFunction(()=>window.__blockWorldEngineReady,{timeout:20000});
  await page.click('#createWorld');await page.click('#newWorld');await page.locator('#worldSize').selectOption({index:0});await page.locator('#worldSeed').fill('pickup-v50-smoke');await page.click('#startWorld');await page.waitForFunction(()=>readBlockWorldChallengeStats([]).inWorld);

  const out=await page.evaluate(()=>fenceQA());
  assert.deepEqual(out,{post:'fence@0',line:'fence@3',tee:'fence@7',cross:'fence@15',broken:'fence@13',visual:true,refreshed:true,solid:true,same:true});
  assert.deepEqual(errs,[]);console.log('Fences: legacy and new, arms, instancing, break refresh, collision.');
 } finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
