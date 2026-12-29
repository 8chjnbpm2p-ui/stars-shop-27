import assert from 'node:assert/strict';
import {normalizeTuning, tuningVisuals, installPart, purchasePart, getPart, slots, accessoryKeys, allSlots} from '../game/night-run/tuning.js';
import {finishLevels,finishKey} from '../game/night-run/coachwork.js';
import {vehicle} from '../game/night-run/race-model.js';
assert.equal(allSlots.length,11);
const old={speed:4,accel:2,armor:5,nitro:3,grip:1};
let state=normalizeTuning(old),credits=18000;
const saved=structuredClone(state);
for(const key of accessoryKeys){
  assert.equal(installPart(state,key,1).reason,'locked');
  assert.equal(purchasePart(state,key,1,0).reason,'credits');
  assert.equal(purchasePart(state,key,2,credits).reason,'sequence');
  for(let level=1;level<=slots[key].max;level++){
    const bought=purchasePart(state,key,level,credits);
    assert(bought.ok);assert.equal(bought.credits,credits-getPart(key,level).cost);
    state=normalizeTuning(JSON.parse(JSON.stringify(bought.tuning)));credits=bought.credits;
    const installed=installPart(state,key,0);assert(installed.ok);
    const again=purchasePart(installed.tuning,key,level,credits);
    assert(again.ok);assert.equal(again.charged,0);
    assert.equal(tuningVisuals(state)[key],level);
    assert.deepEqual(again.tuning,state);
  }
  assert.equal(getPart(key,slots[key].max+1),null);
}
for(const key of Object.keys(saved.unlocked)){
  assert.equal(saved.unlocked[key],state.unlocked[key]);assert.equal(saved.installed[key],state.installed[key]);
}
const v=tuningVisuals(state);
assert.equal(finishLevels(v).brakes,5);assert.notEqual(finishKey(v),finishKey({}));
for(const key of ['paint','interior','tint','brakes','spoiler','wheels']){
  const a=vehicle('mx5',{showroom:true}),b=vehicle('mx5',{[key]:1,showroom:true});
  const different=a.some(({geo,key:k})=>{
    const g=b.find(x=>x.key===k)?.geo;
    return !g||['position','color'].some(attr=>geo.attributes[attr].count!==g.attributes[attr].count||
      geo.attributes[attr].array.some((x,i)=>x!==g.attributes[attr].array[i]));
  });
  assert(different,key);for(const {geo} of [...a,...b])geo.dispose();
}
console.log('PASS 11 slots, earned-credit inventory, stock restoration, six independent vehicle changes');
