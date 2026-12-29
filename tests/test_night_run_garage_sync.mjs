import assert from 'node:assert/strict';
import {GarageSync,normalizeGarage,encodeGarage,decodeGarage,emptyGarage,sameGarage,CLOUD_KEY} from '../game/night-run/garage-sync.js';
import {cars} from '../game/night-run/car-catalog.js';
import {allSlots,slots} from '../game/night-run/tuning.js';
import {paintLevels} from '../game/night-run/paint-palette.js';
import {telegramGarageCloud} from '../game/night-run/online.js';
const prefix='test:';
function storage(){
  const map=new Map();return {getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,String(v)),map}
}
function fixture(){
  const map=new Map();let writes=0;
  return {map,get writes(){return writes},getCloud:account=>({get:async()=>map.get(account)||'',set:async raw=>{writes++;map.set(account,raw);return true}})}
}
function makeLocal(s,garage){s.setItem(prefix+'garageEarned',JSON.stringify(garage))}
function make(client,account,f,options={}){
  const s=new GarageSync({storage:client,prefix,account,getAccount:()=>account,cloud:f.getCloud(account),...options});
  return s
}
const allParts=Object.fromEntries(allSlots.map(k=>[k,slots[k].max]));
const maximum=normalizeGarage({credits:1e9,equipped:'jesko',ownerBonus2026:true,ownerBonus2026b:true,owned:cars.map(c=>c.id),
  parts:Object.fromEntries(cars.map(c=>[c.id,{unlocked:allParts,installed:allParts}])),
  paints:Object.fromEntries(cars.map(c=>[c.id,paintLevels]))
});
const record=encodeGarage(maximum,999,'abcdefghijklmnop');
assert(record.length<4096);
assert(sameGarage(decodeGarage(record).garage,maximum));
assert.equal(JSON.parse(record)[0],2);
assert.equal(decodeGarage(record).garage.ownerBonus2026b,true);
assert.throws(()=>decodeGarage('{"version":1}'));
assert.throws(()=>encodeGarage(maximum,0,'abcdefghijklmnop'));

// Matiz is the default on new accounts. Old accounts keep their owned cars.
const fresh=normalizeGarage();
assert.deepEqual(fresh.owned,['matiz']);assert.equal(fresh.equipped,'matiz');
assert.equal(cars.find(c=>c.id==='matiz').price,0);assert.equal(cars.find(c=>c.id==='vortex').price,850);
const newRaw=encodeGarage({credits:25},1,'new_matiz_000001');
assert.equal(JSON.parse(newRaw)[0],3);assert.deepEqual(decodeGarage(newRaw).garage.owned,['matiz']);
const oldRaw=JSON.stringify([1,1,'old_vortex_00001',400,'vortex',3,[['vortex','0000000000',1,0]]]);
const migrated=decodeGarage(oldRaw).garage;
assert.equal(migrated.credits,400);assert.equal(migrated.equipped,'vortex');
assert.deepEqual(migrated.owned,['matiz','vortex']);assert(migrated.ownerBonus2026&&migrated.ownerBonus2026b);
assert(emptyGarage(normalizeGarage({owned:['vortex'],equipped:'vortex'})));
assert.throws(()=>decodeGarage(newRaw.replace('[3,','[1,')));

const f=fixture(),phoneStore=storage(),tabletStore=storage();
const legacy={credits:3210,ownerBonus2026:true,owned:['vortex','jesko','bolide'],equipped:'jesko',
  parts:{jesko:{unlocked:{engine:4,paint:3},installed:{engine:3,paint:2}}},paints:{jesko:[0,2,3]}};
