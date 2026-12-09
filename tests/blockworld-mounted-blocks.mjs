import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(process.argv[2] || new URL('../game2/game.html',import.meta.url),'utf8');
const start=html.indexOf("const attachedFaces="),end=html.indexOf("function specialGeometry",start);
const context=vm.createContext({liquidKind:t=>String(t).startsWith('water')||String(t).includes('lava'),bedType:t=>String(t).startsWith('bed'),chestType:t=>String(t).startsWith('chest'),stairType:t=>String(t).includes('stairs'),trapdoorType:t=>String(t).startsWith('trapdoor'), blockDirections:{px:[1,0],nx:[-1,0],pz:[0,1],nz:[0,-1]}});
vm.runInContext(html.slice(start,end),context);
for(const [x,z,face] of [[1,0,'px'],[-1,0,'nx'],[0,1,'pz'],[0,-1,'nz']]){
 const type='torch_'+face, a=context.specialBoxes(type),post=a[0],flame=a[1];
 assert.equal(context.torchPlacement({x,y:0,z},'planks'),type);
 assert.deepEqual(Array.from(context.torchAttachment(type),v=>v||0),[-x||0,0,-z||0]);
 assert.ok(post[3]*x+post[5]*z<-.32);
 assert.ok(flame[3]*x+flame[5]*z>post[3]*x+post[5]*z);
 const anvil=context.specialBoxes('anvil_'+face);
 assert.equal(anvil[3][x?0:2],.96);
 assert.ok(anvil[4][3]*x+anvil[4][5]*z>.4);
}
assert.equal(context.torchPlacement({x:0,y:1,z:0},'stone'),'torch');
assert.equal(context.torchPlacement({x:0,y:-1,z:0},'planks'),null);
assert.equal(context.torchPlacement({x:0,y:1,z:0},'water_source'),null);
assert.equal(context.torchPlacement({x:1,y:0,z:0},'fence_z'),null);
assert.equal(context.torchPlacement({x:1,y:0,z:0},'torch_pz'),null);
assert.equal(context.specialBoxes('anvil')[3][0],.96);
assert.equal(context.specialBoxes('torch')[0][4]-context.specialBoxes('torch')[0][1]/2,-.5);
console.log('Block World mounted torches and anvil orientations regression checks passed');

