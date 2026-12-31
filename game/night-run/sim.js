// All distances are metres, times seconds, velocities metres per second.
// This module owns the rules, never reads the DOM, and runs identically on both renderers.
import {courses} from './course.js?v=53r1';
export {spansBetween,landmarkAt} from './course.js?v=53r1';
import {motionState,steerCar,tyreMotion,slideReward,contact,updateRig} from './race-motion.js?v=53r1';
import {DEFAULT_CAR_ID} from './car-catalog.js?v=53';
import {drivingPerformance,performanceProfiles} from './performance.js?v=53';
export const lanes=[-5.4,-1.8,1.8,5.4];
export const routes=[
  // IDs 0–2 are stable: their records and original lengths remain valid.
  {name:['Неоновый порт','Neon bandargohi'],length:2400,seed:7027,reach:47,gap:78,spacing:111,palette:'neon',traffic:.45,pressure:.85,police:2,wreckEvery:6},
  {name:['Северная эстакада','Shimoliy estakada'],length:4200,seed:382,reach:53,gap:68,spacing:96,palette:'overpass',traffic:.71,pressure:1.8,police:3,wreckEvery:6},
  {name:['Бесконечный город','Cheksiz shahar'],length:Infinity,seed:4421,reach:51,gap:72,spacing:104,palette:'endless',traffic:.45,pressure:1,police:3,wreckEvery:6},
  {name:['Дождливый мегаполис','Yomg‘irli megapolis'],length:6000,seed:18017,reach:50,gap:83,spacing:105,palette:'metropolis',traffic:.56,pressure:.9,police:3,wreckEvery:6},
  {name:['Горный серпантин','Tog‘ serpantini'],length:8500,seed:90173,reach:46,gap:93,spacing:124,palette:'mountain',traffic:.38,pressure:.53,police:2,wreckEvery:7},
  {name:['Промышленная зона','Sanoat hududi'],length:10000,seed:37625,reach:52,gap:85,spacing:98,palette:'industrial',traffic:.61,pressure:1.05,police:4,wreckEvery:5},
  {name:['Пустынная магистраль','Cho‘l magistrali'],length:12000,seed:66381,reach:59,gap:95,spacing:140,palette:'desert',traffic:.35,pressure:.85,police:3,wreckEvery:9},
  {name:['Полярный тоннель','Qutb tunneli'],length:15000,seed:74830,reach:49,gap:95,spacing:115,palette:'polar',traffic:.49,pressure:.48,police:4,wreckEvery:6,cellEvery:1}
];
export const limit=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
export function randomSource(seed){
  let n=seed>>>0;
  return ()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296);
}
const fall=(x,t)=>Math.max(0,x-t);
// NPC car bodies: ~4–5 metres long, ~2 metres wide. Use a little clearance
// for stable lane changes even on a slow phone. Every substep resolves a lead
// vehicle before movement, not only when the AI makes a lane decision.
const npcSide=2.05,npcGap=5.8;
// A pursuit bumper never crosses the rear of the trailing player. The contact
// band is slightly wider than this center-to-center stop distance.
const patrolGap=4.5,patrolContact=4.75;
// Signed longitudinal velocity: left lanes carry oncoming cars, right lanes
// carry forward traffic. NPC clearance is measured in each car's direction.
const flowOf=a=>a.flow===-1?-1:1;
function forwardCar(a,pool,x=a.x){
  const flow=flowOf(a);let nearest=null,nearestDistance=Infinity;
  for(const b of pool){
    const distance=(b.z-a.z)*flow;
    if(a!==b&&Math.abs(b.x-x)<npcSide&&distance>=-.01&&distance<nearestDistance){nearest=b;nearestDistance=distance}
  }return nearest;
}
function followingSpeed(a,pool,target,x=a.x){
  const b=forwardCar(a,pool,x);if(!b)return target;
  const flow=flowOf(a),own=a.v*flow,lead=b.v*flow;
  const distance=(b.z-a.z)*flow-npcGap,rel=Math.max(0,own-lead);
  const brakeDistance=rel*rel/56+Math.max(2,own*.14);
  return distance<brakeDistance?Math.min(target,Math.max(0,lead+distance*.58)):target;
}
function safeLane(a,lane,pool){
  const x=lanes[lane],min=Math.min(a.x,x)-npcSide,max=Math.max(a.x,x)+npcSide;
  return !pool.some(b=>a!==b&&b.x>min&&b.x<max&&Math.abs(b.z-a.z)<npcGap+Math.abs(a.v-b.v)*.7+2);
}
function advanceNPC(a,t,pool,nextX=a.x){
  const oldX=a.x,oldZ=a.z;
  // Do not move laterally into the body of a car beside us.
  if(pool.some(b=>a!==b&&Math.abs(b.z-oldZ)<npcGap+Math.abs(a.v-b.v)*t&&Math.abs(nextX-b.x)<npcSide&&Math.abs(oldX-b.x)>=npcSide)){
    nextX=oldX;if('vel' in a)a.vel=0;
  }
  a.x=nextX;
  let nextZ=oldZ+a.v*t;
  const b=forwardCar(a,pool,nextX);
  const flow=flowOf(a);
  if(b&&(nextZ-b.z)*flow> -npcGap){
    nextZ=oldZ+flow*Math.max(0,Math.min((nextZ-oldZ)*flow,(b.z-oldZ)*flow-npcGap));
    a.v=flow*Math.min(a.v*flow,Math.max(0,b.v*flow));
  }
  a.z=nextZ;
}

