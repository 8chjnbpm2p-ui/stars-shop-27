import * as T from '../../game2/three.module.js';
import {pad,tex,vehicle,paintMaps,visualKey} from './garage.js?v=8';
import {neon,haze,glassTower,signTile,bitumen,panorama,cameraSpec} from './city.js?v=10';
import {bend,roadRot,limit} from './sim.js?v=8';
import {getCar} from './car-catalog.js?v=1';
import {paletteFor} from './map-palette.js?v=1';

const groundVertex=`
 varying vec2 vRoad;
 void main(){
   vRoad=uv;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`;
const groundFragment=`
 uniform vec2 res;
 uniform sampler2D mirrored,asphalt,normalTex;
 uniform float distanceM,player,beam,stage;
 uniform vec3 roadBase,edgeL,edgeR,mist;
 varying vec2 vRoad;
 void main(){
   float x=(vRoad.x-.5)*16.;
   float z=vRoad.y*208.-8.;
   float depth=z+distanceM;
   vec2 uv=vec2(x,depth)*.186;
   vec3 n=texture2D(normalTex,uv).rgb*2.-1.;
   vec3 t=texture2D(asphalt,uv).rgb;
   vec3 base=roadBase;
   if(stage>1.5)base=mix(base,t, .73);
   float lane=abs(mod(x+1.8,3.6)-1.8);
   float dash=1.-step(3.1,mod(depth,6.8));
   float marker=(1.-smoothstep(.046,.091,lane))*dash*step(abs(x),6.);
   base+=vec3(.58,.74,.92)*marker;
   base+=vec3(.97,.55,.09)*(1.-smoothstep(.06,.11,abs(abs(x)-7.12)));
   vec2 screen=gl_FragCoord.xy/res;
   if(stage>=3.){
     vec2 smear=n.xy*vec2(.013,.054)+vec2(.003,.018)*sin(depth*83.+x*4.);
     vec2 p=vec2(screen.x,1.-screen.y)+smear;
     vec3 reflection=texture2D(mirrored,p).rgb;
     reflection+=texture2D(mirrored,p+vec2(.001,.009)).rgb;
     reflection+=texture2D(mirrored,p-vec2(.001,.009)).rgb;
     float wet=clamp(.64+.18*n.y-t.b*.96,.24,.86);
     base+=reflection*wet/3.;
     float stripe=exp(-abs(abs(x-player)-.59)*4.)*smoothstep(-6.,2.,z)*step(z,-1.);
     base+=vec3(.57,.002,.025)*stripe*(.52+n.x)*beam;
   }
   float beamx=abs(abs(x-player)-.62)/(.57+.092*max(z,0.));
   float focus=exp(-beamx*beamx)*smoothstep(.7,4.,z)*(1.-smoothstep(6.,28.,z));
   base+=vec3(.29,.46,.55)*focus*(.65+n.y*.64);
   base+=edgeL*exp(-.6*abs(x+7.9));
   base+=edgeR*exp(-.6*abs(x-7.9));
   gl_FragColor=vec4(mix(base,mist,smoothstep(45.,189.,z)),1.);
 }`;
const quadVert=`
 varying vec2 vUv;
 void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}
`;
const brightFrag=`
 uniform sampler2D src;
 uniform vec2 px;
 varying vec2 vUv;
 void main(){
   vec3 s=vec3(0.);
   for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
     vec3 col=texture2D(src,vUv+vec2(float(i),float(j))*px*1.5).rgb;
     s+=col*smoothstep(.54,.99,max(max(col.r,col.g),col.b));
   }
   gl_FragColor=vec4(s/9.,1.);
 }`;
const filmFrag=`
 uniform sampler2D picture,bright;
 uniform vec2 px;
 uniform float stage;
 varying vec2 vUv;
 void main(){
   vec3 c=texture2D(picture,vUv).rgb;
   if(stage>=4.){
     vec3 halo=texture2D(bright,vUv).rgb*2.;
     for(int i=0;i<8;i++){
       float a=float(i)*.785398;
       vec2 offset=vec2(cos(a),sin(a))*px;
       halo+=texture2D(bright,vUv+offset*4.5).rgb;
       halo+=texture2D(bright,vUv+offset*12.).rgb*.54;
     }
     c+=halo*.064;
   }
   if(stage>=6.){
     float y=dot(c,vec3(.21,.72,.07));
     c=mix(vec3(y),c,1.115);
     c+=mix(vec3(-.004,.001,.013),vec3(.06,.017,-.011),smoothstep(.03,.74,y));
     c*=1.045;
   }
   gl_FragColor=vec4(max(c,vec3(.001)),1.);
   #include <colorspace_fragment>
 }`;
