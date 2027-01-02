import {Nav,createMap,clamp,damp,angle,eye,distance,random,forward,obstruction,visible,capsule,moveBody,ground,HEIGHT,R} from './arena.js';

export const TEAM=['Спектр','Коралл'];
export const TINT=['#3be5ff','#ff6957'];
export const GEAR=[
  {name:'Пульсар',class:'Универсальный',tag:'PLS • 04',damage:25,delay:.145,spread:.012,load:1.42,capacity:24,reserve:144,zoom:1.35,accent:'#d8ff39'},
  {name:'Вихрь',class:'Скоростной',tag:'VXR • 02',damage:15,delay:.071,spread:.027,load:1.68,capacity:40,reserve:200,zoom:1.24,accent:'#59edff'},
  {name:'Зенит',class:'Дальнобойный',tag:'ZNT • 09',damage:74,delay:.78,spread:.003,load:1.99,capacity:7,reserve:49,zoom:2.2,accent:'#ff7949'},
  {name:'Искра',class:'Лёгкий',tag:'ISK • 01',damage:34,delay:.225,spread:.009,load:.96,capacity:14,reserve:112,zoom:1.45,accent:'#cad4ff'}
];
export const DIFFICULTIES=['Лёгкий','Средний','Сложный'];
// AI tuning affects only the fictional arena opponents. Damage, equipment,
// physics and occlusion remain the same for every participant.
const BOT_LEVELS=[
  {react:.65,jitter:.24,error:.112,scan:.16,scanJitter:.09,view:1.26,turn:4.1,pitch:10,fireGate:.35,align:.20,strafe:.43,stance:.65,stanceJitter:1.15,jump:.115,crouch:.88,reload:.28,memory:1.45},
  {react:.31,jitter:.16,error:.046,scan:.105,scanJitter:.065,view:1.46,turn:6.7,pitch:15,fireGate:.84,align:.16,strafe:.53,stance:.43,stanceJitter:.83,jump:.085,crouch:.80,reload:.37,memory:1.85},
  {react:.13,jitter:.09,error:.017,scan:.07,scanJitter:.045,view:1.60,turn:9.1,pitch:19,fireGate:.985,align:.13,strafe:.62,stance:.32,stanceJitter:.72,jump:.052,crouch:.71,reload:.49,memory:2.35}
];
const botLevel=d=>BOT_LEVELS[d]??BOT_LEVELS[1];
export const STEP=1/60;
const tags=['Lime','Скат','Delta','Рэйн','Nova','Туман','Aero','Фаза','Тайга','Иней','Оникс','Kite','Звук','Pulse','Ирис','Rubin'];
const randomSign=r=>r()<.5?-1:1;
const magazine=id=>({id,left:GEAR[id].capacity,reserve:GEAR[id].reserve});
export const slot=p=>p.slots[p.active];
export const gear=p=>GEAR[slot(p).id];
const cool=(p,k)=>p[k]=Math.max(0,p[k]-STEP);
const empty=Object.freeze({});
function participant(id,team,name,type){
  return {id,team,name,type,score:0,falls:0,helps:0,damage:0,shots:0,hits:0,streak:0,bestStreak:0,alive:false,
    x:0,z:0,y:0,yaw:0,pitch:0,duck:0,vx:0,vz:0,vy:0,traveled:0,goal:null,memory:null,lastSeen:-20,respawn:0};
}
export class Session{
  constructor({team=0,practice=false,duel=false,onlinePlayers=null,profile='Гость',primary=0,difficulty=1,limit=25,seconds=180,seed=Date.now(),autoFire=false}={}){
    this.practice=practice;
    this.duel=!!duel&&!practice;
    this.online=Array.isArray(onlinePlayers)&&onlinePlayers.length>0;
    this.humans=this.online?Math.min(this.duel?2:5,onlinePlayers.length):1;
    this.map=createMap(practice);
    if(this.duel){
      // A closer, symmetric spawn formation uses the existing terminal's
      // collision geometry. Both sides reach the central lanes quickly.
      const points=[[-4,8],[5.3,8],[-12,8],[1,8.8],[12,7.5]];
      this.map.pads=[1,-1].map(side=>points.map(([x,z])=>({x:x*side,z:z*side})));
      this.map.goals=this.map.goals.filter(a=>Math.abs(a.x)<=15&&Math.abs(a.z)<=10);
    }
    this.nav=practice||this.online&&this.duel?null:new Nav(this.map);this.rnd=random(seed);
    this.practice=practice;this.autoFire=autoFire;this.t=0;this.limit=limit;
    this.remaining=seconds;this.scores=[0,0];this.events=[];this.finished=false;this.winner=null;
    this.difficulty=difficulty;this.nextScan=0;
    const offset=Math.floor(this.rnd()*tags.length);
    const me=practice||this.online?0:team;
    this.player=participant(0,me,this.online?onlinePlayers[0].name:profile,this.online?onlinePlayers[0].primary:primary);
    this.actors=[this.player];
    for(let i=1;i<(practice?6:this.duel?2:10);i++){
      const side=practice?1:this.duel?1-me:(i<5?me:1-me);
      const human=this.online&&i<this.humans?onlinePlayers[i]:null;
      this.actors.push(participant(i,side,human?human.name:practice?'Мишень '+i:tags[(offset+i)%tags.length],human?human.primary:[0,3,1,2,0][i%5]));
    }
    for(const a of this.actors)this.deploy(a,true);
  }
  deploy(p,first=false){
    const map=this.map,pads=map.pads[p.team];
    let s=pads[this.practice?Math.max(0,p.id-1):this.duel?0:p.id%5];
    if(!first&&!this.practice){
      let best=-Infinity,hidden=false;
      const candidates=[];
      for(const pad of pads){
        const sample={x:pad.x,y:ground(map,pad.x,pad.z),z:pad.z,duck:0};
        let nearest=50,viewers=0,score=this.rnd()*4,onscreen=false;
        for(const a of this.actors){
          if(a===p||!a.alive)continue;
          const d=distance(sample,a);
          if(d<2.4)score-=180;
          if(a.team===p.team)continue;
          nearest=Math.min(nearest,d);
          const los=visible(map,a,sample,.84)||visible(map,a,sample,.5);
          if(los){
            viewers++;
            if((a===this.player||this.online&&a.id<this.humans)&&Math.abs(angle(Math.atan2(pad.x-a.x,a.z-pad.z)-a.yaw))<1.22)onscreen=true;
          }
        }
        score+=Math.min(nearest,23)*1.5-19*viewers-(nearest<7?95:0);
        if(!onscreen)hidden=true;
        candidates.push({pad,score,onscreen});
      }
      for(const c of candidates){
        if((hidden&&c.onscreen)||c.score<=best)continue;
        s=c.pad;best=c.score;
      }
      // Never pop a fresh opponent into the player's view.
      if(!hidden||best< -100){p.respawn=.32;return false}
    }
    const {x,z}=s,side=p.team?1:-1;
    const yaw=Math.atan2(-x*.42,z);
    Object.assign(p,{x,z,startX:x,startZ:z,y:ground(map,x,z),yaw,pitch:0,vx:0,vz:0,vy:0,grounded:true,
      alive:true,hp:100,shield:40,duck:0,protection:this.practice?0:(first?.72:1.6),sinceDamage:0,
      active:0,slots:[magazine(p.type),magazine(p.type===3?0:3)],reload:0,change:0,cooldown:0,fireQueued:false,aimNeedsRelease:false,aim:0,kick:0,
      streak:0,flash:0,pain:0,lastHit:new Map(),respawn:0,goal:null,track:null,focus:null,scan:.15*this.rnd(),
      memory:null,lastSeen:-20,thought:0,avoid:0,flank:randomSign(this.rnd),strafeTime:0,errX:0,errY:0,
      moved:0,blocked:0,lean:0,pace:0,recovery:0,progressX:x,progressZ:z,pathTime:0,side});
    if(!first)this.events.push({kind:'spawn',id:p.id});
    return true;
  }
  event(kind,p,more={}){this.events.push({kind,id:p.id,...more})}
  takeEvents(){const e=this.events;this.events=[];return e}
  change(p){
    if(!p.alive||p.change>0)return;
    p.active=1-p.active;p.reload=0;p.aim=0;p.change=.355;p.cooldown=Math.max(.2,p.cooldown*.5);p.fireQueued=false;
    this.event('change',p);
  }
  reload(p){
    if(!p.alive||p.reload>0||p.change>0)return;
    const m=slot(p);
    if(m.left>=gear(p).capacity)return;
    if(!m.reserve){if(!m.left)this.change(p);return}
    p.reload=gear(p).load;p.aim=0;p.fireQueued=false;
    this.event('load',p);
  }
  weaponTick(p){
    for(const k of ['cooldown','change','flash','pain','protection','recovery'])cool(p,k);
    p.kick*=Math.exp(-STEP*16);p.sinceDamage+=STEP;
    if(p.sinceDamage>5&&p.shield<40)p.shield=Math.min(40,p.shield+STEP*12);
    if(p.reload>0){
      cool(p,'reload');
      if(!p.reload){
        const m=slot(p),amount=Math.min(gear(p).capacity-m.left,m.reserve);
        m.left+=amount;if(!this.practice)m.reserve-=amount;
        this.event('ready',p);
      }
    }
    const m=slot(p);
    if(!m.left&&p.cooldown<=.02&&!p.reload&&!p.change){
      if(m.reserve)this.reload(p);
      else if(p.slots.some(a=>a.left+a.reserve>0))this.change(p);
      else {m.reserve=gear(p).capacity;this.reload(p)}
    }
  }
  trace(p,yaw,pitch){
    const o={x:p.x,y:eye(p),z:p.z},v=forward(yaw,pitch);
    let t=obstruction(this.map,o,v),target=null;
    for(const q of this.actors){
      if(!q.alive||q.team===p.team)continue;
      const d=capsule(o,v,q);
      if(d<t){t=d;target=q}
    }
    return {origin:o,end:{x:o.x+v.x*t,y:o.y+v.y*t,z:o.z+v.z*t},target,t};
  }
  fire(p){
    const m=slot(p),g=gear(p);
    if(!p.alive||p.cooldown>0||p.change>0||p.reload>0||!m.left)return;
    m.left--;
    p.shots++;p.protection=0;p.cooldown=g.delay;p.flash=.06;
    const spread=g.spread*(1-.63*p.aim)*(1-.26*p.duck)*(1+.65*p.pace+1.45*(!p.grounded));
    const k=this.rnd()*2*Math.PI,r=Math.sqrt(this.rnd())*spread;
    const shot=this.trace(p,p.yaw+Math.sin(k)*r,p.pitch+Math.cos(k)*r);
    p.kick=Math.min(1,p.kick+(m.id===2?1:.56));
    this.event('pulse',p,{...shot,weapon:m.id,hit:shot.target?.id??-1,target:undefined});
    const q=shot.target;
    if(!q||q.protection>0)return;
    const amount=Math.min(g.damage,q.hp+q.shield);
    const block=Math.min(q.shield,amount);
    q.shield-=block;q.hp=Math.max(0,q.hp-amount+block);q.pain=.13;q.sinceDamage=0;
    q.lastHit.set(p.id,this.t);p.damage+=amount;p.hits++;
    if(q.id&&q.focus===null){q.memory={x:p.x,z:p.z};q.lastSeen=this.t;q.scan=0}
    this.event('hit',p,{victim:q.id,blocked:block>0,amount,eliminated:q.hp<.001});
    if(q.hp<.001){
      q.alive=false;q.hp=0;q.falls++;q.respawn=this.practice?1.35:2.45;
      p.score++;p.streak++;p.bestStreak=Math.max(p.streak,p.bestStreak);
      this.scores[p.team]++;
      for(const [index,time] of q.lastHit)if(this.t-time<=4.5&&index!==p.id)this.actors[index].helps++;
      this.event('point',p,{victim:q.id,weapon:m.id});
      if(!this.practice&&this.scores[p.team]>=this.limit)this.finish();
    }
  }
  finish(){
    if(this.finished)return;
    this.finished=true;
    this.winner=this.practice||this.scores[0]===this.scores[1]?-1:Number(this.scores[1]>this.scores[0]);
    this.events.push({kind:'end',winner:this.winner});
  }
  move(p,x,z,duck,jump,run){
    const goal=duck?1:0,dt=STEP;
    p.duck=damp(p.duck,goal,15,dt);
    const speed=(run?7.45:5.85)*(1-.5*p.duck)*(1-.29*p.aim);
    const a=p.grounded?17:4.5;
    p.vx=damp(p.vx,x*speed,a,dt);p.vz=damp(p.vz,z*speed,a,dt);
    if(jump&&p.grounded&&p.duck<.45&&!p.recovery){
      p.vy=6.62;p.grounded=false;p.recovery=.72;
      this.event('jump',p);
    }
    const ox=p.x,oz=p.z;
    moveBody(this.map,p,p.vx*dt,p.vz*dt);
    const y=ground(this.map,p.x,p.z);
    p.vy-=dt*20.8;
    p.y+=dt*p.vy;
    if(p.y<=y||(p.grounded&&p.y-y<.11)){
      if(!p.grounded&&p.vy< -4)this.event('land',p);
      p.y=y;p.vy=0;p.grounded=true;
    }else p.grounded=false;
    const d=Math.hypot(p.x-ox,p.z-oz);
    const before=p.traveled;
    p.pace=damp(p.pace,clamp(d/dt/7.45,0,1),15,dt);
    p.lean=damp(p.lean,(x*Math.cos(p.yaw)+z*Math.sin(p.yaw))*.07,8,dt);
    p.traveled+=d;
    if(p.grounded&&Math.floor(before/1.83)!==Math.floor(p.traveled/1.83)&&p.duck<.6)this.event('step',p);
  }
  control(p,u){
    p.yaw=angle(p.yaw+(u.turn||0));p.pitch=clamp(p.pitch+(u.look||0),-1.38,1.38);
    if(u.swap)this.change(p);
    if(u.reload)this.reload(p);
    // Enforce the released aim state in the session too, so delayed or
    // held input cannot re-open ADS at the end of a reload.
    const aimBusy=p.reload>0||p.change>0;
    if(aimBusy)p.aimNeedsRelease=!!u.aim;
    else if(!u.aim)p.aimNeedsRelease=false;
    p.aim=damp(p.aim,u.aim&&!aimBusy&&!p.aimNeedsRelease?1:0,14,STEP);
    const lateral=u.x||0,advance=u.z||0;
    const L=Math.max(1,Math.hypot(lateral,advance));
    const s=Math.sin(p.yaw),c=Math.cos(p.yaw);
    this.move(p,(c*lateral+s*advance)/L,(s*lateral-c*advance)/L,u.duck,u.jump,advance>.86&&!u.fire&&!u.aim&&!u.duck);
    // Keep at most one manual tap pressed during the cooldown. Very short
    // taps no longer disappear just because they fall between ready frames.
    // The existing fictional weapon delay still decides the firing cadence.
    if(p.reload||p.change||!slot(p).left){p.fireQueued=false;return}
    if(u.firePressed)p.fireQueued=true;
    // Aim is entirely manual. Optional automatic fire only triggers when
    // the unassisted sight line actually intersects a visible opponent.
    if(u.fire||p.fireQueued||(this.autoFire&&this.trace(p,p.yaw,p.pitch).target)){
      const before=p.shots;this.fire(p);
      if(p.shots!==before)p.fireQueued=false;
    }
  }
  scan(p){
    const level=botLevel(this.difficulty);
    let best=null,value=Infinity,height=.69;
    for(const a of this.actors){
      if(!a.alive||a.team===p.team||a.protection>0)continue;
      const d=distance(p,a);
      if(d>43||d>6&&p.focus!==a&&Math.abs(angle(Math.atan2(a.x-p.x,p.z-a.z)-p.yaw))>level.view)continue;
      const rank=d*(p.focus===a?.73:1)*(1+this.rnd()*.14);
      if(rank>=value)continue;
      let h=.69;
      if(!visible(this.map,p,a,h)){
        if(!visible(this.map,p,a,.87))continue;
        h=.87;
      }
      value=rank;best=a;height=h;
    }
    if(p.focus!==best&&best){
      p.thought=level.react+this.rnd()*level.jitter;p.errX=0;p.errY=0;
    }
    p.focus=best;p.targetHeight=height;p.scan=level.scan+this.rnd()*level.scanJitter;
    if(best){
      p.lastSeen=this.t;p.memory={x:best.x,z:best.z};
      const err=level.error;
      p.errX=(this.rnd()-.5)*2*err;p.errY=(this.rnd()-.5)*1.48*err;
    }
  }
  bot(p){
    const dt=STEP,rnd=this.rnd,level=botLevel(this.difficulty);
    p.scan-=dt;p.pathTime-=dt;p.thought-=dt;p.strafeTime-=dt;
    if(p.scan<=0||p.focus&&!p.focus.alive)this.scan(p);
    // Drop a lost line of sight immediately. Movement and aim may pursue a
    // last seen location, but never a hidden actor's current coordinates.
    let target=p.focus;
    if(target&&(!target.alive||!visible(this.map,p,target,p.targetHeight))){
      p.focus=target=null;p.scan=0;
    }
    let x=0,z=0,yaw=p.yaw,pitch=0,fire=false,jump=false,duck=false;
    if(target){
      const d=distance(p,target);
      p.lastSeen=this.t;p.memory={x:target.x,z:target.z};
      const theta=Math.atan2(target.x-p.x,p.z-target.z);
      const nominal=Math.atan2(target.y+(HEIGHT-target.duck*.56)*p.targetHeight-eye(p),d);
      yaw=theta+p.errX;pitch=nominal+p.errY;
      const range=slot(p).id===2?21:slot(p).id===1?9:13;
      if(p.strafeTime<=0){
        p.flank=randomSign(rnd);p.strafeTime=level.stance+rnd()*level.stanceJitter;
        p.stance=rnd();jump=p.stance<level.jump&&d<14;
      }
      duck=p.stance>level.crouch&&p.grounded;
      const f=p.reload?-.54:clamp((d-range)*.085,-.66,.7);
      const v=p.flank*(duck?.17:level.strafe);
      x=Math.sin(theta)*f+Math.cos(theta)*v;
      z=-Math.cos(theta)*f+Math.sin(theta)*v;
      const rate=this.difficulty;
      fire=p.thought<=0&&Math.abs(angle(p.yaw-theta))<level.align&&Math.abs(p.pitch-nominal)<level.align;
      if(fire&&slot(p).id!==2&&Math.sin(this.t*3.2+p.id)>level.fireGate)fire=false;
      p.aim=damp(p.aim,Number(d>15&&rate>0&&!p.reload),6,dt);
    }else{
      if(slot(p).left<=gear(p).capacity*level.reload)this.reload(p);
      p.aim=damp(p.aim,0,9,dt);
      if(this.t-p.lastSeen<level.memory&&p.memory&&distance(p,p.memory)>1.2){
        if(p.goal!==p.memory&&(!p.goal||distance(p.goal,p.memory)>.6)){p.goal=p.memory;p.track=null;p.deadline=this.t+level.memory}
      }
      if(!p.goal||p.deadline<this.t||distance(p,p.goal)<1.35){
        const goals=this.map.goals;
        const early=this.t<3;
        const route=[3,0,1,4,2][p.id%5];
        const lane=p.team===0?1:-1;
        const first=goals[route];
        p.goal=early?{x:first.x*lane,z:first.z*lane}:goals[Math.floor(rnd()*goals.length)];
        p.deadline=this.t+5+rnd()*4;
        p.track=null;
      }
      if(!p.track||p.pathTime<0||distance(p,p.track)<.53){
        p.track=this.nav.steer(p,p.goal);p.pathTime=.16;
      }
      yaw=Math.atan2(p.track.x-p.x,p.z-p.track.z);
      x=Math.sin(yaw);z=-Math.cos(yaw);
      if(p.memory&&this.t-p.lastSeen<level.memory*.8)yaw=Math.atan2(p.memory.x-p.x,p.z-p.memory.z);
    }
    p.moved+=dt;
    if(p.moved>=.58){
      const progress=Math.hypot(p.x-p.progressX,p.z-p.progressZ);
      if(progress<.32){
        p.flank*=-1;p.goal=null;p.track=null;p.memory=null;
        if(!target)p.avoid=.3;
      }
      p.progressX=p.x;p.progressZ=p.z;p.moved=0;
    }
    if(p.avoid>0){x=-Math.cos(yaw)*p.flank;z=-Math.sin(yaw)*p.flank;p.avoid-=dt}
    const turn=target?level.turn:6;
    p.yaw=angle(p.yaw+clamp(angle(yaw-p.yaw)*(target?.21:.16),-turn*dt,turn*dt));
    p.pitch=damp(p.pitch,pitch,level.pitch,dt);
    this.move(p,x,z,duck,jump,!target);
    if(fire)this.fire(p);
  }
  step(u=empty,remote=[]){
    if(this.finished)return;
    this.t+=STEP;
    if(!this.practice){
      this.remaining=Math.max(0,this.remaining-STEP);
      if(this.remaining<=1e-7){this.finish();return}
    }
    // Rotate priority each tick so both sides can win a same-frame exchange.
    const a=this.actors,off=Math.floor(this.t*60)%a.length;
    for(let j=0;j<a.length&&!this.finished;j++){
      const p=a[(j+off)%a.length];
      if(!p.alive){
        p.respawn-=STEP;
        if(p.respawn<=0)this.deploy(p);
        continue;
      }
      this.weaponTick(p);
      if(p===this.player)this.control(p,u);
      else if(this.online&&p.id<this.humans){
        const prev=this.autoFire,keys=remote[p.id]||empty;
        try{this.autoFire=!!keys.autoFire;this.control(p,keys)}finally{this.autoFire=prev}
      }
      else if(this.practice){
        p.yaw=Math.atan2(this.player.x-p.x,p.z-this.player.z);
        const drift=p.id===1||p.id===3?Math.cos(this.t*1.4+p.id)*.48:0;
        this.move(p,drift,0,false,false,false);
      }else this.bot(p);
    }
    if(this.finished)return;
    for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++){
      const p=a[i],q=a[j];if(!p.alive||!q.alive)continue;
      const x=p.x-q.x,z=p.z-q.z,dd=x*x+z*z;
      if(dd>(2*R)**2)continue;
      const d=Math.max(.0001,Math.sqrt(dd)),v=(2*R-d)*.5;
      const dx=dd?v*x/d:v,dz=v*z/d;
      moveBody(this.map,p,dx,dz);moveBody(this.map,q,-dx,-dz);
      for(const s of [p,q])if(s.grounded)s.y=ground(this.map,s.x,s.z);
    }
  }
}
