import test from 'node:test';
import assert from 'node:assert/strict';
import {Quality} from '../src/quality.js';
import {flatShadowHeight} from '../src/architecture.js';
import {createMap,ground} from '../src/arena.js';

test('mobile automatic rendering cuts budget promptly at 30–40 fps and preserves fixed presets',()=>{
  const mobile=new Quality(true),desktop=new Quality();
  const pixels=q=>q.size(932,430,3).reduce((a,b)=>a*b);
  assert.ok(pixels(mobile)<.86*pixels(desktop));
  const start=pixels(mobile);let changed=false;
  for(let i=0;i<34;i++)changed=mobile.observe(1/40,60)||changed;
  assert.ok(changed);assert.ok(pixels(mobile)<.75*start);
  for(let i=0;i<500;i++)mobile.observe(1/35,60);
  assert.equal(mobile.stage,0);assert.ok(mobile.factor>=.64);
  mobile.reset('2');const high=pixels(mobile);
  for(let i=0;i<500;i++)mobile.observe(1/35,60);
  assert.equal(mobile.stage,2);assert.equal(pixels(mobile),high);
});
test('flat shadow fast path is exact at every vertex across both arenas',()=>{
  for(const practice of [true,false]){
    const map=createMap(practice);let flat=0,sloped=0;
    for(let x=-map.w;x<=map.w;x+=.47)for(let z=-map.d;z<=map.d;z+=.53){
      const value=flatShadowHeight(map,x,z);
      if(value===null){sloped++;continue}
      flat++;
      for(let i=0;i<=4;i++)for(let j=0;j<=3;j++){
        assert.ok(Math.abs(value-ground(map,x-1.33+2.66*i/4,z-.92+1.84*j/3))<1e-9);
      }
    }
    assert.ok(flat>0);
    assert.equal(sloped===0,practice);
  }
});

test('frame deadline retains near-60 Hz callbacks and respects 30/60 caps on 120 Hz',async()=>{
  const {FramePacer}=await import('../src/quality.js');
  function count(hz,cap,seconds=5){const p=new FramePacer();let paints=0;for(let n=0;n<Math.round(hz*seconds);n++)paints+=Number(p.paint(n*1000/hz,cap));return paints}
  assert.equal(count(60,60),300);assert.equal(count(61,60),305);
  assert.ok(Math.abs(count(120,60)-300)<=1);
  assert.ok(Math.abs(count(120,30)-150)<=1);
  assert.ok(Math.abs(count(72,60)-300)<=2);
  const p=new FramePacer();assert.equal(p.paint(0,60),true);assert.equal(p.paint(8,60),false);
  assert.equal(p.paint(16,60),true);assert.equal(p.paint(1500,60),true);
});
test('online host auto reserves pixel headroom without lowering fixed graphics',()=>{
  const q=new Quality(true);const px=()=>q.size(932,430,3).reduce((a,b)=>a*b);
  const solo=px();q.onlineHost();assert.ok(px()<solo*.81);
  q.reset('2');const high=px();q.onlineHost();assert.equal(px(),high);
});
test('mobile guest starts with substantially fewer pixels; explicit presets unchanged',()=>{
  const q=new Quality(true),px=()=>q.size(932,430,3).reduce((a,b)=>a*b);
  const before=px();q.onlineGuest();assert.equal(q.stage,0);assert.ok(px()<before*.62);
  q.reset('2');const fixed=px();q.onlineGuest();assert.equal(px(),fixed);
  const desktop=new Quality(false);let stage=desktop.stage;desktop.onlineGuest();assert.equal(desktop.stage,stage);
});