function uniform(value){return {value}}
function billboard(){
  const a=pad(160,160),c=a.getContext('2d');
  haze(c,80,80,76,78,'#00d9ff',.86);
  c.strokeStyle='#80fbff';c.fillStyle='#ffffff';c.lineWidth=4;
  c.beginPath();c.moveTo(80,8);c.lineTo(136,80);c.lineTo(80,152);c.lineTo(24,80);c.closePath();c.stroke();
  c.beginPath();c.moveTo(96,32);c.lineTo(49,88);c.lineTo(76,88);c.lineTo(65,128);c.lineTo(111,69);c.lineTo(87,69);c.closePath();c.fill();
  return tex(a);
}
function coinTile(){
  const a=pad(128,128),c=a.getContext('2d');
  haze(c,64,64,63,63,'#ffb647',.78);
  const g=c.createLinearGradient(25,10,101,114);g.addColorStop(0,'#fff5b9');g.addColorStop(.4,'#ffc429');g.addColorStop(1,'#b76717');
  c.beginPath();c.arc(64,64,39,0,Math.PI*2);c.fillStyle=g;c.fill();
  c.strokeStyle='#fff4a8';c.lineWidth=4;c.stroke();
  c.beginPath();c.arc(64,64,31,0,Math.PI*2);c.strokeStyle='#a96b17';c.lineWidth=2;c.stroke();
  c.beginPath();c.moveTo(64,37);c.lineTo(82,64);c.lineTo(64,91);c.lineTo(46,64);c.closePath();c.fillStyle='#fff4a5';c.fill();
  return tex(a);
}
function banner(){
  const a=pad(1024,128),c=a.getContext('2d');
  c.fillStyle='#ffca14';c.fillRect(0,0,1024,128);c.fillStyle='#0c172c';
  c.font='italic 1000 105px sans-serif';c.textAlign='center';c.fillText('F I N I S H',512,101);
  for(let x=0;x<6;x++)for(let y=0;y<4;y++)if((x+y)%2)for(const s of [0,832])c.fillRect(s+x*32,y*32,32,32);
  return tex(a);
}

