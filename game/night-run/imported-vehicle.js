// Same-origin loader for offline-converted, licensed meshes. No arbitrary
// remote GLB parsing, third-party network traffic, or browser mesh decimation.
import * as T from '../../game2/three.module.js';
import {splitRollingGroups} from './wheel-motion.js?v=53';
import {paintColorFor} from './paint-palette.js?v=53';
import {importedCarManifest} from './imported-car-manifest.js?v=53';
export const importedRoles=Object.freeze(['coat','glass','carbon','flat','rubber','alloy','trim','interior','lens','light']);
export const importedBudgets=Object.freeze([4500,18000,48000]);
const roleSet=new Set(importedRoles),cache=new Map(),pending=new Map(),failed=new Set();
const allowedLicenses=new Set(['CC0-1.0','CC-BY-4.0','CC-BY-3.0','OWNED']);
const key=(id,lod)=>id+':'+lod;
const validId=id=>typeof id==='string'&&/^[a-z0-9_-]{1,32}$/.test(id);
const validLod=lod=>Number.isInteger(lod)&&lod>=0&&lod<=2;
export function approvedAsset(id,lod,manifest=importedCarManifest){
  if(!validId(id)||!validLod(lod))return null;
  const entry=Object.prototype.hasOwnProperty.call(manifest,id)?manifest[id]:null;
  const path=entry?.lods?.[lod];
  if(!entry||!allowedLicenses.has(entry.license)||typeof entry.author!=='string'||!entry.author.trim()||
    typeof entry.source!=='string'||!(/^https:\/\//.test(entry.source)||entry.license==='OWNED'&&entry.source.startsWith('user-provided:'))||typeof entry.attribution!=='string'||!entry.attribution.trim())return null;
  // Relative, ASCII-only local path designated for the exact model and LOD.
  const expected='assets/imported/'+id+'/lod'+lod+'.nrmesh.json';
  if(path!==expected&&path!==expected+'.gz')return null;
  return path;
}
export function importedPreviewAsset(id){return approvedAsset(id,0)?'assets/imported/'+id+'/preview.webp':null;}
function bytes(value,count){
  if(typeof value!=='string'||value.length!==Math.ceil(count/3)*4||!/^[A-Za-z0-9+/]*={0,2}$/.test(value))throw Error('Invalid packed mesh buffer');
  const raw=atob(value);if(raw.length!==count)throw Error('Packed mesh buffer size mismatch');
  const out=new Uint8Array(count);for(let i=0;i<count;i++)out[i]=raw.charCodeAt(i);
  return out;
}
const srgb=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
function unpackSigned(value,count,scale){
  const a=bytes(value,count*2),v=new DataView(a.buffer),out=new Float32Array(count);
  for(let i=0;i<count;i++)out[i]=v.getInt16(i*2,true)/scale;
  return out;
}
export function decodeImportedMesh(payload,id,lod){
  if(payload?.format!==1||payload.id!==id||payload.lod!==lod||!validId(id)||!validLod(lod)||!Array.isArray(payload.groups)||payload.groups.length<1||payload.groups.length>24)throw Error('Invalid mesh package');
  if(payload.units!=='m'||payload.orientation!=='x-right-y-up-z-tail')throw Error('Wrong mesh coordinates');
  let total=0,hasCoat=false;
  const groups=payload.groups.map(group=>{
    const n=group.triangles,role=group.role;
    if(!roleSet.has(role)||!Number.isInteger(n)||n<1||typeof group.wheel!=='boolean'||(total+=n)>importedBudgets[lod])throw Error('Invalid mesh group or triangle budget');
    if(role==='coat')hasCoat=true;
    const position=unpackSigned(group.position,n*9,1000);
    if(position.some(v=>Math.abs(v)>8))throw Error('Mesh is not normalized to metres');
    const a=bytes(group.normal,n*9),normal=new Float32Array(a.length);
    for(let i=0;i<a.length;i+=3){
      const x=(a[i]>127?a[i]-256:a[i])/127,y=(a[i+1]>127?a[i+1]-256:a[i+1])/127,z=(a[i+2]>127?a[i+2]-256:a[i+2])/127;
      const len=Math.hypot(x,y,z);if(len<.12)throw Error('Invalid mesh normal');
      normal[i]=x/len;normal[i+1]=y/len;normal[i+2]=z/len;
    }
    const c=bytes(group.color,n*9),color=new Float32Array(c.length);
    for(let i=0;i<c.length;i++)color[i]=srgb(c[i]/255);
    const uv=unpackSigned(group.uv,n*6,4096);
    return {role,wheel:group.wheel,position,normal,color,uv,triangles:n};
  });
  if(!hasCoat)throw Error('Imported vehicle has no paint material');
  let mins=[Infinity,Infinity,Infinity],maxs=[-Infinity,-Infinity,-Infinity];
  for(const g of groups)for(let i=0;i<g.position.length;i++){
    const axis=i%3,v=g.position[i];mins[axis]=Math.min(mins[axis],v);maxs[axis]=Math.max(maxs[axis],v);
  }
  const [w,h,l]=maxs.map((v,i)=>v-mins[i]);
  if(w<.9||w>3.5||h<.65||h>3.2||l<2.6||l>6.8||Math.abs(mins[1])>.17||Math.abs((mins[0]+maxs[0])/2)>.2||Math.abs((mins[2]+maxs[2])/2)>.2)throw Error('Vehicle dimensions or ground origin rejected');
  return Object.freeze({groups,triangles:total,bounds:{min:mins,max:maxs}});
}
function retain(k,data){
  // Decoded arrays are immutable by convention; independent BufferGeometry
  // wrappers can release GPU resources while this bounded CPU cache remains.
  cache.delete(k);cache.set(k,data);
  // Bounded separate caches: don't retain every compact mesh on mobile.
  // The garage's static image is independent of decoded geometry.
  const compact=[...cache.keys()].filter(k=>k.endsWith(':0'));
  const high=[...cache.keys()].filter(k=>!k.endsWith(':0'));
  while(compact.length>12)cache.delete(compact.shift());
  while(high.length>6)cache.delete(high.shift());
}
export function importedMeshStatus(id,lod){
  const k=key(id,lod);
  return !approvedAsset(id,lod)?'procedural':cache.has(k)?'ready':pending.has(k)?'loading':failed.has(k)?'unavailable':'pending';
}
export const importedMeshReady=(id,lod)=>importedMeshStatus(id,lod)==='ready';
export function preloadImportedVehicle(id,lod){
  const path=approvedAsset(id,lod),k=key(id,lod);
  if(!path||failed.has(k))return Promise.resolve(false);
  if(cache.has(k)){retain(k,cache.get(k));return Promise.resolve(true)}
  if(pending.has(k))return pending.get(k);
  const promise=Promise.resolve().then(async()=>{
    try{
      const url=new URL(path,import.meta.url);const version=new URL(import.meta.url).searchParams.get('v');if(version)url.searchParams.set('v',version);
      const r=await fetch(url,{credentials:'same-origin',redirect:'error'});
      if(!r.ok)throw Error('Mesh not available');
      const length=Number(r.headers.get('content-length'));
      if(Number.isFinite(length)&&length>9000000)throw Error('Mesh file over budget');
      let body;
      if(path.endsWith('.gz')){
        const bytes=new Uint8Array(await r.arrayBuffer());if(bytes.byteLength>9000000)throw Error('Mesh file over budget');
        if(bytes[0]===31&&bytes[1]===139){
          // Bundles are explicit gzip files, not dependent on server Content-Encoding.
          if(typeof DecompressionStream==='function'){
            const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
            let total=0,chunks=[];while(true){const {done,value}=await reader.read();if(done)break;
              total+=value.byteLength;if(total>9000000){await reader.cancel();throw Error('Inflated mesh over budget')}chunks.push(value)}
            body=await new Blob(chunks).text();
          }else{
            const {gunzipSync}=await import('./vendor/fflate.js?v=53');
            const decoded=gunzipSync(bytes);if(decoded.length>9000000)throw Error('Inflated mesh over budget');
            body=new TextDecoder().decode(decoded);
          }
        }else body=new TextDecoder().decode(bytes);
      }else body=await r.text();
      if(body.length>9000000)throw Error('Mesh file over budget');
      const data=decodeImportedMesh(JSON.parse(body),id,lod);retain(k,data);return true;
    }catch{failed.add(k);return false}
    finally{pending.delete(k)}
  });
  pending.set(k,promise);return promise;
}
export function importedVehicle(car,visuals={},lod=1){
  if(!car||visuals.allowImported===false)return null;
  const k=key(car.id,lod),data=cache.get(k);if(!data)return null;
  retain(k,data);
  const tint=new T.Color(paintColorFor(car.color,visuals.paint)),drop=Math.max(0,Math.min(5,Number(visuals.stance)||0))*.0048;
  const groups=visuals.driving?splitRollingGroups(car.id,data.groups):data.groups;
  return groups.map(g=>{
    const geo=new T.BufferGeometry();
    let positions=g.position,colors=g.color;
    if(drop&&!g.originalWheel&&!g.wheel){positions=positions.slice();for(let i=1;i<positions.length;i+=3)positions[i]-=drop}
    if(g.role==='coat'){
      colors=colors.slice();
      for(let i=0;i<colors.length;i+=3){colors[i]*=tint.r;colors[i+1]*=tint.g;colors[i+2]*=tint.b;}
    }
    geo.setAttribute('position',new T.BufferAttribute(positions,3));
    geo.setAttribute('normal',new T.BufferAttribute(g.normal,3));
    geo.setAttribute('uv',new T.BufferAttribute(g.uv,2));
    geo.setAttribute('color',new T.BufferAttribute(colors,3));
    return {key:g.role,geo,wheel:visuals.driving?g.wheel:null};
  });
}
export function importedLOD(visuals={}){
  // The driver's Ultra graphics still use the game-ready LOD, not the
  // showroom mesh. Low-power raster and preview use the compact LOD.
  return visuals?.lite?0:visuals?.driving?1:visuals?.showroom?(Number.isInteger(visuals.showroomLOD)&&visuals.showroomLOD>=0&&visuals.showroomLOD<=2?visuals.showroomLOD:2):1;
}

export function importedModelCredits(){
  return Object.entries(importedCarManifest).filter(([id])=>approvedAsset(id,1)).map(([id,v])=>({id,author:v.author,license:v.license,source:v.source,attribution:v.attribution}));
}
export function importedRearLayout(id,lod){
  const data=cache.get(key(id,lod));if(!data)return null;
  const rear=data.bounds.max[2],cut=rear-.42;
  let n=0,x=0,y=0,z=0;
  for(const group of data.groups)if(group.role==='light')for(let i=0;i<group.position.length;i+=3){
    const p=group.position;if(p[i+2]<cut)continue;
    n++;x+=Math.abs(p[i]);y+=p[i+1];z+=p[i+2];
  }
  return {z:n?z/n:rear,h:n?y/n:data.bounds.max[1]*.43,x:n?Math.max(.28,x/n):.6,jetX:.24,jetY:.24,one:false};
}
