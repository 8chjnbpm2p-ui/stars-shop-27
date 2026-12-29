import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Data URL imports make this test independent of package.json module settings.
const data=src=>'data:text/javascript;base64,'+Buffer.from(src).toString('base64');
const catalogSrc=readFileSync(new URL('../game/night-run/car-catalog.js',import.meta.url),'utf8');
const catalogURL=data(catalogSrc);
const paletteURL=data(readFileSync(new URL('../game/night-run/paint-palette.js',import.meta.url),'utf8'));
const tuningSrc=readFileSync(new URL('../game/night-run/tuning.js',import.meta.url),'utf8')
  .replace(/\.\/car-catalog\.js\?v=\d+/,catalogURL).replace(/\.\/paint-palette\.js\?v=\d+/,paletteURL);
const {cars,statsFor,upgradeCost}=await import(catalogURL);
const {slots,parts,slotKeys,weights,normalizeTuning,getPart,partCost,tuningStats,tuningVisuals,purchasePart,installPart}=await import(data(tuningSrc));

const match={engine:'speed',transmission:'accel',suspension:'grip',tires:'nitro',bodyKit:'armor'};
const legacy={speed:5,accel:3,grip:2,nitro:4,armor:1};
const expected={engine:5,transmission:3,suspension:2,tires:4,bodyKit:1};
assert.deepEqual(normalizeTuning({},legacy),{unlocked:expected,installed:expected});
assert.deepEqual(normalizeTuning(legacy),{unlocked:expected,installed:expected});

// Previous purchases cannot be lost and explicit unequipped parts stay off.
const mixed=normalizeTuning({unlocked:{engine:3},installed:{engine:1}},legacy);
assert.equal(mixed.unlocked.engine,5);
assert.equal(mixed.installed.engine,1);
assert.deepEqual(normalizeTuning(mixed,legacy),mixed);

const corrupt=normalizeTuning({unlocked:{engine:99,transmission:-20,suspension:'bad',tires:'4'},installed:{engine:-1,transmission:4,suspension:5,tires:9,bodyKit:7}});
assert.deepEqual(corrupt.unlocked,{engine:5,transmission:0,suspension:0,tires:4,bodyKit:0});
assert.deepEqual(corrupt.installed,{engine:0,transmission:0,suspension:0,tires:4,bodyKit:0});
assert.deepEqual(normalizeTuning(null),normalizeTuning({}));
assert.equal(getPart('__proto__',1),null);
assert.equal(partCost('engine',6),null);
assert.equal(partCost('engine',1.8),null);

let tuning=normalizeTuning({}),credits=100000;
for(const slot of slotKeys){
  assert.equal(slots[slot].parts,parts[slot]);assert.equal(parts[slot].length,6);
  assert.equal(partCost(slot,0),0);
  for(let n=1;n<=5;n++){
    const p=getPart(slot,n),old=getPart(slot,n-1),cost=upgradeCost(match[slot],n-1);
    assert.equal(p.level,n);assert.equal(p.name.length,2);
    assert.equal(partCost(slot,n),cost);assert.equal(p.cost,cost);
    assert(p.modifiers[match[slot]]>old.modifiers[match[slot]]);
    assert(Object.values(p.visual).every(v=>Number.isInteger(v)&&v>=0&&v<=3));
    const bought=purchasePart(tuning,slot,n,credits);
    assert(bought.ok);assert.equal(bought.charged,cost);assert.equal(bought.credits,credits-cost);
    assert.equal(bought.tuning.unlocked[slot],n);assert.equal(bought.tuning.installed[slot],n);
    assert.equal(tuning.unlocked[slot],n-1); // pure; source unmodified
    tuning=bought.tuning;credits=bought.credits;
    const duplicate=purchasePart(tuning,slot,n,credits);
    assert(duplicate.ok);assert.equal(duplicate.charged,0);assert.equal(duplicate.credits,credits);
    assert.deepEqual(duplicate.tuning,tuning);
  }
  assert.equal(tuning.unlocked[slot],5);
}
assert.equal(purchasePart({},'engine',2,10000).reason,'sequence');
assert.equal(purchasePart({},'engine',1,0).reason,'credits');
assert.equal(purchasePart({},'engine',1,-1000).credits,0);
assert.equal(installPart({},'engine',1).reason,'locked');
assert.equal(purchasePart({},'not-real',1,1000).reason,'invalid');

for(const car of cars){
  const stock=tuningStats(car.id,{}),base=statsFor(car.id,{});
  for(const key of Object.keys(base))assert.equal(stock[key],base[key]);
  assert.equal(stock.weight,weights[car.id]);
  const full=tuningStats(car.id,tuning);
  for(const key of Object.keys(base))assert(full[key]>=.90&&full[key]<=(key==='speed'?1.18:1.25));
  assert(Number.isInteger(full.weight));
  assert(full.weight!==stock.weight);
}
assert.deepEqual(tuningStats('unknown',{}),tuningStats('vortex',{}));

const engineOnly=normalizeTuning({unlocked:{engine:5},installed:{engine:5}});
const engine5=tuningStats('vortex',engineOnly),stock=tuningStats('vortex',{});
const raw=getPart('engine',5).modifiers;
assert.equal(engine5.speed,stock.speed+raw.speed);
assert.equal(engine5.weight,Math.round(stock.weight*(1+raw.weight)));
assert(engine5.accel<stock.accel+raw.accel); // added engine mass reduces acceleration bonus
assert(engine5.grip<stock.grip); // heavier chassis also affects handling
const engine1=installPart(engineOnly,'engine',1).tuning;
assert.equal(engine1.unlocked.engine,5);assert.equal(engine1.installed.engine,1);
assert.equal(tuningStats('vortex',engine1).speed,stock.speed+getPart('engine',1).modifiers.speed);
assert.equal(purchasePart(engineOnly,'engine',0,credits).charged,0);
const unequipped=installPart(engineOnly,'engine',0).tuning;
assert.deepEqual(tuningStats('vortex',unequipped),stock);
const free=purchasePart(unequipped,'engine',5,credits);
assert.equal(free.charged,0);assert.equal(free.credits,credits);assert.deepEqual(free.tuning,engineOnly);
assert.deepEqual(tuningVisuals(tuning),{bodykit:3,spoiler:3,wheels:3});
const low=installPart(installPart(tuning,'bodyKit',1).tuning,'tires',0).tuning;
assert.deepEqual(tuningVisuals(low),{bodykit:1,spoiler:0,wheels:0});
assert.deepEqual(tuningVisuals({}),{bodykit:0,spoiler:0,wheels:0});
console.log('PASS 5 slots × 5 levels, exact legacy migration/cost, weight impacts, part swapping, visual variants, validation and no duplicate charges');
