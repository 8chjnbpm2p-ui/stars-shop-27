import * as T from 'three';
import {gunzipSync} from 'fflate';
import {files} from 'arena:assets';

// The standalone reader only accepts the single indexed primitive emitted by
// art/forge.mjs. Models can also be opened by ordinary glTF 2.0 viewers.
export function readRig(bytes){
  const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  const get=i=>dv.getUint32(i,true);
  if(get(0)!==0x46546c67||get(4)!==2||get(8)!==bytes.length||get(16)!==0x4e4f534a)throw Error('GLB header');
  const len=get(12),start=28+len;
  const doc=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+len)));
  if(get(24+len)!==0x004e4942||doc.buffers[0].byteLength!==bytes.length-start)throw Error('GLB length');
  const prim=doc.meshes[0].primitives[0],g=new T.BufferGeometry();
  function attr(index){
    const ac=doc.accessors[index],view=doc.bufferViews[ac.bufferView];
    const type=({5126:Float32Array,5121:Uint8Array,5123:Uint16Array})[ac.componentType];
    const size=({SCALAR:1,VEC3:3,VEC4:4})[ac.type];
    if(ac.count*size*type.BYTES_PER_ELEMENT!==view.byteLength)throw Error('GLB accessor');
    return new T.BufferAttribute(new type(bytes.buffer,bytes.byteOffset+start+view.byteOffset,ac.count*size),size,!!ac.normalized);
  }
  for(const [key,id] of Object.entries(prim.attributes))g.setAttribute(({POSITION:'position',NORMAL:'normal',COLOR_0:'base',_PART:'part',_ZONE:'zone'})[key],attr(id));
  g.setIndex(attr(prim.indices));
  g.userData.pivots=doc.nodes[0].extras.pivots;
  g.computeBoundingSphere();g.name=doc.nodes[0].name;
  return g;
}
export class Library{
  constructor(){this.items=new Map()}
  get(key){
    if(!this.items.has(key)){
      const src=atob(files[key]),bin=new Uint8Array(src.length);
      for(let i=0;i<src.length;i++)bin[i]=src.charCodeAt(i);
      this.items.set(key,readRig(gunzipSync(bin)));
    }
    return this.items.get(key);
  }
  async load(on){
    const keys=Object.keys(files);
    for(let i=0;i<keys.length;i++){
      this.get(keys[i]);on(8+Math.floor(44*(i+1)/keys.length));
      if(i%3===0)await new Promise(resolve=>requestAnimationFrame(resolve));
    }
  }
  dispose(){for(const geo of this.items.values())geo.dispose();this.items.clear()}
}
