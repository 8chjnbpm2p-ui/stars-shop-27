import {finishKey,rearLayout} from './coachwork.js?v=53';
import {drawCredit} from './credit.js?v=53';
import {pad,vehicle,rasterCar,visualKey} from './race-model.js?v=53';
import {neon,haze,glassTower,signTile,bitumen,panorama,cameraSpec,tyreTracks,curveChevron} from './city.js?v=53r1';
import {pathAt,limit,curveWarning,landmarkAt} from './sim.js?v=53r1';
import {getCar} from './car-catalog.js?v=53';
import {paletteFor,lighting} from './map-palette.js?v=53';
import {importedMeshReady,importedRearLayout} from './imported-vehicle.js?v=53';

// Perspective fallback for iOS WebViews with WebGL disabled or a lost context.
// The car frames are projected from our actual meshes, not separate artwork.
const angles=[-.56,-.28,-.13,0,.13,.28,.56];
const phaseDistances=[0,.11,.22];
const phaseIndex=d=>Math.floor(Math.max(0,d)/.11)%phaseDistances.length;
// Use the same perspective as rasterCar for the lamp and jet centres.
function projectMount(x,y,z,angle){
  const cs=Math.cos(angle),sn=Math.sin(angle),d=6.55-(z*cs-x*sn),h=2.32-y;
  const f=1.93/(d*.972+h*.233);
  return {x:(x*cs+z*sn)*f,y:.809-.338-(h*.972-d*.233)*f/.69};
}
export class Lite {
  constructor(canvas){
    this.c=canvas.getContext('2d',{alpha:false});
    this.palette=null;this.selectPalette('neon');this.ground=bitumen().map;
    this.mirror=pad(512,256);this.curveSigns=[-1,1].map(curveChevron);
    this.carId=null;this.selectHero('vortex');
    this.frontTraffic=new Map();
    // Build front/rear sprites from the same compact meshes before driving;
    // an oncoming car never has to trigger a raster pass during the race.
    const render=id=>{const mesh=vehicle(id);try{
      const rear=rasterCar(mesh,0,false);
      if(id<5)this.frontTraffic.set(id,rasterCar(mesh,Math.PI,false));
      return rear;
    }finally{for(const {geo} of mesh)geo.dispose()}};
    this.traffic=Array.from({length:5},(_,i)=>render(i));this.patrol=render(6);
    this.lite=true;
  }
  front(type){
    if(!this.frontTraffic.has(type)){const mesh=vehicle(type);try{this.frontTraffic.set(type,rasterCar(mesh,Math.PI,false))}finally{for(const {geo} of mesh)geo.dispose()}}
    return this.frontTraffic.get(type);
  }
  selectHero(id,visuals,allowImported=false){
    const key=getCar(id).id,signature=key+':'+visualKey(visuals)+finishKey(visuals)+':'+Number(allowImported);if(signature===this.heroSignature)return;
    const player=vehicle(key,{...visuals,lite:true,driving:true,allowImported});
    try{this.poses=angles.map(a=>{const base=rasterCar(player,a);return a===0?[base,base,base]:[base,...phaseDistances.slice(1).map(d=>rasterCar(player,a,true,false,1,undefined,d))]})}finally{for(const {geo} of player)geo.dispose()}
    this.carId=key;this.heroSignature=signature;const a=allowImported?(importedRearLayout(key,0)||rearLayout(key)):rearLayout(key);
    this.c.canvas.dataset.modelSource=allowImported?'imported':'procedural';
    this.mounts=a?angles.map(angle=>[-1,1].map(s=>({
      lamp:projectMount(s*a.x,a.h,a.z,angle),
      jet:(!a.one||s===1)?projectMount(s*a.jetX,a.jetY,a.z+.03,angle):null
    }))):null;
  }
  opponent(view){
    const id=getCar(view?.carId).id,opts=view?.tuningVisuals;
    if(this.opponentAssetId!==id){this.opponentAssetId=id;this.opponentImported=importedMeshReady(id,0)}
    const signature=id+':'+visualKey(opts)+finishKey(opts)+':'+Number(this.opponentImported);
    if(signature!==this.opponentSignature){
      const meshes=vehicle(id,{...opts,lite:true,driving:true,allowImported:this.opponentImported});
      try{this.opponentImage=rasterCar(meshes,0,true)}
      finally{for(const {geo} of meshes)geo.dispose()}
      this.opponentSignature=signature;
    }
    return this.opponentImage;
  }
  selectPalette(route,condition){
    const p=condition?lighting(route,condition):paletteFor(route);if(p.key===this.palette?.key)return;
    this.sky=panorama(p);this.buildings=p.neon.map((_,i)=>glassTower(i,p));
    this.ads=p.neon.map((_,i)=>signTile(i,p));this.palette=p;
  }
  resize(w,h){this.c.canvas.width=w;this.c.canvas.height=h}
  draw(g,stage,show,brake){
    if(this.assetRace!==g||g.time===0){
      if(this.assetRace!==g){this.assetRace=g;this.opponentAssetId=null;}
      this.heroImported=importedMeshReady(g.carId,0);
    }
    this.selectHero(g.carId,g.tuningVisuals,this.heroImported);this.selectPalette(g.route,g.condition);
    const palette=this.palette;
    const c=this.c,w=c.canvas.width,h=c.canvas.height;
    g.cameraLite=true;
    const {f,back,lift,ox,hy,turn,poseTurn}=cameraSpec(g,w,h,show),d=g.d;
    const path=pathAt(g.route,d);
    const K=z=>f/(back+z),X=(z,x=0)=>w/2+(path.x(z)+x-ox)*K(z),Y=(z,a=0)=>hy+(lift-a-path.y(z))*K(z);
    const poly=(x,y,r,b,q,t,a,l,col)=>{
      c.fillStyle=col;c.beginPath();c.moveTo(x,y);c.lineTo(r,b);c.lineTo(q,t);c.lineTo(a,l);c.closePath();c.fill()
    };
    const strip=(z,e,x,dx,col,y=0)=>poly(X(z,x),Y(z,y),X(z,x+dx),Y(z,y),X(e,x+dx),Y(e,y),X(e,x),Y(e,y),col);
    const sw=Math.max(w,hy*3.56);
    c.drawImage(this.sky,(w-sw)/2,0,sw,hy+1);
    c.fillStyle=palette.road;c.fillRect(0,hy,w,h);
    for(let j=10;j>=0;j--){
      const n=Math.floor(d/17)+j,z=n*17-d,k=K(z);
      if(z< -back+1)continue;
      for(const s of [-1,1]){
        const code=n*7+s*29+g.route.seed,i=(code%6+6)%6,H=(25+(code*7%19))*palette.height;
        const x=10.65*s,xa=X(z,x),xb=X(z+16,x),co=palette.neon[i];
        if((s<0&&xb<0&&xa<0)||(s>0&&xb>w&&xa>w))continue;
        const face=this.buildings[i],land=palette.landscape;
        const section=landmarkAt(g.route,n*17);
        const built=section!=='bridge'&&section!=='tunnel'&&(land==='desert'?Math.abs(code)%3===0:(land==='mountain'||land==='polar'||land==='bridge')?Math.abs(code)%2===0:true);
        c.globalAlpha=limit(1.16-z/192,.12,1);
        if(built){
        c.drawImage(face,xa-(s<0?13*k:0),Y(z,H),13*k,H*k);
        const count=limit(Math.ceil(Math.abs(xa-xb)/10),2,54);
        for(let p=0;p<count;p++){
          const v=p/count,a=z+16*v,b=z+16*(p+1)/count,x1=X(a,x),x2=X(b,x);
          c.drawImage(face,(s<0?p:count-1-p)*256/count,0,256/count,768,
            Math.min(x1,x2),Y(a,H),Math.abs(x1-x2)+1,H*K(a)+1)
        }
        if(code%3){
          const ax=X(z,9.48*s),ay=Y(z,Math.min(8.55,H*.88));
          c.drawImage(this.ads[i],ax-.94*k,ay,1.88*k,Math.min(6.45,H*.8)*k);
          if(stage>=4)haze(c,ax,ay+3*k,2.2*k,5*k,co,.27);
        }
        if(land==='factory'&&Math.abs(code)%2===0){
          c.fillStyle=palette.rail;c.fillRect(xa+(s<0?-8:7)*k,Y(z,H+8),2*k,8*k);
          c.fillStyle=palette.neon[1];c.fillRect(xa+(s<0?-8:7)*k,Y(z,H+8),2*k,.16*k);
        }
        }
        const px=X(z,8.15*s),lx=X(z,6.4*s),ly=Y(z,6.5);
        c.fillStyle='#131f35';c.fillRect(px,ly,Math.max(1,k*.13),6.5*k);
        c.fillRect(Math.min(px,lx),ly,Math.abs(px-lx),k*.15);
        c.fillStyle=palette.light;c.fillRect(lx-.58*k,ly,k*1.16,Math.max(1,k*.105));
        if(stage>=4)haze(c,lx,ly,2.15*k,1.35*k,'#ffb862',.88);
        if(stage>=5){
          const light=c.createLinearGradient(0,ly,0,Y(z));
          light.addColorStop(0,'#fee3a74a');light.addColorStop(1,'#fff1c200');
          poly(lx-.45*k,ly,lx+.45*k,ly,lx+2.5*k,Y(z),lx-2.5*k,Y(z),light);
        }
        c.globalAlpha=1;
      }
    }
    haze(c,X(120),hy,w*.3,h*.16,palette.glow,.46);
    if(stage>=3&&palette.wet){
      const m=this.mirror;m.getContext('2d').drawImage(c.canvas,0,0,w,hy,0,0,512,256);
      c.globalAlpha=.5;
      for(let y=0;y<hy;y+=4){
        const j=Math.sin(y*43.2+d*.6)*w*.005;
        c.drawImage(m,0,Math.max(0,254-y*252/hy),512,2,j,hy+y,w,4.3)
      }
      c.globalAlpha=1;
    }
    if(stage>=2){
      c.globalAlpha=.37;
      for(let y=hy+1;y<h;y+=6){
        const z=f*lift/(y-hy)-back;
        c.drawImage(this.ground,0,((d+z+50)*46)%480,512,6,0,y,w,6)
      }
      c.globalAlpha=1;
    }
    // Draw the same crossings after losing the WebGL context.
    const beam=(a,x,y,b,xx,yy,size,ink)=>{
      c.strokeStyle=ink;c.lineWidth=Math.max(.8,K((a+b)*.5)*size);
      c.beginPath();c.moveTo(X(a,x),Y(a,y));c.lineTo(X(b,xx),Y(b,yy));c.stroke();
    };
    for(let j=22;j>=0;j--){
      const n=Math.floor(d/8)+j,z=n*8-d,e=z+8,a=Math.max(z,-back+1);
      const type=landmarkAt(g.route,n*8+4);
      if(type==='tunnel'){
        const wall=palette.night?'#273044':'#3c424e';
        strip(a,e,-11,22,'#1a2232',6.92);
        strip(a,e,-8,16,'#090f2261');
        for(const s of [-1,1]){
          const x=s*8.31;
          poly(X(a,x),Y(a),X(e,x),Y(e),X(e,x),Y(e,7.1),X(a,x),Y(a,7.1),wall);
          beam(a,x,1.65,e,x,1.65,.11,palette.neon[1]);
          beam(a,x,0,a,x,7,.31,'#121e2c');
          beam(a,x,4.99,a,s*6.54,6.9,.28,'#526479');
          beam(a,5.34*s,6.85,e-.42,5.34*s,6.85,.19,palette.light);
        }
        if(landmarkAt(g.route,n*8-1)!=='tunnel'){
          beam(a,-10,7.68,a,10,7.68,1.88,palette.rail);
          beam(a,-8.42,6.6,a,8.42,6.6,.19,palette.neon[0]);
        }
      }else if(type==='bridge'&&n%10===3){
        for(const s of [-1,1]){
          beam(a,s*8.77,.24,a,s*8.77,24,1.15,palette.rail);
          for(let i=1;i<5;i++)beam(a,s*8.77,22-i*.9,a+i*6,s*8,.86,.13,palette.light);
        }
        beam(a,-9,11.5,a,9,11.5,.76,palette.rail);
        beam(a,-9,21.1,a,9,21.1,1.31,palette.rail);
      }else if(type==='gallery'){
        for(const s of [-1,1]){
          beam(a,s*9,0,a,s*7,8,.55,palette.rail);
          beam(a,s*7,8,a,0,9,.2,palette.neon[0]);
        }
      }else if((type==='viaduct'||type==='flyover')&&n%4===1){
        beam(a,-34,8.4,a,34,8.4,1.68,palette.rail);
        for(const s of [-1,1])beam(a,s*9.34,0,a,s*9.34,8,1.49,palette.rail);
        beam(a,-11,7.34,a,11,7.34,.096,palette.light);
      }
    }
    for(let j=39;j>=0;j--){
      const n=Math.floor(d/5)+j,z=n*5-d,e=z+5,a=Math.max(z,-back+1);
      for(const i of [-1,1])strip(a,a+2.65,i*3.6-.064,.128,'#cee1fcad');
      strip(a,a+2.65,-.19,.12,'#f4c85d');strip(a,a+2.65,.07,.12,'#f4c85d');
      for(const s of [-1,1]){
        strip(a,e,7.16*s,.11*s,'#ffc050');
        const x=s*7.85;
        poly(X(a,x),Y(a),X(a,x),Y(a,.76),X(e,x),Y(e,.76),X(e,x),Y(e),palette.rail);
        strip(a,e,x,.31*s,n%4===0?'#f2be41':'#c0ccea',.76);
        strip(a,e,x-.02*s,.04*s,palette.neon[s===1?1:0],.54);
        if(n%3===0&&stage>=3)haze(c,X(a,6.15*s),Y(a),K(a)*1.25,K(a)*2.42,palette.neon[(n+(s<0?1:0))%6],.32);
      }
    }
    // The same world-space curve chevrons as the WebGL renderer.
    for(let station=Math.floor((d+145)/15)*15;station>d+1;station-=15){
      const z=station-d,dir=curveWarning(station,g.route);
      if(!dir||landmarkAt(g.route,station)==='tunnel')continue;
      const x=-dir*8.15,k=K(z),sx=X(z,x),sy=Y(z,1.45);
      c.fillStyle='#263441';c.fillRect(sx-Math.max(.7,k*.044),Y(z,1.3),Math.max(1,k*.09),1.3*k);
      c.drawImage(this.curveSigns[dir<0?0:1],sx-k*.66,sy-k*.365,k*1.32,k*.73);
    }
    if(stage>=2)tyreTracks(g,back,(x,z,x1,z1)=>{
      poly(X(z,x-.08),Y(z,.03),X(z,x+.08),Y(z,.03),X(z1,x1+.08),Y(z1,.03),X(z1,x1-.08),Y(z1,.03),'#12182188');
    });
    const fin=g.remaining;
    if(fin<160){
      for(let i=-8;i<8;i++)for(let j=0;j<2;j++)strip(fin+j,fin+j+1,i,1,(i+j)%2?'#eef3ff':'#161d32');
      c.fillStyle='#ffca19';c.fillRect(X(fin,-8),Y(fin,6.5),16*K(fin),K(fin)*1.65);
      c.textAlign='center';c.fillStyle='#13182b';c.font='italic 900 '+K(fin)*1.45+'px sans-serif';
      c.fillText('FINISH',X(fin),Y(fin,5.16));
    }
    const pose=angles.reduce((best,angle,i)=>Math.abs(angle-poseTurn)<Math.abs(angles[best]-poseTurn)?i:best,3);
    const car=(x,z,img,hero=false,damaged=false,spin=0,incoming=false)=>{
      if(!img||z<=-back+2.9||z>175)return;
      const scale=K(z),cx=X(z,x),base=Y(z-1.73,hero?g.chassisLift||0:0),u=scale*(hero?3.54:3.07),v=u*.69;
      if(cx< -u||cx>w+u)return;
      if(stage>=3&&palette.wet){
        c.save();c.globalAlpha=.33;c.translate(cx,base);c.scale(1,-1);
        c.drawImage(img,-u/2,-v*.816,u,v);c.restore()
      }
      haze(c,cx,base-v*.04,u*.53,v*.23,'#020519',.99);
      c.save();c.translate(cx,base);c.rotate(spin*.18+(hero?((g.impactSide||1)*Math.sin(g.impact*13)*g.impact*.045-g.slip*.028):0));c.drawImage(img,-u/2,-v*.809,u,v);c.restore();
      if(damaged&&Math.sin(g.time*7)>-.15)for(const s of [-1,1])haze(c,cx+u*.36*s,base-v*.29,u*.22,u*.15,'#ffb526',.99);
      for(const s of [-1,1]){
        const a=hero?this.mounts?.[pose][s===1?1:0]:null;
        const lx=cx+u*(a?a.lamp.x:.238*s);
        if(incoming){
          if(stage>=3)haze(c,lx,base-v*.31,u*.26,u*.14,'#edf6ff',.85);
        }else{
          if(stage>=4)haze(c,lx,base-v*(a?a.lamp.y:.312),u*(a?.16:.23),u*.08,'#ff0f37',hero&&brake?.95:.52);
          if(stage>=3)haze(c,lx,base+.1*v,u*.138,u*.47,'#ff042c',hero&&brake?.87:.37);
        }
        if(hero&&g.boost&&(!a||a.jet)){
          const nozzle=cx+u*(a?a.jet.x:.098*s),jetBase=base-(a?(a.jet.y-.08)*v:0);
          const flame=.76+.24*Math.sin(g.time*32+s*.7);
          haze(c,nozzle,jetBase,u*.14*flame,u*.36*flame,'#16baff',1);haze(c,nozzle,jetBase-.08*v,u*.054,u*.17*flame,'#cfffff',1)
        }
      }
    };
    for(let i=g.cells.length-1;i>=0;i--){
      const a=g.cells[i],z=a.z-d;if(a.taken||z<0||z>145)continue;
      const u=K(z),cx=X(z,a.x),cy=Y(z,1.27+.16*Math.sin(g.time*4));
      haze(c,cx,cy,u*1.45,u*1.78,'#18ccff',.94);
      c.save();c.translate(cx,cy);c.scale(u,u);
      c.strokeStyle='#4cf3ff';c.lineWidth=.085;c.beginPath();c.moveTo(0,-1.05);c.lineTo(.8,0);c.lineTo(0,1.05);c.lineTo(-.8,0);c.closePath();c.stroke();
      c.fillStyle='white';c.beginPath();c.moveTo(.14,-.64);c.lineTo(-.41,.1);c.lineTo(-.07,.1);c.lineTo(-.16,.64);c.lineTo(.39,-.12);c.lineTo(.05,-.12);c.closePath();c.fill();c.restore()
    }
    // Golden credits are distinct from the cyan nitro pickups.
    for(const a of [...(g.coins||[])].sort((a,b)=>b.z-a.z)){
      const z=a.z-d;if(a.taken||z< -2||z>155)continue;
      const u=K(z),cx=X(z,a.x),cy=Y(z,1.03+.09*Math.sin(g.time*4+a.z)),spin=.24+.76*Math.abs(Math.cos(g.time*5.2+a.z*.035));
      haze(c,cx,cy,u*.86,u*.95,'#ffb647',.83);
      c.save();c.translate(cx,cy);c.scale(u*spin,u);
      drawCredit(c,1.13);c.restore();
    }
    const traffic=g.cars.filter(a=>a.z-d>=-back+2.9&&a.z-d<=175).map(a=>({a,img:a.type===6?this.patrol:a.flow===-1?this.front(a.type):this.traffic[a.type],police:a.type===6}));
    for(const a of g.policeCars||[])if(a.active!==false&&a.z<=g.policeCeiling&&a.z<d)traffic.push({a,img:this.patrol,police:true});
    if(g.peer&&Number.isFinite(g.peer.d)&&Number.isFinite(g.peer.x))traffic.push({a:{x:g.peer.x,z:g.peer.d},img:this.opponent(g.peer.vehicle),police:false});
    traffic.sort((a,b)=>b.a.z-a.a.z);
    for(const {a,img,police} of traffic){
      const z=a.z-d;
      car(a.x,z,img,false,a.wreck||a.hit,a.spin||0,a.flow===-1);
      if(police&&z> -back+2.9&&z<160&&stage>=3){
        const u=K(z),cx=X(z,a.x),cy=Y(z,1.6),flash=Math.sin(g.time*12+a.z*.1)>.0;
        haze(c,cx-u*.29,cy,u*.7,u*.35,'#ff224c',flash?.35:.98);
        haze(c,cx+u*.29,cy,u*.7,u*.35,'#168bff',flash?.98:.35);
      }
    }
    car(g.x,0,this.poses[pose][phaseIndex(d+(g.motion?.wheelTravel||0)+(g.motion?.rearSlip||0))],true);
  }
}
