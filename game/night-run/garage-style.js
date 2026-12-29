/* Garage progression and paint are intentionally separate.
 * Existing saved upgrades/paint ownership are migrated without charging or revoking them.
 */
import {normalizeTuning,partCost,allSlots,slots} from './tuning.js?v=28';

// Values mirror the five paint finishes in collection.js.
export const paintColors=Object.freeze([null,0xe9eff2,0x174eca,0xc41324,0x007257,0x21222b]);
export const paintLevels=Object.freeze(paintColors.map((_,i)=>i));
const validPaint=n=>Number.isInteger(n)&&n>=0&&n<paintColors.length;
export function progressiveTuning(raw={},legacy){
  const tuning=normalizeTuning(raw,legacy);
  // Upgrades are now permanent progression, not a manual part selector.
  for(const slot of allSlots)if(slot!=='paint'&&tuning.unlocked[slot])
    tuning.installed[slot]=tuning.unlocked[slot];
  return tuning;
}
export function ownedPaints(raw,tuning={}){
  const state=normalizeTuning(tuning);
  // Legacy saves purchased paint in a chain and own every preceding color.
  const prior=Array.isArray(raw)?raw:paintLevels.slice(0,(state.unlocked.paint||0)+1);
  const owned=new Set([0,...prior.filter(validPaint)]);
  if(validPaint(state.installed.paint))owned.add(state.installed.paint);
  return [...owned].sort((a,b)=>a-b);
}
export function paintCost(collection,level,carId){
  if(!validPaint(level))return null;
  return collection.includes(level)?0:partCost('paint',level,carId);
}
export function applyPaint(tuning,collection,level,credits,carId){
  const state=progressiveTuning(tuning),owned=ownedPaints(collection,state);
  const balance=Number.isFinite(credits)?Math.max(0,Math.min(1e9,Math.floor(credits))):0;
  const cost=paintCost(owned,level,carId);
  const fail=reason=>({ok:false,reason,tuning:state,owned,credits:balance,charged:0});
  if(cost===null)return fail('invalid');
  if(cost>balance)return fail('credits');
  const updated=ownedPaints([...owned,level],state);
  if(updated.length>1){
    // The legacy integer is still available to rendering and online clients.
    // The explicit owned list controls which separate colors may be applied.
    state.unlocked.paint=Math.min(slots.paint.max,Math.max(...updated));
    state.installed.paint=level;
  }
  return {ok:true,tuning:state,owned:updated,credits:balance-cost,charged:cost};
}
