import * as T from 'three';
import {ground,random,clamp} from './arena.js';
import {sky,opaqueMaterial} from './surfaces.js';
const navy=0x182336,steel=0x495a71,rim=0x97a7b5,white=0xd8dee2,slate=0x2e3b51;
const mint=0x55eaff,orange=0xff8752,lemon=0xe2fa55,cyan=0x8affff;
const oct=(x,z,w,d,c)=>[[x-w+c,z-d],[x+w-c,z-d],[x+w,z-d+c],[x+w,z+d-c],[x+w-c,z+d],[x-w+c,z+d],[x-w,z+d-c],[x-w,z-d+c]];
const colors=new Map();
function color(hex){
  if(!colors.has(hex))colors.set(hex,[(hex>>16)/255,((hex>>8)&255)/255,(hex&255)/255]);
  return colors.get(hex);
}
// Static geometry is submitted in spatial batches. Faces carry a material
// number, so chassis trims, glazing, graphics and metal need no mesh groups.
export class Batch{
  constructor(){this.xyz=[];this.n=[];this.tint=[];this.mode=[];this.uv=[];this.indices=[]}
  face(points,normal,hex,k=0,uv=null){
    const v=this.xyz.length/3,ink=color(hex);
    if(!normal){
      const [a,b,c]=points;
      const q=new T.Vector3(...b).sub(new T.Vector3(...a)).cross(new T.Vector3(...c).sub(new T.Vector3(...a))).normalize();
      if(q.y<0)q.negate();normal=q.toArray();
    }
    // Winding follows the authored normals. The back faces of opaque
    // panels and sealed beams can then be culled by the GPU.
    const [p,q,r]=points;
    const ux=q[0]-p[0],uy=q[1]-p[1],uz=q[2]-p[2];
    const vx=r[0]-p[0],vy=r[1]-p[1],vz=r[2]-p[2];
    const flip=(uy*vz-uz*vy)*normal[0]+(uz*vx-ux*vz)*normal[1]+(ux*vy-uy*vx)*normal[2]<0;
    for(let i=0;i<points.length;i++){
      this.xyz.push(...points[i]);this.n.push(...normal);this.tint.push(...ink);this.mode.push(k);
      if(uv)this.uv.push(...uv[i]);else this.uv.push(0,0);
      if(i>=2)this.indices.push(v,v+i-(flip?0:1),v+i-(flip?1:0));
    }
  }
  ledge(x,y,z,w,h,d,c,hex,k=0,bevel=0){
    const X=w*.5,Z=d*.5,C=Math.min(c,X*.86,Z*.86);
    const p=C>0?oct(x,z,X,Z,C):[[x-X,z-Z],[x+X,z-Z],[x+X,z+Z],[x-X,z+Z]];
    const out=(i,points)=>{const a=points[i],b=points[(i+1)%points.length],l=Math.hypot(a[0]-b[0],a[1]-b[1]);return [(b[1]-a[1])/l,0,(a[0]-b[0])/l]};
    const y0=y-h/2,y1=y+h/2;
    const t=bevel>0&&C>0?oct(x,z,X-bevel,Z-bevel,Math.min(C*.8,X-bevel,Z-bevel)):p;
    const knot=(o,h)=>[o[0],h,o[1]];
    for(let i=0;i<p.length;i++){
      const j=(i+1)%p.length,normal=out(i,p);
      this.face([knot(p[i],y0),knot(p[j],y0),knot(p[j],y1-bevel),knot(p[i],y1-bevel)],normal,hex,k);
      if(bevel>0)this.face([knot(p[i],y1-bevel),knot(p[j],y1-bevel),knot(t[j],y1),knot(t[i],y1)],[normal[0]*.71,.71,normal[2]*.71],hex,k);
    }
    this.face(t.map(a=>knot(a,y1)),[0,1,0],hex,k);
    if(y0>.05)this.face(p.map(a=>knot(a,y0)),[0,-1,0],hex,k);
  }
  box(x,y,z,w,h,d,hex,k=0){this.ledge(x,y,z,w,h,d,0,hex,k)}
  panel(x,y,z,nx,nz,w,h,hex,k=0,ad=-1,slant=0){
    const plane=(u,v)=>[x+nz*(u+v*slant),y+v,z-nx*(u+v*slant)];
    let uv;
    if(ad>=0){
      const X=ad%2*.5,Y=ad<8?Math.floor(ad/2)*.125:.5+Math.floor((ad-8)/2)*.25;
      const U=X+.498,V=Y+(ad<8?.123:.248);
      uv=[[X+.002,1-V],[U,1-V],[U,.998-Y],[X+.002,.998-Y]];k=3;
    }
    this.face([plane(-w/2,-h/2),plane(w/2,-h/2),plane(w/2,h/2),plane(-w/2,h/2)],[nx,0,nz],hex,k,uv);
  }
  beam(a,b,w,d,hex,k=0){
    const A=new T.Vector3(...a),B=new T.Vector3(...b),ax=B.clone().sub(A).normalize();
    const side=ax.clone().cross(Math.abs(ax.y)>.99?new T.Vector3(0,0,1):new T.Vector3(0,1,0)).normalize();
    const up=side.clone().cross(ax).normalize();
    const p=(origin,u,v)=>origin.clone().addScaledVector(side,u*w/2).addScaledVector(up,v*d/2).toArray();
    for(const s of [-1,1]){
      this.face([p(A,s,-1),p(B,s,-1),p(B,s,1),p(A,s,1)],side.clone().multiplyScalar(s).toArray(),hex,k);
      this.face([p(A,-1,s),p(B,-1,s),p(B,1,s),p(A,1,s)],up.clone().multiplyScalar(s).toArray(),hex,k);
      const base=s===1?B:A;
      this.face([p(base,-1,-1),p(base,1,-1),p(base,1,1),p(base,-1,1)],ax.clone().multiplyScalar(s).toArray(),hex,k);
    }
  }
  ring(x,y,z,r,size,thick,hex,k=0,N=24){
    const pt=(i,h,r)=>[x+Math.cos(i*Math.PI*2/N)*r,y+h*thick*.5,z+Math.sin(i*Math.PI*2/N)*r];
    for(let i=0;i<N;i++){
      const a=(i+.5)*2*Math.PI/N;
      for(const s of [-1,1]){
        const rad=s>0?r:r-size;
        this.face([pt(i,-1,rad),pt(i+1,-1,rad),pt(i+1,1,rad),pt(i,1,rad)],[s*Math.cos(a),0,s*Math.sin(a)],hex,k);
        this.face([pt(i,s,r-size),pt(i,s,r),pt(i+1,s,r),pt(i+1,s,r-size)],[0,s,0],hex,k);
      }
    }
  }
  mesh(material){
    const g=new T.BufferGeometry();
    for(const [key,data,width] of [['position',this.xyz,3],['normal',this.n,3],['ink',this.tint,3],['type',this.mode,1],['uv',this.uv,2]])g.setAttribute(key,new T.Float32BufferAttribute(data,width));
    g.setIndex(this.indices);g.computeBoundingSphere();
    return new T.Mesh(g,material);
  }
}
function terraces(batch,map){
  const {w,d}=map;
  batch.face([[-w,0,-d],[w,0,-d],[w,0,d],[-w,0,d]],[0,1,0],white,1);
  for(const b of map.hills){
    const rect=(dx,dz,h)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>[b.x+i*(b.w+dx),h,b.z+j*(b.d+dz)]);
    const top=rect(0,0,b.h),base=rect(b.rx,b.rz,-.001);
    batch.face(top,[0,1,0],white,1);
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      batch.face([base[i],base[j],top[j],top[i]],null,white,1);
    }
    for(let s of [-1,1]){
      const z=b.z+s*b.d,z2=b.z+s*(b.d+b.rz),wide=b.x?2.28:3.48;
      for(let a of [-1,1]){
        const x=b.x+wide*a;
        batch.beam([x,b.h+.015,z],[x,.015,z2],.096,.018,0xffca65,8);
        for(let k=1;k<=4;k++){
          const t=.21+k*.117,zz=z+(z2-z)*t,y=b.h*(1-t)+.016;
          batch.box(x-a*.23,y,zz,.32,.02,.073,0xffdc86,8);
        }
      }
    }
  }
}
function cover(B,b,details){
  const {x,y,z,w,d,h,kind,top}=b;
  const tone=b.facing===1?mint:orange;
  const cab=kind==='booth',tower=kind==='pylon'||kind==='post',guard=kind==='guard';
  const c=guard?.14:Math.min(.32,w*.15,d*.15);
  if(!details){
    B.ledge(x,top*.5-.113,z,w,top+.094,d,c,guard?steel:tower?0x52657f:0x303e54,7,.066);
    B.ledge(x,top-.085,z,w+.04,.17,d+.04,c,guard?0xf2b347:tower?0x92a9c2:0xb5c7d6,0,.05);
    B.ledge(x,y+.13,z,w+.05,.24,d+.05,c,navy,0,.036);
    if(cab||tower||kind==='reactor')B.ledge(x,top-.264,z,w+.018,.072,d+.018,c,tone,2);
    if(kind==='reactor'){
      B.ring(x,top+.076,z,1.47,.31,.14,steel);
      B.ring(x,top+.18,z,1.28,.19,.075,cyan,2);
      B.ring(x,top+1.83,z,1.78,.13,.11,cyan,2);
      B.ring(x,top+2.07,z,2.02,.19,.25,navy);
      B.ring(x,top+2.21,z,1.99,.155,.058,lemon,2);
    }
  }
  for(const [nx,nz] of [[1,0],[-1,0],[0,1],[0,-1]]){
    const X=x+nx*w/2,Z=z+nz*d/2,span=(nx?d:w)-2*c;
    const face=(u,v,a,H,k,mode=0,off=.012,ad=-1,skew=0)=>B.panel(X+nx*off+nz*u,y+v,Z+nz*off-nx*u,nx,nz,a,H,k,mode,ad,skew);
    if(span<.55)continue;
    if(guard){
      if(!details){
        face(0,h*.51,span-.09,h*.48,0xdedcd3);
        face(0,h*.56,span*.73,.172,0xffb83b,6,.021);
      }else for(const s of [-1,1])face(s*span*.32,h*.865,span*.21,.054,0xffedac,2,.029);
    }else if(cab||tower||kind==='reactor'){
      if(!details){
        face(0,h*.493,span-.072,h-.65,tower?rim:white,7);
        face(0,h*.416,span-.18,h*.41,tower?0x263855:0x1c3644,4,.019);
        face(0,h*.653,span-.19,.079,navy,0,.026);
        if(span>3.2&&cab){
          const ad=b.z>0?1:2;
          face(0,h*.432,Math.min(4,span-.42),1.04,0,3,.032,ad);
        }else if(kind==='reactor'){
          face(0,h*.446,span*.82,1.19,0,3,.031,8);
        }else{
          for(const s of [-1,1])face(s*span*.248,h*.415,.075,h*.34,tone,2,.028,-1,.12);
        }
      }else{
        for(const s of [-1,1]){
          face(s*span*.464,h*.5,.057,h-.74,slate,0,.036);
          face(s*span*.376,h*.765,.14,.056,tone,2,.037);
          face(s*span*.356,h*.154,.224,.069,navy,0,.037);
        }
        if(span>1.2)for(let j=0;j<5;j++)face((j-2)*.13,h*.748,.061,.27,slate,0,.028,-1,.39);
      }
    }else{
      if(!details){
        const broad=span>3.4;
        face(0,h*.508,span-.07,h-.51,0x63738a,7);
        face(0,h*.51,span-.23,h-.68,0x3e5269,0,.02);
        const base=kind==='shard'?0x70b8c8:0xd98b49;
        face(-span*.31,h*.5,span*.125,h-.54,base,0,.027);
        if(span>1.5&&h>1.7)face(span*.131,h*.51,Math.min(1.64,span*.57),Math.min(.85,span*.29),0,3,.04,broad?11:8);
      }else{
        for(const s of [-1,1]){
          face(s*span*.43,h*.5,.098,h-.37,0x24344a,0,.039);
          for(const sy of [-1,1])face(s*span*.4,h*.5+sy*(h*.5-.19),.17,.105,iceTone(h),0,.044);
        }
        if(span>1.1){
          face(-.06*span,h*.82,span*.48,.065,lemon,6,.043);
          face(.08*span,h*.207,span*.51,.04,slate,0,.049);
        }
      }
    }
  }
}
function iceTone(h){return h>1.9?0xc1ced4:0xa1b0bf}

