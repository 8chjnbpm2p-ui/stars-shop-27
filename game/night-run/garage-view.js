import {finishKey,finishLevels} from './coachwork.js?v=1';
import * as T from '../../game2/three.module.js';
import {pad,tex,paintMaps,rasterCar,normalizeVisuals,visualKey} from './garage.js?v=10';
import {showroomVehicle} from './showroom-model.js?v=2';
import {getCar} from './car-catalog.js?v=2';

const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const tau=Math.PI*2;
const wrap=a=>((a+Math.PI)%tau+tau)%tau-Math.PI;
const color=0x0b1528;

// Fit actual model bounds in the camera frustum at every inspected yaw/pitch.
// The safety margin includes large aftermarket spoilers and raised roofs.
export function fitShowroomCamera(bounds,aspect,yaw,pitch,margin=.88){
  const b=bounds||{min:[-1.2,0,-2.5],max:[1.2,1.9,2.5]},targetY=(b.min[1]+b.max[1])*.5+.025;
  const fov=33,tan=Math.tan(fov*Math.PI/360),a=Math.max(.35,aspect);
  const c=Math.cos(yaw),s=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
  let required=0;
  for(const x of [b.min[0],b.max[0]])for(const y of [b.min[1],b.max[1]])for(const z of [b.min[2],b.max[2]]){
    const X=x*c+z*s,Z=z*c-x*s,Y=y-targetY;
    const screenY=Y*cp-Z*sp,depth=Z*cp+Y*sp;
    required=Math.max(required,depth+Math.abs(X)/(tan*a*margin),depth+Math.abs(screenY)/(tan*margin));
  }
  return {targetY,distance:Math.max(3.9,required+.10),fov};
}
function modelBounds(meshes){
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(const {geo} of meshes){const a=geo.attributes.position.array;
    for(let i=0;i<a.length;i++){const j=i%3;min[j]=Math.min(min[j],a[i]);max[j]=Math.max(max[j],a[i])}}
  return min.every(Number.isFinite)&&max.every(Number.isFinite)?{min,max}:null;
}
function rasterBounds(canvas){
  const w=canvas.width,h=canvas.height;
  try{
    const p=canvas.getContext('2d').getImageData(0,0,w,h).data;
    let x0=w,x1=-1,y0=h,y1=-1;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(p[(y*w+x)*4+3]){
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)
    }
    if(x1<0)return {x:0,y:0,w,h,clipped:false};
    const clipped=x0<=1||y0<=1||x1>=w-2||y1>=h-2,pad=3;
    x0=Math.max(0,x0-pad);y0=Math.max(0,y0-pad);x1=Math.min(w-1,x1+pad);y1=Math.min(h-1,y1+pad);
    return {x:x0,y:y0,w:x1-x0+1,h:y1-y0+1,clipped};
  }catch{return {x:0,y:0,w,h,clipped:false}}
}
function studioEnvironment(){
  const env=pad(512,256),c=env.getContext('2d'),g=c.createLinearGradient(0,0,0,256);
  g.addColorStop(0,'#1b2b40');g.addColorStop(.42,'#263b53');g.addColorStop(.63,'#182737');g.addColorStop(1,'#0c1726');
  c.fillStyle=g;c.fillRect(0,0,512,256);
  // Long luminaires produce the characteristic broad specular highlights on
  // polished automotive clearcoat. Soft borders reduce aliasing after PMREM.
  function panel(x,y,w,h,col){
    c.shadowColor=col;c.shadowBlur=16;c.fillStyle=col;c.fillRect(x,y,w,h);c.shadowBlur=0;
    c.fillStyle='#f0f7ff';c.globalAlpha=.72;c.fillRect(x+4,y+2,Math.max(1,w-8),Math.max(1,h-4));c.globalAlpha=1;
  }
  panel(15,35,131,19,'#fff0d3');panel(171,51,110,13,'#c8edff');
  panel(310,26,161,22,'#eff7ff');panel(386,96,23,70,'#81ceef');
  panel(88,97,20,71,'#a5eaff');panel(255,118,36,47,'#d7c8ff');
  return env;
}


