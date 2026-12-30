// Purpose-built service bay. Static details share geometry. All materials
// and maps are released with GarageView when leaving the workshop.
import * as T from '../../game2/three.module.js';
import {pad,tex} from './race-model.js?v=40';
import {randomSource} from './sim.js?v=40';

function concrete(seed){
  const r=randomSource(seed),tile=pad(512,512),c=tile.getContext('2d'),a=c.createImageData(512,512);
  const bumps=Float32Array.from({length:4096},()=>r()-.5);
  for(let i=0;i<512*512;i++){
    const x=i&511,y=i>>9,edge=x<2||y<2;
    const grain=12*bumps[(x>>3)+((y>>3)<<6)]+21*(r()-.5)+6*Math.sin(x*.05+y*.12);
    const v=(edge?62:x===2||y===2?163:123)+grain;
    a.data.set([v-5,v+1,v+9,255],4*i);
  }
  c.putImageData(a,0,0);
  for(let i=0;i<230;i++){
    const x=r()*512,y=r()*512;
    c.strokeStyle=i%2?'#1d273429':'#e2e4e610';c.lineWidth=.36+r()*.97;
    c.beginPath();c.moveTo(x,y);c.lineTo(x+2+r()*26,y+8*r());c.stroke();
  }
  return tile;
}

function mural(){
  const board=pad(1024,384),c=board.getContext('2d');
  c.fillStyle='#202832';c.fillRect(0,0,1024,384);
  for(let y=0;y<384;y+=16){
    c.fillStyle='#3f4d56';c.fillRect(0,y,1024,1);
    c.fillStyle='#0d1622';c.fillRect(0,y+1,1024,3);
  }
  const g=c.createLinearGradient(0,0,0,384);
  g.addColorStop(0,'#0c1620ed');g.addColorStop(.28,'#eff8ff0f');g.addColorStop(1,'#09131ad4');
  c.fillStyle=g;c.fillRect(0,0,1024,384);
  c.textAlign='center';c.font='italic 900 104px Arial, sans-serif';c.fillStyle='#ccd4d8';
  c.fillText('NIGHT',428,169);
  c.fillStyle='#ffc645';c.fillText('RUN',692,169);
  c.fillRect(284,184,455,4);
  c.fillStyle='#cee3ec';c.font='bold 24px Arial, sans-serif';c.fillText('M  O  T  O  R  S  P  O  R  T',512,230);
  return board;
}

function toolWall(){
  const board=pad(384,192),c=board.getContext('2d');
  c.fillStyle='#3b4751';c.fillRect(0,0,384,192);c.fillStyle='#1a262d';
  for(let y=4;y<192;y+=10)for(let x=5;x<384;x+=10)c.fillRect(x,y,3,3);
  for(let j=0;j<16;j++){
    const x=22+j*22,d=98-j%8*6;
    c.strokeStyle='#091623';c.lineWidth=8;
    c.beginPath();c.moveTo(x+3,33);c.lineTo(x+3,d+20);c.stroke();
    c.strokeStyle='#aebfc6';c.lineWidth=5;
    c.beginPath();c.moveTo(x,30);c.lineTo(x,d+18);c.stroke();
    c.beginPath();c.arc(x,23,7,-.69,3.83);c.stroke();
    if(j<8){c.beginPath();c.arc(x,d+22,5,0,Math.PI*2);c.stroke()}
    else{c.fillStyle='#e64522';c.fillRect(x-5,d+4,10,38)}
  }
  return board;
}

