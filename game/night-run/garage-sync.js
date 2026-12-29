/* Night Run fictional garage sync, via Telegram CloudStorage (per bot + user).
 * CloudStorage offers no compare-and-swap. Read-before-write and transaction
 * verification detect conflicts; divergent copies are never silently combined.
 * All gameplay saves stay local while offline. Only one compact cloud key.
 */
import {cars,DEFAULT_CAR_ID} from './car-catalog.js?v=35';
import {allSlots} from './tuning.js?v=35';
import {progressiveTuning,ownedPaints} from './garage-style.js?v=35';
import {maxPaint} from './paint-palette.js?v=35';

export const CLOUD_KEY='night_run_garage_v1';
const maxCR=1e9, maxCloud=4096;
const ids=new Set(cars.map(c=>c.id));
const LEGACY_STARTER='vortex';
const upgradeSlots=allSlots.filter(s=>s!=='paint');
const int=(n,lo,hi)=>Number.isFinite(n)?Math.max(lo,Math.min(hi,Math.floor(n))):lo;
const flag=n=>Number.isSafeInteger(n)&&n>=0;
export function normalizeGarage(raw={}){
  const g=raw&&typeof raw==='object'?raw:{};
  const owned=[...new Set([DEFAULT_CAR_ID,...(Array.isArray(g.owned)?g.owned.filter(v=>typeof v==='string'&&ids.has(v)):[])])].sort();
  const parts={},paints={};
  for(const id of owned){
    parts[id]=progressiveTuning(g.parts?.[id],g.levels?.[id]);
    paints[id]=ownedPaints(g.paints?.[id],parts[id]);
  }
  return {version:2,credits:int(g.credits,0,maxCR),owned,equipped:owned.includes(g.equipped)?g.equipped:DEFAULT_CAR_ID,parts,paints,ownerBonus2026:g.ownerBonus2026===true,ownerBonus2026b:g.ownerBonus2026b===true};
}
const canonical=g=>{
  const v=normalizeGarage(g);
  return [v.credits,v.equipped,(+v.ownerBonus2026|(+v.ownerBonus2026b<<1)),v.owned.map(id=>[
    id,upgradeSlots.map(slot=>String(v.parts[id].unlocked[slot]||0)).join(''),
    v.paints[id].reduce((mask,level)=>mask|(1<<level),1),v.parts[id].installed.paint||0
  ])];
};
export const sameGarage=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
// A pristine old install may have an automatic free Vortex. It is never
// treated as genuine progress competing with an established cloud garage.
export const emptyGarage=g=>sameGarage(g,{})||sameGarage(g,{owned:[LEGACY_STARTER],equipped:LEGACY_STARTER});
export const summaryGarage=g=>{const v=normalizeGarage(g);return {credits:v.credits,cars:v.owned.length,bonus:v.ownerBonus2026}};
export function encodeGarage(raw,rev,operation){
  if(!Number.isSafeInteger(rev)||rev<1||typeof operation!=='string'||!/^\w{12,64}$/.test(operation))throw Error('invalid revision');
  const save=canonical(raw);
  // v3 distinguishes a Matiz-only starter from old clients that required a
  // Vortex. Those clients reject instead of assigning it for free. Legacy
  // profiles retain their Vortex and their v1/v2 compatibility.
  const version=!save[3].some(entry=>entry[0]===LEGACY_STARTER)?3:save[3].some(entry=>entry[2]>63||entry[3]>5)?2:1;
  const result=JSON.stringify([version,rev,operation,...save]);
  if(result.length>maxCloud)throw Error('garage cloud record too large');
  return result;
}
export function decodeGarage(value){
  if(value===''||value===null||value===undefined)return null;
  if(typeof value!=='string'||value.length>maxCloud)throw Error('invalid cloud garage');
  const data=JSON.parse(value);
  if(!Array.isArray(data)||data.length!==7||![1,2,3].includes(data[0])||!Number.isSafeInteger(data[1])||data[1]<1||typeof data[2]!=='string'||!/^\w{12,64}$/.test(data[2]))throw Error('invalid cloud header');
  const [version,rev,operation,credits,equipped,bonus,entries]=data;
  const colorMax=version===1?5:maxPaint,maskMax=2**(colorMax+1)-1;
  if(!flag(credits)||credits>maxCR||!ids.has(equipped)||![0,1,2,3].includes(bonus)||!Array.isArray(entries)||entries.length<1||entries.length>ids.size)throw Error('invalid cloud garage');
  const owned=[],parts={},paints={};
  for(const e of entries){
    if(!Array.isArray(e)||e.length!==4||!ids.has(e[0])||owned.includes(e[0])||typeof e[1]!=='string'||e[1].length!==upgradeSlots.length||!/^[0-5]+$/.test(e[1])||!flag(e[2])||e[2]<1||e[2]>maskMax||!(e[2]&1)||!flag(e[3])||e[3]>colorMax||!(e[2]&(1<<e[3])))throw Error('invalid cloud vehicle');
    const [id,levels,mask,installedPaint]=e;
    const unlock={},install={};
    upgradeSlots.forEach((slot,i)=>{unlock[slot]=install[slot]=Number(levels[i])});
    // Reject invalid values for smaller accessory slots rather than clamp.
    const legal=progressiveTuning({unlocked:unlock,installed:install});
    if(upgradeSlots.some((slot,i)=>(legal.unlocked[slot]||0)!==Number(levels[i])))throw Error('invalid cloud part');
    paints[id]=Array.from({length:colorMax+1},(_,i)=>i).filter(i=>mask&(1<<i));
    if(paints[id].length>1){unlock.paint=Math.max(...paints[id]);install.paint=installedPaint}
    owned.push(id);parts[id]={unlocked:unlock,installed:install};
  }
  if(!owned.includes(version===3?DEFAULT_CAR_ID:LEGACY_STARTER)||!owned.includes(equipped))throw Error('invalid cloud selection');
  return {rev,operation,garage:normalizeGarage({credits,equipped,ownerBonus2026:Boolean(bonus&1),ownerBonus2026b:Boolean(bonus&2),owned,parts,paints})};
}
const normalizeRaw=v=>v==null?'':v;
const token=()=>{try{return Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('')}catch{return Date.now().toString(36)+'_'+(Math.random().toString(36).slice(2)+'000000000000').slice(0,16)}};

