import test from 'node:test';
import assert from 'node:assert/strict';
import {Session,STEP,slot} from '../src/simulation.js';
import {RemoteInput,Replica,hostGame,snapshot,inviteLink} from '../src/online.js';
import {applyResult,loadProfile} from '../src/profile.js';
import {free} from '../src/arena.js';

const players=n=>Array.from({length:n},(_,i)=>({name:'Friend '+i,primary:i%4,autoFire:false}));
const cfg=(mode,n=2,role=1)=>({mode,players:players(n),role,seed:42,difficulty:1,limit:mode==='duel'?5:15,seconds:180});

test('one-on-one bot uses exactly two actors, symmetric valid spawns and actual bot movement',()=>{
  const g=new Session({duel:true,limit:5,seed:42});
  assert.equal(g.actors.length,2);assert.equal(g.player.team,0);assert.equal(g.actors[1].team,1);
  assert.equal(g.player.x,-g.actors[1].x);assert.equal(g.player.z,-g.actors[1].z);
  for(let i=0;i<800&&!g.finished;i++)g.step({z:1});
  assert.ok(g.actors[1].traveled>5);assert.ok(g.actors.every(a=>free(g.map,a.x,a.z)));
  assert.equal(g.online,false);
});

test('online duel steps two real inputs and party fills missing teammates with bots',()=>{
  for(const [mode,n] of [['duel',2],['party',2],['party',5]]){
    const g=hostGame(cfg(mode,n),{autoFire:false});
    assert.equal(g.actors.length,mode==='duel'?2:10);
    assert.deepEqual(g.actors.slice(0,n).map(a=>a.name),players(n).map(p=>p.name));
    assert.deepEqual(g.actors.slice(0,n).map(a=>a.team),mode==='duel'?[0,1]:Array(n).fill(0));
    const starting=g.actors.slice(0,n).map(a=>a.traveled);
    for(let i=0;i<140;i++)g.step({z:1},Array.from({length:n},()=>({z:1,fire:true})));
    for(let i=0;i<n;i++)assert.ok(g.actors[i].traveled>starting[i]);
    if(mode==='party')assert.ok(g.actors.slice(5).some(a=>a.traveled>0),'opposition bots active');
    g.finish();
    const store=loadProfile({id:'guest'}, {getItem:()=>null,setItem(){}},false);
    assert.equal(applyResult(store,g),null,'friendly matches never alter persistent rating');
  }
});

test('replica remaps guest 0 and opponent IDs with host score and events',()=>{
  const c=cfg('party',4,3),g=hostGame(c,{autoFire:false}),r=new Replica(c,{});
  const stash=c.players.map((_,i)=>i?new RemoteInput():null);
  assert.equal(r.g.player.id,0);assert.equal(r.g.player.name,'Friend 3');
  r.predict(1,{turn:.2,z:1});const predicted=r.g.player.yaw;
  assert.notEqual(predicted,g.actors[3].yaw);
  stash[3].push(1,{turn:.2,z:1},0);g.step({},stash.map(x=>x?.consume(0)||{}));
  const packet=snapshot(g,stash,[{kind:'hit',id:3,victim:5,amount:25,blocked:true,eliminated:false}]);
  assert.ok(r.apply(packet));
  assert.equal(r.g.player.yaw,g.actors[3].yaw);assert.equal(r.g.player.x,g.actors[3].x);assert.equal(r.pending.length,0);
  assert.deepEqual(r.takeEvents(),[{kind:'hit',id:0,victim:5,amount:25,blocked:true,eliminated:false}]);
  assert.deepEqual(r.g.actors.map(x=>x.id),Array.from({length:10},(_,i)=>i));
  assert.equal(r.g.actors[3].name,'Friend 0');
});

test('remote inputs preserve rapid tap/turn edges exactly once and clear stalled movement',()=>{
  const r=new RemoteInput();
  assert.ok(r.push(1,{turn:.3,firePressed:true,reload:true,z:1},100));
  assert.ok(r.push(2,{turn:.2,firePressed:false,z:1},110));
  assert.equal(r.push(1,{z:-1},120),false);
  const a=r.consume(111);
  assert.equal(a.turn,.5);assert.equal(a.firePressed,true);assert.equal(a.reload,true);assert.equal(a.z,1);
  const b=r.consume(120);assert.equal(b.turn,0);assert.equal(b.firePressed,false);assert.equal(b.reload,false);assert.equal(b.z,1);
  assert.deepEqual(r.consume(700),{});
  assert.equal(r.ack,2);
  assert.equal(inviteLink('SA'+'AB'.repeat(12)), 'https://t.me/Star_Shop_27_Bot?start=sa_SA'+'AB'.repeat(12));
  assert.equal(inviteLink('bad'),'');
});
