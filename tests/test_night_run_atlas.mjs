import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {routes,landmarkAt,curve,Race} from '../game/night-run/sim.js?v=21';
import {cars} from '../game/night-run/car-catalog.js?v=2';
import {sector} from '../game/night-run/route-map.js?v=21';
const base=new URL('../game/night-run/',import.meta.url);
function checkPreview(path){
  const u=new URL('assets/'+path+'.webp',base);
  const file=readFileSync(u);
  assert.equal(file.toString('ascii',0,4),'RIFF');
  assert.equal(file.toString('ascii',8,12),'WEBP');
  assert(statSync(u).size<(path.startsWith('cars')?20000:90000),path);
}
for(const c of cars)checkPreview('cars/'+c.id);
for(const [id,r] of routes.entries()){
  const initial=new Race(id);
  checkPreview('routes/'+id);
  for(const wide of [false,true]){
    const s=sector(id,wide);
    assert.equal(s.length,wide?Math.min(15000,r.length):700);
    assert.equal(s.nitro,initial.cells[0].z);
    assert.equal(s.credit,initial.coins[1].z);
    assert(s.marks.length&&s.marks.every(([a,b])=>a>=0&&b<=s.length&&b>a));
    assert(s.points.every((x,j)=>Number.isFinite(x)&&x===curve(j*s.length/(s.points.length-1),r)));
    for(const [a,b] of s.marks)assert(landmarkAt(r,(a+b)/2));
  }
}
assert.equal(new Set(routes.map(r=>r.location)).size,8);
console.log('All 8 sector maps, pickups, landmarks and 50 local previews verified.');