function wall(B,map,nx,nz){
  const length=nx?map.d:map.w,X=-map.w*nx,Z=-map.d*nz;
  const box=(u,y,off,w,h,d,c,k=0)=>B.box(X+nz*u+nx*off,y,Z-nx*u+nz*off,nx?d:w,h,nx?w:d,c,k);
  const panel=(u,y,off,w,h,c,k=0,i=-1,skew=0)=>B.panel(X+nz*u+nx*off,y,Z-nx*u+nz*off,nx,nz,w,h,c,k,i,skew);
  const tint=nx?nx>0?0x50dafa:0xffad44:nz>0?0xff7159:0x5ceaff;
  const L=length*2,H=nx?7.14:6.25;
  box(0,H*.5,-.46,L,H,.92,0x374356,7);
  const sections=nx?8:6;
  const space=L/sections;
  for(let i=0;i<sections;i++){
    const u=(i+.5)*space-length;
    const g=ground(map,X+nz*u,Z-nx*u);
    const win=g+(H-g)*.61;
    panel(u,H/2,.012,space-.18,H-.38,0x92a2b5,7);
    panel(u,win,.023,space-.23,1.74,0x1a2e49,4);
    panel(u,win-.89,.031,space-.24,.07,navy);
    panel(u,win-.81,.032,space-.34,.036,tint,2);
    panel(u,g+.75,.044,space-.22,1.35,slate);
    panel(u,g+.51,.052,space-.24,.11,tint,6);
    if(i%2===0){
      panel(u-.42,g+1.98,.056,1.18,.68,0,3,nx?8:nz>0?10:9);
    }else{
      for(let j=0;j<6;j++)panel(u+.77+j*.19,g+1.79,.054,.079,.51,navy,0,-1,.37);
    }
    box(u-space*.5,H*.55,-.02,.31,H*1.11,.32,navy);
    box(u-space*.5,H*.83,.16,.136,1.93,.07,0xbccee1);
    for(let j=-1;j<=1;j++)panel(u+space*.27*j,win,.047,.052,1.73,navy);
    if(i%3===0)box(u,H+.25,-1.65,space*.74,.89,2.95,steel);
  }
  box(0,H-.13,-.25,L,.36,1.15,navy);
  box(0,H+.091,-.25,L,.105,1.22,0x94aabe);
  box(0,H-.324,.169,L,.051,.074,tint,2);
  // Recessed station signage, aerial fins and cantilever roof.
  if(!nx){
    box(0,3.82,.037,9.65,7.6,.24,slate);
    panel(0,5.94,.19,8.22,2.02,0,3,map.practice?7:nz>0?2:1);
    panel(0,2.2,.19,7.35,4.35,0x253347,4);
    panel(0,1.99,.21,.17,3.93,navy);
    for(const s of [-1,1]){
      box(s*4.11,2.29,.165,.4,4.5,.31,rim);
      box(s*3.69,2.01,.24,.083,4,.11,tint,2);
      for(let j=0;j<3;j++)panel(s*(2.68+j*.25),2,.223,.126,3.6,tint,8,-1,s*.154);
    }
    box(0,7.87,1.17,15,.67,4.42,navy);box(0,7.58,3.35,14.82,.12,.11,tint,2);
    for(let i=-2;i<=2;i++)box(i*2.7,7.51,1.51,.37,.1,2.63,0xd5ffff,2);
  }else{
    panel(0,4.61,.17,6.28,1.68,0,3,nx>0?3:4);
    for(const s of [-1,1]){
      box(11.07*s,6.56,.03,6.72,1.68,.27,navy);
      panel(11.07*s,6.6,.18,6.4,1.48,0,3,5);
      for(let j=0;j<2;j++){
        const a=13*s+j*s*1.6;
        B.beam([X,4,Z-nx*a],[X+nx*3.5,10.5,Z-nx*a],.49,.53,0x667793);
      }
    }
    box(0,10.66,2.9,34,.46,2.12,steel);
    box(0,10.49,3.99,34,.11,.081,tint,2);
  }
}

