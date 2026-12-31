// node game/night-run/checks/axles.mjs
// Validate the in-race transforms, including the steering angle on the front
// wheels. The renderer must leave the authored vertex buffers untouched.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as T from '../../../game2/three.module.js';
import {Metro} from '../webgl.js';
import {cars} from '../car-catalog.js';
import {importedCarManifest} from '../imported-car-manifest.js';
import {approvedAsset,decodeImportedMesh} from '../imported-vehicle.js';
import {splitRollingGroups} from '../wheel-motion.js';

const ids=cars.map(c=>c.id);
assert.deepEqual(Object.keys(importedCarManifest).sort(),[...ids].sort());
let checked=0;
for(const id of ids)for(const lod of [0,1]){
  const file=approvedAsset(id,lod);
  let bytes=readFileSync(new URL('../'+file,import.meta.url));
  if(file.endsWith('.gz'))bytes=gunzipSync(bytes);
  const asset=decodeImportedMesh(JSON.parse(bytes),id,lod);
  const group=new T.Group(),pivots=new Map();
  for(const part of splitRollingGroups(id,asset.groups)){
    const w=part.wheel;
    if(!w)continue;
    const mesh=new T.Mesh();
    mesh.geometry.setAttribute('position',new T.BufferAttribute(part.position,3));
    mesh.userData={wheel:w,original:part.position.slice()};
    group.add(mesh);
    const key=w.side+':'+w.z;
    let box=pivots.get(key);
    if(!box){box=new T.Box3();pivots.set(key,box)}
    box.union(new T.Box3().setFromBufferAttribute(mesh.geometry.attributes.position));
  }
  assert.equal(pivots.size,4,id);
  for(const steer of [-.34,0,.26]){
    const state={wheelTravel:3.1,cornerTravel:.43,rearSlip:2.2,steer};
    Metro.prototype.rollWheels(group,327.25,state);
    for(const mesh of group.children){
      const w=mesh.userData.wheel;
      const x=pivots.get(w.side+':'+w.z).getCenter(new T.Vector3()).x;
      const centre=new T.Vector3(x,w.y,w.z);
      mesh.updateMatrix();
      const drift=centre.clone().applyMatrix4(mesh.matrix).distanceTo(centre);
      assert(drift<1e-6,id+' wheel moved '+drift+' m');
      assert.equal(mesh.rotation.y!==0,w.z<0&&steer!==0);
      assert(Number.isFinite(mesh.rotation.x)&&mesh.rotation.x!==0);
      assert.deepEqual(mesh.geometry.attributes.position.array,mesh.userData.original);
    }
  }
  for(const mesh of group.children){mesh.geometry.dispose();mesh.material.dispose()}
  checked++;
}
console.log('PASS',ids.length,'cars,',checked,'race LODs, four fixed hubs, front steering, unmodified vertices');
