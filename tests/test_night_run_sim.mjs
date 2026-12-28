
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const SOURCE=readFileSync(new URL('../game/night-run/sim.js',import.meta.url),'utf8');
const {Race,routes,lanes,maxSpeed}=await import('data:text/javascript;base64,'+Buffer.from(SOURCE).toString('base64'));
function pilot(r, dt){
  // Determine lane from time-to-contact with traffic moving along the road.
  const candidates=lanes.map((x, i)=>{
    let rank=Math.abs(i-r.lane)*.4;
    for(const c of r.cars){
      if(c.hit||c.passed||Math.abs(c.x-x)>1.9)continue;
      const dz=c.z-r.d, relative=r.speed-c.v, eta=dz/Math.max(1,relative);
      if(dz>=-7&&eta<2.8)rank+=70/(Math.max(.15,eta)+.3);
    }
    for(const p of r.policeCars){
      const dz=p.z-r.d, relative=r.speed-p.v, eta=Math.abs(dz)/Math.max(1,Math.abs(relative));
      if(!p.cooldown&&Math.abs(p.x-x)<1.9&&Math.abs(dz)<14)rank+=15/(eta+.3);
    }
    for(const a of r.cells){
      const dz=a.z-r.d;
      if(!a.taken&&dz>=0&&dz<65&&Math.abs(a.x-x)<1.5)rank-=5*(1-dz/90);
    }
    for(const a of r.coins){
      const dz=a.z-r.d;
      if(!a.taken&&dz>=0&&dz<55&&Math.abs(a.x-x)<1.5)rank-=2*(1-dz/80);
    }
    return {i,rank}
  }).sort((a,b)=>a.rank-b.rank);
  if(candidates[0].i!==r.lane&&Math.abs(r.x-lanes[r.lane])<.9)r.steer(candidates[0].i-r.lane);
  r.step(dt,{boost:r.nitro>4&&(r.boost||r.nitro>18&&(r.gap<65||r.nitro>85))});
}
assert.equal(routes.length,8);assert.deepEqual(routes.slice(0,3).map(r=>r.length),[2400,4200,Infinity]);
for(let i=0;i<routes.length;i++){
 const a=new Race(i),b=new Race(i);
 assert.deepEqual(a.cars,b.cars);assert.deepEqual(a.coins,b.coins);assert.deepEqual(a.policeCars,b.policeCars);
 for(let tick=0;tick<20000&&!a.done&&(i!==2||a.d<8000);tick++)pilot(a,.1);
  assert(Number.isInteger(a.credits)&&a.credits>0);
 if(i===2)assert(a.d>=8000&&!a.done,'Endless route should be sustainable');
 else if(i===0||i===1||i===6)assert.equal(a.done,'escape','Pilot can complete track '+i);
 else assert(a.done==='escape'||a.done==='caught','Long route resolves normally');
 if(a.lossReason==='damage'){assert.equal(a.crashes,3);assert.equal(a.health,0)}
 assert(a.crashes<=3);
 assert(a.speed<=maxSpeed);
 console.log('track',i,a.done||'running',Math.round(a.d)+'m',Math.round(a.time)+'s',a.crashes+' crashes',a.credits+' credits');
}
const r=new Race(0,{carId:'test',stats:{speed:99,accel:NaN,grip:5,nitro:0,armor:1.2}});
assert.equal(r.carId,'test');assert.equal(r.stats.speed,1.18);assert.equal(r.stats.accel,1);assert.equal(r.stats.grip,1.25);