// A contact owns the two bumpers until the cars have actually separated.
// Invulnerability protects the hearts, not the space occupied by traffic.
function beginContact(g,c,z){
  const side=Math.sign(g.x-c.x)||Math.sign(c.x)||1;
  const front=z>3.35;
  c.push=-side;c.spin=0;c.passed=c.hit=true;
  c.v=front?g.speed*.91:0;
  c.contact={front,side,age:0,v:c.v};
}
function separateContact(g,c,pool,t,previousD){
  const k=c.contact;
  const dx=c.push*Math.max(0,7.65-6.2*k.age)*t;
  let x=limit(c.x+dx,-6.67,6.67);
  if(pool.some(b=>c!==b&&Math.abs(b.z-c.z)<npcGap&&Math.abs(b.x-x)<npcSide))x=c.x;
  k.age+=t;
  const spin=Math.min(.39,k.age*.97)*c.push;
  const sideGap=2.04+Math.abs(spin)*1.39;
  const bumper=4.42+Math.abs(spin)*.54;
  let z=c.z+Math.max(0,k.v-k.age*23)*t;
  const lateral=(g.x-x)*k.side;
  if(lateral>=sideGap+.08)k.front=false;
  if(k.front){
    // Shed the normal component of steering. A bounded deflection lets the
    // player pass even when a rail or adjacent car blocks the struck body.
    z=Math.max(z,g.d+bumper);
    const speed=Math.min(4.6,Math.max(0,sideGap+.12-lateral)*8);
    if(k.age>.09&&lateral<sideGap+.08&&g.vel*k.side<speed){
      const dv=Math.min(speed-g.vel*k.side,76*t);
      g.vel+=k.side*dv;
      g.x=limit(g.x+k.side*dv*t,-5.58,5.58);
    }
  }else if(lateral<sideGap&&z>g.d-4.6&&z<g.d+bumper){
    // A steering reversal beside the wreck cannot cross its side face.
    const shift=Math.min(sideGap-lateral,Math.max(5.2,-g.vel*k.side+2)*t);
    g.x=limit(g.x+k.side*shift,-5.58,5.58);
    if(g.vel*k.side<0)g.vel=0;
  }
  for(const b of pool){
    if(c!==b&&b.z>c.z&&Math.abs(b.x-x)<npcSide)z=Math.max(c.z,Math.min(z,b.z-npcGap));
  }
  if(k.front&&z<g.d+bumper){
    // Brake in a queue instead of forcing a wreck through the next vehicle.
    g.d=Math.max(previousD,z-bumper);
    g.speed=Math.min(g.speed,Math.max(0,(z-c.z)/t));
  }
  c.v=(z-c.z)/t;c.x=x;c.z=z;c.spin=spin;
  if(z<g.d-5.2){c.contact=null;c.v=0;c.wreck=true}
}

