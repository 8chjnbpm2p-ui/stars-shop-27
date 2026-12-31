import {workshop} from './workshop.js?v=53';
import {finishKey,finishLevels} from './coachwork.js?v=53';
import * as T from '../../game2/three.module.js';
import {pad,tex,paintMaps,rasterCar,normalizeVisuals,visualKey} from './garage.js?v=53';
import {showroomVehicle} from './showroom-model.js?v=53';
import {getCar} from './car-catalog.js?v=53';
import {graphicsProfile,displayMetrics,drawingBufferSize} from './graphics-quality.js?v=53';
import {importedMeshReady,importedMeshStatus,preloadImportedVehicle} from './imported-vehicle.js?v=53';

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
  for(const q of b.sections||[b])
  for(const x of [q.min[0],q.max[0]])for(const y of [q.min[1],q.max[1]])for(const z of [q.min[2],q.max[2]]){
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
  if(!min.every(Number.isFinite)||!max.every(Number.isFinite))return null;
  // A roof corner above the bumper makes a single bounding box waste
  // screen space. Fit small longitudinal slices to the actual silhouette.
  const sections=Array.from({length:25},()=>({min:[9,9,9],max:[-9,-9,-9]}));
  const step=24/Math.max(.01,max[2]-min[2]);
  for(const {geo} of meshes){
    const a=geo.attributes.position.array;
    for(let i=0;i<a.length;i+=3){
      const part=sections[Math.floor((a[i+2]-min[2])*step)];
      for(let j=0;j<3;j++){part.min[j]=Math.min(part.min[j],a[i+j]);part.max[j]=Math.max(part.max[j],a[i+j])}
    }
  }
  return {min,max,sections:sections.filter(q=>q.min[0]<9)};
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
function studioEnvironment(high=false){
  const scale=high?2:1,env=pad(512*scale,256*scale),c=env.getContext('2d');
  c.scale(scale,scale);const g=c.createLinearGradient(0,0,0,256);
  g.addColorStop(0,'#1b2b40');g.addColorStop(.42,'#263b53');g.addColorStop(.63,'#182737');g.addColorStop(1,'#0c1726');
  c.fillStyle=g;c.fillRect(0,0,512,256);
  // Long luminaires produce the characteristic broad specular highlights on
  // polished automotive clearcoat. Soft borders reduce aliasing after PMREM.
  function panel(x,y,w,h,col){
    c.shadowColor=col;c.shadowBlur=16*scale;c.fillStyle=col;c.fillRect(x,y,w,h);c.shadowBlur=0;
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
  constructor(canvas,initial='vortex',quality=0){
    if(!canvas)throw Error('Garage canvas is required');
    this.canvas=canvas;this.active=false;this.disposed=false;this.switching=false;
    this.quality=quality;this.profile=graphicsProfile(quality,displayMetrics(),'garage');
    this.yaw=2.31;this.pitch=.172;this.zoom=1;this.hands=new Map();this.velocity=0;this.pointer=null;this.raf=0;this.last=0;this.dirty=true;
    this.carId=getCar(initial).id;this.visuals=normalizeVisuals();this.signature='';
    this.meshes=[];this.rasters=new Map();this.highPose=null;this.bounds=null;this.resources=new Set();
    this.onDown=e=>this._down(e);this.onMove=e=>this._move(e);this.onUp=e=>this._up(e);
    this.onWheel=e=>{if(this.active){e.preventDefault();this.setZoom(this.zoom*Math.exp(-e.deltaY*.0015))}};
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
    c.addEventListener('wheel',this.onWheel,{passive:false});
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
    c.removeEventListener('wheel',this.onWheel);
    c.removeEventListener('keydown',this.onKey);
    c.removeEventListener('webglcontextlost',this.onLoss);
    this.observer?.disconnect();this.observer=null;globalThis.removeEventListener?.('resize',this.onResize);
  }
  _webgl(){
    const r=this.renderer=new T.WebGLRenderer({canvas:this.canvas,antialias:true,alpha:false,powerPreference:this.profile.sharp?'high-performance':'low-power'});
    r.setPixelRatio(1);this.maxDimension=Math.min(r.capabilities.maxTextureSize||8192,8192);
    r.outputColorSpace=T.SRGBColorSpace;
    r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.05;
    if(r.debug)r.debug.onShaderError=()=>{this.bad=true};
    const scene=this.scene=new T.Scene();scene.background=new T.Color(color);
    this.camera=new T.PerspectiveCamera(42,1,.1,75);
    this.car=new T.Group();scene.add(this.car);
    workshop(scene,v=>this._keep(v));
    const env=this._keep(tex(studioEnvironment(this.profile.sharp)));env.mapping=T.EquirectangularReflectionMapping;env.wrapS=env.wrapT=T.ClampToEdgeWrapping;
    let pmrem;
    try{pmrem=new T.PMREMGenerator(r);const target=this._keep(pmrem.fromEquirectangular(env));scene.environment=target.texture}
    catch{scene.environment=env}
    finally{try{pmrem?.dispose()}catch{}}
    const mesh=(geometry,material,x,y,z,rx=0)=>{
      const m=new T.Mesh(this._keep(geometry),this._keep(material));m.position.set(x,y,z);m.rotation.x=rx;scene.add(m);return m;
    };
    scene.fog=new T.Fog(0x16202f,12,26);
    const shadow=pad(128,128),sc=shadow.getContext('2d'),sg=sc.createRadialGradient(64,64,4,64,64,63);
    sg.addColorStop(0,'#03060bff');sg.addColorStop(.52,'#010105ef');sg.addColorStop(1,'#02061100');
    sc.fillStyle=sg;sc.fillRect(0,0,128,128);
    const contact=mesh(new T.PlaneGeometry(3.31,6.05),new T.MeshBasicMaterial({map:this._keep(tex(shadow)),transparent:true,opacity:.99,depthWrite:false}),0,-.006,0,-Math.PI/2);
    contact.renderOrder=1;this.contact=contact;
    const pm=paintMaps();Object.values(pm).forEach(v=>this._keep(v));
    if(this.profile.sharp){
      // Oblique tarmac/carbon/floor sampling is visibly sharper on a tablet.
      const anisotropy=Math.min(8,r.capabilities.getMaxAnisotropy());
      for(const resource of this.resources)if(resource.isTexture&&resource.wrapS===T.RepeatWrapping){resource.anisotropy=anisotropy;resource.needsUpdate=true;}
    }
    const option={vertexColors:true,side:T.DoubleSide};
    this.materials={
      coat:this._keep(new T.MeshPhysicalMaterial({...option,map:pm.paint,roughnessMap:pm.rough,roughness:this.profile.sharp?.25:.30,metalness:.38,clearcoat:.96,clearcoatRoughness:this.profile.sharp?.085:.12,envMapIntensity:this.profile.sharp?1.12:1.04})),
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
      const l=new T.DirectionalLight(c,intensity);l.position.set(x,y,z);scene.add(l);return l;
    };
    const key=light(0xfff4e3,2.14,4,7,5);
    light(0xabdcff,1.55,-4,3,-4);light(0xfff2ed,.92,3,2,-5);light(0xe1efff,.68,0,8,-2);
    if(this.profile.shadow){
      // A real directional shadow follows the inspected 3D vehicle; the
      // original soft contact remains underneath so tyres never float.
      r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;
      key.castShadow=true;const size=Math.min(this.profile.shadow,this.maxDimension);
      key.shadow.mapSize.set(size,size);Object.assign(key.shadow.camera,{near:.2,far:28,left:-5.7,right:5.7,top:5.7,bottom:-5.7});
      key.shadow.camera.updateProjectionMatrix();key.shadow.normalBias=.025;key.shadow.bias=-.00018;
      this._keep(key.shadow);
      const receiver=mesh(new T.PlaneGeometry(20,20),new T.ShadowMaterial({opacity:.28,transparent:true,depthWrite:false}),0,-.012,0,-Math.PI/2);
      receiver.receiveShadow=true;receiver.renderOrder=0;this.shadowReceiver=receiver;
    }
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
      this._buildCar();this._loadImported();this.resize();
    }finally{this.switching=false;this._invalidate()}
  }
  _clearCar(){
    if(this.car)for(const m of [...this.car.children])this.car.remove(m);
    for(const {geo} of this.meshes||[])try{geo.dispose()}catch{}
    this.meshes=[];this.rasters.clear();this.highPose=null;this.bounds=null;
  }
  _buildCar(){
    const desired=this.mode==='lite'?0:2;
    // Keep the exact full-quality preview visible until the matching LOD is ready.
    const lod=importedMeshReady(this.carId,desired)?desired:undefined;
    const ready=lod!==undefined,status=importedMeshStatus(this.carId,desired);
    this.displayedLOD=lod;
    this.canvas.dataset.modelState=status;
    this.canvas.dataset.modelLod=ready?String(lod):'';
    // Reveal the stage only after a completed draw of the desired mesh.
    this.drawSource=ready?'imported':status==='procedural'?'procedural':null;
    this.canvas.dataset.modelSource=status==='unavailable'?'unavailable':'loading';
    this.canvas.dataset.modelCar=this.carId;
    // Never render the legacy shell for a car with a licensed mesh.
    // The stage shows its current static preview until the real mesh arrives.
    if(!ready&&status!=='procedural'){if(this.contact)this.contact.visible=false;return;}
    if(this.contact)this.contact.visible=true;
    this.meshes=showroomVehicle(this.carId,{...this.visuals,showroom:true,showroomLOD:lod,lite:this.mode==='lite',allowImported:ready});
    this.bounds=modelBounds(this.meshes);
    if(this.mode==='webgl'){
      this.materials.glass.opacity=.38+.143*(this.visuals.tint||0);
      const {min,max}=this.bounds;
      this.contact.scale.set((max[0]-min[0])*.47,(max[2]-min[2])*.241,1);
    }
    if(this.mode==='webgl')for(const {geo,key} of this.meshes){
      const m=new T.Mesh(geo,this.materials[key]||this.materials.flat);
      if(key==='glass')m.renderOrder=2;
      if(key==='lens')m.renderOrder=3;
      m.castShadow=Boolean(this.shadowReceiver)&&!['glass','lens','light'].includes(key);
      this.car.add(m)
    }
  }
  _loadImported(){
    const id=this.carId,lod=this.mode==='lite'?0:2,signature=this.signature;
    if(importedMeshReady(id,lod)||importedMeshStatus(id,lod)==='procedural')return;
    const load=preloadImportedVehicle(id,lod);
    this.canvas.dataset.modelState=importedMeshStatus(id,lod);
    load.then(ready=>{
      if(this.disposed||id!==this.carId||signature!==this.signature||lod!==(this.mode==='lite'?0:2))return;
      this.canvas.dataset.modelState=importedMeshStatus(id,lod);
      if(ready&&this.displayedLOD!==lod){
        this._clearCar();this._buildCar();this._invalidate();
      }else if(!ready&&this.canvas.dataset.modelSource!=='imported'){this.canvas.dataset.modelSource='unavailable';this._invalidate()}
    });
  }
  setCar(id,visuals={}){
    if(this.disposed)return;
    const key=getCar(id).id,v={...normalizeVisuals(visuals),...finishLevels(visuals)},signature=key+':'+visualKey(v)+finishKey(v);
    if(signature===this.signature&&(this.meshes.length||this.canvas.dataset.modelSource==='loading'))return;
    if(key!==this.carId){this.zoom=1;this.yaw=2.31;this.pitch=.172;this.velocity=0}
    this.carId=key;this.visuals=v;this.signature=signature;
    this._clearCar();this._buildCar();this._loadImported();this._invalidate();
  }
  resize(width,height){
    if(this.disposed)return;
    const rect=this.canvas.getBoundingClientRect(),w=Number(width)||rect.width,h=Number(height)||rect.height;
    if(w<2||h<2)return;
    const profile=graphicsProfile(this.quality,displayMetrics(),'garage',this.mode==='lite');
    const interactive=this.pointer!==null&&profile.large&&this.quality!==4&&this.mode==='webgl'?.86:1;
    const {width:W,height:H}=drawingBufferSize(w,h,globalThis.devicePixelRatio||1,profile,interactive,this.maxDimension);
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
    for(const id of this.hands.keys())try{this.canvas.releasePointerCapture(id)}catch{}
    this.hands.clear()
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
  setZoom(value){
    this.zoom=clamp(value,.76,2.4);this.velocity=0;this._invalidate();
  }
  _spread(){
    const [a,b]=this.hands.values();return Math.max(10,Math.hypot(a.x-b.x,a.y-b.y));
  }
  _down(e){
    if(!this.active||this.disposed||this.hands.size>=2||e.pointerType==='mouse'&&e.button!==0)return;
    e.preventDefault();
    this.hands.set(e.pointerId,{x:e.clientX,y:e.clientY});
    this.velocity=0;this.dragTime=performance.now();this.pointer=e.pointerId;
    if(this.hands.size===2){this.initialSpread=this._spread();this.initialZoom=this.zoom}
    try{this.canvas.setPointerCapture(e.pointerId)}catch{}
    this.canvas.style.cursor='grabbing';
    if(this.profile.large&&this.mode==='webgl')this.resize();
  }
  _move(e){
    const hand=this.hands.get(e.pointerId);
    if(!this.active||!hand)return;
    if(e.cancelable)e.preventDefault();
    const dx=e.clientX-hand.x,dy=e.clientY-hand.y,now=performance.now();
    hand.x=e.clientX;hand.y=e.clientY;
    if(this.hands.size===2){this.setZoom(this.initialZoom*this._spread()/this.initialSpread);return}
    this.yaw=wrap(this.yaw+dx*.012);
    this.pitch=clamp(this.pitch+dy*.004,.09,.67);
    this.velocity=clamp(dx*.012/Math.max(8,now-this.dragTime)*1000,-4,4);
    this.dragTime=now;this._invalidate();
  }
  _up(e,cancel=false){
    const id=e.pointerId;
    if(!this.hands.delete(id))return;
    this.pointer=this.hands.keys().next().value??null;
    try{this.canvas.releasePointerCapture(id)}catch{}
    this.canvas.style.cursor=this.pointer===null?'grab':'grabbing';
    if(cancel||this.pointer!==null||this.mode==='lite'||performance.now()-this.dragTime>100||globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)this.velocity=0;
    if(this.pointer===null&&this.profile.large&&this.mode==='webgl')this.resize();
    this._invalidate();
  }
  _key(e){
    if(this.active&&['+','=','-','0'].includes(e.key)){
      e.preventDefault();this.setZoom(e.key==='0'?1:this.zoom*(e.key==='-'?.88:1.13));return
    }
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
      try{if(this.mode==='webgl')this._drawWebGL();else this._drawLite();
        if(this.drawSource&&this.meshes.length)this.canvas.dataset.modelSource=this.drawSource;}
      catch(e){if(this.mode==='webgl')this._toLite();else throw e}
    }
    if(this.dirty||this.pointer===null&&Math.abs(this.velocity)>.012){
      if(this.active&&!this.raf)this.raf=requestAnimationFrame(t=>this._frame(t))
    }else this.last=0;
  }
  _drawWebGL(){
    const aspect=this.width/this.height,cam=this.camera,fit=fitShowroomCamera(this.bounds,aspect,this.yaw,this.pitch);
    cam.aspect=aspect;cam.fov=2*Math.atan(Math.tan(fit.fov*Math.PI/360)/this.zoom)*180/Math.PI;cam.position.set(0,fit.targetY+fit.distance*Math.sin(this.pitch),fit.distance*Math.cos(this.pitch));cam.lookAt(0,fit.targetY,0);cam.updateProjectionMatrix();
    this.scene.fog.near=fit.distance+4.77;this.scene.fog.far=fit.distance+16.31;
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
    if(!this.meshes.length)return;
    const settled=this.pointer===null,ticks=settled?72:24,index=((Math.round(this.yaw/tau*ticks)%ticks)+ticks)%ticks;
    const step=settled?.035:.075,tiltIndex=Math.round((this.pitch-.14)/step),posePitch=clamp(.14+tiltIndex*step,.14,.67);
    const settledLimit=this.profile.large&&this.quality!==2?960:this.quality===4?820:640;
    const resolution=Math.round(settled?clamp(Math.min(w*.94,h*1.62)*1.26,480,settledLimit):clamp(Math.min(w*.9,h*1.22)*.69,240,320));
    const poseKey=[index,tiltIndex,resolution].join(':');
    let record=settled?(this.highPose?.key===poseKey?this.highPose:null):this.rasters.get(poseKey);
    if(!record){
      let image=rasterCar(this.meshes,index/ticks*tau,resolution,false,.56,posePitch),bounds=rasterBounds(image);
      if(bounds.clipped){image=rasterCar(this.meshes,index/ticks*tau,resolution,false,.47,posePitch);bounds=rasterBounds(image)}
      record={key:poseKey,image,bounds};
      if(settled)this.highPose=record;
      else{this.rasters.set(poseKey,record);if(this.rasters.size>8)this.rasters.delete(this.rasters.keys().next().value)}
    }
    const {image,bounds}=record,scale=Math.min(w*.89/bounds.w,h*.79/bounds.h)*this.zoom,iw=bounds.w*scale,ih=bounds.h*scale;
    c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
    c.drawImage(image,bounds.x,bounds.y,bounds.w,bounds.h,cx-iw/2,h*.487-ih*.5,iw,ih);
  }
}
