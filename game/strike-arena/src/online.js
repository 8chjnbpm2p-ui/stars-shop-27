import {Session} from './simulation.js';
import {angle,clamp,damp,free} from './arena.js';

export const ROOM=/^SA[0-9A-F]{24}$/;
const URL='wss://starsshopbot27.onrender.com/api/game/strike-arena/relay';
const KEYS=['aim','duck','fire','firePressed','swap','jump','reload','autoFire'];
const EDGES=['firePressed','swap','jump','reload'];
// Backpressure is checked before allocating and stringifying snapshots. A
// normal snapshot should not queue behind more than a few previous poses.
// Important event batches and the terminal result retain the existing hard
// transport limit, never deliberately discarded by the soft limit.
const SNAPSHOT_SOFT_LIMIT=16000,TRANSPORT_LIMIT=192000,EVENT_BATCH_LIMIT=48;
const WIRE_POSE=new Set('x y z yaw pitch vx vz vy duck aim pace lean traveled respawn cooldown reload change recovery kick flash pain protection'.split(' '));
const roundPose=n=>Number.isFinite(n)?Math.round(n*10000)/10000:n;
const FIELDS=('x z y yaw pitch vx vz vy duck aim pace lean traveled respawn hp shield cooldown reload change recovery kick flash pain protection score falls helps damage shots hits streak bestStreak active alive grounded').split(' ');
export const inviteLink=room=>ROOM.test(room)?'https://t.me/Star_Shop_27_Bot?start=sa_'+room:'';
export const shareLink=room=>'https://t.me/share/url?url='+encodeURIComponent(inviteLink(room))+'&text='+encodeURIComponent('Вступай в STRIKE ARENA!');

function normalized(k){
  const n=(v,min,max)=>Number.isFinite(v)?clamp(v,min,max):0;
  const u={x:n(k.x,-2,2),z:n(k.z,-2,2),turn:n(k.turn,-9,9),look:n(k.look,-9,9)};
  for(const key of KEYS)u[key]=!!k[key];
  return u;
}

// The host applies guest input in the same fixed-step simulation. Continuous
// controls are held between packets for brief network jitter; edges and
// camera deltas are consumed exactly once, never replayed.
export class RemoteInput{
  constructor(){this.seq=0;this.ack=0;this.at=0;this.last={};this.delta=[0,0];this.edges={}}
  push(seq,keys,now=performance.now()){
    if(!Number.isInteger(seq)||seq<=this.seq||!keys||typeof keys!=='object')return false;
    const u=normalized(keys);this.seq=seq;this.at=now;this.last=u;
    this.delta[0]=clamp(this.delta[0]+u.turn,-9,9);this.delta[1]=clamp(this.delta[1]+u.look,-9,9);
    for(const k of EDGES)this.edges[k]=this.edges[k]||u[k];
    return true;
  }
  consume(now=performance.now()){
    if(now-this.at>450){this.last={};this.delta=[0,0];this.edges={};this.ack=this.seq;return {}}
    const k={...this.last,turn:this.delta[0],look:this.delta[1]};
    for(const edge of EDGES)k[edge]=!!this.edges[edge];
    this.ack=this.seq;this.delta=[0,0];this.edges={};return k;
  }
}
function actor(a,compact=false){
  const s={};
  for(const k of FIELDS)s[k]=compact&&WIRE_POSE.has(k)?roundPose(a[k]):a[k];
  s.slots=a.slots.map(m=>({id:m.id,left:m.left,reserve:m.reserve}));return s;
}
export function packSnapshot(packet){
  return {...packet,pack:1,actors:packet.actors.map(a=>[...FIELDS.map(k=>a[k]),a.slots.map(m=>[m.id,m.left,m.reserve])])};
}
export function unpackSnapshot(packet){
  if(packet?.pack!==1)return packet;
  if(!Array.isArray(packet.actors)||packet.actors.length>10||packet.actors.some(a=>!Array.isArray(a)||a.length!==FIELDS.length+1||!Array.isArray(a.at(-1))||a.at(-1).length!==2||a.at(-1).some(m=>!Array.isArray(m)||m.length!==3)))return null;
  const actors=packet.actors.map(a=>({...Object.fromEntries(FIELDS.map((k,i)=>[k,a[i]])),slots:a.at(-1).map(m=>({id:m[0],left:m[1],reserve:m[2]}))}));
  return {...packet,actors};
}
export function snapshot(g,remote,events,compact=false){
  return {type:'snapshot',ack:remote.map(r=>r?.ack||0),t:g.t,remaining:g.remaining,scores:[...g.scores],
    actors:g.actors.map(a=>actor(a,compact)),events:events.slice(-64),finished:g.finished,winner:g.winner};
}
const authGame=(cfg,me)=>new Session({team:0,duel:cfg.mode==='duel',onlinePlayers:cfg.players,
  profile:cfg.players[0].name,primary:cfg.players[0].primary,difficulty:cfg.difficulty,limit:cfg.limit,seconds:cfg.seconds,seed:cfg.seed,
  autoFire:!!me?.autoFire});
