import {pad,vehicle,rasterCar} from './race-model.js?v=53';
import {limit,randomSource,bend,roadRot,rise,landmarkAt} from './sim.js?v=53r1';
import {paletteFor} from './map-palette.js?v=53';
import {plans} from './coachwork.js?v=53';
import {getCar} from './car-catalog.js?v=53';

export const neon=['#24dcff','#fb3679','#ffad43','#63a5ff','#b37bff','#2bf5cc'];
export function haze(c,x,y,rx,ry,col,a=1){
  c.save();c.translate(x,y);c.scale(rx,ry);c.globalAlpha*=a;
  const f=c.createRadialGradient(0,0,0,0,0,1);f.addColorStop(0,col);f.addColorStop(1,col+'00');
  c.fillStyle=f;c.fillRect(-1,-1,2,2);c.restore();
}
export function glassTower(i,palette=paletteFor('neon')){
  const r=randomSource(17+i*13),tile=pad(256,768),c=tile.getContext('2d');
  const co=palette.neon[i%palette.neon.length],cols=6+i%4;
  const wall=c.createLinearGradient(0,0,256,700);
  wall.addColorStop(0,palette.wall[0]);wall.addColorStop(.81,palette.wall[1]);wall.addColorStop(1,palette.wall[2]);
  c.fillStyle=wall;c.fillRect(0,0,256,768);
  for(let y=12;y<662;y+=19){
    c.fillStyle='#070d25';c.fillRect(0,y,256,14);
    const row=r();
    for(let j=0;j<cols;j++){
      const x=j*256/cols;
      if(r()<.36||row<.16)continue;
      c.globalAlpha=r()*.69+.17;
      c.fillStyle=r()<.25?'#f8cd97':r()<.4?co:'#819bd4';
      c.fillRect(x+3,y+1,256/cols-6,11);
      c.fillStyle='#19224c';c.fillRect(x+8,y+1,1,11);
    }
    c.globalAlpha=1;
  }
  const glow=(x,y,w,h,color)=>{
    c.fillStyle=color;c.shadowBlur=14;c.shadowColor=color;c.fillRect(x,y,w,h);c.shadowBlur=0
  };
  for(let x=0;x<256;x+=64){c.fillStyle='#0a1124';c.fillRect(x,0,4,768)}
  glow(4,8,248,3,co);glow(10,9,2,622,co);
  if(i%2)for(let y=50;y<613;y+=77)glow(0,y,250,3,co);
  glow(0,660,256,6,co);glow(0,704,256,4,co);
  c.fillStyle='#101023';c.fillRect(0,668,256,34);
  c.font='900 28px sans-serif';c.textAlign='center';
  c.fillStyle=co;c.shadowBlur=12;c.shadowColor=co;
  c.fillText(palette.key==='neon'?['A R C A D E','M O T E L','S O L A R','K A I  27','M I R A I','O P E N'][i%6]:palette.labels[i%6].split('').join(' '),128,695);
  c.shadowBlur=0;
  for(let x=0;x<256;x+=32){c.fillStyle=x%64?co:'#5778ab';c.globalAlpha=.72;c.fillRect(x+2,711,28,38);c.fillStyle='#070e21';c.fillRect(x,723,32,2)}
  c.globalAlpha=1;
  for(let x=10;x<256;x+=72)glow(x,753,54,3,'#fff1bb');
  return tile;
}
export function signTile(i,palette=paletteFor('neon')){
  const t=pad(112,384),p=t.getContext('2d'),hue=palette.neon[i%6];
  p.fillStyle=palette.wall[1];p.fillRect(0,0,112,384);p.strokeStyle=p.shadowColor=p.fillStyle=hue;p.shadowBlur=16;p.lineWidth=6;
  p.strokeRect(7,7,98,370);
  p.font='italic 900 73px sans-serif';p.textAlign='center';
  const word=palette.labels[i%6];
  for(let j=0;j<word.length;j++)p.fillText(word[j],56,(j+.5)*340/word.length+46);
  return t;
}
export function bitumen(){
  const t=pad(512,512),n=pad(512,512),p=t.getContext('2d'),ctx=n.getContext('2d'),r=randomSource(5427);
  const q=p.createImageData(512,512),normal=ctx.createImageData(512,512);
  for(let i=0;i<512*512;i++){
    let v=r()**2*47+12;
    q.data.set([v*.69,v*.81,v+11,255],4*i);
    normal.data.set([87+r()*83,93+r()*70,251,255],4*i);
  }
  p.putImageData(q,0,0);ctx.putImageData(normal,0,0);
  for(let i=0;i<70;i++){
    p.strokeStyle='rgba(3,5,11,.72)';p.lineWidth=.5+r()*1.8;p.beginPath();
    let x=r()*512,y=r()*512;p.moveTo(x,y);
    for(let m=0;m<11;m++){x+=r()*12-8;y+=r()*8;p.lineTo(x,y)}
    p.stroke()
  }
  for(let i=0;i<55;i++)haze(p,r()*512,r()*512,4+r()*25,16+r()*55,'#090e19',.67);
  return {map:t,normal:n};
}
export function panorama(palette=paletteFor('neon')){
  const bg=pad(1920,540),p=bg.getContext('2d'),r=randomSource(721);
  const sky=p.createLinearGradient(0,0,0,540);
  sky.addColorStop(0,palette.sky[0]);sky.addColorStop(.6,palette.sky[1]);sky.addColorStop(1,palette.sky[2]);
  p.fillStyle=sky;p.fillRect(0,0,1920,540);
  if(['mountain','desert','polar'].includes(palette.landscape)){
    // Distinct silhouettes on the horizon: jagged alpine ridges, stepped mesas, ice cliffs.
    for(let b=0;b<3;b++){
      p.beginPath();p.moveTo(-20,540);
      for(let x=-30;x<1990;){
        const span=90+r()*190,base=210+b*67,peak=base-r()*(palette.landscape==='desert'?65:148);
        p.lineTo(x,base+20);p.lineTo(x+span*.23,peak);
        if(palette.landscape==='desert'){p.lineTo(x+span*.64,peak+4);p.lineTo(x+span*.76,base)}
        else{p.lineTo(x+span*.48,peak+35+r()*90);p.lineTo(x+span*.74,peak+8+r()*45)}
        x+=span;
      }
      p.lineTo(1950,540);p.closePath();p.fillStyle=palette.bands[b];p.fill();
    }
  }
  for(let band=0;band<3;band++){
    for(let x=-15;x<1920;){
      const w=8+Math.floor(r()*50),y=Math.floor(540-(435-r()*215-band*58)*Math.min(1.35,palette.height));
      p.fillStyle=palette.bands[band];p.fillRect(x,y,w,550);
      if(r()>.45){p.fillRect(x+w/2,y-21,2,21);p.fillStyle='#fc5476';p.fillRect(x+w/2,y-23,2,2)}
      for(let z=y+4;z<540;z+=6){
        p.fillStyle=r()>.8?'#f2a75c88':'#62c9f288';
        for(let j=3;j<w-1;j+=6)if(r()>.58)p.fillRect(x+j,z,3,2);
      }
      if(r()>.68){p.fillStyle=palette.neon[(r()*6)|0];p.fillRect(x,y,2,540)}
      x+=w+3
    }
  }
  haze(p,960,515,520,225,palette.glow,.48);
  return bg;
}
// Original road sign art, generated once for each renderer. Amber/black
// chevrons mark sharper bends without external assets or text pop-ups.
export function curveChevron(direction){
  const c=pad(144,80),p=c.getContext('2d');
  p.fillStyle='#10151ddf';p.fillRect(0,0,144,80);
  p.fillStyle='#f3c34e';p.fillRect(5,5,134,70);
  p.save();p.translate(72,40);p.scale(direction<0?-1:1,1);
  p.fillStyle='#141a22';p.beginPath();p.moveTo(-29,-25);p.lineTo(-5,-25);p.lineTo(26,0);p.lineTo(-5,25);p.lineTo(-29,25);p.lineTo(2,0);p.closePath();p.fill();p.restore();
  return c;
}
const smooth=x=>{x=limit(x,0,1);return x*x*(3-2*x)};
export function cameraSpec(race,w,h,show){
  const ratio=w/h,narrow=ratio<.84;
  const plan=plans[race.carId]||{L:2.2,H:1.33};
  const calm=Boolean(race.cameraCalm),lite=Boolean(race.cameraLite);
  const speed=smooth(((race.cameraSpeed??race.speed)||0)/75),boost=limit(race.cameraBoost||0,0,1);
  const m=race.motion,sideways=calm?0:Math.abs(race.slip||0),braking=calm?0:m?.liftOff||0;
  const impulse=calm?0:Math.sin(Math.PI*limit((m?.launch||0)/.36,0,1));
  const impact=calm?0:(m?.shock||0)*Math.pow(limit((race.impact||0)/.9,0,1),2);
  const recoil=Math.sin((race.impact||0)*31)*impact;
  // Widen and move the lens together, keeping the bumper in frame. Slide
  // toward the outside of the turn so the exit stays visible in a drift.
  const lens=1.127-(calm?.068:.158)*speed-(calm?.043:.146)*boost-.024*impulse;
  let f=narrow?Math.min(w*1.24,h*.78)*lens/1.127:h*lens;
  const tall=Math.max(0,plan.H-1.36);
  let lift=narrow?2.57:1.72+tall*.76+.13*speed+.18*sideways+.045*recoil;
  let back=plan.L+(narrow?5.21:3.98+tall*.58+.11*speed+.18*sideways+.12*impulse-.24*braking+.11*recoil);
  const offset=show?(narrow?.23:1.05):0;
  let ox=(race.cameraX??race.x??0)*(narrow?.985:.925)+offset;
  if(!calm)ox+=((m?.swing||0)+recoil*(race.impactSide||1)*.093)*(narrow?.36:1);
  let hy=h*(narrow?.41:.367+.027*speed+.047*boost+.012*braking);
  let yaw=calm||lite?0:limit(race.cameraYaw||0,-.105,.105);
  let roll=calm||lite?0:limit((race.cameraRoll||0)+recoil*(race.impactSide||1)*.022,-.095,.095);
  let pitch=calm||lite?0:limit((race.cameraPitch||0)+.012*recoil,-.035,.035);
  const turn=limit(-(race.vel||0)*.010+(race.driftYaw||0)-(race.slip||0)*.046,-.62,.62);
  let introSweep=0;
  // A low quarter-rear view sweeps gently toward the normal camera. Blend
  // to exactly the normal pose by the real race start (no phantom movement).
  if(!show&&!calm&&Number.isFinite(race.introProgress)&&race.introProgress<1){
    const p=limit(race.introProgress,0,1),strength=1-smooth(p);
    const side=race.playerNumber===2?-1:1;
    introSweep=side*(narrow?1.25:2.25)*strength*Math.cos(p*Math.PI*1.35);
    const closeBack=plan.L+(narrow?3.4:2.75);
    back=back+(closeBack-back)*strength;lift=lift+((narrow?1.72:1.12)-lift)*strength;
    ox=ox+(race.x-ox)*strength+introSweep;
    f*=1-.04*strength;hy+=h*.035*strength;
    if(!lite){yaw+=Math.atan2(introSweep,Math.max(1,back))*.86;roll+=side*.045*strength;pitch-=.025*strength;}
    else ox-=introSweep*.40;
  }
  return {f,back,lift,ox,hy,turn,yaw,roll,pitch,poseTurn:limit(turn-introSweep*.18,-.62,.62),introSweep};
}
// Point projection shared by the real WebGL camera, overhead player tags,
// effects anchors and testable screen-space calculations. Camera rotation
// is YXZ, so apply its inverse Y, X, then Z to a point relative to camera.
export function projectRacePoint(spec,w,x,y,z){
  const dx=x-spec.ox,dy=y-spec.lift,dz=-(spec.back+z);
  const cy=Math.cos(spec.yaw||0),sy=Math.sin(spec.yaw||0);
  const ax=dx*cy-dz*sy,az=dx*sy+dz*cy;
  const cp=Math.cos(spec.pitch||0),sp=Math.sin(spec.pitch||0);
  const ay=dy*cp+az*sp,bz=-dy*sp+az*cp;
  const cr=Math.cos(spec.roll||0),sr=Math.sin(spec.roll||0);
  const bx=ax*cr+ay*sr,by=-ax*sr+ay*cr;
  const k=spec.f/Math.max(.12,-bz);
  return {x:w*.5+bx*k,y:spec.hy-by*k,k};
}

