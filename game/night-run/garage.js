import * as T from '../../game2/three.module.js';
import {randomSource,limit} from './sim.js';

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
  for(let i=0;i<165;i++){
    let x=r()*256,y=r()*256,w=3+r()*21;
    for(const pen of [p,m]){
      pen.beginPath();pen.moveTo(x,y);pen.lineTo(x+w,y-w*.18);
      pen.strokeStyle=pen===m?'#fefefe':'#bababb';pen.lineWidth=.6;pen.stroke();
    }
  }
  return {carbon:tex(carbon),paint:tex(paint),rough:tex(rough,false)};
}
export const colors=[0xee3149,0xe8efff,0x307de2,0x40c8af,0xa577ef,0xffbe08,0xf7faff];
// Bespoke six-sided body loft, flared fenders, louvres, rear aerofoil and LED segments.
// For inexpensive traffic all triangles are packed into one vertex-coloured geometry.
export function vehicle(type){
  const hero=type===5,police=type===6;
  const buckets={};
  const color=colors[type],black=0x121723,dark=0x242935,metal=0xb5c2ce;
  const group=type===5?'coat':'flat',tail=hero?0xff1744:0xff1337;
  function tri(a,b,c,col,k='flat'){
    let batch=buckets[k]??={pos:[],rgb:[],uv:[]};
    const rgb=new T.Color(col);
    for(const v of [a,b,c]){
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
  const roof=hero?1.33:1.49;
  const glass=0x162643;
  let top;
  for(const [z,w,h] of [[-1.12,.84,.73],[-.32,.69,roof-.035],[.18,.67,roof],[.59,.68,roof-.015],[1.52,.87,.91]]){
    const p=[[-.89,.76,z],[-w,h-.062,z],[-w*.86,h,z],[w*.86,h,z],[w,h-.062,z],[.89,.76,z]];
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
      b(.645,1.045,1.925,.062,.317,.162,black);
      b(1.03,1.224,2.004,.065,.195,.382,black,'carbon');
      b(.109,1.343,.095,.093,.009,.72,black,'carbon');
      b(.109,.9005,1.967,.093,.018,.17,black);
      b(.109,.47,2.144,.093,.12,.031,black);
      for(let i=0;i<5;i++)b(.108,.865+i*.016,2.061-i*.039,.093,.035,.075,black);
      tube(.242*s,.297,2.17,.133,.14,metal);tube(.242*s,.297,2.205,.106,.115,0x150f1c);
      tube(.242*s,.297,2.235,.068,.09,0xff631e);
    }
    for(const z of [-1.39,1.38]){
      tube(.913*s,.346,z,.346,.152,0x0b0e15,true,hero?24:10);
      tube(1.058*s,.346,z,.239,.013,dark,true);
      if(hero){
        tube(1.068*s,.346,z,.163,.009,0x070816,true);
        tube(1.076*s,.346,z,.073,.008,metal,true);
      }
    }
  }
  if(hero){
    box(0,1.216,2.018,2.105,.071,.28,0xf5f5ff,'carbon');
    box(0,1.247,2.146,2.05,.027,.044,0x435069);
    for(let i=0;i<4;i++)box(0,roof-.075-i*.059,.76+i*.136,1.17+i*.053,.03,.073,black);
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
export function rasterCar(meshes,angle,high=true,front=false){
  const w=high?480:220,h=Math.round(w*.69),out=pad(w,h),ctx=out.getContext('2d');
  const depth=new Float32Array(w*h).fill(1e5),image=ctx.createImageData(w,h),pix=image.data;
  const cs=Math.cos(angle),sn=Math.sin(angle),eye=2.32,dist=6.55;
  function project(x,y,z){
    const dx=x*cs+z*sn,dz=z*cs-x*sn;
    const zc=dist-dz,ya=eye-y;
    const k=zc*.972+ya*.233;
    return [w*.5+w*1.93*dx/k,h*.338+w*1.93*(ya*.972-zc*.233)/k,k];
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
      const ny=Math.abs(geo.attributes.normal.array[i+1]),nx=Math.abs(geo.attributes.normal.array[i]);
      const light=key==='light'?1.18:.68+ny*.37-nx*.15;
      const channels=[0,1,2].map(k=>255*Math.pow(rgb[i+k],.455)*light);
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
        pix[idx*4]=channels[0]+spec*(edge>0?1.4:.3)+shade;
        pix[idx*4+1]=channels[1]+spec*(edge>0?.4:1.5)+shade;
        pix[idx*4+2]=channels[2]+spec*1.7+shade+6+ny*9;
        pix[idx*4+3]=255;
      }
    }
  }
  ctx.putImageData(image,0,0);return out;
}
