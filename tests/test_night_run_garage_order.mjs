import assert from 'node:assert/strict';
import {cars} from '../game/night-run/car-catalog.js';
import {orderGarageCars,performanceProfiles} from '../game/night-run/performance.js';
const original=cars.map(c=>c.id),ordered=orderGarageCars(cars);
assert.equal(ordered.length,42);assert.equal(new Set(ordered.map(c=>c.id)).size,42);
assert.equal(ordered[0].id,'matiz');assert.equal(ordered.at(-1).id,'jesko');
assert.deepEqual(cars.map(c=>c.id),original);
const score=c=>performanceProfiles[c.id][0]+7*(18-performanceProfiles[c.id][1]);
for(let i=1;i<ordered.length;i++){assert(ordered[i-1].tier<=ordered[i].tier);if(ordered[i-1].tier===ordered[i].tier)assert(score(ordered[i-1])<=score(ordered[i]));}
console.log('PASS 42 cars sorted by tier and power without altering saved IDs');
