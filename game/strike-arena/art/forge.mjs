// Original hard-surface mesh tools. Geometry is authored in local joint space,
// then frozen in a single indexed glTF primitive for each rig/LOD.
import * as T from 'three';
import {writeFileSync} from 'node:fs';

export const graphite=0x333d4d,iron=0x697381,ice=0xd9e1eb,night=0x151c28,
  ceramic=0xeeeef0,lime=0xd5ff42,light=0xe8ff82;
export const matte=0,shell=1,accent=2,glow=3,glass=4,foam=5,alloy=6,white=7;
export const plates=[graphite,iron,ice,night,ceramic,lime,light];

export function oct(w,h,c){
  const x=w*.5,y=h*.5,r=Math.min(x*.9,y*.9,c);
  return [[-x+r,-y],[x-r,-y],[x,-y+r],[x,y-r],[x-r,y],[-x+r,y],[-x,y-r],[-x,-y+r]];
}
export class Forge{
  constructor(name,low=false){
    this.name=name;this.low=low;
    this.j=0;this.list=[];this.bind=[];
  }
  joint(j,x=0,y=0,z=0){
    this.j=j;this.bind[j]=[x,y,z];
  }
  add(g,c,type=0,x=0,y=0,z=0,ax=0,ay=0,az=0){
    if(ax||ay||az)g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(ax,ay,az,'XYZ')));
    g.translate(x,y,z);
    this.list.push({g,c,type,j:this.j});
  }
  panel(points,z,depth,c,t,bevel=.006,x=0,y=0,ax=0,ay=0,az=0){
    const path=new T.Shape(points.map(a=>new T.Vector2(...a)));
    path.closePath();
    const b=this.low?0:Math.min(depth*.27,bevel);
    const g=new T.ExtrudeGeometry(path,{depth:depth-2*b,bevelEnabled:b>0,bevelSegments:1,bevelThickness:b,bevelSize:b,steps:1,curveSegments:2});
    g.translate(0,0,-depth*.5+b);
    this.add(g,c,t,x,y,z,ax,ay,az);
  }
  box(x,y,z,w,h,d,c,t=0,cut=.018,az=0,ax=0,ay=0){
    if(cut<=0||this.low)this.add(new T.BoxGeometry(w,h,d),c,t,x,y,z,ax,ay,az);
    else this.panel(oct(w,h,cut),z,d,c,t,Math.min(w*.09,h*.09,cut*.48),x,y,ax,ay,az);
  }
  barrel(x,y,z,r,h,c,t=0,axis='x',n=12,ro=r){
    const g=new T.CylinderGeometry(r,ro,h,this.low?Math.min(n,7):n);
    this.add(g,c,t,x,y,z,axis==='z'?Math.PI/2:0,0,axis==='x'?-Math.PI/2:0);
  }
  loop(x,y,z,r,tube,c,t=0,axis='x',n=24){
    this.add(new T.TorusGeometry(r,tube,this.low?3:6,this.low?8:n),c,t,x,y,z,axis==='y'?Math.PI/2:0,axis==='x'?Math.PI/2:0);
  }
  // Contours are [height, width, depth, x-offset, z-offset, corner].
  // Alternate knots let a convex shell follow the underlying anatomy.
  loft(layers,c,type=0,rot=[0,0,0],pos=[0,0,0],smooth=false){
    const points=[],faces=[];
    for(let i=0;i<layers.length;i++){
      const [y,w,d,x=0,z=0,cut=Math.min(w,d)*.28]=layers[i];
      for(const [a,b] of oct(w,d,cut))points.push(x+a,y,b+z);
      if(i>0)for(let n=0;n<8;n++){
        const k=(i-1)*8+n,j=(i-1)*8+(n+1)%8;
        faces.push(k,k+8,j,j,k+8,j+8);
      }
    }
    const last=(layers.length-1)*8;
    for(let i=1;i<7;i++)faces.push(0,i,i+1,last,last+i+1,last+i);
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
    geo.setIndex(faces);
    const g=smooth?geo:geo.toNonIndexed();
    g.computeVertexNormals();
    this.add(g,c,type,...pos,...rot);
  }
  save(){
    const indices=[],points=[],normals=[],colors=[],zones=[],bones=[],vmap=new Map();
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    for(const {g,c,type,j} of this.list){
      const pp=g.attributes.position,nn=g.attributes.normal,ids=g.index;
      const color=new T.Color(c).toArray().map(q=>Math.round(q*255));
      const pivot=this.bind[j]||[0,0,0];
      const all=[];
      for(let i=0;i<pp.count;i++){
        const pos=pivot.map((v,k)=>Math.round((pp.array[3*i+k]+v)*1e5)/1e5);
        const normal=new T.Vector3().fromBufferAttribute(nn,i).normalize().toArray().map(v=>Math.round(v*1e4)/1e4);
        const key=[...pos,...normal,c,type,j].join('/');
        if(!vmap.has(key)){
          vmap.set(key,points.length/3);
          points.push(...pos);normals.push(...normal);colors.push(...color,255);
          zones.push(type);bones.push(j);
          for(let a=0;a<3;a++){max[a]=Math.max(max[a],pos[a]);min[a]=Math.min(min[a],pos[a])}
        }
        all.push(vmap.get(key));
      }
      const n=ids?.count??pp.count;
      for(let i=0;i<n;i+=3){
        const a=all[ids?ids.getX(i):i],b=all[ids?ids.getX(i+1):i+1],d=all[ids?ids.getX(i+2):i+2];
        if(a!==b&&b!==d&&a!==d)indices.push(a,b,d);
      }
    }
    if(bones.length>65535)throw new Error('Exceeds index budget');
    const doc={asset:{version:'2.0',generator:'Strike Arena / Forge'},scene:0,scenes:[{nodes:[0]}],
      nodes:[{name:this.name,mesh:0,extras:{pivots:this.bind}}],meshes:[{primitives:[{
        attributes:{POSITION:0,NORMAL:1,COLOR_0:2,_ZONE:3,_PART:4},indices:5,material:0}]}],
      materials:[{name:'Ceramic & alloy',pbrMetallicRoughness:{metallicFactor:.28,roughnessFactor:.42}}],
      accessors:[],bufferViews:[],buffers:[]};
    const chunks=[];let offset=0;
    function add(data,componentType,size,type,extra={}){
      const i=doc.accessors.length;
      const bytes=Buffer.from(data.buffer);
      // Vertex attributes in a GLB must all start on four-byte boundaries.
      const pad=(4-bytes.length%4)%4;
      doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length,target:i===5?34963:34962});
      doc.accessors.push({bufferView:i,componentType,type,count:data.length/size,...extra});
      chunks.push(bytes,Buffer.alloc(pad));offset+=bytes.length+pad;
    }
    add(Float32Array.from(points),5126,3,'VEC3',{min,max});
    add(Float32Array.from(normals),5126,3,'VEC3');
    add(Uint8Array.from(colors),5121,4,'VEC4',{normalized:true});
    add(Float32Array.from(zones),5126,1,'SCALAR');
    add(Float32Array.from(bones),5126,1,'SCALAR');
    add(Uint16Array.from(indices),5123,1,'SCALAR');
    doc.buffers.push({byteLength:offset});
    let json=JSON.stringify(doc);
    json+=' '.repeat((4-Buffer.byteLength(json)%4)%4);
    const hdr=Buffer.alloc(20);
    hdr.write('glTF');hdr.writeUInt32LE(2,4);hdr.writeUInt32LE(28+Buffer.byteLength(json)+offset,8);
    hdr.writeUInt32LE(Buffer.byteLength(json),12);hdr.write('JSON',16);
    const bin=Buffer.alloc(8);bin.writeUInt32LE(offset,0);bin.write('BIN',4);
    const result=Buffer.concat([hdr,Buffer.from(json),bin,...chunks]);
    writeFileSync('assets/'+this.name+'.glb',result);
    console.log(this.name,indices.length/3,'triangles',bones.length,'vertices',result.length,'bytes');
  }
}
