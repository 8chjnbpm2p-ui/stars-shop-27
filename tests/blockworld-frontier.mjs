// Node 20+ · deterministic regression tests against the shipped engine.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import * as Ridge from '../game2/frontier.mjs';

const html=readFileSync(process.argv[2]||new URL('../game2/game.html',import.meta.url),'utf8');
function section(a,b){
 const start=html.indexOf(a),end=html.indexOf(b,start+1);
 assert.ok(start>=0&&end>start,a);return html.slice(start,end)
}
const terrain=section('let terrainSeed=','function planVillageWell(');
const key=(x,y,z)=>x+','+y+','+z;
const chunk=(x,z)=>Math.floor(x/8)+','+Math.floor(z/8);
const seeds=['Рассвет','Мороз','Глиняный берег','Termez','Бухта','Янтарь','Сосны','Караван','Лето','Дюны'];
const families=new Set(),ore=new Set(),sizes=new Set();
let towns=0,houses=0;
for(const seed of seeds)for(const r of [64,128,256,512]){
 const g=vm.createContext({worldRadius:r,worldMinY:-65,worldMaxY:32,key,seed,savedWorldMeta:{generator:14,dimension:'overworld'},strongholdCells:new Map(),worldEditMap:new Map()});
 vm.runInContext(terrain+';terrainSeed=seedNumber(seed);seededTerrain=true;this.api={radius:worldRadius,raw:rawHeightAt,random:worldHash,biome:biomeAt,spawn:pickSpawn(),sea:SEA_LEVEL,top:worldMaxY}',g);
 const v=Ridge.settlements(g.api);assert.deepEqual(v,Ridge.settlements(g.api));
 assert.ok(v.length<=6);sizes.add(r*2);
 for(const town of v){
  const {x,z,y}=town;
  assert.ok(v.every(other=>other===town||Math.abs(x-other.x)>62||Math.abs(z-other.z)>56));
  const h=new Map(),b=new Map(),chests=[];
  const base=(x,z)=>h.get(x+','+z);
  Ridge.buildTown(town,{...g.api,ground:(x,z,y)=>h.set(x+','+z,y),set:(x,y,z,t)=>{
   assert.ok(Math.abs(x)<r&&Math.abs(z)<r&&y<32);b.set(key(x,y,z),t)
  },loot:(...a)=>chests.push(a)});
  families.add(town.biome);towns++;
  // A view that intersects a roof must request both eaves and the entire base.
  const fringe=Ridge.townFringe([town],x+5,z+2,16);
  for(const H of town.homes){
   if(Math.hypot(Math.max(0,Math.abs(5-H.x)-H.w-1),Math.max(0,Math.abs(2-H.z)-H.d-1))>16)continue;
   for(let dx=-H.w-1;dx<=H.w+1;dx++)for(let dz=-H.d-1;dz<=H.d+1;dz++){
    const u=x+H.x+dx,v=z+H.z+dz;
    assert.ok(fringe.columns.has(u*2048+v)&&fringe.chunks.has(chunk(u,v)))
   }
  }
  assert.equal(Ridge.townFringe([town],x+70,z,16).chunks.size,0);
  assert.equal(chests.length,8);assert.ok(chests.some(c=>c[3]==='smithy'));assert.equal(b.get(key(x,y,z)),'water');
  for(const house of town.homes){
   const {x:dx,z:dz,w,d,back,y:floor}=house,px=x+dx,pz=z+dz,door=pz-back*d;
   assert.ok(town.homes.every(t=>t===house||Math.abs(dx-t.x)>w+t.w+2||Math.abs(dz-t.z)>d+t.d+2));
   assert.equal(b.get(key(px,floor+1,door)),'door_z_bottom');
   assert.equal(b.get(key(px,floor+2,door)),'door_z_top');
   assert.ok(b.get(key(px+1,floor+1,pz))?.endsWith('_foot'));
   let prev=floor;
   for(let i=pz;i!==z;i-=back){
    const q=base(px,i);
    assert.ok(Math.abs(prev-q)<=1,[seed,dx,dz,i,prev,q]);
    if(Math.abs(i-door)<=1)assert.equal(q,floor);
    if(i!==door)for(const k of [1,2])assert.equal(b.get(key(px,q+k,i)),undefined);
    prev=q
   }
   houses++
  }
 }
 if(r===512){
  for(let x=0;x<20;x++)for(let z=0;z<20;z++)for(let y=-42;y<0;y++)ore.add(g.terrainType(x,y,z))
 }
}
assert.equal(families.size,5);assert.ok(ore.has('tin_ore')&&ore.has('amber_ore'));
console.log({seeds:seeds.length,sizes:[...sizes],towns,houses,styles:[...families]});

const edits=new Ridge.ChunkEdits(chunk);
for(let i=-490;i<490;i++)edits.set(key(i,4,5),{x:i,y:4,z:5,type:'stone'});
assert.equal([...edits.inChunk('-1,0')].length,8);assert.ok(edits.delete('-2,4,5'));
assert.equal([...edits.near(-1,0)].length,23);edits.clear();assert.equal(edits.pages.size,0);
for(const axis of [0,1,2])for(const sign of [-1,1]){
 const c=[.5,.5,.5];c[axis]+=12*sign;
 const eye=[0,0,0];
 assert.equal(Ridge.covered(eye,c,(...p)=>p[axis]===2*sign),true);
 assert.equal(Ridge.covered(eye,c,(...p)=>p[axis]===2*sign&&p[(axis+1)%3]!==0),false)
}

