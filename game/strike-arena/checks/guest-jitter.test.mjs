import test from 'node:test';
import assert from 'node:assert/strict';
import {Replica,RemoteInput,hostGame,snapshot} from '../src/online.js';
import {angle} from '../src/arena.js';
const cfg={mode:'duel',players:[{name:'Host',primary:0},{name:'Guest',primary:0}],role:1,seed:42,difficulty:1,limit:10,seconds:180};
const DT=1/60;
const pos=p=>[p.x,p.y,p.z,p.yaw,p.pitch,p.aim];
const rms=a=>Math.sqrt(a.reduce((s,n)=>s+n*n,0)/a.length);

test('guest presentation interpolates remote movement under irregular ordered snapshots; restores canonical poses',()=>{
  const h=hostGame(cfg,{}),r=new Replica(cfg,{}),remote=[null,new RemoteInput()];
  const queued=[],raw=[],smooth=[];let lastDue=0,oldRaw,oldSmooth;
  for(let f=0;f<360;f++){
    h.t=f*DT;
    h.actors[0].x=-7+f*.023;h.actors[0].yaw=angle(2.9+f*.011);
    if(f%3===0){const due=Math.max(lastDue,f+3+[1,5,0,6,2,4,0][(f/3)%7]);lastDue=due;queued.push([due,snapshot(h,remote,[])])}
    while(queued.length&&queued[0][0]<=f)r.apply(queued.shift()[1],f*1000/60);
    const rawPose=pos(r.g.actors[1]),local=pos(r.g.player);
    let rendered;r.present(DT,()=>rendered=pos(r.g.actors[1]));
    assert.deepEqual(pos(r.g.actors[1]),rawPose);assert.deepEqual(pos(r.g.player),local);
    if(f>45&&oldRaw!==undefined){raw.push(rawPose[0]-oldRaw-.023);smooth.push(rendered[0]-oldSmooth-.023)}
    oldRaw=rawPose[0];oldSmooth=rendered[0];
  }
  assert.ok(rms(smooth)<rms(raw)*.6,`jitter RMS ${rms(smooth)} vs ${rms(raw)}`);
});

test('guest camera reacts on same step and smooths minor corrections without modifying simulation',()=>{
  const h=hostGame(cfg,{}),r=new Replica(cfg,{}),remote=[null,new RemoteInput()];
  r.apply(snapshot(h,remote,[]),0);const yaw=r.g.player.yaw;
  r.predict(1,{turn:.17,aim:true});let immediate;
  r.present(DT,()=>{immediate=r.g.player.yaw;assert.ok(r.g.player.aim>0)});
  assert.ok(Math.abs(angle(immediate-yaw)-.17)<1e-8);
  const prior=r.g.player.x;
  h.actors[1].x+=.32;h.actors[1].yaw=angle(yaw+.17);remote[1].ack=1;
  r.apply(snapshot(h,remote,[]),50);const corrected=r.g.player.x;
  assert.ok(Math.abs(corrected-prior-.32)<1e-6);
  let first;r.present(DT,()=>{first=r.g.player.x});assert.ok(Math.abs(first-prior)<.10);
  for(let i=0;i<60;i++)r.present(DT,()=>{});
  assert.ok(Math.abs(r.correction.x)<.001);assert.equal(r.g.player.x,corrected);
  assert.throws(()=>r.present(DT,()=>{throw new Error('test')}));assert.equal(r.g.player.x,corrected);
});

test('respawn clears guest correction and pending input, remote actor never appears at old dead pose',()=>{
  const h=hostGame(cfg,{}),r=new Replica(cfg,{}),remote=[null,new RemoteInput()];
  r.apply(snapshot(h,remote,[]),0);
  h.actors[0].alive=false;h.actors[1].alive=false;
  h.t=.05;r.apply(snapshot(h,remote,[]),50);
  h.actors[0].alive=true;h.actors[0].x+=8;h.actors[1].alive=true;h.actors[1].x+=8;
  h.t=.10;r.apply(snapshot(h,remote,[{kind:'spawn',id:0},{kind:'spawn',id:1}]),100);
  r.present(DT,()=>{assert.equal(r.g.player.x,h.actors[1].x);assert.equal(r.g.actors[1].x,h.actors[0].x)});
  assert.ok(Object.values(r.correction).every(n=>n===0));
});