// Both renderers trace the actual path of each rear tyre. Break the strip
// when two consecutive samples belong to different slides.
export function tyreTracks(g,back,draw){
  const marks=g.skids;
  if(!marks?.length)return;
  const plan=plans[g.carId],width=(plan?.W||.88)*.81,axle=plan?.R||1.25;
  for(const side of [-1,1]){
    let x,z,t;
    const lateral=side*width;
    for(let i=marks.length-1;i>=0;i--){
      const m=marks[i],cs=Math.cos(m.yaw),sn=Math.sin(m.yaw);
      const bx=m.x+cs*lateral+sn*axle,bz=m.d-g.d+sn*lateral-cs*axle;
      if(bz< -back+.28)break;
      if(t!==undefined&&t-m.time<.06&&z>bz+.01)draw(bx,bz,x,z);
      x=bx;z=bz;t=m.time;
    }
  }
}

const carRoof={classic:1.35,hatch:1.63,rally:1.62,muscle:1.39,suv:2.02,pickup:1.76,roadster:1.33,touring:1.43,wedge:1.29,retro:1.50,hyper:1.50,prototype:1.50};
const validNumber=n=>n===1||n===2;
export function playerMarkers(race,w,h,ui=1){
  // Both renderers use exactly this camera and the same absolute peer distance.
  // Never label ordinary traffic or solo races.
  if(!validNumber(race.playerNumber)||!Number.isFinite(race.d)||!Number.isFinite(race.x)||w<=0||h<=0)return [];
  const spec=cameraSpec(race,w,h,false),{back}=spec,tags=[];
  const width=34*ui,height=22*ui,pad=4*ui;
  if(w<width+pad*2||h<height+pad*2)return tags;
  function project(x,z,y){
    return projectRacePoint(spec,w,bend(race.d,z,race.route)+x,y+rise(race.d,z,race.route),z);
  }
  function mark(x,z,number,friend,roof){
    if(z<=Math.max(-5,-back+2.9)||z>=159||!Number.isFinite(x)||!Number.isFinite(z))return;
    const a=project(x,z,roof);
    // Off-screen cars have no floating label; clip partially visible labels.
    const halfCar=1.12*a.k;
    if(a.x< -halfCar||a.x>w+halfCar||a.y<0||a.y>h)return;
    const anchorX=limit(a.x,2*ui,w-2*ui);
    const cx=limit(anchorX,pad+width*.5,w-pad-width*.5);
    const cy=limit(a.y-height-7*ui,pad,h-pad-height);
    const ground=project(x,z-1.35,.055),rx=Math.min(w*.17,Math.max(3*ui,ground.k*1.02));
    tags.push({number,friend,x:cx-width*.5,y:cy,width,height,
      anchorX,anchorY:a.y,groundX:ground.x,groundY:ground.y,
      haloRx:rx,haloRy:Math.max(2*ui,rx*.17),ui});
  }
  mark(race.x,0,race.playerNumber,false,plans[race.carId]?.H||carRoof[getCar(race.carId).kind]||1.35);
  const peer=race.peer;
  if(peer&&Number.isFinite(peer.d)&&Number.isFinite(peer.x)){
    const n=validNumber(peer.playerNumber)&&peer.playerNumber!==race.playerNumber?peer.playerNumber:3-race.playerNumber;
    mark(peer.x,peer.d-race.d,n,true,plans[peer.vehicle?.carId||peer.carId]?.H||1.49);
  }
  const a=tags.find(t=>!t.friend),b=tags.find(t=>t.friend);
  function overlap(a,b){return a.x<b.x+b.width+3*ui&&a.x+a.width+3*ui>b.x&&a.y<b.y+b.height+3*ui&&a.y+a.height+3*ui>b.y}
  if(a&&b&&overlap(a,b)){
    b.y=limit(a.y-height-6*ui,pad,h-pad-height);
    if(overlap(a,b)){
      const left=a.x-width-6*ui,right=a.x+a.width+6*ui;
      b.x=limit(b.anchorX<a.anchorX?left:right,pad,w-pad-width);
      if(overlap(a,b))b.y=limit(a.y+height+6*ui,pad,h-pad-height);
    }
  }
  return tags;
}
function drawPlayerMarkers(c,g,w,h){
  const ui=limit(w/(c.canvas.clientWidth||w),.62,2.3),tags=playerMarkers(g,w,h,ui);
  if(!tags.length)return;
  c.save();
  // Subtle ground halo only for the friend, aligned to the rear wheel footprint.
  for(const a of tags)if(a.friend&&a.groundY>=0&&a.groundY<h&&a.groundX>=-a.haloRx&&a.groundX<=w+a.haloRx){
    c.globalAlpha=.78;c.lineWidth=Math.max(1,1.55*ui);c.strokeStyle='#7bf4ff';
    c.shadowColor='#36dfff';c.shadowBlur=5*ui;
    const x=a.groundX,y=a.groundY,rx=a.haloRx,ry=a.haloRy;
    // Two short arcs mark the back corners, rather than a giant ring.
    c.beginPath();c.ellipse(x,y,rx,ry,0,.10,.95);c.stroke();
    c.beginPath();c.ellipse(x,y,rx,ry,0,Math.PI-.95,Math.PI-.10);c.stroke();
    c.shadowBlur=0;
  }
  for(const a of tags){
    const x=a.x,y=a.y,r=5*ui,bottom=y+a.height,mid=x+a.width*.5;
    c.globalAlpha=.96;c.lineWidth=Math.max(1,1.3*ui);
    c.strokeStyle=a.friend?'#77f1ff':'#eef4ff';
    // Connect a displaced/overlapping label to its actual roof.
    c.beginPath();c.moveTo(mid,bottom);c.lineTo(a.anchorX,a.anchorY);c.stroke();
    c.fillStyle='rgba(6,15,28,.92)';
    c.beginPath();c.moveTo(x+r,y);c.lineTo(x+a.width-r,y);
    c.quadraticCurveTo(x+a.width,y,x+a.width,y+r);
    c.lineTo(x+a.width,bottom-r);c.quadraticCurveTo(x+a.width,bottom,x+a.width-r,bottom);
    c.lineTo(x+r,bottom);c.quadraticCurveTo(x,bottom,x,bottom-r);
    c.lineTo(x,y+r);c.quadraticCurveTo(x,y,x+r,y);c.closePath();c.fill();c.stroke();
    c.fillStyle=a.friend?'#aaf9ff':'#fff';c.textAlign='center';c.textBaseline='middle';
    c.font='800 '+Math.round(13*ui)+'px system-ui, sans-serif';
    c.fillText('P'+a.number,mid,y+a.height*.5);
  }
  c.restore();
}

