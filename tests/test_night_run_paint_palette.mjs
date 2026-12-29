import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {paintPalette,paintLevels,paintColors,maxPaint,paintColorFor,factoryDuplicate,visiblePaintLevels,legacyRelayPaint} from '../game/night-run/paint-palette.js';
import {cars,getCar} from '../game/night-run/car-catalog.js';
import {getPart,partCost,normalizeTuning,tuningVisuals,serviceMultiplier} from '../game/night-run/tuning.js';
import {applyPaint,ownedPaints,paintCost,progressiveTuning} from '../game/night-run/garage-style.js';
import {normalizeGarage,encodeGarage,decodeGarage,sameGarage} from '../game/night-run/garage-sync.js';
import {finishLevels,finishKey} from '../game/night-run/coachwork.js';
import {collectionCar} from '../game/night-run/collection.js';
assert.equal(paintPalette.length,24);
assert.deepEqual(paintColors.slice(0,6),[null,0xe9eff2,0x174eca,0xc41324,0x007257,0x21222b]);
assert.equal(new Set(paintColors).size,paintPalette.length);
assert.equal(paintColorFor('#e0e8ef',0),'#e0e8ef');
assert.equal(factoryDuplicate(getCar('jesko').color,1),true);
assert.equal(factoryDuplicate(getCar('mustang').color,11),true);
assert.equal(factoryDuplicate(getCar('vortex').color,10),true);
assert(!visiblePaintLevels(getCar('jesko').color,[0],0).includes(1));
assert(visiblePaintLevels(getCar('jesko').color,[0],0).includes(6));
assert(!visiblePaintLevels(getCar('mustang').color,[0],0).includes(11));
assert(!visiblePaintLevels(getCar('jesko').color,[0,1],0).includes(1),'hide an already purchased duplicate without revoking ownership');
assert(!visiblePaintLevels(getCar('mustang').color,[0],11).includes(11),'factory tile represents an equivalent installed paint');
for(const car of cars)assert(visiblePaintLevels(car.color,[0],0).length>=16);
let parts=progressiveTuning(),colors=[0],balance=100000;
const price=partCost('paint',maxPaint,'jesko');
assert.equal(price,Math.round(getPart('paint',maxPaint).cost*serviceMultiplier('jesko')/5)*5);
assert(partCost('paint',6,'jesko')>partCost('paint',6,'matiz'));
const purchase=applyPaint(parts,colors,maxPaint,balance,'jesko');
assert(purchase.ok);assert.equal(purchase.charged,price);assert.equal(purchase.credits,balance-price);
assert.deepEqual(purchase.owned,[0,maxPaint]);assert.equal(purchase.tuning.installed.paint,maxPaint);
assert.equal(tuningVisuals(purchase.tuning).paint,maxPaint);
let migrated=normalizeTuning(JSON.parse(JSON.stringify(purchase.tuning)));
assert.equal(migrated.installed.paint,maxPaint);assert.equal(ownedPaints(purchase.owned,migrated).length,2);
const switchBack=applyPaint(migrated,purchase.owned,0,purchase.credits,'jesko');
assert(switchBack.ok);assert.equal(switchBack.charged,0);
const reapply=applyPaint(switchBack.tuning,switchBack.owned,maxPaint,switchBack.credits,'jesko');
assert(reapply.ok);assert.equal(reapply.charged,0);
assert.equal(paintCost(reapply.owned,maxPaint,'jesko'),0);
assert.equal(paintCost(reapply.owned,maxPaint+1,'jesko'),null);
assert.equal(finishLevels({paint:maxPaint}).paint,maxPaint);
assert.equal(finishLevels({paint:maxPaint+1}).paint,0);
assert.notEqual(finishKey({paint:2}),finishKey({paint:12}));
for(const id of paintLevels){const compatible=legacyRelayPaint('#ffbe08',id);assert(Number.isInteger(compatible)&&compatible>=0&&compatible<=5);if(id<=5)assert.equal(compatible,id)}
// Previous cloud format reads with both promo markers and paid legacy shade.
const old=JSON.stringify([1,9,'legacy_paint_0001',123,'jesko',3,[['vortex','0000000000',1,0],['jesko','4000000000',37,5]]]);
const state=decodeGarage(old).garage;
assert.equal(state.ownerBonus2026,true);assert.equal(state.ownerBonus2026b,true);
assert.deepEqual(state.paints.jesko,[0,2,5]);assert.equal(state.parts.jesko.installed.paint,5);
assert.equal(JSON.parse(encodeGarage(state,10,'old_record_00001'))[0],1);
const updated=normalizeGarage({...state,parts:{...state.parts,jesko:reapply.tuning},paints:{...state.paints,jesko:reapply.owned}});
const extended=encodeGarage(updated,11,'new_record_00001');
assert.equal(JSON.parse(extended)[0],2);assert(sameGarage(decodeGarage(extended).garage,updated));
assert.throws(()=>decodeGarage(extended.replace('[2,','[1,')),'legacy format must reject an expanded mask');
const maximum=normalizeGarage({credits:1e9,owned:cars.map(c=>c.id),ownerBonus2026:true,ownerBonus2026b:true,
  paints:Object.fromEntries(cars.map(c=>[c.id,paintLevels])),
  parts:Object.fromEntries(cars.map(c=>[c.id,{unlocked:{paint:maxPaint},installed:{paint:maxPaint}}]))
});
const largest=encodeGarage(maximum,100,'all_colors_0001');
assert(largest.length<4096);assert(sameGarage(maximum,decodeGarage(largest).garage));
// Distinct actual vertex colors on the shared meshes used for garage,
// WebGL race and software race LODs; not just new swatch labels.
for(const lod of [0,1,2]){
  const signatures=new Set();
  for(const paint of paintLevels){
    const meshes=collectionCar(getCar('jesko'),{bodykit:0,spoiler:0,wheels:0,paint,tint:0,interior:0},lod);
    const coat=meshes.find(m=>m.key==='coat');
    const hash=createHash('sha256').update(coat.geo.attributes.color.array).digest('hex');
    signatures.add(hash);
    for(const {geo} of meshes)geo.dispose()
  }
  assert.equal(signatures.size,paintPalette.length,'real paint varies at LOD '+lod)
}
console.log('PASS',paintPalette.length,'finishes, factory dedup, independent ownership, car-based pricing, cloud v1/v2 + both promo flags, max payload',largest.length,'chars, actual mesh colors at all LODs, legacy relay compatibility');
