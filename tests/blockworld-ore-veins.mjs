import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const path=process.argv[2]||new URL('../game2/game.html',import.meta.url);
const file=readFileSync(path,'utf8');
const source=file.slice(file.indexOf('let terrainSeed='),file.indexOf('function pickSpawn('));
const key=(x,y,z)=>x+','+y+','+z;
const directions=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const mineral=(t)=>t?.endsWith('_ore');
function createWorld(generator,dimension,seed){
 const context=vm.createContext({worldRadius:32,worldMinY:-65,worldMaxY:32,savedWorldMeta:{generator,dimension},key,worldEditMap:new Map(),strongholdCells:new Map(),villageBlocks:new Map()});
 vm.runInContext(source+`
 terrainSeed=seedNumber(${JSON.stringify(seed)});seededTerrain=true;
 this.inspect={terrainType,virtualBlockType,heightAt,biomeAt,isCaveBlock,ore:(...p)=>typeof oreVeinType==='function'&&oreVeinType(...p)};
 `,context);
 return context;
}
function survey(world,reverse=false,capture=false){
 const t=world.inspect, dims=Array.from({length:64},(_,i)=>i-32);
 if(reverse)dims.reverse();
 const map=new Map();
 for(const x of dims)for(const z of dims){
  const h=t.heightAt(x,z),biome=t.biomeAt(x,z);
  for(let y=world.savedWorldMeta.dimension==='nether'?-28:-65;y<=Math.max(5,h);y++){
   const block=t.terrainType(x,y,z,h,biome);
   if(capture||mineral(block))map.set(key(x,y,z),block);
  }
 }
 return map;
}
const signature=(map)=>createHash('sha256').update([...map.entries()].map(([p,v])=>p+':'+v).sort().join(';')).digest('hex');
const oldOver=createWorld(6,'overworld','ore-veins-regression');
const oldNether=createWorld(6,'nether','ore-veins-regression');
const oldOverObserved=survey(oldOver,false,true),oldNetherObserved=survey(oldNether,false,true);
if(process.env.PRINT_LEGACY){
 console.log(signature(oldOverObserved));console.log(signature(oldNetherObserved));process.exit(0);
}
assert.ok([...oldOverObserved.values()].includes('gold_ore'),'gold replaces copper in legacy worlds');
assert.ok(![...oldOverObserved.values()].includes('copper_ore'),'legacy terrain no longer contains copper');
const legacyLayout=new Map([...oldOverObserved].map(([pos,t])=>[pos,t==='gold_ore'?'copper_ore':t]));
assert.equal(signature(legacyLayout),'042f10cafe38f72c18c28edf1d75e84507b366e4566c5a17294d001487a097cb','old overworld preserves its layout, with gold in the same cells');
assert.equal(signature(oldNetherObserved),'1c959f4d442e62647398bef7ae7dae239b8b2f2fad407ec3bcb093561ce71010','old Nether still generates identical blocks');
const newer=createWorld(7,'overworld','ore-veins-regression');
const newNether=createWorld(7,'nether','ore-veins-regression');
const expectedTypes=[['coal_ore','iron_ore','gold_ore','redstone_ore','lapis_ore','diamond_ore'],['coal_ore','iron_ore','quartz_ore']];
for(const [i,w] of [newer,newNether].entries()){
 const n=survey(w),r=survey(createWorld(7,w.savedWorldMeta.dimension,'ore-veins-regression'),true);
 assert.equal(signature(n),signature(r),'same ore locations regardless of generation order / cache eviction');
 let crossChunk=0;
 for(const [p,typ] of n){
  const [x,y,z]=p.split(',').map(Number);
  assert.ok(directions.some(([dx,dy,dz])=>n.get(key(x+dx,y+dy,z+dz))===typ),p+' belongs to a contiguous vein');
  if(directions.some(([dx,dy,dz])=>n.get(key(x+dx,y+dy,z+dz))===typ&&(Math.floor((x+dx)/8)!==Math.floor(x/8)||Math.floor((z+dz)/8)!==Math.floor(z/8))))crossChunk++;
  assert.equal(w.inspect.ore(x,y,z),typ,'terrain query and generated vein agree exactly');
  const prior=(i?oldNetherObserved:oldOverObserved).get(p);
  assert.ok(prior!==null&&prior!=='bedrock'&&prior!=='obsidian'&&prior!=='water'&&prior!=='nether_lava',p+' cannot fill an empty cave or overwrite another protected terrain type');
 }
 assert.ok(crossChunk>0,'ore veins can cross actual chunk boundaries');
 for(const typ of expectedTypes[i])assert.ok([...n.values()].includes(typ),typ+' present in sample');
 assert.ok(n.size/(32*2*32*2*(i?30:65))<.045,'ore caps at a modest percentage of stone mass');
 const [p,ore]=n.entries().next().value, [x,y,z]=p.split(',').map(Number);
 assert.equal(w.inspect.virtualBlockType(x,y,z),ore);
 w.worldEditMap.set(p,{op:'del'});
 assert.equal(w.inspect.virtualBlockType(x,y,z),null,'a mined vein block does not reappear');
 w.worldEditMap.set(p,{op:'add',type:'planks'});
 assert.equal(w.inspect.virtualBlockType(x,y,z),'planks','player build wins over generated ore');
 console.log(w.savedWorldMeta.dimension,n.size+' ore blocks',crossChunk+' cross-chunk neighboring ore cells');
}
assert.notEqual(signature(survey(newer)),signature(survey(createWorld(7,'overworld','a-different-seed'))),'different seeds have different veins');
console.log('Passed: legacy parity, contiguous ore deposits, world seed, chunk order, protected terrain, and saved edits.');