const recipes=section('const recipes=[','let creativeCatalogCount=');
const matcher=section('function normalizeCraftGrid(','function armorSlotForItem(');
const choose=section('const craftMaterial=','const recipes=[');
const station=html.match(/const furnaceSmelts=.+?;/)[0];
const brew=html.match(/const brewChoices=.+?;/)[0];
const check=vm.createContext({Ridge,assert});
vm.runInContext(choose+recipes+matcher+station+brew+section('function stepFurnace(','function updateFurnace(')+`
 let n=0;let craftCells=[],workbenchOpen=false;
 const furnaceOpen=false;
 for(const r of recipes.filter(row=>row.station!=='furnace')){
  const flat=r.pattern?r.pattern.flat():Object.entries(r.ingredients).flatMap(([id,n])=>Array(n).fill(id));
  const bench=r.station==='workbench'||(r.pattern?Math.max(r.pattern.length,...r.pattern.map(x=>x.length))>2:flat.length>4);
  for(const size of bench?[3]:[2,3]){
   workbenchOpen=size===3;craftCells=Array(size*size).fill(null);
   if(r.pattern)r.pattern.forEach((row,j)=>row.forEach((id,i)=>craftCells[j*size+i]=id));
   else flat.forEach((id,i)=>craftCells[i]=id);
   assert.equal(currentRecipe(),r,r.name);n++;
  }
 }
 for(const [input,out] of Object.entries(furnaceSmelts)){
  const f={input,inputCount:2,outputCount:0,progress:0,fuel:'coal',fuelCount:1,burn:0};
  stepFurnace(f,10.1);assert.equal(f.output,out);assert.equal(f.outputCount,1);assert.equal(f.inputCount,1);
  f.outputCount=64;stepFurnace(f,24);assert.equal(f.inputCount,1)
 }
 this.tally={patterns:n,craft:recipes.filter(r=>r.station!=='furnace').length,smelt:Object.keys(furnaceSmelts).length,brew:brewChoices.length};
`,check);
console.log(check.tally);

const bag=vm.createContext({assert});
vm.runInContext(`
 const inventory={stone:62,wood:4},items=Array(108).fill(null),itemCatalog=new Map([['stone',['stone']],['wood',['wood']]]),MAX_INVENTORY_STACKS=108;
 let inventoryMoveFrom,inventorySelectedForCraft,mobileDropSelection,furnacePending,chestPending;
 function saveInventory(){syncInventoryStacks()}function renderInventory(){}function toast(){}
`+section('const portions72=[]','function addItem(')+`
 syncInventoryStacks();assert.ok(split72(9,0));assert.equal(stackCountAt(0),31);
 for(let n=0;n<700;n++){
  inventory.stone=n%180;syncInventoryStacks();
  const i=items.findIndex(it=>it?.[0]==='stone');if(i>=0)split72(i,null,n%3===0);
  const total=items.reduce((sum,v,j)=>sum+(v?.[0]==='stone'?stackCountAt(j):0),0);
  assert.equal(total,inventory.stone);assert.ok(items.every((_,j)=>stackCountAt(j)<=64))
 }
`,bag);
console.log('Stack conservation, chunk edits, walls and openings passed');


const packets=Ridge.receipts(),peer={};let moves=0;
const issue=()=>packets(peer,'furnace',{action:'put',token:'a12345678'},()=>++moves);
assert.equal(issue(),1);assert.equal(issue(),1);assert.equal(moves,1);
const edited=[{x:-512,y:-3,z:511,op:'add',type:'bronze_tile'},{x:-1,y:8,z:-32,op:'del'},{x:3,y:6,z:8,op:'add',type:'leaves',treeId:'green'},{x:8,y:9,z:-25,op:'add',type:'bed_px_head',bedId:'abc'}];
const old={meta:{generator:13},edits:[edited[0]]},fresh={id:'world1',meta:{generator:14},edits:edited};
const encoded=Ridge.encodeWorlds([old,fresh]);
const records=Ridge.decodeWorlds(encoded);
assert.deepEqual(records[0],old);assert.deepEqual(records[1].edits,edited);
assert.deepEqual(Ridge.decodeWorlds(Ridge.encodeWorlds(records))[1].edits,edited);
console.log('Room receipts and per-chunk persistence passed');

{
 const store={s:'[]',getItem(){return this.s},setItem(k,value){this.s=value}};
 const save=(client,id,n)=>Ridge.putWorld(store,'worlds',client.worlds,
   {id,meta:{id,name:'Dawn test',generator:14},inventory:{planks:n},edits:[{x:-9,y:1,z:n,op:'del'}]},client.text);
 const blank={text:'[]',worlds:[]};
 const a=save(blank,'first',4);
 const b=save(blank,'second',13);
 const c=save(a,'first',8);
 assert.equal(save(b,'first',100),null);
 assert.deepEqual(Ridge.decodeWorlds(store.s).map(w=>[w.id,w.inventory.planks,w.edits[0].z]),[['first',8,8],['second',13,13]]);
 assert.throws(()=>Ridge.putWorld(store,'worlds',c.worlds,{id:'a',meta:{id:'b'}},c.text));
 const original=store.s;store.setItem=()=>{throw Error('quota')};
 assert.throws(()=>save(c,'first',12),/quota/);
 assert.equal(store.s,original);assert.equal(c.worlds[0].inventory.planks,8);
 store.s='[]';assert.equal(save(c,'first',16),null);
 console.log('Separate same-name worlds, stale writes, deletion and failed saves passed')
}
