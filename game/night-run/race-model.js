import {wheelTransform} from './wheel-motion.js?v=47';
import {finishLevels,finishKey} from './coachwork.js?v=47';
import {collectionCar} from "./collection.js?v=47";
import * as T from '../../game2/three.module.js';
import {randomSource,limit} from './sim.js?v=47';
import {getCar} from './car-catalog.js?v=47';
import {importedVehicle,importedLOD} from './imported-vehicle.js?v=47';

export function pad(w,h){
  const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
export function tex(c,srgb=true){
  const v=new T.CanvasTexture(c);
  v.wrapS=v.wrapT=T.RepeatWrapping;
  if(srgb)v.colorSpace=T.SRGBColorSpace;
  return v;
}
export function paintMaps(){
  const r=randomSource(221),carbon=pad(96,96),paint=pad(256,256),rough=pad(256,256);
  const c=carbon.getContext('2d'),p=paint.getContext('2d'),m=rough.getContext('2d');
  for(let y=0;y<96;y+=3)for(let x=0;x<96;x+=3){
    const v=(x+y)%12<6;
    c.fillStyle=v?'#1d2430':'#394052';c.fillRect(x,y,3,3);
    c.fillStyle=v?'#10121e':'#626d78';c.fillRect(x,y,v?3:1,v?1:3);
  }
  p.fillStyle='#fff';p.fillRect(0,0,256,256);
  m.fillStyle='#939393';m.fillRect(0,0,256,256);
  // Fine metallic flakes. Long scratches make the new paint look damaged.
  for(let i=0;i<3500;i++){
    const x=r()*256,y=r()*256;
    m.fillStyle=r()>.5?'#a4a4a4':'#868686';m.fillRect(x,y,1,1);
    p.fillStyle='#f6f6f6';p.fillRect(x,y,.94,.94);
  }
  return {carbon:tex(carbon),paint:tex(paint),rough:tex(rough,false)};
}

// Only the five traffic types and a patrol use this compact LOD. The
// selected vehicle is built independently when the player enters the race.
const traffic=['golf','rs6','cobalt','yaris','frost','vortex','m5'];
export const colors=[0xee3149,0xe8efff,0x307de2,0x40c8af,0xa577ef,0xffbe08,0xf7faff];
export function normalizeVisuals(value={}){
  const level=v=>{
    if(typeof v==='number')return Number.isFinite(v)?Math.max(0,Math.min(3,Math.floor(v))):0;
    const str=String(v??'').toLowerCase();
    if(/^(sport|street)$/.test(str))return 1;
    if(/^(race|pro)$/.test(str))return 2;
    if(/^(track|extreme|elite)$/.test(str))return 3;
    const m=str.match(/(?:^|[-_ ])([0-3])$/);
    return m?Number(m[1]):0;
  };
  return {bodykit:level(value?.bodykit??value?.bodyKit),spoiler:level(value?.spoiler),wheels:level(value?.wheels)};
}
export const visualKey=value=>{const v=normalizeVisuals(value);return ''+v.bodykit+v.spoiler+v.wheels};
export function vehicle(type,carOrVisuals,visuals){
  // Both vehicle(carId,visuals) and vehicle(type,carId,visuals) are supported.
  if(typeof carOrVisuals==='string')type=carOrVisuals;
  const raw=typeof carOrVisuals==='string'?visuals:carOrVisuals??visuals,opts=normalizeVisuals(raw);
  const car=typeof type==='string'?getCar(type):null;
  if(car){
    const kit={...opts,...finishLevels(raw),driving:raw?.driving===true,animateWheels:raw?.animateWheels,allowImported:raw?.allowImported};
    const imported=importedVehicle(car,kit,importedLOD(raw));
    if(imported)return imported;
    return collectionCar(car,kit,raw?.lite?0:raw?.showroom?2:1);
  }
  const index=Number.isInteger(type)&&traffic[type]?type:5;
  if(index===5)return collectionCar(getCar('vortex'),{...opts,...finishLevels(raw),driving:raw?.driving===true},1);
  return collectionCar({...getCar(traffic[index]),color:colors[index]},{
    bodykit:0,spoiler:0,wheels:0,traffic:true,patrol:index===6,driving:raw?.driving===true
  },0);
}

// Project the same meshes to a small depth buffer on clients without WebGL.
// Cached poses keep the per-frame work independent of triangle count.
export function rasterCar(meshes,angle,high=true,front=false,zoom=1,pitch,wheelDistance=0){
  const studioRaster=typeof high==='number',w=studioRaster?Math.round(limit(high,160,1024)):high?480:220,h=Math.round(w*.69),out=pad(w,h),ctx=out.getContext('2d');
  const depth=new Float32Array(w*h).fill(1e5),image=ctx.createImageData(w,h),pix=image.data;
  const cs=Math.cos(angle),sn=Math.sin(angle),dist=6.55;
  const tilted=Number.isFinite(pitch),p=tilted?limit(pitch,.14,.67):0;
  const eye=tilted?.75+dist*Math.tan(p):2.32,cp=tilted?Math.cos(p):.972,sp=tilted?Math.sin(p):.233;
  function project(x,y,z){
    const dx=x*cs+z*sn,dz=z*cs-x*sn;
    const zc=dist-dz,ya=eye-y;
    const k=zc*cp+ya*sp;
    return [w*.5+w*1.93*zoom*dx/k,h*(zoom===1?.338:.44)+w*1.93*zoom*(ya*cp-zc*sp)/k,k];
  }
  for(const {key,geo,wheel} of meshes){
    const data=geo.attributes.position.array,rgb=geo.attributes.color.array;
    const roll=wheel&&wheelDistance?wheelTransform(wheel,wheelDistance):null,rc=roll?Math.cos(roll.angle):1,rs=roll?Math.sin(roll.angle):0;
    for(let i=0;i<data.length;i+=9){
      const p=j=>roll?project(data[j],data[j+1]*rc-data[j+2]*rs+roll.y,data[j+1]*rs+data[j+2]*rc+roll.z):project(data[j],data[j+1],data[j+2]);
      const a=p(i),b=p(i+3),c=p(i+6);
      const den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);
      if(Math.abs(den)<.0001)continue;
      const l=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),r=Math.min(w,Math.ceil(Math.max(a[0],b[0],c[0])));
      const u=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),d=Math.min(h,Math.ceil(Math.max(a[1],b[1],c[1])));
      const normal=geo.attributes.normal.array,ny=Math.abs(normal[i+1]*rc-normal[i+2]*rs),nx=Math.abs(normal[i]);
      const light=key==='light'?1.18:.68+ny*.37-nx*.15;
      const channels=[0,1,2].map(k=>255*Math.pow(rgb[i+k],.455));
      // Only the showroom raster interpolates smooth normals / highlights.
      // Keep old inexpensive shading for on-road software renderer.
      let shadeA,shadeB,shadeC,specA,specB,specC;
      if(studioRaster){
        const gloss=key==='alloy'?103:key==='glass'||key==='lens'?76:key==='coat'?64:key==='rubber'?8:key==='carbon'?26:19;
        const material=(j)=>{
          const x=normal[j]*cs+normal[j+2]*sn,y=normal[j+1],z=normal[j+2]*cs-normal[j]*sn;
          const keyLight=Math.max(0,x*.36+y*.82+z*.44),fillLight=Math.max(0,-x*.72+y*.45+z*.35);
          const shade=key==='light'?1.18:.53+keyLight*.55+fillLight*.21+Math.max(0,y)*.12;
          const spec=key==='light'?0:gloss*(Math.max(0,x*.28+y*.57+z*.77)**18+Math.max(0,-x*.68+y*.27+z*.68)**23*.44);
          return [shade,spec]
        };
        [shadeA,specA]=material(i);[shadeB,specB]=material(i+3);[shadeC,specC]=material(i+6);
      }
      for(let y=u;y<d;y++)for(let x=l;x<r;x++){
        const af=((b[1]-c[1])*(x+.5-c[0])+(c[0]-b[0])*(y+.5-c[1]))/den;
        const bf=((c[1]-a[1])*(x+.5-c[0])+(a[0]-c[0])*(y+.5-c[1]))/den;
        const cf=1-af-bf;
        if(af<-.00001||bf<-.00001||cf<-.00001)continue;
        const zi=a[2]*af+b[2]*bf+c[2]*cf,idx=y*w+x;if(zi>depth[idx])continue;
        depth[idx]=zi;
        const edge=(x/w-.5),streak=Math.pow(Math.max(0,Math.sin(32*edge+13*y/h+ny*3)),10);
        const glaze=key==='glass',shade=key==='carbon'?13*((x+y>>1)&1):0;
        const spec=key==='light'?0:(glaze?57:8+ny*38+nx*24)*streak;
        if(studioRaster){
          const lit=af*shadeA+bf*shadeB+cf*shadeC,highlight=af*specA+bf*specB+cf*specC+(key==='coat'||glaze?spec*.27:0);
          pix[idx*4]=channels[0]*lit+highlight*.97+shade;
          pix[idx*4+1]=channels[1]*lit+highlight*1.02+shade;
          pix[idx*4+2]=channels[2]*lit+highlight*1.10+shade+3;
        }else{
          pix[idx*4]=channels[0]*light+spec*(edge>0?1.4:.3)+shade;
          pix[idx*4+1]=channels[1]*light+spec*(edge>0?.4:1.5)+shade;
          pix[idx*4+2]=channels[2]*light+spec*1.7+shade+6+ny*9;
        }
        pix[idx*4+3]=255;
      }
    }
  }
  ctx.putImageData(image,0,0);return out;
}

// Small, lazy-rendered canvas for garage cards, independent of WebGL availability.
const previews=new Map();
export function carPreview(id,angle=.31,visuals={}){
  const carId=getCar(id).id,key=carId+':'+visualKey(visuals)+finishKey(visuals);
  if(angle===.31&&previews.has(key))return previews.get(key);
  const meshes=vehicle(carId,visuals);
  try{
    const c=rasterCar(meshes,angle,false,false,.62);
    if(angle===.31){previews.set(key,c);if(previews.size>32)previews.delete(previews.keys().next().value)}
    return c;
  }finally{for(const {geo} of meshes)geo.dispose()}
}
