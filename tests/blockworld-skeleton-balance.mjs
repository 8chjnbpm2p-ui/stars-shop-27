import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const src=readFileSync(new URL('../game2/game.html',import.meta.url),'utf8');
const helpers=src.slice(src.indexOf('const SKELETON_SHOT='),src.indexOf('function tickMobs(dt){'));
const pose=src.slice(src.indexOf('function applyMobAttackPose('),src.indexOf('function nearestMobPlayer('));
const hit=src.slice(src.indexOf('function arrowHitPlayer('),src.indexOf('function tickProjectiles('));
class V{
 constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z})}
 clone(){return new V(this.x,this.y,this.z)}
 add(v){this.x+=v.x;this.y+=v.y;this.z+=v.z;return this}
 sub(v){return this.add(v.clone().multiplyScalar(-1))}
 multiplyScalar(n){this.x*=n;this.y*=n;this.z*=n;return this}
}
let clear=true;
const arrows=[],damages=[],packets=[];
const a=runInNewContext(helpers+pose+hit+';({tickSkeletonBow,cancelSkeletonDraw,applyMobAttackPose,arrowHitPlayer,SKELETON_SHOT})',{THREE:{Vector3:V},arrowLineClear:()=>clear,launchArrow:(...z)=>arrows.push(z),applyArrowDamage:(...z)=>damages.push(z),PLAYER_HEIGHT:1.8,normalizePunch:()=>0,gameMode:'survival',worldRole:()=>'host',worldLink:id=>id,onlineRole:'host',onlinePlayerId:null,onlineConnections:new Map(),onlineSend:(conn,packet)=>packets.push(packet),enchantedArrowDamage:()=>7});
const m={id:'m1',type:'skeleton',g:{position:new V()},arms:[{rotation:{x:0}},{rotation:{x:0}}]};
const p={x:6,y:0,z:0,dist:6},dodged={...p,z:1.7,dist:Math.hypot(6,1.7)};
assert.equal(a.tickSkeletonBow(m,{...p,dist:9},0),false);
assert.equal(a.tickSkeletonBow(m,p,10),true);
assert.ok(m.skeletonDraw);
a.applyMobAttackPose(m);
assert.ok(m.arms.every(x=>x.rotation.x<-1));
a.tickSkeletonBow(m,dodged,909);assert.equal(arrows.length,0);
a.tickSkeletonBow(m,dodged,910);assert.equal(arrows.length,1);
assert.ok(Math.abs(arrows[0][1].x-11)<1e-6);
assert.equal(arrows[0][1].z,0);
assert.equal(m.skeletonDraw,0);
a.tickSkeletonBow(m,p,4109);assert.equal(m.skeletonAim,null);
a.tickSkeletonBow(m,p,4110);assert.ok(m.skeletonAim);
clear=false;
a.tickSkeletonBow(m,p,4300);assert.equal(m.skeletonAim,null);
assert.equal(m.skeletonDraw,0);
clear=true;
a.tickSkeletonBow(m,p,4849);assert.equal(m.skeletonAim,null);
a.tickSkeletonBow(m,p,4850);a.cancelSkeletonDraw(m,4900);
a.tickSkeletonBow(m,p,5100);assert.equal(m.skeletonAim,null);
const projectile=(kind)=>({kind,owner:'m1',v:new V(1)});
assert.equal(a.arrowHitPlayer(projectile('mob'),new V(), 'local',new V()),true);
assert.equal(damages[0][0],2);
assert.equal(a.arrowHitPlayer(projectile('player'),new V(), 'local',new V()),true);
assert.equal(damages[1][0],7);
assert.equal(a.arrowHitPlayer(projectile('mob'),new V(), 'guest',new V()),true);
assert.equal(packets[0].damage,2);
console.log('Skeleton: range, telegraph, dodge, rate, occlusion and interruption, host/local/PvP damage verified.');
