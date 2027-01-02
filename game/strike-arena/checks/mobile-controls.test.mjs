import test from 'node:test';
import assert from 'node:assert/strict';
import {Input,ACTIONS,placePads} from '../src/input.js';
function fakeInput(){
  const i=Object.create(Input.prototype);
  Object.assign(i,{cfg:{sensitivity:1,aimSensitivity:.47},root:{clientWidth:814},pointers:new Map(),keys:new Set(),shots:{},rx:0,ry:0,jx:0,jz:0,toggleAim:false,toggleDuck:false});
  return i;
}
test('mobile buttons fit the iPhone landscape safe area without overlap',()=>{
  const nodes=Object.fromEntries(ACTIONS.map(([id])=>[id,{style:{},hidden:false}]));
  const root={clientWidth:814,clientHeight:409,querySelector:q=>nodes[q.match(/"([^"]+)"/)[1]]};
  placePads(root,{scale:1,opacity:.67,positions:{},leftFire:true});
  const circles=Object.entries(nodes).map(([id,n])=>({id,x:parseFloat(n.style.left),y:parseFloat(n.style.top),r:parseFloat(n.style.width)/2}));
  for(const a of circles){
    assert.ok(a.x-a.r>=0&&a.y-a.r>=0&&a.x+a.r<=814&&a.y+a.r<=409,a.id);
    for(const b of circles.filter(b=>b.id!==a.id))assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=a.r+b.r,a.id+' '+b.id);
  }
  placePads(root,{scale:1,opacity:.67,positions:{},leftFire:false});assert.ok(nodes.leftfire.hidden);
});
test('left and right fire act independently, camera swipe takes priority',()=>{
  const i=fakeInput(),left={tag:'leftfire'},right={tag:'fire'},look={tag:'look'};
  i.pointers.set(1,left);
  assert.equal(i.next({aim:0,active:0}).fire,true);
  assert.equal(i.cameraOwner(),undefined);
  i.pointers.set(2,right);assert.equal(i.cameraOwner(),right);
  i.pointers.set(3,look);assert.equal(i.cameraOwner(),look);
  i.pointers.delete(2);assert.equal(i.next({aim:0,active:0}).fire,true);
  i.pointers.delete(1);assert.equal(i.next({aim:0,active:0}).fire,false);
});
test('joystick dead zone stops drift and full travel remains normalized',()=>{
  const i=fakeInput(),rec={cx:100,cy:100,r:40,node:{style:{setProperty(){}}}};
  i.analog(rec,{clientX:102,clientY:99});assert.equal(i.jx,0);assert.equal(i.jz,0);
  i.analog(rec,{clientX:180,clientY:20});assert.ok(Math.abs(Math.hypot(i.jx,i.jz)-1)<1e-10);
  i.analog(rec,{clientX:100,clientY:80});assert.ok(i.jz>0&&i.jz<1);
});


test('each button has its own size, center stays inside safe area, left fire can be edited when off',()=>{
  const nodes=Object.fromEntries(ACTIONS.map(([id])=>[id,{style:{},hidden:false}]));
  const root={id:'pads',clientWidth:814,clientHeight:409,querySelector:q=>nodes[q.match(/"([^"]+)"/)[1]]};
  const settings={scale:1.12,opacity:.67,positions:{},sizes:{},leftFire:false};
  placePads(root,settings);
  const base=Object.fromEntries(Object.entries(nodes).map(([id,n])=>[id,parseFloat(n.style.width)]));
  for(const [id] of ACTIONS){
    settings.sizes={[id]:1.7};settings.positions={[id]:[1,0]};
    placePads(root,settings);
    for(const [other,n] of Object.entries(nodes)){
      const r=parseFloat(n.style.width)/2,x=parseFloat(n.style.left),y=parseFloat(n.style.top);
      if(other===id)assert.ok(r*2>base[other],other);
      else assert.equal(r*2,base[other],other);
      assert.ok(x-r>=0&&y-r>=0&&x+r<=814&&y+r<=409,other);
    }
  }
  assert.ok(nodes.leftfire.hidden);
  root.id='arrange';placePads(root,settings);
  assert.equal(nodes.leftfire.hidden,false);
});

test('camera and ADS sensitivity independently affect touch and mouse deltas',()=>{
  const i=fakeInput();
  for(const touch of [true,false]){
    const sample=(sensitivity,aimSensitivity,aim)=>{
      i.cfg.sensitivity=sensitivity;i.cfg.aimSensitivity=aimSensitivity;
      i.rotate(100,20,touch);
      return i.next({aim,active:0});
    };
    const base=sample(1,.47,0),aim=sample(1,.47,1),mid=sample(1,.47,.5);
    assert.ok(Math.abs(aim.turn/base.turn-.47)<1e-10);
    assert.ok(Math.abs(mid.turn/base.turn-.735)<1e-10);
    assert.equal(sample(1,1.23,0).turn,base.turn);
    assert.equal(sample(2,.47,1).turn,aim.turn);
    assert.ok(Math.abs(sample(2,.47,0).look/base.look-2)<1e-10);
    assert.ok(Math.abs(sample(1,.94,1).turn/aim.turn-2)<1e-10);
  }
});
