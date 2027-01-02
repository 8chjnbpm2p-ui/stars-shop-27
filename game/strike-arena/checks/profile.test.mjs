import test from 'node:test';
import assert from 'node:assert/strict';
import {Session} from '../src/simulation.js';
import {identity,loadProfile,applyResult,level,DEFAULTS,padScale} from '../src/profile.js';
import {Quality} from '../src/quality.js';
import {safe} from '../src/symbols.js';

function local(){
  const data=new Map();
  return {data,getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
}
const sample={id:351943,first_name:'Тест',username:'other',photo_url:'https://t.me/i/userpic/example.jpg'};
const telegram=u=>identity({initDataUnsafe:{user:u}});

test('guest and Telegram display profiles stay separate, with no identity fields in saved JSON',()=>{
  const db=local();
  const guest=loadProfile(identity(),db,true);
  assert.equal(guest.profile.settings.autoFire,true);
  guest.profile.primary=3;guest.profile.settings.positions.fire=[.3,.75];guest.save();
  const u=telegram(sample);
  assert.equal(u.photo,sample.photo_url);
  const signed=loadProfile(u,db,false);
  assert.equal(signed.profile.primary,0);
  assert.equal(signed.profile.settings.autoFire,false);
  assert.deepEqual(signed.profile.settings.positions,{});
  signed.profile.xp=741;signed.save();
  const record=db.getItem(signed.key);
  for(const key of Object.keys(sample))assert.equal(record.includes(String(sample[key])),false);
  assert.equal(loadProfile(identity(),db,true).profile.xp,0);
  assert.equal(loadProfile(u,db,false).profile.xp,741);
  assert.equal(telegram({...sample,id:'invalid'}).id,'guest');
  assert.equal(telegram({...sample,photo_url:'https://t.me.example.org/avatar'}).photo,'');
  assert.equal(telegram({...sample,photo_url:'javascript:alert(1)'}).photo,'');
  assert.equal(safe(telegram({...sample,first_name:'<b>\u202E'}).name),'&lt;b&gt;');
  assert.equal(db.data.size,2);
});

test('mobile control migration preserves progress and custom controls',()=>{
  const db=local(),key='strike-arena:v1:guest';
  db.setItem(key,JSON.stringify({xp:1200,games:8,rating:932,primary:2,settings:{autoFire:true,assist:true,scale:1.2,sensitivity:1.4,positions:{aim:[.8,.4]}}}));
  const a=loadProfile(identity(),db,true);
  assert.equal(a.profile.xp,1200);assert.equal(a.profile.games,8);assert.equal(a.profile.primary,2);
  assert.equal(a.profile.settings.autoFire,true);assert.equal(a.profile.settings.leftFire,true);
  assert.equal(a.profile.settings.floatingStick,false);assert.deepEqual(a.profile.settings.positions,{aim:[.8,.4]});
  assert.equal(padScale(a.profile.settings,'fire'),1.2);
  assert.ok(!Object.hasOwn(a.profile.settings,'assist'));
  assert.ok(Math.abs(a.profile.settings.aimSensitivity-1.4*.47)<1e-10);
  a.profile.settings.sizes.fire=1.65;
  a.profile.settings.aimSensitivity=.89;
  a.profile.settings.autoFire=true;a.profile.settings.leftFire=false;a.save();
  const restored=loadProfile(identity(),db,true).profile.settings;
  assert.equal(padScale(restored,'fire'),1.65);assert.equal(padScale(restored,'jump'),1.2);
  assert.equal(restored.aimSensitivity,.89);assert.equal(restored.sensitivity,1.4);
  assert.equal(loadProfile(identity(),db,true).profile.settings.autoFire,true);
  assert.equal(loadProfile(identity(),db,true).profile.settings.leftFire,false);
});

test('corrupt or disabled local storage keeps controls usable',()=>{
  const db=local(),key='strike-arena:v1:guest';
  db.setItem(key,'{bad');
  const fresh=loadProfile(identity(),db,false);
  assert.equal(fresh.persisted,false);assert.equal(fresh.save(),true);
  db.setItem(key,JSON.stringify({settings:{autoFire:'true',quality:'4',sfx:'">',fps:999,scale:9,sensitivity:-3,aimSensitivity:9,sizes:{stick:-2,fire:9,aim:'1',other:1},positions:{stick:[-2,4],fire:17,other:[.1,.2]}},skins:[-1,52,1,3],history:[{},null],primary:5}));
  const p=loadProfile(identity(),db,false).profile;
  assert.equal(p.primary,3);assert.equal(p.settings.autoFire,false);assert.equal(p.settings.quality,'auto');
  assert.equal(p.settings.sfx,true);assert.equal(p.settings.fps,60);
  assert.equal(p.settings.sensitivity,.25);assert.equal(p.settings.scale,1.34);assert.equal(p.settings.aimSensitivity,2.5);
  assert.deepEqual(p.settings.sizes,{stick:.55,fire:1.75});
  assert.deepEqual(p.settings.positions,{stick:[0,1]});assert.deepEqual(p.history,[]);
  assert.deepEqual(DEFAULTS.positions,{});
  const mem=loadProfile(identity(),undefined,true);
  assert.equal(mem.save(),false);assert.equal(mem.profile.games,0);
});

test('only completed competitive sessions score once and history is capped',()=>{
  const db=local(),store=loadProfile(identity(),db,true);
  const practice=new Session({practice:true});
  practice.finish();assert.equal(applyResult(store,practice),null);
  const unfinished=new Session({seed:57});
  assert.equal(applyResult(store,unfinished),null);
  assert.equal(store.profile.games,0);
  for(let i=0;i<14;i++){
    const g=new Session({seed:34+i,team:i%2});
    g.step({fire:true});
    g.scores[g.player.team]=4;g.scores[1-g.player.team]=2;
    g.finish();
    const award=applyResult(store,g,i);
    assert.ok(award.xp>0);assert.equal(award.change,22);
    assert.equal(applyResult(store,g,i),null);
    assert.equal(store.profile.games,i+1);
  }
  const p=loadProfile(identity(),db,true).profile;
  assert.equal(p.games,14);assert.equal(p.wins,14);
  assert.equal(p.history.length,12);assert.equal(p.history[0].at,13);assert.equal(p.history[11].at,2);
  assert.equal(p.rating,850+22*14);assert.ok(level(p)>1);
  const idle=new Session();idle.finish();
  const award=applyResult(store,idle);
  assert.equal(award.xp,0);assert.equal(award.change,0);
});

test('automatic render budget handles stalls and recovers without raising fixed presets',()=>{
  const q=new Quality(),observe=(frames,seconds,cap=60)=>{
    for(let i=0;i<frames;i++)q.observe(seconds,cap);
  };
  const base=q.size(932,430,3);
  assert.ok(base[0]*base[1]<=882000);
  observe(14,1/60);q.observe(1,60);observe(65,1/60);
  assert.equal(q.stage,1);assert.equal(q.factor,1);
  observe(18,.75);
  assert.equal(q.stage,0);assert.ok(q.factor<=.72);assert.ok(q.rate>0);
  assert.ok(q.size(932,430,3)[0]<base[0]);
  observe(3300,1/60);
  assert.equal(q.stage,2);assert.ok(q.factor>.9);
  q.reset('2');observe(120,1/10);
  assert.equal(q.stage,2);assert.equal(q.factor,1);
  q.reset('0');observe(3000,1/60);
  assert.equal(q.stage,0);assert.equal(q.factor,1);
  q.reset('auto');observe(300,1/30,30);assert.equal(q.stage,1);
});
