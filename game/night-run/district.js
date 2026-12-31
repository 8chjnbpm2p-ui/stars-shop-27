import * as T from '../../game2/three.module.js';
import {pad,tex} from './race-model.js?v=53';
import {randomSource,landmarkAt,spansBetween} from './sim.js?v=53r1';

// Vertex-coloured tree crowns. A single indexed draw batch per species, with
// independently bent branches, fronds, sunlit faces and bark in the same mesh.
function palmTree(){
  const r=randomSource(110),xyz=[],rgb=[];
  const tri=(p,q,u,c)=>{
    const color=new T.Color(c);
    for(const v of [p,q,u]){xyz.push(...v);rgb.push(color.r,color.g,color.b)}
  };
  const point=(t,u,h)=>[u*Math.cos(t)+.22*h,h,u*Math.sin(t)];
  const hi=7.36;
  for(let k=0;k<8;k++){
    const t=k*Math.PI/4,a=point(t,.185,0),b=point(t+.786,.185,0),c=point(t+.786,.081,hi),d=point(t,.081,hi);
    tri(a,b,c,0x684e39);tri(a,c,d,0x574332);
  }
    for(let j=0;j<16;j++){
      const angle=j*2.4,span=1.46+r()*1.69,lift=.34+1.45*r(),sag=.61+r()*1.21;
      const leaf=(f,w)=>{
        const u=f*span,v=lift*Math.sin(f*2.87)-sag*f*f+(w===0?.085:0);
        const a=angle+f*.23;
        return [hi*.22+Math.cos(a)*u-Math.sin(a)*w,hi+v,Math.sin(a)*u+Math.cos(a)*w];
      };
      for(let k=0;k<7;k++){
        const t=k/7,b=(k+1)/7;
        for(const s of [-1,1]){
          const w=(.084+Math.sin(t*Math.PI)*.26)*s,c=[0x548047,0x275230,0x689750,0x446e38][(k+j+(s+1)/2)%4];
          tri(leaf(t,0),leaf(b,0),leaf(b+.03,w),c);
          tri(leaf(t,0),leaf(b+.03,w),leaf(t+.031,w*.87),c);
        }
      }
    }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geo.computeVertexNormals();return geo;
}

