import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const source=readFileSync(new URL('../game2/game.html',import.meta.url),'utf8');
const start=source.indexOf(' function mobRadius('),end=source.indexOf(' function mobFloor(',start);
assert.ok(start>=0&&end>start);
let axis='x',doorOpen=true;
const residentCell=(x,y,z)=>x===0&&z===0&&(y===1||y===2)?'door_'+axis+'_'+(y===1?'bottom':'top')+(doorOpen?'_open':''):null;
const hit=vm.runInNewContext(source.slice(start,end)+'\nmobHitsBlocks',{residentCell,worldMinY:-64,worldMaxY:64,blockCollisionBoxes(x,y,z){return residentCell(x,y,z)&&!doorOpen?[{center:{x,y,z},extent:{x:axis==='x'?.0875:.5,y:.5,z:axis==='z'?.0875:.5}}]:[]}});
const zombie={type:'zombie',radius:.42,hostile:true},spider={type:'spider',radius:.72,hostile:true},villager={type:'villager',radius:.42,resident:true};
for(axis of ['x','z'])for(doorOpen of [true,false]){
 assert.equal(hit(zombie,0,.5,0),true,'center blocked');
 assert.equal(hit(zombie,.91,.5,.91),true,'corner overlap blocked');
 assert.equal(hit(spider,1.215,.5,0),true,'wide hostile stops at edge');
 assert.equal(hit(zombie,.93,.5,.93),false,'adjacent air stays usable');
 assert.equal(hit(zombie,0,2.5,0),false,'can walk on a ledge above a doorway');
 assert.equal(hit(villager,0,.5,0),!doorOpen,'villager uses real door shape only');
}
console.log('Hostile door collision passed in both orientations and states.');

