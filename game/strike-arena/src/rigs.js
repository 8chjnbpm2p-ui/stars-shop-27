import * as T from 'three';
import {GEAR,slot,gear} from './simulation.js';
import {clamp,damp,eye,angle} from './arena.js';
export const KEYS=['pulsar','vortex','zenith','spark'];
export const PLACEMENT=[
  [1.17,.38,-.38,.287,1],[.85,.30,-.29,.334,1.06],[1.59,.55,-.44,.336,.965],[.58,.20,-.15,.286,1.05]
];
export const COATS=[
  {name:'Заводской',body:'#d9e1e6',mark:'',level:1},
  {name:'Графит',body:'#354355',mark:'#edff46',level:1},
  {name:'Иней',body:'#5ad8ee',mark:'#f5f9ff',level:2},
  {name:'Магма',body:'#ff703c',mark:'#ffdd84',level:4}
];
export const rgb=hex=>new T.Color(hex).convertLinearToSRGB();
export const coatFor=(id,skin=0)=>[COATS[skin].body,COATS[skin].mark||GEAR[id].accent];
const vertex=`
attribute vec4 base;
attribute float zone;
attribute float part;
uniform mat4 joints[14];
varying vec3 vPoint;
varying vec3 vShade;
varying vec3 vN;
varying float vKind;
varying vec3 vWorld;
void main(){
  mat4 skin=joints[int(part+0.5)];
  vec4 local=skin*vec4(position,1.);
  vN=normalize(mat3(modelMatrix)*mat3(skin)*normal);
  vShade=pow(max(vec3(0.),base.rgb),vec3(.4545));
  vPoint=position;
  vKind=zone;
  vec4 world=modelMatrix*local;
  vWorld=world.xyz;
  gl_Position=projectionMatrix*viewMatrix*world;
}`;
const fragment=`
varying vec3 vPoint;
varying vec3 vShade;
varying vec3 vN;
varying float vKind;
varying vec3 vWorld;
uniform vec3 paint;
uniform vec3 trim;
uniform float pulse;
uniform float hit;
uniform float guard;
uniform float hero;
float hash(vec2 p){
  vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float band(float x,float w){return 1.-smoothstep(w,w*1.75,abs(x));}
void main(){
  vec3 n=normalize(vN),v=normalize(cameraPosition-vWorld);
  vec3 r=reflect(-v,n);
  int kind=int(vKind+.5);
  vec3 tone=vShade;
  if(kind==1)tone=paint;
  if(kind==2)tone=trim;
  float k=kind==4?1.:kind==6?.69:kind==5?.09:kind==1?.26:.35;
  float rim=pow(1.-clamp(dot(v,n),0.,1.),3.);
  vec3 lamp=normalize(vec3(-.52,.84,.39));
  float diffuse=dot(n,lamp)*.5+.5;
  float upper=n.y*.5+.5;
  vec3 color=tone*(mix(vec3(.29,.34,.49),vec3(.70,.79,.94),upper)*.67+vec3(.60,.56,.49)*diffuse);
  color+=vec3(.92,.98,1.)*pow(max(dot(r,lamp),0.),18.)*k;
  color+=vec3(.43,.6,.8)*pow(max(dot(n,normalize(vec3(.89,.25,-.57))),0.),4.)*.37;
  float strip=band(r.y-.53-.13*r.x,.066)+.51*band(r.y-.76,.013)+.62*band(r.x+.47*r.y-.76,.026);
  color+=k*(strip*vec3(.62,.77,.98)+vec3(.11,.15,.18)*upper);
  color+=rim*(mix(vec3(.27,.54,.80),vec3(.86,.88,.66),.5+.5*n.x))*(.3+.6*k);
  if(kind==4)color+=mix(vec3(0,.04,.12),trim*.4,.5+.5*r.x)*(.25+rim);
  if(kind==2)color+=trim*.14;
  if(kind==3)color=trim*(1.17+.15*pulse)+vec3(.16,.18,.17)+.35*rim;
  if(kind==7)color=vec3(1.);
  if(hero>.5){
    float grain=hash(floor((vPoint.xy+vPoint.z*vec2(.625,1.13))*860.))-.5;
    color+=grain*(kind==5?.078:.033)*(.3+diffuse);
    if(kind==5)color+=.024*sin(vPoint.y*602.+vPoint.x*123.)*cos(vPoint.z*305.);
  }
  color=mix(color,vec3(.72,.97,1.),clamp(hit*.8,0.,.78));
  color+=guard*trim*(.37+.53*rim)*(.62+.38*cos(vWorld.y*52.-pulse*3.));
  gl_FragColor=vec4(color,1.);
}`;
export function rig(geo,surface,accent,hero=false){
  const uniforms={paint:{value:rgb(surface)},trim:{value:rgb(accent)},pulse:{value:0},hit:{value:0},guard:{value:0},
    hero:{value:hero?1:0},joints:{value:Array.from({length:14},()=>new T.Matrix4())}};
  const mesh=new T.Mesh(geo,new T.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:fragment}));
  mesh.userData.u=uniforms;
  mesh.userData.joints=uniforms.joints.value;
  mesh.frustumCulled=false;
  return mesh;
}
export function repaint(mesh,body,mark){
  const u=mesh.userData.u;u.paint.value.copy(rgb(body));u.trim.value.copy(rgb(mark));
}
export function heroModel(library,id,skin=0){
  return rig(library.get(KEYS[id]),...coatFor(id,skin),true);
}

