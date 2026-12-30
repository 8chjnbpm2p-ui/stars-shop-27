import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {wheelAngle,wheelTransform,splitRollingGroups} from '../game/night-run/wheel-motion.js';
import {decodeImportedMesh,approvedAsset} from '../game/night-run/imported-vehicle.js';
import {importedCarManifest} from '../game/night-run/imported-car-manifest.js';
import {vehicle} from '../game/night-run/race-model.js';
import {cars} from '../game/night-run/car-catalog.js';
const pivots=parts=>new Set(parts.filter(p=>p.wheel).map(p=>p.wheel.side+':'+p.wheel.z));
const originalTri=parts=>parts.reduce((s,p)=>s+p.geo.attributes.position.count/3,0);
for(const car of cars){
 for(const lite of [true,false]){
  const opts={lite,allowImported:false};
  const stock=vehicle(car.id,{...opts,driving:true,animateWheels:false}),rolling=vehicle(car.id,{...opts,driving:true});
  assert.equal(pivots(rolling).size,4,car.id);
  assert.equal(originalTri(rolling),originalTri(stock),car.id);
  assert(rolling.some(p=>!p.wheel&&p.key==='coat'));
  for(const p of [...stock,...rolling])p.geo.dispose();
 }
}
for(const id of Object.keys(importedCarManifest)){
 for(const lod of [0,1]){
  const path=approvedAsset(id,lod);
  let bytes=fs.readFileSync(new URL('../game/night-run/'+path,import.meta.url));
  if(path.endsWith('.gz'))bytes=gunzipSync(bytes);
  const data=decodeImportedMesh(JSON.parse(bytes),id,lod);
  const groups=splitRollingGroups(id,data.groups);
  assert.equal(pivots(groups).size,4,id+':'+lod);
  assert.equal(groups.reduce((a,g)=>a+g.triangles,0),data.triangles,id+':'+lod);
  for(const g of groups)if(g.wheel){
    const w=g.wheel;
    assert(w.radius>.2&&w.radius<.5);
    for(let i=0;i<g.position.length;i+=3){
      assert(g.position[i]*w.side>=.29-1e-6);
      assert(Math.hypot(g.position[i+1]-w.y,g.position[i+2]-w.z)<w.radius+.076);
    }
  }
 }
}
for(let type=0;type<7;type++){
 const parts=vehicle(type,{driving:true});assert.equal(pivots(parts).size,4);
 for(const p of parts)p.geo.dispose();
}
const w={y:.35,z:1.2,radius:.35};
assert.equal(wheelAngle(0,.35),0);
assert.notEqual(wheelAngle(.1,.35),wheelAngle(.2,.35));
const t=wheelTransform(w,.55),c=Math.cos(t.angle),s=Math.sin(t.angle);
assert(Math.abs(w.y*c-w.z*s+t.y-w.y)<1e-9);
assert(Math.abs(w.y*s+w.z*c+t.z-w.z)<1e-9);
assert.equal(wheelAngle(0,0),0);
console.log('PASS all '+cars.length+' procedural cars, '+Object.keys(importedCarManifest).length+' imported models at both race LODs, traffic, distance-based pivot and preserved triangle counts');
