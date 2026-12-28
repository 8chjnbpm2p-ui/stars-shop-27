import {finishLevels,finishKey} from './coachwork.js?v=1';
import {collectionCar} from "./collection.js?v=1";
import * as T from '../../game2/three.module.js';
import {randomSource,limit} from './sim.js?v=8';
import {getCar} from './car-catalog.js?v=2';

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

// The twelve garage cars share a stable collision footprint but have original
// body proportions, cabin silhouettes, separate colors and trim geometry.
const silhouettes={
  hatch:{w:.96,l:.88,roof:1.63,cabin:[[-1.15,.84,.74],[-.66,.72,1.56],[-.25,.71,1.63],[1.14,.72,1.61],[1.68,.86,.92]],wing:'lip',trim:0x151d27},
  rally:{w:1.03,l:.94,roof:1.47,cabin:[[-1.22,.84,.74],[-.53,.71,1.40],[-.12,.70,1.47],[.72,.70,1.46],[1.50,.87,.91]],wing:'rally',trim:0xfff5e1},
  muscle:{w:1.07,l:1.05,roof:1.38,cabin:[[-.66,.89,.76],[-.12,.74,1.35],[.37,.74,1.38],[.81,.74,1.36],[1.44,.90,.91]],wing:'lip',trim:0xe98737},
  suv:{w:1.05,l:1.02,roof:1.88,cabin:[[-1.33,.90,.74],[-.88,.82,1.79],[-.54,.80,1.88],[1.33,.80,1.87],[1.78,.91,.92]],wing:null,trim:0x151e2f},
  pickup:{w:1.06,l:1.06,roof:1.69,cabin:[[-1.40,.89,.74],[-.97,.78,1.62],[-.54,.76,1.69],[.20,.76,1.67],[.67,.88,.84]],wing:null,trim:0x333b45},
  roadster:{w:1.03,l:.96,roof:1.17,cabin:[[-1.30,.84,.74],[-.52,.68,1.11],[-.09,.62,1.17],[.24,.65,1.13],[.90,.84,.86]],wing:null,trim:0xe8ecf1},
  touring:{w:1.01,l:1.04,roof:1.43,cabin:[[-1.25,.86,.74],[-.62,.73,1.38],[.26,.71,1.43],[.78,.71,1.38],[1.58,.89,.91]],wing:'lip',trim:0x25354b},
  wedge:{w:1.04,l:1.02,roof:1.29,cabin:[[-1.54,.88,.72],[-.72,.64,1.12],[-.08,.64,1.29],[.60,.64,1.22],[1.54,.88,.91]],wing:'split',trim:0x202530},
  retro:{w:1,l:.99,roof:1.49,cabin:[[-1.04,.87,.74],[-.44,.75,1.43],[.06,.74,1.49],[.71,.73,1.45],[1.32,.89,.91]],wing:null,trim:0xffe6c6},
  hyper:{w:1.06,l:1.05,roof:1.29,cabin:[[-1.37,.81,.74],[-.40,.55,1.22],[.06,.53,1.29],[.64,.55,1.24],[1.38,.83,.88]],cabinBase:.77,wing:'hyper',trim:0x192132},
  prototype:{w:1.07,l:1.06,roof:1.23,cabin:[[-1.41,.63,.74],[-.67,.43,1.15],[-.08,.38,1.23],[.48,.42,1.17],[1.12,.66,.88]],cabinBase:.66,wing:'prototype',trim:0xffc332}
};

