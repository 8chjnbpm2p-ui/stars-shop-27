import test from 'node:test';
import assert from 'node:assert/strict';
import {DuelConnection,hostGame,RemoteInput,snapshot} from '../src/online.js';
const cfg={mode:'party',players:[{name:'Host',primary:0},{name:'Guest',primary:1}],role:0,seed:42,difficulty:1,limit:25,seconds:180};
function connection(bufferedAmount=0){
  const n=Object.create(DuelConnection.prototype),packets=[];
  Object.assign(n,{role:0,phase:'play',closed:false,remote:[null,new RemoteInput()],ws:{readyState:1,bufferedAmount,send(p){packets.push(JSON.parse(p))}}});
  return {n,packets};
}

test('host backpressure skips snapshot allocation; local event still produced on accepted input tick',()=>{
  const {n,packets}=connection(20000),g=hostGame(cfg,{});
  g.step({fire:true});const events=g.takeEvents();
  assert.ok(events.some(e=>e.kind==='pulse'&&e.id===0));
  assert.equal(g.player.shots,1);
  const noSnapshot={finished:false,get actors(){throw Error('must not allocate snapshot while backlogged')}};
  assert.equal(n.state(noSnapshot,events),false);assert.equal(packets.length,0);
  n.ws.bufferedAmount=0;assert.equal(n.state(g,events),true);
  assert.deepEqual(packets[0].events,JSON.parse(JSON.stringify(events)), 'retained events sent on next writable state');
});

test('urgent event batch and result bypass soft backlog threshold, hard transport cap still applies',()=>{
  const {n,packets}=connection(20000),g=hostGame(cfg,{});
  const events=Array.from({length:48},()=>({kind:'step',id:0}));
  assert.equal(n.state(g,events),true);assert.equal(packets[0].events.length,48);
  n.ws.bufferedAmount=200000;assert.equal(n.state(g,events),false);
  n.ws.bufferedAmount=20000;g.finish();
  assert.equal(n.state(g,g.takeEvents()),true);assert.equal(packets[1].finished,true);assert.equal(n.phase,'result');
  assert.ok(packets[1].events.some(e=>e.kind==='end'));
});

test('wire pose compaction reduces snapshot size, never rounds score/ammo/HP/damage or authoritative actor',()=>{
  const {n,packets}=connection(),g=hostGame(cfg,{});for(let i=0;i<120;i++)g.step({z:1,turn:.002,fire:true});
  const raw=snapshot(g,n.remote,[]),before=JSON.stringify(raw);
  assert.equal(n.state(g,[]),true);const compact=packets[0];
  assert.ok(JSON.stringify(compact).length<before.length*.9);
  assert.equal(JSON.stringify(snapshot(g,n.remote,[])),before);
  assert.deepEqual(compact.scores,raw.scores);assert.deepEqual(compact.ack,raw.ack);
  for(let i=0;i<g.actors.length;i++){
    const a=raw.actors[i],b=compact.actors[i];
    for(const k of ['x','y','z','yaw','pitch','vx','vy','vz'])assert.ok(Math.abs(a[k]-b[k])<=.000051);
    for(const k of ['score','falls','damage','hp','shield','shots','hits','slots'])assert.deepEqual(a[k],b[k]);
  }
});
test('guest acknowledgement diagnostics measure acknowledged inputs without changing packet flow',()=>{
  const n=Object.create(DuelConnection.prototype);
  Object.assign(n,{role:1,lastStateAt:100,inputTimes:[[1,110],[2,130],[3,160]],lastAck:0,ackDelay:null,snapshotGap:null});
  n.noteSnapshot({ack:[0,2]},230);
  assert.equal(n.ackDelay,100);assert.equal(n.snapshotGap,130);assert.deepEqual(n.inputTimes,[[3,160]]);
  n.noteSnapshot({ack:[0,2]},280);assert.equal(n.ackDelay,100);
  n.noteSnapshot({ack:[0,3]},350);assert.equal(n.ackDelay,122.5);assert.equal(n.inputTimes.length,0);
});
test('compact wire arrays preserve all game state and shrink JSON without WebSocket extensions',async()=>{
  const {packSnapshot,unpackSnapshot}=await import('../src/online.js');
  const {n,packets}=connection(),g=hostGame(cfg,{});for(let i=0;i<120;i++)g.step({z:1,turn:.002,fire:true});
  const before=snapshot(g,n.remote,[],true),p=packSnapshot(before),u=unpackSnapshot(p);
  assert.deepEqual(u.actors,before.actors);assert.deepEqual(u.events,before.events);assert.ok(JSON.stringify(p).length<JSON.stringify(before).length*.55);
  assert.equal(unpackSnapshot({...p,actors:[[1]]}),null);
  n.pack=true;assert.equal(n.state(g,[]),true);assert.equal(packets[0].pack,1);assert.equal(unpackSnapshot(packets[0]).actors.length,g.actors.length);
});
