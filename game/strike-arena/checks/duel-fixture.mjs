// Real Session-produced snapshots for Python relay validation, not invented actor packets.
import {hostGame,snapshot} from '../src/online.js';
const mode=process.argv[2]||'duel',n=mode==='duel'?2:5;
const players=Array.from({length:n},(_,i)=>({name:'Test '+i,primary:i%4,autoFire:false}));
const config={mode,players,seed:42,difficulty:1,limit:mode==='duel'?5:15,seconds:180};
const g=hostGame(config,{autoFire:false}),remote=players.map((_,i)=>i?{ack:0}:null);
const host=g.player,other=g.actors[mode==='duel'?1:5];
// A symmetric open lane chosen from the game's verified ray/cover fixture.
Object.assign(host,{x:2.35,z:1.5,y:1.55,yaw:0,pitch:0,protection:0});
Object.assign(other,{x:2.35,z:-1.5,y:1.55,yaw:Math.PI,pitch:0,protection:0});
let events=[],kinds=new Set();
console.log(JSON.stringify(snapshot(g,remote,[],true)));
for(let i=0;i<11000&&!g.finished;i++){
  // Use real simulation, including magazine depletion, reload, movement,
  // collision, shield hits, respawn, score and match result.
  let turn=0,look=0;
  if(host.alive&&other.alive){
    const yaw=Math.atan2(other.x-host.x,host.z-other.z),dyaw=Math.atan2(Math.sin(yaw-host.yaw),Math.cos(yaw-host.yaw));
    turn=dyaw;look=-host.pitch;
  }
  g.step({fire:true,turn,look,reload:i%240===120,z:i%120<20?.4:0},players.map((_,j)=>j?{z:j%2?.13:0,fire:j!==1}:{}));
  const e=g.takeEvents();for(const a of e)kinds.add(a.kind);events.push(...e);
  if(i%12===11||g.finished){
    console.log(JSON.stringify(snapshot(g,remote,events,true)));events=[];
  }
}
if(!g.finished)throw Error('fixture did not finish');
console.error('fixture',mode,'score',g.scores.join(':'),'events',[...kinds].join(','));