// Branch cards are distributed around the trunk in world space. The
// silhouette stays broken up even when viewed edge-on at speed.
function canopy(kind){
  const pine=kind===0,r=randomSource(478+kind);
  const tile=pad(256,384),c=tile.getContext('2d');
  const leaf=(x,y,w,h,a,col)=>{
    c.fillStyle=col;c.beginPath();c.ellipse(x,y,w,h,a,0,Math.PI*2);c.fill();
  };
  function line(x,y,x1,y1,w,col){
    c.beginPath();c.moveTo(x,y);c.lineTo(x1,y1);c.lineWidth=w;c.strokeStyle=col;c.stroke();
  }
  if(pine){
    line(128,380,128,27,6,'#493b2a');line(126,380,128,20,2,'#8b7861');
    for(let k=95;k>=0;k--){
      const y=13+k*3.25,s=k%2===1?1:-1;
      const w=(2+k*1.01)*(.68+r()*.51),h=(5+k*.39)*(.13+r()*.59);
      line(128,y,128+w*s,y+h,2,'#1b3025');
      for(let j=0;j<=23;j++){
        const f=j/23,x=128+w*s*f,v=y+h*f;
        const endpoint=x+(2+13*r())*s;
        const up=v+17*r()-8;
        line(x,v,endpoint,up,1.35,'#1a3228');
        for(let e=0;e<6;e++){
          const q=r();
          const ink=['#13372d','#194232','#24513a','#366646','#487558','#789862'][Math.floor(3*r()+3*(1-f))];
          leaf(x+(endpoint-x)*q,v+(up-v)*q-4+r()*8,1.5+r(),3+r()*5,s*(r()-.5)*2.7,ink);
        }
      }
    }
  }else{
    line(128,384,137,172,9,'#674e34');
    for(let j=0;j<10;j++){
      const x=54+r()*148,y=73+r()*175;
      line(130,309,x,y,3,'#493b2d');
      for(let k=0;k<693;k++){
        const theta=r()*Math.PI*2,v=Math.sqrt(r());
        const px=x+48*Math.cos(theta)*v,py=y+67*Math.sin(theta)*v;
        const co=['#1c4327','#315729','#436f33','#537f37','#6b9247','#85ab5a'][Math.min(5,Math.floor((y-py)/52+2.1+2.7*r()))];
        leaf(px,py,1.9+r()*2.21,3.31+r()*3.2,r()*3.1,co);
      }
    }
  }
  const xyz=[],uv=[],colors=[],n=pine?4:3;
  const height=pine?7.95:6.14,width=pine?4.61:4.82;
  for(let j=0;j<n;j++){
    const a=j*Math.PI/n,w=.5*width*(.82+r()*.26),x=Math.sin(a)*w,z=Math.cos(a)*w;
    for(const [s,h] of [[-1,0],[1,0],[1,1],[-1,0],[1,1],[-1,1]]){
      xyz.push(s*x,.02+h*height,s*z);uv.push((s+1)/2,h);
      const v=.63+.37*h;colors.push(v,v,v);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
  return [geo,new T.MeshBasicMaterial({map:tex(tile),side:T.DoubleSide,vertexColors:true,alphaTest:.38})];
}
function stoneMesh(){
  const geo=new T.IcosahedronGeometry(1,3);
  const xyz=geo.attributes.position,colors=[];
  for(let i=0;i<xyz.count;i++){
    const x=xyz.getX(i),y=xyz.getY(i),z=xyz.getZ(i),u=.94+.127*Math.sin(x*7+y*3)*Math.cos(z*8-y*5)+.046*Math.sin(z*16+x*13);
    xyz.setXYZ(i,x*u,y*u,z*u);
    const v=.84+.05*Math.cos((y+x*.23+z*.17)*34)+.16*y;
    colors.push(v,v*.97,v*.88);
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals();return geo;
}
function grain(stone=false){
  const tile=pad(256,256),c=tile.getContext('2d'),r=randomSource(413);
  const data=c.createImageData(256,256);
  for(let i=0;i<65536;i++){
    const x=i%256,y=i>>8;
    const v=stone?183+Math.sin(y*.49+x*.128)*19+Math.cos(x*.375-y*.65)*7+55*r():193+r()*56;
    data.data.set([v,v,v,255],i*4);
  }
  c.putImageData(data,0,0);
  if(stone)for(let k=0;k<260;k++){
    c.strokeStyle='#2a1f1d42';c.lineWidth=.7+r()*.8;c.beginPath();
    let x=256*r(),y=256*r();c.moveTo(x,y);
    for(let j=0;j<10;j++){x+=r()*6-2;y+=r()*4-3;c.lineTo(x,y)}
    c.stroke();
  }
  const out=tex(tile);out.repeat.set(stone?5:1,stone?3:1);return out;
}

// Each tile is made once for the active district, then instanced. Glass
// curtain walls, masonry, parking floors and hotels have different bays.
export function facade(i,p){
  const r=randomSource(i*512+746),tile=pad(256,512),c=tile.getContext('2d');
  const brick=p.location==='nyc'&&i%2===1;
  const g=c.createLinearGradient(0,0,96,512);
  g.addColorStop(0,p.sky[1]);g.addColorStop(.71,p.wall[0]);g.addColorStop(1,p.wall[1]);
  c.fillStyle=g;c.fillRect(0,0,256,512);
  const cols=brick?7:[12,6,8,10,8,14][i],rows=[22,15,16,18,13,23][i],w=256/cols,h=456/rows;
  if(brick){c.fillStyle=p.night?'#4b3837':'#a16d56';c.fillRect(0,0,256,512)}
  for(let k=0;k<rows;k++){
    const y=9+k*h;
    for(let j=0;j<cols;j++){
      const x=j*w+1,padX=brick?5:i%2?2.2:1.3;
      c.fillStyle='#0a142346';c.fillRect(x,y,w-1,h-1);
      const lit=p.night&&r()>.64;
      const windows=lit?['#d0ddd9','#efae6d','#ffde96','#91c6e9']:['#1227412a','#162a4068','#1d283f58','#45687c35'];
      c.fillStyle=windows[(r()*4)|0];c.fillRect(x+padX,y+1.6,w-padX*2,h*(brick?.78:.92));
      if(lit){c.fillStyle='#29243247';c.fillRect(x+padX,y+3,w-padX*2,h*r()*.63)}
      if(i===1||i===4){c.fillStyle='#e1e7e53a';c.fillRect(x,y,w,3);c.fillRect(x,y,1.5,h)}
    }
    c.fillStyle=brick?'#ffc9a32b':'#0c222e9a';c.fillRect(0,y+h-3,256,2);
    c.fillStyle='#edf6ff3a';c.fillRect(0,y+h-1,256,1);
  }
  c.fillStyle=p.wall[1];c.fillRect(0,466,256,46);
  for(let j=0;j<8;j++){
    c.fillStyle=p.night?(j%2?'#b17953':'#5882a1'):'#273a43';
    c.fillRect(j*32+2,477,28,33);c.fillStyle='#14182562';c.fillRect(j*32+2,493,28,17);
  }
  c.fillStyle=p.night?p.neon[i]:'#a9a29c';c.fillRect(0,469,256,2);
  if(p.location==='tokyo'){
    c.fillStyle=p.neon[i];c.fillRect(2,47,2,371);c.fillRect(249,47,2,371);
  }
  c.fillStyle='#0a162c7d';c.fillRect(0,0,256,7);
  return tile;
}

function directionBoard(location,labels){
  const board=pad(512,128),c=board.getContext('2d');
  c.fillStyle=location==='coast'||location==='dubai'?'#115280':'#146455';c.fillRect(0,0,512,128);
  c.strokeStyle='#e8ffff';c.lineWidth=3;c.strokeRect(5,5,502,118);
  c.fillStyle='#fff';c.font='bold 38px sans-serif';c.textAlign='center';
  c.fillText(labels[0],174,54,258);c.fillText(labels[1],376,54,204);
  c.lineWidth=7;
  for(const x of [68,188,320,440]){
    c.beginPath();c.moveTo(x,70);c.lineTo(x,107);c.moveTo(x-13,93);c.lineTo(x,107);c.lineTo(x+13,93);c.stroke();
  }
  return board;
}
function railTile(){
  const tile=pad(256,64),c=tile.getContext('2d');
  c.fillStyle='#a1b6c0';c.fillRect(0,0,256,64);
  c.fillStyle='#162c40';c.fillRect(0,8,256,33);
  c.fillStyle='#0d3341';c.fillRect(0,55,256,9);
  c.fillStyle='#59e3ea';c.fillRect(0,47,256,4);
  for(let i=0;i<8;i++){
    c.fillStyle=i%3?'#ffe8a4':'#cfeef2';c.fillRect(i*32+3,11,26,24);
    c.fillStyle='#393643';c.fillRect(i*32+6,30,16,5);
  }
  return tex(tile);
}

function water(){
  const a=pad(256,256),c=a.getContext('2d'),r=randomSource(615);
  c.fillStyle='#287c99';c.fillRect(0,0,256,256);
  for(let i=0;i<3500;i++){
    c.fillStyle=i%3===0?'#a5e0df60':'#1047856a';
    c.fillRect(r()*256,r()*256,3+r()*24,.58+r());
  }
  return tex(a);
}
export class District{
  constructor(batch,cube,flat){
    const base=(color,n)=>batch(cube,new T.MeshLambertMaterial({color,side:T.DoubleSide}),n);
    this.masonry=base(0xafb6bc,312);
    this.steel=base(0x425563,352);
    this.arch=base(0xd55239,126);
    this.cable=base(0xcbd4d9,168);
    this.green=base(0x6d8d55,96);
    this.tunnel=base(0x3b4347,190);
    this.ribbon=batch(cube,new T.MeshBasicMaterial({color:0xe7fbff}),172);
    this.transit=batch(cube,new T.MeshBasicMaterial({map:railTile()}),18);
    this.deck=base(0x697680,40);
    this.trees=[0,1,2].map(i=>i===1?
      batch(palmTree(),new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}),64):
      batch(...canopy(i),118));
    const concrete=grain();
    for(const obj of [this.masonry,this.deck,this.tunnel,this.arch,this.steel])obj.material.map=concrete;
    this.tunnel.material.map=grain(true);
    this.tunnel.material.color.set(0x8c909c);
    for(const m of [this.arch,this.cable,this.steel,...this.trees])m.castShadow=true;
    this.water=batch(cube,new T.MeshBasicMaterial({map:water()}),45);
    this.board=batch(flat,new T.MeshBasicMaterial({side:T.DoubleSide}),6);
    this.stone=batch(stoneMesh(),new T.MeshLambertMaterial({map:grain(true),vertexColors:true,color:0xa09a89,flatShading:true}),80);
    this.spire=batch(new T.CylinderGeometry(.28,.5,1,12),new T.MeshLambertMaterial({color:0x9eb0b3}),45);
    this.boat=batch(new T.CylinderGeometry(.32,.16,1,7),new T.MeshStandardMaterial({color:0xffffff}),16);
    this.dark=batch(new T.PlaneGeometry(1,1).rotateX(-Math.PI*.5),new T.MeshBasicMaterial({transparent:true,depthWrite:false,color:0x141520,opacity:.19}),108);
    this.a=new T.Vector3();this.b=new T.Vector3();this.up=new T.Vector3(0,1,0);this.dummy=new T.Object3D();
  }
  configure(p){
    this.arch.material.color.set(p.location==='coast'?0xcad8dc:p.location==='port'?0xe56430:0xd34a3d);
    this.trees[0].material.color.set(p.night?0x445971:p.dusk?0xcaa490:0xf1f7ec);
    this.trees[2].material.color.copy(this.trees[0].material.color);
    this.board.material.map?.dispose();
    this.board.material.map=tex(directionBoard(p.location,p.labels));
    this.board.material.needsUpdate=true;
    this.water.material.color.set(p.day?0x80dfff:p.night?0x1a2548:0xde9a9c);
    this.green.material.color.set(p.location==='dubai'?0xcdab77:p.location==='polar'?0xc9daea:0x608151);
    this.stone.material.color.set(p.location==='polar'?0xbddde2:0x7e8180);
    this.cable.material.color.set(p.location==='port'?0xffb770:0xcbd1dc);
  }
  // Join two physical endpoints, so cables and guardrails follow changes of
  // heading and grade without gaps at segment boundaries.
  span(m,x,y,z,bx,by,bz,w,h=w){
    if(m.count>=m.instanceMatrix.count)return;
    const a=this.a,b=this.b,dummy=this.dummy,path=this.path;
    a.set(x+path.x(z),y+path.y(z),-z);b.set(bx+path.x(bz),by+path.y(bz),-bz);
    dummy.position.copy(a).add(b).multiplyScalar(.5);b.sub(a);
    dummy.scale.set(w,b.length(),h);dummy.quaternion.setFromUnitVectors(this.up,b.normalize());
    dummy.updateMatrix();m.setMatrixAt(m.count++,dummy.matrix);
  }
  // Shear along the chord, so wide slabs stay parallel to the asphalt
  // on steep compound bends. Rotating a box in place exposes its corners.
  slab(mesh,x,y,z,width,height,length=8){
    if(mesh.count>=mesh.instanceMatrix.count)return;
    const a=z-length/2,b=z+length/2,p=this.path;
    const ax=p.x(a),ay=p.y(a),bx=p.x(b),by=p.y(b);
    this.dummy.matrix.set(width,0,ax-bx,x+(ax+bx)*.5,
      0,height,ay-by,y+(ay+by)*.5, 0,0,length+.03,-z, 0,0,0,1);
    mesh.setMatrixAt(mesh.count++,this.dummy.matrix);
  }
  draw(scene,g,stage,path,put,zones){
    this.path=path;
    const p=scene.palette,d=g.d,route=g.route,loc=route.location,day=!p.night;
    const tokyo=loc==='tokyo',alps=loc==='alps'||loc==='polar',coast=loc==='coast',city=tokyo||loc==='nyc',la=loc==='la',dubai=loc==='dubai',port=loc==='port';
    const range=scene.viewRange;
    const spans=zones??spansBetween(route,d-32,d+range+15);
    const detailRange=range*(stage>=5?.71:.58);
    const sun=scene.sun,lamps=scene.lights;
    // Blend daylight at portals instead of switching it in a single frame.
    let cover=0;
    for(const {type,start,finish} of spans)if(type==='tunnel'){
      cover=Math.max(cover,Math.min(1,(d-start+6)/15,(finish-d+5)/15));
    }
    sun.intensity=p.power+(.47-p.power)*cover;
    scene.hemisphere.intensity=p.ambient+(.85-p.ambient)*cover;
    scene.cover=cover;
    this.ribbon.material.color.set(loc==='polar'?0x82e6ff:tokyo?0xff6a99:loc==='nyc'?0xffcc74:0xb3edff);
    const span=(...args)=>this.span(...args);
    const begin=Math.floor(d/8)-2;
    for(let n=begin;n<begin+Math.ceil(range/8)+3;n++){
      const z=n*8+4-d,yaw=path.yaw(z),pitch=path.pitch(z),at=landmarkAt(route,n*8+4),under=at==='tunnel',bridge=at==='bridge';
      // Shoulders also hide the road edge at steep grades.
      this.slab(this.deck,0,-.72,z,18.8,1.1);
      if(coast||bridge||port)put(this.water,0,-5.53,z,350,1.4,13.7);
      if(under){
        this.slab(this.tunnel,0,7.52,z,22,1.13);
        for(const s of [-1,1]){
          this.slab(this.tunnel,9.92*s,3.55,z,2.2,7.4);
          this.slab(this.masonry,8.28*s,6.03,z,1.37,1.93);
          if(z<range*.73&&stage>=3){
            put(this.steel,8.69*s,3.33,z,.39,6.68,.25);
            put(this.ribbon,8.42*s,3.25,z-.14,.11,3.66,.13);
            span(this.steel,s*8.49,4.44,z,s*5.91,6.8,z,.48,.36);
            if(n%5===2){
              put(this.steel,8.64*s,1.61,z+1.8,.29,3.2,2.32);
              put(this.ribbon,8.39*s,3.37,z+1.8,.16,.22,2.36);
            }
          }
          span(lamps,5.52*s,6.89,z-3.4,5.52*s,6.89,z+3.4,.135,.19);
          this.slab(scene.line[1],8.57*s,1.49,z,.11,.12);
          if(stage>=4)this.slab(this.ribbon,7.64*s,5.12,z,.092,.082);
          if(stage>3)put(scene.amber,5.5*s,6.78,z,2.5,1.16);
        }
      }
      for(const s of [-1,1]){
        const code=Math.abs(n*73+s*59+route.seed);
        if(!under&&!bridge){
          if(!(s===1&&coast)&&!port)this.slab(this.green,32*s,-4.24,z,48,8.08);
          if(alps){
            if(s===-1||code%5===1)put(this.stone,s*(17.9+code%3),.76,z,4.81,3.7+code%6,6.6,code);
            if(s===-1)put(this.stone,s*29,5,z-4,12,11+code%13,15,code*.8);
          }else if(!coast&&!dubai)this.slab(this.masonry,s*12,-.15,z,6.9,.48);
          if(z<range*.83){
            if(alps){
              for(let j=0;j<(stage>=4?2:1);j++){
                const nearRock=s===-1||code%5===1;
                if(nearRock&&j>0)continue;
                const root=nearRock?10.47+(code%4)*.22:10.89+((code+16*j)%11)*.77;
                const f=.69+((code+11*j)%10)*.064;
                put(this.trees[0],s*root,-.19,z+3.4*j,f*.97,f,f*.97,(n+2*j)*.8);
                if(!nearRock&&stage>=4)put(this.trees[0],s*(24+code%12),-.18,z+2.3*j,f*1.32,f*1.33,f*1.32,code*.42);
              }
            }else if((coast||la||dubai||port)&&n%2===0&&(!coast||s<0||n%4===0)){
              const f=.91+(code%8)*.052;
              put(this.trees[1],s*10.91,-.34,z,f,f,f*.95,code*.52);
              if(day&&s===1)put(this.dark,s*6.68,.024,z-1.1,4.48,1,1.19,.18,pitch);
            }else if(city&&code%3===1)put(this.trees[2],11.26*s,0,z,.78,.94,.78,code*.11);
          }
        }
        // Concrete parapet, expansion joints, continuous handrail and studs.
        const y=alps?.61:bridge?.73:.68;
        if(!alps||under)span(scene.rail,s*8,.32,z-4,s*8,.32,z+4,.55,.72);
        else span(this.steel,s*8,.51,z-4,s*8,.51,z+4,.14,.27);
        span(bridge?this.cable:this.steel,s*7.95,y+.17,z-4,s*7.95,y+.17,z+4,.121);
        if(z<detailRange)for(const dz of [-4,0])put(this.steel,s*8,(y+.18)*.5,z+dz,.112,y+.2,.113,yaw);
        if((city&&p.night)||under)span(scene.line[s>0?1:0],s*7.712,.58,z-4,s*7.712,.58,z+4,.051);
        if(z<detailRange)put(alps&&n%2===0?scene.line[2]:lamps,s*7.706,y,z-.42,.112,.13,.32,yaw);
        if(bridge&&stage>=3&&z<range*.78){
          put(this.steel,s*8.18,.96,z,.17,1.96,.17);
          this.slab(this.cable,s*8.18,1.63,z,.08,.08);
          if(n%2===1)put(this.ribbon,s*8.16,1.94,z,.22,.2,.27);
        }
        if(!under&&at!=='gallery'&&n%3===0&&(!alps||n%9===0)){
          const pole=s*8.48;
          put(this.steel,pole,3.92,z,.137,7.88,.137);
          span(this.steel,pole,7.66,z,s*6.52,8.24,z,.096);
          put(lamps,s*6.318,8.216,z,1.25,.138,.389,yaw);
          if(p.night&&stage>=4)put(scene.amber,s*6.405,8.173,z-.22,3.55,2.12);
          if(p.wet&&stage>=5)put(scene.shaft,s*6.405,4.14,z,1.17,1.25);
        }
      }
      if(!at&&n%24===5){
        for(const s of [-1,1])put(this.steel,s*8.61,3.91,z,.29,7.82,.29);
        put(this.steel,0,7.69,z,17.5,.29,.41);
        put(this.board,-.72,6.51,z-.31,9.19,2.29);
      }
      if(port&&!under&&n%6===2){
        put(this.arch,18,8.21,z,1.68,16.5,2.15);
        put(this.arch,23,16.11,z,21.62,1.35,1.75);
        span(this.cable,14,16.51,z,18,21.12,z,.21);
        span(this.cable,18,21.12,z,32,16.56,z,.21);
      }
    }
    // Vary frontage depth and height instead of repeating a row of identical
    // blocks. Leave sight lines to the water and to the skyline between spans.
    if(!alps)for(let n=Math.floor(d/19)-1;n<Math.floor((d+range)/19)+1;n++){
      const z=n*19-d,yaw=path.yaw(z);
      const at=landmarkAt(route,n*19);
      if(at==='tunnel'||at==='bridge')continue;
      for(const s of [-1,1]){
        const code=Math.abs(n*37+s*59+route.seed),i=code%6;
        if(coast&&s>0){
          if(n%3===0){
            const x=23+code%43;
            put(this.boat,x,-4.42,z,5.3,1.8,13.8,code);
            put(this.cable,x,1.18,z,.125,11,.125);
          }
          continue;
        }
        if(port&&s>0||!city&&code%5===0)continue;
        const depth=13+(code%4)*1.36;
        const x=s*(city?14.18:coast?17.33:21.5+(code%5)*1.36);
        const H=city?22+(code*13)%44:coast?8+code%17:la?11+code%27:dubai?31+code%52:9+code%11;
        const wall=x+s*6.26;
        put(scene.towers[i],wall,H*.5,z,12.4,H,depth,yaw);
        if(stage>=3){
          put(this.masonry,wall,H+.243,z,12.6,.72,depth+.13,yaw);
          put(this.steel,wall-s*2.15,H+.94,z+1.66,4.83,2.88,5.5,yaw);
          if(code%3!==2)put(scene.towers[(i+3)%6],wall+s*17.21,H*.63,z+6,16.5,H*1.31,16.3,yaw);
          if(dubai&&code%3!==1){
            put(this.spire,wall,H+7.1,z,8.21,16.5,8.21,yaw);
            put(this.cable,wall,H+19,z,.37,18,.37);
          }
          if(city&&code%2&&z<detailRange)for(let j=1;j<5;j++)put(this.masonry,x-s*.42,j*3.84,z,1.27,.24,depth,yaw);
          if((city||la||dubai)&&z<detailRange){
            put(this.steel,x-s*1.2,4.08,z,2.84,.318,depth-.66,yaw);
            for(const off of [-4.6,4.6])put(this.masonry,x-s*1.81,2.12,z+off,.344,4.13,.4);
          }
        }
        if(city||(!coast&&code%3===1)){
          const width=tokyo?2.35:2.12,h=tokyo?10.15:6.44;
          put(scene.signs[i],x-s*1.3,5.36+h*.5,z-3.77,width,h,1,-s*.43);
          if(tokyo&&stage>=4&&z<detailRange&&code%3)put(scene.signs[(i+2)%6],x-s*.93,6.24,z+5.97,1.81,5.36,1,-s*.26);
        }
      }
    }
    for(const {type:kind,start,finish} of spans){
      const entry=start-d,exit=finish-d;
      if(kind==='bridge'){
        const a=entry+30,b=exit-30;
        for(const z of [a,b]){
          if(z< -60||z>range+40)continue;
          for(const s of [-1,1]){
            put(this.arch,9.36*s,14.2,z,2.09,29.82,3.41);
            put(this.masonry,9.36*s,1.34,z,2.47,3.65,3.91);
            for(const h of [12.43,20.25,26.91])span(this.arch,s*8.9,h-2,z,0,h+1,z,.62,.78);
            if(p.night)put(scene.red,9.36*s,29.21,z,1.85,1.85);
            if(stage>=3){
              put(this.ribbon,8.25*s,6.9,z-1.77,.18,11.64,.17);
              if(p.night)put(scene.blue,8.48*s,7.1,z-1.99,1.56,6.81);
            }
            for(let k=1;k<=6;k+=stage===2?2:1)for(const dir of [-1,1]){
              const t=z+dir*(k*6.31+2.7);
              if(t< -10||t>range)continue;
              put(this.masonry,8.117*s,.59,t,.838,1.16,.936);
              span(this.cable,9.36*s,28-k*.864,z,8.04*s,.68,t,.142);
            }
          }
          for(const h of [12.43,20.25,26.91])put(this.arch,0,h,z,18.72,1.56,2.16);
        }
      }else if(kind==='gallery'){
        for(let z=entry;z<exit;z+=8){
          if(z< -14||z>range)continue;
          const k=Math.round((z-entry)/8),lean=k%2?.95:-.95;
          for(const s of [-1,1]){
            span(this.arch,9.05*s,0,z,6.97*s,8.35,z+lean,.54,.6);
            span(this.steel,s*6.97,8.28,z+lean,0,9.35,z+lean,.46,.49);
            if(stage>=3){
              span(this.ribbon,s*6.71,8.13,z+lean-.27,0,9.1,z+lean-.27,.093);
              this.slab(this.steel,s*6.75,8.44,z+4,.26,.29);
              this.slab(this.masonry,s*3.12,9.16,z+4,1.6,.21);
            }
          }
        }
      }else if(kind==='viaduct'||kind==='flyover'){
        for(let k=0;k<3;k++){
          const z=entry+8+k*28;
          if(z< -15||z>range)continue;
          if(k===0&&city&&stage>=3){
            const centre=((g.time*17+start*.36)%126)-63;
            for(let j=-2;j<=2;j++){
              const off=centre+j*10.1;
              if(Math.abs(off)<35)put(this.transit,off,10.92,z+off*.14,9.76,2.65,3.5,.14);
            }
          }
          for(const s of [-1,1])put(this.masonry,10.32*s,4.24,z,2.1,8.68,3.4);
          put(this.masonry,0,8.69,z,50,1.58,10,.14);
          put(this.steel,0,7.86,z,50,.49,7.9,.14);
          for(const s of [-1,1])put(lamps,4*s,7.51,z,5.9,.094,.24,.14);
          if(stage>=3)for(const s of [-1,1]){
            put(this.steel,0,9.8,z+3.99*s,46,.82,.25,.14);
            put(this.ribbon,0,9.92,z+4.13*s,46,.073,.12,.14);
          }
        }
      }else{
        for(const z of [entry,exit]){
          if(z< -11||z>range)continue;
          this.slab(this.masonry,0,8,z,26,2.9,3.21);
          const face=z+(z===entry?-1.75:1.75);
          for(const s of [-1,1]){
            this.slab(this.masonry,10.347*s,3.78,z,3.31,7.68,3.39);
            put(this.ribbon,8.83*s,3.31,face,.185,6.44,.2);
            span(this.ribbon,8.76*s,5.17,face,7.21*s,6.49,face,.18);
            if(alps)put(this.stone,18.86*s,3.2,z+1,8.5,8.44,11,s*.36);
          }
          put(this.ribbon,0,6.44,face,14.6,.17,.18);
          for(const x of [-5.4,-1.8,1.8,5.4]){
            put(this.steel,x,7.62,face,2.61,1.13,.36);
            for(const s of [-1,1]){
              const lamp=x<0?scene.line[1]:this.ribbon;
              span(lamp,x+s*.35,7.83,face-.248,x+(x>0?0:-s*.35),7.31,face-.248,.1);
            }
          }
        }
      }
    }
  }
}