// Shared screen-space rainfall, tyre spray, impact flash and pursuit strobes.
export class Weather{
  constructor(canvas){
    this.c=canvas.getContext('2d');const r=randomSource(3967);
    this.rain=Array.from({length:410},()=>[r(),r(),.25+.75*r()]);
    this.t=0;
    this.patrol=null;
    // Soft light glows used to construct radial CanvasGradient objects and
    // redraw their squares for every particle every frame. Rasterize each hue
    // once; drawImage scales and blends the exact same gradient cheaply.
    this.glows=new Map();
    for(const col of ['#d2deed','#00afff','#ff0439','#008aff','#ff1143','#037bff','#deefff','#ff0832','#116eff','#1adfff','#e4ecf5','#f3fbff']){
      const image=pad(96,96);haze(image.getContext('2d'),48,48,48,48,col);this.glows.set(col,image);
    }
    // Irregular, reusable puffs give the spray a broken edge without
    // allocating particles, canvas gradients or noise textures mid-race.
    this.puffs=Array.from({length:3},(_,index)=>{
      const tile=pad(96,96),ctx=tile.getContext('2d');
      const color=['#d2deed','#e4ecf5','#f3fbff'][index];
      haze(ctx,48,48,47,45,color,.52);
      for(let j=0;j<16;j++){
        const size=9+r()*18;
        haze(ctx,22+r()*52,23+r()*50,size,size*.93,color,.14+r()*.14);
      }
      return tile;
    });
    this.edge=null;this.width=0;this.height=0;
  }
  preparePatrol(){
    if(this.patrol)return;
    const police=vehicle(6);
    try{this.patrol=rasterCar(police,Math.PI,false)}
    finally{for(const {geo} of police)geo.dispose()}
  }
  resize(width,height){
    if(width<2||height<2)return;
    const c=this.c,canvas=c.canvas;
    if(canvas.width!==width)canvas.width=width;
    if(canvas.height!==height)canvas.height=height;
    if(this.width===width&&this.height===height)return;
    this.width=width;this.height=height;
    const edge=c.createRadialGradient(width*.5,height*.52,height*.16,width*.5,height*.52,Math.hypot(width,height)*.61);
    edge.addColorStop(0,'#02124300');edge.addColorStop(1,'#0109237a');this.edge=edge;
    // The mirror sprite must already exist before a patrol closes in.
    if(height>width*.75)this.preparePatrol();
  }
  glow(c,x,y,rx,ry,col,a=1){
    const image=this.glows.get(col);
    if(!image||rx<=0||ry<=0)return;
    c.save();c.globalAlpha*=a;c.drawImage(image,x-rx,y-ry,rx*2,ry*2);c.restore();
  }
  draw(g,dt,stage,small=false,reduced=false){
    const c=this.c,w=c.canvas.width,h=c.canvas.height;
    if(this.width!==w||this.height!==h)this.resize(w,h);
    c.clearRect(0,0,w,h);this.t+=dt;const t=this.t;
    if(stage>=6){
      c.fillStyle=g.condition==='day'?'#fff9ec02':'#06154807';c.fillRect(0,0,w,h);
      c.fillStyle=this.edge;c.fillRect(0,0,w,h)
    }
    const tunnel=landmarkAt(g.route,g.d)==='tunnel',snow=g.route.location==='polar'||(g.route.location==='alps'&&g.condition==='rain');
    const count=(g.condition!=='rain'&&!snow)||tunnel?0:reduced?38:small?87:193;
    c.lineWidth=Math.max(.7,w/1500);
    for(let layer=0;layer<2;layer++){
      c.strokeStyle=layer?'rgba(190,216,255,.22)':'rgba(141,194,243,.16)';
      c.beginPath();
      for(let i=layer;i<count;i+=2){
        const a=this.rain[i],d=a[2],x=((a[0]+4-(t*d*.045)%1)%1)*w,y=((a[1]+t*(1.48+d*1.8))%1)*h;
        let l=(.007+.023*d)*h;
        if(snow){
          const sy=((a[1]+t*(.13+d*.36+g.speed*.006))%1)*h;
          c.moveTo(x,sy);c.lineTo(x+Math.max(.7,w*.00055*d),sy+Math.max(.7,w*.0012*d));
        }else{c.moveTo(x,y);c.lineTo(x+(x-w/2)*g.speed*.00063*d-l*.22,y+l);}
      }
      c.stroke();
    }
    const spray=!tunnel&&(g.condition==='rain'||snow)?limit((g.speed-11)/57,0,.54):0;
    const slip=Math.abs(g.slip||0),scrub=g.motion?.scrub||0;
    const trouble=g.crashes>=2||g.damage>35;
    if(!reduced&&(spray>0||slip>.12||scrub>.16||trouble)){
      const spec=cameraSpec(g,w,h,false),plan=plans[g.carId];
      const width=(plan?.W||.88)*.82,axle=plan?.R||1.27;
      const cs=Math.cos(spec.turn),sn=Math.sin(spec.turn);
      const strength=Math.max(spray,slip*.97);
      for(const side of [-1,1]){
        const x=(g.x||0)+side*width*cs+axle*sn,z=side*width*sn-axle*cs;
        const tyre=projectRacePoint(spec,w,x,.09,z);
        const power=Math.max(strength,side*g.x>0?scrub*.68:0);
        const count=small?5:stage>=5?11:8;
        if(power>.04){
          const smoke=slip>.17||scrub>.2;
          const puff=this.puffs[snow?2:smoke?1:0];
          const opacity=Math.min(1,power*(smoke?.83:.35)*(small?1.5:1));
          c.save();
          for(let j=0;j<count;j++){
            const sample=this.rain[(j+1)*3+(side+1)];
            // Integrate by distance, so changing speed doesn't move every
            // existing particle to a different phase of its life at once.
            const q=(t*.91+(g.d||0)*.016+j/count+sample[2]*.13)%1;
            const dx=side*(.045+q*(.15+sample[0]*.66))-(g.vel||0)*q*.078;
            const y=.065+q*(.24+sample[1]*(smoke?.84:.37))-q*q*.16;
            const tail=projectRacePoint(spec,w,x+dx,y,z-q*(1.22+sample[2]*1.27));
            const rx=tail.k*(.13+q*(.6+sample[1]*.33)),ry=rx*(smoke?.78:.56);
            c.globalAlpha=opacity*(1-q*q)*Math.min(1,q*9);
            c.drawImage(puff,tail.x-rx,tail.y-ry,2*rx,2*ry);
          }
          c.restore();
        }
        if(trouble&&side===-(g.impactSide||1)){
          const anchor=projectRacePoint(spec,w,x,(plan?.H||1.32)*.8,.54);
          for(let j=0;j<5;j++){
            const q=(t*1.21+j*.2)%1;
            this.glow(c,anchor.x+side*q*h*.13,anchor.y-q*h*.142,h*(.025+q*.074),h*(.04+q*.07),'#d2deed',.29*(1-q));
          }
        }
        if(side*g.x>0&&scrub>.12){
          c.save();c.globalAlpha=scrub;c.beginPath();c.strokeStyle='#ffbb49';c.lineWidth=Math.max(1,w/770);
          for(let j=0;j<9;j++){
            const a=this.rain[48+j],q=(t*4.4+a[1])%1;
            const sx=tyre.x+side*h*(.054+q*a[2]*.135),sy=tyre.y+h*q*(.24-a[0]*.28);
            c.moveTo(sx,sy);c.lineTo(sx+side*h*.027,sy+h*.025);
          }
          c.stroke();c.restore();
        }
      }
    }
    if((g.boost||g.cameraBoost>.18)&&!reduced){
      c.save();c.globalAlpha=limit((g.cameraBoost??1)*1.42,0,1);
      c.strokeStyle='#a3eeff85';c.beginPath();
      for(let i=0;i<(small?17:31);i++){
        const a=this.rain[i],d=(a[0]+t*(1.65+limit(g.cameraBoost||0,0,1)*.70))%1,dx=(i%2?1:-1)*w,dy=(a[1]-.47)*h*1.7;
        c.moveTo(w/2+dx*(.29+.29*d),h*.46+dy*d);c.lineTo(w/2+dx*(.31+.29*d),h*.46+dy*(d+.07))
      }
      c.stroke();
      this.glow(c,w*.52,h*1.11,w*.68,h*.28,'#00afff',.37);
      c.restore()
    }
    const cop=g.pursued===false?0:limit(1.08-g.gap/58,0,1),flash=reduced?.4:.48+.35*Math.sin(t*8);
    if(cop>0){
      this.glow(c,0,h*.87,w*.39,h*.57,'#ff0439',cop*flash);
      this.glow(c,w,h*.91,w*.45,h*.6,'#008aff',cop*(1-flash));
    }
    if(cop>0&&g.gap<48&&h>w*.75){
      // Only portrait devices use the mirror; prewarmed on resize.
      if(!this.patrol)this.preparePatrol();
      const m=Math.min(w*.4,h*.38),v=m*.287;
      const top=h*.254;
      const mX=w*.5,mY=top+v*.3;
      c.save();c.translate(mX,mY);c.beginPath();
      c.moveTo(-m*.51,-v*.36);c.lineTo(m*.51,-v*.36);c.lineTo(m*.44,v*.66);c.lineTo(-m*.44,v*.66);c.closePath();
      c.strokeStyle='#bacfff88';c.lineWidth=m*.016;c.stroke();c.clip();
      c.fillStyle='#172338';c.fillRect(-m,-v,m*2,2*v);
      c.fillStyle='#434a72';c.fillRect(-m,-v,m*2,v);
      for(const s of [-1,1]){
        c.beginPath();c.moveTo(s*m*.039,0);c.lineTo(s*m*.42,v*.8);c.strokeStyle='#ccd7ed';c.lineWidth=m*.013;c.stroke();
        this.glow(c,s*m*.19,v*.2,m*.37,v*.87,s<0?'#ff1143':'#037bff',s<0?flash:1-flash)
      }
      const pw=m*(.58-g.gap*.0083),xx=(g.getPoliceX()-g.x)*m*.021;
      c.drawImage(this.patrol,xx-pw/2,v*.16-pw*.31,pw,pw*.69);
      for(const s of [-1,1]){
        this.glow(c,xx+pw*.238*s,v*.16+pw*.056,pw*.21,pw*.095,'#deefff',.96);
        this.glow(c,xx+pw*.12*s,v*.16-pw*.153,pw*.25,pw*.115,s<0?'#ff0832':'#116eff',.97)
      }
      c.restore()
    }
    if(g.impact>0&&!reduced){
      const shock=g.motion?.shock||1;
      c.fillStyle='rgba(255,49,42,'+g.impact*.205*shock+')';c.fillRect(0,0,w,h);
      const power=g.impact/.9,age=1-power,side=g.impactSide||1;
      const at=projectRacePoint(cameraSpec(g,w,h,false),w,(g.x||0)-side*.91,.51,.56);
      const cx=at.x,cy=at.y;
      this.glow(c,cx,cy,h*.19,h*.13,'#f3fbff',power*power*shock*.52);
      c.save();c.globalAlpha=power;c.lineWidth=Math.max(1,w/650);c.strokeStyle='#ffcb6b';c.beginPath();
      for(let i=0;i<22;i++){
        const a=this.rain[i],vx=((a[0]-.48)*w*.58-side*w*.16)*shock,vy=-h*(.17+a[1]*.56)*shock;
        const x=cx+vx*age,y=cy+vy*age+age*age*h*.79;
        c.moveTo(x,y);c.lineTo(x-vx*.055,y-vy*.055);
      }
      c.stroke();c.restore();
    }
    if(trouble&&!reduced){
      const pulse=.065+.035*Math.cos(t*5.25);
      this.glow(c,(g.impactSide||1)>0?0:w,h*.52,w*.26,h*.78,'#ff0439',pulse);
    }
    if(g.pulse>0)this.glow(c,w*.5,h*.77,w*.53,h*.43,'#1adfff',g.pulse*.75);
    drawPlayerMarkers(c,g,w,h);
  }
}
export {bend,roadRot};