assert.equal(new Race().carId,'vortex');
const pickup=new Race(0),coin=pickup.coins[0];
pickup.d=coin.z-1;pickup.x=coin.x;pickup.lane=lanes.indexOf(coin.x);
pickup.step(.05);
assert.equal(pickup.credits,coin.value);assert.equal(pickup.events.filter(e=>e==='coin').length,1);
pickup.step(.03);assert.equal(pickup.credits,coin.value);
const patrol=new Race(0),police=patrol.policeCars[0];
// Contact is bumper-to-bumper. An overlapping patrol is retired by the live game.
police.z=patrol.policeCeiling;police.x=patrol.x;police.lane=patrol.lane;police.decision=10;
patrol.chase(.01,.85);assert.equal(patrol.crashes,1);
assert(patrol.events.includes('police')&&patrol.events.includes('crash'));assert(police.cooldown>0);
patrol.chase(.01,.85);assert.equal(patrol.crashes,1);
const vanilla=new Race(6),tuned=new Race(6,{carId:'tuned',stats:{speed:1.18,accel:1.25,grip:1.25,nitro:1.25,armor:1.25}});
for(const a of [vanilla,tuned]){a.cars=[];a.policeCars=[];a.cells=[];a.coins=[];a.next=Infinity;}
for(let k=0;k<15;k++){vanilla.step(.1,{boost:true});tuned.step(.1,{boost:true})}
assert(tuned.speed>vanilla.speed);assert(tuned.nitro>vanilla.nitro);
assert(tuned.speed<=maxSpeed);
console.log('PASS upgrades, coin deduplication, police collision and cooldown, deterministic routes');

// A patrol must brake behind slow traffic, including stopped wrecks.
const blocked=new Race(0);blocked.d=250;
blocked.cars=[{z:120,x:lanes[1],v:10,cruise:10,passed:false,hit:false,type:0}];
blocked.policeCars=[{...blocked.policeCars[0],x:lanes[1],lane:1,z:90,v:52,decision:100,role:"pursuit"}];
blocked.next=Infinity;
for(let i=0;i<200;i++){
  blocked.chase(.01,.85);blocked.cars[0].z+=.1;
  assert(blocked.cars[0].z-blocked.policeCars[0].z>=5.7,'patrol cannot cross traffic');
}
for(let track=0;track<8;track++){
  const race=new Race(track);
  for(let n=0;n<3400&&!race.done;n++){
    if(n%26===0)race.steer((n/26)%2?1:-1);
    race.step(.1,{boost:race.nitro>45});
    for(const p of race.policeCars)for(const car of race.cars)
      assert(Math.abs(p.x-car.x)>=1.9||Math.abs(p.z-car.z)>=5,'patrol body overlap');
  }
}
console.log('PASS patrol braking and physical clearance across all tracks');

// Exactly three discrete impacts, no extra life lost during collision immunity.
const lives=new Race(0);lives.policeCars=[];lives.next=Infinity;lives.gap=110;
assert.equal(lives.health,3);
for(let strike=1;strike<=3;strike++){
  lives.invul=0;const obstacle={z:lives.d+2,x:lives.x,v:0,wreck:true,type:0,hit:false,passed:false};
  lives.cars=[obstacle];lives.step(.01);
  assert.equal(lives.health,3-strike);assert.equal(lives.crashes,strike);
  if(strike<3){assert.equal(lives.done,'');lives.cars=[{...obstacle,passed:false,hit:false,z:lives.d+1,x:lives.x}];lives.step(.01);assert.equal(lives.crashes,strike)}
}
assert.equal(lives.done,'caught');assert.equal(lives.lossReason,'damage');
const finalD=lives.d;lives.step(.12,{boost:true});assert.equal(lives.d,finalD);
console.log('PASS three lives, no duplicate impact, third crash ends race');

// Duel players spawn in different lanes, and only the trailing target takes
// pursuit damage. An overtake changes which local car is under pursuit.
const host=new Race(0,{playerNumber:1,pursued:false}),guest=new Race(0,{playerNumber:2,pursued:true});
assert.equal(host.x,-1.8);assert.equal(guest.x,1.8);
host.d=72;host.cars=[];host.next=Infinity;host.peer={d:host.d-30,x:1.8,speed:30,done:''};
host.gap=0;host.policeCars=[{...host.policeCars[0],x:host.x,lane:host.lane,z:host.d,v:10,cooldown:0,decision:10}];
host.step(.01);assert.equal(host.crashes,0);assert.equal(host.done,'');assert.equal(host.gap,110);
host.peer.d=host.d+30;host.setPursuit(true);assert(host.pursued&&host.gap>=35&&host.gap<=95);
const chasing=host.policeCars[0];chasing.z=host.policeCeiling;chasing.lane=host.lane;chasing.x=host.x;chasing.cooldown=0;
host.chase(.01,.85);assert.equal(host.crashes,1);
guest.setPursuit(false);assert(!guest.pursued&&guest.gap===110);
console.log('PASS duel distinct start lanes and pursuit switches');