// These are the original eight record keys. Each stage owns its route
// profile, landmarks and local time. None of these change the RNG sequence.
const stages=[
  ['tokyo','Токио','Tokio','rain',2,[[17,.011,.45],[8,.019,1.55],[23,.004,.6]],[1.1,.016]],
  ['coast','Лазурный берег','Moviy sohil','day',3,[[35,.009,1.3],[13,.017,.1],[57,.003,0]],[2.75,.017]],
  ['la','Лос-Анджелес','Los-Anjeles','sunset',3,[[21,.009,2],[12,.014,.12],[44,.005,2]],[1.2,.02]],
  ['nyc','Нью-Йорк','Nyu-York','night',3,[[17,.013,2.6],[6,.023,.36],[33,.004,1]],[1.36,.014]],
  ['alps','Альпы','Alp tog‘lari','day',4,[[22,.022,1.2],[18,.014,1.4],[34,.007,2]],[3.35,.024]],
  ['port','Лос-Анджелес · порт','Los-Anjeles · port','sunset',4,[[35,.01,.91],[9,.018,1.6],[41,.004,1]],[1.76,.018]],
  ['dubai','Дубай','Dubay','sunset',2,[[33,.006,1.21],[14,.011,.7],[91,.002,2]],[1.3,.011]],
  ['polar','Заполярье','Qutb yo‘li','night',5,[[21,.015,.5],[7,.023,2.31],[33,.007,.4]],[2.2,.02]]
];
stages.forEach(([location,ru,uz,condition,difficulty,bends,hills],i)=>{
  // Broader changes in heading are visible even with the chase camera following
  // the road tangent. Keep the sharpest mountain route comfortable.
  const winding=[1.55,1.40,1.65,1.5,1.18,1.5,1.8,1.35][i];
  // Distinct overlapping hills give the rural courses crests and dips
  // rather than an identical sine wave. Longitudinal race rules are unchanged.
  const crests=[
    [[.26,.051,.8]],[[.8,.035,1.1]],[[.32,.046,2]],[[.23,.053,.4]],
    [[1.35,.043,.5],[.56,.067,1.2]],[[.48,.039,.9]],[[.55,.027,.5]],[[1.05,.038,2.2],[.34,.062,.4]]
  ][i];
  Object.assign(routes[i],{location,city:[ru,uz],condition,difficulty,course:courses[location],bends:bends.map(([a,b,c])=>[a*winding,b,c]),hills,crests});
});
export const conditions=['day','sunset','night','rain'];
export function conditionsFor(route,chosen){
  return conditions.includes(chosen)?chosen:route?.condition||'rain';
}
export function curve(s,route=routes[0]){
  let value=route.course?.x(s)||0;
  for(const [a,b,c] of route.bends)value+=a*Math.sin(b*s+c);
  return value;
}
export function derivative(s,route=routes[0]){
  let value=route.course?.x(s,true)||0;
  for(const [a,b,c] of route.bends)value+=a*b*Math.cos(b*s+c);
  return value;
}
export function bend(s,z,route=routes[0]){
  return (curve(s+z,route)-curve(s,route)-z*derivative(s,route))*.92;
}
export function roadRot(s,z,route=routes[0]){
  return Math.atan((derivative(s,route)-derivative(s+z,route))*.92);
}
export function elevation(s,route=routes[0]){
  const [a,b]=route.hills;let h=a*Math.sin(s*b)+(route.course?.y(s)||0);
  for(const [A,B,C] of route.crests||[])h+=A*Math.sin(s*B+C);
  return h;
}
export function gradeAt(s,route=routes[0]){
  const [a,b]=route.hills;let slope=a*b*Math.cos(s*b)+(route.course?.y(s,true)||0);
  for(const [A,B,C] of route.crests||[])slope+=A*B*Math.cos(s*B+C);
  return slope;
}
export function rise(s,z,route=routes[0]){
  return elevation(s+z,route)-elevation(s,route)-z*gradeAt(s,route);
}
// Direction of an upcoming curve in road coordinates, used for the original
// black/amber roadside chevrons in both renderers. No RNG or collision changes.
export function curveWarning(station,route=routes[0]){
  const delta=derivative(station+16,route)-derivative(station-16,route);
  return Math.abs(delta)>.18?Math.sign(delta):0;
}
// Shared CPU sampler for the moving road, roadside meshes, and map preview.
export function pathAt(route,s){
  const origin=curve(s,route),gradient=derivative(s,route);
  const h=elevation(s,route),slope=gradeAt(s,route);
  // Geometry, barriers, windows and every instanced prop sample the
  // same road stations many times in one frame. Memoize exact metre values
  // per sampler (never round positions or retain the previous frame).
  const once=sample=>{
    const cache=new Map();
    return z=>{
      let value=cache.get(z);
      if(value===undefined){value=sample(z);cache.set(z,value)}
      return value;
    };
  };
  return {
    x:once(z=>(curve(s+z,route)-origin-z*gradient)*.92),
    y:once(z=>elevation(s+z,route)-h-z*slope),
    yaw:once(z=>Math.atan((gradient-derivative(s+z,route))*.92)),
    pitch:once(z=>Math.atan(gradeAt(s+z,route)-slope))
  };
}
export function structures(route){
  return (courses[route.location]||courses.dubai).primary;
}
// Upgrade multipliers are bounded at the simulation boundary; malformed save data
// can never cause infinite speed or alter the deterministic road layout.
export const maxSpeed=95;
export function normalizeStats(input={}){
  const stats={};
  for(const key of ['speed','accel','grip','nitro','armor']){
    const value=Number(input?.[key]);
    stats[key]=Number.isFinite(value)&&value>0?limit(value,.9,key==='speed'?1.18:1.25):1;
  }
  return stats;
}
export class Race{
  constructor(id=0,options={}){
    this.id=Number.isInteger(id)&&routes[id]?id:0;this.route=routes[this.id];this.random=randomSource(this.route.seed);
    this.condition=conditionsFor(this.route,options?.condition);
    this.carId=typeof options?.carId==='string'&&/^[a-z0-9_-]{1,32}$/.test(options.carId)?options.carId:DEFAULT_CAR_ID;
    this.stats=normalizeStats(options?.stats);this.performance=options.carId&&Object.hasOwn(performanceProfiles,this.carId)?drivingPerformance(this.carId,this.stats,this.route):null;this.tuningVisuals=options?.tuningVisuals&&typeof options.tuningVisuals==='object'?{...options.tuningVisuals}:{};
    this.playerNumber=options.playerNumber===1||options.playerNumber===2?options.playerNumber:0;
    this.duel=!!this.playerNumber;
    // Extended runs are local. The shared record and room keys stay intact.
    this.extended=options.extended===true&&!this.duel&&Number.isFinite(this.route.length);
    if(this.extended)this.route={...this.route,length:this.route.length*2};
    this.motion=motionState();
    this.pursued=!this.duel||options.pursued!==false;
    this.lane=this.playerNumber===2?3:2;this.x=lanes[this.lane];this.vel=0;this.speed=0;this.d=0;this.time=0;
    // Standing start on the forward side. Automatic and manual throttle
    // share exactly the same acceleration curve, starting in first gear.
    this.arcadeSteering=options.arcadeSteering===true;this.headingError=0;this.roadDemand=0;
    this.axis=0;this.buttonAxis=0;this.slip=0;this.drifting=false;this.driftYaw=0;this.driftPower=0;this.gear=1;this.rpm=890;this.shiftTime=0;
    this.mass=Number.isFinite(options.stats?.weight)?limit(options.stats.weight,700,2450):1450;
    this.brakes=Number.isFinite(options.brakes)?limit(options.brakes,1,1.22):1;
    this.tier=Number.isInteger(options.tier)?limit(options.tier,0,3):0;
    this.cameraX=this.x;this.cameraSpeed=this.speed;this.cameraBoost=0;
    // Camera/suspension are rendering state only and never affect movement,
    // collision bounds, rankings or the online peer packet.
    this.cameraYaw=0;this.cameraRoll=0;this.cameraPitch=0;this.chassisPitch=0;this.chassisLift=0;
    this.skids=[];this.skidClock=0;
    this.gap=this.route.gap;this.nitro=62;this.boost=false;this.impact=0;
    this.invul=0;this.pulse=0;this.damage=0;this.impactSide=1;this.score=0;this.clean=0;this.crashes=0;this.passed=0;
    this.chain=0;this.chainTime=0;this.done='';this.events=[];
    this.cars=[];this.cells=[];this.coins=[];this.credits=0;this.rows=0;this.next=102;this.fill();
    // All units start behind the racers, including the first patrol.
    this.policeCars=Array.from({length:this.route.police},(_,i)=>({
      type:6,role:'pursuit',x:lanes[2+i%2],z:-this.route.gap-27*i,
      lane:2+i%2,v:0,flow:1,vel:0,hit:false,cooldown:0,decision:.8+i*.55,active:true,
      index:i,direction:i%2?-1:1
    }));
  }
  get level(){return this.id===2?Math.min(1.5,this.d/4200):this.d/this.route.length}
  setPursuit(pursued){
    const next=!this.duel||Boolean(pursued);
    if(this.pursued!==next)this.pursued=next;
  }
  get health(){return Math.max(0,3-this.crashes)}
  get remaining(){return Math.max(0,this.route.length-this.d)}
  get points(){return Math.floor(this.d)+this.score}
  fill(){
    // No full-width blockades. Cars in a wave share a speed, and a safe lane is
    // reserved for the charge cell. Stop placing traffic just before the finish.
    while(this.next<this.d+390 && this.next<this.route.length-18){
      const r=this.random,l=[0,1,2,3];let n=this.rows++;
      for(let i=3;i>0;i--){let j=Math.floor(r()*(i+1));[l[i],l[j]]=[l[j],l[i]]}
      if(n===0) l.splice(0,4,3,0,2,1);
      const accident=n>=4&&n%this.route.wreckEvery===4;
      const v=16+(this.id===1||this.route.reach>=52?1:0);
      // Credits spawn in a lane reserved from that traffic wave, using no extra
      // random draws so existing route seeds and replay traffic remain stable.
      const coinZ=n===0?41:this.next-36;
      if(coinZ<this.route.length-8)this.coins.push({z:coinZ,x:lanes[l[n%3===2?3:2]],taken:false,value:n%7===6?25:10});
      if(accident){
        // A stopped wreck and a second vehicle on a different lane: two clear lanes remain.
        this.cars.push({z:this.next,x:lanes[l[0]],v:0,flow:l[0]<2?-1:1,type:Math.floor(r()*5),passed:false,hit:false,wreck:true,spin:l[0]<2?.48:-.48});
        this.cars.push({z:this.next+9,x:lanes[l[1]],v:0,flow:l[1]<2?-1:1,type:Math.floor(r()*5),passed:false,hit:false,wreck:true,spin:l[1]<2?-.22:.22});
        this.cells.push({z:this.next-23,x:lanes[l[2]],taken:false});
        this.next+=this.route.spacing+30;
        continue;
      }
      // Always include forward traffic; denser rows carry one oncoming
      // vehicle as well. Leave at least one lane free in either direction.
      const count=n===0?1:(r()<this.route.traffic+this.level*.15||n===1?2:1);
      const forward=l.find(i=>i>=2),oncoming=l.find(i=>i<2);
      const trafficLanes=n===0?[forward]:count===2?[forward,oncoming]:[n%3===0?oncoming:forward];
      for(let i=0;i<trafficLanes.length;i++){
        const lane=trafficLanes[i],flow=lane<2?-1:1;
        this.cars.push({z:this.next+i*7,x:lanes[lane],v:flow*(flow<0?v+4:v),flow,type:Math.floor(r()*5),passed:false,hit:false});
      }
      if(n%(this.route.cellEvery||2)===0)this.cells.push({z:n===0?61:this.next-21,x:lanes[l[2]],taken:false});
      this.next+=this.route.spacing+Math.round(r()*18)-13*this.level;
    }
  }
  steer(dir){
    if(!this.done)this.lane=limit(this.lane+Math.sign(dir),0,3);
  }
  getPoliceX(){const p=this.policeCars.filter(c=>c.active!==false&&c.z<=this.policeCeiling).sort((a,b)=>b.z-a.z)[0];return p?.x??this.x}
  // The remote player's interpolated location may arrive late. Always honor
  // the rear-most valid active racer, even before the pursuit event arrives.
  get pursuitPeer(){const p=this.peer;return this.duel&&p&&!p.done&&Number.isFinite(p.d)&&p.d>=0&&Number.isFinite(p.x)?p:null}
  get policeCeiling(){const p=this.pursuitPeer;return Math.min(this.d,p?p.d:this.d)-patrolGap}
  _retireAhead(){const cap=this.policeCeiling;for(const p of this.policeCars)if(p.z>cap+.00001)p.active=false;}