const a=new T.Matrix4(),b=new T.Matrix4(),c=new T.Matrix4(),eule=new T.Euler();
function pose(mesh,index,parent,lift,rx,ry,rz,x=0,z=0){
  const j=mesh.userData.joints,anchor=mesh.geometry.userData.pivots[index];
  a.makeTranslation(-anchor[0],-anchor[1],-anchor[2]);
  b.makeRotationFromEuler(eule.set(rx,ry,rz,'YXZ'));
  c.makeTranslation(anchor[0]+x,anchor[1]+lift,anchor[2]+z);
  j[index].multiplyMatrices(c,b).multiply(a);
  if(parent>=0)j[index].premultiply(j[parent]);
}
export function pilotModel(library,team){
  return rig(library.get('pilot'),team?'#ffd3c5':'#c6ecef',team?'#ff493b':'#05ceff');
}
export function animatePilot(mesh,p,time,celebrate=0){
  const phase=p.traveled*1.66+Math.PI*.5;
  const step=Math.cos(phase)*p.pace,swing=Math.sin(phase)*p.pace;
  const crouch=p.duck,up=Number(!p.grounded),lean=p.lean||0;
  const dip=.41*crouch+.055*p.pace;
  const breathe=.009*Math.sin(time*2.6+p.id*2);
  const tilt=clamp(-p.pitch,-.65,.62),expo=celebrate?Math.sin(time*1.8):0;
  const drop=.16*(p.reload>0);
  pose(mesh,0,-1,-dip+.031*Math.abs(swing)+breathe,0,.09*step,-lean,0,0);
  pose(mesh,1,0,0,.086+.103*p.pace+.20*crouch+tilt*.36,-.09*step-.20+.13*expo,lean*.46);
  pose(mesh,2,1,0,tilt*.61-.1-.11*crouch,.18+expo*.19,lean*.89);
  pose(mesh,3,1,0,-.69+drop+.22*step,.11,.12);
  pose(mesh,4,3,0,-1.27+tilt*.28,.19,.12);
  pose(mesh,5,1,0,-1.19-.12*step+drop,-.4,-.17);
  pose(mesh,6,5,0,-.63-.12*step+drop,-.15,-.62);
  for(const s of [-1,1]){
    const idx=s===1?10:7;
    const knee=clamp(swing*s,0,1)*.91+.15*p.pace+1.53*crouch+.5*up;
    const hip=-.065-.84*crouch+s*.56*step-.23*up*(s+2);
    pose(mesh,idx,0,0,hip,.08*s,.123*s);
    pose(mesh,idx+1,idx,0,knee,0,0);
    pose(mesh,idx+2,idx+1,0,-hip-knee+.08*step,-.08*s,0);
  }
  pose(mesh,13,1,-drop*.78,tilt*.6-.1-p.kick*.18+drop*2,.164,.13*step,-.02,-.08*p.kick);
  const u=mesh.userData.u;
  u.hit.value=p.pain*6;u.guard.value=p.protection>0?.55:0;u.pulse.value=Math.sin(time*5);
  mesh.position.set(p.x,p.y,p.z);mesh.rotation.y=Math.PI-p.yaw;
}
const muzzleVector=new T.Vector3();
export class Hands{
  constructor(library){
    this.library=library;
    this.scene=new T.Scene();this.camera=new T.PerspectiveCamera(54,2,.02,8);
    this.group=new T.Group();this.scene.add(this.group);
    this.gun=heroModel(library,0);
    this.right=rig(library.get('glove-r'),'#677586','#dfff40',true);
    this.left=rig(library.get('glove-l'),'#677586','#dfff40',true);
    this.group.add(this.gun,this.right,this.left);
    this.tip=new T.Vector3();
    this.lastId=-1;this.sway=0;this.tilt=0;this.zoom=0;
  }
  set(id,skin){
    const [body,color]=coatFor(id,skin);
    this.gun.geometry=this.library.get(KEYS[id]);
    repaint(this.gun,body,color);repaint(this.right,'#637289',color);repaint(this.left,'#637289',color);
    this.lastId=id;this.skin=skin;
  }
  tick(p,skin,dt,t,turn,look,ratio){
    const id=slot(p).id,g=gear(p);
    if(id!==this.lastId||skin!==this.skin)this.set(id,skin);
    const [tip,grip,back,rail,scale]=PLACEMENT[id];
    const aim=p.aim,phase=p.traveled*1.66;
    const reload=p.reload>0?Math.sin(Math.PI*p.reload/g.load):0;
    const switching=p.change/.355;
    const walking=p.pace*(1-aim*.85);
    const bob=walking*Math.sin(phase),step=walking*Math.abs(Math.cos(phase));
    this.sway=damp(this.sway,clamp(turn*.8,-.067,.067),14,dt);
    this.tilt=damp(this.tilt,clamp(look*.68,-.065,.065),12,dt);
    this.camera.aspect=ratio;this.camera.fov=54+Math.max(0,1.45-ratio)*17;
    this.camera.updateProjectionMatrix();
    const stride=p.kick,reach=(id===3?1.058:1.34),zoom=aim*(1-reload);
    const rest=id===2?-.411:id===3?-.294:-.346;
    const lift=(id===2?-.695:-rail*.774*scale)-rest;
    const travel=1-.9*zoom;
    const handoff=clamp(reload*2.65,0,1);
    const extract=Math.pow(clamp((reload-.36)/.64,0,1),1.5);
    const slotX=[.12,.01,.27,-.21][id];
    this.group.scale.setScalar(.774*scale);
    this.group.position.set(
      (.478+.014*bob)*(1-zoom)+.142*reload-this.sway*travel,
      rest+lift*zoom+(.012*step+.005*Math.sin(t*2)-this.tilt)*travel-.19*switching+.129*reload+.019*stride,
      -reach+.098*stride+.27*switching-.012*reload+.12*zoom);
    this.group.rotation.set(.004*travel+stride*.038+.054*reload-.19*switching,
      Math.PI/2+.265*(1-zoom)+this.sway*travel+.232*reload,
      .016*bob*travel-.307*reload,'ZXY');
    this.right.position.set(back-.06,-.268,0);
    this.right.rotation.z=.195+step*.037;
    const start=id===3?-.203:grip+.012;
    this.left.position.set(start+(slotX-start)*handoff-.026*extract,
      (id===3?-.317:-.218)-handoff*.095-extract*.232,(id===3?-.105:-.012)-handoff*.036);
    this.left.rotation.set(-.13,.108,.07+handoff*.24+extract*.17);
    this.gun.userData.joints[1].makeTranslation(-extract*.026,-.234*extract,-extract*.036);
    this.gun.userData.u.pulse.value=Math.sin(t*6)+stride*2;
    this.group.updateMatrixWorld(true);
    this.tip.copy(muzzleVector.set(tip,0,0)).applyMatrix4(this.group.matrixWorld).project(this.camera);
  }
}
