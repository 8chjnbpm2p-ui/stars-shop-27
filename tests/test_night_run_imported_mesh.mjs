import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {importedCarManifest} from '../game/night-run/imported-car-manifest.js';
import {approvedAsset,decodeImportedMesh,importedBudgets,importedLOD,importedMeshStatus,preloadImportedVehicle,importedPreviewAsset} from '../game/night-run/imported-vehicle.js';
const pack=(values,type)=>{
  const b=Buffer.alloc(values.length*(type==='h'?2:1));
  for(let i=0;i<values.length;i++)if(type==='h')b.writeInt16LE(values[i],i*2);else if(type==='b')b.writeInt8(values[i],i);else b.writeUInt8(values[i],i);
  return b.toString('base64');
};
// Synthetic bounds/role fixture, not a production mesh. Four-metre length,
// two-metre width, ground at y=0, vertex normals and UVs preserved.
const group={role:'coat',wheel:false,triangles:2,
  position:pack([-1000,0,-2000,1000,0,-2000,0,1400,2000,-1000,0,-2000,0,1400,2000,1000,0,-2000],'h'),
  normal:pack(Array.from({length:18},(_,i)=>i%3===1?127:0),'b'),
  color:pack(Array(18).fill(255),'B'),uv:pack(Array(12).fill(0),'h')};
const payload={format:1,id:'fixture',lod:0,units:'m',orientation:'x-right-y-up-z-tail',groups:[group]};
const decoded=decodeImportedMesh(payload,'fixture',0);
assert.equal(decoded.triangles,2);assert.deepEqual(decoded.bounds.min,[-1,0,-2]);assert(Math.abs(decoded.bounds.max[1]-1.4)<.0001);
assert.equal(decoded.groups[0].normal[1],1);assert.equal(decoded.groups[0].color[0],1);
assert.throws(()=>decodeImportedMesh({...payload,id:'bad'},'fixture',0));
assert.throws(()=>decodeImportedMesh({...payload,orientation:'unknown'},'fixture',0));
assert.throws(()=>decodeImportedMesh({...payload,groups:[{...group,role:'unknown'}]},'fixture',0));
assert.throws(()=>decodeImportedMesh({...payload,groups:[{...group,triangles:importedBudgets[0]+1}]},'fixture',0));
assert.throws(()=>decodeImportedMesh({...payload,groups:[{...group,normal:pack(Array(18).fill(0),'b')}]},'fixture',0));
assert.throws(()=>decodeImportedMesh({...payload,groups:[{...group,role:'trim'}]},'fixture',0));
const meta={author:'Test artist',license:'CC-BY-4.0',source:'https://example.test/fixture',attribution:'Synthetic fixture',lods:{0:'assets/imported/fixture/lod0.nrmesh.json'}};
assert.equal(approvedAsset('fixture',0,{fixture:meta}),meta.lods[0]);
assert.equal(approvedAsset('fixture',0,{fixture:{...meta,license:'Unknown'}}),null);
assert.equal(approvedAsset('fixture',0,{fixture:{...meta,lods:{0:'https://example.test/model'}}}),null);
assert.equal(approvedAsset('fixture',0,{fixture:{...meta,lods:{0:'../bad.json'}}}),null);
assert.equal(importedLOD({lite:true,showroom:true}),0);
assert.equal(importedLOD({driving:true,showroom:true}),1);
assert.equal(importedLOD({showroom:true}),2);
assert.equal(importedMeshStatus('fixture',0),'procedural');assert.equal(await preloadImportedVehicle('fixture',0),false);
console.log('PASS licensed path checks, synthetic packed geometry, dimensions, materials, LOD budgets and fallback');

for(const id of Object.keys(importedCarManifest)){
 for(let lod=0;lod<3;lod++){
   const path=approvedAsset(id,lod);assert(path);
   let payload=fs.readFileSync(new URL('../game/night-run/'+path,import.meta.url));
   if(path.endsWith('.gz'))payload=gunzipSync(payload);
   assert(payload.length<=9000000);
   assert(decodeImportedMesh(JSON.parse(payload),id,lod).triangles<=importedBudgets[lod]);
 }
 const preview=importedPreviewAsset(id);assert.equal(preview,'assets/imported/'+id+'/preview.webp');
 const file=new URL('../game/night-run/'+preview,import.meta.url);const b=fs.readFileSync(file);
 assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.toString('ascii',8,12),'WEBP');
}
assert.equal(importedPreviewAsset('fixture'),null);
console.log('PASS all raw/gzip LOD packages and same-car static WebP thumbnail for each installed imported car');