function skyline(B,map){
  const rng=random(152);
  for(let i=0;i<59;i++){
    const phi=i*Math.PI*2/59;
    const r=42+rng()*34,x=Math.cos(phi)*r,z=Math.sin(phi)*r;
    const y=8+Math.pow(rng(),2)*25,w=3.8+rng()*6,d=4+rng()*5;
    const tint=rng()>.5?0x223551:0x2b4362;
    B.box(x,y/2,z,w,y,d,tint,5);
    B.box(x,y+.252,z,w*.86,.48,d*.87,0x21324a);
    const k=i%4===1?0xff5782:0x56ddff;
    if(i%2===1){
      B.box(x,y*.812,z,w+.1,.24,d+.1,k,2);
      B.box(x,y+2.32,z,.15,4.5,.16,navy);B.box(x,y+4.65,z,.26,.2,.26,0xff6355,2);
      B.box(x+Math.sign(-x)*w*.504,y*.62,z+d*.394,.16,y*.65,.22,k,2);
    }
    if(i%4===2)B.box(x+w*.12,y+2.82,z,w*.53,5.6,d*.76,0x334a63,5);
  }
  if(map.practice)return;
  for(const s of [-1,1]){
    // Elevated train lines pass behind the terminal, outside the collision hull.
    const x=s*27.45;
    B.box(x,9.8,0,4.1,1.23,79,0x1b263a);
    B.box(x,10.18,0,4.22,.16,79,s>0?orange:mint,2);
    for(const z of [-29,-14,0,14,29]){
      B.ledge(x,5,z,2.82,9.72,2.51,.42,steel);
      B.beam([x-s*.68,6.54,z],[x-s*3.12,11.08,z],.79,.65,0x586885);
      B.box(x,12.32,z,.18,4.42,.33,navy);
    }
    B.box(x,14.2,0,.053,.058,79,navy);
  }
}
// One draw call for the entire three-car shuttle. The rails are outside
// the playable volume. The train never obstructs movement or sight lines.
function shuttle(B,s){
  const x=s*27.45,tint=s>0?0xff9067:0x5df7ff;
  for(let i=-1;i<=1;i++){
    const z=i*11;
    B.ledge(x,11.62,z,3.86,2.28,10.73,.55,0xacb9ce,7,.27);
    B.box(x-s*1.96,11.91,z,.07,.807,9.76,0x112538,4);
    B.box(x-s*2.01,11.29,z,.058,.127,9.32,tint,2);
    for(let j=-2;j<=2;j++)B.box(x-s*2.05,11.918,z+j*1.9,.11,.84,.152,0x26364a);
    B.box(x,12.83,z,2.68,.24,6.8,slate);
    B.box(x-s*1.97,12.29,z,.046,.068,9.42,0xb2f9ff,2);
    if(i)B.box(x,11.5,z+5.395*i,3,.29,.04,i===s?0xe0fbff:0xff5b5b,2);
  }
}
function trusses(B,map){
  if(map.practice)return;
  for(const s of [-1,1]){
    // Canopies over the departure halls leave all three lanes open to the sky.
    const z=s*18.96;
    B.ledge(s*2.17,6.41,z,12.46,.33,4.96,.43,0x516584,0,.072);
    B.ledge(s*2.17,6.63,z,12.62,.146,5.08,.43,0xb3c4d6);
    B.ledge(s*2.17,6.272,z,12.36,.104,4.87,.43,s>0?mint:orange,2);
    for(let j=-2;j<=2;j++)B.box(s*2.17+j*1.96,6.16,z,.22,.095,3.92,0xd2fbff,2);
    for(const x of [-1.25,5.45]){
      B.beam([s*x,3.1,z],[s*x,6.32,z],.38,.32,navy);
      B.beam([s*x,4.84,z],[s*(x+1),6.32,z-s*1.48],.25,.23,steel);
    }
    B.box(s*2.17,5.665,z-s*2.19,7.4,1.63,.26,navy);
    B.panel(s*2.17,5.686,z-s*2.33,0,-s,7.02,1.4,0,3,s===1?1:2);
    B.panel(s*2.17,5.656,z-s*2.05,0,s,6.96,1.4,0,3,0);
    for(let i=0;i<7;i++){
      const x=s*(15.08+i*.82);
      B.beam([x,6.7,z],[x,8.2,z-s*3],.27,.27,0x96a8ba);
    }
    // Suspended signage high above the central junction.
    const z2=s*9.8;
    for(const x of [-1.98,1.98]){
      B.box(x,9.6,z2,.058,3.8,.05,navy);
    }
    B.ledge(0,7.13,z2,5.75,1.49,.24,.07,navy);
    B.panel(0,7.13,z2+s*.13,0,s,5.52,1.32,0,3,0);
    B.panel(0,7.13,z2-s*.13,0,-s,5.52,1.32,0,3,5);
    B.box(0,11.46,z2,46,.232,.597,navy);
    B.box(0,11.31,z2,45.86,.07,.095,0x85ecff,2);
    for(let i=-5;i<6;i++){
      B.beam([i*4,11.58,z2],[(i+1)*4,12.66,z2],.206,.179,steel);
    }
    B.box(0,12.74,z2,46,.19,.424,steel);
  }
}
function glowTexture(){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const c=canvas.getContext('2d'),gradient=c.createRadialGradient(32,32,0,32,32,32);
  for(const [t,f] of [[0,1],[.08,.82],[.28,.381],[.55,.152],[1,0]])gradient.addColorStop(t,'rgba(255,255,255,'+f+')');
  c.fillStyle=gradient;c.fillRect(0,0,64,64);
  return new T.CanvasTexture(canvas);
}
// The pad measures 2.66 x 1.84 m, aligned to the X/Z axes. A constant
// height is guaranteed only if the whole footprint is on a flat region.
export function flatShadowHeight(map,x,z){
  let height=0;
  for(const p of map.hills){
    const dx=Math.abs(x-p.x),dz=Math.abs(z-p.z);
    if(dx-1.33>=p.w+p.rx||dz-.92>=p.d+p.rz)continue;
    if(dx+1.33<=p.w&&dz+.92<=p.d)height=Math.max(height,p.h);
    else return null;
  }
  return height;
}
export class ArenaArt{
  constructor(map){
    this.map=map;this.scene=new T.Scene();this.detail=[];
    const mat=this.material=opaqueMaterial(map);
    const add=batch=>{const m=batch.mesh(mat);this.scene.add(m);return m};
    this.scene.add(sky());
    const floor=new Batch(),high=new Batch(),horizon=new Batch();
    terraces(floor,map);trusses(high,map);skyline(horizon,map);
    // Opaque covers/pilots render first. Large background layers follow so
    // depth rejection skips obscured floor and horizon fragments.
    add(floor).renderOrder=10;add(high).renderOrder=6;this.city=add(horizon);this.city.renderOrder=12;
    for(const [nx,nz] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const B=new Batch();wall(B,map,nx,nz);add(B).renderOrder=11;
    }
    for(const sx of [-1,1])for(const sz of [-1,1]){
      const basic=new Batch(),detail=new Batch();
      for(const b of map.solids)if((b.x<0?-1:1)===sx&&(b.z<0?-1:1)===sz){
        cover(basic,b,false);cover(detail,b,true);
      }
      if(basic.indices.length)add(basic);
      if(detail.indices.length)this.detail.push(add(detail));
    }
    this.halos=glowTexture();
    this.shuttles=[];
    if(!map.practice)for(const s of [-1,1]){
      const body=new Batch();shuttle(body,s);
      this.shuttles.push({s,mesh:add(body)});
    }
    if(!map.practice){
      this.core=new T.Mesh(new T.OctahedronGeometry(1.01,0),new T.MeshBasicMaterial({color:0x8efeff,wireframe:true}));
      this.scene.add(this.core);
      const ball=new T.Mesh(new T.OctahedronGeometry(.54),new T.MeshBasicMaterial({color:0xc4fffd}));
      this.core.add(ball);
      const soft=new T.Sprite(new T.SpriteMaterial({map:this.halos,color:0x37bfff,transparent:true,opacity:.63,blending:T.AdditiveBlending,depthWrite:false}));
      soft.position.y=5.83;soft.scale.set(6,6,1);this.scene.add(soft);
    }
    this.shadows=[];
    const shader=new T.MeshBasicMaterial({color:0x071324,map:this.halos,transparent:true,opacity:.81,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
    for(let i=0;i<10;i++){
      const mesh=new T.Mesh(new T.PlaneGeometry(2.66,1.84,4,3),shader);
      mesh.rotation.x=-Math.PI*.5;mesh.visible=false;mesh.renderOrder=1;mesh.frustumCulled=false;
      mesh.userData.flat=true;this.scene.add(mesh);this.shadows.push(mesh);
    }
  }
  shadow(i,p,show){
    const mesh=this.shadows[i];
    if(!show){mesh.visible=false;return}
    mesh.visible=true;
    // Flat decks and the tops of plateaus need only a model translation.
    // Keep exact per-vertex terrain following for genuinely sloped shadows.
    const flat=flatShadowHeight(this.map,p.x,p.z),pos=mesh.geometry.attributes.position;
    if(flat!==null){
      mesh.position.set(p.x,flat+.022,p.z);
      if(!mesh.userData.flat){for(let j=0;j<pos.count;j++)pos.setZ(j,0);pos.needsUpdate=true}
    }else if(mesh.userData.flat||mesh.position.x!==p.x||mesh.position.z!==p.z){
      mesh.position.set(p.x,0,p.z);
      for(let j=0;j<pos.count;j++)pos.setZ(j,ground(this.map,p.x+pos.getX(j),p.z-pos.getY(j))+.022);
      pos.needsUpdate=true;
    }
    mesh.userData.flat=flat!==null;
  }
  update(t,camera,quality){
    this.material.uniforms.grade.value=quality;
    this.material.uniforms.time.value=t;
    for(const {s,mesh} of this.shuttles){
      // Wrap far beyond either terminal platform.
      mesh.position.z=s*((t*10.6+(s===1?72:19))%198-99);
      mesh.visible=quality>0&&Math.abs(mesh.position.z)<87;
    }
    if(this.core){
      this.core.rotation.set(.77,t*.64,.56);
      this.core.position.y=5.91+Math.sin(t*1.75)*.12;
    }
    for(const part of this.detail){
      const d=part.geometry.boundingSphere.center.distanceTo(camera.position);
      part.visible=d<([21,31,54][quality]);
    }
  }
  dispose(){
    this.scene.traverse(node=>{
      if(node.geometry&&!node.userData.u)node.geometry.dispose();
      if(node.material&&!node.userData.u)node.material.dispose();
    });
    const m=this.material;for(const key of ['grid','signs','ao'])m.uniforms[key].value.dispose();
    this.halos.dispose();
  }
}
