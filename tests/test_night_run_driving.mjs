import assert from 'node:assert/strict';
import {Race,routes,lanes,bend,pathAt} from '../game/night-run/sim.js';
import {getCar} from '../game/night-run/car-catalog.js';

const run=(r,secs,keys)=>{for(let i=0;i<secs*90;i++)r.step(1/90,keys);return r};
function empty(id='jesko',patrol=true){
  const r=new Race(0,{carId:id,condition:'day',stats:getCar(id).stats});
  r.cars=[];r.cells=[];r.coins=[];r.next=Infinity;
  if(!patrol)r.policeCars=[];
  return r;
}
for(const id of ['matiz','jesko']){
  const r=empty(id,false);
  assert.equal(r.speed,0);assert.equal(r.gear,1);
  run(r,1,{gas:false,axis:0});assert.equal(r.speed,0);assert.equal(r.d,0);
  run(r,1,{gas:true,axis:0});assert(r.speed>0);
}
const chase=empty();
run(chase,20,{gas:true,boost:true,axis:0});
const far=chase.gap;
assert(far>200,'actual separation is not artificially capped at 110 m');
assert(Math.abs(far-(chase.d-Math.max(...chase.policeCars.map(c=>c.z))))<.01);
run(chase,12,{brake:true,axis:0});
assert(chase.gap<far,'patrol catches up naturally while player brakes');
assert(chase.policeCars.every(c=>c.z<=chase.policeCeiling+.00001),'patrol remains behind');
const slide=empty('jesko',false);
run(slide,4,{gas:true,axis:0});const x=slide.x;
run(slide,.72,{gas:true,axis:-.75,drift:true});
assert(slide.drifting&&slide.slip<-.5&&slide.driftYaw>.25);
assert(slide.x<x-2&&slide.x<0,'vehicle crosses into the opposing side');
run(slide,1,{gas:true,axis:0});
assert(!slide.drifting&&Math.abs(slide.slip)<.05&&Math.abs(slide.driftYaw)<.1);
for(let i=0;i<routes.length;i++){
 const r=new Race(i),left=r.cars.find(c=>c.x<0&&c.flow===-1&&!c.wreck),right=r.cars.find(c=>c.x>0&&c.flow===1&&!c.wreck);
 assert(left&&right&&left.v<0&&right.v>0,'both directions present on all routes');
 const at=left.z;r.step(.1,{gas:false});assert(left.z<at,'oncoming traffic physically approaches the player');
 const turns=Array.from({length:75},(_,n)=>bend(n*28,80,r.route));
 assert(Math.max(...turns)-Math.min(...turns)>20,'visible winding road '+i);
 assert(Math.abs(pathAt(r.route,155).x(75)-bend(155,75,r.route))<1e-9);
}
const headon=empty('jesko',false);headon.x=lanes[1];headon.lane=1;headon.speed=40;
headon.cars=[{z:19,x:lanes[1],v:-20,flow:-1,cruise:-20,type:0,hit:false,passed:false}];
run(headon,.5,{gas:false,axis:0});
assert.equal(headon.crashes,1);assert.equal(headon.health,2);assert(headon.events.includes('crash'));
console.log('PASS standing start, physical police range, deliberate drift, signed traffic, head-on contact and winding geometry');
