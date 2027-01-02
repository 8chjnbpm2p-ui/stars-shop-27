import test from 'node:test';
import assert from 'node:assert/strict';
import {GyroCamera,cameraMotion,screenAngle} from '../src/gyro.js';
import {loadProfile,identity} from '../src/profile.js';
const dt=1/60;
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,[a,b]);
const zero={turn:0,look:0};
function fixture(native=true){
  let time=0;
  const handlers=new Map(),motionEvents=new Map(),statuses=[],calls=[];
  const api={
    onEvent:(name,fn)=>handlers.set(name,fn),offEvent:(name,fn)=>{if(handlers.get(name)===fn)handlers.delete(name)},
    Gyroscope:{x:0,y:0,start(opts,cb){calls.push(['start',opts]);cb(true)},stop(){calls.push(['stop'])}}
  };
  const win={orientation:90,innerWidth:932,innerHeight:430,DeviceMotionEvent:function(){},addEventListener:(n,f)=>motionEvents.set(n,f),removeEventListener:(n,f)=>{if(motionEvents.get(n)===f)motionEvents.delete(n)}};
  const gyro=new GyroCamera(native?api:null,win,s=>statuses.push(s),()=>time);
  const rate=(x,y)=>{api.Gyroscope.x=x;api.Gyroscope.y=y;handlers.get('gyroscopeChanged')?.()};
  return {gyro,api,win,calls,handlers,motionEvents,statuses,rate,advance:n=>time+=n};
}
test('portrait and both landscape directions map virtual camera axes, sensitivity, deadzone, limits',()=>{
  assert.deepEqual(cameraMotion(.001,.005,0,dt),zero);
  close(cameraMotion(0,1,0,dt).turn,-dt);close(cameraMotion(1,0,0,dt).look,dt);
  close(cameraMotion(-1,0,90,dt).turn,dt);close(cameraMotion(0,-1,90,dt).look,dt);
  close(cameraMotion(1,0,-90,dt).turn,dt);close(cameraMotion(0,1,-90,dt).look,dt);
  close(cameraMotion(0,-1,90,dt,2).look,2*dt);
  close(cameraMotion(-1,0,90,dt,1,true).turn,-dt);
  close(cameraMotion(0,-1,90,dt,1,false,true).look,-dt);
  assert.deepEqual(cameraMotion(NaN,1,0,dt),zero);
  assert.deepEqual(cameraMotion(1,1,0,.7),zero);
  assert.ok(Math.abs(cameraMotion(100,-100,0,dt,10).turn)<=.16);
  assert.equal(screenAngle({innerWidth:900,innerHeight:400,orientation:-90}),-90);
  assert.equal(screenAngle({innerWidth:900,innerHeight:400,screen:{orientation:{angle:270}}}),270);
  assert.equal(screenAngle({innerWidth:900,innerHeight:400,orientation:0,location:{origin:'test'},parent:{orientation:-90,location:{origin:'test'}}}),-90);
});
test('native starts only in enabled match, respects ADS/always, expires stale events and stops on pause',()=>{
  const f=fixture(),g=f.gyro;
  g.start('off');assert.deepEqual(f.calls,[]);assert.deepEqual(g.delta('always',true,true,dt,1),zero);
  g.start('ads');assert.equal(f.calls[0][1].refresh_rate,20);
  f.rate(-1,0);assert.equal(g.status,'active');
  assert.deepEqual(g.delta('ads',false,true,dt,1),zero);close(g.delta('ads',true,true,dt,1).turn,dt);
  close(g.delta('always',false,true,dt,1).turn,dt);
  assert.deepEqual(g.delta('always',true,false,dt,1),zero);
  f.advance(130);assert.deepEqual(g.delta('always',true,true,dt,1),zero);
  g.stop();assert.equal(f.handlers.size,0);assert.equal(f.calls.at(-1)[0],'stop');
  f.rate(1,0);assert.deepEqual(g.delta('always',true,true,dt,1),zero);
  g.start('always');assert.deepEqual(g.delta('always',false,true,dt,1),zero);
});
test('browser fallback requests permission only on explicit prepare, uses degrees/sec and detaches',async()=>{
  const f=fixture(false);let asks=0;
  f.win.DeviceMotionEvent.requestPermission=async()=>{asks++;return 'granted'};
  const g=new GyroCamera(null,f.win,()=>{},()=>0);
  g.start('always');assert.equal(asks,0);assert.equal(g.status,'permission');
  assert.equal(await g.prepare(),true);assert.equal(asks,1);
  f.motionEvents.get('devicemotion')({rotationRate:{beta:-180/Math.PI,gamma:0}});
  close(g.delta('always',false,true,dt,1).turn,dt);
  g.stop();assert.equal(f.motionEvents.size,0);
});
test('native failure does not leave listeners, browser denial does not repeatedly prompt',async()=>{
  const f=fixture();f.api.Gyroscope.start=(_,cb)=>cb(false);
  f.win.DeviceMotionEvent.requestPermission=async()=> 'denied';
  const g=new GyroCamera(f.api,f.win,()=>{},()=>0);g.start('ads');
  assert.equal(f.handlers.size,0);assert.equal(g.status,'permission');
  assert.equal(await g.prepare(),false);assert.equal(g.status,'denied');
  f.win.DeviceMotionEvent.requestPermission=async()=>{throw Error('should not reprompt')};
  assert.equal(await g.prepare(),false);g.stop();
});
test('gyro preference persisted, defaults off and preserves previous control settings',()=>{
  const data=new Map(),db={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
  const p=loadProfile(identity(),db,true);assert.equal(p.profile.settings.gyroMode,'off');
  p.profile.settings.gyroMode='always';p.profile.settings.gyroSensitivity=1.75;p.profile.settings.gyroInvertX=true;p.profile.settings.sensitivity=1.2;p.save();
  const restored=loadProfile(identity(),db,true).profile.settings;
  assert.equal(restored.gyroMode,'always');assert.equal(restored.gyroSensitivity,1.75);assert.equal(restored.gyroInvertX,true);assert.equal(restored.gyroInvertY,false);assert.equal(restored.sensitivity,1.2);
  data.set(p.key,JSON.stringify({settings:{gyroMode:'bad',gyroSensitivity:99}}));
  assert.equal(loadProfile(identity(),db,true).profile.settings.gyroMode,'off');
  assert.equal(loadProfile(identity(),db,true).profile.settings.gyroSensitivity,2.5);
});
