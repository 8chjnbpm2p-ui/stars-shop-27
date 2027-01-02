import * as T from 'three';
import {random} from './arena.js';

// All texture pixels are generated locally, once per map. A single decal
// sheet keeps distant signs and foreground panels in the same draw call.
function sheet(size){
  const el=document.createElement('canvas');el.width=el.height=size;
  return el.getContext('2d');
}
function texture(ctx,repeat=false){
  const t=new T.CanvasTexture(ctx.canvas);
  if(repeat){t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4}
  return t;
}
export function deckTexture(){
  const ctx=sheet(768),rand=random(99),N=ctx.canvas.width;
  const img=ctx.createImageData(N,N);
  for(let i=0;i<img.data.length;i+=4){
    const k=224+(rand()-.5)*21+(rand()-.5)*9;
    img.data[i]=img.data[i+1]=img.data[i+2]=k;img.data[i+3]=255;
  }
  ctx.putImageData(img,0,0);
  for(let i=0;i<4;i++)for(let j=0;j<4;j++){
    const x=i*192,y=j*192;
    ctx.fillStyle='rgba(0,0,0,'+rand()*.085+')';ctx.fillRect(x,y,192,192);
    ctx.strokeStyle='#58616c';ctx.lineWidth=2;
    ctx.strokeRect(x+1,y+1,190,190);
    ctx.strokeStyle='#f8faff';ctx.lineWidth=1;
    ctx.strokeRect(x+3,y+3,186,186);
    if((i+j)%3===1){
      ctx.strokeStyle='#b3b8bf';ctx.lineWidth=1.5;
      ctx.beginPath();ctx.moveTo(x+20,y+2);ctx.lineTo(x+2,y+20);
      ctx.moveTo(x+172,y+190);ctx.lineTo(x+190,y+172);ctx.stroke();
    }
    if((j===0||j===3)&&i===1){
      ctx.fillStyle='#9da3ab';ctx.fillRect(x+13,y+10,166,17);
      ctx.fillStyle='#505662';
      for(let k=0;k<27;k++)ctx.fillRect(x+17+k*6,y+12,3,13);
    }
    for(const u of [12,180])for(const v of [12,180]){
      ctx.fillStyle='#fff';ctx.fillRect(x+u,y+v,3,4);
      ctx.fillStyle='#60656e';ctx.fillRect(x+u,y+v,3,3);
    }
  }
  ctx.strokeStyle='rgba(48,54,70,.085)';ctx.lineWidth=1;
  for(let i=0;i<750;i++){
    const x=rand()*N,y=rand()*N;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+rand()*43,y+rand()*21-11);ctx.stroke();
  }
  return texture(ctx,true);
}
const layouts=[
  ['T','TERMINAL','07','DEPARTURES','#dfff44'],
  ['L','SPECTRUM','A','ARRIVALS','#4eeaff'],
  ['R','CORAL','B','ARRIVALS','#ff6d51'],
  ['N','NORTH','01','UPPER DECK','#7cf2ff'],
  ['S','SOUTH','02','UPPER DECK','#ffc759'],
  ['›','TRANSFER','03','PLATFORM','#deff48'],
  ['•','REACTOR','07','HIGH ENERGY','#59e7ff'],
  ['+','TRAINING','X','RANGE','#d9ff43']
];
export function signage(){
  const c=sheet(1024);
  for(let i=0;i<layouts.length;i++){
    const [icon,title,n,sub,col]=layouts[i],x=i%2*512,y=Math.floor(i/2)*128;
    c.save();c.translate(x,y);c.fillStyle='#111c30';c.fillRect(0,0,512,128);
    c.fillStyle=col;c.fillRect(0,0,7,128);c.fillRect(19,19,85,90);
    c.textAlign='center';c.fillStyle='#101724';c.font='900 70px Cond, sans-serif';c.fillText(icon,61,90);
    c.fillStyle='#f6f9ff';c.font='900 51px Cond, sans-serif';c.textAlign='left';c.fillText(title,126,66,255);
    c.fillStyle=col;c.font='800 21px UI, sans-serif';c.fillText(sub,127,96,195);
    c.fillStyle='#334156';c.fillRect(392,17,2,94);c.font='900 76px Cond, sans-serif';c.fillStyle=col;c.textAlign='center';c.fillText(n,450,90,86);
    c.fillStyle='#ffffff15';for(let k=3;k<127;k+=3)c.fillRect(0,k,512,1);
    c.restore();
  }
  for(let i=0;i<4;i++){
    c.save();c.translate(i%2*512,512+Math.floor(i/2)*256);
    const col=['#e6ff53','#54e0ff','#ff7252','#faaf46'][i];
    c.fillStyle=i===3?'#252933':'#172136';c.fillRect(0,0,512,256);
    c.fillStyle=col;c.beginPath();c.moveTo(0,0);c.lineTo(251,0);c.lineTo(129,256);c.lineTo(0,256);c.closePath();c.fill();
    c.fillStyle='#18233b';c.font='900 153px Cond, sans-serif';c.fillText(['07','A','B','X'][i],30,180,122);
    c.fillStyle='white';c.font='900 48px Cond, sans-serif';c.fillText(['NEXUS','SPECTRUM','CORAL','TRANSIT'][i],249,108,233);
    c.fillStyle=col;c.font='600 21px UI, sans-serif';c.fillText(['HUB  /  07','TEAM   A','TEAM   B','ACCESS'][i],251,145);
    for(let k=0;k<6;k++)c.fillRect(251+k*25,177,13,7);
    c.restore();
  }
  return texture(c);
}
export function lightMap(map){
  const ctx=sheet(640),N=ctx.canvas.width;
  const k=N/64;ctx.fillStyle='#c6ccdb';ctx.fillRect(0,0,N,N);
  ctx.scale(k,k);ctx.translate(32,32);
  for(const b of map.solids){
    ctx.save();
    ctx.shadowColor='rgba(12,14,28,.82)';ctx.shadowBlur=9;
    ctx.fillStyle='#4b5466';
    ctx.fillRect(b.left-.07,b.front-.07,b.w+.14,b.d+.14);
    ctx.shadowBlur=16;ctx.fillStyle='rgba(10,19,37,.43)';
    ctx.shadowColor='rgba(11,16,46,.5)';
    const dx=-b.h*.41,dz=-b.h*.62;
    ctx.beginPath();ctx.moveTo(b.right,b.back);ctx.lineTo(b.left,b.back);
    ctx.lineTo(b.left+dx,b.back+dz);ctx.lineTo(b.left+dx,b.front+dz);
    ctx.lineTo(b.right+dx,b.front+dz);ctx.lineTo(b.right,b.front);ctx.closePath();ctx.fill();
    ctx.restore();
  }
  for(let s of [-1,1]){
    const grad=ctx.createLinearGradient(map.w*s,0,(map.w-7)*s,0);
    grad.addColorStop(0,'rgba(31,47,75,.87)');grad.addColorStop(1,'rgba(52,87,131,0)');
    ctx.fillStyle=grad;ctx.fillRect(s>0?map.w-7:-map.w,-map.d,7,map.d*2);
    const shade=ctx.createLinearGradient(0,map.d*s,0,(map.d-5)*s);
    shade.addColorStop(0,'rgba(33,39,59,.88)');shade.addColorStop(1,'rgba(36,48,78,0)');
    ctx.fillStyle=shade;ctx.fillRect(-map.w,s>0?map.d-5:-map.d,map.w*2,5);
  }
  // Bake local pools from the overhead fixtures into the same AO atlas.
  // They remain visible at the lowest setting without a single live light.
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  const pool=(x,z,w,h,rgb,strength)=>{
    ctx.save();ctx.translate(x,z);ctx.scale(w,h);
    const radial=ctx.createRadialGradient(0,0,0,0,0,1);
    radial.addColorStop(0,'rgba('+rgb+','+strength+')');
    radial.addColorStop(1,'rgba('+rgb+',0)');
    ctx.fillStyle=radial;ctx.fillRect(-1,-1,2,2);ctx.restore();
  };
  for(const s of [-1,1]){
    pool(0,s*(map.d-1.6),8.8,6.8,s===1?'30,188,255':'255,78,47',.53);
    pool((map.w-1.4)*s,.8,6,11,s===1?'255,122,47':'30,198,255',.45);
    if(!map.practice)pool(s*2.12,s*16.92,6.8,4.3,s===1?'40,223,255':'255,85,38',.42);
  }
  pool(0,0,5.8,5.8,'25,202,255',.54);
  ctx.restore();
  return texture(ctx);
}
const solidV=`
attribute vec3 ink;
attribute float type;
varying vec3 vP;
varying vec3 vN;
varying vec3 vC;
varying vec2 vUV;
varying float mode;
void main(){
  vec4 pos=modelMatrix*vec4(position,1.);
  vP=pos.xyz;vN=normal;vC=ink;vUV=uv;mode=type;
  gl_Position=projectionMatrix*viewMatrix*pos;
}`;
const solidF=`
uniform sampler2D grid;
uniform sampler2D signs;
uniform sampler2D ao;
uniform float grade;
uniform vec2 wall;
uniform float time;
varying vec3 vP;
varying vec3 vN;
varying vec3 vC;
varying vec2 vUV;
varying float mode;
float rand(vec2 co){
 vec3 p=fract(vec3(co.xyx)*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
}
float strip(float v,float w){return 1.-smoothstep(w,w*1.7,abs(v));}
void main(){
  vec3 n=normalize(vN);
  vec3 eyeDelta=cameraPosition-vP;
  float eyeDistance2=dot(eyeDelta,eyeDelta);
  vec3 v=eyeDelta*inversesqrt(max(eyeDistance2,.000001));
  vec3 r=reflect(-v,n);
  int k=int(mode+.5);
  vec3 col=vC;
  float daylight=.5+.5*dot(n,normalize(vec3(.46,.83,.61)));
  vec3 lighting=mix(vec3(.43,.51,.70),vec3(1.04,1.,.97),daylight);
  vec3 roof=vec3(.24,.76,.96);
  if(k==1){
    // Annular lane identifiers, stencilled squares, bolts and dry-brush wear.
    vec2 uv=(vP.xz+vec2(.45,.18))*.131;
    vec3 pavement=texture2D(grid,uv).rgb;
    vec3 sh=texture2D(ao,vP.xz*vec2(.015625,-.015625)+.5).rgb;
    vec2 at=abs(vP.xz);
    float edges=max(strip(at.x-11.76,.078)*step(3.7,at.y),strip(at.y-8.78,.078)*step(at.x,9.1));
    edges=max(edges,strip(at.x-3.25,.092)*step(13.6,at.y));
    float dash=step(.55,fract(vP.z*.42))*strip(at.x-12.03,.039);
    float radius=length(vP.xz);
    float ring=strip(radius-3.36,.07);
    float rail=strip(at.x-16.25,.072)*step(at.y,14.);
    float tick=0.;
    // Angular tick marks exist only in this narrow annulus. Don't evaluate
    // atan on the rest of the floor; the discarded result is exactly zero.
    if(abs(radius-3.66)<.255)tick=step(.43,fract((atan(vP.x,vP.z)+3.14159)*6.366))*strip(radius-3.66,.15);
    vec3 paint=mix(vec3(.28,.34,.422),vec3(.48,.54,.61),smoothstep(.12,2.,vP.y));
    paint=mix(paint,vec3(.76,.82,.87),step(17.4,at.x)*.36);
    vec3 lane=mix(vec3(.96,.63,.23),vec3(.96,.89,.51),step(0.,vP.z));
    col=mix(paint,vec3(.96,.96,.9),max(max(edges,dash),tick));
    col=mix(col,lane,max(ring,rail));
    col*=pavement*sh*lighting*1.30;
    float sheen=pow(1.-clamp(dot(n,v),0.,1.),3.);
    col+=sheen*vec3(.14,.16,.19)*sh;
    col+=vec3(.06,.26,.34)*pow(max(0.,1.-radius*.225),2.);
    if(grade>.5){
      float g=sin(vP.z*4.+vP.x)+sin(vP.z*13.+vP.x*21.);
      vec2 f=at+g*.041;
      col+=.15*strip(f.x-19.9,1.9)*vec3(.28,.8,1.)*sh;
      col+=.16*strip(f.y-24.,1.5)*mix(vec3(1.,.26,.17),vec3(.12,.73,1.),step(0.,vP.z))*sh;
      // Reproject the end hall light bars onto the brushed metal deck.
      // The ray is analytic, so there is no extra camera or reflection pass.
      float side=sign(r.z);
      float farZ=(wall.y-side*vP.z)/max(.025,abs(r.z));
      vec2 bounce=vP.xy+farZ*r.xy+g*vec2(.065,.122);
      float bars=strip(abs(bounce.x)-3.72,.34)*strip(bounce.y-2.,1.9);
      float lamps=strip(bounce.y-7.4,1.1)*strip(bounce.x,6.);
      vec3 tint=mix(vec3(1.,.17,.03),vec3(.04,.89,1.),step(0.,side));
      col+=tint*sh*sheen*(.145*lamps+.34*bars);
      float hub=strip(length(f)-3.67,.52);
      col+=hub*vec3(.016,.062,.089)*(.86+.14*sin(time*2.));
      if(grade>1.5)col+=vec3(.14,.19,.23)*sh*pow(max(0.,dot(r,normalize(vec3(-.485,.406,-1.)))),19.);
    }
  }else if(k==2||k==8){
    col=vC*(k==2?1.21:1.);
  }else if(k==3){
    col=texture2D(signs,vUV).rgb*(.99+.05*daylight);
  }else if(k==4){
    col=mix(vC,vec3(.2,.43,.66),.32+.34*r.y);
    col+=.16*strip(r.y-.23,.045)+.21*strip(r.x-.4*r.z,.012);
    if(grade>.5){
      float row=step(.74,rand(floor(vec2(27.*r.x+31.*r.z,23.*r.y))));
      col+=row*vec3(.021,.064,.088)*smoothstep(-.32,.16,r.y);
      col+=vec3(.11,.046,.097)*strip(r.y-.12,.072);
    }
    col+=vec3(.048,.086,.14)*sin(r.x*23.+r.z*31.);
  }else if(k==5){
    // Distant occupied windows use stable per-floor random seeds.
    vec2 tile=vec2(vP.x+vP.z,vP.y)*vec2(.61,.42);
    float cell=rand(floor(tile)),light=step(.66,cell)*step(.3,fract(tile.y))*step(.16,fract(tile.x));
    col=vC+light*mix(vec3(.085,.37,.57),vec3(.95,.62,.34),step(.939,cell));
    col+=vec3(.056,.08,.14)*step(.96,fract(tile.y));
  }else{
    col*=lighting;
    col+=.13*vec3(.37,.69,1.)*pow(max(dot(r,normalize(vec3(.48,.86,.71))),0.),12.);
    if(k==6)col*=mix(1.,.21,step(.5,fract((vP.x+vP.z-vP.y)*2.38)));
    if(k==7)col*=.58+.49*texture2D(grid,vec2(vP.x+vP.z,vP.y)*.124).rgb;
    col*=.68+.32*smoothstep(0.,1.6,vP.y);
    col+=roof*.09*max(0.,n.x*.6-n.y*.46);
    if(grade>.5)col+=(rand(floor(vP.xy*340.+vP.z*117.))-.5)*.019;
  }
  float fog=1.-exp(-.000075*eyeDistance2);
  if(k==5)fog=min(.86,fog+.13);
  gl_FragColor=vec4(mix(col,mix(vec3(.34,.49,.68),vec3(.66,.56,.75),smoothstep(0.,27.,vP.y)),fog),1.);
}`;
export function opaqueMaterial(map){
  return new T.ShaderMaterial({side:T.FrontSide,vertexShader:solidV,fragmentShader:solidF,
    uniforms:{grid:{value:deckTexture()},signs:{value:signage()},ao:{value:lightMap(map)},grade:{value:1},wall:{value:new T.Vector2(map.w,map.d)},time:{value:0}}});
}
const SKYF=`
varying vec3 ray;
void main(){
  vec3 v=normalize(ray);
  float t=clamp(v.y,0.,1.);
  vec3 col=mix(vec3(.96,.54,.71),vec3(.285,.416,.796),smoothstep(.02,.50,t));
  col=mix(col,vec3(.075,.14,.33),smoothstep(.35,1.,t));
  float h=max(0.,dot(v,normalize(vec3(-.485,.406,-1.))));
  float radius=length(v-normalize(vec3(-.485,.406,-1.)));
  col+=vec3(.4,.26,.15)*pow(h,12.)+vec3(.11,.13,.11)*pow(h,90.);
  col=mix(col,vec3(1.,.926,.829),1.-smoothstep(.121,.125,radius));
  col+=.25*(1.-smoothstep(.0007,.0027,abs(radius-.153)));
  float cloud=sin(v.x*19.+v.z*13.+sin(v.y*15.+v.x*9.))*sin(v.y*49.+v.x*8.+v.z*3.5);
  col+=.074*max(cloud,0.)*smoothstep(.15,.72,t);
  col+=vec3(.043,.024,.058)*(1.-smoothstep(.001,.014,abs(v.y-.25-.047*v.x)));
  col+=vec3(.023,.015,.028)*(1.-smoothstep(.001,.006,abs(v.y-.273-.047*v.x)));
  gl_FragColor=vec4(col,1.);
}`;
export function sky(){
  const m=new T.Mesh(new T.SphereGeometry(130,28,16),new T.ShaderMaterial({side:T.BackSide,depthWrite:false,fog:false,
    vertexShader:'varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}',fragmentShader:SKYF}));
  m.frustumCulled=false;m.renderOrder=100;return m;
}
