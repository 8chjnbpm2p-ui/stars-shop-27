import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const source=readFileSync(new URL('../game2/game.html',import.meta.url),'utf8');
const blockDirections={px:[1,0],nx:[-1,0],pz:[0,1],nz:[0,-1]};
const key=(x,y,z)=>x+','+y+','+z;
const blocks=new Map();
let inventory={ladder:5},supported=true,removed=0,dropped=0;
const context={blockDirections,blocks,key,PLAYER_RADIUS:.28,gameMode:'survival',inventory,
 isChunkLoadedAt:()=>true,solidBlockAt:()=>supported,specialBoxes:()=>null,
 toast:()=>{},saveInventory:()=>{},renderInventory:()=>{},playGameSound:()=>{},bumpAchievementCounter:()=>{},
 hasCoopPartner:()=>false,
 addBlock:(x,y,z,type,persist)=>blocks.set(key(x,y,z),{userData:{x,y,z,type},position:{x,y,z},persist}),
 removeBlock:r=>{const {x,y,z}=r.userData;blocks.delete(key(x,y,z));removed++},
 dropItem:(type,count)=>{assert.equal(type,'ladder');dropped+=count}
};
const extract=(a,b)=>{
 const i=source.indexOf(a),j=source.indexOf(b,i);
 assert.ok(i>=0&&j>i,[a,b]);return source.slice(i,j);
};
const {placeWallLadder,ladderBoxes,ladderContact,detachWallLadders}=vm.runInNewContext([
 extract('function ladderType(', 'function specialBoxes('),
 extract('function ladderSupportAt(', 'function placeBlock('),
 extract('function ladderContact(', 'function blockCollisionBoxes('),
 '({placeWallLadder,ladderBoxes,ladderContact,detachWallLadders})'
].join('\n'),context);
blocks.set(key(0,1,0),{userData:{type:'planks'}});
placeWallLadder(0,2,0,{x:0,y:1,z:0},{x:0,y:1,z:0});
assert.equal(inventory.ladder,5,'tops cannot support ladders');
for(const [dir,[dx,dz]] of Object.entries(blockDirections)){
 placeWallLadder(dx,1,dz,{x:dx,y:0,z:dz},{x:0,y:1,z:0});
 const type='ladder_'+dir;
 assert.equal(blocks.get(key(dx,1,dz)).userData.type,type,'face normal selects orientation');
 const pieces=ladderBoxes(type);
 assert.equal(pieces.length,6);
 assert.ok(pieces.every(p=>dx?Math.sign(p[3])===-dx:Math.sign(p[5])===-dz),'every rung and rail are on the wall side');
 const hit=ladderContact(dx*.81,.53,dz*.81);
 assert.equal(hit?.dx,dx);assert.equal(hit?.dz,dz);
 assert.equal(ladderContact(dx*1.4,.53,dz*1.4),null,'cannot climb from across the cell');
}
assert.equal(inventory.ladder,1,'valid placements consume one ladder');
supported=false;
assert.equal(ladderContact(.81,.53,0),null,'no climbing with no wall');
detachWallLadders(0,1,0);
assert.equal(removed,4);assert.equal(dropped,4);
assert.equal(blocks.size,1);
console.log('Wall ladder orientation, placement, climb contact and drop tests passed.');
