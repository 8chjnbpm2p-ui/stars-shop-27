import assert from 'node:assert/strict';
import {Race,routes,limit} from '../game/night-run/sim.js';
const build=(id,more={})=>{
  const g=new Race(id,{arcadeSteering:true,carId:'jesko',...more});
  g.cars=[];g.policeCars=[];g.coins=[];g.cells=[];g.next=Infinity;return g;
};
const run=(g,n,keys)=>{for(let k=0;k<n;k++)g.step(1/90,typeof keys==='function'?keys(g):keys);return g};
for(let id=0;id<routes.length;id++){
  for(const playerNumber of [0,1,2]){
    const g=build(id,{playerNumber});
    assert.equal(g.speed,0);
    run(g,270,{axis:0,gas:false}); // old manual preference must no longer prevent launch
    assert(g.speed>18&&g.d>20&&g.health===3,'automatic standing start');
    assert.equal(g.playerNumber,playerNumber);
  }
  const free=build(id),steered=build(id);
  for(const g of [free,steered]){g.x=0;g.d=100;g.speed=45;}
  run(free,180,{axis:0});
  run(steered,180,g=>({axis:limit(g.roadDemand*.6,-.9,.9)}));
  assert(Math.abs(steered.x)<Math.abs(free.x),'turning into tangent reduces outward motion on route '+id);
  assert(Math.abs(steered.headingError)<=.25&&Math.abs(steered.x)<=5.58);
}
const g=build(4);g.x=0;g.speed=42;g.d=100;
run(g,4,{axis:.7,drift:true});assert(g.driftPower<.3&&Math.abs(g.headingError)<.03);
run(g,65,{axis:.7,drift:true});assert(g.drifting&&g.slip>.5&&g.x>1);
const old=g.slip;run(g,7,{axis:-.6,drift:true});assert(g.slip<old,'countersteer unwinds slip');
run(g,70,{axis:-.6});assert(!g.drifting&&g.vel<0,'recover and steer back');
const edge=build(4);edge.x=5.58;edge.speed=52;edge.d=200;
run(edge,90,{axis:1});assert(edge.health===3&&Number.isFinite(edge.speed));
run(edge,50,{axis:-1});assert(edge.x<5.58,'shoulder can be recovered');
const left=build(4);left.x=0;left.speed=31;left.d=100;
run(left,45,{left:true});assert(left.x<-.2);
const nitro=build(2);run(nitro,135,{boost:true});assert(nitro.speed>15&&nitro.nitro<62);
console.log('PASS automatic launch, eight routes, solo/P1/P2, actual curve steering, drift and countersteer, safe shoulder recovery, arrows and nitro');
