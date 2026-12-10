const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const base=path.resolve(__dirname,'..');
const injection=`window.wellQA=()=>{
 const v=villagePlans[0];
 if(!v)throw new Error('Test seed did not produce a village');
 const {x,y,z}=v;
 const read=(dx,dy,dz)=>blocks.get(key(x+dx,y+dy,z+dz))?.userData.type??null;
 camera.position.set(x,y+3.15,z+.1);streamChunks(true);
 const shaft=[-3,-2,-1,0].map(dy=>read(0,dy,0)),rim=[0,1].map(dy=>read(2,dy,0));
 camera.lookAt(x,y+.4,z);const scoop=bucketAimSource()?.kind??null;
 const planks={x,y:y-1,z,type:'planks',op:'add'},hole={x:x+2,y:y+1,z,op:'del'};
 worldEditMap.set(key(planks.x,planks.y,planks.z),planks);worldEditMap.set(key(hole.x,hole.y,hole.z),hole);
 const chunks=new Set([chunkKey(x,z),chunkKey(x+2,z)]);
 for(const id of chunks){unloadChunk(id);generateChunk(...id.split(',').map(Number))}
 return {shaft,rim,scoop,preservedAdd:read(0,-1,0),preservedDelete:read(2,1,0)};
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
  const results=await page.evaluate(()=>wellQA());
  assert.deepEqual(results,{shaft:['stone','water','water','water'],rim:['stone','stone'],scoop:'water',preservedAdd:'planks',preservedDelete:null});
  assert.deepEqual(errs,[]);console.log('Village well depth, rim, bucket access and preserved edits:',results);
 } finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
