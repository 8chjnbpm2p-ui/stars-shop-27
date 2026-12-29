import assert from 'node:assert/strict';
import {Race,routes} from '../game/night-run/sim.js';
import {cars} from '../game/night-run/car-catalog.js';
import {tuningStats} from '../game/night-run/tuning.js';
import {drivingPerformance,performanceProfiles} from '../game/night-run/performance.js';
assert.equal(Object.keys(performanceProfiles).length,42);
for(const car of cars)for(const route of routes){
 const stats=tuningStats(car.id),p=drivingPerformance(car.id,stats,route);
 assert(p.cruise>0 && p.boosted>=p.cruise && p.boosted<=Math.min(95,route.reach*1.18+24*Math.sqrt(1.25))+1e-8);
 assert(p.accel>0 && p.zeroTo100>0);
}
function sample(id){
 const r=new Race(0,{carId:id,stats:tuningStats(id),condition:'day'});
 r.speed=0;r.gear=1;r.shiftTime=0;
 let elapsed=0;while(r.speed<100/3.6&&elapsed<30){r.drive(1/90,{gas:true,axis:0},false); elapsed+=1/90;}
 const zero=elapsed;for(let i=0;i<6000;i++)r.drive(1/90,{gas:true,axis:0},false);
 return {zero:Math.round(zero*10)/10,top:Math.round(r.speed*3.6)}
}
const weak=sample('matiz'),strong=sample('jesko');console.log({weak,strong});
assert(weak.zero>strong.zero*3);assert(strong.top-weak.top>95);
console.log('PASS all 42 profiles, all route validation caps, actual acceleration and speed spread');
