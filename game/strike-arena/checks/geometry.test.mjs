import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('GLB geometry, budgets, bind pivots and vertex indices',()=>{
  const counts=[];
  for(const key of ['pulsar','vortex','zenith','spark','pilot','pilot-far','glove-l','glove-r']){
    const data=readFileSync('assets/'+key+'.glb');
    assert.equal(data.toString('ascii',0,4),'glTF');
    assert.equal(data.readUInt32LE(8),data.length);
    const n=data.readUInt32LE(12),doc=JSON.parse(data.toString('utf8',20,20+n));
    assert.equal(doc.asset.version,'2.0');assert.equal(doc.buffers[0].byteLength,data.length-28-n);
    const start=28+n;
    const get=(i,type)=>new type(data.buffer,data.byteOffset+start+doc.bufferViews[i].byteOffset,doc.bufferViews[i].byteLength/type.BYTES_PER_ELEMENT);
    const xyz=get(0,Float32Array),norm=get(1,Float32Array),part=get(4,Float32Array),idx=get(5,Uint16Array);
    assert.ok(xyz.every(Number.isFinite));assert.equal(xyz.length,norm.length);assert.equal(idx.length%3,0);
    assert.ok(idx.every(v=>v<xyz.length/3));assert.ok(part.every(i=>Number.isInteger(i)&&i>=0&&i<14));
    assert.ok(idx.length/3<(key==='pilot-far'?2500:7500));
    counts.push(idx.length);
    for(let i=0;i<norm.length;i+=3)assert.ok(Math.abs(Math.hypot(norm[i],norm[i+1],norm[i+2])-1)<.003,key+' normal '+i);
    if(key.startsWith('pilot'))assert.equal(new Set(part).size,14);
  }
  assert.equal(new Set(counts.slice(0,4)).size,4);
});
