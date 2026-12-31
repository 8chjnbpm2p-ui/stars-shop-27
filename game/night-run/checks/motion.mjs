// node game/night-run/checks/motion.mjs
import assert from 'node:assert/strict';
import {Race,routes,lanes} from '../sim.js';
import {getCar} from '../car-catalog.js';
import {cameraSpec,projectRacePoint} from '../city.js';

function build(id=0,car='mx5',options={}){
  const {stats,tier}=getCar(car);
  const g=new Race(id,{carId:car,tier,stats,arcadeSteering:true,...options});
  g.cars=[];g.cells=[];g.coins=[];g.policeCars=[];g.next=Infinity;
  return g;
}
function straight(car){
  const r=build(0,car,{condition:'day'});
  r.route={...r.route,bends:[],hills:[0,0],crests:[],course:null};
  r.x=r.cameraX=0;r.speed=r.cameraSpeed=38;r.d=42;
  return r;
}
function drive(r,seconds,input={},fps=90){
  for(let i=0;i<Math.round(fps*seconds);i++)r.step(1/fps,input);
  return r;
}
const close=(a,b,epsilon=.0001)=>assert.ok(Math.abs(a-b)<epsilon,a+' versus '+b);

for(const car of ['matiz','mx5','m5','jesko']){
  const g=straight(car),tap=straight(car);
  drive(tap,.1,{right:true});drive(tap,.8);
  assert(tap.x>0&&tap.x<.32,'tap is a correction');
  drive(g,.6,{right:true});const x=g.x;
  assert(x>1&&x<2.55&&g.vel>3&&g.motion.steer<0);
  drive(g,1);assert(g.x>x&&g.x-x<2.05&&Math.abs(g.vel)<.01);
  assert(Math.abs(g.motion.steer)<.002);
  const free=straight(car),boost=straight(car);
  drive(free,.8);drive(boost,.8,{boost:true});
  const a=cameraSpec(free,932,430),b=cameraSpec(boost,932,430);
  assert(b.f<a.f*.94&&b.f>430*.74,'wider boost lens');
  for(const [width,height] of [[932,430],[740,360],[1280,720],[430,932]]){
    const cam=cameraSpec(boost,width,height),hero=projectRacePoint(cam,width,boost.x,.67,0);
    assert(0<hero.x&&hero.x<width&&hero.y>0&&hero.y<height);
  }
  assert(boost.motion.jet>.98&&boost.motion.rearSlip>0);
  drive(boost,2,{boost:false});assert(boost.cameraBoost<.01);
}
const exact=straight(),bank=straight();
for(const g of [exact,bank]){
  const hz=g===exact?90:30;
  drive(g,.6,{axis:.65,drift:true},hz);
  assert(g.drifting&&g.slip>.44&&g.motion.driftCharge>1&&g.motion.steer!==0);
  const old=g.nitro;
  drive(g,.1,{axis:-.55},hz);
  assert(g.nitro>old+1&&g.events.filter(e=>e==='exitSlide').length===1);
  drive(g,.7,{},hz);
  assert(!g.drifting&&Math.abs(g.slip)<.02);
}
for(const k of ['speed','x','d','vel','slip','cameraRoll','cameraBoost','nitro'])close(exact[k],bank[k]);
for(const k of ['wheelTravel','rearSlip','cornerTravel','steer'])close(exact.motion[k],bank.motion[k]);
const calm=straight();calm.cameraCalm=true;
drive(calm,.6,{axis:-.8,drift:true});
const c=cameraSpec(calm,932,430);
assert(c.yaw===0&&c.roll===0&&c.pitch===0);
const grip=straight(),slide=straight();
for(const g of [grip,slide])drive(g,.6,{axis:.61,drift:g===slide});
assert(Math.abs(slide.driftYaw)>Math.abs(grip.driftYaw)+.16);
assert(slide.motion.rearSlip<grip.motion.rearSlip);
const scrub=straight();scrub.x=5.55;
drive(scrub,1,{axis:1,drift:true});drive(scrub,.2);
assert(!scrub.events.includes('exitSlide')&&scrub.events.includes('scrape'));
assert.equal(scrub.health,3);

function crash(offset,flow){
  const g=straight();g.x=lanes[2];
  g.cars=[{x:g.x+offset,z:g.d+4,v:flow*16,flow,hit:false,passed:false}];
  drive(g,.1);
  assert.equal(g.health,2);assert.equal(g.crashes,1);
  assert(g.motion.shock>0&&Math.abs(g.motion.push)>0);
  return g;
}
const graze=crash(1.65,1),frontal=crash(0,-1);
assert(frontal.motion.shock>graze.motion.shock&&frontal.damage>graze.damage&&frontal.speed<graze.speed);
assert(graze.x<lanes[2]);
for(const flow of [-1,0,1]){
  const g=straight();g.x=lanes[2];g.speed=50;
  const bumper={x:g.x+.48,z:g.d+6,v:flow*16,flow:flow||1,hit:false,passed:false,wreck:!flow};
  g.cars.push(bumper);
  for(let i=0;i<90;i++){
    g.step(1/90,{axis:0});
    if(bumper.hit)assert(Math.abs(g.x-bumper.x)>2.4||bumper.z-g.d>3.52,'clear after contact '+flow);
  }
  assert.equal(g.crashes,1);assert(bumper.z<g.d);
}
for(const [id,r] of routes.entries()){
  const long=build(id,'golf',{extended:true}),short=build(id,'golf',{extended:false});
  assert.equal(short.route,r);assert.equal(long.extended,id!==2);
  assert.equal(long.route.length,r.length*2);
  for(const playerNumber of [1,2]){
    const duel=build(id,'golf',{extended:true,playerNumber});
    assert(!duel.extended);assert.equal(duel.route,r);
  }
  if(id===2)continue;
  long.d=r.length-.1;long.speed=40;
  drive(long,.05);assert(!long.done&&long.level>.5);
  long.d=long.route.length-.1;drive(long,.05);assert.equal(long.done,'escape');
  assert.equal(long.remaining,0);
}
console.log('PASS steering, drift exit, nitro, camera, wheels, contact separation and room distances');
