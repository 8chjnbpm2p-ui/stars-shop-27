import {wheelTransform} from './wheel-motion.js?v=53';
import {finishKey,rearLayout} from './coachwork.js?v=53';
import {drawCredit} from './credit.js?v=53';
import * as T from '../../game2/three.module.js';
import {pad,tex,vehicle,paintMaps,visualKey} from './race-model.js?v=53';
import {neon,haze,signTile,bitumen,cameraSpec,tyreTracks,curveChevron} from './city.js?v=53r1';
import {pathAt,derivative,spansBetween,limit,curveWarning,landmarkAt} from './sim.js?v=53r1';
import {getCar} from './car-catalog.js?v=53';
import {District,facade} from './district.js?v=53r1';
import {horizon,reflections} from './horizon.js?v=53';
import {paletteFor,lighting} from './map-palette.js?v=53';
import {resolveSamples} from './graphics-quality.js?v=53';
import {importedMeshReady,importedRearLayout} from './imported-vehicle.js?v=53';

const groundVertex=`
 attribute vec3 sector;
 varying vec3 vSector;
 varying vec2 vRoad;
 void main(){
   vRoad=uv;vSector=sector;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`;
const groundFragment=`
 uniform vec2 res;
 uniform sampler2D mirrored,asphalt,normalTex;
 uniform float distanceM,player,beam,stage,rain,daylight,dusk;
 uniform vec3 roadBase,edgeL,edgeR,mist;
 uniform float horizonM;
 varying vec3 vSector;
 varying vec2 vRoad;
 float stripe(float value, float w){
   float aa=min(.15,max(.005,fwidth(value)*.53));
   return 1.-smoothstep(w-aa,w+aa,abs(value));
 }
 void main(){
   float x=(vRoad.x-.5)*16.;
   float z=vRoad.y*208.-8.;
   float depth=z+distanceM;
   vec2 uv=vec2(x,depth)*.208;
   vec3 n=texture2D(normalTex,uv).rgb*2.-1.;
   vec3 t=texture2D(asphalt,uv).rgb;
   float grain=texture2D(asphalt,uv*1.63+vec2(.38,.18)).g;
   float broad=texture2D(asphalt,uv*.26).r;
   float tunnel=vSector.x;
   float bridge=vSector.y;
   float light=daylight*(1.-tunnel*.92);
   float lane=abs(mod(x+1.8,3.6)-1.8);
   float polished=exp(-abs(lane-.945)*5.);
   float wear=clamp(1.-(t.b+grain)*1.22,.34,1.);
   float line=mod(depth,8.5);
   float dash=(1.-smoothstep(2.79,3.12,line))*smoothstep(0.,.16,line);
   float marker=stripe(lane,.069)*mix(dash,.39,smoothstep(38.,102.,z))*step(abs(x),6.)*step(.4,abs(x));
   float centre=stripe(abs(x)-.13,.065)*mix(dash,.52,smoothstep(42.,100.,z));
   float rim=stripe(abs(x)-7.15,.081)+stripe(abs(x)-7.42,.045);
   vec3 aggregate=vec3(t.r*.62+t.g*.27+grain*.31+broad*.48);
   vec3 base=mix(roadBase,vec3(.089,.098,.112),light);
   float fine=texture2D(normalTex,uv*.635).x-.5;
   float fleck=texture2D(normalTex,uv*.218+vec2(.431,.28)).y-.5;
   float noise=clamp(.47+aggregate.r*11.9+fine*.98+fleck*.44,.28,1.48);
   float joinLine=abs(mod(depth+x*.009,15.2)-7.6);
   float repairs=1.-.31*stripe(joinLine,.024)-.17*stripe(abs(x)-3.07,.022);
   float tracks=1.-.084*exp(-abs(lane-.88)*3.15)-.063*exp(-abs(lane-1.14)*2.9);
   base*=mix(noise,.85,smoothstep(6.,69.,z))*repairs*tracks;
   base*=1.-polished*(.1+.06*rain);
   base+=mix(vec3(.34,.45,.54),vec3(.72,.77,.78),light)*marker*wear;
   base+=vec3(.94,.63,.15)*(rim+centre)*wear;
   // Shoulder occlusion and shadows cast across the road by overhead spans.
   float shoulder=smoothstep(6.35,8.,abs(x));
   float rib=1.-smoothstep(.35,1.35,abs(mod(depth+x*.23,16.)-8.));
   float shade=bridge*rib*.26+vSector.z*.52;
   base*=1.-.4*shoulder-shade-.42*tunnel;
   // Expansion joints, amber studs and rumble strips give speed cues.
   float joint=abs(mod(depth+.05,24.)-12.);
   base*=1.-bridge*stripe(joint,.087)*.64;
   float nearby=1.-smoothstep(24.,78.,z);
   float studs=stripe(abs(x)-7.3,.055)*stripe(abs(mod(depth,4.)-2.),.105);
   base+=vec3(1.1,.81,.31)*studs*nearby;
   float rumble=stripe(abs(x)-7.6,.14)*smoothstep(.29,.52,abs(mod(depth,4.)-2.));
   base=mix(base,vec3(.59,.56,.5),rumble*.55*nearby);
   float glow=.5+.5*cos(.785398*(depth-4.));
   float pool=exp(-.195*pow(abs(abs(x)-5.15),2.));
   base+=tunnel*vec3(.069,.088,.113)*(.28+.72*glow)*(.39+.61*pool);
   base+=tunnel*mix(edgeL,edgeR,step(0.,x))*exp(-abs(abs(x)-6.61)*1.31)*.31;
   base+=vec3(.13,.141,.15)*dusk*(1.-tunnel)*pow(clamp(1.-abs(x-1.8)/9.,0.,1.),5.)*smoothstep(6.,52.,z);
   if(stage>=3.&&rain>.1){
     vec2 screen=gl_FragCoord.xy/res;
     float ripple=n.x*.48+sin(depth*39.+x*3.1)*.033;
     float grainWarp=.88+.72*clamp(abs(fleck)*2.2+abs(fine),0.,1.);
     vec2 smear=vec2(n.y*.005,ripple*.072+fine*.021)*grainWarp*(1.-.31*polished);
     vec2 p=clamp(vec2(screen.x,1.-screen.y)+smear,.007,.993);
     vec3 reflection=texture2D(mirrored,p).rgb;
     reflection+=texture2D(mirrored,p+vec2(.0004,.005)).rgb;
     reflection+=texture2D(mirrored,p-vec2(.0004,.005)).rgb;
     float wet=clamp(.151+.156*n.y+.118*polished+.22*smoothstep(-2.,19.,z)-broad*1.38,.034,.47);
     wet*=mix(.64+.36*noise,1.,smoothstep(4.,31.,z));
     base+=reflection*wet*(1.-tunnel*.58)/3.;
     float streak=exp(-abs(abs(x-player)-.59)*4.)*smoothstep(-6.,2.,z)*step(z,-1.);
     base+=vec3(.39,.002,.025)*streak*(.52+n.x)*beam;
   }
   float beamx=abs(abs(x-player)-.64)/(.55+.087*max(z,0.));
   float focus=exp(-beamx*beamx)*smoothstep(.8,4.5,z)*(1.-smoothstep(6.,28.,z));
   base+=vec3(.22,.34,.435)*focus*(.61+n.y*.59)*(1.-light);
   base+=(edgeL*exp(-.92*abs(x+7.9))+edgeR*exp(-.92*abs(x-7.9)))*(1.-light);
   gl_FragColor=vec4(mix(base,mist,smoothstep(horizonM*.32,horizonM,z)),1.);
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
 uniform float stage,daylight,edgeAA;
 uniform vec2 focus;
 uniform float rush;
 varying vec2 vUv;
 void main(){
   vec3 c=texture2D(picture,vUv).rgb;
   // On hardware without multisample render targets use contrast-based
   // edge smoothing only, not a full-screen blur of road/car textures.
   if(edgeAA>.5&&stage>=4.){
     vec3 n=texture2D(picture,vUv+vec2(0.,px.y)).rgb;
     vec3 s=texture2D(picture,vUv-vec2(0.,px.y)).rgb;
     vec3 e=texture2D(picture,vUv+vec2(px.x,0.)).rgb;
     vec3 w=texture2D(picture,vUv-vec2(px.x,0.)).rgb;
     vec3 l=vec3(.299,.587,.114);
     float dx=abs(dot(e-w,l)),dy=abs(dot(n-s,l));
     float contrast=max(dx,dy);
     vec3 edge=dx>dy?(n+s)*.5:(e+w)*.5;
     c=mix(c,edge,smoothstep(.055,.24,contrast)*.34);
   }
   if(stage>=4.){
     vec3 halo=texture2D(bright,vUv).rgb*1.6;
     for(int i=0;i<6;i++){
       float a=float(i)*1.0471976;
       vec2 offset=vec2(cos(a),sin(a))*px;
       halo+=texture2D(bright,vUv+offset*4.5).rgb;
       if(stage>=6.)halo+=texture2D(bright,vUv+offset*10.).rgb*.51;
     }
     c+=halo*mix(.015,.004,daylight);
   }
   // Peripheral shutter. Keep the car, road ahead and HUD sharp.
   if(stage>=4.&&rush>.02){
     vec2 ray=vUv-focus;
     float mask=smoothstep(.205,.48,abs(vUv.x-.5));
     if(mask>.002){
       vec2 d=ray*mask*rush*.029;
       vec3 trail=texture2D(picture,vUv-d).rgb+texture2D(picture,vUv-2.*d).rgb;
       c=mix(c,trail*.5,.58*mask*min(1.,rush*2.));
       c+=vec3(.003,.021,.033)*mask*rush;
     }
   }
   // Shoulder roll-off retains the hue of sunlit paint and yellow lamps.
   c=clamp(c,0.,3.);
   if(stage>=4.){
     float y=dot(c,vec3(.21,.72,.07));
     c=mix(vec3(y),c,1.06);
     c=pow(max(vec3(.001),c),vec3(1.035));
     c*=1.052-.07*dot(vUv-.5,vUv-.5);
   }
   gl_FragColor=vec4(max(c,vec3(.0004)),1.);
   #include <colorspace_fragment>
 }`;