export const colors=[0xee3149,0xe8efff,0x307de2,0x40c8af,0xa577ef,0xffbe08,0xf7faff];
// Bespoke six-sided body loft, flared fenders, louvres, rear aerofoil and LED segments.
// For inexpensive traffic all triangles are packed into one vertex-coloured geometry.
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
  if(car)return collectionCar(car,{...opts,...finishLevels(raw)},raw?.lite?0:raw?.showroom?2:1);
  const hero=!!car||type===5,police=type===6,kind=car?.kind||'classic',shape=silhouettes[kind];
  const {bodykit,spoiler,wheels}=hero?opts:{bodykit:0,spoiler:0,wheels:0};
  const buckets={};
  const color=car?car.color:(colors[type]??colors[5]),black=0x121723,dark=0x242935,metal=0xb5c2ce;
  const group=hero?'coat':'flat',tail=hero?0xff1744:0xff1337;
  function tri(a,b,c,col,k='flat'){
    let batch=buckets[k]??={pos:[],rgb:[],uv:[]};
    const rgb=new T.Color(col);
    for(const p of [a,b,c]){
      const v=shape?[p[0]*shape.w,p[1],p[2]*shape.l]:p;
      batch.pos.push(...v);batch.rgb.push(rgb.r,rgb.g,rgb.b);
      batch.uv.push((v[0]+v[1]*.24)*1.7,(v[2]+v[1]*.83)*1.5);
    }
  }
  function quad(a,b,c,d,col,k){tri(a,b,c,col,k);tri(a,c,d,col,k)}
  function box(x,y,z,w,h,l,col,k='flat',tilt=0){
    const p=[];
    for(let i=0;i<8;i++){
      const a=(i&1?.5:-.5)*w,b=(i&2?.5:-.5)*h;
      p.push([x+a,y+b+a*tilt,z+(i&4?.5:-.5)*l]);
    }
    for(const f of [[0,2,3,1],[4,5,7,6],[0,1,5,4],[2,6,7,3],[0,4,6,2],[1,3,7,5]])
      quad(...f.map(i=>p[i]),col,k);
  }
  function tube(x,y,z,r,deep,col,side=false,num=16){
    const point=(a,offset)=>side?[x+offset,y+Math.sin(a)*r,z+Math.cos(a)*r]:[x+Math.cos(a)*r,y+Math.sin(a)*r,z+offset];
    for(let i=0;i<num;i++){
      let a=i*2*Math.PI/num,b=(i+1)*2*Math.PI/num;
      const [v,w,u,t]=[point(a,-deep),point(a,deep),point(b,deep),point(b,-deep)];
      quad(v,w,u,t,col);tri(w,u,side?[x+deep,y,z]:[x,y,z+deep],col);tri(v,t,side?[x-deep,y,z]:[x,y,z-deep],col);
    }
  }
  const body=[
    [-2.22,.78,.53],[-1.99,1,.69],[-1.5,1.03,.79],[-.78,.97,.8],[.26,.94,.83],
    [1.15,1.03,.94],[1.68,1.05,.95],[2.02,1,.9],[2.14,.91,.77]
  ];
  let prev;
  for(const [z,w,h] of body){
    let ring=[[-w*.84,.14],[-w,.35],[-w,h*.81],[-w*.86,h],[-w*.59,h+.025],[w*.59,h+.025],[w*.86,h],[w,h*.81],[w,.35],[w*.84,.14]].map(([a,b])=>[a,b,z]);
    if(prev)for(let i=0;i<ring.length;i++){
      const j=(i+1)%ring.length;
      quad(prev[i],ring[i],ring[j],prev[j],color,group);
    }
    for(let i=1;i<ring.length-1;i++)tri(ring[0],ring[i],ring[i+1],color,group);
    prev=ring;
  }
  const roof=shape?.roof??(hero?1.33:1.49);
  const glass=0x162643;
  let top;
  const cabin=shape?.cabin??[[-1.12,.84,.73],[-.32,.69,roof-.035],[.18,.67,roof],[.59,.68,roof-.015],[1.52,.87,.91]];
  const cabinBase=shape?.cabinBase??.89;
  for(const [z,w,h] of cabin){
    const p=[[-cabinBase,.76,z],[-w,h-.062,z],[-w*.86,h,z],[w*.86,h,z],[w,h-.062,z],[cabinBase,.76,z]];
    if(top)for(let i=0;i<5;i++){
      let trim=i===1||i===3||i===2&&z>=0&&z<1;
      quad(top[i],p[i],p[i+1],top[i+1],trim?color:glass,trim?group:'glass');
    }
    top=p;
  }
  box(0,.655,2.144,1.8,.253,.04,black);
  box(0,.28,2.096,1.76,.267,.158,black);
  box(0,.143,2.114,1.94,.095,.27,black,hero?'carbon':'flat');
  box(0,.479,2.146,.47,.128,.04,0x191d26);
  for(let i=-2;i<=2;i++)box(i*.058,.48,2.17,.036,.056,.009,0xefece8);
  for(const s of [-1,1]){
    const b=(x,y,z,w,h,l,col,k,tilt)=>box(s*x,y,z,w,h,l,col,k,(tilt||0)*s);
    b(.59,.692,2.175,.60,.068,.043,tail,'light',.055);
    b(.337,.664,2.18,.14,.046,.046,tail,'light',-.36);
    b(.64,.699,2.20,.48,.02,.008,0xffd9d3,'light',.055);
    b(.638,.497,-2.20,.43,.07,.05,0xffedcc,'light',-.11);
    b(.973,.183,0,.11,.124,3.94,black);b(1.008,.24,.03,.025,.035,3.8,color);
    if(hero){
      b(.894,.55,2.116,.082,.336,.038,dark);
      b(.608,.397,2.18,.36,.038,.028,0xff4b21,'light');
      b(1.01,.91,-.51,.20,.095,.14,black);
      b(1.055,.941,-.51,.126,.055,.15,color);
      for(let j=0;j<4;j++)b(.52+j*.086,.25,2.219,.03,.19,.076,dark);
      for(let j=0;j<3;j++)b(1.04,.72-j*.048,1.515,.02,.029,.37,black);
      if(!shape){
        if(!spoiler){b(.645,1.045,1.925,.062,.317,.162,black);
        b(1.03,1.224,2.004,.065,.195,.382,black,'carbon');}
        b(.109,1.343,.095,.093,.009,.72,black,'carbon');
      }else{
        const trim=shape.trim;
        b(.91,.34,-.1,.08,.105,2.3,trim);
        if(['rally','muscle','retro','prototype'].includes(kind))b(.15,roof+.008,-.11,.16,.012,.59,trim,group);
        if(kind==='hatch')b(.82,1.37,1.30,.08,.25,.06,trim);
        if(kind==='suv'||kind==='pickup'){
          // Boxy body, tough rocker panels and larger visible rear lamps.
          b(.94,.38,1.72,.13,.33,.62,trim);
          b(.82,.59,2.17,.094,.29,.053,tail,'light');
          b(.78,roof+.04,kind==='pickup'?-.52:.16,.058,.068,kind==='pickup'?1.04:1.72,black);
        }
        if(kind==='pickup'){
          b(.82,1.01,1.31,.154,.19,1.30,trim);
          b(.72,1.03,.86,.04,.22,.07,metal);
        }
        if(kind==='roadster'){
          b(.56,1.14,.47,.13,.34,.19,black);
          b(.57,1.28,.48,.20,.09,.16,metal);
          b(.7,.95,.94,.35,.19,.53,color,group);
        }
        if(kind==='wedge'||kind==='hyper'||kind==='prototype'){
          b(.80,.89,1.29,.34,.075,.58,black,'carbon');
          b(.94,.97,1.23,.068,.23,.70,color,group);
          b(.50,.73,2.18,.31,.033,.052,0xffd5e0,'light');
        }
        if(kind==='retro'){
          tube(.57*s,.697,2.165,.123,.02,tail);
          tube(.57*s,.697,2.189,.081,.016,0xffc343);
          b(.77,.36,2.198,.25,.08,.045,metal);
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
      b(.109,.9005,1.967,.093,.018,.17,black);
      b(.109,.47,2.144,.093,.12,.031,black);
      for(let i=0;i<5;i++)b(.108,.865+i*.016,2.061-i*.039,.093,.035,.075,black);
      tube(.242*s,.297,2.17,.133,.14,metal);tube(.242*s,.297,2.205,.106,.115,0x150f1c);
      tube(.242*s,.297,2.235,.068,.09,0xff631e);
    }
    for(const z of [-1.39,1.38]){
      tube(.913*s,.346,z,.346,.152,0x0b0e15,true,hero?24:10);
      const rimX=1.079+(wheels>1?.026:0);
      if(wheels){
        const rim=wheels===1?0xcbd8e8:wheels===2?0xc99046:0x79f3de;
        const rings=wheels===1?6:wheels===2?5:10;
        // Actual tyre/rim geometry: machined outer lip, brake disc, separate
        // spokes and lugs. The stock wheel caps are not retained underneath.
        tube(s*1.071,.346,z,.267,.016,rim,true,28);
        tube(s*rimX,.346,z,.230,.010,0x151b29,true,28);
        tube(s*(rimX+.011),.346,z,.183,.007,0x596778,true,24);
        b(rimX+.018,.42,z+.126,.035,.094,.084,wheels===3?0x5affd2:0xd43b36);
        const point=(r,a,x=rimX+.026)=>[s*x,.346+r*Math.sin(a),z+r*Math.cos(a)];
        for(let j=0;j<rings;j++){
          const a=j/rings*2*Math.PI,q=wheels===3?.036:.095;
          quad(point(.068,a-.15),point(.225,a-q),point(.225,a+q),point(.068,a+.15),rim);
          if(wheels===3)quad(point(.104,a+.07),point(.225,a+.05),point(.225,a+.085),point(.104,a+.12),0x52667d);
        }
        tube(s*(rimX+.028),.346,z,.064,.012,0xa9bbc9,true,16);
        for(let j=0;j<5;j++){
          const a=j/5*2*Math.PI;
          tube(s*(rimX+.043),.346+.041*Math.sin(a),z+.041*Math.cos(a),.012,.006,0x202c3b,true,8);
        }
      }else{
        tube(1.058*s,.346,z,.239,.013,dark,true);
        if(hero){
          tube(1.068*s,.346,z,.163,.009,0x070816,true);
          tube(1.076*s,.346,z,.073,.008,metal,true);
        }
      }
    }
  }
  if(hero){
    if(!shape){
      if(!spoiler){box(0,1.216,2.018,2.105,.071,.28,0xf5f5ff,'carbon');
      box(0,1.247,2.146,2.05,.027,.044,0x435069);}
      for(let i=0;i<4;i++)box(0,roof-.075-i*.059,.76+i*.136,1.17+i*.053,.03,.073,black);
    }else{
      const k=kind;
      if(!spoiler&&shape.wing==='lip')box(0,.95,2.02,1.81,.074,.27,shape.trim,group);
      if(!spoiler&&(shape.wing==='rally'||shape.wing==='hyper'||shape.wing==='prototype')){
        box(0,1.33,2.02,2.12,.078,.32,k==='rally'?shape.trim:0x191f2a,k==='rally'?group:'carbon');
        box(0,1.379,2.15,2.06,.032,.06,shape.trim);
      }
      if(k==='rally')box(0,roof+.08,-.13,.54,.14,.56,shape.trim,group);
      if(k==='suv'){
        for(let i=0;i<4;i++)box(0,roof+.075,-.48+i*.48,1.58,.069,.083,black);
        box(0,roof+.10,-.61,1.49,.082,.14,0xffedd7,'light');
      }
      if(k==='pickup')box(0,.905,1.36,1.44,.11,1.26,black,'carbon');
      if(['touring','wedge','hyper','prototype'].includes(k))
        box(0,.71,2.188,1.48,.045,.02,0xff6377,'light');
      if(k==='prototype'){
        box(0,1.18,.86,.068,.41,1.13,shape.trim,group);
        box(0,.52,-1.92,.38,.09,.42,shape.trim,group);
      }
      if(k==='muscle'||k==='retro'){
        for(const x of [-.16,.16])box(x,.756,-1.67,.19,.026,.81,shape.trim,group);
        box(0,.56,2.187,1.53,.08,.03,metal);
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
    for(let j=-3;j<=3;j++)box(j*.054,.668,2.184,.025,.102,.03,dark);
    box(0,.675,2.205,.097,.042,.04,metal);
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
    geo.computeVertexNormals();meshes.push({key,geo});
  }
  return meshes;
}

// Project the same meshes to a small depth buffer on clients without WebGL.
// Cached poses keep the per-frame work independent of triangle count.
export function rasterCar(meshes,angle,high=true,front=false,zoom=1,pitch){
  const studioRaster=typeof high==='number',w=studioRaster?Math.round(limit(high,160,680)):high?480:220,h=Math.round(w*.69),out=pad(w,h),ctx=out.getContext('2d');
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
  for(const {key,geo} of meshes){
    const data=geo.attributes.position.array,rgb=geo.attributes.color.array;
    for(let i=0;i<data.length;i+=9){
      const p=j=>project(data[j],data[j+1],data[j+2]);
      const a=p(i),b=p(i+3),c=p(i+6);
      const den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);
      if(Math.abs(den)<.0001)continue;
      const l=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),r=Math.min(w,Math.ceil(Math.max(a[0],b[0],c[0])));
      const u=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),d=Math.min(h,Math.ceil(Math.max(a[1],b[1],c[1])));
      const normal=geo.attributes.normal.array,ny=Math.abs(normal[i+1]),nx=Math.abs(normal[i]);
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
