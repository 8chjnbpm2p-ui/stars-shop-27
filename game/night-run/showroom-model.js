import {finishLevels} from './coachwork.js?v=1';
import {collectionCar} from "./collection.js?v=1";
import * as T from '../../game2/three.module.js';
import {limit} from './sim.js?v=8';
import {getCar} from './car-catalog.js?v=2';
import {normalizeVisuals,visualKey,rasterCar} from './garage.js?v=10';
// Dedicated display models. The race vehicle geometry and collision footprint
// are deliberately independent from this showroom art direction.
// Dimensions are in the model's local units; z is front-to-rear. Each
// body profile is a genuinely separate loft with a different plan/side view.
const styles={
 classic:{w:1.00,l:1.00,roof:1.34,cabinBase:.88,wb:1,wh:1,wing:'sport',trim:0x192530,
  body:[[.91,.64],[1.00,.69],[1.03,.78],[.96,.80],[.94,.82],[1.03,.91],[1.05,.93],[1,.89],[.91,.77]],cabin:[[-1.04,.84,.80],[-.30,.69,1.30],[.24,.67,1.34],[.60,.68,1.31],[1.57,.88,.92]]},
 hatch:{w:.90,l:.83,roof:1.59,cabinBase:.88,wb:1.15,wh:.96,wing:'hatch',trim:0x202936,
  body:[[.85,.69],[.96,.78],[1.00,.86],[.96,.87],[.97,.87],[1.00,.89],[.99,.88],[.97,.87],[.89,.82]],cabin:[[-1.20,.84,.86],[-.60,.73,1.54],[-.19,.73,1.59],[1.39,.76,1.58],[1.78,.85,.89]]},
 rally:{w:1.04,l:.95,roof:1.53,cabinBase:.88,wb:1.06,wh:1.06,wing:'rally',trim:0xfff5e1,
  body:[[.94,.73],[1.01,.77],[1.09,.89],[1.01,.87],[.96,.89],[1.10,.94],[1.10,.95],[1.00,.90],[.91,.80]],cabin:[[-1.31,.86,.88],[-.65,.73,1.49],[-.22,.72,1.53],[.66,.72,1.51],[1.42,.87,.95]]},
 muscle:{w:1.10,l:1.10,roof:1.35,cabinBase:.88,wb:1.01,wh:1.05,wing:'lip',trim:0x202632,
  body:[[1.03,.83],[1.06,.87],[1.08,.90],[1.06,.88],[.99,.87],[1.08,.94],[1.10,.96],[1.07,.92],[1.01,.86]],cabin:[[-.52,.87,.88],[-.02,.76,1.31],[.42,.73,1.35],[.78,.74,1.32],[1.50,.88,.97]]},
 suv:{w:1.10,l:1.10,roof:2.02,cabinBase:.87,wb:1.08,wh:1.19,wing:null,trim:0x182332,
  body:[[1.0,.99],[1.02,1.04],[1.03,1.10],[1.00,1.08],[1.00,1.08],[1.04,1.10],[1.04,1.10],[1.02,1.08],[.99,1.04]],cabin:[[-1.29,.88,1.10],[-.90,.82,1.93],[-.55,.82,2.02],[1.38,.82,2.00],[1.80,.87,1.10]]},
 pickup:{w:1.09,l:1.16,roof:1.91,cabinBase:.87,wb:1.10,wh:1.17,wing:null,trim:0x343a44,
  body:[[1.00,.99],[1.05,1.02],[1.06,1.08],[1.00,1.06],[.97,1.04],[1.02,.85],[1.05,.83],[1.03,.83],[.97,.79]],cabin:[[-1.36,.88,1.08],[-.98,.79,1.85],[-.62,.78,1.91],[.03,.78,1.90],[.42,.85,1.02]]},
 roadster:{w:.98,l:.90,roof:1.09,cabinBase:.79,wb:1.03,wh:.93,wing:null,trim:0xc5cbd0,
  body:[[.80,.53],[.95,.62],[1.04,.75],[.90,.68],[.86,.67],[1.02,.79],[1.02,.79],[.94,.75],[.83,.65]],cabin:[[-1.39,.76,.75],[-.70,.65,1.09],[-.54,.62,1.10],[-.39,.62,1.09],[.02,.74,.78]],open:true},
 touring:{w:1.01,l:1.08,roof:1.52,cabinBase:.88,wb:1.09,wh:1.01,wing:'wagon',trim:0x243347,
  body:[[.93,.69],[.98,.75],[1.02,.83],[.96,.86],[.96,.86],[1.02,.87],[1.04,.88],[1.01,.86],[.97,.82]],cabin:[[-1.20,.84,.86],[-.64,.73,1.47],[-.27,.72,1.52],[1.44,.72,1.51],[1.81,.89,.87]]},
 wedge:{w:1.08,l:1.03,roof:1.15,cabinBase:.82,wb:1.08,wh:.96,wing:'split',trim:0x202530,
  body:[[.73,.46],[.96,.52],[1.04,.63],[.99,.70],[.91,.72],[1.10,.81],[1.12,.88],[1.07,.84],[.96,.72]],cabin:[[-1.44,.82,.70],[-.73,.63,1.02],[-.12,.61,1.15],[.51,.61,1.12],[1.62,.85,.89]]},
 retro:{w:.95,l:.97,roof:1.42,cabinBase:.84,wb:.93,wh:1.03,wing:null,trim:0xd6c7ae,
  body:[[.70,.77],[.89,.79],[1.04,.82],[.98,.78],[.93,.78],[1.04,.83],[.99,.86],[.87,.81],[.72,.66]],cabin:[[-1.05,.80,.79],[-.46,.68,1.36],[.04,.65,1.42],[.55,.65,1.38],[1.33,.79,.85]]},
 hyper:{w:1.13,l:1.05,roof:1.16,cabinBase:.76,wb:1.13,wh:1.01,wing:'hyper',trim:0x192132,
  body:[[.80,.50],[.99,.58],[1.05,.72],[.92,.71],[.82,.70],[1.14,.91],[1.12,.93],[1.00,.87],[.94,.75]],cabin:[[-1.46,.70,.69],[-.43,.51,1.10],[.04,.48,1.16],[.64,.49,1.12],[1.48,.76,.90]]},
 prototype:{w:1.20,l:1.13,roof:1.09,cabinBase:.46,wb:1.17,wh:.98,wing:'prototype',trim:0xffc332,
  body:[[.94,.43],[1.03,.55],[1.06,.75],[.86,.61],[.78,.58],[1.14,.82],[1.13,.86],[1.09,.73],[1.02,.58]],cabin:[[-1.10,.42,.65],[-.61,.35,1.02],[-.12,.34,1.09],[.45,.35,1.04],[1.02,.45,.80]]}
};
const colors=[0xee3149,0xe8efff,0x307de2,0x40c8af,0xa577ef,0xffbe08,0xf7faff];
// Bespoke six-sided body loft, flared fenders, louvres, rear aerofoil and LED segments.
// For inexpensive traffic all triangles are packed into one vertex-coloured geometry.
export function showroomVehicle(type,carOrVisuals,visuals){
  // Both vehicle(carId,visuals) and vehicle(type,carId,visuals) are supported.
  if(typeof carOrVisuals==='string')type=carOrVisuals;
  const raw=typeof carOrVisuals==='string'?visuals:carOrVisuals??visuals;
  const opts=normalizeVisuals(raw);
  const car=typeof type==='string'?getCar(type):null;
  if(car?.kind==='collection')return collectionCar(car,{...opts,...finishLevels(raw)},raw?.lite?0:2);
  const hero=!!car||type===5,police=type===6,kind=car?.kind||'classic',shape=styles[kind]||styles.classic;
  const {bodykit,spoiler,wheels}=hero?opts:{bodykit:0,spoiler:0,wheels:0};
  const showroom=true; // extra materials/geometry stay out of racing traffic
  const liteShow=raw?.lite===true; // interior is hidden by the software raster anyway
  const buckets={};
  const color=car?car.color:(colors[type]??colors[5]),black=0x121723,dark=0x242935,metal=0xb5c2ce;
  const group=hero?'coat':'flat',tail=hero?0xff1744:0xff1337;
  let wheelCenter=null;const wh=shape.wh,wb=shape.wb;
  const zmap=z=>{const a=Math.abs(z),direction=Math.sign(z);return direction*(a<1.39?a*wb:1.39*wb+(a-1.39)*(2.22-1.39*wb)/.83)*shape.l};
  const unit=(x,y,z)=>{const l=Math.hypot(x,y,z)||1;return [x/l,y/l,z/l]};
  function tri(a,b,c,col,k='flat',normals=null){
    let batch=buckets[k]??={pos:[],rgb:[],uv:[]};
    const rgb=new T.Color(col);
    const points=[a,b,c];
    for(let i=0;i<points.length;i++){
      const p=points[i],wy=wheelCenter===null?p[1]:p[1]*wh,wz=wheelCenter===null?p[2]:wheelCenter+(p[2]-wheelCenter)*wh,
        v=[p[0]*shape.w,wy,zmap(wz)];
      if(normals?.[i]){const n=normals[i],smooth=shape?unit(n[0]/shape.w,n[1],n[2]/shape.l):n;(batch.smooth??=[]).push(batch.pos.length,...smooth)}
      batch.pos.push(...v);batch.rgb.push(rgb.r,rgb.g,rgb.b);
      batch.uv.push((v[0]+v[1]*.24)*1.7,(v[2]+v[1]*.83)*1.5);
    }
  }
  function quad(a,b,c,d,col,k,n=null){tri(a,b,c,col,k,n?[n[0],n[1],n[2]]:null);tri(a,c,d,col,k,n?[n[0],n[2],n[3]]:null)}
  function box(x,y,z,w,h,l,col,k='flat',tilt=0){
    const p=[];
    for(let i=0;i<8;i++){
      const a=(i&1?.5:-.5)*w,b=(i&2?.5:-.5)*h;
      p.push([x+a,y+b+a*tilt,z+(i&4?.5:-.5)*l]);
    }
    for(const f of [[0,2,3,1],[4,5,7,6],[0,1,5,4],[2,6,7,3],[0,4,6,2],[1,3,7,5]])
      quad(...f.map(i=>p[i]),col,k);
  }
  function tube(x,y,z,r,deep,col,side=false,num=16,k='flat'){
    const point=(a,offset)=>side?[x+offset,y+Math.sin(a)*r,z+Math.cos(a)*r]:[x+Math.cos(a)*r,y+Math.sin(a)*r,z+offset];
    for(let i=0;i<num;i++){
      let a=i*2*Math.PI/num,b=(i+1)*2*Math.PI/num;
      const [v,w,u,t]=[point(a,-deep),point(a,deep),point(b,deep),point(b,-deep)];
      const normal=v=>side?[0,Math.sin(v),Math.cos(v)]:[Math.cos(v),Math.sin(v),0];
      quad(v,w,u,t,col,k,hero&&num>=16?[normal(a),normal(a),normal(b),normal(b)]:null);
      tri(w,u,side?[x+deep,y,z]:[x,y,z+deep],col,k);tri(v,t,side?[x-deep,y,z]:[x,y,z-deep],col,k);
    }
  }
  const body=[-2.22,-1.99,-1.5,-.78,.26,1.15,1.68,2.02,2.14].map((z,i)=>[z,...shape.body[i]]);
  // Subdivide only the player's/showroom body. NPCs retain the old compact mesh.
  // Rounded cross-section shoulders and flowing longitudinal panels replace the
  // very broad planar faces without introducing individual draw calls.
  let rounded=hero?body.flatMap((p,i)=>{
    if(i===body.length-1)return [p];
    const a=body[Math.max(0,i-1)],b=body[i+1],c=body[Math.min(body.length-1,i+2)];
    return (showroom?[0,.25,.5,.75]:[0,1/3,2/3]).map(t=>{
      const smooth=k=>{
        const m0=(b[k]-a[k])*.5,m1=(c[k]-p[k])*.5,t2=t*t,t3=t2*t;
        return limit((2*t3-3*t2+1)*p[k]+(t3-2*t2+t)*m0+(-2*t3+3*t2)*b[k]+(t3-t2)*m1,Math.min(p[k],b[k]),Math.max(p[k],b[k]));
      };
      return [p[0]+(b[0]-p[0])*t,smooth(1),smooth(2)];
    });
  }):body;
  // Add exact arch stations only to hero meshes, so the tyre openings are part of the body rather than rings pasted on the surface.
  if(hero){const original=rounded.slice(),extra=[];const zs=[...[-1.39,1.38].flatMap(center=>Array.from({length:15},(_,i)=>center+.365*wh*Math.cos(i/14*Math.PI))),...(shape.open?[-.53,.68]:kind==='pickup'?[.60,1.89]:[])];for(const z of zs){let a=original[0],b=original[1];
    for(let j=1;j<original.length;j++)if(z<=original[j][0]){a=original[j-1];b=original[j];break}
    const t=limit((z-a[0])/(b[0]-a[0]),0,1);extra.push([z,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]);
  }rounded=original.concat(extra).sort((a,b)=>a[0]-b[0]).filter((p,i,all)=>!i||p[0]-all[i-1][0]>.00001)}
  // Rounded crown catches continuous studio highlights instead of broad planar faces.
  const crownStrength={classic:.044,hatch:.025,rally:.05,muscle:.075,suv:.040,pickup:.042,roadster:.035,touring:.03,wedge:.022,retro:.04,hyper:.055,prototype:.06};
  const crown=z=>(crownStrength[kind]||.034)*Math.exp(-(((z+1.27)/.78)**2));
  const section=(w,h,z)=>hero?[
    [-w*.84,.14],[-w*.94,Math.min(.19,h*.44)],[-w*.986,Math.min(.27,h*.53)],[-w,Math.min(.35,h*.61)],[-w,h*.65],[-w*.987,h*.80],
    [-w*.95,h*.93],[-w*.86,h],[-w*.69,h+.022],[-w*.40,h+.03+crown(z)*.5],[0,h+.033+crown(z)],
    [w*.40,h+.03+crown(z)*.5],[w*.69,h+.022],[w*.86,h],[w*.95,h*.93],[w*.987,h*.80],
    [w,h*.65],[w,Math.min(.35,h*.61)],[w*.986,Math.min(.27,h*.53)],[w*.94,Math.min(.19,h*.44)],[w*.84,.14]
  ]:[[-w*.84,.14],[-w,.35],[-w,h*.81],[-w*.86,h],[-w*.59,h+.025],[w*.59,h+.025],[w*.86,h],[w,h*.81],[w,.35],[w*.84,.14]];
  // A gently swept bumper face continues the rounded body, rather than boxes
  // suspended ahead of the nose. The recesses are cut out of these end caps.
  const faceZ=(x,y,rear)=>{const b=shape.body[rear?8:0],w=b[0],base=rear?2.14:-2.22;
    const sweep=['suv','pickup','muscle','rally'].includes(kind)?.045:kind==='retro'?.18:.13;
    return base+(rear?-1:1)*(sweep*Math.pow(Math.abs(x)/w,3)+.025*((y-b[1]*.62)/.40)**2)};
  const rings=rounded.map(([z,w,h],i)=>{
    const profile=section(w,h,z),delta=Math.min(Math.abs(z+1.39),Math.abs(z-1.38)),radius=.365*wh;
    const arch=hero&&delta<radius?.346*wh+Math.sqrt(radius*radius-delta*delta):0;
    let archX=w;
    if(arch>.14){
      const side=profile.slice(0,11);
      for(let j=1;j<side.length;j++)if(arch<=side[j][1]){
        const a=side[j-1],b=side[j],f=limit((arch-a[1])/(b[1]-a[1]),0,1);
        archX=Math.abs(a[0]+(b[0]-a[0])*f);break;
      }
    }
    return profile.map(([a,b])=>{
      if(arch>b&&arch>.14&&Math.abs(a)>w*.70)return [Math.sign(a)*archX,arch,z];
      return [a,b,hero&&(i===0||i===rounded.length-1)?faceZ(a,b,i>0):z];
    });
  });
  const signedArea=poly=>poly.reduce((a,p,i)=>{const q=poly[(i+1)%poly.length];return a+p[0]*q[1]-p[1]*q[0]},0);
  const ccw=p=>signedArea(p)>0?p:p.slice().reverse();
  function clip(poly,a,b,inside){
    const dist=p=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
    const result=[];
    for(let i=0;i<poly.length;i++){
      const p=poly[i],q=poly[(i+1)%poly.length],dp=dist(p),dq=dist(q),
        keep=inside?dp>=-1e-8:dp<=1e-8,next=inside?dq>=-1e-8:dq<=1e-8;
      if(keep)result.push(p);
      if(keep!==next){const t=dp/(dp-dq);result.push([p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t])}
    }return result;
  }
  function subtract(poly,hole){
    let remainder=poly,parts=[];
    for(let i=0;i<hole.length&&remainder.length>=3;i++){
      const a=hole[i],b=hole[(i+1)%hole.length],outer=clip(remainder,a,b,false);
      if(outer.length>=3&&Math.abs(signedArea(outer))>.000001)parts.push(outer);
      remainder=clip(remainder,a,b,true);
    }return parts;
  }
  function fascia(ring,rear){
    const dir=rear?-1:1,cap0=ccw(ring.map(p=>p.slice(0,2))),
      roundedRect=(l,b,r,t,rad=.018)=>[[l+rad,b],[r-rad,b],[r,b+rad],[r,t-rad],[r-rad,t],[l+rad,t],[l,t-rad],[l,b+rad]],
      fh=shape.body[rear?8:0][1],fw=shape.body[rear?8:0][0],fx=fw/.91,fy=(fh-.14)/((rear?.77:.64)-.14),
      native=p=>[p[0]*fx,.14+(p[1]-.14)*fy], inv=p=>[p[0]/fx,.14+(p[1]-.14)/fy],
      pt=(p,d=0)=>{const [x,y]=native(p);return [x,y,faceZ(x,y,rear)+dir*d]},
      patch=(polygon,d,col,k='flat')=>{for(let i=1;i<polygon.length-1;i++)tri(pt(polygon[0],d),pt(polygon[rear?i:i+1],d),pt(polygon[rear?i+1:i],d),col,k)},
      ellipse=(x,y,rx,ry,n=14)=>Array.from({length:n},(_,i)=>[x+rx*Math.cos(i/n*Math.PI*2),y+ry*Math.sin(i/n*Math.PI*2)]);
    const cap=cap0.map(inv),openings=[];
    const lampStyle=kind==='retro'?'round':kind==='muscle'?'quad':['wedge','hyper','prototype'].includes(kind)?'blade':['suv','pickup'].includes(kind)?'tower':kind==='hatch'?'swept':kind==='rally'?'rect':'projector';
    for(const sign of [-1,1]){
      const sym=p=>ccw(p.map(([x,y])=>[sign*x,y]));
      const lamp=rear?[[.30,.584],[.69,.584],[.78,.61],[.78,.697],[.72,.724],[.32,.724],[.27,.688],[.27,.618]]:
        lampStyle==='blade'?[[.32,.438],[.72,.450],[.79,.477],[.77,.535],[.68,.546],[.30,.510],[.28,.478]]:
        lampStyle==='tower'?roundedRect(.51,.418,.78,.568,.014):lampStyle==='swept'?[[.30,.426],[.70,.438],[.78,.498],[.72,.561],[.60,.569],[.27,.501],[.27,.456]]:lampStyle==='rect'?roundedRect(.27,.435,.78,.55,.014):lampStyle==='round'?ellipse(.55,.50,.21,.077):
        [[.29,.429],[.70,.435],[.78,.469],[.77,.549],[.70,.572],[.33,.564],[.28,.535],[.27,.465]];
      openings.push({poly:sym(lamp),type:'lamp',sign});
      if(!rear)openings.push({poly:sym(roundedRect(.52,.222,.77,.333,.023)),type:'intake',sign});
    }
    openings.push({poly:rear?roundedRect(-.28,.415,.28,.535,.023):roundedRect(-.46,.237,.46,['suv','pickup'].includes(kind)?.54:kind==='muscle'?.408:.388,.035),type:rear?'plate':'grille'});
    // Only use openings completely inside the outer painted skin.
    const valid=openings.filter(({poly})=>poly.every(p=>cap.every((a,i)=>{const b=cap[(i+1)%cap.length];return (b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])>=-1e-7})));
    let parts=[cap];
    for(const {poly} of valid)parts=parts.flatMap(p=>subtract(p,poly));
    for(const p of parts)patch(p,0,color,group);
    for(const {poly,type,sign} of valid){
      const center=poly.reduce((a,p)=>[a[0]+p[0]/poly.length,a[1]+p[1]/poly.length],[0,0]),
        inset=f=>poly.map(p=>[center[0]+(p[0]-center[0])*f,center[1]+(p[1]-center[1])*f]),
        inside=inset(.90),depth=type==='lamp'?.035:.047;
      for(let i=0;i<poly.length;i++){const j=(i+1)%poly.length;
        quad(pt(poly[i],0),pt(poly[j],0),pt(inside[j],depth),pt(inside[i],depth),0x283340,'trim')}
      patch(inside,depth,type==='lamp'?0x24374a:0x121b25,'flat');
      const ornament=(p,col,k='flat')=>patch(p,depth-.006,col,k);
      if(type==='lamp'){
        if(rear){
          if(lampStyle==='round'||lampStyle==='quad'){
            for(const x of [.42,.63]){ornament(ellipse(sign*x,.654,.066,.048),0x991d34);ornament(ellipse(sign*x,.654,.050,.036),0xe4324c,'light')}
          }else{
            ornament(roundedRect(sign<0?-.715:.325,.622,sign<0?-.325:.715,.683,.019),0xaa1832,'flat');
            ornament(roundedRect(sign<0?-.701:.339,.651,sign<0?-.339:.701,.674,.008),0xff5161,'light');
          }
        }else if(lampStyle==='tower'){
          for(const y of [.462,.521]){ornament(roundedRect(sign<0?-.73:.56,y-.018,sign<0?-.56:.73,y+.018,.009),0xb7c9d6);ornament(roundedRect(sign<0?-.70:.59,y-.009,sign<0?-.59:.70,y+.009,.005),0xe7eff4,'light')}
        }else if(lampStyle==='blade'){
          ornament(roundedRect(sign<0?-.70:.35,.477,sign<0?-.35:.70,.503,.01),0xbccedb,'flat');
          ornament(roundedRect(sign<0?-.70:.35,.501,sign<0?-.35:.70,.519,.008),0xc8e5f0,'light');
        }else if(lampStyle==='round'){
          ornament(ellipse(sign*.55,.50,.107,.061),0x96a6b3);ornament(ellipse(sign*.55,.50,.073,.043),0xcbdbe5,'light');
        }else{
          for(const x of [.410,.609]){
            ornament(ellipse(sign*x,.500,.068,.045),0xa1b2c3,'flat');
            ornament(ellipse(sign*x,.500,.046,.033),0x576c83,'flat');
            ornament(ellipse(sign*x,.500,.028,.021),0xd8e8ef,'light');
          }
          ornament(roundedRect(sign<0?-.70:.35,.535,sign<0?-.35:.70,.547,.005),0xc9dbe6,'light');
        }
        // Transparent cover is a single shared lens recessed just below the
        // surrounding paint. Software/racing renderers show the same internals.
        if(showroom&&!liteShow)patch(inset(.96),.005,rear?0x773445:0x9eb2c1,'lens');
      }else if(type==='grille'||type==='intake'){
        const minX=Math.min(...inside.map(p=>p[0])),maxX=Math.max(...inside.map(p=>p[0])),minY=Math.min(...inside.map(p=>p[1])),maxY=Math.max(...inside.map(p=>p[1]));
        for(let i=1;i<=3;i++){
          const y=minY+(maxY-minY)*i/4;
          ornament(roundedRect(minX+.012,y-.006,maxX-.012,y+.006,.004),0x415161);
        }
      }else ornament(roundedRect(-.215,.449,.215,.500,.01),0x65717e);
    }
  }
  const ringNormal=(i,j)=>{
    const r=rings[i],a=r[(j+r.length-1)%r.length],b=r[(j+1)%r.length];
    const c=rings[Math.max(0,i-1)][j],d=rings[Math.min(rings.length-1,i+1)][j];
    const u=[d[0]-c[0],d[1]-c[1],d[2]-c[2]],v=[b[0]-a[0],b[1]-a[1],0];
    return unit(-u[2]*v[1],u[2]*v[0],u[0]*v[1]-u[1]*v[0]);
  };
  for(let n=0;n<rings.length;n++){
    const ring=rings[n],prev=rings[n-1];
    if(prev)for(let i=0;i<ring.length;i++){
      const j=(i+1)%ring.length;
      // The roadster has an actual open cockpit rather than a painted roof/deck.
      const open=shape.open&&rounded[n-1][0]>=-.53001&&rounded[n][0]<=.68001||kind==='pickup'&&rounded[n-1][0]>=.59999&&rounded[n][0]<=1.89001;
      if(open&&i>=8&&i<12){
        const lower=v=>[v[0]*.94,kind==='pickup'?.69:.48,v[2]];
        if(i===8)quad(prev[i],ring[i],lower(ring[i]),lower(prev[i]),0x26323d,'interior');
        if(i===11)quad(prev[j],ring[j],lower(ring[j]),lower(prev[j]),0x26323d,'interior');
        quad(lower(prev[i]),lower(ring[i]),lower(ring[j]),lower(prev[j]),0x202935,'interior');
        if(Math.abs(prev[i][2]-(kind==='pickup'?.60:-.53))<.001)quad(prev[i],prev[j],lower(prev[j]),lower(prev[i]),0x26323d,'interior');
        if(Math.abs(ring[i][2]-(kind==='pickup'?1.89:.68))<.001)quad(ring[i],ring[j],lower(ring[j]),lower(ring[i]),0x26323d,'interior');continue;
      }
      quad(prev[i],ring[i],ring[j],prev[j],color,group,hero?[ringNormal(n-1,i),ringNormal(n,i),ringNormal(n,j),ringNormal(n-1,j)]:null);
    }
    if(!hero)for(let i=1;i<ring.length-1;i++)tri(ring[0],ring[i],ring[i+1],color,group);
    else if(n===0||n===rings.length-1)fascia(ring,n>0);
  }
  function bodyAt(z){
    let [a,b]=[rounded[0],rounded[rounded.length-1]];
    for(let i=1;i<rounded.length;i++)if(z<=rounded[i][0]){a=rounded[i-1];b=rounded[i];break}
    const t=limit((z-a[0])/(b[0]-a[0]||1),0,1);
    return {w:a[1]+(b[1]-a[1])*t,h:a[2]+(b[2]-a[2])*t};
  }
  function hoodY(z,x){
    const {w,h}=bodyAt(z),f=limit(Math.abs(x)/w,0,1),r=crown(z);
    const points=[[0,h+.033+r],[.4,h+.03+r*.5],[.69,h+.022],[.86,h],[.95,h*.93],[1,h*.65]];
    for(let i=1;i<points.length;i++)if(f<=points[i][0]){const a=points[i-1],b=points[i];return a[1]+(b[1]-a[1])*(f-a[0])/(b[0]-a[0])}
    return h;
  }
  function bodySide(z,y){
    const {w,h}=bodyAt(z),side=section(w,h,z).slice(0,11);
    for(let i=1;i<side.length;i++)if(y<=side[i][1]){
      const a=side[i-1],b=side[i],f=limit((y-a[1])/(b[1]-a[1]||1),0,1);
      return Math.abs(a[0]+(b[0]-a[0])*f)+.014;
    }
    return w*.65+.014;
  }
  function seam(sign,path,thickness=.016,col=0x1d2634){
    for(let i=1;i<path.length;i++){
      const [y0,z0]=path[i-1],[y1,z1]=path[i],dy=y1-y0,dz=z1-z0,l=Math.hypot(dy,dz)||1;
      const oy=dz/l*thickness*.5,oz=-dy/l*thickness*.5;
      const at=(y,z)=>[sign*bodySide(z,y),y,z];
      quad(at(y0-oy,z0-oz),at(y0+oy,z0+oz),at(y1+oy,z1+oz),at(y1-oy,z1-oz),col);
    }
  }
  const roof=shape.roof;
  const glass=showroom?0x52718f:0x162643;
  let top;
  const cabin=shape.cabin;
  const cabinBase=shape.cabinBase;
  const sill=z=>Math.min(hoodY(z,cabinBase)+.016,roof-.09);
  for(const [z,w,h] of cabin){
    const y=sill(z),p=[[-cabinBase,y,z],[-w,Math.max(y,h-.062),z],[-w*.86,Math.max(y+.006,h),z],[w*.86,Math.max(y+.006,h),z],[w,Math.max(y,h-.062),z],[cabinBase,y,z]];
    if(top)for(let i=0;i<5;i++){
      let trim=i===1||i===3||i===2&&z>=0&&z<1;
      if(shape.open&&z>cabin[1][0])continue;
      quad(top[i],p[i],p[i+1],top[i+1],trim?color:glass,trim?group:'glass');
    }
    top=p;
  }
  if(hero){
    // Windshield rubber seals, slim pillars, door-window trim and twin wipers.
    const a=cabin[0],b=cabin[1],topPoint=(t,x,offset=.011)=>{
      const w=a[1]+(b[1]-a[1])*t,h=a[2]+(b[2]-a[2])*t,z=a[0]+(b[0]-a[0])*t;
      return [w*.86*x,h+offset,z-.005];
    };
    for(const sign of [-1,1]){
      quad(topPoint(.015,sign*.91),topPoint(.015,sign*.99),topPoint(.985,sign*.99),topPoint(.985,sign*.91),black);
      // A restrained tinted highlight inside each edge of the windshield.
      
      quad(topPoint(.075,sign*.84,.015),topPoint(.075,sign*.82,.015),topPoint(.19,sign*.12,.018),topPoint(.19,sign*.10,.018),black);
      
      const mid=cabin[2],z=mid[0],w=mid[1],h=mid[2];
      if(!shape.open)quad([sign*(cabinBase+.009),sill(z),z-.023],[sign*(w+.009),h-.061,z-.023],[sign*(w+.009),h-.061,z+.023],[sign*(cabinBase+.009),sill(z),z+.023],black);
      // The window sill follows the cabin profile, not a floating rectangle.
      for(let i=1;i<cabin.length;i++){
        const z0=cabin[i-1][0],z1=cabin[i][0];
        if(!shape.open)quad([sign*(cabinBase+.012),sill(z0),z0],[sign*(cabinBase+.012),sill(z0)+.017,z0],
             [sign*(cabinBase+.012),sill(z1)+.017,z1],[sign*(cabinBase+.012),sill(z1),z1],0x293848);
      }
    }
    quad(topPoint(.02,-.99),topPoint(.02,.99),topPoint(.075,.99),topPoint(.075,-.99),black);
    quad(topPoint(.94,-.98),topPoint(.94,.98),topPoint(.99,.98),topPoint(.99,-.98),black);
  }
  if(showroom){
    // Visible hood shut-lines and model-specific forged vents following the
    // real curved surface, not flat decals painted in screen space.
    const hp=(x,z,dy=.017)=>[x,hoodY(z,x)+dy,z];
    const topLine=(path,thickness=.016,col=0x4a5361)=>{
      for(let i=1;i<path.length;i++){
        const [x0,z0]=path[i-1],[x1,z1]=path[i],dx=x1-x0,dz=z1-z0,l=Math.hypot(dx,dz)||1;
        const ox=dz/l*thickness*.5,oz=-dx/l*thickness*.5;
        quad(hp(x0-ox,z0-oz),hp(x0+ox,z0+oz),hp(x1+ox,z1+oz),hp(x1-ox,z1-oz),col,'trim');
      }
    };
    const bonnetEnd=limit(cabin[0][0]-.095,-1.62,-.80);
    for(const sign of [-1,1]){
      const x=sign*.63;

      
      if(['rally','hyper','prototype'].includes(kind)){
        const middle=((-2.08+bonnetEnd)/2),z0=middle-.15,z1=middle+.14;
        const a=sign*.32,x2=sign*.57;
        quad(hp(a,z0,.013),hp(x2,z0+.05,.013),hp(x2,z1,.013),hp(a,z1+.08,.013),0x111a26,'trim');
        for(let i=0;i<4;i++){const z=z0+.08+i*.043;topLine([[a,z],[x2,z+.025]],.020,0x556470)}
      }

    }

    if(kind==='muscle'){
      const z=bonnetEnd-.35,y=hoodY(z,0);
      // A low power bulge with a dark opening and beveled painted shoulders.
      box(0,y+.045,z,.63,.091,.41,color,'coat');
      box(0,y+.053,z-.208,.47,.057,.032,0x1b2533,'trim');
      for(let j=0;j<4;j++)box(-.17+j*.113,y+.052,z-.225,.025,.048,.009,0x65717e,'alloy');
    }

    if(!liteShow&&!shape.open){
    // Original interior visible in the physically tinted windshield. Modelled
    // upholstered seats, separate headrests, dashboard cluster and steering.
    const roofTop=roof-.085,driver=kind==='prototype'?0:-cabinBase*.40,
      cabFront=cabin[0][0],cabRear=cabin[cabin.length-1][0],
      dashZ=cabFront+(cabin[1][0]-cabFront)*.79,seatZ=limit(cabin[2][0]+.08,-.28,.30);
    const leather=kind==='retro'?0x694533:kind==='suv'||kind==='pickup'?0x293342:0x1c2834,
      stitch=kind==='retro'?0xd3a66e:kind==='rally'||kind==='prototype'?0xa9d9e3:0x4f8898;
    box(0,.82,(cabFront+cabRear)*.5,cabinBase*1.72,.065,Math.max(.55,cabRear-cabFront-.24),0x101b23,'interior');
    function seat(x,z,top){
      const base=.879,back=Math.max(base+.10,top-.10),width=kind==='prototype'?.38:.44;
      const shapeRing=(w,l,y,cz)=>[[-.5,-.35],[-.35,-.5],[.35,-.5],[.5,-.35],[.5,.35],[.35,.5],[-.35,.5],[-.5,.35]].map(([a,b])=>[x+a*w,y,cz+b*l]);
      const loft=layers=>{
        let prev;
        for(const [w,l,y,cz] of layers){
          const ring=shapeRing(w,l,y,cz);
          if(prev)for(let k=0;k<8;k++){const j=(k+1)%8;quad(prev[k],ring[k],ring[j],prev[j],leather,'interior')}
          if(!prev||y===layers[layers.length-1][2])for(let k=1;k<7;k++)tri(ring[0],ring[k],ring[k+1],leather,'interior');
          prev=ring;
        }
      };
      loft([[width*.86,.40,base-.035,z],[width,.44,base,z],[width*.93,.39,base+.048,z]]);
      loft([[width,.20,base+.02,z+.16],[width*.93,.18,back-.045,z+.22],[width*.76,.135,back,z+.24]]);
      box(x,(back+top)*.5,z+.234,width*.49,Math.max(.055,top-back),.14,leather,'interior');
      for(const sign of [-1,1]){
        box(x+sign*width*.36,base+.025,z,.025,.014,.34,stitch,'trim');
        box(x+sign*width*.31,(base+back)*.5,z+.115,.012,Math.max(.05,back-base)*.75,.012,stitch,'trim');
      }
    }
    if(kind==='prototype')seat(0,seatZ,roofTop);
    else for(const sign of [-1,1])seat(sign*cabinBase*.42,seatZ,roofTop);
    if(['suv','hatch','touring'].includes(kind)){
      const z=Math.min(cabRear-.28,seatZ+.60);
      for(const sign of [-1,1])seat(sign*cabinBase*.39,z,Math.min(roofTop-.08,1.28));
    }
    const roofAt=z=>{for(let i=1;i<cabin.length;i++)if(z<=cabin[i][0]){
      const a=cabin[i-1],b=cabin[i],t=limit((z-a[0])/(b[0]-a[0]),0,1);return a[2]+(b[2]-a[2])*t;
    }return cabin[cabin.length-1][2]};
    const dashY=Math.min(roofTop-.20,roofAt(dashZ-.11)-.19,.90+(roof-1.33)*.13);
    box(0,dashY,dashZ,cabinBase*.94,.09,.17,0x202c37,'interior');
    box(driver,dashY+.057,dashZ+.035,.29,.042,.105,0x0d1523,'trim');
    for(let i=0;i<3;i++)box(driver+(i-1)*.075,dashY+.078,dashZ+.052,.052,.010,.030,0x97e9f4,'light');
    if(kind!=='prototype'){
      box(0,dashY-.025,dashZ+.117,.20,.095,.013,0x0a1626,'trim');
      box(0,dashY-.027,dashZ+.126,.16,.052,.006,0x79a9c5,'interior');
      box(0,.93,seatZ+.02,.13,.10,.46,0x2a3641,'interior');
      box(0,1.005,seatZ-.04,.042,.08,.04,0x93a5b1,'alloy');
    }
    const steerZ=dashZ+.20,R=.126,steerY=Math.min(roofTop-.19,roofAt(steerZ)-.19,dashY+.065);
    const sp=(a,b)=>{
      const r=R+.019*Math.cos(b),y=r*Math.sin(a);
      return [driver+r*Math.cos(a),steerY+y,steerZ+y*.26+.019*Math.sin(b)]
    };
    for(let i=0;i<24;i++)for(let j=0;j<6;j++){
      const a=i/24*Math.PI*2,A=(i+1)/24*Math.PI*2,b=j/6*Math.PI*2,B=(j+1)/6*Math.PI*2;
      quad(sp(a,b),sp(A,b),sp(A,B),sp(a,B),0x1b2630,'interior');
    }
    tube(driver,steerY,steerZ,.056,.014,0x536878,false,18,'alloy');
    box(driver,steerY-.068,steerZ-.008,.034,.135,.022,0x455965,'alloy');
    box(driver,steerY+.025,steerZ+.006,.214,.024,.021,0x455965,'alloy');
    }
  }
  if(!hero){
    box(0,.655,2.144,1.8,.253,.04,black);
    box(0,.28,2.096,1.76,.267,.158,black);
    box(0,.143,2.114,1.94,.095,.27,black);
    box(0,.479,2.146,.47,.128,.04,0x191d26);
    for(let i=-2;i<=2;i++)box(i*.058,.48,2.17,.036,.056,.009,0xefece8);
  }else{
    // Painted bumper above a low integrated dark lip, not floating rods.
    box(0,.136,-2.09,1.59,.05,.20,black,'carbon');
    box(0,.145,2.04,1.60,.06,.21,black,'carbon');
  }

  for(const s of [-1,1]){
    const b=(x,y,z,w,h,l,col,k,tilt)=>box(s*x,y,z,w,h,l,col,k,(tilt||0)*s);
    if(!hero){
      b(.59,.692,2.175,.60,.068,.043,tail,'light',.055);
      b(.337,.664,2.18,.14,.046,.046,tail,'light',-.36);
      b(.64,.699,2.20,.48,.02,.008,0xffd9d3,'light',.055);
      b(.638,.497,-2.20,.43,.07,.05,0xffedcc,'light',-.11);
    }
    if(hero)b(.95,.183,0,.09,.10,2.12,black);
    else{b(.973,.183,0,.11,.124,3.94,black);b(1.008,.24,.03,.025,.035,3.8,color);}
    if(hero){
      // Authored panel shut-lines, flush metallic handles and fender vents.
      const frontDoor=[ [.70,-.83],[.67,-.60],[.33,-.43],[.29,-.20] ];
      const backDoor=[ [.29,-.20],[.29,.75],[.40,.89],[.72,.91] ];
      if(!['prototype','hyper','roadster'].includes(kind)){seam(s,frontDoor,.007);seam(s,backDoor,.008)}

      if(['suv','pickup','touring'].includes(kind))seam(s,[[.735,.22],[.48,.24],[.30,.26]],.009);
      b(bodySide(.62,.695)+.013,.695,.62,.034,.039,.18,0x253443);
      b(bodySide(.62,.695)+.018,.699,.62,.010,.014,.106,0xaeb8bd);
      if(['suv','touring'].includes(kind))b(bodySide(-.08,.695)+.013,.695,-.08,.031,.034,.17,0x586776);
      
      b(bodySide(-1.50,.51)+.01,.51,-1.50,.020,.030,.13,0xffbd63,'light');
      b(bodySide(1.57,.57)+.01,.57,1.57,.020,.024,.15,0xf7544b,'light');
      // Roof rails and bumper edge accents are intentionally subtle.
      
      if(showroom){
        // Recessed fuel door, mirror glass and polished window-edge finisher.
        tube(s*(bodySide(1.02,.64)+.014),.64,1.02,.080,.006,0x33404d,true,20,'trim');
        tube(s*(bodySide(1.02,.64)+.024),.64,1.02,.066,.005,color,true,20,'coat');
        b(1.065,.945,-.416,.125,.060,.034,0xa7c6de,'alloy');
        
        // Panel ridge catches white key lights, especially on the fenders.


      }


      b(1.01,.91,-.51,.20,.095,.14,black);
      b(1.055,.941,-.51,.126,.055,.15,color);


      if(!shape){
        if(!spoiler){b(.645,1.023,1.925,.052,.22,.14,black);
        b(.94,1.138,2.004,.045,.095,.27,black,'carbon');}
      }else{
        const trim=shape.trim;
        b(.91,.34,-.1,.08,.105,2.3,trim);
        if(['rally','muscle','retro','prototype'].includes(kind))b(.15,roof+.008,-.11,.16,.012,.59,trim,group);
        if(kind==='hatch')b(.82,1.37,1.30,.08,.25,.06,trim);
        if(kind==='suv'||kind==='pickup'){
          // Boxy body, tough rocker panels and larger visible rear lamps.
          b(.94,.38,1.72,.13,.33,.62,trim);

          b(.78,roof+.04,kind==='pickup'?-.52:.16,.058,.068,kind==='pickup'?1.04:1.72,black);
        }
        if(kind==='pickup'){
          b(.82,1.01,1.31,.154,.19,1.30,trim);
          b(.72,1.03,.86,.04,.22,.07,metal);
        }
        if(kind==='roadster'){
          b(.33,.69,.20,.38,.15,.42,0x28323d,'interior');
          b(.33,.83,.41,.32,.31,.16,0x303d47,'interior');
          b(.33,1.00,.41,.19,.12,.13,0x303d47,'interior');
          b(.43,.93,.65,.07,.21,.13,0x353e49,'alloy');
        }
        if(kind==='wedge'||kind==='hyper'||kind==='prototype'){
          b(.80,.86,1.29,.28,.035,.48,black,'carbon');
          if(kind!=='prototype')b(.94,.89,1.23,.05,.07,.54,color,group);

        }

        if(!spoiler&&['rally','hyper','prototype'].includes(kind)){
          b(.65,1.14,1.92,.075,.48,.18,black);
          b(1.02,1.35,2.01,.07,.29,.41,black,'carbon');
        }else if(!spoiler&&kind==='wedge'){
          b(.75,1.05,1.91,.54,.08,.37,trim,'carbon');
          b(.91,1.124,2.02,.08,.23,.39,black);
        }
      }
      if(bodykit){
        // Wider rocker panels and a longer front/rear splitter. Keep the
        // physical car footprint stable; this is visible bolt-on aero only.
        const width=.12+bodykit*.026;
        b(1.04,.165,.05,width,.10,3.54,black,'carbon');
        b(1.10+bodykit*.018,.19,.05,.025,.035,3.42,bodykit===3?0x55eacf:color,bodykit===3?'light':group);
        b(.83,.23,-2.16,.52,.06,.36,black,'carbon',.08);
        if(bodykit>1){
          // Scalloped riveted overfenders around each wheel (curved mesh).
          for(const cz of [-1.39,1.38]){
            const outer=.438+bodykit*.009,inner=.351,fx=1.07+bodykit*.039;
            for(let i=0;i<12;i++){
              const a=i/12*Math.PI,d=(i+1)/12*Math.PI;
              const p=(r,t,x)=>[s*x,.346+r*Math.sin(t),cz+r*Math.cos(t)];
              quad(p(outer,a,fx),p(outer,d,fx),p(inner,d,fx),p(inner,a,fx),color,group);
              quad(p(outer,a,fx),p(outer,a,1.0),p(outer,d,1.0),p(outer,d,fx),color,group);
              if(i%3===0)b(fx+.005,.346+outer*Math.sin(a+.1),cz+outer*Math.cos(a+.1),.012,.025,.025,metal);
            }
          }
          b(1.14,.42,-.57,.14,.12,.43,black,'carbon');
          b(1.17,.44,-.58,.025,.055,.29,bodykit===3?0x55eacf:color,bodykit===3?'light':group);
          b(.98,.22,2.15,.22,.11,.39,black,'carbon');
        }
        if(bodykit===3){
          // Triangular canards and a stepped diffuser visible in profile.
          tri([s*1.04,.32,-1.98],[s*1.26,.27,-2.12],[s*1.07,.27,-2.37],black,'carbon');
          tri([s*1.04,.36,-1.98],[s*1.26,.31,-2.12],[s*1.07,.31,-2.37],0x38485a);
          for(let j=0;j<4;j++)b(.51+j*.14,.15,2.22,.035,.16,.34,black,'carbon');
          for(let j=0;j<3;j++)b(1.09,.61-j*.06,1.50,.022,.035,.31,black);
        }
      }




      tube(.49*s,.205,2.055,.075,.055,metal,false,showroom?24:16,showroom?'alloy':'flat');tube(.49*s,.205,2.105,.056,.009,0x150f1c);

    }
    for(const z of [-1.39,1.38]){
      wheelCenter=z;
      if(showroom){
        // Six rounded tyre cross-section rings, with smooth normals and a
        // carbon-black rubber surface. Separate arch lip and wheel well.
        const sides=liteShow?28:40,profile=[[-.153,.278],[-.151,.312],[-.125,.339],[-.085,.347],[.085,.347],[.125,.339],[.151,.312],[.153,.278]];
        const p=(a,x,r)=>[s*(.913+x),.346+r*Math.sin(a),z+r*Math.cos(a)];
        const n=(a,k)=>{
          const a0=profile[Math.max(0,k-1)],a1=profile[Math.min(profile.length-1,k+1)],
            dx=a1[0]-a0[0],dr=a1[1]-a0[1];
          return unit(-s*dr,dx*Math.sin(a),dx*Math.cos(a));
        };
        for(let k=1;k<profile.length;k++){
          const [x0,r0]=profile[k-1],[x1,r1]=profile[k];
          for(let j=0;j<sides;j++){
            const a=j/sides*Math.PI*2,A=(j+1)/sides*Math.PI*2;
            quad(p(a,x0,r0),p(a,x1,r1),p(A,x1,r1),p(A,x0,r0),0x111821,'rubber',[n(a,k-1),n(a,k),n(A,k),n(A,k-1)]);
          }
        }
        const outer=.400+bodykit*.018,inner=.350,ax=1.045+bodykit*.025;
        const arch=(r,a,x=ax)=>{
          const yy=.346+r*Math.sin(a),zz=z+r*Math.cos(a),skin=bodySide(zz,yy);
          return [s*(Math.min(x,skin+.047)),yy,zz];
        };
        for(let j=0;j<22;j++){
          const a=j/22*Math.PI,A=(j+1)/22*Math.PI;
          quad(arch(inner,a),arch(inner,A),arch(outer,A),arch(outer,a),0x16212a,'trim');
          quad(arch(outer-.009,a,ax+.009),arch(outer-.009,A,ax+.009),arch(outer+.011,A,ax+.012),arch(outer+.011,a,ax+.012),color,'coat');
        }
        for(let j=0;j<32;j++){
          const a=j/32*Math.PI*2,q=.038,p=(x,t)=>[s*(.913+x),.346+.349*Math.sin(t),z+.349*Math.cos(t)];
          quad(p(-.08,a-q),p(0,a),p(0,a+.035),p(-.08,a-q+.035),0x29333d,'rubber');
          quad(p(.08,a-q),p(0,a),p(0,a+.035),p(.08,a-q+.035),0x29333d,'rubber');
        }
      }else tube(.913*s,.346,z,.346,.152,0x0b0e15,true,hero?24:10);
      const rimX=1.079+(wheels>1?.026:0);
      if(wheels){
        const rim=wheels===1?0xcbd8e8:wheels===2?0xc99046:0x79f3de;
        const rings=wheels===1?6:wheels===2?5:10;
        // Actual tyre/rim geometry: machined outer lip, brake disc, separate
        // spokes and lugs. The stock wheel caps are not retained underneath.
        tube(s*1.071,.346,z,.267,.016,rim,true,28,showroom?'alloy':'flat');
        tube(s*rimX,.346,z,.230,.010,0x151b29,true,28);
        tube(s*(rimX+.011),.346,z,.183,.007,0x596778,true,24,showroom?'alloy':'flat');
        b(rimX+.018,.42,z+.126,.035,.094,.084,wheels===3?0x5affd2:0xd43b36);
        const point=(r,a,x=rimX+.026)=>[s*x,.346+r*Math.sin(a),z+r*Math.cos(a)];
        for(let j=0;j<rings;j++){
          const a=j/rings*2*Math.PI,q=wheels===3?.036:.095;
          quad(point(.068,a-.15),point(.225,a-q),point(.225,a+q),point(.068,a+.15),rim,showroom?'alloy':'flat');
          if(wheels===3)quad(point(.104,a+.07),point(.225,a+.05),point(.225,a+.085),point(.104,a+.12),0x52667d);
        }
        tube(s*(rimX+.028),.346,z,.064,.012,0xa9bbc9,true,16,showroom?'alloy':'flat');
        for(let j=0;j<5;j++){
          const a=j/5*2*Math.PI;
          tube(s*(rimX+.043),.346+.041*Math.sin(a),z+.041*Math.cos(a),.012,.006,0x202c3b,true,8);
        }
      }else if(hero){
        // Stock satin alloy wheels: outer machining lip, visible brake rotor,
        // caliper, five tapered spokes and lug nuts. Upgraded rims retain their
        // distinct six/five/ten-spoke colors and sizes above.
        tube(s*1.063,.346,z,.273,.009,0x242d38,true,28);
        tube(s*1.078,.346,z,.249,.012,0x9aa9bb,true,28,showroom?'alloy':'flat');
        tube(s*1.092,.346,z,.218,.010,0x17202b,true,24);
        tube(s*1.103,.346,z,.180,.006,0x57616b,true,22,showroom?'alloy':'flat');
        b(1.112,.41,z+.115,.037,.105,.083,0xc53836);
        const rp=(r,a,x=1.121)=>[s*x,.346+r*Math.sin(a),z+r*Math.cos(a)];
        for(let j=0;j<5;j++){
          const a=j/5*2*Math.PI;
          quad(rp(.067,a-.17),rp(.224,a-.087),rp(.224,a+.087),rp(.067,a+.17),0xaab7c6,showroom?'alloy':'flat');
          quad(rp(.080,a-.125,1.125),rp(.217,a-.055,1.125),rp(.217,a-.015,1.125),rp(.080,a-.055,1.125),0xe1e6eb,showroom?'alloy':'flat');
        }
        tube(s*1.130,.346,z,.062,.011,metal,true,16,showroom?'alloy':'flat');
        for(let j=0;j<5;j++){const a=j/5*2*Math.PI;tube(s*1.143,.346+.038*Math.sin(a),z+.038*Math.cos(a),.011,.005,0x26303f,true,8)}
      }else tube(1.058*s,.346,z,.239,.013,dark,true);
      if(showroom){
        const x=wheels?rimX+.019:1.115;
        for(let j=0;j<12;j++){const a=j/12*Math.PI*2;tube(s*x,.346+.152*Math.sin(a),z+.152*Math.cos(a),.012,.003,0x263440,true,8,'trim')}
      }
      if(hero&&!showroom){
        // Shallow tread grooves around the rubber shoulder.
        for(let j=0;j<16;j++){
          const a=j/16*2*Math.PI,r=.347,q=.025;
          const p=(x,t)=>[s*x,.346+r*Math.sin(t),z+r*Math.cos(t)];
          quad(p(.795,a-q),p(1.053,a+q),p(1.053,a+q+.026),p(.795,a-q+.026),0x26313b);
        }
      }
      wheelCenter=null;
    }
  }
  if(hero){
    if(!shape){
      if(!spoiler){box(0,1.136,2.018,1.89,.047,.25,color,group);
      box(0,1.15,2.115,1.83,.018,.04,black,'carbon');}
    }else{
      const k=kind;
      if(!spoiler&&shape.wing==='lip')box(0,.95,2.02,1.81,.074,.27,shape.trim,group);
      if(!spoiler&&shape.wing==='sport'){for(const sign of [-1,1])box(sign*.65,1.02,1.92,.055,.21,.14,black);box(0,1.14,2.02,1.88,.047,.25,color,group)}
      if(!spoiler&&['hatch','wagon'].includes(shape.wing))box(0,shape.roof-.025,1.46,1.63,.068,.34,color,group);
      if(!spoiler&&(shape.wing==='rally'||shape.wing==='hyper'||shape.wing==='prototype')){
        box(0,1.33,2.02,2.12,.078,.32,k==='rally'?shape.trim:0x191f2a,k==='rally'?group:'carbon');
        box(0,1.379,2.15,2.06,.032,.06,shape.trim);
      }
      if(k==='rally')box(0,roof+.08,-.13,.54,.14,.56,shape.trim,group);
      if(k==='suv'){
        for(let i=0;i<4;i++)box(0,roof+.075,-.48+i*.48,1.58,.069,.083,black);
        box(0,roof+.075,-.61,1.42,.048,.09,0x26343d,'trim');
      }
      if(k==='pickup'){box(0,.716,1.36,1.39,.04,1.12,black,'carbon');box(0,.96,1.99,1.66,.20,.12,color,group);for(const sign of [-1,1])box(sign*.86,.99,1.34,.11,.23,1.31,color,group);for(let j=0;j<6;j++)box(-.58+j*.23,.741,1.34,.045,.014,1.10,0x34414d,'trim')}

      if(k==='prototype'){
        tri([0,.87,.28],[0,1.15,1.46],[0,.88,1.54],shape.trim,group);
        tri([.025,.87,.28],[.025,1.15,1.46],[.025,.88,1.54],shape.trim,group);
        box(0,.52,-1.92,.38,.09,.42,shape.trim,group);
      }
      if(k==='muscle'||k==='retro'){
        for(const x of [-.16,.16])box(x,.756,-1.67,.19,.026,.81,shape.trim,group);

      }
    }
    if(bodykit){
      box(0,.122,-2.23,2.04+bodykit*.09,.065,.31+bodykit*.04,black,'carbon');
      box(0,.157,2.18,2.03+bodykit*.08,.077,.32+bodykit*.035,black,'carbon');
      box(0,.17,-2.40-bodykit*.015,1.76,.025,.02,bodykit===3?0x55eacf:color,bodykit===3?'light':group);
      if(bodykit>1){
        box(0,.37,2.22,.82,.16,.16,0x11151e,'carbon');
        for(let j=-2;j<=2;j++)box(j*.14,.31,2.28,.032,.17,.28,black,'carbon');
      }
    }
    if(spoiler===1){
      box(0,.924,2.07,1.90,.12,.27,color,group);
      box(0,.985,2.18,1.88,.055,.16,black,'carbon');
      box(0,1.003,2.258,1.58,.028,.02,0xff264f,'light');
    }else if(spoiler>1){
      const high=spoiler===3?1.56:1.28,lift=high-.90;
      for(const sign of [-1,1]){
        box(sign*.64,.91+lift*.5,1.94,.075,lift,.20,black,'carbon');
        box(sign*(spoiler===3?1.16:1.04),high-.035,2.02,.067,spoiler===3?.34:.24,.47,color,group);
      }
      box(0,high,2.02,spoiler===3?2.36:2.13,.089,spoiler===3?.46:.34,black,'carbon');
      box(0,high+.04,2.19,spoiler===3?2.23:2.00,.035,.075,color,group);
      if(spoiler===3)box(0,high+.035,2.26,1.74,.026,.026,0xff294e,'light');
    }


  }
  if(police){
    box(0,1.52,.1,1.22,.1,.2,black);
    box(.3,1.6,.1,.56,.123,.179,0x087eff,'light');box(-.3,1.6,.1,.56,.123,.179,0xff1532,'light');
  }
  const meshes=[];
  for(const [key,b] of Object.entries(buckets)){
    let geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(b.pos,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(b.rgb,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2));
    geo.computeVertexNormals();
    if(b.smooth){const a=geo.attributes.normal.array;for(let i=0;i<b.smooth.length;i+=4){const o=b.smooth[i];a[o]=b.smooth[i+1];a[o+1]=b.smooth[i+2];a[o+2]=b.smooth[i+3]}geo.attributes.normal.needsUpdate=true}
    meshes.push({key,geo});
  }
  return meshes;
}


// Identical showroom meshes are used for catalog thumbnails.
const previews=new Map();
export function carPreview(id,angle=.31,visuals={}){
  const carId=getCar(id).id,key=carId+':'+visualKey(visuals)+Object.values(finishLevels(visuals)).join('');
  if(angle===.31&&previews.has(key))return previews.get(key);
  const meshes=showroomVehicle(carId,{...visuals,lite:true});
  try{const c=rasterCar(meshes,angle,260,false,.48,.26);
    if(angle===.31){previews.set(key,c);if(previews.size>24)previews.delete(previews.keys().next().value)}
    return c;
  }finally{for(const {geo} of meshes)geo.dispose()}
}
