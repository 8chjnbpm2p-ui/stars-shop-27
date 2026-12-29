import assert from 'node:assert/strict';
import {optics} from '../game/night-run/optics.js';
import {plans} from '../game/night-run/coachwork.js';
import {collectionCar} from '../game/night-run/collection.js';
import {getCar} from '../game/night-run/car-catalog.js';

function inspect(id,lod){
  const joins=[],rails=[],fills=[];
  const point=(surface,x,y,z)=>Object.assign([x,y,z],{surface});
  optics({id,plan:plans[id],lod,paint:0xc41324,accent:0xc41324,
    top:(x,z,up=0)=>point('hood',x,up,z),
    facePoint:(s,x,y,extra)=>point(s<0?'front':'rear',x,y,s*plans[id].L+extra),
    fill:(p,c,k)=>fills.push({p,c,k}),
    join:(a,b,c,k)=>joins.push({a,b,c,k}),
    quad:()=>{},rail:(p,w,c,k)=>rails.push({p,w,c,k}),block:()=>{}});
  return {joins,rails,fills}
}
for(let lod=0;lod<=2;lod++){
  const bolide=inspect('bolide',lod);
  assert(!bolide.rails.some(x=>x.k==='light'&&x.p.some(p=>p.surface==='hood')),
    'Front X must not consist of raised swept tubes');
  const stripes=bolide.joins.filter(x=>x.k==='light'&&x.a.every(p=>p.surface==='hood'));
  assert(stripes.length>=12,'Noncrossing LED strip on both sides stays visible at every LOD');
  for(const {a,b} of stripes){
    for(const row of [a,b]){
      assert.equal(row.length,2);
      assert(row.every(p=>Math.abs(p[1]-.031)<1e-9),'inset flat surface');
      assert(Math.hypot(row[0][0]-row[1][0],row[0][2]-row[1][2])<=.032001,'thin luminous strip');
    }
  }
  for(const sign of [-1,1]){const side=stripes.filter(x=>Math.sign(x.a[0][0])===sign);for(const {a,b} of side)assert(Math.abs(b[0][0])>=Math.abs(a[0][0])-.002,'LED strip cannot double back to form a cross');}
  assert(bolide.rails.some(x=>x.k==='light'&&x.p.every(p=>p.surface==='rear')),'rear LED signature retained');
  // The low Chiron crown and tighter front taper distinguish its silhouette.
  assert(plans.chiron.N<.62&&plans.chiron.T<.80);
  const chiron=inspect('chiron',lod);assert(chiron.fills.some(x=>x.k==='light'&&x.p.every(p=>p.surface==='front')));assert(!chiron.fills.some(x=>x.k==='light'&&x.p.every(p=>p.surface==='hood')),'no duplicate hood lights');
  for(const id of ['bolide','chiron']){
    const kit={bodykit:0,spoiler:0,wheels:0,paint:3,tint:0,interior:0,traffic:false};
    const meshes=collectionCar(getCar(id),kit,lod);
    let vertices=0,frontLights=0,rearLights=0;
    for(const {key,geo} of meshes){
      const xyz=geo.attributes.position.array;vertices+=xyz.length/3;
      for(const attribute of Object.values(geo.attributes))assert(attribute.array.every(Number.isFinite),id+' finite geometry');
      for(let i=0;i<xyz.length;i+=3){
        assert(Math.abs(xyz[i])<1.5&&Math.abs(xyz[i+2])<2.87,'bounds '+id);
        if(key==='light'&&xyz[i+2]<-1.5)frontLights++;
        if(key==='light'&&xyz[i+2]>1.5)rearLights++;
      }
      geo.dispose()
    }
    assert(frontLights>12&&rearLights>12,id+' front and rear lights');
    assert(vertices/3<[10500,16500,28500][lod],id+' triangle budget');
  }
}
console.log('PASS Bolide conventional LED housing and non-crossing luminous strip, unchanged rear signature path, Chiron inset prototypes and rounded crown, all 3 real mesh LODs finite and within bounds/triangle budgets');
