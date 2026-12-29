import assert from 'node:assert/strict';
import {cars} from '../game/night-run/car-catalog.js';
import {partCost,purchasePart,serviceMultiplier} from '../game/night-run/tuning.js';
import {paintCost,applyPaint} from '../game/night-run/garage-style.js';
const ids=[...cars].sort((a,b)=>a.price-b.price).map(c=>c.id);
for(let i=1;i<ids.length;i++){
 assert(serviceMultiplier(ids[i])>=serviceMultiplier(ids[i-1]));
 assert(partCost('engine',1,ids[i])>=partCost('engine',1,ids[i-1]));
 assert(paintCost([0],2,ids[i])>=paintCost([0],2,ids[i-1]));
}
for(const id of ids){
 const e=partCost('engine',1,id),p=paintCost([0],2,id);
 const upgraded=purchasePart({},'engine',1,10000,id);
 assert.equal(upgraded.charged,e);assert.equal(upgraded.credits,10000-e);
 assert.equal(purchasePart({},'engine',1,e-1,id).ok,false);
 assert.equal(purchasePart(upgraded.tuning,'engine',1,upgraded.credits,id).charged,0);
 const paint=applyPaint(upgraded.tuning,[0],2,upgraded.credits,id);
 assert.equal(paint.charged,p);
 assert.equal(applyPaint(paint.tuning,paint.owned,2,paint.credits,id).charged,0);
}
assert(partCost('engine',1,'jesko')>partCost('engine',1,'matiz')*3);
console.log('PASS service cost by purchase price, all 42 cars, exact debit and already-owned free',
 {matiz:partCost('engine',1,'matiz'),jesko:partCost('engine',1,'jesko'),matizPaint:paintCost([0],2,'matiz'),jeskoPaint:paintCost([0],2,'jesko')});
