import assert from 'node:assert/strict';
import {Race,routes,bend,rise,pathAt,gradeAt,curveWarning} from '../game/night-run/sim.js';
import {cameraSpec,projectRacePoint,playerMarkers} from '../game/night-run/city.js';
import {getCar} from '../game/night-run/car-catalog.js';
const close=(a,b,eps=1e-8)=>assert(Math.abs(a-b)<eps,`${a} != ${b}`);
function race(){
 const g=new Race(4,{carId:'jesko',condition:'day',stats:getCar('jesko').stats});
 g.cars=[];g.policeCars=[];g.coins=[];g.cells=[];g.next=Infinity;return g;
}
const step=(g,count,keys)=>{for(let n=0;n<count;n++)g.step(1/90,keys);};
const start=race(),w=932,h=430;
start.introProgress=0;
const cinematic=cameraSpec(start,w,h,false);
assert(cinematic.back<6&&Math.abs(cinematic.yaw)>.1,'quarter-rear intro camera');
assert.equal(start.speed,0);assert.equal(start.d,0);assert.equal(start.time,0);
const nearHero=projectRacePoint(cinematic,w,start.x,1,0);
assert(nearHero.x>w*.18&&nearHero.x<w*.82&&nearHero.y>0&&nearHero.y<h,'car visible at start');
start.introProgress=1;
const normal=cameraSpec(start,w,h,false);delete start.introProgress;
const noIntro=cameraSpec(start,w,h,false);
for(const field of ['f','back','lift','ox','hy','yaw','roll','pitch'])close(normal[field],noIntro[field]);
const p=projectRacePoint(normal,w,3,.8,22),k=normal.f/(normal.back+22);
close(p.x,w/2+(3-normal.ox)*k);close(p.y,normal.hy+(normal.lift-.8)*k);
start.cameraCalm=true;start.introProgress=0;
const calm=cameraSpec(start,w,h,false);assert.equal(calm.roll,0);assert.equal(calm.yaw,0);assert.equal(calm.pitch,0);assert(calm.back>cinematic.back);

const g=race();step(g,360,{gas:true,axis:0});
const baseX=g.x;
step(g,4,{gas:true,drift:true,axis:-.8});
assert(g.driftPower<.3&&Math.abs(g.slip)<.15,'drift builds, not a snap');
step(g,55,{gas:true,drift:true,axis:-.8});
assert(g.drifting&&g.driftPower>.55&&g.slip<-.5&&g.driftYaw>.25);
assert(g.x<baseX-1&&g.skids.length>0&&g.skids.length<=36);
assert(Math.abs(g.cameraRoll)<=.095&&Math.abs(g.cameraYaw)<=.105&&Math.abs(g.cameraPitch)<=.035);
const slip=g.slip;
step(g,7,{gas:true,drift:true,axis:.8});
assert(g.slip>=slip&&g.slip<.3,'countersteer progressively unwinds the slide');
step(g,110,{gas:true,axis:0});
assert(!g.drifting&&g.driftPower<.01&&Math.abs(g.driftYaw)<.08);
assert(Math.abs(g.vel)<.01&&g.chassisLift>=0&&g.chassisLift<=.105);
for(const r of routes){
  let signs=0;
  for(let s=0;s<1000;s+=15){
    if(curveWarning(s,r))signs++;
    close(pathAt(r,s).y(83),rise(s,83,r));
    const approx=(rise(s,1e-3,r)-rise(s,-1e-3,r))/.002;
    assert(Math.abs(approx)<1e-6,'continuous tangent at car position');
    assert(Number.isFinite(gradeAt(s,r)));
  }
  assert(signs>0,'curve signs on each map');
}
const host=new Race(0,{playerNumber:1}),guest=new Race(0,{playerNumber:2});
host.peer={d:8,x:guest.x,playerNumber:2,done:''};host.cameraYaw=.035;host.cameraRoll=.04;
const labels=playerMarkers(host,932,430);
assert(labels.some(x=>x.number===1)&&labels.some(x=>x.number===2),'shared P1/P2 projections remain visible with rotated chase camera');
console.log('PASS cinematic intro starts stationary, shared projection, progressive drift/countersteer, bounded camera and suspension, winding hilly road chevrons and peer labels');
