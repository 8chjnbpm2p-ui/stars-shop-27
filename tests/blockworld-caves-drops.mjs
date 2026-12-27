
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const full=readFileSync(new URL('../game2/game.html',import.meta.url),'utf8');
const body=(a,b)=>full.slice(full.indexOf(a),full.indexOf(b,full.indexOf(a)+a.length));
const files=[
 body('const drops=[],DROP_LIFETIME','const blockParticles='),
 body('let mobNight=false,lastNetherHostileSpawn','function nudgeMobContact'),
 body('function updateDroppedItems','function combatTarget'),
 body('function spawnNightWave','function tickMobs')
];
let now=1000, day=0x8cccf0, map=new Map(), worldMaxY=64, removed=[], processed=[];
const set=(x,y,z,type)=>map.set(x+','+y+','+z,type);
const scene={add(){},remove(){},background:{lerp(_b,a){this.dark=a}},fog:{color:{copy(){return this},lerp(){return this}},near:5,far:24}};
const sandbox={
 performance:{now:()=>now}, worldNow:()=>now, worldRole:()=>sandbox.onlineRole, camera:{position:{x:0,y:4,z:0}},renderDistance:20,
 residentCell:(x,y,z)=>map.get(x+','+y+','+z)||null,heightAt:()=>12,liquidKind:t=>t==='water',stairType:()=>false,trapdoorType:()=>false,ladderType:()=>false,torchType:t=>/^torch(?:_[pn][xz])?$/.test(t||''),worldMaxY,worldMinY:-64,
 scene, THREE:{Color:class {},MathUtils:{lerp:(a,b,t)=>a+(b-a)*t}},sun:{intensity:2},moonLight:{intensity:1},hemi:{intensity:1.8},fillLight:{intensity:.28},
 consumeDrop(d){removed.push(d.userData.type); const i=sandbox.test.drops.indexOf(d);if(i>=0)sandbox.test.drops.splice(i,1)},
 isChunkLoadedAt:(x)=>x<30,onlineRole:'offline',remotePlayers:new Map(),experienceDropType:'experience_orb',
 EYE_HEIGHT:1.65,playerDead:true,localSleeping:false,advanceDrop(d){processed.push(d.userData.type)},
 tests:null,isEndWorld:()=>false,openPasture:()=>true,waterAt:(x,y,z)=>map.get([Math.round(x),Math.floor(y),Math.round(z)].join(","))==="water",mobs:[],isNetherWorld:()=>false,gameMode:'survival',worldRadius:64,seededTerrain:false,SEA_LEVEL:0,torchBlocks:new Set(),furnaceStates:new Map(),furnaceIsLit:()=>false,blockLightPosition:m=>m.position,blocks:new Map(),
 removeMob(m){ const i=sandbox.mobs.indexOf(m);if(i>=0)sandbox.mobs.splice(i,1) },mobHitsBlocks:()=>false,
 spawnMob(x,z,type){const m={g:{position:{x,y:12,z}},type,hostile:['zombie','skeleton','spider','creeper'].includes(type)};sandbox.mobs.push(m);return m}
};
vm.runInNewContext(files.join('\n')+'\nthis.test={drops,MAX_GROUND_DROPS,dropAge,makeGroundDropRoom,caveColumnAt,hasSkyAt,caveSpawnSpot,updateCaveLighting,mobInSun,updateDroppedItems,tickCaveSpawns,spawnNightWave}',sandbox);
const t=sandbox.test;
assert.equal(t.caveColumnAt(0,4,0),false,'open daytime shaft');
set(0,8,0,'glass');assert.equal(t.caveColumnAt(0,4,0),false,'glass passes daylight');
for(const [x,z] of [[0,0],[-1,0],[1,0],[0,-1],[0,1]])set(x,8,z,'stone');
assert.equal(t.caveColumnAt(0,4,0),true,'below a stone roof');
const lightFrame=()=>{sandbox.hemi.intensity=1.8;sandbox.sun.intensity=2;return t.updateCaveLighting(1/60,now+=1000/60)};
assert.equal(lightFrame(),false,'entry does not instantly darken');
assert.ok(sandbox.hemi.intensity>1.72);
for(let i=0;i<140;i++)lightFrame();
assert.ok(sandbox.hemi.intensity>1.8*.31&&sandbox.hemi.intensity<1.8*.33,'deep cave keeps about a third of surface ambient light');
assert.ok(sandbox.sun.intensity<.02,'direct sunlight still does not reach deep caves');
assert.ok(scene.background.dark>.98);
sandbox.hemi.intensity=.38;sandbox.sun.intensity=0;t.updateCaveLighting(1/60,now+=1000/60);assert.ok(sandbox.hemi.intensity>.53,'unlit cave keeps minimum ambient at night');
sandbox.camera.position.x=15;
for(let i=0;i<145;i++)lightFrame();
assert.ok(sandbox.hemi.intensity>1.79,'surface brightness returns smoothly');
sandbox.camera.position.x=0;
const covered={g:{position:{x:0,y:3.5,z:0}}};assert.equal(t.mobInSun(covered,now),false);
const exposed={g:{position:{x:15,y:12.5,z:0}}};assert.equal(t.mobInSun(exposed,now),true);
set(0,3,0,'stone');assert.equal(t.caveSpawnSpot(0,4,0,'zombie',[],[]),true);
assert.equal(t.caveSpawnSpot(0,4,0,'zombie',[],[{x:3,y:4,z:0}]),false,'torch blocks spawning');
set(2,4,0,'stone');assert.equal(t.caveSpawnSpot(0,4,0,'zombie',[],[{x:3,y:4,z:0}]),true,'stone wall blocks torch');
set(0,6,0,'stone');assert.equal(t.caveSpawnSpot(0,4,0,'zombie',[],[]),false);assert.equal(t.caveSpawnSpot(0,4,0,'spider',[],[]),true);
for(let x=-12;x<=12;x++)for(let z=-12;z<=12;z++){set(x,2,z,'stone');set(x,8,z,'stone')}
sandbox.playerDead=false;
t.tickCaveSpawns(now+=1000);t.tickCaveSpawns(now+=13000);
assert.equal(sandbox.mobs.length,0,'safe period on entering the cave');
t.tickCaveSpawns(now+=1000);assert.equal(sandbox.mobs.length,1,'one cave mob after the delay');
t.tickCaveSpawns(now+=13000);assert.equal(sandbox.mobs.length,1,'the next mob is delayed too');
for(let i=0;i<5;i++)t.tickCaveSpawns(now+=15000);
assert.equal(sandbox.mobs.length,2,'daytime cave spawning is capped');assert.ok(sandbox.mobs.every(m=>m.g.position.y===2.5&&Math.hypot(m.g.position.x,m.g.position.z)>=7),'mobs spawn on underground floor out of immediate reach');
sandbox.playerDead=true;sandbox.camera.position.x=50;now+=16000;t.tickCaveSpawns(now);assert.equal(sandbox.mobs.length,0,'abandoned cave mobs despawn');
sandbox.camera.position.x=0;
// The optional neutral spawn is independent of the hostile budget.
const checkWave=(limit,message)=>{
 assert.equal(sandbox.mobs.filter(m=>m.hostile).length,limit,message);
 assert.ok(sandbox.mobs.filter(m=>m.type==='enderman').length<=1);
 assert.equal(sandbox.mobs.length,limit+sandbox.mobs.filter(m=>m.type==='enderman').length)
};
t.spawnNightWave(false);checkWave(2,'night wave for a solo player is smaller');
sandbox.onlineRole='host';sandbox.remotePlayers.set('guest',{position:{x:20,y:4,z:20}});
t.spawnNightWave(false);t.spawnNightWave(false);checkWave(3,'night wave respects room cap despite remote players');
sandbox.mobs.length=0;sandbox.remotePlayers.clear();sandbox.onlineRole='offline';
const drop=(type,createdAt,x=0)=>({userData:{type,createdAt,count:1},position:{x,y:2,z:0},rotation:{y:0}});
t.drops.push(drop('diamond_pickaxe',now-10000));
while(t.drops.length<t.MAX_GROUND_DROPS)t.drops.push(drop('dirt',now-9000));
t.makeGroundDropRoom();assert.equal(t.drops.length,191);assert.equal(removed[0],'dirt');assert.equal(t.drops[0].userData.type,'diamond_pickaxe');
t.drops.length=0;t.drops.push(drop('expired',now-300000),drop('distant',now-100,50),drop('close',now-200));
t.updateDroppedItems(.016);assert.deepEqual(removed.slice(1),['expired']);assert.deepEqual(processed,['close']);assert.equal(t.dropAge(t.drops[0].userData,now),.1);
console.log('Passed: cave shade, skylight/daylight, torch and occlusion, daytime spawn/cap/despawn, ground-drop age/cap/physics.');

