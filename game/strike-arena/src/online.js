import {Session} from './simulation.js';
import {angle,clamp} from './arena.js';

export const ROOM=/^SA[0-9A-F]{24}$/;
const URL='wss://starsshopbot27.onrender.com/api/game/strike-arena/relay';
const KEYS=['aim','duck','fire','firePressed','swap','jump','reload','autoFire'];
const EDGES=['firePressed','swap','jump','reload'];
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
function actor(a){
  const s={};
  for(const k of FIELDS)s[k]=a[k];
  s.slots=a.slots.map(m=>({id:m.id,left:m.left,reserve:m.reserve}));return s;
}
export function snapshot(g,remote,events){
  return {type:'snapshot',ack:remote.map(r=>r?.ack||0),t:g.t,remaining:g.remaining,scores:[...g.scores],
    actors:g.actors.map(actor),events:events.slice(-64),finished:g.finished,winner:g.winner};
}
const authGame=(cfg,me)=>new Session({team:0,duel:cfg.mode==='duel',onlinePlayers:cfg.players,
  profile:cfg.players[0].name,primary:cfg.players[0].primary,difficulty:cfg.difficulty,limit:cfg.limit,seconds:cfg.seconds,seed:cfg.seed,
  autoFire:!!me?.autoFire});
export const hostGame=(cfg,settings)=>authGame(cfg,settings);

// Guest renders authoritative state, with local camera prediction for a
// responsive view. Only the host steps hit/score/physics/AI. Guest local actor
// stays id/index 0 so HUD, sound and renderer still identify the viewer.
export class Replica{
  constructor(cfg,settings){
    const g=authGame(cfg,settings),r=cfg.role;
    if(!Number.isInteger(r)||r<=0||r>=cfg.players.length)throw Error('Некорректная роль дуэли');
    this.role=r;this.g=g;[g.actors[0],g.actors[r]]=[g.actors[r],g.actors[0]];
    g.actors.forEach((a,i)=>a.id=i);g.player=g.actors[0];
    this.pending=[];this.events=[];this.at=0;
    this.predictedAlive=g.player.alive;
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
    g.move(p,(cos*x+sin*z)/L,(sin*x-cos*z)/L,u.duck,u.jump,z>.86&&!u.fire&&!u.aim&&!u.duck);
    // Prediction is visual only, never plays a shot or commits match events.
    g.takeEvents();
  }
  apply(packet){
    if(!packet||packet.type!=='snapshot'||!Array.isArray(packet.actors)||packet.actors.length!==this.g.actors.length||
        !Array.isArray(packet.ack)||!Number.isFinite(packet.ack[this.role])||!(packet.t>=this.g.t-.002)||
        !Array.isArray(packet.events)||!Array.isArray(packet.scores)||packet.scores.length!==2)return false;
    const g=this.g;
    for(let i=0;i<packet.actors.length;i++){
      const src=packet.actors[i],dest=g.actors[this.id(i)];
      if(!src||!Array.isArray(src.slots)||src.slots.length!==2||src.slots.some(m=>!m||![0,1,2,3].includes(m.id)))return false;
      for(const k of FIELDS)if(src[k]!==undefined)dest[k]=src[k];
      dest.slots=src.slots.map(m=>({...m}));
    }
    const p=g.player;
    this.pending=this.pending.filter(([seq])=>seq>packet.ack[this.role]);
    if(!p.alive||packet.events.some(e=>e.kind==='spawn'&&e.id===this.role))this.pending=[];
    for(const [,u] of this.pending)this.move(u);
    g.t=packet.t;g.remaining=packet.remaining;g.scores=packet.scores.slice();g.finished=packet.finished;g.winner=packet.winner;
    const events=packet.events.map(e=>{
      const o={...e};for(const k of ['id','victim','hit'])if(Number.isInteger(o[k])&&o[k]>=0)o[k]=this.id(o[k]);return o;
    });
    if(events.some(e=>e.kind==='spawn'&&e.id===0))this.pending=[];
    this.events.push(...events);
    if(this.events.length>128)this.events.splice(0,this.events.length-128);
    this.at=performance.now();
    return true;
  }
  takeEvents(){const e=this.events;this.events=[];return e}
}

// The WebSocket closes explicitly on exit. Signed Telegram initData is sent
// only in the first encrypted frame, never in URLs, links or snapshots.
export class DuelConnection{
  constructor({api,variant,code='',limit,difficulty,primary,autoFire,onEvent,onError,Socket=WebSocket,url=URL}){
    this.api=api;this.onEvent=onEvent;this.onError=onError;this.waitingCode='';this.role=-1;this.seq=0;this.closed=false;this.phase='connecting';
    this.remote=[];this.lastStateAt=0;this.roomMode=variant;this.lobby=null;
    if(!api?.initData){queueMicrotask(()=>this.fail('Открой STRIKE ARENA через Telegram для онлайн-матча.'));return}
    const auth={type:'auth',initData:api.initData,mode:code?'join':'create',variant,code,limit,difficulty,primary,autoFire};
    this.ws=new Socket(url);
    this.helloTimer=setTimeout(()=>this.fail('Сервер не ответил. Попробуй снова.'),50000);
    this.ws.addEventListener('open',()=>this.send(auth));
    this.ws.addEventListener('message',e=>{
      if(this.closed||typeof e.data!=='string')return;
      let p;try{p=JSON.parse(e.data)}catch{return}
      if(!p||typeof p!=='object')return;
      if(p.type==='error'||p.type==='closed'){this.fail(p.message||'Сетевая комната закрыта.');return}
      if(p.type==='lobby'&&ROOM.test(p.code)&&Array.isArray(p.players)){
        clearTimeout(this.helloTimer);this.phase='waiting';this.waitingCode=p.code;this.lobby=p;this.roomMode=p.mode;
      }else if(p.type==='match'&&Array.isArray(p.players)&&Number.isInteger(p.role)&&p.role>=0&&p.role<p.players.length){
        this.phase='prepare';this.waitingCode='';this.role=p.role;this.remote=p.players.map((_,i)=>i===0?null:new RemoteInput());
      }else if(p.type==='go'&&this.phase==='prepare'){
        this.phase='play';this.lastStateAt=performance.now();
      }else if(p.type==='input'&&this.phase==='play'&&this.role===0){
        this.remote[p.role]?.push(p.seq,p.input);return;
      }else if(p.type==='snapshot'&&this.role>0&&(this.phase==='play'||this.phase==='result')){
        this.lastStateAt=performance.now();if(p.finished)this.phase='result';
      }else return;
      this.onEvent?.(p,this);
    });
    this.ws.addEventListener('error',()=>this.fail('Нет связи с игровым сервером.'));
    this.ws.addEventListener('close',()=>{if(!this.closed)this.fail('Сетевая комната закрыта.')});
  }
  send(packet){
    if(this.closed||this.ws?.readyState!==1||this.ws.bufferedAmount>192000)return false;
    try{this.ws.send(JSON.stringify(packet));return true}catch{return false}
  }
  launch(){return this.phase==='waiting'&&this.lobby?.host&&this.send({type:'start'})}
  ready(){return this.send({type:'ready'})}
  input(keys){
    if(this.phase!=='play'||this.role<=0)return null;
    const seq=++this.seq;
    if(!this.send({type:'input',seq,input:normalized(keys)}))return null;
    return seq;
  }
  state(game,events){
    if(this.role!==0||this.phase!=='play')return false;
    const ok=this.send(snapshot(game,this.remote,events));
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
