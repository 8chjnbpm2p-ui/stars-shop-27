import test from 'node:test';
import assert from 'node:assert/strict';
import {Input} from '../src/input.js';
import {Session,STEP,slot,gear} from '../src/simulation.js';

function fakeInput(){
  const i=Object.create(Input.prototype);
  Object.assign(i,{cfg:{sensitivity:1,aimSensitivity:.47},root:{clientWidth:814},
    pointers:new Map(),keys:new Set(),shots:{},rx:0,ry:0,jx:0,jz:0,
    toggleDuck:false,aimBlocked:false});
  return i;
}

const step=(g,i,n=1)=>{for(let j=0;j<n;j++)g.step(i.next(g.player))};
const hold=(i,id=1)=>i.pointers.set(id,{tag:'aim'});
const release=(i,id=1)=>{i.pointers.delete(id);i.releaseAimIfUp()};

test('touch ADS requires a live contact, and release ends the aim command next tick',()=>{
  const i=fakeInput(),p={aim:0,active:0,reload:0,change:0,alive:true};
  assert.equal(i.next(p).aim,false);
  hold(i);assert.equal(i.next(p).aim,true);
  // Another finger may move or fire, but cannot latch the aiming state.
  i.pointers.set(2,{tag:'fire'});assert.equal(i.next(p).aim,true);
  release(i);assert.equal(i.next(p).aim,false);assert.equal(i.next(p).fire,true);
  hold(i);release(i);assert.equal(i.next(p).aim,false,'a quick released tap is not a toggle');
});

test('a touch ADS hold is blocked through reload until release and new press',()=>{
  const g=new Session({practice:true,primary:3,seed:53}),i=fakeInput(),p=g.player;
  hold(i);step(g,i,60);assert.ok(p.aim>.99);
  i.shots.fire=true;step(g,i);assert.equal(slot(p).left,13);
  i.shots.reload=true;step(g,i);assert.ok(p.reload>0);assert.equal(p.aim,0);
  // Neither continued holding nor a new hold during reload can re-enter ADS.
  step(g,i);assert.ok(i.aimBlocked);
  release(i);hold(i);step(g,i);assert.ok(i.aimBlocked);
  step(g,i,Math.ceil(gear(p).load/STEP)+50);
  assert.equal(p.reload,0);assert.equal(slot(p).left,14);assert.equal(p.aim,0);
  step(g,i,10);assert.equal(p.aim,0);
  release(i);step(g,i);hold(i);step(g,i,60);assert.ok(p.aim>.99);
});

test('held keyboard/mouse ADS needs release after reload before it can engage again',()=>{
  for(const key of ['Mouse2','KeyF']){
    const g=new Session({practice:true,primary:3,seed:53}),i=fakeInput(),p=g.player;
    i.keys.add(key);step(g,i,60);assert.ok(p.aim>.99);
    i.shots.fire=true;step(g,i);
    i.shots.reload=true;step(g,i);assert.ok(p.reload>0);
    step(g,i,Math.ceil(gear(p).load/STEP)+65);
    assert.equal(p.reload,0);assert.equal(p.aim,0);
    i.keys.delete(key);step(g,i);
    i.keys.add(key);step(g,i,60);assert.ok(p.aim>.99);
  }
});

test('invalid reload does not force the player out of ADS',()=>{
  const g=new Session({practice:true,primary:3,seed:53}),i=fakeInput(),p=g.player;
  hold(i);step(g,i,45);
  i.shots.reload=true;step(g,i,30);assert.equal(p.reload,0);assert.ok(p.aim>.99);
  assert.equal(i.next(p).aim,true);
});

test('a very short pistol tap is buffered across cooldown without extra rounds',()=>{
  const g=new Session({practice:true,primary:3,seed:53}),i=fakeInput(),p=g.player;
  const max=gear(p).capacity,delay=gear(p).delay;
  i.shots.fire=true;step(g,i);assert.equal(slot(p).left,max-1);
  const first=g.t;assert.equal(p.cooldown,delay);
  i.shots.fire=true;step(g,i);assert.equal(slot(p).left,max-1);assert.equal(p.fireQueued,true);
  let next;
  for(let n=0;n<Math.ceil(delay/STEP)+2;n++){
    step(g,i);
    if(slot(p).left<max-1){next=g.t;break}
  }
  assert.equal(slot(p).left,max-2);assert.ok(next-first>=delay-1e-8);
  assert.equal(p.fireQueued,false);
  step(g,i,60);assert.equal(slot(p).left,max-2);
  assert.equal(p.shots,2);
});

test('manual tap buffer is discarded on reload and weapon change',()=>{
  for(const action of ['reload','swap']){
    const g=new Session({practice:true,primary:3,seed:53}),i=fakeInput(),p=g.player;
    i.shots.fire=true;step(g,i);
    i.shots.fire=true;step(g,i);assert.ok(p.fireQueued);
    i.shots[action]=true;step(g,i);
    assert.equal(p.fireQueued,false);
    step(g,i,120);
    assert.equal(p.shots,1);
  }
});

test('session refuses stale held aim commands across actual reload, even without Input',()=>{
  const g=new Session({practice:true,primary:3,seed:77}),p=g.player;
  for(let n=0;n<60;n++)g.step({aim:true});assert.ok(p.aim>.99);
  g.step({aim:true,fire:true});g.step({aim:true,reload:true});
  assert.ok(p.reload>0);assert.ok(p.aimNeedsRelease);
  for(let n=0;n<Math.ceil(gear(p).load/STEP)+50;n++)g.step({aim:true});
  assert.equal(p.reload,0);assert.equal(p.aim,0);
  g.step({aim:false});
  for(let n=0;n<60;n++)g.step({aim:true});
  assert.ok(p.aim>.99);
});

test('automatic reload after the last round also blocks held touch ADS',()=>{
  const g=new Session({practice:true,primary:3,seed:53}),i=fakeInput(),p=g.player;
  hold(i);step(g,i,60);assert.ok(p.aim>.99);
  slot(p).left=1;i.shots.fire=true;step(g,i);
  assert.equal(slot(p).left,0);
  for(let n=0;n<Math.ceil(gear(p).delay/STEP)+2 && !p.reload;n++)step(g,i);
  assert.ok(p.reload>0);
  step(g,i,Math.ceil(gear(p).load/STEP)+60);
  assert.equal(slot(p).left,gear(p).capacity);assert.equal(p.aim,0);
  assert.equal(i.next(p).aim,false);assert.ok(i.aimBlocked);
});
