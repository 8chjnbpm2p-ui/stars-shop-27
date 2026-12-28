// All distances are metres, times seconds, velocities metres per second.
// This module owns the rules, never reads the DOM, and runs identically on both renderers.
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
function forwardCar(a,pool,x=a.x){
  let nearest=null;for(const b of pool)if(a!==b&&Math.abs(b.x-x)<npcSide&&b.z>=a.z-.01&&(!nearest||b.z<nearest.z))nearest=b;
  return nearest;
}
function followingSpeed(a,pool,target,x=a.x){
  const b=forwardCar(a,pool,x);if(!b)return target;
  const distance=b.z-a.z-npcGap,rel=Math.max(0,a.v-b.v);
  const brakeDistance=rel*rel/56+Math.max(2,a.v*.14);
  return distance<brakeDistance?Math.min(target,Math.max(0,b.v+distance*.58)):target;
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
  if(b&&nextZ>b.z-npcGap){
    nextZ=b.z-npcGap;a.v=Math.min(a.v,Math.max(0,b.v));
  }
  a.z=nextZ;
}

export const curve=s=>16*Math.sin(s*.008)+6*Math.sin(s*.014+1.8)+28*Math.sin(s*.0034);
const derivative=s=>.128*Math.cos(s*.008)+.084*Math.cos(s*.014+1.8)+.0952*Math.cos(s*.0034);
export function bend(s,z){
  // Player-centric coordinates, subtract the tangent at the current car location.
  return (curve(s+z)-curve(s)-z*derivative(s))*.92;
}
export function roadRot(s,z){return (derivative(s)-derivative(s+z))*.92}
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
    this.carId=typeof options?.carId==='string'&&/^[a-z0-9_-]{1,32}$/.test(options.carId)?options.carId:'vortex';
    this.stats=normalizeStats(options?.stats);this.tuningVisuals=options?.tuningVisuals&&typeof options.tuningVisuals==='object'?{...options.tuningVisuals}:{};
    this.playerNumber=options.playerNumber===1||options.playerNumber===2?options.playerNumber:0;
    this.duel=!!this.playerNumber;this.pursued=!this.duel||options.pursued!==false;
    this.lane=this.playerNumber===2?2:1;this.x=lanes[this.lane];this.vel=0;this.speed=24;this.d=0;this.time=0;
    this.gap=this.route.gap;this.nitro=62;this.boost=false;this.impact=0;
    this.invul=0;this.pulse=0;this.damage=0;this.impactSide=1;this.score=0;this.clean=0;this.crashes=0;this.passed=0;
    this.chain=0;this.chainTime=0;this.rivalV=23;this.done='';this.events=[];
    this.cars=[];this.cells=[];this.coins=[];this.credits=0;this.rows=0;this.next=102;this.fill();
    // The existing main patrol uses gap/getPoliceX. Additional patrol units drive
    // independently in world coordinates with staggered starts and lane decisions.
    this.policeCars=Array.from({length:this.route.police},(_,i)=>({
      type:6,role:i===0?'interceptor':'pursuit',x:lanes[(i*2+2)%4],z:i===0?145:-108-48*i,
      lane:(i*2+2)%4,v:i===0?23:24,vel:0,hit:false,cooldown:0,decision:.8+i*.55,
      index:i,direction:i%2?-1:1
    }));
  }
  get level(){return this.id===2?Math.min(1.5,this.d/4200):this.d/this.route.length}
  setPursuit(pursued){
    const next=!this.duel||Boolean(pursued);
    if(this.pursued!==next){this.pursued=next;this.gap=next?Math.max(35,Math.min(95,this.gap)):110}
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
      if(n===0) l.splice(0,4,1,3,2,0);
      const accident=n>=4&&n%this.route.wreckEvery===4;
      const v=16+(this.id===1||this.route.reach>=52?1:0);
      // Credits spawn in a lane reserved from that traffic wave, using no extra
      // random draws so existing route seeds and replay traffic remain stable.
      const coinZ=n===0?41:this.next-36;
      if(coinZ<this.route.length-8)this.coins.push({z:coinZ,x:lanes[l[n%3===2?3:2]],taken:false,value:n%7===6?25:10});
      if(accident){
        // A stopped wreck and a second vehicle on a different lane: two clear lanes remain.
        this.cars.push({z:this.next,x:lanes[l[0]],v:0,type:Math.floor(r()*5),passed:false,hit:false,wreck:true,spin:l[0]<2?.48:-.48});
        this.cars.push({z:this.next+9,x:lanes[l[1]],v:0,type:Math.floor(r()*5),passed:false,hit:false,wreck:true,spin:l[1]<2?-.22:.22});
        this.cells.push({z:this.next-23,x:lanes[l[2]],taken:false});
        this.next+=this.route.spacing+30;
        continue;
      }
      const count=n===0?1:(r()<this.route.traffic+this.level*.15?2:1);
      for(let i=0;i<count;i++){
        this.cars.push({z:this.next+i*7,x:lanes[l[i]],v,type:Math.floor(r()*5),passed:false,hit:false});
      }
      if(n%(this.route.cellEvery||2)===0)this.cells.push({z:n===0?61:this.next-21,x:lanes[l[2]],taken:false});
      this.next+=this.route.spacing+Math.round(r()*18)-13*this.level;
    }
  }
  steer(dir){
    if(!this.done)this.lane=limit(this.lane+Math.sign(dir),0,3);
  }
  getPoliceX(){const p=this.policeCars.filter(c=>c.z<=this.d).sort((a,b)=>b.z-a.z)[0];return p?.x??this.x}
  step(dt,keys={}){
    if(this.done)return;
    // Substeps keep contact tests stable on a slow phone or after a dropped frame.
    dt=limit(dt,0,.12);
    while(dt>1e-8 && !this.done){const t=Math.min(dt,1/90);this.advance(t,keys);dt-=t}
  }
  advance(t,keys){
    this.time+=t;
    for(const n of ['impact','invul','pulse','chainTime'])this[n]=fall(this[n],t);
    if(!this.chainTime)this.chain=0;
    const nitro=!!keys.boost && !keys.brake && this.nitro>0 && (this.boost||this.nitro>4);
    if(nitro&&!this.boost)this.events.push('boost');
    this.boost=nitro;
    this.nitro=limit(this.nitro+t*(nitro?-30/this.stats.nitro:1.25*this.stats.nitro),0,100);
    const target=keys.brake?16:Math.min(maxSpeed,this.route.reach*this.stats.speed+(nitro?24*Math.sqrt(this.stats.nitro):0));
    this.speed+=limit((target-this.speed)*2.05,-29,(nitro?28:10.5)*this.stats.accel)*t;
    this.d+=this.speed*t;
    const dx=lanes[this.lane]-this.x;
    this.vel+=limit(dx*110*this.stats.grip-this.vel*19,-104*this.stats.grip,104*this.stats.grip)*t;
    this.vel=limit(this.vel,-13.5*this.stats.grip,13.5*this.stats.grip);
    this.x=limit(this.x+this.vel*t,-5.58,5.58);
    const pressure=this.id===2?this.route.pressure+this.level*2.8:this.route.pressure+this.level*.9;
    this.rivalV+=limit((this.route.reach+pressure-this.rivalV)*2,-22,10.2)*t;
    this.gap=this.pursued?limit(this.gap+t*(this.speed-this.rivalV),0,110):110;
    const npcPool=[...this.cars,...this.policeCars];
    // Front cars move first, so rear cars and patrols react to actual positions.
    for(const c of [...this.cars].sort((a,b)=>b.z-a.z)){
      if(!c.wreck){
        if(!Number.isFinite(c.cruise))c.cruise=c.v;
        const target=followingSpeed(c,npcPool,c.hit?10:c.cruise);
        c.v+=limit((target-c.v)*3,-38,8)*t;
        let nextX=c.x;
        if(c.hit){nextX=limit(c.x+(c.push||Math.sign(c.x||1))*t*3.1,-7.2,7.2);c.spin=limit((c.spin||0)+(c.push||1)*t*.55,-.65,.65)}
        advanceNPC(c,t,npcPool,nextX)
      }
      const z=c.z-this.d,lateral=Math.abs(c.x-this.x);
      if(c.z>=this.route.length-4)c.passed=true;
      if(c.passed)continue;
      if(!this.invul&&Math.abs(z)<4.08 && lateral<1.86){
        this.invul=1.65;this.impact=.9;this.crashes++;this.damage=Math.min(100,this.damage+(c.wreck?25:14)/this.stats.armor);this.impactSide=Math.sign(this.x-c.x)||Math.sign(this.vel)||1;this.chain=this.chainTime=0;
        this.speed=Math.max(12,this.speed*(1-(c.wreck?.62:.43)/this.stats.armor));this.nitro=Math.max(0,this.nitro-(c.wreck?20:12)/this.stats.armor);
        if(this.pursued)this.gap-=((this.id===1?21:17)+(c.wreck?7:0))/this.stats.armor;c.passed=c.hit=true;if(!c.wreck){c.v=10;c.push=-this.impactSide;c.spin=c.push*.18}
        // Nudge into a free neighbouring lane on impact.
        const from=lanes.reduce((best,x,i)=>Math.abs(x-c.x)<Math.abs(lanes[best]-c.x)?i:best,0);
        const free=[from-1,from+1].filter(i=>i>=0&&i<4&&!this.cars.some(a=>a!==c&&!a.passed&&a.x===lanes[i]&&Math.abs(a.z-this.d)<17));
        if(free.length)this.lane=free.sort((a,b)=>Math.abs(a-this.lane)-Math.abs(b-this.lane))[0];
        this.events.push('crash');
      }else if(z< -4.1){
        c.passed=true;if(c.wreck){this.score+=90;continue}this.passed++;this.score+=60;
        if(!this.invul && lateral<4.3){
          this.clean++;this.chain=Math.min(5,this.chain+1);this.chainTime=5.5;
          this.score+=120*this.chain;this.nitro=Math.min(100,this.nitro+7);
          this.gap=Math.min(110,this.gap+3.1);this.events.push('near');
        }
      }
    }
    for(const a of this.cells)if(!a.taken&&Math.abs(a.z-this.d)<2.35&&Math.abs(a.x-this.x)<1.56){
      a.taken=true;this.pulse=.4;this.score+=225;this.gap=Math.min(110,this.gap+5);
      this.nitro=Math.min(100,this.nitro+31);this.events.push('cell');
    }
    for(const coin of this.coins)if(!coin.taken&&Math.abs(coin.z-this.d)<2.5&&Math.abs(coin.x-this.x)<1.5){
      coin.taken=true;this.credits+=coin.value;this.events.push('coin');
    }
    this.chase(t,pressure,npcPool);
    // Wrecks stay still; traffic can overtake their original spawn order.
    this.cars=this.cars.filter(c=>c.z>=this.d-25);
    this.cells=this.cells.filter(c=>c.z>=this.d-15);
    this.coins=this.coins.filter(c=>c.z>=this.d-15);
    this.fill();
    if(this.health===0){this.lossReason='damage';this.done='caught'}
    else if(this.pursued&&this.gap<=0){this.gap=0;this.lossReason='patrol';this.done='caught'}
    else if(this.d>=this.route.length){this.d=this.route.length;this.done='escape'}
    if(this.done)this.events.push(this.done);
  }
  chase(t,pressure,pool=[...this.cars,...this.policeCars]){
    const opponent=this.duel&&!this.pursued&&this.peer&&!this.peer.done&&Number.isFinite(this.peer.d)&&Number.isFinite(this.peer.x)?this.peer:null;
    // The remote car is a non-mutating physical obstacle in this client's view.
    if(opponent)pool=[...pool,{x:opponent.x,z:opponent.d,v:Number.isFinite(opponent.speed)?opponent.speed:0,remote:true}];
    const targetD=opponent?opponent.d:this.d,targetX=opponent?opponent.x:this.x;
    const targetSpeed=opponent&&Number.isFinite(opponent.speed)?opponent.speed:this.speed;
    const targetLane=opponent?lanes.reduce((best,x,i)=>Math.abs(x-targetX)<Math.abs(lanes[best]-targetX)?i:best,0):this.lane;
    for(const p of [...this.policeCars].sort((a,b)=>b.z-a.z)){
      const localOffset=p.z-this.d,offset=p.z-targetD;
      p.cooldown=fall(p.cooldown,t);p.hit=p.cooldown>2.2;
      if(p.cooldown===0&&offset < -260){
        // Units that fell far behind rejoin from outside the visible roadway.
        p.z=targetD-180-p.index*18;p.v=this.route.reach*.92;
      }
      p.decision-=t;
      if(p.decision<=0){
        p.decision=.9+.27*p.index;
        // Approach from a predictable lane before following the player. A lane
        // change gives the driver a real opportunity to evade a closing unit.
        const side=(Math.floor(this.time/4)+p.index)%2===0?1:-1;
        const preferred=Math.abs(offset)<28?targetLane:limit(targetLane+side,0,3);
        const current=lanes.reduce((best,x,i)=>Math.abs(x-p.x)<Math.abs(lanes[best]-p.x)?i:best,0);
        const lead=forwardCar(p,pool),blocked=lead&&lead.z-p.z<npcGap+Math.max(12,(p.v-lead.v)*1.6);
        const choices=[current-1,current,current+1].filter(l=>l>=0&&l<lanes.length&&(l===current||safeLane(p,l,pool)));
        choices.sort((a,b)=>{
          const score=l=>{const car=forwardCar(p,pool,lanes[l]),space=car?Math.min(90,car.z-p.z):90;return (blocked?space*.07:space*.015)-Math.abs(l-preferred)*1.7-(l!==current?.25:0)};
          return score(b)-score(a);
        });
        p.lane=choices[0]??current;
      }
      const dx=lanes[p.lane]-p.x;
      p.vel+=limit(dx*58-p.vel*13,-54,54)*t;
      p.vel=limit(p.vel,-8.8,8.8);const nextX=limit(p.x+p.vel*t,-5.58,5.58);
      let target=this.route.reach+pressure+2.7+.9*p.index;
      if(p.role==='interceptor'&&offset>30)target=this.route.reach*.67;
      else if(offset>26)target=this.route.reach*.81;
      else if(Math.abs(offset)<10)target=limit(targetSpeed+1.2,this.route.reach*.76,this.route.reach+pressure+3);
      if(p.cooldown)target=this.route.reach*.72;
      target=followingSpeed(p,pool,target,nextX);
      p.v+=limit((target-p.v)*2,-42,9.2)*t;advanceNPC(p,t,pool,nextX);
      if(this.pursued&&!p.cooldown&&!this.invul&&Math.abs(p.z-this.d)<4.0&&Math.abs(p.x-this.x)<1.75){
        this.invul=1.65;this.impact=.72;this.crashes++;
        this.damage=Math.min(100,this.damage+9/this.stats.armor);
        this.impactSide=Math.sign(this.x-p.x)||p.direction;
        this.chain=this.chainTime=0;
        this.speed=Math.max(15,this.speed*(1-.18/this.stats.armor));
        this.nitro=Math.max(0,this.nitro-6/this.stats.armor);this.gap-=5/this.stats.armor;
        p.cooldown=4.2;p.lane=limit(this.lane+p.direction,0,3);
        p.v=this.route.reach*.58;this.events.push('police','crash');
      }
      // Collision cooldown suppresses duplicate damage, not the physical body.
      if(Math.abs(p.z-this.d)<4.5&&Math.abs(p.x-this.x)<1.9){
        p.z=this.d+(localOffset>=0?4.5:-4.5);if(localOffset<0)p.v=Math.min(p.v,this.speed);
        const escape=[p.lane+p.direction,p.lane-p.direction].find(l=>l>=0&&l<4&&safeLane(p,l,pool));if(escape!==undefined)p.lane=escape;
      }
      // If the player shunts a patrol into a stopped vehicle, resolve the squeeze.
      // Never let the patrol appear inside another NPC while the cooldown is active.
      const occupied=(x,z)=>pool.some(c=>c!==p&&Math.abs(c.x-x)<npcSide&&Math.abs(c.z-z)<npcGap-.01);
      if(occupied(p.x,p.z)){
        const free=lanes.map((x,i)=>({x,i})).filter(l=>!occupied(l.x,p.z)&&!(Math.abs(p.z-this.d)<4.5&&Math.abs(l.x-this.x)<1.9)).sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x))[0];
        if(free){p.x=free.x;p.lane=free.i;p.vel=0;p.v=Math.min(p.v,this.route.reach*.65)}
        else{
          let z=p.z;for(let i=0;i<12&&(occupied(p.x,z)||(Math.abs(z-this.d)<4.5&&Math.abs(p.x-this.x)<1.9));i++)z-=npcGap;
          p.z=z;p.v=Math.min(p.v,this.route.reach*.5)
        }
      }
    }
  }
}