export const hostGame=(cfg,settings)=>authGame(cfg,settings);

// Guest renders authoritative state, with local camera prediction for a
// responsive view. Only the host steps hit/score/physics/AI. Guest local actor
// stays id/index 0 so HUD, sound and renderer still identify the viewer.
const POSE=['x','y','z','yaw','pitch','duck','aim','pace','lean','traveled'];
const CORRECTION=['x','y','z','yaw','pitch'];
const pose=a=>Object.fromEntries([...POSE,'alive'].map(k=>[k,a[k]]));
const delta=(k,a,b)=>k==='yaw'?angle(a-b):a-b;
function interpolate(a,b,f){
  if(a.alive!==b.alive||Math.hypot(a.x-b.x,a.z-b.z)>5)return f<1?a:b;
  const p={alive:a.alive};for(const k of POSE)p[k]=a[k]+delta(k,b[k],a[k])*f;
  p.yaw=angle(p.yaw);return p;
}
export class Replica{
  constructor(cfg,settings){
    const g=authGame(cfg,settings),r=cfg.role;
    if(!Number.isInteger(r)||r<=0||r>=cfg.players.length)throw Error('Некорректная роль дуэли');
    this.role=r;this.g=g;[g.actors[0],g.actors[r]]=[g.actors[r],g.actors[0]];
    g.actors.forEach((a,i)=>a.id=i);g.player=g.actors[0];
    this.pending=[];this.events=[];this.at=0;
    this.predictedAlive=g.player.alive;
    this.samples=[];this.cursor=null;this.arrival=null;this.jitter=0;
    this.correction=Object.fromEntries(CORRECTION.map(k=>[k,0]));
  }
  id(n){return n===this.role?0:n===0?this.role:n}
  predict(seq,keys){
    if(!this.g.player.alive)return;
    const u=normalized(keys);
    this.pending.push([seq,u]);
    if(this.pending.length>180)this.pending.shift();
    this.move(u);
  }
  move(u){
    const g=this.g,p=g.player;if(!p.alive)return;
    p.yaw=angle(p.yaw+u.turn);p.pitch=clamp(p.pitch+u.look,-1.38,1.38);
    const x=u.x,z=u.z,L=Math.max(1,Math.hypot(x,z)),sin=Math.sin(p.yaw),cos=Math.cos(p.yaw);
    p.recovery=Math.max(0,p.recovery-1/60);
    // ADS responds to local input without waiting for the host snapshot.
    // Reload/change still come from authoritative state.
    const busy=p.reload>0||p.change>0||u.reload||u.swap;
    if(busy)p.aimNeedsRelease=!!u.aim;
    else if(!u.aim)p.aimNeedsRelease=false;
    p.aim=damp(p.aim,u.aim&&!busy&&!p.aimNeedsRelease?1:0,14,1/60);
    g.move(p,(cos*x+sin*z)/L,(sin*x-cos*z)/L,u.duck,u.jump,z>.86&&!u.fire&&!u.aim&&!u.duck);
    // Prediction is visual only, never plays a shot or commits match events.
    g.takeEvents();
  }
  apply(packet,now=performance.now()){
    if(!packet||packet.type!=='snapshot'||!Array.isArray(packet.actors)||packet.actors.length!==this.g.actors.length||
        !Array.isArray(packet.ack)||!Number.isFinite(packet.ack[this.role])||!(packet.t>=this.g.t-.002)||
        !Array.isArray(packet.events)||!Array.isArray(packet.scores)||packet.scores.length!==2)return false;
    const g=this.g,old=pose(g.player);
    for(let i=0;i<packet.actors.length;i++){
      const src=packet.actors[i],dest=g.actors[this.id(i)];
      if(!src||!Array.isArray(src.slots)||src.slots.length!==2||src.slots.some(m=>!m||![0,1,2,3].includes(m.id)))return false;
      for(const k of FIELDS)if(src[k]!==undefined)dest[k]=src[k];
      dest.slots=src.slots.map(m=>({...m}));
    }
    const p=g.player;
    this.pending=this.pending.filter(([seq])=>seq>packet.ack[this.role]);
    const reset=!p.alive||old.alive!==p.alive||packet.events.some(e=>e.kind==='spawn'&&e.id===this.role);
    if(reset)this.pending=[];
    if(reset)p.aimNeedsRelease=false;
    // Retain remote poses before replaying local input. Interpolate only the
    // remote avatars; the predicted player is never rendered in the past.
    const latest=this.samples.at(-1),sample={t:packet.t,actors:g.actors.map(pose)};
    if(latest)for(let i=1;i<sample.actors.length;i++){
      const a=sample.actors[i],b=latest.actors[i];
      if(a.alive&&!b.alive||packet.events.some(e=>e.kind==='spawn'&&this.id(e.id)===i)){
        for(const previous of this.samples)previous.actors[i]=a;
      }
    }
    if(latest&&sample.t>latest.t&&this.arrival!==null){
      const spacing=(now-this.arrival)/1000,expected=sample.t-latest.t;
      this.jitter=.9*this.jitter+.1*Math.min(.25,Math.abs(spacing-expected));
    }
    if(latest&&sample.t===latest.t)this.samples[this.samples.length-1]=sample;
    else this.samples.push(sample);
    if(this.samples.length>20)this.samples.shift();
    this.arrival=now;
    for(const [,u] of this.pending)this.move(u);
    // Reconciliation is still immediate for authoritative physics. Keep a
    // short-lived visual offset only for small corrections, then decay it.
    // Don't smooth across death, respawn or an actual discontinuity.
    const hard=reset||Math.hypot(old.x-p.x,old.z-p.z)>2||Math.abs(old.y-p.y)>1.5||Math.abs(angle(old.yaw-p.yaw))>.6;
    for(const k of CORRECTION)this.correction[k]=hard?0:clamp(this.correction[k]+delta(k,old[k],p[k]),k==='yaw'||k==='pitch'?-.35:-1.35,k==='yaw'||k==='pitch'?.35:1.35);
    g.t=packet.t;g.remaining=packet.remaining;g.scores=packet.scores.slice();g.finished=packet.finished;g.winner=packet.winner;
    const events=packet.events.map(e=>{
      const o={...e};for(const k of ['id','victim','hit'])if(Number.isInteger(o[k])&&o[k]>=0)o[k]=this.id(o[k]);return o;
    });
    if(events.some(e=>e.kind==='spawn'&&e.id===0))this.pending=[];
    this.events.push(...events);
    if(this.events.length>128)this.events.splice(0,this.events.length-128);
    this.at=now;
    return true;
  }
  // Render/HUD-only presentation. Canonical actors are restored even if
  // the callback fails. No score, hits, input history or physics is delayed.
  present(dt,draw){
    dt=clamp(Number.isFinite(dt)?dt:0,0,.1);
    const g=this.g,p=g.player,restore=[];
    for(const k of CORRECTION)this.correction[k]*=Math.exp(-dt*12);
    const last=this.samples.at(-1),first=this.samples[0];
    if(last){
      const delay=clamp(.10+2*this.jitter,.10,.20),goal=Math.max(first.t,last.t-delay);
      if(this.cursor===null||this.cursor<first.t)this.cursor=goal;
      else this.cursor=clamp(this.cursor+dt*clamp(1+(goal-this.cursor)*6,.65,1.35),first.t,last.t);
      while(this.samples.length>2&&this.samples[1].t<=this.cursor)this.samples.shift();
      const a=this.samples[0],b=this.samples[1]||a;
      const f=clamp((this.cursor-a.t)/Math.max(.000001,b.t-a.t),0,1);
      for(let i=1;i<g.actors.length;i++){
        const dst=g.actors[i],v=interpolate(a.actors[i],b.actors[i],f);
        restore.push([dst,pose(dst)]);
        if(dst.alive===v.alive)for(const k of POSE)dst[k]=v[k];
      }
    }
    const orig=pose(p);restore.push([p,orig]);
    // Never place the camera inside a wall while hiding a small correction.
    if(free(g.map,p.x+this.correction.x,p.z+this.correction.z)){
      p.x+=this.correction.x;p.z+=this.correction.z;
    }else{this.correction.x=0;this.correction.z=0}
    p.y+=this.correction.y;p.yaw=angle(p.yaw+this.correction.yaw);p.pitch=clamp(p.pitch+this.correction.pitch,-1.38,1.38);
    try{return draw()}finally{for(const [a,old] of restore)Object.assign(a,old)}
  }
  takeEvents(){const e=this.events;this.events=[];return e}
}