export class Metro {
  constructor(canvas){
    const renderer=this.r=new T.WebGLRenderer({canvas,alpha:false,antialias:false,powerPreference:'high-performance'});
    renderer.debug.onShaderError=()=>{this.bad=true};
    const scene=this.s=new T.Scene();
    this.cam=new T.PerspectiveCamera(60,1,.16,236);
    this.ref=this.cam.clone();
    scene.fog=new T.Fog(0x4a5484,43,176);
    this.palette=paletteFor('neon');
    this.sky=tex(panorama(this.palette));this.sky.wrapT=T.ClampToEdgeWrapping;scene.background=this.sky;
    const full=this.full=new T.WebGLRenderTarget(1,1);
    const wet=this.wet=new T.WebGLRenderTarget(1,1);
    const bright=this.bright=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
    const res=this.res=new T.Vector2(1,1),px=this.px=new T.Vector2(1,1);
    const pass=(shader,uniforms)=>new T.ShaderMaterial({vertexShader:quadVert,fragmentShader:shader,uniforms,depthTest:false,depthWrite:false});
    this.lens=pass(brightFrag,{src:uniform(full.texture),px:uniform(px)});
    this.grade=pass(filmFrag,{picture:uniform(full.texture),bright:uniform(bright.texture),stage:uniform(6),px:uniform(px)});
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),this.grade);
    this.quad.frustumCulled=false;
    this.flatCam=new T.Camera();
    const asphalt=bitumen(),uv=this.roadU={res:uniform(res),stage:uniform(6),distanceM:uniform(0),player:uniform(0),beam:uniform(1),
      asphalt:uniform(tex(asphalt.map)),normalTex:uniform(tex(asphalt.normal,false)),mirrored:uniform(wet.texture),
      roadBase:uniform(new T.Vector3(...this.palette.roadBase)),edgeL:uniform(new T.Vector3(...this.palette.edgeL)),
      edgeR:uniform(new T.Vector3(...this.palette.edgeR)),mist:uniform(new T.Vector3(...this.palette.mist))};
    const mat=new T.ShaderMaterial({vertexShader:groundVertex,fragmentShader:groundFragment,uniforms:uv,side:T.DoubleSide});
    const ground=new T.PlaneGeometry(16,208,1,104);
    ground.rotateX(-Math.PI/2);ground.translate(0,0,-96);
    this.road=new T.Mesh(ground,mat);this.road.frustumCulled=false;scene.add(this.road);
    this.pos=ground.attributes.position;
    this.meshes=[];
    const cube=new T.BoxGeometry(1,1,1),flat=new T.PlaneGeometry(1,1);
    const basic=opt=>new T.MeshBasicMaterial({side:T.DoubleSide,...opt});
    const batch=(geo,material,num)=>{
      const m=new T.InstancedMesh(geo,material,num);m.instanceMatrix.setUsage(T.DynamicDrawUsage);
      m.count=0;m.frustumCulled=false;scene.add(m);this.meshes.push(m);return m;
    };
    this.towers=neon.map((_,i)=>batch(cube,basic({map:tex(glassTower(i))}),20));
    this.signs=neon.map((_,i)=>batch(flat,basic({map:tex(signTile(i))}),16));
    this.rail=batch(cube,basic({color:0x273353}),220);
    this.line=neon.slice(0,3).map(co=>batch(cube,basic({color:co}),70));
    this.lights=batch(cube,basic({color:0xffe0af}),70);
    const cones=new T.ShaderMaterial({
      transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,
      vertexShader:`varying vec2 vUv;
        void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 vUv; void main(){
        float l=pow(vUv.y,1.9)*(.84+.16*cos(6.283*vUv.x*7.));
        gl_FragColor=vec4(.83,.67,.42,l*.063);
      }`
    });
    this.shaft=batch(new T.CylinderGeometry(.39,2.48,6.6,16,1,true),cones,56);
    const pm=this.pm=paintMaps();
    const options={vertexColors:true,side:T.DoubleSide};
    this.pbr={
      coat:new T.MeshStandardMaterial({...options,map:pm.paint,metalness:.27,roughness:.49,roughnessMap:pm.rough}),
      glass:new T.MeshStandardMaterial({...options,metalness:.19,roughness:.15}),
      carbon:new T.MeshStandardMaterial({side:T.DoubleSide,map:pm.carbon,metalness:.2,roughness:.36}),
      light:basic(options),flat:basic(options)
    };
    this.hero=new T.Group();scene.add(this.hero);this.carId=null;this.selectHero('vortex');
    this.vehicles=Array.from({length:6},(_,j)=>vehicle(j===5?6:j).map(({geo})=>batch(geo,this.pbr.flat,16)));
    this.cells=batch(flat,basic({map:billboard(),transparent:true,depthWrite:false}),16);
    this.coins=batch(flat,basic({map:coinTile(),transparent:true,depthWrite:false}),48);
    this.finish=batch(flat,basic({map:banner()}),1);
    const spark=pad(96,96);haze(spark.getContext('2d'),48,48,48,48,'#ffffff');
    const flare=(color,count)=>batch(flat,basic({map:tex(spark),color,depthWrite:false,transparent:true,blending:T.AdditiveBlending}),count);
    this.red=flare(0xff083d,76);this.blue=flare(0x168bff,32);this.jet=flare(0x14eaff,16);this.amber=flare(0xffbc62,74);
    const shade=batch(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),basic({map:tex(spark),color:0x000000,transparent:true,depthWrite:false}),64);
    this.shade=shade;
    const sun=new T.DirectionalLight(0xfff2d6,2.36);sun.position.set(4,9,4);scene.add(sun);
    scene.add(new T.HemisphereLight(0xfffbff,0x718acb,1.7));
    this.rim=[0x37bcff,0xff3666].map(color=>{const bulb=new T.PointLight(color,48,10);scene.add(bulb);return bulb});
    this.dummy=new T.Object3D();
  }
  selectHero(id,visuals){
    const key=getCar(id).id,signature=key+':'+visualKey(visuals);if(signature===this.heroSignature)return;
    for(const part of [...this.hero.children]){this.hero.remove(part);part.geometry.dispose()}
    for(const {geo,key:material} of vehicle(key,visuals)){
      const part=new T.Mesh(geo,this.pbr[material]);part.userData.key=material;this.hero.add(part);
    }
    this.carId=key;this.heroSignature=signature;
  }
  selectPalette(route){
    const p=paletteFor(route);if(p.key===this.palette.key)return;
    const replace=(mesh,canvas)=>{
      const old=mesh.material.map;mesh.material.map=tex(canvas);mesh.material.needsUpdate=true;old?.dispose();
    };
    const sky=this.sky;
    this.sky=tex(panorama(p));this.sky.wrapT=T.ClampToEdgeWrapping;this.s.background=this.sky;sky.dispose();
    this.s.fog.color.set(p.fog);
    this.towers.forEach((m,i)=>replace(m,glassTower(i,p)));
    this.signs.forEach((m,i)=>replace(m,signTile(i,p)));
    this.line.forEach((m,i)=>m.material.color.set(p.neon[i]));
    this.rail.material.color.set(p.rail);this.lights.material.color.set(p.light);
    this.rim.forEach((l,i)=>l.color.set(p.rim[i]));
    for(const k of ['roadBase','edgeL','edgeR','mist'])this.roadU[k].value.set(...p[k]);
    this.palette=p;
  }
  resize(w,h){
    this.r.setSize(w,h,false);this.res.set(w,h);this.px.set(1/w,1/h);
    this.full.setSize(w,h);this.wet.setSize(Math.ceil(w*.52),Math.ceil(h*.52));
    this.bright.setSize(Math.ceil(w/4),Math.ceil(h/4));
  }
  draw(g,stage,show,brake){
    this.selectHero(g.carId,g.tuningVisuals);this.selectPalette(g.route);
    const {x:w,y:h}=this.res,d=g.d,{f,back,lift,ox,hy,turn}=cameraSpec(g,w,h,show);
    const cam=this.cam,ref=this.ref;
    cam.aspect=w/h;cam.fov=360/Math.PI*Math.atan(h*.5/f);
    cam.position.set(ox,lift,back);cam.updateProjectionMatrix();cam.projectionMatrix.elements[9]=hy*2/h-1;
    ref.copy(cam);ref.position.y=-lift;ref.projectionMatrix.elements[9]*=-1;
    this.sky.repeat.set(Math.min(1,w/h*.72),1);this.sky.offset.set((1-this.sky.repeat.x)*.5,-(1-hy/h)*.94);
    const u=this.roadU;u.stage.value=this.grade.uniforms.stage.value=stage;
    u.player.value=g.x;u.distanceM.value=d%4080;u.beam.value=brake?2:1;
    for(let i=0;i<this.pos.count;i+=2){
      const z=-this.pos.getZ(i),b=bend(d,z);this.pos.setX(i,b-8);this.pos.setX(i+1,b+8)
    }
    this.pos.needsUpdate=true;
    for(const m of this.meshes)m.count=0;
    const a=this.dummy;
    function put(m,x,y,z,width,height,length=1,yaw=0){
      if(m.count>=m.instanceMatrix.count)return;
      a.position.set(x+bend(d,z),y,-z);a.scale.set(width,height,length);a.rotation.y=yaw;
      a.updateMatrix();m.setMatrixAt(m.count++,a.matrix);
    }
    for(let j=-1;j<12;j++){
      const n=Math.floor(d/17)+j,z=n*17-d;
      for(const side of [-1,1]){
        const ci=Math.abs(n*7+side*29+g.route.seed),i=ci%6,H=(24+(ci*7%22))*this.palette.height;
        const land=this.palette.landscape;
        const built=land==='desert'?ci%3===0:(land==='mountain'||land==='polar'||land==='bridge')?ci%2===0:true;
        if(built){
          put(this.towers[i],side*17.45,H/2,z+8,13.7,H,16.8,roadRot(d,z+8));
          if(ci%3)put(this.signs[i],side*9.71,Math.min(6.4,H*.62),z,2.04,Math.min(7.08,H*.8),1,-side*.28);
          if(land==='factory'&&ci%2===0){put(this.rail,side*20,H+4,z+7,2.0,8.0,2.0);put(this.line[1],side*20,H+8.1,z+7,2.1,.19,2.1)}
        }
        put(this.rail,side*8.21,3.38,z,.14,6.76,.14);
        put(this.rail,side*7.32,6.68,z,2,.15,.25);
        put(this.lights,side*6.65,6.55,z,1.27,.13,.35);
        if(stage>=4)put(this.amber,side*6.65,6.54,z-.2,3.75,2.5);
        if(stage>=5)put(this.shaft,side*6.65,3.23,z,1,1);
        if(n%5===1){
          put(this.rail,side*8.6,4,z,1.0,8,1.2);
          put(this.rail,side*5,8,z,10.4,1.7,2.4);
          put(this.line[side>0?1:0],side*5,7.35,z-1.25,10.3,.12,.12);
          for(let q=0;q<3;q++)put(this.lights,side*(1+q*3),7.08,z,.84,.12,.2);
        }
      }
    }
    for(let j=-1;j<31;j++){
      const n=Math.floor(d/6)+j,z=n*6-d;
      for(const s of [-1,1]){
        const yaw=roadRot(d,z);
        put(this.rail,s*8,.34,z,.48,.77,6.17,yaw);
        put(this.line[s===1?1:0],s*7.73,.57,z,.1,.076,6.18,yaw);
        if(n%2)put(this.line[2],s*7.74,.82,z,.21,.11,.35)
      }
    }
    for(const obj of g.cells){
      const z=obj.z-d;if(obj.taken||z<0||z>152)continue;
      put(this.cells,obj.x,1.36+.14*Math.sin(g.time*4),z,2.5,2.5)
    }
    for(const obj of g.coins||[]){
      const z=obj.z-d;if(obj.taken||z< -2||z>155)continue;
      const spin=.24+.76*Math.abs(Math.cos(g.time*5.2+obj.z*.035));
      put(this.coins,obj.x,1.03+.09*Math.sin(g.time*4+obj.z),z,1.72*spin,1.72);
    }
    if(g.remaining<166)put(this.finish,0,5.3,g.remaining,16,2);
    for(const obj of g.cars){
      const z=obj.z-d;if(z< -5||z>159)continue;
      const yaw=roadRot(d,z)+(obj.spin||0),index=obj.type===6?5:limit(Number(obj.type)||0,0,4);for(const mesh of this.vehicles[index])put(mesh,obj.x,0,z,1,1,1,yaw);
      if((obj.wreck||obj.hit)&&Math.sin(g.time*7)>-.15){
        for(const s of [-1,1])put(this.amber,obj.x+s*.9,.76,z-1.6,1.22,.7);
      }
      put(this.shade,obj.x,.02,z,3.52,1,6.5);
      if(stage>=4)for(const s of [-1,1])put(this.red,obj.x+s*.55,.65,z-2.25,1.07,.52)
    }
    for(const obj of g.policeCars||[]){
      const z=obj.z-d;if(z< -6||z>159||!Number.isFinite(obj.x))continue;
      const yaw=roadRot(d,z)+(obj.spin||0);
      for(const mesh of this.vehicles[5])put(mesh,obj.x,0,z,1,1,1,yaw);
      put(this.shade,obj.x,.021,z,3.54,1,6.5);
      if(stage>=3){
        const flash=Math.sin(g.time*12+obj.z*.1)>0;
        put(flash?this.blue:this.red,obj.x+(flash?.29:-.29),1.62,z-.1,1.95,1.25);
        if(stage>=4)put(this.red,obj.x,.68,z-2.22,1.58,.42);
      }
    }
    const peer=g.peer;
    if(peer&&Number.isFinite(peer.x)&&Number.isFinite(peer.d)){
      const z=peer.d-d;
      if(z>-5&&z<159){
        for(const mesh of this.vehicles[4])put(mesh,peer.x,0,z,1,1,1,roadRot(d,z));
        put(this.shade,peer.x,.021,z,3.52,1,6.5);
      }
    }
    this.hero.position.x=g.x;this.hero.rotation.y=turn;this.hero.rotation.z=-g.vel*.002+(g.impactSide||1)*Math.sin(g.impact*13)*g.impact*.05;
    for(const m of this.hero.children)m.material=stage>=2?this.pbr[m.userData.key]:this.pbr.flat;
    put(this.shade,g.x,.012,0,4,1,6.9);
    for(const s of [-1,1]){
      const x=g.x+s*.59+turn*2.18;
      if(stage>=4)put(this.red,x,.69,-2.36,brake?1.87:1.22,brake?.7:.39);
      if(g.boost)put(this.jet,x-s*.34,.29,-2.44,.72,.82);
      this.rim[s<0?0:1].position.set(g.x+s*2.8,1.8,Math.sin(g.d*.12)*3);
    }
    for(const m of this.meshes)m.instanceMatrix.needsUpdate=true;
    const r=this.r;
    if(stage>=3){
      this.road.visible=this.shade.visible=false;
      r.setRenderTarget(this.wet);r.render(this.s,ref);
      this.road.visible=this.shade.visible=true;
    }
    r.setRenderTarget(this.full);r.render(this.s,cam);
    if(stage>=4){
      this.quad.material=this.lens;r.setRenderTarget(this.bright);r.render(this.quad,this.flatCam)
    }
    this.quad.material=this.grade;r.setRenderTarget(null);r.render(this.quad,this.flatCam);
    if(this.bad)throw Error('shader');
  }
  dispose(){
    for(const target of [this.full,this.wet,this.bright])target.dispose();
    this.r.dispose();this.r.forceContextLoss()
  }
}
