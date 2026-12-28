import * as T from '../../game2/three.module.js';
import {pad,tex,vehicle,paintMaps,rasterCar,normalizeVisuals,visualKey} from './garage.js?v=7';
import {getCar} from './car-catalog.js?v=1';

const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const tau=Math.PI*2;
const wrap=a=>((a+Math.PI)%tau+tau)%tau-Math.PI;
const color=0x0b1528;

// Isolated, reusable showroom. Rotation uses only the actual in-game meshes.
// Rendering is on-demand (drag, tuning, resize, short inertia), not a permanent
// second animation loop competing with the racing renderer on mobile.
export class GarageView{
  constructor(canvas){
    if(!canvas)throw Error('Garage canvas is required');
    this.canvas=canvas;this.active=false;this.disposed=false;this.switching=false;
    this.yaw=-.48;this.pitch=.30;this.velocity=0;this.pointer=null;this.raf=0;this.last=0;this.dirty=true;
    this.carId='vortex';this.visuals=normalizeVisuals();this.signature='';
    this.meshes=[];this.rasters=new Map();this.resources=new Set();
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
    this.camera=new T.PerspectiveCamera(42,1,.1,55);
    this.car=new T.Group();scene.add(this.car);
    // Dark gradient studio backdrop, no network image or licensed asset.
    const bg=pad(512,320),bc=bg.getContext('2d');
    const gr=bc.createLinearGradient(0,0,0,320);
    gr.addColorStop(0,'#07101e');gr.addColorStop(.64,'#152c47');gr.addColorStop(1,'#090f1d');
    bc.fillStyle=gr;bc.fillRect(0,0,512,320);
    const glow=bc.createRadialGradient(330,120,0,330,120,190);
    glow.addColorStop(0,'#28697899');glow.addColorStop(1,'#28697800');bc.fillStyle=glow;bc.fillRect(0,0,512,320);
    const bgTex=this._keep(tex(bg));bgTex.wrapS=bgTex.wrapT=T.ClampToEdgeWrapping;scene.background=bgTex;
    const mesh=(geometry,material,x,y,z,rx=0)=>{
      const m=new T.Mesh(this._keep(geometry),this._keep(material));m.position.set(x,y,z);m.rotation.x=rx;scene.add(m);return m;
    };
    mesh(new T.PlaneGeometry(34,34),new T.MeshStandardMaterial({color:0x101a2d,roughness:.72,metalness:.18}),0,-.17,0,-Math.PI/2);
    // Low circular podium and fine luminous inlay around its rim.
    mesh(new T.CylinderGeometry(3.12,3.2,.15,64,1),new T.MeshStandardMaterial({color:0x26374a,roughness:.36,metalness:.64}),0,-.091,0);
    mesh(new T.RingGeometry(3.02,3.045,80),new T.MeshBasicMaterial({color:0x4ed8e0,side:T.DoubleSide}),0,-.012,0,-Math.PI/2);
    mesh(new T.RingGeometry(2.94,2.95,80),new T.MeshBasicMaterial({color:0x56728c,side:T.DoubleSide}),0,-.012,0,-Math.PI/2);
    const grid=new T.GridHelper(28,28,0x263b58,0x1e2d43);
    grid.position.y=-.164;grid.material.transparent=true;grid.material.opacity=.29;
    this._keep(grid.geometry);this._keep(grid.material);scene.add(grid);
    const shadow=pad(128,128),sc=shadow.getContext('2d'),sg=sc.createRadialGradient(64,64,4,64,64,63);
    sg.addColorStop(0,'#010815d9');sg.addColorStop(.52,'#03091296');sg.addColorStop(1,'#02061100');
    sc.fillStyle=sg;sc.fillRect(0,0,128,128);
    const contact=mesh(new T.PlaneGeometry(4.0,5.6),new T.MeshBasicMaterial({map:this._keep(tex(shadow)),transparent:true,opacity:.8,depthWrite:false}),0,-.006,0,-Math.PI/2);
    contact.renderOrder=1;this.contact=contact;
    const pm=paintMaps();Object.values(pm).forEach(v=>this._keep(v));
    const option={vertexColors:true,side:T.DoubleSide};
    this.materials={
      coat:this._keep(new T.MeshPhysicalMaterial({...option,map:pm.paint,roughnessMap:pm.rough,roughness:.30,metalness:.35,clearcoat:.72,clearcoatRoughness:.18})),
      glass:this._keep(new T.MeshPhysicalMaterial({...option,roughness:.12,metalness:.36,clearcoat:.45,clearcoatRoughness:.16})),
      carbon:this._keep(new T.MeshStandardMaterial({side:T.DoubleSide,map:pm.carbon,roughness:.42,metalness:.25})),
      flat:this._keep(new T.MeshStandardMaterial({...option,roughness:.49,metalness:.19})),
      light:this._keep(new T.MeshBasicMaterial(option))
    };
    scene.add(new T.HemisphereLight(0xe4f6ff,0x263c63,1.65));
    const light=(c,intensity,x,y,z)=>{
      const l=new T.DirectionalLight(c,intensity);l.position.set(x,y,z);scene.add(l);
    };
    light(0xffead5,2.85,4,7,5);light(0x75edff,2.1,-4,3,-4);light(0xb998ff,1.35,3,2,-5);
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
    this.meshes=[];this.rasters.clear();
  }
  _buildCar(){
    this.meshes=vehicle(this.carId,this.visuals);
    if(this.mode==='webgl')for(const {geo,key} of this.meshes){
      const m=new T.Mesh(geo,this.materials[key]);this.car.add(m)
    }
  }
  setCar(id,visuals={}){
    if(this.disposed)return;
    const key=getCar(id).id,v=normalizeVisuals(visuals),signature=key+':'+visualKey(v);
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
    const aspect=this.width/this.height,cam=this.camera,distance=Math.max(5.95,6.55/aspect);
    cam.aspect=aspect;cam.fov=41;cam.position.set(0,.83+distance*Math.sin(this.pitch),distance*Math.cos(this.pitch));cam.lookAt(0,.83,0);cam.updateProjectionMatrix();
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
    // Bounded pose cache. A 15-degree step keeps software fallback manageable
    // on older phones while still showing every side as the user drags.
    const ticks=24,index=((Math.round(this.yaw/tau*ticks)%ticks)+ticks)%ticks;
    const tiltIndex=Math.round((this.pitch-.14)/.075),posePitch=clamp(.14+tiltIndex*.075,.14,.67),poseKey=index+':'+tiltIndex;
    let image=this.rasters.get(poseKey);
    if(!image){
      image=rasterCar(this.meshes,index/ticks*tau,false,false,.62,posePitch);
      this.rasters.set(poseKey,image);
      if(this.rasters.size>10)this.rasters.delete(this.rasters.keys().next().value);
    }
    const iw=Math.min(w*.99,h*1.39),ih=iw*image.height/image.width;
    c.imageSmoothingEnabled=true;
    c.drawImage(image,cx-iw/2,cy-ih*.91,iw,ih);
  }
}