// The WebSocket closes explicitly on exit. Signed Telegram initData is sent
// only in the first encrypted frame, never in URLs, links or snapshots.
export class DuelConnection{
  constructor({api,variant,code='',limit,difficulty,primary,autoFire,onEvent,onError,Socket=WebSocket,url=URL}){
    this.api=api;this.onEvent=onEvent;this.onError=onError;this.waitingCode='';this.role=-1;this.seq=0;this.closed=false;this.phase='connecting';
    this.remote=[];this.pack=false;this.lastStateAt=0;this.inputTimes=[];this.pingMs=null;this.pingSent=null;this.pingSeq=0;this.nextPing=0;this.ackDelay=null;this.snapshotGap=null;this.lastAck=0;this.roomMode=variant;this.lobby=null;
    if(!api?.initData){queueMicrotask(()=>this.fail('Открой STRIKE ARENA через Telegram для онлайн-матча.'));return}
    const auth={type:'auth',pack:1,initData:api.initData,mode:code?'join':'create',variant,code,limit,difficulty,primary,autoFire};
    this.ws=new Socket(url);
    this.helloTimer=setTimeout(()=>this.fail('Сервер не ответил. Попробуй снова.'),50000);
    this.ws.addEventListener('open',()=>this.send(auth));
    this.ws.addEventListener('message',e=>{
      if(this.closed||typeof e.data!=='string')return;
      let p;try{p=JSON.parse(e.data)}catch{return}
      if(!p||typeof p!=='object')return;
      if(p.type==='pong'){
        if(this.pingSent&&p.seq===this.pingSent.seq){
          const ms=Math.max(0,performance.now()-this.pingSent.at);
          this.pingMs=this.pingMs===null?ms:this.pingMs*.6+ms*.4;this.pingSent=null;
        }return;
      }
      if(p.type==='error'||p.type==='closed'){this.fail(p.message||'Сетевая комната закрыта.');return}
      if(p.type==='lobby'&&ROOM.test(p.code)&&Array.isArray(p.players)){
        clearTimeout(this.helloTimer);this.phase='waiting';this.waitingCode=p.code;this.lobby=p;this.roomMode=p.mode;
      }else if(p.type==='match'&&Array.isArray(p.players)&&Number.isInteger(p.role)&&p.role>=0&&p.role<p.players.length){
        this.phase='prepare';this.waitingCode='';this.role=p.role;this.pack=p.pack===1;this.remote=p.players.map((_,i)=>i===0?null:new RemoteInput());
      }else if(p.type==='go'&&this.phase==='prepare'){
        this.phase='play';this.lastStateAt=performance.now();
      }else if(p.type==='input'&&this.phase==='play'&&this.role===0){
        this.remote[p.role]?.push(p.seq,p.input);return;
      }else if(p.type==='snapshot'&&this.role>0&&(this.phase==='play'||this.phase==='result')){
        p=unpackSnapshot(p);if(!p)return;this.noteSnapshot(p);if(p.finished)this.phase='result';
      }else return;
      this.onEvent?.(p,this);
    });
    this.ws.addEventListener('error',()=>this.fail('Нет связи с игровым сервером.'));
    this.ws.addEventListener('close',()=>{if(!this.closed)this.fail('Сетевая комната закрыта.')});
  }
  writable(limit=TRANSPORT_LIMIT){return !this.closed&&this.ws?.readyState===1&&this.ws.bufferedAmount<=limit}
  send(packet){
    if(!this.writable())return false;
    try{this.ws.send(JSON.stringify(packet));return true}catch{return false}
  }
  launch(){return this.phase==='waiting'&&this.lobby?.host&&this.send({type:'start'})}
  ready(){return this.send({type:'ready'})}
  measure(now=performance.now()){
    if(this.phase!=='play'||now<this.nextPing)return;
    this.nextPing=now+2000;
    const seq=++this.pingSeq;
    if(this.writable(4000)&&this.send({type:'ping',seq}))this.pingSent={seq,at:now};
  }
  noteSnapshot(packet,now=performance.now()){
    // This is input acknowledgement latency (relay + host + snapshot),
    // not an ICMP ping. Keep it local and display it only in FPS diagnostics.
    const gap=now-this.lastStateAt;
    if(this.lastStateAt&&gap>=0)this.snapshotGap=this.snapshotGap===null?gap:.82*this.snapshotGap+.18*gap;
    this.lastStateAt=now;
    const ack=packet.ack?.[this.role];
    if(!Number.isInteger(ack)||ack<=this.lastAck)return;
    this.lastAck=ack;
    const stamp=this.inputTimes.find(v=>v[0]===ack);
    if(stamp){const d=Math.max(0,now-stamp[1]);this.ackDelay=this.ackDelay===null?d:.75*this.ackDelay+.25*d}
    while(this.inputTimes.length&&this.inputTimes[0][0]<=ack)this.inputTimes.shift();
  }
  input(keys){
    if(this.phase!=='play'||this.role<=0)return null;
    const seq=++this.seq;
    if(!this.send({type:'input',seq,input:normalized(keys)}))return null;
    this.inputTimes.push([seq,performance.now()]);
    if(this.inputTimes.length>240)this.inputTimes.shift();
    return seq;
  }
  state(game,events){
    if(this.role!==0||this.phase!=='play')return false;
    const urgent=game.finished||events.length>=EVENT_BATCH_LIMIT;
    if(!this.writable(urgent?TRANSPORT_LIMIT:SNAPSHOT_SOFT_LIMIT))return false;
    const packet=snapshot(game,this.remote,events,true);
    const ok=this.send(this.pack?packSnapshot(packet):packet);
    if(ok&&game.finished)this.phase='result';return ok;
  }
  stale(){return this.role>0&&this.phase==='play'&&performance.now()-this.lastStateAt>9000}
  fail(message){if(this.closed)return;this.close(false);this.onError?.(message,this)}
  close(notify=true){
    if(this.closed)return;
    if(notify)this.send({type:'leave'});
    this.closed=true;this.waitingCode='';clearTimeout(this.helloTimer);
    try{this.ws?.close()}catch{}
  }
}
