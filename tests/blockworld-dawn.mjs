// Node 18+ • no network, DOM shim, storage or npm dependencies.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(process.argv[2]||new URL('../game2/game.html',import.meta.url),'utf8');
const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const terrain=section('let terrainSeed=','function pickSpawn(');
function world(seed){
 const src=vm.createContext({savedWorldMeta:{generator:13,dimension:'overworld'},worldRadius:128,worldMinY:-65,worldMaxY:32,
  key:(x,y,z)=>[x,y,z].join(','),villageBlocks:new Map(),worldEditMap:new Map(),strongholdCells:new Map(),villageGroundOverrides:new Map(),seed});
 vm.runInContext(terrain+';terrainSeed=seedNumber(seed);seededTerrain=true;this.at=valley;this.block=terrainType;this.v=virtualBlockType',src);return src
}
const seen=new Set();let maxSlope=0,steep=0,total=0;
const seeds=['Рассвет','Янтарь','Termez','Залив','Сосны','Маяк'];
for(const seed of seeds){
 const a=world(seed),b=world(seed);
 const probe=[...Array(128)].map((_,i)=>[i-64,Math.round(30*Math.sin(i*.2))]);
 const sample=probe.map(([x,z])=>a.at(x,z));
 assert.equal(JSON.stringify(sample),JSON.stringify(probe.reverse().map(([x,z])=>b.at(x,z)).reverse()),'stable across chunk order');
 assert.equal(a.at(0,0).height,8);
 for(let x=-96;x<96;x++)for(let z=-96;z<96;z++){
  const t=a.at(x,z);
  seen.add(t.kind);assert.ok(t.height>=1&&t.height<=22);
  for(const n of [a.at(x,z+1),a.at(x+1,z)]){
   const slope=Math.abs(t.height-n.height);total++;
   if(slope>2)steep++;
   maxSlope=Math.max(maxSlope,slope)
  }
 }
 console.log(seed,a.at(0,0).kind,a.at(2,-5).kind,a.at(7,-9).kind,a.at(0,-13).kind,a.at(-8,-9).kind);
}
assert.ok(steep/total<.01);
assert.equal(seen.size,8);
const smelt=vm.runInNewContext('('+section('function stepFurnace(','function updateFurnace(')+')',{furnaceSmelts:{iron_ore:'iron_ingot'}});
const slot={input:'iron_ore',inputCount:4,fuel:'coal',fuelCount:1,burn:0,output:null,progress:0,outputCount:0};
smelt(slot,11);assert.equal(slot.outputCount,1);
smelt(slot,86400);assert.equal(slot.outputCount,4);assert.equal(slot.fuelCount,0);
const full={...slot,outputCount:64,input:'iron_ore',inputCount:1,fuel:'coal',fuelCount:1};
smelt(full,86400);assert.equal(full.inputCount,1);assert.equal(full.fuelCount,1);
console.log([...seen].sort(),{total,steep,maxSlope},'Passed generator 13, seed order, terrain bounds and furnace checks.');
