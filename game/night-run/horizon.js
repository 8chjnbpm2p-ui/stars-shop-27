// Locally generated distant skyline, haze, clouds and car environment.
// The foreground is 3D geometry. This layer fills only the far horizon.
import {pad} from './race-model.js?v=29';
import {randomSource} from './sim.js?v=29';

function gradient(c,y0,y1,colors){
  const g=c.createLinearGradient(0,y0,0,y1);
  colors.forEach((co,i)=>g.addColorStop(i/(colors.length-1),co));
  c.fillStyle=g;
}
function glow(c,x,y,w,h,color,opacity){
  c.save();c.translate(x,y);c.scale(w,h);c.globalAlpha*=opacity;
  const g=c.createRadialGradient(0,0,0,0,0,1);
  g.addColorStop(0,color);g.addColorStop(1,color+'00');
  c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
}
let clouds;
function cloudField(){
  if(clouds)return clouds;
  const w=512,h=144,r=randomSource(99321);
  const value=new Float32Array(w*h);
  for(let scale=64;scale>=1;scale/=2){
    const cols=w/scale+3,grid=Float32Array.from({length:cols*(Math.ceil(h/scale)+3)},()=>r()-.5);
    const amplitude=Math.pow(scale/64,.59);
    for(let y=0,k=0;y<h;y++)for(let x=0;x<w;x++,k++){
      const sx=x/scale,sy=y/scale,a=sx|0,b=sy|0,i=a+b*cols;
      const tx=sx-a,ty=sy-b,u=tx*tx*(3-2*tx),v=ty*ty*(3-2*ty);
      value[k]+=amplitude*((grid[i]*(1-u)+grid[i+1]*u)*(1-v)+(grid[i+cols]*(1-u)+grid[i+cols+1]*u)*v);
    }
  }
  clouds=value;return value;
}
function paintClouds(c,p){
  const map=pad(512,144),ctx=map.getContext('2d'),img=ctx.createImageData(512,144),field=cloudField();
  for(let i=0;i<field.length;i++){
    const f=field[i]+.087*Math.sin(i%512*.038);
    const shade=Math.max(0,Math.min(1,(field[i]-field[i-512]||0)*5+.51));
    const base=p.night?[66,76,97]:p.dusk?[240,149,119]:[211,227,245];
    const scale=p.night?39:p.dusk?82:53;
    for(let j=0;j<3;j++)img.data[4*i+j]=base[j]+shade*scale;
    img.data[4*i+3]=Math.max(0,f+(p.wet?.42:.091))*220;
  }
  ctx.putImageData(img,0,0);c.drawImage(map,0,0,2048,462);
}
function ranges(c,p,r){
  const w=2048,field=new Float32Array(w+2),snow=p.location==='alps'||p.location==='polar';
  const fog=p.fog.slice(1).match(/../g).map(v=>parseInt(v,16)),lit=p.day?1:p.dusk?.69:.38;
  const base=c.getImageData(0,0,w,512),data=base.data;
  // Directional shadows follow the coarse slope. The finer snow and
  // weathered rock detail uses a 2-D field, so it does not streak vertically.
  const cloud=cloudField();
  const noise=(x,y)=>cloud[(x&511)+512*(y%144)];
  for(let j=0;j<(snow?5:3);j++){
    field.fill(0);
    for(let step=256;step>=1;step>>=1){
      let a=r()-.5,b=r()-.5;
      const amplitude=Math.pow(step,.831)*(snow?1.64:.85);
      for(let i=0;i<w+2;i++){
        if(!(i%step)){a=b;b=r()-.5}
        field[i]+=(a+(b-a)*(i%step)/step)*amplitude;
      }
    }
    for(let x=0;x<w+2;x++)field[x]+=(snow?153+75*j:362+58*j)+Math.sin(x*.016+j*4)*27;
    for(let x=0;x<w;x++){
      const top=Math.floor(field[x]);
      for(let y=Math.max(0,top);y<512;y++){
        const i=(x+y*w)*4,depth=y-top;
        const large=noise((x>>2)+117*j,(y>>2)+31*j);
        const detail=noise(x+317*j,y+51*j);
        const pos=Math.max(8,Math.min(w-10,x+Math.round(39*large+17*detail+2*noise(x*3,y*3))));
        const slope=(field[pos+7]-field[pos-7])*.077;
        const texture=r()-.5;
        const snowLine=snow&&j<3&&y<254+large*108+detail*55-14*Math.abs(slope)+texture*27;
        const light=Math.max(-1,Math.min(1,.61*slope+.84*large+.68*detail+.38*texture));
        const v=lit*(snowLine?222+light*37:117+light*45-12*j);
        const haze=Math.min(.9,.48-j*.076+.41*depth/216);
        const fill=snowLine?[v-9,v,v+12]:[v*.77,v*.92+8,v*1.12+13];
        for(let k=0;k<3;k++)data[i+k]=fill[k]*(1-haze)+fog[k]*haze;
      }
    }
  }
  c.putImageData(base,0,0);
}
export function horizon(p,seed){
  const canvas=pad(2048,512),c=canvas.getContext('2d'),r=randomSource(seed);
  gradient(c,0,510,p.sky);c.fillRect(0,0,2048,512);
  paintClouds(c,p);
  const {location:loc}=p;
  const sunX=loc==='dubai'||loc==='coast'?1237:833;
  const sunY=p.dusk?393:p.day?113:136;
  if(!p.wet){
    glow(c,sunX,sunY,512,301,p.glow,.78);
    glow(c,sunX,sunY,128,118,p.dusk?'#ffedb5':'#ffffff',.82);
    c.beginPath();c.arc(sunX,sunY,p.dusk?31:18,0,Math.PI*2);
    c.fillStyle=p.night?'#fffce1':'#ffffed';c.fill();
    glow(c,sunX,sunY,72,55,'#fff9df',.62);
  }
  if(['alps','polar','coast','la','port'].includes(loc))ranges(c,p,r);
  if(loc==='alps'||loc==='polar'){
    gradient(c,311,512,[p.fog+'00',p.fog+'d9']);c.fillRect(0,311,2048,201);
    return canvas;
  }
  const highRise=loc==='nyc'||loc==='dubai'||loc==='tokyo';
  for(let j=0;j<3;j++){
    c.globalAlpha=.48+j*.15;
    for(let x=-45;x<2048;){
      const w=8+r()*53,H=(highRise?258:94)*(1-j*.21)*(.19+r()*.91);
      const y=512-H;
      if(loc==='coast'&&x>957){x+=w+11;continue}
      c.fillStyle=p.bands[j];c.fillRect(x,y,w,H);
      c.fillRect(x+2,y-4,w*.63,5);
      if(r()<.33)c.fillRect(x+w*.7,y-16,1.5,16);
      c.fillStyle=p.night?'#17203952':'#fff9e133';c.fillRect(x,y,w*.25,H);
      c.fillStyle=p.night?'#fce8bb97':'#18273e44';
      for(let y1=y+4;y1<512;y1+=6)for(let col=3;col<w-2;col+=5)if(r()<.41)c.fillRect(x+col,y1,2,2);
      x+=w+2;
    }
  }
  c.globalAlpha=1;
  if(loc==='dubai'||loc==='nyc'){
    const x=loc==='dubai'?984:1110;
    c.fillStyle=p.bands[2];c.fillRect(x,34,2,424);
    for(let i=0;i<11;i++){
      const w=5+i*5.9;
      c.fillStyle=p.bands[1];c.fillRect(x-w/2,94+i*33,w,415-i*33);
      c.fillStyle=p.night?'#ffc98891':'#ffdf9f7a';c.fillRect(x+w*.21,94+i*33,w*.23,415-i*33);
    }
  }
  gradient(c,357,512,[p.fog+'00',p.fog]);c.fillRect(0,357,2048,155);
  return canvas;
}

export function reflections(p,sky){
  const canvas=pad(512,256),c=canvas.getContext('2d');
  c.drawImage(sky,0,0,512,128);
  gradient(c,128,256,[p.rail,p.road,'#11141a']);c.fillRect(0,128,512,128);
  const r=randomSource(174);
  for(let j=0;j<29;j++){
    const h=12+r()*(p.location==='alps'?12:72),w=7+r()*16,x=512*r();
    c.fillStyle=p.wall[j%3];c.fillRect(x,131-h,w,h);
    c.fillStyle=p.night?p.neon[j%6]:'#d3e0ec';
    c.fillRect(x+2,131-h,2,h);c.fillRect(x,119,w,2);
  }
  for(const x of [32,146,285,365]){
    c.fillStyle=p.night?'#b1ccf1':'#ffffff';c.fillRect(x,69,69,5);
  }
  return canvas;
}