  step(dt,keys={}){
    if(this.done)return;
    // Substeps keep contact tests stable on a slow phone or after a dropped frame.
    dt=limit(dt,0,.12);
    while(dt>1e-8 && !this.done){const t=Math.min(dt,1/90);this.advance(t,keys);dt-=t}
  }
  drive(t,keys,nitro){
    const stats=this.stats;
    const traction=stats.grip*(this.condition==='rain'?.88:1);
    const inertia=limit(Math.sqrt(1450/this.mass),.79,1.19);
    const cap=this.performance?(nitro?this.performance.boosted:this.performance.cruise):Math.min(maxSpeed,this.route.reach*stats.speed+(nitro?24*Math.sqrt(stats.nitro):0));
    const oldSpeed=this.speed;
    // The original lane assist and older callers have an automatic throttle.
    // A manual accelerator can coast to a stop. Braking always overrides gas.
    if(keys.brake)this.speed=Math.max(0,this.speed-26.5*traction*this.brakes*inertia*t);
    else if(!this.arcadeSteering&&keys.gas===false&&!nitro){
      this.speed=Math.max(0,this.speed-(.78+.00094*this.speed*this.speed)*t);
    }else{
      const pull=this.performance?(nitro?this.performance.accel*1.7+3:this.performance.accel)*(this.shiftTime>0?.78:1): (nitro?28:(this.speed<9?12:10.5)*(this.shiftTime>0?.64:1))*stats.accel;
      // Ease clutch engagement and the return to cruise after nitro.
      const clutch=this.arcadeSteering&&!nitro?.78+.22*limit(this.speed/1.75,0,1):1;
      const coast=this.arcadeSteering&&this.speed>cap?1.22:2.05;
      this.speed+=limit((cap-this.speed)*coast,-29,pull*clutch)*t;
    }
    this.speed=limit(this.speed,0,maxSpeed);
    // Ramp digital steering at the physics rate, independent of key repeat
    // or render FPS. Unwind faster on release and when crossing the centre.
    const dir=(keys.right?1:0)-(keys.left?1:0);
    const analog=this.arcadeSteering||Number.isFinite(keys.axis)||'left' in keys||'right' in keys||!!keys.drag;
    const lock=.72-.13*limit((this.speed-25)/41,0,1);
    const target=dir*lock;
    const unwind=!dir||this.buttonAxis*dir<0;
    // Don't keep winding up for an extra frame after a short tap ends.
    if(unwind)this.buttonAxis=limit(this.buttonAxis,-Math.abs(this.axis),Math.abs(this.axis));
    const slew=t*(unwind?(this.arcadeSteering?10:6.6):2.12);
    this.buttonAxis+=limit(target-this.buttonAxis,-slew,slew);
    const hand=Number.isFinite(keys.axis)?keys.axis:0;
    const input=analog?limit(hand||this.buttonAxis||keys.drag||0,-1,1):limit((lanes[this.lane]-this.x)*.43,-1,1);
    const response=this.arcadeSteering?(input*this.axis<0?32:input?19:25):(input?15:23);
    this.axis+=(input-this.axis)*(1-Math.exp(-t*response*inertia));
    const stress=limit((this.speed-15)/32,0,1)*this.axis;
    const wasDrifting=this.drifting,handbrake=!!keys.drift&&!keys.brake&&this.speed>12;
    // Weight transfers progressively when the handbrake is held. A short
    // tap won't instantly kick the car sideways. While countersteering,
    // cancel the existing slip before entering a new slide direction.
    this.drifting=handbrake&&(Math.abs(this.axis)>.17||wasDrifting&&Math.abs(this.slip)>.23);
    if(this.drifting&&!wasDrifting)this.events.push('drift');
    const driftTarget=this.drifting?limit((this.speed-9)/24,0,1)*limit(.45+.65*Math.abs(this.axis),0,1):0;
    this.driftPower+=(driftTarget-this.driftPower)*(1-Math.exp(-t*(this.drifting?5.8:4.9)));
    if(this.driftPower>.01)this.speed=Math.max(0,this.speed-this.driftPower*(2.1+Math.abs(this.axis)*3.2)*t);
    const oldD=this.d;
    this.d+=(oldSpeed+this.speed)*.5*t;
    const opposing=Math.abs(this.slip)>.18&&Math.abs(this.axis)>.18&&this.slip*this.axis<0;
    const slide=this.drifting?(opposing?0:Math.sign(this.axis||this.slip)*limit(.28+Math.abs(this.axis)*.87,0,.94)*this.driftPower):
      stress*limit(((keys.brake?.87:.12)+(nitro?.14:0)+Math.abs(input-this.axis)*.51)/traction,0,1);
    this.slip+=(slide-this.slip)*(1-Math.exp(-t*(opposing?9:this.drifting?6.1:keys.brake?12:6)*traction));
    const yaw=-this.slip*(.18+.35*this.driftPower)-(this.arcadeSteering?this.headingError*.76:0);
    this.driftYaw+=(yaw-this.driftYaw)*(1-Math.exp(-t*(this.drifting?7.4:5.5)));
    if(analog){
      // Steering is continuous in road coordinates. No snap to lane centres.
      // Grip controls both peak lateral force and recovery from oversteer.
      const limitV=Math.min(this.speed*.56,(10.7+.56*this.tier)*Math.sqrt(traction));
      if(this.arcadeSteering){
        const tangentAt=s=>Math.atan(derivative(s,this.route)*.92);
        steerCar(this,t,input,(tangentAt(this.d)-tangentAt(oldD))/t,traction,inertia,limitV);
      }else{
        const want=this.axis*limitV*(1-.30*Math.abs(this.slip)-.12*this.driftPower)+this.slip*2.6*this.driftPower;
        const rate=(input?12:18)*inertia*traction*(1-.43*Math.abs(this.slip))*(1-.55*this.driftPower);
        this.vel+=(want-this.vel)*(1-Math.exp(-t*rate));
      }
    }else{
      const dx=lanes[this.lane]-this.x;
      this.vel+=limit(dx*110*stats.grip-this.vel*19,-104*stats.grip,104*stats.grip)*t;
      this.vel=limit(this.vel,-13.5*stats.grip,13.5*stats.grip);
    }
    this.x=limit(this.x+this.vel*t,-5.58,5.58);
    if(Math.abs(this.x)>=5.58&&this.x*this.vel>0){
      this.vel=0;
      if(this.arcadeSteering){
        if(this.x*this.axis>1&&this.speed>13&&this.motion.scrape<=0){
          this.motion.scrape=.32;this.events.push('scrape');
        }
        this.headingError*=Math.exp(-t*9);
        // Recoverable shoulder scrub, not an invisible wall that kills.
        this.speed=Math.max(0,this.speed-7*t);
      }
    }
    if(analog)this.lane=limit(Math.round((this.x+5.4)/3.6),0,3);
    const ratio=(this.performance?.cruise??(this.route.reach*stats.speed))/49;
    const redline=[0,13,23,34,45,57,74,97];
    this.shiftTime=fall(this.shiftTime,t);
    const before=this.gear;
    if(!this.shiftTime){
      if(this.gear<7&&this.speed>redline[this.gear]*ratio)this.gear++;
      else if(this.gear>1&&this.speed<.77*redline[this.gear-1]*ratio)this.gear--;
    }
    if(before!==this.gear)this.shiftTime=.106-.012*this.tier;
    const rpm=limit(890+this.speed*6550/(redline[this.gear]*ratio)+520*Math.abs(this.slip),890,7900);
    this.rpm+=(rpm-this.rpm)*(1-Math.exp(-t*19));
    const look=roadRot(this.d,15+Math.min(23,this.speed*.38),this.route);
    const bump=gradeAt(this.d+2.8,this.route)-gradeAt(this.d-2.8,this.route);
    const gradeChange=gradeAt(this.d+19,this.route)-gradeAt(this.d,this.route);
    updateRig(this,t,keys,oldSpeed,look,bump,gradeChange);
    tyreMotion(this,t,this.d-oldD,keys);
    if(this.arcadeSteering)slideReward(this,t,this.d-oldD,wasDrifting);
    if(this.drifting&&this.speed>14){
      this.skidClock+=t;
      if(this.skidClock>=.032){
        this.skidClock-=.032;
        this.skids.push({d:this.d,x:this.x,yaw:limit(-this.vel*.01+this.driftYaw-this.slip*.046,-.62,.62),time:this.time});
        if(this.skids.length>36)this.skids.shift();
      }
    }else this.skidClock=0;
    while(this.skids.length&&this.time-this.skids[0].time>2.5)this.skids.shift();
  }
  advance(t,keys){
    this.time+=t;
    for(const n of ['impact','invul','pulse','chainTime'])this[n]=fall(this[n],t);
    if(!this.chainTime)this.chain=0;
    const nitro=!!keys.boost && !keys.brake && !keys.drift && this.nitro>0 && (this.boost||this.nitro>4);
    if(nitro&&!this.boost){this.motion.launch=.36;this.events.push('boost')}
    this.boost=nitro;
    this.nitro=limit(this.nitro+t*(nitro?-30/this.stats.nitro:1.25*this.stats.nitro),0,100);
    const previousD=this.d;
    this.drive(t,keys,nitro);
    const pressure=this.id===2?this.route.pressure+this.level*2.8:this.route.pressure+this.level*.9;
    this._retireAhead();
    const npcPool=[...this.cars,...this.policeCars.filter(p=>p.active!==false)];
    // Front cars move first, so rear cars and patrols react to actual positions.
    for(const c of [...this.cars].sort((a,b)=>flowOf(b)-flowOf(a)||flowOf(a)*(b.z-a.z))){
      if(c.contact){separateContact(this,c,npcPool,t,previousD);continue}
      if(!c.wreck){
        if(!Number.isFinite(c.cruise))c.cruise=c.v;
        const flow=flowOf(c);
        const target=followingSpeed(c,npcPool,c.hit?5:Math.abs(c.cruise));
        c.v=flow*Math.max(0,c.v*flow+limit((target-c.v*flow)*3,-38,8)*t);
        let nextX=c.x;
        if(c.hit){nextX=limit(c.x+(c.push||Math.sign(c.x||1))*t*3.1,-7.2,7.2);c.spin=limit((c.spin||0)+(c.push||1)*t*.55,-.65,.65)}
        advanceNPC(c,t,npcPool,nextX)
      }
      const z=c.z-this.d,lateral=Math.abs(c.x-this.x);
      if(c.z>=this.route.length-4)c.passed=true;
      if(c.passed)continue;
      // Anticipate at most one 90 Hz substep of closing speed. A fast,
      // oncoming car should hit the bumper, never start inside the bonnet.
      const touching=this.arcadeSteering
        ? z> -4.12&&z<4.46+Math.max(0,this.speed-c.v)*t&&lateral<1.86
        : Math.abs(z)<4.08&&lateral<1.86;
      if(touching&&this.invul&&this.arcadeSteering){beginContact(this,c,z);continue}
      if(touching&&!this.invul){
        // One heart per fresh contact. A scrape and a head-on hit differ
        // in speed loss, impulse, visible damage and sound.
        const headOn=flowOf(c)<0||c.wreck;
        const closing=Math.abs(this.speed-c.v);
        const severity=this.arcadeSteering?limit(.28+.52*limit(closing/46,0,1)+.2*(1-lateral/1.86),.28,1):1;
        this.invul=1.65;this.impact=.9;this.crashes++;
        this.impactSide=Math.sign(this.x-c.x)||Math.sign(this.arcadeSteering?c.x:this.vel)||1;
        this.damage=Math.min(100,this.damage+(c.wreck?25:14)*(.55+.45*severity)/this.stats.armor);
        this.chain=this.chainTime=0;
        contact(this,this.impactSide,severity);
        const loss=(headOn?.62:.43)*(.45+.55*severity)/this.stats.armor;
        this.speed=Math.max(Math.min(this.speed,12),this.speed*(1-loss));
        this.nitro=Math.max(0,this.nitro-(c.wreck?20:12)/this.stats.armor);
        c.passed=c.hit=true;
        if(this.arcadeSteering)beginContact(this,c,z);
        else if(!c.wreck){c.v=flowOf(c)*5;c.push=-this.impactSide;c.spin=c.push*.18}
        // Nudge into a free neighbouring lane on impact.
        const from=lanes.reduce((best,x,i)=>Math.abs(x-c.x)<Math.abs(lanes[best]-c.x)?i:best,0);
        const free=[from-1,from+1].filter(i=>i>=0&&i<4&&!this.cars.some(a=>a!==c&&!a.passed&&a.x===lanes[i]&&Math.abs(a.z-this.d)<17));
        if(free.length)this.lane=free.sort((a,b)=>Math.abs(a-this.lane)-Math.abs(b-this.lane))[0];
        this.events.push('crash');
      }else if(z< -4.1){
        c.passed=true;if(c.wreck){this.score+=90;continue}
        // Meeting an oncoming vehicle is not an overtake. Avoid awarding
        // repeatable near-miss rewards just by waiting in the wrong lane.
        if(lateral<4.3&&!this.invul){
          this.motion.near=.38;this.motion.passSide=Math.sign(c.x-this.x);
          this.events.push('pass');
        }
        if(flowOf(c)<0)continue;
        this.passed++;this.score+=60;
        if(!this.invul && lateral<4.3){
          this.clean++;this.chain=Math.min(5,this.chain+1);this.chainTime=5.5;
          this.score+=120*this.chain;this.nitro=Math.min(100,this.nitro+7);
          this.events.push('near');
        }
      }
    }
    for(const a of this.cells)if(!a.taken&&Math.abs(a.z-this.d)<2.35&&Math.abs(a.x-this.x)<1.56){
      a.taken=true;this.pulse=.4;this.score+=225;
      this.nitro=Math.min(100,this.nitro+31);this.events.push('cell');
    }
    for(const coin of this.coins)if(!coin.taken&&Math.abs(coin.z-this.d)<2.5&&Math.abs(coin.x-this.x)<1.5){
      coin.taken=true;this.credits+=coin.value;this.events.push('coin');
    }
    this.chase(t,pressure,npcPool);
    // HUD reports the actual nearest patrol's world-space separation. Units
    // persist at long range; the gap can grow to hundreds of metres and
    // closes naturally if a racer slows down.
    const leadingPolice=this.policeCars.filter(p=>p.active!==false&&p.z<=this.policeCeiling).reduce((best,p)=>Math.max(best,p.z),-Infinity);
    const trailingD=this.policeCeiling+patrolGap;
    if(Number.isFinite(leadingPolice))this.gap=Math.max(0,trailingD-leadingPolice);
    // Wrecks stay still; traffic can overtake their original spawn order.
    // Keep traffic around both racers without accumulating every car along
    // the gap between them in a long-distance online race.
    const peer=this.pursuitPeer,remoteD=peer?peer.d:this.d;
    this.cars=this.cars.filter(c=>c.z>=this.d-310||c.z>=remoteD-310&&c.z<=remoteD+390);
    this.cells=this.cells.filter(c=>c.z>=this.d-15);
    this.coins=this.coins.filter(c=>c.z>=this.d-15);
    this.fill();
    if(this.health===0){this.lossReason='damage';this.done='caught'}
    else if(this.d>=this.route.length){this.d=this.route.length;this.done='escape'}
    if(this.done)this.events.push(this.done);
  }
  chase(t,pressure,pool=[...this.cars,...this.policeCars.filter(p=>p.active!==false)]){
    const peer=this.pursuitPeer;
    // The server's pursued flag still controls whose health/gap is charged,
    // but a pursuit unit cannot be ahead of either driver if updates arrive
    // out of order. Aim along the trailing racer's actual lane.
    const opponent=peer&&peer.d<this.d-.01?peer:null;
    const targetD=opponent?opponent.d:this.d,targetX=opponent?opponent.x:this.x;
    const targetSpeed=opponent&&Number.isFinite(opponent.speed)?opponent.speed:this.speed;
    const targetLane=opponent?lanes.reduce((best,x,i)=>Math.abs(x-targetX)<Math.abs(lanes[best]-targetX)?i:best,0):this.lane;
    const ceiling=targetD-patrolGap,local={x:this.x,z:this.d,v:this.speed,remote:true};
    if(peer)pool=[...pool,{x:peer.x,z:peer.d,v:Number.isFinite(peer.speed)?peer.speed:0,remote:true}];
    pool.push(local);
    // Safe spawning is outside both cameras only. On retargeting, withdraw
    // any impossible old position instead of sliding/teleporting a car across
    // the moving traffic. Search for a clear rear lane before rejoining.
    const vacant=(p,x,z)=>!pool.some(c=>c!==p&&c.active!==false&&Math.abs(c.x-x)<npcSide&&Math.abs(c.z-z)<npcGap+2);
    const rejoin=p=>{
      let z=targetD-132-p.index*31;
      for(let k=0;k<12;k++,z-=14)for(let i=0;i<2;i++){
        const lane=2+((p.lane-2+i+4)%2),x=lanes[lane];
        if(!vacant(p,x,z))continue;
        p.x=x;p.z=z;p.lane=lane;p.v=Math.min(targetSpeed,this.route.reach*.92);p.vel=0;
        p.hit=false;p.cooldown=0;p.active=true;p.decision=.55+p.index*.27;
        if(!pool.includes(p))pool.push(p);return true;
      }return false;
    };
    for(const p of this.policeCars){
      if(p.z>ceiling+.00001)p.active=false;
      if(p.active===false)rejoin(p);
    }
    pool=pool.filter(c=>c.active!==false);
    for(const p of [...this.policeCars].filter(p=>p.active!==false).sort((a,b)=>b.z-a.z)){
      const offset=p.z-targetD;
      p.cooldown=fall(p.cooldown,t);p.hit=p.cooldown>2.2;
      p.decision-=t;
      if(p.decision<=0){
        p.decision=.9+.27*p.index;
        const side=(Math.floor(this.time/4)+p.index)%2===0?1:-1;
        const preferred=limit(Math.abs(offset)<28?targetLane:targetLane+side,2,3);
        const current=lanes.reduce((best,x,i)=>Math.abs(x-p.x)<Math.abs(lanes[best]-p.x)?i:best,0);
        const lead=forwardCar(p,pool),blocked=lead&&lead.z-p.z<npcGap+Math.max(12,(p.v-lead.v)*1.6);
        const choices=[current-1,current,current+1].filter(l=>l>=2&&l<lanes.length&&(l===current||safeLane(p,l,pool)));
        choices.sort((a,b)=>{
          const score=l=>{const car=forwardCar(p,pool,lanes[l]),space=car?Math.min(90,Math.max(0,car.z-p.z)):90;return (blocked?space*.07:space*.015)-Math.abs(l-preferred)*1.7-(l!==current?.25:0)};
          return score(b)-score(a);
        });
        p.lane=choices[0]??current;
      }
      const dx=lanes[p.lane]-p.x;
      p.vel+=limit(dx*58-p.vel*13,-54,54)*t;
      p.vel=limit(p.vel,-8.8,8.8);
      let nextX=limit(p.x+p.vel*t,-5.58,5.58);
      const oldX=p.x,oldZ=p.z;
      // No lateral jumps into an adjacent car; use the same swept clearance
      // test as traffic. Peer and player are handled by the global rear cap.
      const traffic=pool.filter(c=>!c.remote);
      if(traffic.some(b=>b!==p&&Math.abs(b.z-oldZ)<npcGap+Math.abs(p.v-b.v)*t&&Math.abs(nextX-b.x)<npcSide&&Math.abs(oldX-b.x)>=npcSide)){
        nextX=oldX;p.vel=0;p.decision=Math.min(p.decision,.18);
      }
      const pursuitBase=this.performance&&!this.duel?Math.min(this.route.reach,this.performance.cruise-2.2):this.route.reach;
      let target=pursuitBase+pressure+2.7+.9*p.index;
      // Brake before reaching the back of a racer, regardless of lane.
      // A small closing speed still allows bumper contact when the player slows.
      const ahead=Math.max(0,ceiling-oldZ);
      target=Math.min(target,Math.max(0,targetSpeed+ahead*.44));
      if(p.cooldown)target=Math.min(target,this.route.reach*.72);
      target=followingSpeed(p,traffic,target,nextX);
      // A weak car gets a fair standing start before the pursuit accelerates.
      const patrolAccel=Math.min(9.2,this.time<4&&this.performance?Math.max(1.7,this.performance.accel*1.3):9.2);
      p.v+=limit((target-p.v)*2,-42,patrolAccel)*t;
      const lead=forwardCar(p,traffic,nextX),freeZ=lead?lead.z-npcGap:Infinity;
      // Never move a pursuing body backwards or through another car. If the
      // cap moves backwards due to a remote correction, the unit is retired
      // on the next substep and can only rejoin in an empty rear lane.
      const nextZ=Math.max(oldZ,Math.min(oldZ+p.v*t,ceiling,freeZ));
      if(nextZ<oldZ+p.v*t-1e-6)p.v=Math.min(p.v,Math.max(0,(nextZ-oldZ)/t));
      p.x=nextX;p.z=nextZ;
      if(this.pursued&&!opponent&&!p.cooldown&&!this.invul&&this.d-p.z<=patrolContact&&this.d-p.z>=patrolGap-.001&&Math.abs(p.x-this.x)<1.75){
        this.invul=1.65;this.impact=.72;this.crashes++;
        this.damage=Math.min(100,this.damage+9/this.stats.armor);
        this.impactSide=Math.sign(this.x-p.x)||p.direction;
        contact(this,this.impactSide,.58,true);
        this.chain=this.chainTime=0;
        this.speed=Math.max(Math.min(this.speed,15),this.speed*(1-.18/this.stats.armor));
        this.nitro=Math.max(0,this.nitro-6/this.stats.armor);
        p.cooldown=4.2;
        const escape=[p.lane+p.direction,p.lane-p.direction].find(l=>l>=2&&l<4&&safeLane(p,l,traffic));
        if(escape!==undefined)p.lane=escape;
        p.v=Math.min(p.v,this.route.reach*.58);this.events.push('police','crash');
      }
    }
  }
}