// Isolated, reusable showroom. Rotation uses only the actual in-game meshes.
// Rendering is on-demand (drag, tuning, resize, short inertia), not a permanent
// second animation loop competing with the racing renderer on mobile.
export class GarageView{
  constructor(canvas){
    if(!canvas)throw Error('Garage canvas is required');
    this.canvas=canvas;this.active=false;this.disposed=false;this.switching=false;
    this.yaw=-.48;this.pitch=.30;this.velocity=0;this.pointer=null;this.raf=0;this.last=0;this.dirty=true;
    this.carId='vortex';this.visuals=normalizeVisuals();this.signature='';
    this.meshes=[];this.rasters=new Map();this.highPose=null;this.bounds=null;this.resources=new Set();
    this.onDown=e=>this._down(e);this.onMove=e=>this._move(e);this.onUp=e=>this._up(e);
    this.onCancel=e=>this._up(e,true);this.onKey=e=>this._key(e);
    this.onLoss=e=>{e.preventDefault();if(!this.disposed&&!this.switching)this._toLite()};
    this.onResize=()=>this.resize();
    this._bind();
    try{this._webgl()}catch{this._toLite()}
    this.setCar(this.carId,this.visuals);this.resize();
  }
  _keep(obj){this.resources.add(obj);return obj}
  _bind(){
    const c=this.canvas;c.style.touchAction='none';c.style.cursor='grab';
    if(c.tabIndex<0)c.tabIndex=0;
    if(!c.hasAttribute('aria-label'))c.setAttribute('aria-label','3D · Повернуть автомобиль');
    c.addEventListener('pointerdown',this.onDown);
    c.addEventListener('pointermove',this.onMove);
    c.addEventListener('pointerup',this.onUp);
    c.addEventListener('pointercancel',this.onCancel);
    c.addEventListener('lostpointercapture',this.onCancel);
    c.addEventListener('keydown',this.onKey);
    c.addEventListener('webglcontextlost',this.onLoss);
    if(typeof ResizeObserver==='function'){this.observer=new ResizeObserver(this.onResize);this.observer.observe(c)}
    else globalThis.addEventListener?.('resize',this.onResize);
  }
  _unbind(){
    const c=this.canvas;
    c.removeEventListener('pointerdown',this.onDown);
    c.removeEventListener('pointermove',this.onMove);
    c.removeEventListener('pointerup',this.onUp);
    c.removeEventListener('pointercancel',this.onCancel);
    c.removeEventListener('lostpointercapture',this.onCancel);
    c.removeEventListener('keydown',this.onKey);
    c.removeEventListener('webglcontextlost',this.onLoss);
    this.observer?.disconnect();this.observer=null;globalThis.removeEventListener?.('resize',this.onResize);
  }
  _webgl(){
    const r=this.renderer=new T.WebGLRenderer({canvas:this.canvas,antialias:true,alpha:false,powerPreference:'low-power'});
    r.setPixelRatio(1);
    r.outputColorSpace=T.SRGBColorSpace;
    r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.05;
    if(r.debug)r.debug.onShaderError=()=>{this.bad=true};
    const scene=this.scene=new T.Scene();scene.background=new T.Color(color);
    this.camera=new T.PerspectiveCamera(42,1,.1,75);
    this.car=new T.Group();scene.add(this.car);
    // Dark gradient studio backdrop, no network image or licensed asset.
    const bg=pad(512,320),bc=bg.getContext('2d');
    const gr=bc.createLinearGradient(0,0,0,320);
    gr.addColorStop(0,'#07101e');gr.addColorStop(.64,'#152c47');gr.addColorStop(1,'#090f1d');
    bc.fillStyle=gr;bc.fillRect(0,0,512,320);
    const glow=bc.createRadialGradient(330,120,0,330,120,190);
    glow.addColorStop(0,'#28697899');glow.addColorStop(1,'#28697800');bc.fillStyle=glow;bc.fillRect(0,0,512,320);
    const bgTex=this._keep(tex(bg));bgTex.wrapS=bgTex.wrapT=T.ClampToEdgeWrapping;scene.background=bgTex;
    const env=this._keep(tex(studioEnvironment()));env.mapping=T.EquirectangularReflectionMapping;env.wrapS=env.wrapT=T.ClampToEdgeWrapping;
    let pmrem;
    try{pmrem=new T.PMREMGenerator(r);const target=this._keep(pmrem.fromEquirectangular(env));scene.environment=target.texture}
    catch{scene.environment=env}
    finally{try{pmrem?.dispose()}catch{}}
    const mesh=(geometry,material,x,y,z,rx=0)=>{
      const m=new T.Mesh(this._keep(geometry),this._keep(material));m.position.set(x,y,z);m.rotation.x=rx;scene.add(m);return m;
    };
    // A soft horizon avoids the hard grid seam behind low sports cars.
    scene.fog=new T.Fog(0x162b42,10,18);
    mesh(new T.PlaneGeometry(78,78),new T.MeshStandardMaterial({color:0x0c1020,roughness:.78,metalness:.09}),0,-.20,0,-Math.PI/2);
    // Low circular podium and fine luminous inlay around its rim.
    mesh(new T.CylinderGeometry(3.12,3.2,.15,64,1),new T.MeshStandardMaterial({color:0x26374a,roughness:.36,metalness:.64}),0,-.091,0);
    mesh(new T.RingGeometry(3.02,3.045,80),new T.MeshBasicMaterial({color:0x4ed8e0,side:T.DoubleSide}),0,-.012,0,-Math.PI/2);
    mesh(new T.RingGeometry(2.94,2.95,80),new T.MeshBasicMaterial({color:0x56728c,side:T.DoubleSide}),0,-.012,0,-Math.PI/2);
    const grid=new T.GridHelper(28,28,0x263b58,0x1e2d43);
    grid.position.y=-.174;grid.material.transparent=true;grid.material.opacity=.14;
    this._keep(grid.geometry);this._keep(grid.material);scene.add(grid);
    const shadow=pad(128,128),sc=shadow.getContext('2d'),sg=sc.createRadialGradient(64,64,4,64,64,63);
    sg.addColorStop(0,'#010815d9');sg.addColorStop(.52,'#03091296');sg.addColorStop(1,'#02061100');
    sc.fillStyle=sg;sc.fillRect(0,0,128,128);
    const contact=mesh(new T.PlaneGeometry(4.0,5.6),new T.MeshBasicMaterial({map:this._keep(tex(shadow)),transparent:true,opacity:.8,depthWrite:false}),0,-.006,0,-Math.PI/2);
    contact.renderOrder=1;this.contact=contact;
    const pm=paintMaps();Object.values(pm).forEach(v=>this._keep(v));
    const option={vertexColors:true,side:T.DoubleSide};
    this.materials={
      coat:this._keep(new T.MeshPhysicalMaterial({...option,map:pm.paint,roughnessMap:pm.rough,roughness:.30,metalness:.38,clearcoat:.92,clearcoatRoughness:.12,envMapIntensity:1.04})),
      glass:this._keep(new T.MeshPhysicalMaterial({...option,roughness:.085,metalness:.17,clearcoat:.8,clearcoatRoughness:.1,transparent:true,opacity:.38,depthWrite:false,forceSinglePass:true,envMapIntensity:.94})),
      carbon:this._keep(new T.MeshStandardMaterial({side:T.DoubleSide,map:pm.carbon,roughness:.36,metalness:.30,envMapIntensity:.85})),
      flat:this._keep(new T.MeshStandardMaterial({...option,roughness:.53,metalness:.14,envMapIntensity:.75})),
      rubber:this._keep(new T.MeshStandardMaterial({...option,roughness:.92,metalness:.01,envMapIntensity:.28})),
      alloy:this._keep(new T.MeshPhysicalMaterial({...option,roughness:.24,metalness:.82,clearcoat:.48,clearcoatRoughness:.19,envMapIntensity:1.25})),
      trim:this._keep(new T.MeshStandardMaterial({...option,roughness:.43,metalness:.25,envMapIntensity:.72})),
      interior:this._keep(new T.MeshStandardMaterial({...option,roughness:.66,metalness:.02,envMapIntensity:.55})),
      lens:this._keep(new T.MeshPhysicalMaterial({...option,roughness:.06,metalness:.14,clearcoat:.95,transparent:true,opacity:.26,depthWrite:false,forceSinglePass:true,envMapIntensity:1.12})),
      light:this._keep(new T.MeshBasicMaterial(option))
    };
    scene.add(new T.HemisphereLight(0xe4f6ff,0x424754,1.04));
    const light=(c,intensity,x,y,z)=>{
      const l=new T.DirectionalLight(c,intensity);l.position.set(x,y,z);scene.add(l);
    };
    light(0xfff4e3,2.14,4,7,5);light(0xabdcff,1.55,-4,3,-4);light(0xfff2ed,.92,3,2,-5);light(0xe1efff,.68,0,8,-2);
    this.mode='webgl';
  }
  _toLite(){
    if(this.disposed||this.switching||this.mode==='lite')return;
    this.switching=true;
    try{
      this._clearCar();
      const r=this.renderer;
      if(r){try{r.dispose()}catch{}}
      this.renderer=null;this.scene=null;this.car=null;this.camera=null;
      for(const obj of this.resources)try{obj.dispose()}catch{}
      this.resources.clear();
      let fallback;
      try{fallback=this.canvas.getContext('2d',{alpha:false})}catch{}
      // Once a WebGL context has been claimed, a 2D context requires a fresh
      // canvas. Preserve the DOM identity attributes and pointer behavior.
      if(!fallback){
        const old=this.canvas,fresh=old.cloneNode(false);
        this._unbind();old.replaceWith(fresh);this.canvas=fresh;this._bind();
        fallback=fresh.getContext('2d',{alpha:false});
      }
      if(!fallback)throw Error('No garage renderer');
      this.ctx=fallback;this.mode='lite';this.bad=false;
      this._buildCar();this.resize();
    }finally{this.switching=false;this._invalidate()}
  }
  _clearCar(){
    if(this.car)for(const m of [...this.car.children])this.car.remove(m);
    for(const {geo} of this.meshes||[])try{geo.dispose()}catch{}
    this.meshes=[];this.rasters.clear();this.highPose=null;this.bounds=null;
  }
  _buildCar(){
    this.meshes=showroomVehicle(this.carId,{...this.visuals,showroom:true,lite:this.mode==='lite'});
    this.bounds=modelBounds(this.meshes);
    if(this.mode==='webgl')for(const {geo,key} of this.meshes){
      const m=new T.Mesh(geo,this.materials[key]||this.materials.flat);
      if(key==='glass')m.renderOrder=2;
      if(key==='lens')m.renderOrder=3;
      this.car.add(m)
    }
  }
  setCar(id,visuals={}){
    if(this.disposed)return;
    const key=getCar(id).id,v={...normalizeVisuals(visuals),...finishLevels(visuals)},signature=key+':'+visualKey(v)+finishKey(v);
    if(signature===this.signature&&this.meshes.length)return;
    this.carId=key;this.visuals=v;this.signature=signature;
    this._clearCar();this._buildCar();this._invalidate();
  }
  resize(width,height){
    if(this.disposed)return;
    const rect=this.canvas.getBoundingClientRect(),w=Number(width)||rect.width,h=Number(height)||rect.height;
    if(w<2||h<2)return;
    const density=Math.min(2,globalThis.devicePixelRatio||1,Math.sqrt(850000/(w*h)));
    const W=Math.max(2,Math.round(w*density)),H=Math.max(2,Math.round(h*density));
    if(this.canvas.width!==W||this.canvas.height!==H){
      if(this.mode==='webgl')this.renderer.setSize(W,H,false);
      else{this.canvas.width=W;this.canvas.height=H}
    }
    this.width=W;this.height=H;this._invalidate();
  }
  start(){if(this.disposed)return;this.active=true;this.last=0;this.resize();this._invalidate()}
  stop(){
    this.active=false;
    if(this.raf)cancelAnimationFrame(this.raf);
    this.raf=0;this.velocity=0;this.last=0;
    if(this.pointer!==null)try{this.canvas.releasePointerCapture(this.pointer)}catch{}
    this.pointer=null;this.canvas.style.cursor='grab';
  }
  dispose(){
    if(this.disposed)return;
    this.stop();this.disposed=true;this._unbind();this._clearCar();
    for(const o of this.resources)try{o.dispose()}catch{}
    this.resources.clear();
    if(this.renderer){try{this.renderer.dispose();this.renderer.forceContextLoss()}catch{}}
    this.renderer=null;this.scene=null;this.car=null;this.ctx=null;
  }
  _down(e){
    if(!this.active||this.disposed||this.pointer!==null||e.pointerType==='mouse'&&e.button!==0)return;
    e.preventDefault();this.pointer=e.pointerId;this.lastX=e.clientX;this.lastY=e.clientY;this.dragTime=performance.now();this.velocity=0;
    try{this.canvas.setPointerCapture(e.pointerId)}catch{}
    this.canvas.style.cursor='grabbing';
  }
  _move(e){
    if(!this.active||this.pointer!==e.pointerId)return;
    if(e.cancelable)e.preventDefault();
    const now=performance.now(),dx=e.clientX-this.lastX,dy=e.clientY-this.lastY;
    this.yaw=wrap(this.yaw+dx*.012);
    this.pitch=clamp(this.pitch+dy*.004,.14,.67);
    this.velocity=clamp(dx*.012/Math.max(8,now-this.dragTime)*1000,-4,4);
    this.lastX=e.clientX;this.lastY=e.clientY;this.dragTime=now;this._invalidate();
  }
  _up(e,cancel=false){
    if(this.pointer!==e.pointerId)return;
    const id=this.pointer;this.pointer=null;
    try{this.canvas.releasePointerCapture(id)}catch{}
    this.canvas.style.cursor='grab';
    if(cancel||this.mode==='lite'||performance.now()-this.dragTime>100||globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)this.velocity=0;
    this._invalidate();
  }
  _key(e){
    if(!this.active||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();e.stopPropagation();
    if(e.key==='ArrowLeft'||e.key==='ArrowRight')this.yaw=wrap(this.yaw+(e.key==='ArrowLeft'?-.21:.21));
    else this.pitch=clamp(this.pitch+(e.key==='ArrowUp'?-.075:.075),.14,.67);
    this.velocity=0;this._invalidate();
  }
  _invalidate(){
    this.dirty=true;
    if(this.active&&!this.disposed&&!this.raf)this.raf=requestAnimationFrame(t=>this._frame(t));
  }
  _frame(timestamp){
    this.raf=0;if(!this.active||this.disposed)return;
    const dt=this.last?Math.min(.04,(timestamp-this.last)/1000):.016;this.last=timestamp;
    if(this.pointer===null&&Math.abs(this.velocity)>.012){
      this.yaw=wrap(this.yaw+this.velocity*dt);this.velocity*=Math.exp(-dt*6.8);this.dirty=true;
    }
    if(this.dirty&&this.width&&this.height){
      this.dirty=false;
      try{if(this.mode==='webgl')this._drawWebGL();else this._drawLite()}
      catch(e){if(this.mode==='webgl')this._toLite();else throw e}
    }
    if(this.dirty||this.pointer===null&&Math.abs(this.velocity)>.012){
      if(this.active&&!this.raf)this.raf=requestAnimationFrame(t=>this._frame(t))
    }else this.last=0;
  }
  _drawWebGL(){
    const aspect=this.width/this.height,cam=this.camera,fit=fitShowroomCamera(this.bounds,aspect,this.yaw,this.pitch);
    cam.aspect=aspect;cam.fov=fit.fov;cam.position.set(0,fit.targetY+fit.distance*Math.sin(this.pitch),fit.distance*Math.cos(this.pitch));cam.lookAt(0,fit.targetY,0);cam.updateProjectionMatrix();
    this.scene.fog.near=fit.distance+3.34;this.scene.fog.far=fit.distance+8.3;
    this.car.rotation.y=this.yaw;this.contact.rotation.z=this.yaw;
    this.renderer.render(this.scene,cam);if(this.bad)throw Error('garage shader');
  }
  _drawLite(){
    const c=this.ctx,w=this.width,h=this.height;
    const bg=c.createLinearGradient(0,0,0,h);bg.addColorStop(0,'#08101f');bg.addColorStop(.58,'#213d54');bg.addColorStop(1,'#0c172a');
    c.fillStyle=bg;c.fillRect(0,0,w,h);
    const glow=c.createRadialGradient(w*.69,h*.27,0,w*.69,h*.27,h*.67);glow.addColorStop(0,'#44bed748');glow.addColorStop(1,'#44bed700');c.fillStyle=glow;c.fillRect(0,0,w,h);
    c.lineWidth=Math.max(1,w/650);c.strokeStyle='#62809e30';
    for(let i=-6;i<=6;i++){c.beginPath();c.moveTo(w*.50+i*w*.045,h*.56);c.lineTo(w*.50+i*w*.19,h);c.stroke()}
    for(let i=0;i<5;i++){const y=h*(.57+(i/4)**2*.43);c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke()}
    const rx=Math.min(w*.43,h*.68),ry=Math.min(h*.125,rx*.26),cx=w*.5,cy=h*.78;
    c.beginPath();c.ellipse(cx,cy+ry*.17,rx,ry,0,0,tau);c.fillStyle='#0a152b';c.fill();
    c.beginPath();c.ellipse(cx,cy,rx,ry,0,0,tau);c.fillStyle='#2c4056';c.fill();c.strokeStyle='#54d8e6';c.stroke();
    c.beginPath();c.ellipse(cx,cy,rx*.93,ry*.87,0,0,tau);c.strokeStyle='#5e93a16e';c.stroke();
    c.beginPath();c.ellipse(cx,cy+ry*.06,rx*.70,ry*.55,0,0,tau);c.fillStyle='#07101c99';c.fill();
    // Responsive low-resolution drag frames, then a crisp, oversampled
    // settled pose. Cache just one high frame and at most eight drag poses.
    const settled=this.pointer===null,ticks=settled?72:24,index=((Math.round(this.yaw/tau*ticks)%ticks)+ticks)%ticks;
    const step=settled?.035:.075,tiltIndex=Math.round((this.pitch-.14)/step),posePitch=clamp(.14+tiltIndex*step,.14,.67);
    const resolution=Math.round(settled?clamp(Math.min(w*.94,h*1.62)*1.26,480,640):clamp(Math.min(w*.9,h*1.22)*.69,240,320));
    const poseKey=[index,tiltIndex,resolution].join(':');
    let record=settled?(this.highPose?.key===poseKey?this.highPose:null):this.rasters.get(poseKey);
    if(!record){
      let image=rasterCar(this.meshes,index/ticks*tau,resolution,false,.56,posePitch),bounds=rasterBounds(image);
      if(bounds.clipped){image=rasterCar(this.meshes,index/ticks*tau,resolution,false,.47,posePitch);bounds=rasterBounds(image)}
      record={key:poseKey,image,bounds};
      if(settled)this.highPose=record;
      else{this.rasters.set(poseKey,record);if(this.rasters.size>8)this.rasters.delete(this.rasters.keys().next().value)}
    }
    const {image,bounds}=record,scale=Math.min(w*.89/bounds.w,h*.68/bounds.h),iw=bounds.w*scale,ih=bounds.h*scale;
    c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
    c.drawImage(image,bounds.x,bounds.y,bounds.w,bounds.h,cx-iw/2,cy-ih*.93,iw,ih);
  }
}
