// node game/night-run/checks/pacing.mjs
import assert from 'node:assert/strict';
import {RacePacing} from '../race-pacing.js';
import {graphicsProfile,drawingBufferSize} from '../graphics-quality.js';

const phone={width:932,height:430,dpr:3};
for(const quality of [0,1,2,3,4]){
  const profile=graphicsProfile(quality,phone);
  const p=new RacePacing();
  let resized=0,frames=0;
  function frame(dt){
    if(p.sample(dt,profile.floor,quality===0,profile.stage))resized++;
    frames++;
    p.range(dt);
    assert(p.scale<=1&&p.scale>=profile.floor);
    assert(p.rangeCut>=0&&p.rangeCut<=36);
    assert(profile.stage-p.drop>=2);
    if(quality!==0)assert.equal(p.drop,0);
  }
  const run=(fps,seconds)=>{for(let i=0;i<fps*seconds;i++)frame(1/fps)};
  for(const fps of [120,60,45,30]){
    frame(.24);run(fps,5);
  }
  frame(1.6);run(24,1.55);run(60,4);
  assert.equal(resized,0,'ignore an isolated pause or a single slow window');
  run(24,18);
  assert(p.rangeCut>32);
  assert.equal(p.scale,profile.floor);
  if(quality===0)assert.equal(p.drop,profile.stage-2);
  const low=drawingBufferSize(phone.width,phone.height,phone.dpr,profile,p.scale);
  assert(low.width*low.height<=profile.pixels*p.scale*p.scale);
  const held=resized;
  run(30,8);run(60,2);
  assert.equal(resized,held,'no hunting around 30 Hz');
  run(60,63);
  assert.equal(p.scale,1);assert.equal(p.drop,0);assert(p.rangeCut<.001);
  assert(resized<=13,'reallocations bounded');
  p.reset();run(9,5);
  assert(p.scale<1);p.begin();
  assert.equal(p.frames,0);assert(p.scale<1,'keep a warm budget across restarts');
  console.log('profile',quality,frames,'samples',resized,'resizes');
}
console.log('PASS race pacing, resolution bounds, slow-frame hysteresis and recovery');