export class GarageSync{
  constructor({storage,prefix,account,getAccount,cloud,online=()=>true,canSync=()=>true,onChange=()=>{},onStatus=()=>{}}){
    this.storage=storage;this.prefix=prefix;this.account=account;
    this.getAccount=getAccount;this.cloud=cloud;this.online=online;this.canSync=canSync;
    this.onChange=onChange;this.onStatus=onStatus;this.key='garageSync:v1:'+(account||'guest');
    this.closed=false;this.timer=0;this.inflight=null;this.retry=15000;this.conflict=null;this.status=account?(cloud?'pending':'unavailable'):'guest';this.ready=false;
    const stored=this.read(this.key,null);
    const legacyOwner=this.read('garageLegacyOwner','');
    let legacy={};
    if(!stored){
      if(account&&(!legacyOwner||legacyOwner===account)){
        legacy=this.read('garageEarned',{});
        this.write('garageLegacyOwner',account);
      }else if(!account&&!legacyOwner)legacy=this.read('garageEarned',{});
    }
    const base=stored?.base;
    this.state={garage:normalizeGarage(stored?.garage||legacy),base:null,draft:null};
    try{if(typeof base==='string'&&decodeGarage(base))this.state.base=base}catch{}
    try{if(stored?.draft&&typeof stored.draft.expected==='string'&&decodeGarage(stored.draft.raw))this.state.draft={expected:stored.draft.expected,raw:stored.draft.raw}}catch{}
    try{
      if(stored&&typeof stored.conflictRaw==='string'){
        const decoded=decodeGarage(stored.conflictRaw);
        this.conflict={raw:stored.conflictRaw,garage:decoded?.garage||normalizeGarage(),revision:decoded?.rev||0};
        this.status='conflict';
      }
    }catch{}
    this.persist();
  }
  read(key,fallback){try{const v=this.storage?.getItem(this.prefix+key);return v===null||v===undefined?fallback:JSON.parse(v)}catch{return fallback}}
  write(key,value){try{this.storage?.setItem(this.prefix+key,JSON.stringify(value))}catch{}}
  persist(){this.write(this.key,{...this.state,...(this.conflict?{conflictRaw:this.conflict.raw}:{})})}
  current(){return normalizeGarage(this.state.garage)}
  active(){return !this.closed&&(!this.account||this.account===this.getAccount())}
  setStatus(status){this.status=status;try{this.onStatus(status,this.conflict)}catch{}}
  adopted(raw,remote){
    this.state.base=raw;this.state.draft=null;this.state.garage=normalizeGarage(remote);
    this.conflict=null;this.ready=true;this.persist();
    try{this.onChange(this.current())}catch{}
    this.setStatus('synced')
  }
  backup(){this.write(this.key+':backup',{garage:this.current(),at:Date.now()})}
  capture(raw,delay=3500){
    if(!this.active())return false;
    const current=normalizeGarage(raw);if(sameGarage(current,this.state.garage))return false;
    // Once acquired, the one-use local bonus marker cannot be lost in a save.
    for(const key of ['ownerBonus2026','ownerBonus2026b'])current[key]=current[key]||this.state.garage[key];
    this.state.garage=current;this.persist();
    if(!this.account){
      if(!this.read('garageLegacyOwner',''))this.write('garageEarned',current);
      this.setStatus('guest')
    }else if(!this.cloud)this.setStatus('unavailable');
    else if(!this.conflict){this.setStatus('pending');this.schedule(delay)}
    return true
  }
  schedule(delay=100,urgent=false){
    if(!this.active()||!this.account||!this.cloud)return;
    const due=Date.now()+Math.max(0,delay);
    if(this.timer){if(!urgent&&this.due<=due)return;clearTimeout(this.timer)}
    this.due=due;
    this.timer=setTimeout(()=>{this.timer=0;this.due=0;this.flush()},Math.max(0,delay))
  }
  async readCloud(){const raw=normalizeRaw(await this.cloud.get());return {raw,decoded:decodeGarage(raw)}}
  markConflict(observed){
    this.conflict={raw:observed.raw,garage:observed.decoded?.garage||normalizeGarage(),revision:observed.decoded?.rev||0};
    this.ready=true;this.persist();this.setStatus('conflict');return false
  }
  acknowledge(raw,decoded){
    this.state.base=raw;this.state.draft=null;this.ready=true;this.conflict=null;this.persist();
    if(['ownerBonus2026','ownerBonus2026b'].some(key=>decoded.garage[key]&&!this.state.garage[key])){
      for(const key of ['ownerBonus2026','ownerBonus2026b'])this.state.garage[key]=this.state.garage[key]||decoded.garage[key];
      this.persist();try{this.onChange(this.current())}catch{}
    }
    const dirty=!sameGarage(this.state.garage,decoded.garage);
    this.setStatus(dirty?'pending':'synced');
    if(dirty)this.schedule(3500);
    return !dirty
  }
  async push(observed,desired){
    // CloudStorage does not provide atomic CAS; repeat the check immediately
    // before setItem and then verify exact operation ID+contents after writing.
    const again=await this.readCloud();if(!this.active()||!this.canSync())return false;
    if(again.raw!==observed.raw)return this.markConflict(again);
    const current=normalizeGarage(desired);
    const old=observed.decoded?.garage;
    for(const key of ['ownerBonus2026','ownerBonus2026b'])current[key]=Boolean(current[key]||old?.[key]||this.state.garage[key]);
    const raw=encodeGarage(current,(observed.decoded?.rev||0)+1,token());
    this.state.draft={raw,expected:observed.raw};this.persist();
    await this.cloud.set(raw);
    if(!this.active())return false;
    const verified=await this.readCloud();if(!this.active())return false;
    if(verified.raw!==raw)return this.markConflict(verified);
    return this.acknowledge(raw,verified.decoded)
  }
  async reconcile(observed){
    if(!this.active())return false;
    const {raw,decoded}=observed,base=this.state.base?decodeGarage(this.state.base):null,local=this.state.garage;
    this.ready=true;
    // Recover the acknowledgement even after an interrupted setItem/getItem.
    if(this.state.draft?.raw===raw&&decoded)return this.acknowledge(raw,decoded);
    if(this.conflict){
      if(decoded&&sameGarage(local,decoded.garage)){this.adopted(raw,decoded.garage);return true}
      return this.markConflict(observed)
    }
    if(!decoded){
      if(base)return this.markConflict(observed); // unexpected cloud deletion; no silent reset
      if(!emptyGarage(local))return this.push(observed,local);
      this.state.draft=null;this.persist();this.setStatus('synced');return true
    }
    if(sameGarage(local,decoded.garage)){this.adopted(raw,decoded.garage);return true}
    if(!base){
      if(emptyGarage(local)){this.adopted(raw,decoded.garage);return true}
      return this.markConflict(observed);  // two pre-cloud saves; one explicit choice
    }
    if(raw===this.state.base)return this.push(observed,local);
    const dirty=!sameGarage(local,base.garage);
    // Same revision with different contents may be concurrent writes: even a
    // locally-clean copy needs a user choice, never a silent replacement.
    if(dirty||decoded.rev<=base.rev)return this.markConflict(observed);
    this.backup();this.adopted(raw,decoded.garage);return true
  }
  async flush(){
    if(!this.active()||!this.account||!this.cloud)return false;
    if(this.inflight)return this.inflight;
    if(this.timer){clearTimeout(this.timer);this.timer=0}
    if(!this.online()){this.setStatus('offline');this.schedule(this.retry);return false}
    if(!this.canSync()){this.schedule(3000);return false}
    this.inflight=(async()=>{
      try{
        if(!this.ready&&!this.conflict)this.setStatus('loading');
        const observed=await this.readCloud();if(!this.active()||!this.canSync())return false;
        const result=await this.reconcile(observed);
        this.retry=15000;return result
      }catch{if(this.active()){this.setStatus(this.conflict?'conflict':'offline');this.retry=Math.min(120000,this.retry*2);this.schedule(this.retry)}return false}
    })();
    try{return await this.inflight}finally{this.inflight=null;if(!this.timer&&this.active())this.schedule(45000)}
  }
  async resolve(selection){
    if(!this.active()||!this.conflict||!this.cloud||!['cloud','device'].includes(selection)||!this.online()||!this.canSync())return false;
    if(this.inflight)await this.inflight;
    if(!this.active()||!this.conflict)return false;
    const expected=this.conflict.raw;
    this.inflight=(async()=>{
      try{
        const observed=await this.readCloud();if(!this.active())return false;
        if(observed.raw!==expected)return this.markConflict(observed);
        this.backup();
        if(selection==='cloud'){
          const chosen=normalizeGarage(observed.decoded?.garage);
          // Never restore a consumed bonus code, even if choosing older cloud
          // credits. Choose one entire balance, not an arithmetic merge.
          for(const key of ['ownerBonus2026','ownerBonus2026b'])chosen[key]=Boolean(chosen[key]||this.state.garage[key]);
          if(observed.decoded&&sameGarage(chosen,observed.decoded.garage)){
            this.adopted(observed.raw,chosen);return true
          }
          if(!observed.decoded&&emptyGarage(chosen)){
            this.state.base=null;this.adopted('',chosen);return true
          }
          this.state.garage=chosen;this.persist();try{this.onChange(this.current())}catch{}
          return await this.push(observed,chosen)
        }
        return await this.push(observed,this.current())
      }catch{this.setStatus('conflict');return false}
    })();
    try{return await this.inflight}finally{this.inflight=null;if(!this.timer&&this.active())this.schedule(45000)}
  }
  resume(){this.closed=false;this.schedule(100,true)}
  close(){this.closed=true;if(this.timer)clearTimeout(this.timer);this.timer=0}
}
