import assert from 'node:assert/strict';
import {cars} from '../game/night-run/car-catalog.js';
import {orderGarageCars,performanceProfiles,drivingPerformance} from '../game/night-run/performance.js';
import {routes} from '../game/night-run/sim.js';
import {tuningStats} from '../game/night-run/tuning.js';
const original=cars.map(c=>c.id),ordered=orderGarageCars(cars);
assert.equal(ordered.length,42);assert.equal(new Set(ordered.map(c=>c.id)).size,42);
assert.equal(ordered[0].id,'matiz');assert.equal(ordered.at(-1).id,'jesko');
assert.deepEqual(cars.map(c=>c.id),original);
for(let i=1;i<ordered.length;i++)assert(performanceProfiles[ordered[i-1].id][0]<=performanceProfiles[ordered[i].id][0]);
for(const route of routes){
 const stats=car=>tuningStats(car.id,car.id==='sf90'?{unlocked:{engine:5,transmission:5,tires:5},installed:{engine:5,transmission:5,tires:5}}:{});
 const list=orderGarageCars(cars,route,stats);
 const speeds=list.map(car=>Math.round(drivingPerformance(car.id,stats(car),route).boosted*3.6));
 assert.equal(new Set(list.map(c=>c.id)).size,42);assert(speeds.every((v,i)=>i===0||v>=speeds[i-1]));
}
assert.deepEqual(cars.map(c=>c.id),original);
console.log('PASS 42 cars sorted exactly by displayed maximum nitro speed even with tuning and all eight routes');