function uniform(value){return {value}}
// Use the active sky and the simplified district reflection map directly.
// This avoids a PMREM convolution for every weather change on mobile GPUs.
const finishVertex=`
  varying vec3 worldP,worldN,base;
  varying vec2 paintUV;
  void main(){
    worldP=(modelMatrix*vec4(position,1.)).xyz;
    worldN=normalize(mat3(modelMatrix)*normal);
    base=color;paintUV=uv;
    gl_Position=projectionMatrix*viewMatrix*vec4(worldP,1.);
  }
`;
const finishFragment=`
  varying vec3 worldP,worldN,base;
  varying vec2 paintUV;
  uniform sampler2D env,grain;
  uniform vec3 sunCol,sunDir,neonLeft,neonRight;
  uniform float gloss,alpha,illum,distanceM,night,focusX;
  void main(){
    vec3 V=normalize(cameraPosition-worldP);
    vec3 N=normalize(worldN);
    if(dot(N,V)<0.)N=-N;
    vec3 R=reflect(-V,N);
    vec2 st=vec2(.5+atan(R.z,R.x)*.15915494, .5+asin(clamp(R.y,-1.,1.))*.31830989);
    st.x+=.013*sin(distanceM*.097)+.023*worldP.x;
    vec3 sky=texture2D(env,st,1.23-gloss*.87).rgb;
    float ndv=max(0.,dot(N,V)),fres=pow(1.-ndv,4.);
    float coat=gloss*(.093+.56*fres);
    vec3 axis=normalize(vec3(worldP.x-focusX,1.5,worldP.z+2.85*sin(distanceM*.126)));
    vec3 colour=mix(neonLeft,neonRight,smoothstep(-1.,1.,axis.x));
    float bounce=.23+.16*night+.22*max(0.,N.y)+.09*max(0.,N.z);
    float diffuse=max(0.,dot(N,sunDir));
    vec3 halfDir=normalize(sunDir+V);
    float spec=pow(max(0.,dot(N,halfDir)),112.);
    float glint=pow(max(0.,dot(axis,R)),26.);
    vec3 f=base*(bounce+sunCol*diffuse*.32)*illum;
    f*=.92+.08*texture2D(grain,paintUV).r;
    f+=sky*coat*1.46+colour*gloss*glint*(.175+.36*night)+sunCol*spec*gloss*.5;
    gl_FragColor=vec4(f,alpha);
  }
`;
function finishes(pm,options,detail){
  const spec={env:uniform(null),grain:uniform(pm.paint),sunCol:uniform(new T.Color()),sunDir:uniform(new T.Vector3()),
    neonLeft:uniform(new T.Color()),neonRight:uniform(new T.Color()),illum:uniform(1),distanceM:uniform(0),night:uniform(0),focusX:uniform(0)};
  function coat(gloss,alpha=1){
    return new T.ShaderMaterial({...options,vertexShader:finishVertex,fragmentShader:finishFragment,
      uniforms:{...spec,gloss:uniform(gloss),alpha:uniform(alpha)},transparent:alpha<1,depthWrite:alpha===1,forceSinglePass:true});
  }
  return {spec,coat:coat(.97),glass:coat(1.64,detail>=4?.69:1),peerWindow:coat(1.64,detail>=4?.69:1),alloy:coat(1.23),lens:coat(1.16,.4),trim:coat(.34)};
}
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
  c.save();c.translate(64,64);drawCredit(c,83);c.restore();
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
  constructor(canvas,detail=5,profile=null){
    this.detail=detail;this.profile=profile;
    const renderer=this.r=new T.WebGLRenderer({canvas,alpha:false,antialias:false,powerPreference:'high-performance'});
    this.maxDimension=Math.min(renderer.capabilities.maxTextureSize||8192,8192);
    this.requestSamples=profile?.samples??(detail===6?2:0);this.hardwareSamples=0;
    try{const gl=renderer.getContext();this.hardwareSamples=renderer.capabilities.isWebGL2?gl.getParameter(gl.MAX_SAMPLES):0}catch{}
    this.anisotropy=profile?.large&&detail>=4?Math.min(8,renderer.capabilities.getMaxAnisotropy()):1;
    renderer.debug.onShaderError=()=>{this.bad=true};
    const scene=this.s=new T.Scene();
    this.cam=new T.PerspectiveCamera(60,1,.16,236);
    this.ref=this.cam.clone();
    scene.fog=new T.Fog(0x4a5484,43,176);
    this.palette=paletteFor('neon');
    this.sky=null;
    const full=this.full=new T.WebGLRenderTarget(1,1);
    full.samples=resolveSamples(this.requestSamples,1,1,this.hardwareSamples);
    this.wetRatio=profile?.wet??(detail===6?.72:detail===5?.51:.34);
    const wet=this.wet=new T.WebGLRenderTarget(1,1);
    const bright=this.bright=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
    const res=this.res=new T.Vector2(1,1),px=this.px=new T.Vector2(1,1);
    const pass=(shader,uniforms)=>new T.ShaderMaterial({vertexShader:quadVert,fragmentShader:shader,uniforms,depthTest:false,depthWrite:false});
    this.lens=pass(brightFrag,{src:uniform(full.texture),px:uniform(px)});
    this.grade=pass(filmFrag,{picture:uniform(full.texture),bright:uniform(bright.texture),stage:uniform(6),daylight:uniform(0),px:uniform(px),edgeAA:uniform(0),focus:uniform(new T.Vector2()),rush:uniform(0)});
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),this.grade);
    this.quad.frustumCulled=false;
    this.flatCam=new T.Camera();
    const asphalt=bitumen(),uv=this.roadU={res:uniform(res),stage:uniform(6),distanceM:uniform(0),player:uniform(0),beam:uniform(1),
      daylight:uniform(0),rain:uniform(1),dusk:uniform(0),horizonM:uniform(175),
      asphalt:uniform(tex(asphalt.map)),normalTex:uniform(tex(asphalt.normal,false)),mirrored:uniform(wet.texture),
      roadBase:uniform(new T.Vector3(...this.palette.roadBase)),edgeL:uniform(new T.Vector3(...this.palette.edgeL)),
      edgeR:uniform(new T.Vector3(...this.palette.edgeR)),mist:uniform(new T.Vector3(...this.palette.mist))};
    for(const texture of [uv.asphalt.value,uv.normalTex.value])texture.anisotropy=this.anisotropy;
    const mat=new T.ShaderMaterial({vertexShader:groundVertex,fragmentShader:groundFragment,uniforms:uv,side:T.DoubleSide});
    const ground=new T.PlaneGeometry(16,208,1,160);
    ground.rotateX(-Math.PI/2);ground.translate(0,0,-96);
    this.road=new T.Mesh(ground,mat);this.road.frustumCulled=false;scene.add(this.road);
    this.pos=ground.attributes.position;
    this.pos.setUsage(T.DynamicDrawUsage);
    this.sectors=new T.BufferAttribute(new Float32Array(this.pos.count*3),3).setUsage(T.DynamicDrawUsage);
    ground.setAttribute('sector',this.sectors);
    this.meshes=[];
    const cube=new T.BoxGeometry(1,1,1),flat=new T.PlaneGeometry(1,1);
    const basic=opt=>new T.MeshBasicMaterial({side:T.DoubleSide,...opt});
    const batch=(geo,material,num)=>{
      const m=new T.InstancedMesh(geo,material,num);m.instanceMatrix.setUsage(T.DynamicDrawUsage);
      m.count=0;m.frustumCulled=false;scene.add(m);this.meshes.push(m);return m;
    };
    this.towers=neon.map(()=>batch(cube,basic({}),24));
    this.signs=neon.map(()=>batch(flat,basic({}),20));
    this.rail=batch(cube,basic({color:0x273353}),220);
    this.curveSigns=[-1,1].map(dir=>batch(flat,basic({map:tex(curveChevron(dir))}),20));
    this.curvePosts=batch(cube,basic({color:0x263441}),40);
    this.skidMarks=batch(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),basic({color:0x121821,transparent:true,opacity:.5,depthWrite:false}),76);
    this.line=neon.slice(0,3).map(co=>batch(cube,basic({color:co}),70));
    this.lights=batch(cube,basic({color:0xffe0af}),156);
    this.district=new District(batch,cube,flat);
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
    const {spec,...body}=finishes(pm,options,detail);this.spec=spec;
    this.pbr={...body,
      rubber:new T.MeshLambertMaterial(options),interior:new T.MeshLambertMaterial(options),
      traffic:new T.MeshLambertMaterial(options),
      carbon:new T.MeshLambertMaterial({side:T.DoubleSide,map:pm.carbon}),
      light:basic(options),flat:basic(options)
    };
    this.hero=new T.Group();scene.add(this.hero);this.carId=null;
    this.opponent=new T.Group();this.opponent.visible=false;scene.add(this.opponent);
    this.vehicles=[];
    this.fleet=index=>{
      if(!this.vehicles[index]){
        this.vehicles[index]=vehicle(index===5?6:index,{driving:true}).map(({geo,wheel})=>{
          const car=batch(geo,this.pbr.traffic,16);car.castShadow=true;car.userData.wheel=wheel;return car
        })
      }
      return this.vehicles[index];
    };
    this.cells=batch(flat,basic({map:billboard(),transparent:true,depthWrite:false}),16);
    this.coins=batch(flat,basic({map:coinTile(),transparent:true,depthWrite:false}),48);
    this.finish=batch(flat,basic({map:banner()}),1);
    const spark=pad(96,96);haze(spark.getContext('2d'),48,48,48,48,'#ffffff');
    // All these glows used the same image but previously allocated separate
    // GPU textures lazily, including amber on the first impact.
    const sparkMap=tex(spark);
    const flare=(color,count)=>batch(flat,basic({map:sparkMap,color,depthWrite:false,transparent:true,blending:T.AdditiveBlending}),count);
    // Tapered exhaust with a hotter core and reflected spill on the road.
    this.flame=batch(new T.ConeGeometry(.129,1,12,4,true).rotateX(Math.PI*.5),new T.ShaderMaterial({
      transparent:true,blending:T.AdditiveBlending,side:T.DoubleSide,depthWrite:false,
      vertexShader:`varying vec2 vUv;
        void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 vUv;
        void main(){
          float q=clamp(vUv.y,0.,1.);
          float core=1.-smoothstep(.14,.61,q);
          float taper=(1.-q)*(.8+.2*sin(31.416*vUv.x+q*6.))*smoothstep(0.,.15,q);
          gl_FragColor=vec4(mix(vec3(.028,.22,1.),vec3(.28,.86,1.),core),taper*.74);
        }`
    }),4);
    this.spill=batch(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),basic({
      map:sparkMap,color:0x12a4ff,transparent:true,blending:T.AdditiveBlending,opacity:.37,depthWrite:false
    }),4);
    this.emitter=new T.Vector3();
    this.tail=flare(0xff1434,4);this.tail.material.opacity=.117;
    this.red=flare(0xff083d,76);this.white=flare(0xe7f5ff,48);this.blue=flare(0x168bff,32);this.jet=flare(0x14eaff,16);this.amber=flare(0xffbc62,74);
    const shade=batch(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),basic({map:sparkMap,color:0x000000,transparent:true,depthWrite:false}),64);
    this.shade=shade;
    const shape=pad(128,256),sc=shape.getContext('2d');
    sc.fillStyle='#ffffff';sc.shadowColor='#ffffff';sc.shadowBlur=23;
    sc.beginPath();sc.roundRect(27,29,74,198,29);sc.fill();
    this.contact=batch(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),basic({map:tex(shape),transparent:true,depthWrite:false,color:0x03050b,opacity:.84}),32);
    const sun=this.sun=new T.DirectionalLight(0xfff2d6,2.36);sun.position.set(4,9,4);scene.add(sun);
    scene.add(this.hemisphere=new T.HemisphereLight(0xfffbff,0x718acb,1.7));
    this.rim=[0x37bcff,0xff3666].map(color=>{const bulb=new T.PointLight(color,48,10);scene.add(bulb);return bulb});
    // One tightly bounded directional map for the player's immediate road.
    // A transparent receiver preserves the asphalt shader's wet/dry response.
    renderer.shadowMap.enabled=detail>=5;renderer.shadowMap.type=T.PCFSoftShadowMap;
    sun.castShadow=true;
    const shadowSize=Math.min(this.maxDimension,profile?.shadow??(detail===6?1536:1024));sun.shadow.mapSize.set(shadowSize,shadowSize);
    Object.assign(sun.shadow.camera,{near:.5,far:103,left:-24,right:24,top:24,bottom:-24});
    sun.shadow.camera.updateProjectionMatrix();sun.shadow.bias=-.00024;sun.shadow.normalBias=.021;
    sun.shadow.autoUpdate=false;
    sun.target.position.set(0,0,-13);scene.add(sun.target);
    this.receiver=new T.Mesh(ground,new T.ShadowMaterial({opacity:.35,transparent:true,depthWrite:false,side:T.DoubleSide}));
    this.receiver.receiveShadow=true;this.receiver.position.y=.017;this.receiver.frustumCulled=false;
    scene.add(this.receiver);
    for(const obj of this.towers)obj.castShadow=true;
    this.dummy=new T.Object3D();this.wheelMatrix=new T.Matrix4();
    // Build the compact patrol mesh before the chase. Other traffic meshes
    // still stream in on sight. Submit each collision-specific batch once
    // during the countdown to upload instancing buffers/material programs.
    this.impactBatches=[...this.fleet(5),this.amber,this.blue,this.red,this.tail,this.jet,this.flame,this.spill,this.white,...this.curveSigns,this.curvePosts,this.skidMarks];
    // Contact shadows, screen-like overlays and asphalt decals should never
    // be drawn a second time in the wet-road reflection.
    this.groundOnly=[this.district.deck,this.shade,this.contact,this.skidMarks,
      this.district.dark,this.spill,this.shaft,this.coins,this.cells,this.curvePosts];
    this.impactReady=false;
    try{renderer.initTexture?.(sparkMap)}catch{}
  }
  selectHero(id,visuals,allowImported=false){
    const key=getCar(id).id,signature=key+':'+visualKey(visuals)+finishKey(visuals)+':'+Number(allowImported);if(signature===this.heroSignature)return;
    for(const part of [...this.hero.children]){this.hero.remove(part);part.geometry.dispose()}
    for(const {geo,key:material,wheel} of vehicle(key,{...visuals,driving:true,lite:this.detail===2,showroom:this.detail===6,allowImported})){
      const part=new T.Mesh(geo,this.pbr[material]);part.userData.key=material;part.userData.wheel=wheel;part.castShadow=true;this.hero.add(part);
    }
    this.carId=key;this.heroSignature=signature;this.mounts=allowImported?(importedRearLayout(key,this.detail===2?0:1)||rearLayout(key)):rearLayout(key);
    this.r.domElement.dataset.modelSource=allowImported?'imported':'procedural';
  }
  selectOpponent(view){
    const key=getCar(view?.carId).id,opts=view?.tuningVisuals;
    // Freeze mesh choice for the race. A late file never causes a GPU/model
    // allocation on a moving frame. The next race may use the cached asset.
    if(this.opponentAssetId!==key){this.opponentAssetId=key;this.opponentImported=importedMeshReady(key,this.detail<5?0:1)}
    const signature=key+':'+visualKey(opts)+finishKey(opts)+':'+Number(this.opponentImported);
    if(signature===this.opponentSignature)return;
    const car=this.opponent;
    for(const m of [...car.children]){car.remove(m);m.geometry.dispose()}
    this.pbr.peerWindow.uniforms.alpha.value=this.detail>=4?.59+.123*(opts?.tint||0):1;
    for(const {geo,key:material,wheel} of vehicle(key,{...opts,driving:true,lite:this.detail<5,allowImported:this.opponentImported})){
      const part=new T.Mesh(geo,this.pbr[material==='glass'?'peerWindow':material]);part.userData.wheel=wheel;part.castShadow=true;car.add(part);
    }
    this.opponentSignature=signature;
  }
  rollWheels(car,distance,motion){
    // Material groups of each front wheel share the same centre. Cache
    // that pivot on the race mesh. Never modify positions or normals.
    for(const part of car.children){
      const w=part.userData.wheel;if(!w)continue;
      const travel=motion?distance+motion.wheelTravel-w.side*motion.cornerTravel+(w.z>0?motion.rearSlip:0):distance;
      const roll=wheelTransform(w,travel);
      if(!motion||w.z>=0){
        part.rotation.set(roll.angle,0,0,'YXZ');part.position.set(0,roll.y,roll.z);continue;
      }
      if(part.userData.axleX===undefined){
        let min=Infinity,max=-Infinity;
        for(const m of car.children){
          const wheel=m.userData.wheel;
          if(wheel?.side!==w.side||wheel.z!==w.z)continue;
          if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();
          min=Math.min(min,m.geometry.boundingBox.min.x);max=Math.max(max,m.geometry.boundingBox.max.x);
        }
        part.userData.axleX=(min+max)*.5;
      }
      const x=part.userData.axleX,steer=motion.steer*(1-w.side*motion.steer*.18);
      const c=Math.cos(steer),s=Math.sin(steer);
      // Translation P - Ry(steer) Rx(roll) P keeps the hub stationary.
      part.rotation.set(roll.angle,steer,0,'YXZ');
      part.position.set(x*(1-c)-s*(w.z-roll.z),roll.y,w.z+s*x-c*(w.z-roll.z));
    }
  }
  selectPalette(route,condition){
    const p=lighting(route,condition);if(p.key===this.palette.key)return;
    const replace=(mesh,canvas)=>{
      const old=mesh.material.map;mesh.material.map=tex(canvas);mesh.material.map.anisotropy=this.anisotropy;mesh.material.needsUpdate=true;old?.dispose();
    };
    const sky=horizon(p,route.seed);
    this.sky?.dispose();this.sky=tex(sky);this.sky.wrapS=this.sky.wrapT=T.ClampToEdgeWrapping;
    this.s.background=this.sky;
    this.env?.dispose();
    this.env=tex(reflections(p,sky));
    this.spec.env.value=this.env;
    this.spec.sunCol.value.set(p.sun);this.spec.night.value=p.night?1:0;
    this.spec.neonLeft.value.set(p.rim[0]);this.spec.neonRight.value.set(p.rim[1]);
    this.s.fog.color.set(p.fog);
    this.s.fog.near=p.wet?31:57;this.s.fog.far=p.wet?156:189;
    this.towers.forEach((m,i)=>replace(m,facade(i,p)));
    this.signs.forEach((m,i)=>replace(m,signTile(i,p)));
    this.line.forEach((m,i)=>m.material.color.set(p.neon[i]));
    this.rail.material.color.set(p.rail);this.lights.material.color.set(p.light);
    this.rim.forEach((l,i)=>{l.color.set(p.rim[i]);l.intensity=p.night?21:4.6});
    this.sun.color.set(p.sun);this.sun.position.set(p.dusk?24:15,p.dusk?14:31,1);
    this.spec.sunDir.value.copy(this.sun.position).normalize();
    this.hemisphere.color.set(p.day?0xd0e7ff:p.night?0xd4e5ff:0xffefd5);
    this.hemisphere.groundColor.set(p.night?0x7585a0:0x74727a);
    const u=this.roadU;
    for(const k of ['roadBase','edgeL','edgeR'])u[k].value.set(...p[k]);
    u.mist.value.fromArray(this.s.fog.color.toArray());
    u.daylight.value=this.grade.uniforms.daylight.value=p.night?0:1;
    u.rain.value=p.wet?1:0;u.dusk.value=p.dusk?1:0;
    this.district.configure(p);
    this.palette=p;
  }
  resize(w,h){
    this.r.setSize(w,h,false);this.res.set(w,h);this.px.set(1/w,1/h);
    const samples=resolveSamples(this.requestSamples,w,h,this.hardwareSamples);
    if(this.full.samples!==samples){this.full.samples=samples;this.full.dispose();}
    this.grade.uniforms.edgeAA.value=this.requestSamples>0&&!samples?1:0;
    this.full.setSize(w,h);this.wet.setSize(Math.ceil(w*this.wetRatio),Math.ceil(h*this.wetRatio));
    this.bright.setSize(Math.ceil(w/4),Math.ceil(h/4));
  }
  draw(g,stage,show,brake){
    if(this.assetRace!==g||g.time===0){
      if(this.assetRace!==g){this.assetRace=g;this.opponentAssetId=null;}
      this.heroImported=importedMeshReady(g.carId,this.detail===2?0:1);
    }
    this.selectHero(g.carId,g.tuningVisuals,this.heroImported);this.selectPalette(g.route,g.condition);
    const {x:w,y:h}=this.res,d=g.d,{f,back,lift,ox,hy,turn,yaw:camYaw,roll:camRoll,pitch:camPitch}=cameraSpec(g,w,h,show);
    const cam=this.cam,ref=this.ref;
    cam.aspect=w/h;cam.fov=360/Math.PI*Math.atan(h*.5/f);
    cam.position.set(ox,lift,back);cam.rotation.set(camPitch,camYaw,camRoll,'YXZ');
    cam.updateProjectionMatrix();cam.projectionMatrix.elements[9]=hy*2/h-1;
    ref.copy(cam);ref.position.y=-lift;ref.rotation.x=-camPitch;ref.rotation.z=-camRoll;ref.projectionMatrix.elements[9]*=-1;
    const viewHeight=hy/h;
    this.grade.uniforms.focus.value.set(.5+camYaw*f/w,1-viewHeight-camPitch*f/h);
    this.grade.uniforms.rush.value=g.cameraCalm?0:limit((g.speed-34)/55,0,.45)+.78*(g.cameraBoost||0)+.26*(g.motion?.near||0);
    this.sky.repeat.set(Math.min(.97,w/h*.39),1/viewHeight);
    this.sky.offset.set((1-this.sky.repeat.x)*(.5+Math.sin(derivative(d,g.route))*.35),1-1/viewHeight);
    this.sky.center.set(0,0);this.sky.rotation=-camRoll*.35;
    const u=this.roadU;u.stage.value=this.grade.uniforms.stage.value=stage;
    u.player.value=g.x;u.distanceM.value=d;u.beam.value=brake?2:1;
    // Fog reaches full coverage before the end of the visible corridor.
    const pace=limit(g.cameraSpeed/75,0,1);
    this.viewRange=limit((stage<3?131:stage<5?159:185)+pace*14-(g.rangeCut||0),118,199);
    this.s.fog.far=u.horizonM.value=this.viewRange*(this.palette.wet?.83:.954);
    this.s.fog.near=this.s.fog.far*(this.palette.wet?.24:.37);
    const path=pathAt(g.route,d);
    const zones=spansBetween(g.route,d-32,d+216);
    for(let i=0;i<this.pos.count;i+=2){
      const z=-this.pos.getZ(i),x=path.x(z),y=path.y(z);
      this.pos.setXY(i,x-8,y);this.pos.setXY(i+1,x+8,y);
      let tunnel=0,bridge=0,overpass=0;
      for(const zone of zones){
        const a=z+d-zone.start,b=zone.finish-d-z;
        if(a< -4||b< -4)continue;
        if(zone.type==='tunnel')tunnel=limit((Math.min(a,b)+4)*.125,0,1);
        else if(zone.type==='bridge')bridge=limit((Math.min(a,b)+2)*.25,0,1);
        else if(zone.type==='gallery')overpass=limit((1.5-Math.abs((a+4)%8-4))*.52,0,1);
        else if(a>0&&b>0)overpass=limit((6.5-Math.abs((a+6)%28-14))*.51,0,1);
      }
      this.sectors.setXYZ(i,tunnel,bridge,overpass);
      this.sectors.setXYZ(i+1,tunnel,bridge,overpass);
    }
    this.pos.needsUpdate=this.sectors.needsUpdate=true;
    for(const m of this.meshes)m.count=0;
    const a=this.dummy,wm=this.wheelMatrix;
    function put(m,x,y,z,width,height,length=1,yaw=0,pitch=0,distance=0){
      if(m.count>=m.instanceMatrix.count)return;
      a.position.set(x+path.x(z),y+path.y(z),-z);a.scale.set(width,height,length);a.rotation.set(pitch,yaw,0,'YXZ');
      a.updateMatrix();
      if(m.userData.wheel){const roll=wheelTransform(m.userData.wheel,distance);wm.makeRotationX(roll.angle).setPosition(0,roll.y,roll.z);a.matrix.multiply(wm)}
      m.setMatrixAt(m.count++,a.matrix);
    }
    this.district.draw(this,g,stage,path,put,zones);
    // Preview bends on the outside shoulder with a small repeated row of
    // reflective chevrons. They are scenery, never obstacles.
    const first=Math.floor((d+9)/15)*15;
    for(let station=first;station<d+Math.min(151,this.viewRange);station+=15){
      const z=station-d,dir=curveWarning(station,g.route);
      if(!dir||z<1||landmarkAt(g.route,station)==='tunnel')continue;
      const x=-dir*8.15,yaw=path.yaw(z);
      put(this.curveSigns[dir<0?0:1],x,1.45,z,1.32,.73,1,yaw,path.pitch(z));
      put(this.curvePosts,x,.66,z,.09,1.3,.09,yaw,path.pitch(z));
    }
    if(stage>=2)tyreTracks(g,back,(x,z,x1,z1)=>{
      const mid=(z+z1)*.5,dx=x1+path.x(z1)-x-path.x(z),dz=z1-z;
      put(this.skidMarks,(x+x1)*.5,.032,mid,.158,1,Math.hypot(dx,dz)+.035,-Math.atan2(dx,dz),path.pitch(mid));
    });
    this.spec.distanceM.value=g.d;this.spec.focusX.value=g.x;
    this.spec.illum.value=(this.palette.night?.87:1.17)*(1-this.cover*.23);
    this.r.shadowMap.enabled=stage>=5&&!this.palette.night;
    this.receiver.visible=stage>=5&&!this.palette.night&&this.sun.intensity>1;
    this.sun.shadow.needsUpdate=this.receiver.visible;
    this.sun.shadow.intensity=this.receiver.visible?1:0;
    for(const obj of g.cells){
      const z=obj.z-d;if(obj.taken||z<0||z>Math.min(152,this.viewRange))continue;
      put(this.cells,obj.x,1.36+.14*Math.sin(g.time*4),z,2.5,2.5)
    }
    for(const obj of g.coins||[]){
      const z=obj.z-d;if(obj.taken||z< -2||z>Math.min(155,this.viewRange))continue;
      const spin=.24+.76*Math.abs(Math.cos(g.time*5.2+obj.z*.035));
      put(this.coins,obj.x,1.03+.09*Math.sin(g.time*4+obj.z),z,1.72*spin,1.72);
    }
    if(g.remaining<166)put(this.finish,0,5.3,g.remaining,16,2);
    for(const obj of g.cars){
      const z=obj.z-d;if(z< -5||z>159||z>this.viewRange)continue;
      const incoming=obj.flow===-1;
       const yaw=path.yaw(z)+(obj.spin||0)+(incoming?Math.PI:0),index=obj.type===6?5:limit(Number(obj.type)||0,0,4);for(const mesh of this.fleet(index))put(mesh,obj.x,0,z,1,1,1,yaw,path.pitch(z),incoming?-obj.z:obj.z);
      if((obj.wreck||obj.hit)&&Math.sin(g.time*7)>-.15){
        for(const s of [-1,1])put(this.amber,obj.x+s*.9,.76,z-1.6,1.22,.7);
      }
      if(z<this.viewRange*.56)put(this.contact,obj.x,.022,z,2.79,1,5.01,yaw,path.pitch(z));
      if(stage>=3&&incoming)for(const s of [-1,1])put(this.white,obj.x+s*.63,.7,z-2.25,1.65,.73);
       else if(stage>=4&&this.palette.night)for(const s of [-1,1])put(this.red,obj.x+s*.55,.65,z-2.25,1.07,.52)
    }
    for(const obj of g.policeCars||[]){
      const z=obj.z-d;if(obj.active===false||obj.z>g.policeCeiling||z< -6||z>=0||!Number.isFinite(obj.x))continue;
      const yaw=path.yaw(z)+(obj.spin||0);
      for(const mesh of this.fleet(5))put(mesh,obj.x,0,z,1,1,1,yaw,path.pitch(z),obj.z);
      put(this.shade,obj.x,.021,z,3.54,1,6.5);
      if(stage>=3){
        const flash=Math.sin(g.time*12+obj.z*.1)>0;
        put(flash?this.blue:this.red,obj.x+(flash?.29:-.29),1.62,z-.1,1.95,1.25);
        if(stage>=4)put(this.red,obj.x,.68,z-2.22,1.58,.42);
      }
    }
    this.opponent.visible=false;
    const peer=g.peer;
    if(peer&&Number.isFinite(peer.x)&&Number.isFinite(peer.d)){
      const z=peer.d-d;
      if(z>-5&&z<159){
        this.selectOpponent(peer.vehicle);
        this.opponent.visible=true;
        this.opponent.position.set(peer.x+path.x(z),path.y(z),-z);
        this.opponent.rotation.set(path.pitch(z),path.yaw(z),0,'YXZ');
        this.rollWheels(this.opponent,peer.d);
        put(this.shade,peer.x,.021,z,3.52,1,6.5);
      }
    }
    this.pbr.glass.uniforms.alpha.value=this.detail>=4?.59+.123*(g.tuningVisuals?.tint||0):1;
    this.hero.position.set(g.x,g.chassisLift||0,0);
    this.hero.rotation.set(g.chassisPitch||0,turn,-g.vel*.002-(g.slip||0)*.033-(g.motion?.lateral||0)*.012+(g.impactSide||1)*Math.sin(g.impact*13)*g.impact*.05,'YXZ');
    for(const m of this.hero.children)m.material=stage>=2?this.pbr[m.userData.key]:this.pbr.flat;
    this.rollWheels(this.hero,d,g.motion);
    put(this.contact,g.x,.019,0,2.73,1,Math.max(4.26,(this.mounts?.z||2.22)*2.24),turn);
    put(this.shade,g.x,.021,0,4.24,1,7.42);put(this.shade,g.x,.023,-.38,3.39,1,6.45);
    this.tail.material.opacity=brake?.43:.108;
    this.hero.updateMatrix();
    const jet=g.motion?.jet??Number(g.boost);
    const rear=this.mounts||{x:.58,h:.69,z:2.2,jetX:.28,jetY:.29};
    // Cache the flame origins separately from vehicle selection and loading.
    if(this.exhaustCar!==this.carId){
      this.exhaustCar=this.carId;
      this.drawMounts=rearLayout(this.carId);
    }
    const nozzles=this.drawMounts||rear;
    const anchor=this.emitter,redHeight=Math.max(rear.h,nozzles.h*.92);
    for(const s of [-1,1]){
      if(stage>=3&&(brake||this.palette.night||this.cover>.4)){
        // Transform the local point by the car matrix only once.
        anchor.set(s*rear.x,redHeight,rear.z+.053).applyMatrix4(this.hero.matrix);
        const z=-anchor.z;
        put(this.tail,anchor.x-path.x(z),anchor.y-path.y(z),z,brake?.51:.39,brake?.24:.16,1,turn);
      }
      if(jet>.044&&(!nozzles.one||s===1)){
        const pulse=.93+.075*Math.sin(g.time*34+s*.7)+.043*Math.cos(g.time*47);
        const length=jet*(1.1+.35*limit(g.speed/66,0,1))*pulse;
        const radius=(.77+.26*jet)*pulse*Math.min(1,jet*4);
        anchor.set(s*nozzles.jetX,Math.max(.21,nozzles.jetY),rear.z+.095).applyMatrix4(this.hero.matrix);
        const x=anchor.x,y=anchor.y,z=-anchor.z,dx=Math.sin(turn)*length,dz=Math.cos(turn)*length;
        put(this.jet,x-path.x(z),y-path.y(z),z,.41*radius,.32*radius,1,turn);
        const mid=z-dz*.50;
        put(this.flame,x+dx*.5-path.x(mid),y-path.y(mid),mid,radius,radius,length,turn);
        if(stage>=3){
          put(this.white,x-path.x(z),y-path.y(z),z-.018,.15*radius,.13*radius);
          put(this.spill,x+dx*.56-path.x(mid),.039,mid,1.19*radius,1,length*1.84,turn,path.pitch(mid));
        }
      }
      this.rim[s<0?0:1].position.set(g.x+s*2.8,1.8,Math.sin(g.d*.12)*3);
    }
    if(!this.impactReady){
      // No visible objects: the warm-up instance sits far outside the road
      // frustum, but the real scene/render targets initialize its GPU data.
      for(const m of this.impactBatches)if(m.count===0)put(m,500,0,0,1,1,1);
    }else if(g.time===0&&!show&&g.introProgress<1){
      // The countdown can prepare one as-yet unseen traffic type per frame.
      // Never construct a whole fleet on the first moving frame (and don't
      // add any invisible traffic to the simulation or consume random draws).
      const index=[0,1,2,3,4].find(i=>!this.vehicles[i]);
      if(index!==undefined)for(const m of this.fleet(index))put(m,500,0,0,1,1,1);
    }
    // Empty instance buffers do not need a GPU upload or shader compilation.
    for(const m of this.meshes){
      m.visible=m.count>0;
      if(m.visible){
        // setMatrixAt writes the first count slots only. Three.js otherwise
        // re-uploads the full reserved batch capacity even in empty streets.
        // Clear old ranges too: some meshes aren't submitted in every pass.
        const matrix=m.instanceMatrix;
        matrix.clearUpdateRanges();
        matrix.addUpdateRange(0,m.count*matrix.itemSize);
        matrix.needsUpdate=true;
      }
    }
    const r=this.r;
    if(stage>=3&&this.palette.wet){
      this.road.visible=this.receiver.visible=false;
      for(const mesh of this.groundOnly)mesh.visible=false;
      r.setRenderTarget(this.wet);r.render(this.s,ref);
      for(const mesh of this.groundOnly)mesh.visible=mesh.count>0;
      this.receiver.visible=this.sun.shadow.intensity>0;
      this.road.visible=true;
    }
    r.setRenderTarget(this.full);r.render(this.s,cam);
    if(stage>=4){
      this.quad.material=this.lens;r.setRenderTarget(this.bright);r.render(this.quad,this.flatCam)
    }
    this.quad.material=this.grade;r.setRenderTarget(null);r.render(this.quad,this.flatCam);
    if(this.bad)throw Error('shader');
    this.impactReady=true;
  }
  dispose(){
    for(const target of [this.full,this.wet,this.bright])target.dispose();
    const assets=new Set([this.sky,this.env,...Object.values(this.pm),this.roadU.asphalt.value,this.roadU.normalTex.value,this.quad.geometry,this.lens,this.grade,...Object.values(this.pbr)]);
    this.s.traverse(obj=>{if(obj.geometry)assets.add(obj.geometry);if(obj.material){assets.add(obj.material);assets.add(obj.material.map)}if(obj.isInstancedMesh)obj.dispose()});
    for(const asset of assets)asset?.dispose();
    this.sun.shadow.dispose();this.r.dispose();this.r.forceContextLoss()
  }
}