export function workshop(scene,keep){
  const map=tile=>keep(tex(tile));
  const plane=(w,h,mat,x,y,z,rx=0)=>{
    const m=new T.Mesh(keep(new T.PlaneGeometry(w,h)),keep(mat));m.position.set(x,y,z);m.rotation.x=rx;scene.add(m);
    return m;
  };
  const floor=map(concrete(862));floor.repeat.set(14,14);floor.anisotropy=4;
  plane(44,44,new T.MeshStandardMaterial({map:floor,metalness:.28,roughness:.33,envMapIntensity:.83}),0,-.019,0,-Math.PI/2);
  const wall=map(concrete(299));wall.repeat.set(13,3);
  plane(34,8,new T.MeshStandardMaterial({map:wall,roughness:.82,color:0x59677a}),0,3.94,-4.68);
  plane(6.31,2.51,new T.MeshBasicMaterial({map:map(mural())}),0,1.266,-4.57);
  plane(2.59,1.12,new T.MeshLambertMaterial({map:map(toolWall())}),-5,1.62,-4.5);
  const solids=[],lights=[],tyres=[];
  const box=(x,y,z,w,h,d,col,a=0,lit=false)=>(lit?lights:solids).push([x,y,z,w,h,d,col,a]);
  const white=0xeefaff,steel=0x384452,metal=0x9eabb5,dark=0x161d26,red=0xb12218;
  for(const s of [-1,1]){
    for(const x of [3.27,6.89,9.54]){
      box(x*s,2.55,-4.392,.218,5.15,.346,steel);
      box(x*s,1.61,-4.197,.081,2.78,.054,white,0,true);
      box(x*s,.21,-4.26,.38,.42,.51,0x20252a);
    }
    box(4.87*s,2.41,-4.09,2.9,.13,.51,dark);
    box(4.87*s,2.328,-3.99,2.76,.045,.42,white,0,true);
    box(3.64*s,3.37,-4.02,7.86,.19,.17,dark);
    for(let i=0;i<4;i++){
      const z=-3.59+i*2.27;
      box(3.41*s,3.55,z,7.1,.27,.27,steel);
      box(2.48*s,3.381,z,4.24,.067,.36,white,0,true);
    }
    // Flush floor markings and wheel-stop hardware.
    for(let i=0;i<5;i++)box(s*3.28,-.017,-2+i*1.07,.062,.005,.81,0xeeb441);
    for(const z of [-2.66,2.66])box(s*2.87,-.017,z,.91,.005,.068,0xd4dcda);
    box(8.13*s,1.5,-4.38,2.28,3,.21,0x1c2a39);
    for(let j=0;j<4;j++)box(8.13*s,.39+j*.721,-4.236,2.15,.62,.059,0x284356);
  }
  box(0,2.735,-4.38,6.79,.444,.51,steel);
  box(0,2.592,-4.098,5.86,.062,.061,white,0,true);
  box(0,.12,-4.482,6.42,.133,.089,0xe2ac26);
  // Service bench and drawer cabinets.
  for(let j=0;j<3;j++){
    const x=-6+j*.98;
    box(x,.51,-4,.912,1,.82,red);
    for(let k=0;k<5;k++){
      box(x,.16+k*.17,-3.563,.864,.135,.04,j===1?steel:red);
      box(x,.211+k*.17,-3.522,.72,.028,.044,metal);
    }
  }
  box(-5.036,1.062,-3.991,3.064,.118,1.016,dark);
  box(-5.036,1.128,-3.99,3.064,.024,1.016,metal);
  for(let i=0;i<6;i++){
    const x=-6.22+i*.182;
    box(x,1.29,-3.886,.125,.30,.151,[red,0x245497,0xc9a23d][i%3]);
    box(x,1.467,-3.886,.061,.061,.073,0x212734);
  }
  // Spare tyres on a two-tier rack, one instanced torus for all of them.
  for(const x of [3.81,6.25])for(const z of [-3.57,-4.37])box(x,1.033,z,.064,2.08,.063,steel);
  for(let j=0;j<2;j++){
    const h=.186+j*.931;
    box(5.043,h,-3.969,2.57,.103,.946,red);
    for(let i=0;i<7;i++)tyres.push([4.05+.323*i,h+.439,-3.99]);
    box(5.01,h+.144,-3.566,2.55,.052,.092,metal);
  }
  const o=new T.Object3D();
  const batch=(geometry,material,n)=>{
    const m=keep(new T.InstancedMesh(keep(geometry),keep(material),n));scene.add(m);return m;
  };
  for(const list of [solids,lights]){
    const mat=list===lights?new T.MeshBasicMaterial({toneMapped:false}):new T.MeshLambertMaterial();
    const m=batch(new T.BoxGeometry(),mat,list.length);
    list.forEach(([x,y,z,w,h,d,col,a],i)=>{
      o.position.set(x,y,z);o.scale.set(w,h,d);o.rotation.set(0,0,a);o.updateMatrix();
      m.setMatrixAt(i,o.matrix);m.setColorAt(i,new T.Color(col));
    });
  }
  const m=batch(new T.TorusGeometry(.285,.116,12,28),new T.MeshStandardMaterial({color:0x191d24,roughness:.71}),tyres.length);
  o.scale.set(1,1,1.18);o.rotation.set(0,Math.PI/2,0);
  tyres.forEach(([x,y,z],i)=>{o.position.set(x,y,z);o.updateMatrix();m.setMatrixAt(i,o.matrix)});
  // A baked pool of light and soft contact under the four tyres.
  const glow=pad(192,192),ctx=glow.getContext('2d'),g=ctx.createRadialGradient(96,96,2,96,96,96);
  g.addColorStop(0,'#d7f4ff74');g.addColorStop(.41,'#ecf4ff37');g.addColorStop(1,'#e9f4ff00');ctx.fillStyle=g;ctx.fillRect(0,0,192,192);
  plane(10.11,8.33,new T.MeshBasicMaterial({map:map(glow),transparent:true,blending:T.AdditiveBlending,depthWrite:false}),0,-.014,0,-Math.PI/2);
}