makeLocal(phoneStore,legacy);
const phone=make(phoneStore,'100',f);assert.equal(phone.current().credits,3210);
assert.equal(phone.current().parts.jesko.installed.engine,4);
assert.equal(await phone.flush(),true);assert.equal(f.writes,1);
const tablet=make(tabletStore,'100',f);
assert(emptyGarage(tablet.current()));assert.equal(await tablet.flush(),true);
assert(sameGarage(phone.current(),tablet.current()));assert.equal(f.writes,1,'blank device must never overwrite cloud');
assert.equal(tablet.current().ownerBonus2026,true);
assert.deepEqual(tablet.current().paints.jesko,[0,2,3]);
let next=tablet.current();next.credits-=100;next.equipped='bolide';next.parts.bolide.unlocked.engine=1;next.parts.bolide.installed.engine=1;tablet.capture(next);
assert.equal(await tablet.flush(),true);
assert.equal(await phone.flush(),true);assert(sameGarage(phone.current(),tablet.current()));
assert.equal(phone.current().credits,3110);assert.equal(phone.current().equipped,'bolide');
// Concurrent offline copies: never sum balance, overwrite automatically,
// or treat a legacy full save as equivalent to an empty new device.
next=phone.current();next.credits+=123;phone.capture(next);
next=tablet.current();next.credits+=321;tablet.capture(next);
assert.equal(await phone.flush(),true);
const before=f.map.get('100'),beforeWrites=f.writes;
assert.equal(await tablet.flush(),false);
assert.equal(tablet.status,'conflict');assert.equal(tablet.current().credits,3431);
assert.equal(f.map.get('100'),before);assert.equal(f.writes,beforeWrites);
assert.equal(await tablet.resolve('cloud'),true);assert.equal(tablet.current().credits,3233);
const backup=JSON.parse(tabletStore.getItem(prefix+'garageSync:v1:100:backup'));
assert.equal(backup.garage.credits,3431);
// A second account using the same browser storage cannot claim the first
// account's legacy progress or cloud value.
const other=make(phoneStore,'200',f);assert(emptyGarage(other.current()));
assert.equal(await other.flush(),true);assert(!f.map.has('200'));
let own=other.current();own.credits=25;other.capture(own);
assert.equal(await other.flush(),true);assert.equal(decodeGarage(f.map.get('200')).garage.credits,25);
assert.equal(decodeGarage(f.map.get('100')).garage.credits,3233);
assert.equal(JSON.parse(phoneStore.getItem(prefix+'garageLegacyOwner')),'100');
// Independently played legacy tablet must ask before replacing either copy.
const legacyTabletStore=storage();makeLocal(legacyTabletStore,{credits:900,owned:['vortex','matiz'],equipped:'matiz'});
const legacyTablet=make(legacyTabletStore,'100',f);
assert.equal(await legacyTablet.flush(),false);assert.equal(legacyTablet.status,'conflict');
assert.equal(legacyTablet.current().credits,900);
assert.equal(await legacyTablet.resolve('device'),true);
assert.equal(legacyTablet.current().ownerBonus2026,true);assert.equal(decodeGarage(f.map.get('100')).garage.credits,900);
assert.equal(decodeGarage(f.map.get('100')).garage.ownerBonus2026,true);
assert.equal(await phone.flush(),true);assert.equal(phone.current().credits,900);
// Dropped verification response after write: resume draft and acknowledge
// exact transaction, without applying or adding the same balance again.
const dropped=fixture(),dropStore=storage();makeLocal(dropStore,{credits:75});let fail=false;
const api=dropped.getCloud('300');const unstable={get:async()=>{if(fail){fail=false;throw Error('lost response')}return api.get()},set:async raw=>{await api.set(raw);fail=true;return true}};
const first=make(dropStore,'300',dropped,{cloud:unstable});
assert.equal(await first.flush(),false);assert.equal(decodeGarage(dropped.map.get('300')).garage.credits,75);
first.close();
const restored=make(dropStore,'300',dropped);
assert.equal(await restored.flush(),true);assert.equal(dropped.writes,1);
assert.equal(restored.current().credits,75);
// A clean client noticing another write at its same revision must not
// silently overwrite or replace its last verified copy.
let saved=decodeGarage(f.map.get('100'));
f.map.set('100',encodeGarage({credits:777},saved.rev,'writer_conflict_0001'));
assert.equal(await phone.flush(),false);assert.equal(phone.status,'conflict');assert.equal(phone.current().credits,900);
const persistent=make(phoneStore,'100',f);assert.equal(persistent.status,'conflict');
assert.equal(await persistent.resolve('cloud'),true);
assert.equal(persistent.current().credits,777);assert.equal(persistent.current().ownerBonus2026,true);
// Invalid cloud data is not interpreted as an empty save.
const bad=fixture();bad.map.set('400','invalid');const bs=storage();makeLocal(bs,{credits:125});
const corrupt=make(bs,'400',bad);assert.equal(await corrupt.flush(),false);assert.equal(bad.writes,0);assert.equal(corrupt.current().credits,125);
// Actual adapter API semantics and selection of same-origin parent WebApp.
const parentCalls=[];const values=new Map();const raw='user='+encodeURIComponent(JSON.stringify({id:123}));
globalThis.window={location:{origin:'https://game.test'},parent:{location:{origin:'https://game.test'},Telegram:{WebApp:{initData:raw,isVersionAtLeast:()=>true,
  CloudStorage:{getItem(k,cb){parentCalls.push(['get',k]);cb(null,values.get(k)||'')},setItem(k,v,cb){parentCalls.push(['set',k]);values.set(k,v);cb(null,true)}}}}}};
const adapter=telegramGarageCloud(CLOUD_KEY);assert(adapter);assert.equal(await adapter.get(),'');
assert.equal(await adapter.set(record),true);assert.equal(await adapter.get(),record);
assert.deepEqual(parentCalls.map(x=>x[0]),['get','set','get']);
for(const client of [phone,tablet,other,legacyTablet,restored,persistent,corrupt])client.close();
console.log('PASS cloud codec '+record.length+' chars, legacy phone upload, blank tablet import, two-device sync, conflict backup and explicit resolution, account isolation, bonus marker, uncertain write retry, corrupt remote, parent CloudStorage bridge');
// The independent second promo remains consumed across devices/revisions,
// while older 0/1-bit saves are accepted and never gain another balance.
const bonusCloud=fixture(),bonusPhone=make(storage(),'555',bonusCloud),bonusTablet=make(storage(),'555',bonusCloud);
const old=encodeGarage({credits:123,ownerBonus2026:true},1,'old_bonus_record1');
assert.equal(decodeGarage(old).garage.ownerBonus2026b,false);
bonusCloud.map.set('555',old);
assert(await bonusPhone.flush());assert(await bonusTablet.flush());
const claimed=bonusPhone.current();claimed.credits+=100000;claimed.ownerBonus2026b=true;bonusPhone.capture(claimed);
assert(await bonusPhone.flush());assert(await bonusTablet.flush());
assert.equal(bonusTablet.current().credits,100123);
assert.equal(bonusTablet.current().ownerBonus2026,true);
assert.equal(bonusTablet.current().ownerBonus2026b,true);
const mistaken=bonusTablet.current();mistaken.ownerBonus2026b=false;bonusTablet.capture(mistaken);
assert.equal(bonusTablet.current().ownerBonus2026b,true);
assert(await bonusTablet.flush());
assert.equal(decodeGarage(bonusCloud.map.get('555')).garage.ownerBonus2026b,true);
bonusPhone.close();bonusTablet.close();
console.log('PASS second promo flag migration, cross-device consumption and preservation');
