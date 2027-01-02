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
