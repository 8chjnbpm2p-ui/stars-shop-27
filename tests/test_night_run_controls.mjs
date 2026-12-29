import assert from 'node:assert/strict';
import {Race, routes, curve, rise, pathAt, landmarkAt, structures} from '../game/night-run/sim.js';
const vehicle=opts=>{
  const r=new Race(0,{condition:'day',...opts});
  r.cars=[];r.policeCars=[];r.next=Infinity;r.coins=[];r.cells=[];
  return r;
};
const run=(r,keys,n,dt=1/90)=>{for(let i=0;i<n;i++)r.step(dt,keys);return r};
const light=vehicle({stats:{weight:870}}),heavy=vehicle({stats:{weight:2150}});
const dry=vehicle({condition:'day'}),wet=vehicle({condition:'rain'});
for(const r of [dry,wet,light,heavy])run(r,{axis:.49,gas:true},25);
assert(light.x>heavy.x);assert(dry.x>wet.x);
assert(dry.x>-1.8&&dry.x<1.8&&dry.cameraX<dry.x);
run(dry,{axis:0,gas:true},90);
assert(Math.abs(dry.vel)<.01&&Math.abs(dry.x+1.8)>.2&&Math.abs(dry.x-1.8)>.2);
const advanced=vehicle({brakes:1.22}),base=vehicle();
run(advanced,{gas:true,brake:true,boost:true,axis:.8},25);
run(base,{gas:false,brake:true,boost:false,axis:.8},25);
assert(advanced.speed<base.speed);assert.equal(advanced.boost,false);
run(base,{gas:false,brake:true,axis:0},120);
assert.equal(base.speed,0);assert.equal(base.gear,1);
run(base,{gas:true,axis:0,boost:true},155);
assert(base.speed>35&&base.gear>=3&&base.rpm>1500&&base.cameraBoost>.9);
run(base,{gas:true,brake:true,axis:.98},24);
assert(base.slip>.22&&base.speed<base.cameraSpeed);
const coasting=run(vehicle(),{gas:false},50);
assert(coasting.speed<24&&coasting.speed>10);
assert(run(vehicle(),{gas:true},50).speed>24);
const slow=run(vehicle(),{axis:.18,gas:true},30,1/30),fast=run(vehicle(),{axis:.18,gas:true},90,1/90);
for(const key of ['x','d','vel','speed','cameraX','slip','rpm'])assert(Math.abs(slow[key]-fast[key])<1e-6,key);
assert.equal(new Set(routes.map(x=>x.location)).size>=6,true);
assert.equal(new Set(routes.map(x=>curve(455,x))).size,8);
for(const route of routes){
  const [kind,,length,offset]=structures(route);
  assert.equal(landmarkAt(route,offset+length*.4),kind);
  for(const s of [0,34,563,4251,15000]){
    assert(Number.isFinite(curve(s,route))&&Number.isFinite(rise(s,50,route)));
    assert(Math.abs(pathAt(route,s).y(50)-rise(s,50,route))<1e-9);
  }
}
console.log('PASS analog steering, brake priority, grip, mass, drift, camera, gearing, route geometry and fixed-step consistency');
