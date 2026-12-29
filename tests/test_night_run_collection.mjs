// node --experimental-default-type=module tests/test_night_run_collection.mjs
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cars, getCar} from '../game/night-run/car-catalog.js?v=2';
import {vehicle} from '../game/night-run/race-model.js?v=2';
import {showroomVehicle} from '../game/night-run/showroom-model.js?v=2';
import {tuningStats} from '../game/night-run/tuning.js?v=2';
import {plans, rearLayout} from '../game/night-run/coachwork.js?v=1';
import {Race} from '../game/night-run/sim.js?v=9';

const legacy='vortex ember frost onyx titan nomad mirage pulse specter sable aurora comet'.split(' ');
assert.deepEqual(cars.slice(0,12).map(c=>c.id),legacy);
assert.deepEqual(cars.slice(0,12).map(c=>c.price),[0,450,700,950,1250,1450,1850,2200,2700,3200,4200,5500]);
assert.equal(new Set(cars.map(c=>c.id)).size,cars.length);
assert.equal(getCar('constructor').id,'vortex');
assert.equal(rearLayout('__proto__'),null);
const extra=cars.slice(12);
assert(extra.length>=30);
assert.equal(new Set(extra.map(c=>c.price)).size,extra.length);
assert.equal(new Set(extra.map(c=>JSON.stringify(c.stats))).size,extra.length);
assert.deepEqual(new Set(extra.map(c=>c.tier)),new Set([0,1,2,3]));
const geometry=[new Set(),new Set(),new Set()];
const ranges=geometry.map(()=>[Infinity,0]);
function check(parts,lod){
  const hash=createHash('sha256'),lamps=createHash('sha256');
  let tris=0,minY=Infinity,maxY=-Infinity,front=0,tail=0;
  for(const {geo,key} of parts){
    const p=geo.attributes.position;
    assert.equal(p.count%3,0);
    for(const a of Object.values(geo.attributes)){
      assert.equal(a.count,p.count);assert(a.array.every(Number.isFinite));
    }
    tris+=p.count/3;
    const xyz=p.array;
    if(key==='coat')hash.update(xyz);
    for(let i=0;i<xyz.length;i+=3){
      assert(Math.abs(xyz[i])<1.5&&Math.abs(xyz[i+2])<2.87);
      minY=Math.min(minY,xyz[i+1]);maxY=Math.max(maxY,xyz[i+1]);
      if(key==='light'){
        if(xyz[i+2]>1.47)tail++;
        else if(xyz[i+2]<-1)front++;
      }
    }
    if(key==='light')lamps.update(xyz);
    geo.dispose();
  }
  assert(minY>=-.004&&minY<.012&&maxY>1&&maxY<2.3);
  assert(front>=3&&tail>=3);
  assert(parts.length<=(lod===2?10:5));
  assert(tris<[10500,16500,28500][lod]);
  ranges[lod][0]=Math.min(ranges[lod][0],tris);ranges[lod][1]=Math.max(ranges[lod][1],tris);
  return {tris,shell:hash.digest('hex'),lamps:lamps.digest('hex')};
}
const signatures=new Set();
for(const car of cars){
  const id=car.id;
  assert(Object.hasOwn(plans,id)&&rearLayout(id).z>0);
  assert(car.price>=0&&car.price<=5500);
  const stock=tuningStats(id,{});
  if(car.kg)assert.equal(stock.weight,car.kg);
  for(const k of Object.keys(car.stats)){
    assert(stock[k]>=.9&&stock[k]<=Math.max(...cars.slice(0,12).map(c=>c.stats[k])));
  }
  const light=check(vehicle(id,{lite:true}),0);
  const road=check(vehicle(id),1);
  const full=check(showroomVehicle(id),2);
  assert(light.tris<road.tris&&road.tris<full.tris);
  [light,road,full].forEach((v,i)=>geometry[i].add(v.shell));
  signatures.add(road.lamps);
  const v={bodykit:3,spoiler:3,wheels:3,cooling:5,gear:5,stance:5,rubber:5};
  const race=new Race(0,{carId:id,stats:stock,tuningVisuals:v});
  race.step(.1,{boost:true});assert(race.d>0);
  assert.equal(race.carId,id);assert.deepEqual(race.tuningVisuals,v);
  const kit=check(vehicle(race.carId,race.tuningVisuals),1);
  assert.notEqual(kit.shell,road.shell);
  assert.notEqual(check(showroomVehicle(id,v),2).shell,full.shell);
  assert.equal(check(showroomVehicle(id,{...v,lite:true}),0).shell,check(vehicle(id,{...v,lite:true}),0).shell);
}
for(const batch of [...geometry,signatures])assert.equal(batch.size,cars.length);
console.log('PASS',legacy.length,'legacy ids,',cars.length,'distinct coachworks and lights, 3 LODs, kits, bounds and tuning. Triangle ranges',ranges);
