import * as T from 'three';
import {Quality} from './quality.js';
import {studioBack} from './studio.js';
import {Library} from './resources.js';
import {ArenaArt} from './architecture.js';
import {createMap,eye,distance,damp,clamp,visible} from './arena.js';
import {gear,slot} from './simulation.js';
import {heroModel,Hands,KEYS,coatFor,repaint,animatePilot,pilotModel} from './rigs.js';
const Y=new T.Vector3(0,1,0);
const frustum=new T.Frustum(),vp=new T.Matrix4(),bounds=new T.Sphere(new T.Vector3(),1.54),labelPoint=new T.Vector3();
const teamColor=[0x46e6ff,0xff6446];
const fov=(aspect,f=69)=>Math.max(52,Math.min(79,2*180/Math.PI*Math.atan(Math.tan(f/360*Math.PI)*1.63/aspect)));
function freeMeshes(group){
  group.traverse(x=>{if(x.geometry&&!x.userData.u)x.geometry.dispose();if(x.material)x.material.dispose()});
}
function point(obj){return new T.Vector3(obj.x,obj.y,obj.z)}
class Effects{
  constructor(scene,halo){
    this.root=new T.Group();scene.add(this.root);
    this.shots=[];this.particles=[];
    const geo=new T.CylinderGeometry(.010,.014,1,5),mat=teamColor.map(color=>new T.MeshBasicMaterial({color,transparent:true,opacity:.96,depthWrite:false,blending:T.AdditiveBlending}));
    const sparks=new T.OctahedronGeometry(.036,0);
    const sparkMat=teamColor.map(color=>new T.MeshBasicMaterial({color}));
    const flashMat=teamColor.map(color=>new T.SpriteMaterial({map:halo,color,depthWrite:false,transparent:true,opacity:.97,blending:T.AdditiveBlending}));
    for(let i=0;i<32;i++){
      const mesh=new T.Mesh(geo,mat[0]);mesh.visible=false;this.root.add(mesh);
      const flare=new T.Sprite(flashMat[0]);flare.visible=false;this.root.add(flare);
      this.shots.push({mesh,flare,age:1});
    }
    // Two shared opaque instance batches replace up to 100 draw calls and
    // scene nodes during simultaneous impacts. Preserve every spark's pose.
    this.sparkBatches=sparkMat.map(material=>{
      const mesh=new T.InstancedMesh(sparks,material,100);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;this.root.add(mesh);return mesh;
    });
    for(let i=0;i<100;i++)this.particles.push({pose:new T.Object3D(),velocity:new T.Vector3(),ttl:0,side:0});
    Object.assign(this,{mat,sparkMat,flashMat,next:0,spark:0});
  }
  pop(pos,side,num,big){
    for(let i=0;i<num;i++){
      const s=this.particles[this.spark++%this.particles.length];
      s.ttl=s.start=(.125+Math.random()*.24)*(big?1.85:1);
      const k=big?4.4:2.68;
      s.velocity.set((Math.random()-.5)*k,Math.random()*k,(Math.random()-.5)*k);
      s.pose.position.copy(pos);s.side=side;
      s.pose.scale.setScalar(big?2.8:1);
    }
  }
  pulse(e,p,camera,tip,quality){
    const end=point(e.end),side=p.team;
    const s=this.shots[this.next++%this.shots.length];
    // The hands have a separate projection. Preserve XY only, then put
    // the effect just in front of the eye even when a cover is very close.
    const start=p.id===0
      ?new T.Vector3(tip.x,tip.y,.5).unproject(camera).sub(camera.position)
        .setLength(Math.min(.57,camera.position.distanceTo(end)*.64)).add(camera.position)
      :new T.Vector3(p.x+Math.sin(p.yaw)*.88,eye(p)-.22,p.z-Math.cos(p.yaw)*.88);
    const d=end.clone().sub(start),l=d.length();
    s.mesh.visible=l>.18;s.mesh.material=this.mat[side];s.mesh.position.copy(start).lerp(end,.5);
    s.mesh.quaternion.setFromUnitVectors(Y,d.normalize());s.mesh.scale.set(1,l,1);
    s.flare.visible=true;s.flare.position.copy(end).addScaledVector(d,-.09);
    s.flare.material=this.flashMat[side];s.flare.scale.setScalar(e.hit<0?.78:1.4);
    s.age=0;
    if(quality||e.id===0||e.hit===0)this.pop(s.flare.position,side,quality===2?6:3,false);
  }
  tick(dt){
    for(const s of this.shots)if(s.age<.18){
      s.age+=dt;
      s.mesh.visible=s.age<.066;
      s.mesh.scale.x=s.mesh.scale.z=Math.max(.05,1-s.age*13);
      s.flare.visible=s.age<.134;
    }
    for(const s of this.particles)if(s.ttl>0){
      s.ttl-=dt;s.velocity.y-=dt*7;s.pose.position.addScaledVector(s.velocity,dt);
      s.pose.rotation.x+=dt*9;s.pose.rotation.z+=dt*11;
      s.pose.scale.multiplyScalar(Math.exp(-dt*2.6));
    }
  }
  sync(){
    const count=[0,0];
    for(const s of this.particles)if(s.ttl>0){
      s.pose.updateMatrix();this.sparkBatches[s.side].setMatrixAt(count[s.side]++,s.pose.matrix);
    }
    for(let i=0;i<2;i++){
      const m=this.sparkBatches[i];m.count=count[i];m.visible=m.count>0;
      if(m.count){m.instanceMatrix.clearUpdateRanges();m.instanceMatrix.addUpdateRange(0,m.count*16);m.instanceMatrix.needsUpdate=true}
    }
  }
  clear(){
    for(const s of this.shots){s.age=1;s.mesh.visible=s.flare.visible=false}
    for(const s of this.particles)s.ttl=0;
    this.sync();
  }
}
export class Renderer{
  constructor(canvas){
    this.canvas=canvas;
    // High-density touch screens already supersample the viewport. Avoid the
    // extra per-frame multisample resolve on mobile; retain desktop MSAA.
    this.mobile=!!window.matchMedia?.('(pointer: coarse)').matches||navigator.maxTouchPoints>0;
    this.r=new T.WebGLRenderer({canvas,alpha:true,antialias:!this.mobile,depth:true,stencil:false,powerPreference:'high-performance',preserveDrawingBuffer:false});
    this.r.autoClear=false;this.r.setClearColor(0,0);this.r.info.autoReset=false;
    this.library=new Library();this.quality=new Quality(this.mobile);
    this.arts=new Map();this.view='menu';this.models=[];this.labels=[];
    this.camera=new T.PerspectiveCamera(65,2,.055,180);
    this.displayCamera=new T.PerspectiveCamera(31,2,.02,12);
    this.studio=new T.Scene();this.back=studioBack();this.studio.add(this.back);this.pics={};this.elapsed=0;this.zoom=1;
    this.yaw=0;this.pitch=0;this.turn=0;this.sweep=0;this.pointer=0;
  }
  async load(on){
    await this.library.load(on);
    this.hands=new Hands(this.library);
    this.hero=heroModel(this.library,0);this.studio.add(this.hero);
    const s=Array.from({length:10},(_,i)=>pilotModel(this.library,i<5?0:1));
    this.models=s;
    this.heroId=0;this.heroSkin=0;
    this.winner=pilotModel(this.library,0);this.winner.visible=false;this.studio.add(this.winner);
    this.resize();
    this.menu(.016);
  }
  resize(w=this.canvas.clientWidth||innerWidth,h=this.canvas.clientHeight||innerHeight){
    this.width=w;this.height=h;this.aspect=w/h;
    const [px,py]=this.quality.size(w,h,window.devicePixelRatio||1,this.view==='menu');
    if(px!==this.canvas.width||py!==this.canvas.height)this.r.setSize(px,py,false);
    this.camera.aspect=this.displayCamera.aspect=this.aspect;this.displayCamera.updateProjectionMatrix();
  }
  showGear(id,skin=0){
    this.hero.visible=true;this.winner.visible=false;
    if(id!==this.heroId||skin!==this.heroSkin){
      this.hero.geometry=this.library.get(KEYS[id]);repaint(this.hero,...coatFor(id,skin));
      this.heroId=id;this.heroSkin=skin;this.sweep=1;
    }
  }
  turnHero(dx,dy){
    this.turn+=dx*.009;this.pitch=clamp(this.pitch+dy*.005,-.65,.65);
  }
  studioMode(){
    this.view='menu';this.hero.visible=true;this.winner.visible=false;
    this.resize();
  }
  menu(dt,style='home'){
    this.elapsed+=dt;const t=this.elapsed;
    const id=this.heroId,m=this.hero;
    const detail=style==='gear',result=style==='result';
    m.visible=!result;this.winner.visible=result;
    const bg=this.back.material.uniforms;
    bg.time.value=t;bg.aspect.value=this.aspect;
    bg.offset.value=detail?-.159:result?-.31:.03;
    bg.strength.value=style==='dim'?.68:1;
    bg.theme.value.copy(m.userData.u.trim.value);
    this.sweep=damp(this.sweep,0,11,dt);
    this.yaw=damp(this.yaw,this.turn,19,dt);
    const cam=this.displayCamera;
    cam.position.set(0,0,2.4);
    const w=2*2.4*Math.tan(.5*cam.fov*Math.PI/180)*this.aspect;
    const f=this.aspect;
    const fit=clamp(f/1.91,.59,1.09);
    const scale=[.691,.804,.537,.87][id]*fit*(detail?.907:1)*(1-.18*this.sweep);
    m.scale.setScalar(scale);
    m.position.set(w*(detail?-.162:.02)+[.035,.053,.091,.031][id]*scale,
      (detail?.061:.019)+.017*Math.sin(t*1.42)+.055*scale,0);
    m.rotation.set(.14+.058*Math.cos(t*.68)+this.pitch,2.61+.145*Math.sin(t*.62)+this.yaw+.69*this.sweep,-.146-.021*Math.sin(t*.79),'ZXY');
    m.userData.u.pulse.value=Math.sin(t*3.03);
    if(result&&this.pose){
      const q=this.pose;animatePilot(this.winner,q,t,1);
      this.winner.scale.setScalar(.536);
      this.winner.position.set(-w*.324,-.50,.03);
      this.winner.rotation.y=.49+.13*Math.sin(t*1.5);
    }
    this.r.info.reset();this.r.clear();this.r.render(this.studio,cam);
  }
  picture(key){
    if(this.pics[key])return this.pics[key];
    const r=this.r,old=[this.canvas.width,this.canvas.height];
    const camera=new T.PerspectiveCamera(30,2,.035,185);
    let target,scene=new T.Scene();
    if(key==='map'||key==='range'){
      r.setSize(514,250,false);
      const art=this.prepare(key==='range');scene=art.scene;
      camera.aspect=514/250;camera.fov=60;camera.updateProjectionMatrix();
      camera.position.set(...(key==='map'?[12.65,6.8,10.8]:[6.4,3.34,9.68]));
      camera.lookAt(0,key==='map'?4:2,0);
      art.update(.5,camera,1);
    }else if(key.startsWith('pilot')){
      r.setSize(280,320,false);
      target=pilotModel(this.library,+key.at(-1));scene.add(target);
      const p={id:0,x:0,z:0,y:-1.313,traveled:0,pace:0,duck:0,grounded:true,lean:0,pitch:0,kick:0,protection:0,pain:0};
      camera.aspect=280/320;camera.updateProjectionMatrix();
      camera.position.set(-.08,0,2.29);
      animatePilot(target,p,2,0);target.rotation.y=key.endsWith('0')?.84:-.56;
    }else{
      r.setSize(300,135,false);
      const [,n,skin]=key.split('-');
      camera.aspect=300/135;camera.updateProjectionMatrix();
      camera.position.z=2.4;
      target=heroModel(this.library,+n,+skin);scene.add(target);
      target.rotation.set(.08,2.83,-.065,'ZXY');
      target.position.set([.02,.043,.137,.05][n],.073,0);target.scale.setScalar([1.068,1.23,.87,1.33][n]);
    }
    r.clear();r.render(scene,camera);
    const src=this.pics[key]=this.canvas.toDataURL('image/png');
    r.setSize(old[0],old[1],false);
    target?.material.dispose();
    return src;
  }
  prepare(practice){
    if(!this.arts.has(practice)){
      const art=new ArenaArt(createMap(practice));
      art.effects=new Effects(art.scene,art.halos);
      this.arts.set(practice,art);
    }
    return this.arts.get(practice);
  }
  enter(g){
    const art=this.art=this.prepare(g.practice);
    art.effects.clear();this.labels.length=0;
    for(let i=0;i<this.models.length;i++){
      const m=this.models[i],p=g.actors[i];
      if(!p){m.visible=false;continue}
      repaint(m,p.team?'#ffd3c5':'#c6ecef',p.team?'#ff493b':'#05ceff');art.scene.add(m);
    }
    this.view='match';this.kick=0;this.flash=0;this.eyeY=eye(g.player);this.zoom=1;
    this.hands.sway=this.hands.tilt=0;this.quality.newWindow();this.resize();
  }
  showWinner(g){
    const q=g.actors.filter(a=>a.team===(g.winner<0?g.player.team:g.winner)).sort((a,b)=>b.score-a.score||a.falls-b.falls)[0];
    this.pose={...q,traveled:0,pace:0,grounded:true,duck:0,lean:0,kick:0,pitch:0,protection:0,flash:0,pain:0,reload:0};
    repaint(this.winner,q.team?'#ffd3c5':'#c6ecef',q.team?'#ff493b':'#05ceff');
    this.studioMode();
  }
  draw(g,dt,events,skin=0,turn=0,look=0){
    const r=this.r,cam=this.camera,art=this.art,p=g.player,q=this.quality.stage;
    this.elapsed+=dt;
    const dead=p.alive?0:1-clamp(p.respawn/2.45,0,1);
    this.zoom=damp(this.zoom,1+p.aim*(gear(p).zoom-1),22,dt);
    this.kick*=Math.exp(-dt*18);this.flash=Math.max(0,this.flash-dt);
    for(const e of events){
      if(e.kind==='pulse'&&e.id===0){this.kick=.009+(e.weapon===2?.011:0);this.flash=.07}
      if(e.kind==='spawn'&&e.id===0){this.eyeY=eye(p);this.zoom=1}
    }
    const running=p.pace*(1-p.aim*.81)*Number(p.grounded);
    const bob=.021*running*Math.sin(p.traveled*3.33);
    this.eyeY=damp(this.eyeY,eye(p),p.grounded?29:43,dt);
    cam.position.set(p.x,this.eyeY+bob-.59*dead,p.z);
    cam.rotation.set(p.pitch+this.kick-dead*.21,-p.yaw,-.26*p.lean+running*.005*Math.sin(p.traveled*1.66)+dead*.083,'YXZ');
    cam.fov=(fov(this.aspect,g.practice?67:69)+p.pace*2.34)/this.zoom;
    cam.updateProjectionMatrix();cam.updateMatrixWorld(true);
    art.update(g.t,cam,q);this.hands.tick(p,skin,dt,g.t,turn,look,this.aspect);
    this.labels.length=0;
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
    for(const a of g.actors){
      const m=this.models[a.id],d=distance(p,a);
      bounds.center.set(a.x,a.y+.92,a.z);
      const seen=a.id!==0&&a.alive&&frustum.intersectsSphere(bounds);
      m.visible=seen;
      if(seen){
        m.geometry=this.library.get(d>[10,16,23][q]?'pilot-far':'pilot');
        animatePilot(m,a,g.t);
        if(d<32&&visible(g.map,p,a,.84)){
          const pt=labelPoint.set(a.x,a.y+2.18-a.duck*.54,a.z).project(cam);
          if(pt.z<1&&Math.abs(pt.x)<1&&Math.abs(pt.y)<1)this.labels.push({id:a.id,x:.5+pt.x*.5,y:.5-pt.y*.5,d});
        }
      }
      art.shadow(a.id,a,seen&&d<[19,28,40][q]);
    }
    art.effects.tick(dt);
    for(const e of events){
      if(e.kind==='pulse')art.effects.pulse(e,g.actors[e.id],cam,this.hands.tip,q);
      else if(e.kind==='point'){
        const a=g.actors[e.victim];art.effects.pop(new T.Vector3(a.x,a.y+1,a.z),a.team,12+q*6,true);
      }
    }
    art.effects.sync();
    r.info.reset();r.clear();r.render(art.scene,cam);
    if(p.alive&&!(slot(p).id===2&&p.aim>.89)){r.clearDepth();r.render(this.hands.scene,this.hands.camera)}
  }
  dispose(){
    for(const m of this.models){m.removeFromParent();m.material.dispose()}
    for(const art of this.arts.values())art.dispose();
    freeMeshes(this.studio);freeMeshes(this.hands.scene);this.library.dispose();this.r.dispose();
  }
}
