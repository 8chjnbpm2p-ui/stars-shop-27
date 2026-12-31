// Shared source geometry for the turntable, active driver and software poses.
// LOD 2: trimmed interior and running gear. LOD 1: exterior. LOD 0: silhouette,
// optical signatures and kit. All batches are transient, never one mesh per part.
import * as T from '../../game2/three.module.js';
import {plans} from './coachwork.js?v=50';
import {optics} from './optics.js?v=50';
import {paintColorFor} from './paint-palette.js?v=50';

const {sin,cos,abs,sqrt,pow,PI,min,max,exp}=Math, TAU=2*PI;
const mix=(a,b,f)=>a+(b-a)*f, clamp=f=>min(1,max(0,f));
const blend=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
const curve=(a,b,t)=>{const f=clamp((t-a)/(b-a));return f*f*(3-2*f)};
const black=0x080b11,coal=0x171c25,steel=0x87929f,chrome=0xe1eafd,ice=0xe4faff,red=0xff1027;
const ring=(n,begin=0,end=TAU)=>Array.from({length:n+1},(_,i)=>mix(begin,end,i/n));

function builder(lod,plan,drop,traffic,animate){
  let rolling=false;
  const {L,N,D,W}=plan;
  const groups={},colors=new Map();
  function tri(a,b,c,color,key='flat',smooth=false){
    if(traffic||lod<2&&!['coat','carbon','glass','light'].includes(key))key='flat';
    if(!colors.has(color))colors.set(color,new T.Color(color));
    const col=colors.get(color);
    const wheel=animate&&rolling&&typeof rolling==='object'?rolling:null;
    const groupKey=wheel?key+':'+wheel.side+':'+wheel.z:key;
    const g=groups[groupKey]??={key,wheel,xyz:[],rgb:[],uv:[],points:new Map()};
    for(const v of [a,b,c]){
      if(smooth){
        if(!g.points.has(v))g.points.set(v,[]);
        g.points.get(v).push(g.xyz.length);
      }
      g.xyz.push(v[0],v[1]-(rolling?0:drop),v[2]);g.rgb.push(col.r,col.g,col.b);
      g.uv.push((v[0]+v[1]*.36)*(key==='carbon'?6:1.7),(v[2]+v[1]*.6)*(key==='carbon'?6:1.43));
    }
  }
  function quad(a,b,c,d,color,key,smooth){tri(a,b,c,color,key,smooth);tri(a,c,d,color,key,smooth)}
  function join(a,b,col,k,sm=false){
    for(let i=1;i<a.length;i++)quad(a[i-1],a[i],b[i],b[i-1],col,k,sm);
  }
  function fill(p,col,k){
    const m=[0,0,0];
    for(const v of p)for(let i=0;i<3;i++)m[i]+=v[i]/p.length;
    for(let i=0;i<p.length;i++)tri(p[i],p[(i+1)%p.length],m,col,k);
  }
  function block(x,y,z,w,h,d,col,k,tilt=0){
    const row=(s)=>[[-1,-1],[1,-1],[1,1],[-1,1],[-1,-1]].map(([u,v])=>
      [x+u*w/2,y+s*h/2+tilt*v*d/2,z+v*d/2]);
    const a=row(-1),b=row(1);
    join(a,b,col,k);quad(...a.slice(0,4),col,k);quad(...b.slice(0,4),col,k);
  }
  // Swept trim, with a local orthogonal frame for arbitrary 3-D paths.
  function rail(p,w,col,k='trim',sides=lod===2?6:4){
    let last,axis;
    for(let i=0;i<p.length;i++){
      const a=p[max(0,i-1)],b=p[min(i+1,p.length-1)];
      const d=new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize();
      if(!axis||abs(axis.dot(d))>.995)axis=abs(d.y)<.85?new T.Vector3(0,1,0):new T.Vector3(1,0,0);
      const other=new T.Vector3().crossVectors(axis,d).normalize();
      axis=new T.Vector3().crossVectors(d,other).normalize();
      const row=ring(sides).map(t=>{
        const q=axis.clone().multiplyScalar(w*.5*cos(t)).addScaledVector(other,w*.5*sin(t));
        return [p[i][0]+q.x,p[i][1]+q.y,p[i][2]+q.z];
      });
      if(last)join(last,row,col,k,true);
      last=row;
    }
  }
  function finish(){
    return Object.values(groups).map(b=>{
      const geo=new T.BufferGeometry();
      for(const [att,buffer,n] of [['position',b.xyz,3],['color',b.rgb,3],['uv',b.uv,2]])
        geo.setAttribute(att,new T.Float32BufferAttribute(buffer,n));
      geo.computeVertexNormals();
      const norm=geo.attributes.normal.array;
      const v=new T.Vector3(),tmp=new T.Vector3();
      for(const [p,offsets] of b.points){
        if(p.normal){for(const i of offsets)norm.set(p.normal,i);continue}
        v.set(0,0,0);
        for(const i of offsets)v.add(tmp.fromArray(norm,i));
        if(v.lengthSq()<.0001)continue;
        v.normalize();
        for(const i of offsets)v.toArray(norm,i);
      }
      return {key:b.key,geo,wheel:b.wheel};
    });
  }
  return {tri,quad,join,fill,block,rail,finish,runningGear:on=>{rolling=on}};
}

export function collectionCar(car,kit,lod){
  const {id,tier}=car,plan=plans[id];
  const paint=paintColorFor(car.color,kit.paint);
  const {L,W,H,F,R,r,N,B,D,A,U,V,C,K,T:taper,I,S,E,G}=plan;
  const {bodykit:skirt,spoiler:wing,wheels}=kit, hi=lod===2, med=lod>0;
  const {cooling=0,gear=0,stance=0,rubber=0}=kit;
  const {tri,quad,join,fill,block,rail,finish,runningGear}=builder(lod,plan,stance*.0048,kit.traffic,kit.driving&&kit.animateWheels!==false);
  const is=(...names)=>names.includes(id);
  const open=is('mx5','mirage'), long=is('rs6','golf','yaris','matiz','ember','pulse','titan');
  const saloon=is('m5','cobalt','rs6','golf','matiz','civic','frost','titan','nomad','pulse');
  const mid=is('r8','c8','huracan','aventador','720s','sf90','revuelto','laferrari','p1','chiron','jesko','bolide','specter','aurora','comet');
  const carbonRoof=is('bolide','p1','laferrari','sf90','jesko','c8','yaris','m4','m5','revuelto','720s','comet');
  const accent=is('jesko')?0xb9fc39:is('viper','civic','golf','gt3','comet')?0xeb1a2d:paint;
  const truck=is('nomad','titan'), soft=is('mx5','matiz','gt3','a110','supra','ember','mirage','aurora','p1','720s');
  const square=is('r34','challenger','frost','sable','golf','titan','nomad','specter','pulse');
  const floor=truck?.211:open?.145:.151-tier*.014,arch=r+(truck?.064:.036);
  const hump=(z,a,f)=>exp(-(((z-a)/f)**2));
  const sideRamp=z=>curve(F+arch*.48,F+.88,z)*(1-curve(R-.88,R-arch*.48,z));
  // End sections roll into the wings. Keep the flanks straight through the
  // wheel openings, even where the bonnet is lower than a tyre.
  const frontEnd=z=>1-curve(-L,F-arch-.015,z);
  const rearEnd=z=>curve(R+arch+.015,L,z);
  const width=z=>W*(1-(1-taper)*.74*frontEnd(z)-(long?.072:soft?.123:square?.071:.097)*rearEnd(z)-I*sideRamp(z))
      +.012*(hump(z,F,.41)+hump(z,R,.42));
  const noseRadius=min((L+F-arch)*(id==='chiron'?.64:.45),id==='chiron'?.294:soft?.199:square?.138:.171);
  const tailRadius=min((L-R-arch)*.532,soft?.194:square?.131:is('720s','p1','chiron')?.264:mid?.212:.16);
  // Elliptical returns become tangent to the side skin at |x| = 1.
  const radial=x=>1-sqrt(max(0,1-x*x*x*x));
  const endZ=(z,x)=>z+frontEnd(z)*noseRadius*radial(x)-rearEnd(z)*tailRadius*radial(x);
  const centre=z=>{
    const t=clamp((z+L)/(A+L)),d=clamp((L-z)/(L-C));
    const rise=1-pow(1-t,soft?1.78:mid?1.43:1.35);
    const bow=soft?.021:mid?.012:.009;
    return mix(mix(N,B,rise),D,curve(A,L,z)) - (mid?.044:0)*hump(z,F,.48)
      -bow*pow(1-t,10)+(soft?.02:.008)*sin(PI*d)-.022*pow(1-d,7);
  };
  const fender=z=>{
    const archPeak=2*r+(truck?.19:id==='matiz'?.099:soft?.147:.134);
    const shoulder=centre(z)-.022+ (id==='gt3'?.205:mid?.128:id==='matiz'?.017:soft?.056:.028)*hump(z,F,.63)
      +(.026+I)*hump(z,R,.61);
    const y=archPeak*max(hump(z,F,.79),hump(z,R,.77));
    return .5*(shoulder+y+sqrt((shoulder-y)**2+.00065));
  };
  const radius=soft?.098:square?.059:.077;
  function topY(z,x){
    z=endZ(z,x);
    const u=abs(x),v=clamp((u-(soft?.754:.811))/(soft?.246:.189));
    const crown=mix(centre(z),fender(z),curve(.25,.83,u));
    // Quarter-ellipse rolls into a near vertical outer wall.
    const roll=radius*(1-.69*(frontEnd(z)+rearEnd(z)))*(1-sqrt(max(0,1-v*v)));
    const ridge=(mid||is('r34','m4','m5','r35','mustang','onyx','viper'))?.015:0;
    return crown-roll+ridge*hump(u,.582,.049)*curve(-L,-L+.28,z)*(1-curve(A-.38,A,z));
  }
  const top=(x,z,up=0)=>[x*width(endZ(z,x)),topY(z,x)+up,endZ(z,x)];
  function sill(z){
    const dz=min(abs(z-F),abs(z-R));
    return dz>arch+1e-6?floor:r+sqrt(max(0,arch*arch-dz*dz));
  }
  const sideX=(z,y,x=1)=>{
    const t=clamp((topY(z,1)-y)/max(.04,topY(z,1)-floor));
    const waist=sideRamp(z), hip=mid?.071:square?.026:soft?.03:.039;
    const bead=square?.008:mid?.014:.003;
    return width(endZ(z,x))*(1+.008*sin(PI*t)-hip*curve(.08,.87,t)*waist-.052*curve(.74,1,t)
      +bead*hump(t,.22,.059)*waist+.013*hump(t,.89,.063)*waist);
  };
  // The leading section curls under the deck and then returns below the
  // bumper. All lamps and grilles use the same local parametrisation.
  const bumper=(t,rear)=>{
    const u=clamp((t-.492)/.508);
    const under=rear&&mid?(is('bolide','jesko','comet')?.178:is('c8','huracan','aventador')?.115:.082):0;
    return under*(1-curve(.057,.52,t))-(soft?.104:square?.055:.072)*sqrt(max(0,1-u*u))+
      (soft?.089:.061)*pow(1-clamp(t/.42),1.68) + (square?.007:.003)*hump(t,.52,.035);
  };
  const sidePoint=(s,z,y,out=0)=>{
    const t=clamp((y-floor)/(topY(z,1)-floor));
    return [s*(sideX(z,y)+out),y,endZ(z,1)+(frontEnd(z)-rearEnd(z))*bumper(t,z>0)];
  };
  const facePoint=(s,x,t,extra=0)=>{
    const z=s*L,y=mix(floor,topY(z,x),t);
    const edge=sideX(z,mix(floor,topY(z,1),t),x);
    return [x*edge,y,endZ(z,x)+s*(extra-bumper(t,s>0))];
  };
  // Differential normals are independent of irregular sample spacing at
  // arch tangencies. The two halves share the same centreline derivative.
  function normal(p,a,b,c,d,dir=1){
    const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],u=d[0]-c[0],v=d[1]-c[1],w=d[2]-c[2];
    const i=y*w-z*v,j=z*u-x*w,k=x*v-y*u,n=dir/(Math.hypot(i,j,k)||1);
    p.normal=[i*n,j*n,k*n];return p;
  }
  const skin=(x,z,s)=>normal(top(x,z),top(max(-1,x-.0003),z),top(min(1,x+.0003),z),top(x,z-.001),top(x,z+.001),s);
  function flank(s,z,y){
    return normal(sidePoint(s,z,y),sidePoint(s,z,y-.001),sidePoint(s,z,y+.001),sidePoint(s,z-.001,y),sidePoint(s,z+.001,y),-1);
  }
  // At each bumper the wall, crown and end strips use distinct windings.
  // Weld their boundary normals in outward space before converting back.
  const ends=new Map();
  function weld(p,sign){
    const key=p.map(v=>Math.round(v*1e5)).join(',');
    if(!ends.has(key))ends.set(key,[]);
    ends.get(key).push({p,sign});return p;
  }
  function fair(){
    for(const group of ends.values())if(group.length>1){
      const sum=[0,0,0];
      for(const {p,sign} of group)for(let j=0;j<3;j++)sum[j]+=p.normal[j]*sign;
      const length=Math.hypot(...sum);
      if(length>.001)for(const {p,sign} of group)p.normal=sum.map(v=>sign*v/length);
    }
  }
  // Split the actual mesh at tangent points, sill and glazing boundaries.
  const stations=[-L,L,A,U,V,C,...id==='nomad'?[C+.077,L-.118]:[],-L+.022,L-.021,F-arch-.016,R+arch+.016];
  for(const a of [F,R]){
    for(const t of ring([9,15,23][lod],0,PI))stations.push(a-arch*cos(t));
    stations.push(a-arch-.001,a+arch+.001);
  }
  for(let i=1,n=[17,29,43][lod];i<n;i++)stations.push(mix(-L,L,i/n));
  const zs=stations.sort((a,b)=>a-b).filter((z,i,a)=>!i||z-a[i-1]>.00004);
  const ts=hi?[0,.23,.42,.54,.587,.645,.75,.852,.91,.969,.993,1]:med?[0,.4,.586,.75,.852,.94,.987,1]:[0,.4,.6,.75,.852,.965,1];
  const ys=hi?[0,.09,.208,.358,.489,.54,.59,.72,.81,.91,.974,1]:med?[0,.12,.3,.52,.65,.80,.928,1]:[0,.16,.39,.57,.77,.94,1];
  for(const s of [-1,1]){
    let prev;
    for(const z of zs){
      const low=sill(z),upper=topY(z,1);
      const roof=ts.map(x=>skin(x*s,z,s));
      const wall=ys.map(f=>flank(s,z,mix(low,upper,f)));
      wall[wall.length-1]=roof.at(-1);
      if(abs(z)===L)for(const p of [...roof,...wall.slice(0,-1)])weld(p,-s);
      const edge=[wall[0],[s*(width(z)-.36),low-.01,z]];
      if(prev){
        const nz=(prev.z+z)*.5;
        const dark=kit.patrol&&(nz<-.873||nz>1.32)||id==='chiron'&&nz>.72||id==='bolide'&&nz>.33||id==='jesko'&&nz>1.8;
        const jacket=dark?0x111a2e:paint;
        for(let i=1;i<ts.length;i++){
          if(ts[i]<=.75&&((nz>A&&nz<C)||(id==='nomad'&&nz>C+.077&&nz<L-.118)))continue;
          const core=(id==='bolide'&&ts[i]<=.59)||(mid&&nz>C&&ts[i]<=.60&&nz<L-.19);
          quad(prev.roof[i-1],prev.roof[i],roof[i],roof[i-1],core?coal:jacket,core?'carbon':'coat',true);
        }
        join(wall,prev.wall,jacket,'coat',true);
        join(prev.edge,edge,black,'rubber');
        if(max(low,prev.low)>floor+.01)quad(prev.edge[1],edge[1],[s*(width(z)-.36),floor,z],[s*(width(prev.z)-.36),floor,prev.z],black,'rubber');
      }
      prev={roof,wall,edge,z,low};
    }
    for(const sign of [-1,1]){
      let last;
      for(const t of ys){
        const row=ts.map(v=>{
          const x=s*v,point=facePoint(sign,x,t);
          normal(point,facePoint(sign,x-.0001,t),facePoint(sign,x+.0001,t),facePoint(sign,x,t-.0001),facePoint(sign,x,t+.0001),s);
          if(t===1||v===1)weld(point,sign*s);
          return point;
        });
        if(last)join(last,row,(id==='bolide'||id==='chiron')&&sign===1?0x101626:paint,'coat',true);
        last=row;
      }
    }
  }
  fair();
  block(0,floor,.0,W*1.27,.03,L*1.73,black);

  // Profile each roof from the cowl, the header, the cant rail and the
  // backlight. The side glass follows the same edge as the curved windscreen.
  const tint=kit.tint||0;
  const darkGlass=hi?[0x53747f,0x395169,0x233642,0x0d1624][tint]:[0x142230,0x101c2b,0x0b1322,0x060a10][tint];
  const frame=carbonRoof?coal:id==='ember'?0x171c23:paint;
  const doorZ=saloon?max(.015,U+.445):min(R-arch-.09,open?C-.125:V+.095);
  const edgeGlass=long?.842:open?.933:mid?.879:.898;
  const pillarAt=long?V+(C-V)*(id==='yaris'?.128:is('matiz','golf')?.01:.184):V+(C-V)*(mid?.184:soft?.408:.364);
  const secondRow=saloon||is('yaris','ember','r34','r35','mustang','challenger','m4','sable');
  function roofAt(z){
    if(z<U){
      const f=clamp((z-A)/(U-A));
      return f+f*(1-f)*(open?.051:long?.169+.266*f*f:.25+.32*f*f);
    }
    if(z>V){
      const t=clamp((z-V)/(C-V));
      return 1-t*(1-(long||id==='nomad'?.424:is('gt3','a110','p1','r8','supra','aurora')?.68:.41)*(1-t));
    }
    return 1;
  }
  const base=(z,s)=>top(s*.852,z,.003);
  function wind(z,x){
    const f=roofAt(z),u=abs(x),v=clamp((z-U)/(V-U));
    const b=top(x*.852,z,.003);
    const camber=(soft?.055:.041)*(u*u*.53+.47*pow(u,8));
    const bow=(open?.016:long?.021:.031)*(1-sin(PI*v))+(long?.006:.013)*v;
    const sweep=.044*(1-2*v)*u*u*f;
    const y=mix(b[1],H-bow-camber,f);
    return [mix(b[0],x*K*W,f),y,b[2]+sweep];
  }
  const screenZ=[A,A+.098,U,V,C,pillarAt,doorZ,doorZ-.073,...(saloon?[R-.05,R-.109]:[])].filter(z=>z>=A&&z<=C);
  for(const [a,b] of [[A,U],[U,V],[V,C]]){
    for(let i=1,n=hi?8:med?5:3;i<n;i++)screenZ.push(mix(a,b,i/n));
  }
  const glassZ=screenZ.sort((a,b)=>a-b).filter((z,i,a)=>!i||z-a[i-1]>.0001);
  for(const s of [-1,1]){
    let prev;
    const outline=[],lower=[],seal=[];
    for(const z of glassZ){
      if(open&&z>U+.0001)break;
      const row=[0,.34,.62,.796,edgeGlass,1].map(x=>wind(z,x*s));
      const a=base(z,s),b=row.at(-1);
      outline.push(b);lower.push(a);
      if(prev){
        const t=(z+prev.z)*.5,isGlass=t<U||t>V;
        const closed=t>pillarAt||t<A+.097;
        for(let i=1;i<row.length;i++){
          const pane=isGlass&&i<5;
          quad(prev.row[i-1],prev.row[i],row[i],row[i-1],pane?darkGlass:frame,pane?'glass':carbonRoof?'carbon':'coat',true);
        }
        if(!open){
          const post=(t>doorZ-.073&&t<doorZ)||(saloon&&t>R-.109&&t<R-.05);
          quad(prev.a,a,b,prev.b,closed?paint:post?black:darkGlass,closed?'coat':post?'trim':'glass',true);
          if(closed&&seal.length===0&&t>V)seal.push(prev.a,prev.b);
        }
      }
      prev={row,a,b,z};
    }
    const trim=is('sable','m5','pulse','chiron')?chrome:black;
    if(med||open){
      rail(outline,open?.038:long?.041:.031,frame,'coat',5);
      rail(lower,.019,trim,'trim',4);
      rail(glassZ.filter(z=>z<=U).map(z=>wind(z,s*edgeGlass)),.017,black,'trim',4);
      if(seal.length)rail(seal,.016,trim,'trim',4);
      if(!open)rail(glassZ.filter(z=>z>=V).map(z=>wind(z,s*edgeGlass)),.014,black,'trim',4);
    }
    if(open||med)for(const z of open?[U,A]:[U,A,V,C]){
      rail(ring(5,0,edgeGlass).map(x=>wind(z,x*s)),open&&z===U?.041:.016,black,'trim',4);
    }
    if(is('rs6','pulse','titan'))rail([[s*.63,H-.05,U+.052],[s*.63,H+.041,U+.22],[s*.63,H+.04,V-.12],[s*.63,H-.05,V+.056]],.039,steel,'alloy');
  }
  if(!hi&&!open)block(0,B-.11,(A+C)*.5,1.23*W,.084,C-A,black);
  if(hi||open){
    const seatZ=min(R-.29,open?C-.32:secondRow?doorZ-.079:U+(V-U)*.536+.068),dash=A+(U-A)*.54;
    const trim=[is('supra','a110','chiron')?0xb17442:0x24262d,0x9e2330,0xc48751,0xcac7b9][kit.interior||0];
    const seatBase=truck?.69:B-.325;
    block(0,floor+.115,(A+C)*.5,1.51*W,.194,C-A,black,'interior');
    const strip=(p,section,c,k)=>{
      let old;
      for(const v of p){
        const next=section(v);
        if(old)join(old,next,c,k,true);
        old=next;
      }
    };
    // Curved dashboard, recessed gauge binnacle and stitched console.
    strip(ring(12,-.84,.84),x=>[[x*W,B-.092,A-.04],[x*W,B-.007,A+.028],[x*W,B+.002,dash-.093*x*x],[x*W,B-.032,dash+.04-.093*x*x],[x*W,B-.19,dash-.08*x*x]],coal,'interior');
    block(0,B-.218,(seatZ+dash)/2,.198,.168,seatZ-dash+.05,coal,'carbon');
    block(0,B-.121,seatZ-.105,.148,.064,.266,trim,'interior');
    block(0,B-.084,dash+.042,.22,.119,.025,0x101923,'trim');
    if(hi)for(let j=0;j<3;j++)block(-.014,B-.106+j*.022,dash+.057,.112+j*.017,.006,.009,0x77b5d8,'light');
    const loop=ring(hi?14:8);
    const shaped=v=>Math.sign(v)*pow(abs(v),.62);
    for(const s of [-1,1]){
      const x=s*W*.406,h=H-.142,b=seatBase;
      const cushion=(y,w,d,off)=>loop.map(t=>[x+w*shaped(cos(t)),y,seatZ+d*shaped(sin(t))+off]);
      strip([[b-.072,.184,.2,-.172],[b,.202,.213,-.174],[b+.039,.163,.17,-.168],[b+.027,.008,.008,-.171]],v=>cushion(...v),trim,'interior');
      const back=(y,w,d,off)=>loop.map(t=>{
        const a=shaped(cos(t));
        return [x+w*a,y,seatZ+d*shaped(sin(t))+off-.053*a*a];
      });
      strip([[b,.175,.062,-.071],[b+.163,.206,.066,-.045],[h-.211,.184,.062,.016],[h-.153,.144,.053,.038],[h-.141,.02,.014,.045]],v=>back(...v),trim,'interior');
      strip([[h-.148,.058,.04,.04],[h-.126,.116,.061,.049],[h-.031,.115,.067,.066],[h,.077,.041,.071],[h+.005,0,0,.074]],v=>cushion(...v),trim,'interior');
      if(hi)for(const side of [-1,1]){
        rail([[x+side*.139,b+.018,seatZ-.321],[x+side*.135,b+.052,seatZ-.182],[x+side*.132,b+.127,seatZ-.13],[x+side*.137,h-.228,seatZ-.069],[x+side*.117,h-.16,seatZ-.033]],.008,kit.interior?0xe2b08f:0x51545c,'interior',4);
      }
      if(secondRow){
        const z0=min(C-.178,seatZ+(id==='nomad'?.575:.754));
        const cap=min(H-.161,wind(z0+.091,.622)[1]-.078);
        const baseY=B-.257;
        const insert=(y,w,d,off)=>loop.map(t=>[x+w*shaped(cos(t)),y,z0+off+d*shaped(sin(t))]);
        strip([[baseY-.112,.361,.224,-.164],[baseY,.356,.237,-.176],[baseY+.036,.295,.181,-.17],
          [baseY+.041,.31,.069,-.044],[cap-.198,.319,.065,.027],[cap-.136,.261,.062,.046],[cap-.125,.016,.015,.051]],
          v=>insert(...v),trim,'interior');
        strip([[cap-.132,.093,.04,.056],[cap-.113,.119,.062,.061],[cap-.019,.101,.054,.077],[cap,.058,.033,.081],[cap+.003,0,0,.08]],v=>insert(...v),trim,'interior');
        if(s===1)block(0,B-.026,(C+z0)*.5,W*1.44,.048,C-z0,coal,'interior');
      }
      const edge=glassZ.map(z=>base(z,s));
      join(edge,edge.map(([x,,z])=>[x,.33,z]),coal,'interior');
      rail(edge,.031,black,'interior',4);
    }
    const st=[-W*.414,B-.046,dash+.164];
    rail(ring(22).map(t=>[st[0]+.153*cos(t),st[1]+.142*sin(t),st[2]-.051*sin(t)]),.031,black);
    for(const t of [0,PI,PI*1.5])rail([st,[st[0]+.144*cos(t),st[1]+.135*sin(t),st[2]-.054*sin(t)]],.031,steel);
    block(...st,.095,.073,.059,coal);
    // Roadsters expose the front seats even at the smallest distance LOD.
    // Keep the parked model empty, seat the pilot behind the actual wheel.
    if(open&&kit.driving){
      const x=st[0],z=seatZ-.136,top=H-.022,collar=top-.244;
      const arc=ring(hi?18:12),suit=0x263143;
      const shell=([y,w,d,offset])=>arc.map(t=>[x+w*cos(t),y,z+offset+d*sin(t)]);
      strip([[seatBase,.158,.086,-.053],[seatBase+.136,.145,.106,-.041],
        [collar-.079,.196,.117,-.026],[collar-.026,.176,.102,-.011],[collar+.018,.084,.064,0]],
        shell,suit,'interior');
      for(const s of [-1,1]){
        const elbow=[x+s*.211,st[1]-.029,.45*st[2]+.55*z];
        const wrist=[st[0]+s*.143,st[1]+.054,st[2]-.016];
        rail([[x+s*.125,collar-.066,z], [x+s*.176,collar-.091,z-.019],elbow,
          [x+s*.184,st[1]+.016,st[2]+.095],wrist],.091,suit,'interior',7);
        rail([[wrist[0],wrist[1]-.024,wrist[2]+.026],wrist,[wrist[0]-s*.013,wrist[1]+.038,wrist[2]-.01]],.067,black,'trim',7);
      }
      const helmet=[[top-.249,.086,.095,.002],[top-.228,.12,.136,-.005],
        [top-.178,.129,.155,-.013],[top-.128,.131,.152,-.008],
        [top-.113,.132,.15,-.007],[top-.094,.13,.142,-.004],
        [top-.056,.112,.121,0],[top-.021,.077,.08,0],[top-.005,.039,.041,0],[top,0,0,0]].map(shell);
      for(let i=1;i<helmet.length;i++)join(helmet[i-1],helmet[i],i===4?0xb0322c:i===1?black:0xcbd5de,'alloy',true);
      strip([-.174,-.14,-.102],y=>ring(10,PI*1.023,PI*1.977).map(t=>[x+.135*cos(t),top+y,z-.009+.16*sin(t)]),0x111c31,'trim');
      rail([[x-.05,top-.045,z+.115],[x,top-.044,z+.118],[x+.05,top-.045,z+.115]],.013,black,'trim');
    }

    if(hi){
      rail([st,[st[0],B-.097,dash-.016]],.058,coal);
      rail([[0,B-.168,dash+.18],[0,B-.069,dash+.186]],.028,steel,'alloy');
      rail([[0,B-.083,dash+.182],[0,B-.046,dash+.19]],.055,black,'trim',8);
      const centreMirror=wind(U-.038,0);
      rail([centreMirror,[0,centreMirror[1]-.075,centreMirror[2]+.04]],.012,black);
      block(0,centreMirror[1]-.072,centreMirror[2]+.047,.186,.053,.023,coal);
    }
    block(0,B-.193,C-.04,W*1.52,.345,.157,coal,'interior');
    if(open){
      strip(ring(16,-.766,.766),x=>[[x*W,B-.035,C-.172+.21*x*x],[x*W,B+.031,C-.171+.21*x*x],
        [x*W,B+.06,C-.109+.21*x*x],[x*W,B+.062,C+.019+.21*x*x],[x*W,B+.026,C+.081+.21*x*x],[x*W,B-.02,C+.086+.21*x*x]],black,'rubber');
      for(const s of [-1,1])rail([base(U,s),base(doorZ,s),base(C,s)],.024,coal,'rubber');
    }
  }

  // The roof wraps over the sill. A second curved rail runs over each
  // rear haunch on cars with a flying buttress.
  if(is('comet','c8','laferrari','sf90','jesko','p1','720s','revuelto','bolide'))for(const sign of [-1,1]){
    let prev;
    for(const t of ring(med?14:6,0,1)){
      const z=mix(V+.01,min(L-.23,C+.24),t),u=(1-t)**1.65;
      const span=mix(K*W,.73*W,t),crest=mix(topY(z,.74),H-.043,u)+sin(PI*t)*.044;
      const a=sign*span;
      const row=[[a-sign*.072,topY(z,.72),z],[a-sign*.051,crest,z],[a+sign*.022,crest-.004,z],[a+sign*.082,topY(z,.78),z]];
      if(prev)join(prev,row,is('bolide','p1','720s')?coal:paint,'coat',true);
      prev=row;
    }
  }

  if(med){
    for(const s of [-1,1]){
      const hood=ring(16,-L+.089,A-.019).map(z=>{
        const t=(z+L)/(L+A);
        return top(s*(.700+.082*t+.038*sin(PI*t)),z,.002);
      });
      if(id!=='mx5'){
        rail(hood,.005,0x20212a,'trim',3);
        const seam=ring(8,0,.704).map(x=>top(x*s,-L+.089,.002));
        rail(seam,.005,0x222129,'trim',3);
      }
      if(!mid&&!long){
        const seam=ring(10,C+.024,L-.074).map(z=>top((.636+.071*curve(C,L,z))*s,z,.002));
        rail(seam,.005,0x262331,'trim',3);
      }
    }
  }
  // Rockers, panel breaks, mirror housings and the side air ducts.
  for(const s of [-1,1]){
    const side=(z,y,out=.009)=>sidePoint(s,z,y,out);
    const flank=(pts,col=black,k='trim',ext=.016)=>fill(pts.map(([z,y])=>side(z,y,ext)),col,k);
    const front=F+arch+.043,rear=R-arch-.051;
    const x0=max(front,A+.016),x1=mid?min(doorZ,.422):doorZ;
    const ledge=skirt*.019;
    if(skirt||mid||is('r34','r35','gt3','civic','viper','m4','rs6','onyx','frost')){
      const lip=ring(9,front-.031,rear+.031).map(z=>side(z,floor+.066+.01*skirt,-.004));
      const outer=lip.map(([x,y,z])=>[x+s*(ledge+.014),y-.025,z]);
      const bottom=outer.map(([x,,z])=>[x+s*.004,floor-.011*skirt,z]);
      const color=mid||skirt||id==='gt3'?black:paint,key=color===black?'carbon':'coat';
      join(lip,outer,color,key);join(outer,bottom,color,key);
      join(bottom,bottom.map(([x,y,z])=>[x-s*.17,y+.006,z]),coal);
      for(const j of [0,lip.length-1])quad(lip[j],outer[j],bottom[j],[lip[j][0]-s*.095,floor,bottom[j][2]],color,key);
      if(skirt||id==='civic')rail(bottom,.016,accent,'coat',4);
    }
    const mount=max(F+.16,A+(U-A)*.34);
    const sy=topY(mount,.87)+.106;
    rail([base(mount,s),[s*W*1.058,sy,mount+.039]],.043,black);
    const mirror=(delta,rad)=>ring(hi?12:7).map(t=>[s*(W*1.062+.099*rad*cos(t)),sy+.016+rad*.051*sin(t)+.008*cos(t),mount+delta]);
    const glass=mirror(.113,.9);
    join(mirror(-.026,.1),mirror(.05,1),carbonRoof?black:paint,'coat',true);
    join(mirror(.05,1),glass,coal,'trim',true);
    fill(glass.slice(1),steel,'alloy');
    if(med){
      const door=(a,b,rearDoor=false)=>{
        const cut=[[a,topY(a,1)],[a+.019,.53],[a+.047,.356],[a+.069,.285],[a+.103,.266],
                   [mix(a,b,.45),.249],[b-.122,.255],[b-.076,.273],[b-.054,.306],
                   [b-.009,.492],[b+(rearDoor?.085:0),.683],[b+(rearDoor?.208:0),topY(b,1)]];
        const points=[];
        for(let j=1;j<cut.length;j++){
          const p=cut[j-1],q=cut[j];
          const steps=max(1,Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])/.093));
          for(let k=0;k<steps;k++)points.push(side(mix(p[0],q[0],k/steps),mix(p[1],q[1],k/steps),.002));
        }
        points.push(side(b+(rearDoor?.208:0),topY(b,1),.002));
        rail(points,.006,0x161923,'trim',3);
        const grip=ring(5,0,1).map(t=>side(b-(rearDoor?.052:.191)+.133*t,topY(b,1)-.069+.006*t,.005+.014*sin(t*PI)));
        rail(grip,.017,is('m5','cobalt','r34','mx5','sable')?chrome:coal,'alloy',5);
      };
      door(x0,x1);if(saloon)door(x1,rear,true);
      if(saloon||long){
        const line=ring(18,front-.076,rear+.066).map(z=>side(z,topY(z,1)-.148+.023*z,.001));
        rail(line,.008,id==='cobalt'?steel:paint,'coat',4);
      }
      if(id==='mx5'){
        for(const [z,h,c] of [[-L+.284,.333,0xfd8520],[L-.267,.345,0xc2151c]]){
          rail(ring(6,z-.058,z+.058).map(d=>side(d,h,.003)),.019,c,'light',5);
        }
      }
      if(id==='r34'||id==='frost')rail(ring(12,x0,rear).map(z=>side(z,.462+.011*z,.001)),.013,paint,'coat',4);
    }
    if(id==='gt3'){
      const p=R-arch-.03,h=topY(p,1);
      flank([[p-.193,h-.214],[p-.157,h-.048],[p-.108,h-.017],[p+.012,h-.001],[p-.014,h-.197],[p-.038,h-.231]],black,'trim',.013);
      rail(ring(11,x0,rear).map(z=>side(z,.257,.006)),.047,coal,'trim',4);
    }else if(id==='chiron'){
      flank([[.12,.233],[.68,.249],[.86,.39],[.972,.694],[.84,.794],[.592,.609]],0x09122b,'trim',.007);
      // The C-shaped metallic inlay hugs the glass, body shoulder and rocker.
      // Bridge the glass/body seam with a smooth interpolation, no hard-coded
      // elevated block and no centimetres of clearance from the side skin.
      const roofEdge=z=>{const p=wind(z,s*.992);return [p[0]+s*.007,p[1]+.003,p[2]]};
      const shoulder=(z,f)=>{
        const a=wind(z,s*.998),b=base(z,s);
        return a.map((v,i)=>mix(v,b[i],f)+(i===0?s*.007:i===1?.006:0))
      };
      const cShape=[...[-.102,.046,.196,.344,.48,.588].map(roofEdge),
        shoulder(.69,.38),shoulder(.791,.76),top(s*.94,.865,.007),
        side(.936,topY(.936,1)-.028,.008),side(.949,.735,.008),side(.913,.615,.008),side(.835,.471,.008),
        side(.720,.352,.008),side(.531,.264,.008),side(.313,.221,.008),side(.043,.204,.008),side(-.232,.194,.008),side(-.43,.191,.008)];
      rail(cShape,.022,chrome,'alloy',med?6:4);
    }else if(id==='r8'){
      flank([[.456,.249],[.807,.21],[1.04,.707],[.93,.867],[.546,.764]],coal,'carbon',.032);
      flank([[.37,.293],[.571,.341],[.734,.705],[.378,.643]]);
    }else if(mid){
      // Intakes follow the actual rear arch and rocker on both sides.
      const p=R-arch-.043,h=topY(p,1)-.044;
      let edge,blade;
      switch(id){
        case '720s':
          edge=[[.12,.202],[p-.115,.171],[p-.023,.352],[p-.154,.321],[.488,.225]];
          blade=[[.061,.698],[.327,.664],[.611,.651],[p,h]];break;
        case 'huracan':edge=[[.127,.216],[p-.109,.194],[p-.017,.379],[p-.201,.29]];break;
        case 'sf90':
          edge=[[.466,.67],[p-.152,h-.198],[p,h-.126],[p+.017,h],[.621,h-.039]];
          blade=[[.35,.704],[.511,.747],[p,h+.006]];break;
        case 'aventador':edge=[[.526,.312],[p-.129,.227],[p,h-.014],[.791,h-.041]];break;
        case 'revuelto':
          edge=[[.43,.362],[p-.147,.245],[p,h],[.822,h-.035]];
          blade=[[.303,.731],[.68,.653],[p-.151,.314],[p-.06,.293]];break;
        case 'c8':
          edge=[[.459,.565],[p-.132,.365],[p,h],[p-.29,h-.099]];
          blade=[[.25,.678],[.53,.699],[p-.095,h],[p,h]];break;
        case 'laferrari':edge=[[.444,.418],[p-.011,.503],[.843,.596],[.674,.624],[.545,.553]];break;
        case 'jesko':
          edge=[[.544,.309],[p-.117,.37],[p+.013,h-.059],[.825,h-.125]];
          blade=[[-.47,.439],[.23,.478],[.746,.628],[p,h]];break;
        case 'p1':
          edge=[[-.551,.307],[.154,.217],[p-.202,.253],[p-.081,.461],[p-.02,.607],[p-.079,h],[.646,.63],[.293,.461],[-.13,.341]];break;
        case 'bolide':edge=[[-.202,.194],[p-.094,.168],[p,h],[.672,.537]];break;
        case 'aurora':edge=[[.36,.277],[p-.061,.266],[p,h],[p-.151,h-.112],[.601,.482]];break;
        case 'comet':edge=[[.184,.254],[p-.079,.259],[p,h-.045],[.713,.689],[.443,.39]];break;
      }
      if(edge)flank(edge,black,'trim',.023);
      if(blade)rail(blade.map(([z,y])=>side(z,y,.036)),id==='c8'?.067:.035,is('c8','revuelto')?black:paint,'coat',5);
      if(is('bolide','jesko','aventador'))rail([side(-.461,.174,.021),side(p-.126,.168,.031),side(p,.181,.043)],.033,accent,'coat',5);
    }else if(is('m5','m4','r35','amg','viper','a110')){
      flank([[front,.35],[front+.24,.613],[front+.185,.699],[front,.72]]);
      for(let j=0;j<(id==='amg'?3:1);j++)rail([side(front,.533+.063*j,.029),side(front+.22,.591+.042*j,.032)],.02,steel,'alloy');
    }
    if(E==='side'){
      rail([side(R-.647,.215,.008),side(R-.552,.211,.103)],.128,steel,'alloy',10);
      rail([side(R-.554,.211,.101),side(R-.55,.211,.109)],.093,black,'rubber',10);
    }
  }


  // Turned section of the tyre, recessed wheel barrel, spokes, floating
  // caliper, hub and vented disc. Race view keeps the same rolling radius.
  const alloy=[id==='frost'?0xe2b15f:is('r34','r35','amg','viper','jesko','gt3','civic','bolide')?0x555c6b:0xb9c4cd,0xf3ca7e,0x8893ab,0x333b4c][wheels];
  const spokes=[S,6,10,5][wheels],split=wheels? wheels===3 : is('m4','m5','rs6','golf','r8','huracan','sf90','laferrari','bolide','p1','c8','pulse','comet');
  const brake=[null,0x46c2ed,0x6be382,0xe66121,0xb054ff,0xf5c428][kit.brakes]||[null,0x3de4fc,0xe87736,0x61fd77,0x815aff,0xff3038][gear]|| (is('bolide','r34','r35','chiron')?0x45baff:is('p1','sf90','jesko','gt3','aventador')?0xffac16:0xec3032);
  for(const s of [-1,1])for(const z of [F,R]){
    runningGear({side:s,y:r,z,radius:r});
    const outside=W-.029+.006*skirt;
    const tread=(z===R&&tier>=2?.306:.235)-(tier===0?.04:0);
    const rad=r*min(.853,(tier===0||open?.634:tier>=2?.774:.729)+.025*wheels);
    const arc=ring([14,21,32][lod]);
    const pt=(x,y,t)=>[s*(outside+x),r+y*cos(t),z+y*sin(t)];
    const circle=(x,y,steps=arc)=>steps.map(t=>pt(x,y,t));
    const lathe=(profile,col,k,smooth=true)=>{
      let prev;
      for(const [x,y] of profile){
        const row=circle(x,y);
        if(prev)join(prev,row,col,k,smooth);
        prev=row;
      }
    };
    lathe([[-tread,r*.8],[-tread+.019,r*.97],[-tread+.047,r],[-.041,r],[-.016,r*.965],[0,r*.86],[-.003,rad]],0x161920,'rubber');
    fill(circle(-tread,r*.85).slice(1),black,'rubber');
    lathe([[0,rad],[-.002,rad*.923],[-.061,rad*.916]],alloy,'alloy');
    fill(circle(-.065,rad*.942).slice(1),coal);
    if(hi){
      lathe([[.001,r*.911],[.001,r*.898]],0x303541,'rubber');
      for(let j=0;j<3;j++)lathe([[-.065-j*.061,r+.0008],[-.07-j*.061,r+.0008]],black,'rubber');
      lathe([[-.057,rad*.807],[-.047,rad*.806],[-.047,.061]],0x727983,'alloy');
      for(const ang of ring(18).slice(1)){
        const p=pt(-.046,rad*.683,ang);
        tri(p,pt(-.046,rad*.734,ang+.05),pt(-.046,rad*.695,ang+.101),coal);
      }
      const caliper={side:s,y:r,z,radius:r};
      runningGear(true); // caliper is fixed to the suspension
      block(s*(outside-.037),r,z+(z===R?-1:1)*rad*.708,.023,rad*.93,rad*.255,brake,'trim');
      runningGear(caliper);
    }
    for(let j=0;j<spokes;j++){
      const a=TAU*j/spokes;
      for(const dir of split?[-1,1]:[0]){
        const turn=dir*.158+(S%3-1)*.129;
        const half=split?.047:spokes<7?.129:.065;
        const face=[pt(-.015,.036,a-.355),pt(-.004,rad*.59,a+turn*.43-half*1.32),pt(-.003,rad*.965,a+turn-half),pt(-.003,rad*.965,a+turn+half),pt(-.004,rad*.59,a+turn*.43+half*1.32),pt(-.015,.036,a+.355)];
        if(hi){
          join(face,face.map(([x,y,z])=>[x-.023*s,y,z]),0x333744,'alloy');
          fill(face,alloy,'alloy');
        }else quad(face[0],face[2],face[3],face[5],alloy,'alloy');
      }
    }
    fill(circle(-.009,.054,ring(10)).slice(1),gear?brake:alloy,'alloy');
    if(rubber)lathe([[.003,r*.927],[.003,r*(.912-.008*rubber)]],rubber===5?accent:alloy,'alloy');
    if(hi){
      fill(circle(-.004,.031,ring(10)).slice(1),wheels===3?brake:coal);
      for(const a of ring(5).slice(1))block(...pt(-.004,.043,a),.012,.013,.013,chrome,'alloy');
    }
    runningGear(false);
    const lip=ring([9,15,23][lod],0,PI).map(t=>sidePoint(s,z-arch*cos(t),r+arch*sin(t),.004));
    join(lip,lip.map(([x,y,d])=>[x+s*.006,y+(y-r)*.034,z+(d-z)*1.035]),skirt>1||is('yaris','bolide')?black:paint,'coat',true);
  }

  if(id==='nomad'){
    // Open cargo box with a ribbed liner, rolled top edges and a tailgate.
    const a=C+.077,b=L-.118,h=.79;
    const row=(z,up=0)=>ring(10,-.75,.75).map(x=>top(x,z,up));
    const low=pts=>pts.map(([x,y,z])=>[x,h,z]);
    join(row(a),low(row(a)),coal,'rubber');join(low(row(b)),row(b),coal,'rubber');
    join(low(row(a)),low(row(b)),black,'rubber');
    for(const s of [-1,1]){
      const p=zs.filter(z=>z>=a&&z<=b).map(z=>top(.75*s,z));
      join(p,low(p),coal,'rubber');
      rail(p,.035,coal,'trim');
      if(med)for(let i=0;i<6;i++)rail([[s*(.052+.102*i),h+.005,a+.018],[s*(.052+.102*i),h+.005,b-.019]],.021,coal,'rubber');
    }
  }
  if(is('frost','ember')){
    const a=F+.016,b=A-.028,w=id==='ember'?.174:.291;
    const lip=ring(10,-1,1);
    const left=lip.map(x=>top(x*w,a+x*x*.064,.006));
    const right=lip.map(x=>top(x*w,a+x*x*.064,(id==='ember'?.052:.094)*(1-.917*x**6)));
    join(left,right,black,'trim');
    join(right,lip.map(x=>top(x*w*1.075,b,.006)),paint,'coat',true);
    rail(right,.011,paint,'coat');
  }
  if(is('titan','nomad')){
    for(const z of [F,R])for(const s of [-1,1]){
      const edge=(r2,off)=>ring(21,0,PI).map(t=>sidePoint(s,z-r2*cos(t),r+r2*sin(t),off));
      join(edge(arch,.016),edge(arch+.061,.012),coal,'rubber',true);
    }
    for(const s of [-1,1])rail([[s*.946,.268,F+arch],[s*W,.215,F+arch+.19],[s*W,.215,R-arch-.19],[s*.946,.268,R-arch]],.078,coal,'trim');
  }
  if(cooling){
    // Extra hot-air extractors on the hood and rear deck.
    for(const s of [-1,1])for(let i=0;i<cooling;i++){
      const z=F+.072+i*.062;
      const lip=[top(s*.51,z,.026),top(s*.72,z+.015,.026),top(s*.814,z+.035,.028)];
      join(lip,lip.map(([x,y,d])=>[x,y+.016,d+.041]),coal,'carbon');
      rail(lip,.012,steel,'alloy');
      const rear=ring(4,.34,.595).map(x=>facePoint(1,s*x,.316+.036*i,.062));
      rail(rear,.016,i===cooling-1?accent:coal,'trim');
    }
  }
  // Bumpers and aerodynamic devices conform to each end section.
  for(const end of [-1,1]){
    if(!skirt&&!mid&&!is('r34','r35','gt3','m4','m5','civic','amg','viper','rs6','vortex','frost','onyx'))continue;
    const path=ring(med?22:12,-1,1).map(x=>facePoint(end,x,.042,-.007));
    const edge=path.map(([x,y,z])=>[x*1.026,y-.013,z+end*(.033+.022*skirt)]);
    const bottom=edge.map(([x,y,z])=>[x*1.006,max(.049,y-.022-skirt*.011),z+end*.006]);
    join(path,edge,coal,'carbon');join(edge,bottom,coal,'carbon');
    join(bottom,bottom.map(([x,y,z])=>[x,y+.018,z-end*.29]),black);
    if(skirt>0)rail(bottom,.014,accent,'coat',4);
    if(skirt>1)for(const s of [-1,1]){
      for(let k=1;k<skirt;k++){
        const a=facePoint(end,s*.993,.18*k,.044);
        const b=sidePoint(s,end*(L-.345),a[1]+.088,.022);
        quad(a,[a[0]+s*.12,a[1],a[2]+end*.047],[b[0]+s*.091,b[1],b[2]],b,coal,'carbon');
      }
    }
  }
  if(tier>1||skirt||is('civic','m5','rs6','m4')){
    const fin=(tier>=2?3:2)+skirt;
    const curveRow=(t,e)=>ring(18,-.905,.905).map(x=>facePoint(1,x,t,e));
    join(curveRow(.013,.028),curveRow(.15+.025*skirt,.021),coal,'trim');
    for(let i=-fin;i<=fin;i++){
      const x=.63*i/fin;
      block(x,.132,L-.075-.075*x*x,.018,.092,.237,0x111625,'trim',.14);
    }
  }
  if(mid&&med)for(let i=0;i<6;i++){
    const z=mix(C+.041,L-.189,i/6);
    block(0,centre(z)+.038,z,.83-.035*i,.03,.076,coal,'carbon',.27);
  }
  if(is('onyx','comet','viper','mustang','challenger','gt3','jesko','bolide','aventador','p1','laferrari')){
    for(const s of [-1,1]){
      const gt=id==='gt3';
      const u=gt?.362:id==='bolide'?.535:.307,d=is('viper','mustang')?.17:.172;
      let prev;
      for(const f of ring(med?9:5,0,1)){
        const z=mix(-L+(gt?.44:.356),A-(gt?.22:.208),f);
        const a=gt?u-d+f*.072:u-d+f*.029,b=gt?u+d+f*.08:u+d-f*.026;
        const row=ring(med?5:2,a,b).map(x=>top(x*s,z+(x-u)*.18,.009));
        if(prev)join(prev,row,0x12151a,'carbon',true);
        prev=row;
      }
      if(med)for(let i=1;i<=3;i++){
        const f=i/4,z=mix(-L+(gt?.465:.399),A-.24,f);
        const a=gt?u-d+f*.072:u-d+f*.029,b=gt?u+d+f*.08:u+d-f*.026;
        const rib=ring(5,a+.012,b-.01).map(x=>top(x*s,z+(x-u)*.18,.016));
        rail(rib,.018,gt?coal:steel,'trim',4);
      }
      if(gt){
        for(let i=0;i<4;i++){
          const z=F-.183+i*.074;
          const vent=ring(5,.717,.916).map(x=>top(x*s,z+.046*(x-.7),.012));
          join(vent,vent.map(([x,y,z])=>[x,y+.013,z+.045]),black,'carbon');
        }
      }
    }
  }
  if(is('sable','onyx','viper','bolide','jesko','p1','chiron')){
    const wide=is('viper','onyx','sable')?.193:.023;
    for(const s of [-1,1]){
      for(const region of [zs.filter(z=>z<=A),zs.filter(z=>z>=C),glassZ.filter(z=>z>=U&&z<=V)]){
        const stripe=(z,x)=>region[0]>=U&&region[0]<C?wind(z,s*x):top(s*x,z);
        const row=x=>region.map(z=>{const p=stripe(z,x);p[1]+=.013;return p});
        join(row(.013),row(wide+.018),is('jesko')?accent:id==='sable'?0xe8dfce:coal,'coat');
        if(id==='viper'&&s===1)join(row(.216),row(.274),accent,'coat');
      }
    }
  }
  if(is('bolide','jesko','p1','laferrari')){
    const scoop=(z,w,h)=>{
      const y=wind(z,0)[1]+.009;
      return ring(hi?14:9).map(t=>[w*cos(t),y+h*(.57+.98*sin(t)),z]);
    };
    const roof=V-.245;
    let rim=scoop(roof,.11,.052);
    fill(scoop(roof-.002,.092,.041).slice(1),black,'trim');
    join(scoop(roof,.092,.041),rim,steel,'alloy');
    for(const [z,w,h] of [[roof+.175,.131,.059],[V+.041,.109,.067],[mix(V,C,.34),.083,.07],[mix(V,C,.69),.071,.043],[C,.04,.012]]){
      const next=scoop(z,w,h);join(rim,next,id==='jesko'?paint:coal,'coat',true);rim=next;
    }
    if(id==='bolide')for(const s of [-1,1]){
      const a=[s*.008,H+.047,V+.01],b=[s*.013,D-.028,C+.092];
      quad(a,[s*.014,H+.179,L-.586],[s*.017,D+.16,L-.049],b,0x142034,'coat');
    }
  }
  if(mid||is('viper','gt3','r35','amg')){
    // Tapered diffuser with fins running up into the undercut tail.
    const pts=ring(med?14:8,-.889,.889);
    const aft=(x,k)=>facePoint(1,x,.061+.029*x*x,k);
    const top=pts.map(x=>aft(x,.084)),low=top.map(([x,y,z])=>[x,y-.029,z-.036]);
    join(pts.map(x=>aft(x,-.115)),top,coal,'carbon');
    join(top,low,coal,'carbon');
    for(const x of [-.838,-.42,.42,.838]){
      const [a,b,c]=aft(x,.062);
      const fin=d=>[[a+d,b-.027,c-.297],[a+d,b-.039,c+.02],[a+d,b-.005,c+.051],[a+d,b+.102,c+.008],[a+d,b+.042,c-.274]];
      const l=fin(.009),r=fin(-.009);
      fill(l,coal,'carbon');fill(r,coal,'carbon');join([...l,l[0]],[...r,r[0]],black,'trim');
    }
  }
  // Stock bridge, arch, ducktail, swan neck, and high mount. A purchased
  // wing replaces the stock piece and keeps model-specific mounting points.
  if(wing||G){
    const style=wing?wing===1?1:wing===2?2:3:G;
    const hatch=long&&!wing,street=!wing&&is('frost','civic');
    const high=(!wing&&is('viper','jesko','bolide')?id==='viper'?.31:.326:street?id==='frost'?.265:.229:[0,.027,.184,.411,.32,.49][style])+(wing?.029*wing:0);
    const z=hatch?V+.115:L-(style===1?.102:.178);
    const y=(hatch?H-.061:topY(z,.695))+high;
    const hW=W*(hatch?.734:street?.822:style===3||style===5?.999:.863)+wing*.048;
    const deep=hatch?.227:street?.178:[0,.131,.211,.289,.191,.358][style];
    const points=ring(style===4?22:12,-1,1).map(x=>[hW*x,y-(style===4?.211*x**6:style===5?-.048*x*x:.019*x*x),z-.108*x*x]);
    const rows=[[0,-.54],[.035,-.37],[.047,.51],[.009,.512],[0,-.54]].map(([h,k])=>points.map(([x,y,z])=>[x,y+h,z+k*deep]));
    for(let i=1;i<rows.length;i++)join(rows[i-1],rows[i],style===4||style===2||style===1||id==='frost'&&!wing?paint:coal,style>=3&&style!==4?'carbon':'coat');
    for(const s of [-1,1]){
      const t=style===4?.96:style===2?.78:style===1?.71:street?id==='frost'?.874:.535:.465;
      const x=s*hW*t,zc=z-.108*t*t;
      const y0=hatch?wind(zc,s*.91)[1]:topY(zc,x/width(zc))-.012;
      const y1=y-(style===4?.199*t**6:style===5?-.048*t*t:.019*t*t);
      const post=(xx)=>[[xx,y0,zc-(street?.123:.139)],[xx,y0,zc+.024],[xx,y1+.022,zc+.061],[xx,y1+.022,zc-(street?.016:.035)]];
      const a=post(x-.019),b=post(x+.019);
      const support=style<=2||style===4||street&&id==='frost'?paint:coal;
      join([...a,a[0]],[...b,b[0]],support,'coat');
      for(const p of [a,b])quad(...p,support,'coat');
      if(!street&&(style===3||style===5)){
        const tip=points[s>0?points.length-1:0];
        const plate=d=>[[-.544,-.04],[-.418,.054],[.483,.102],[.613,.074],[.512,-.063],[-.418,-.08]]
          .map(([z,h])=>[tip[0]+s*d,tip[1]+h*(1+.078*wing),tip[2]+z*deep]);
        const a=plate(-.009),b=plate(.009),color=is('gt3','viper','jesko')?black:accent;
        fill(a,color,'coat');fill(b,color,'coat');join([...a,a[0]],[...b,b[0]],color,'coat');
        if(id==='gt3')rail([[x,y0,zc-.24],[x,y1+.134,zc-.28],[x,y1+.063,zc]],.061,coal,'carbon');
      }
    }
  }
  if(kit.patrol){
    // Wraparound door stripe, mounting rail and two separately lit pods.
    for(const s of [-1,1]){
      const row=y=>ring(16,F+arch+.01,R-arch-.013).map(z=>sidePoint(s,z,y,.011));
      join(row(.535),row(.72),0x203b78,'coat');
      join(row(.735),row(.768),0x2769db,'coat');
      rail([[s*.49,H-.065,.1],[s*.452,H+.034,.1]],.067,coal,'trim');
      block(s*.264,H+.087,.104,.506,.088,.153,s<0?0xee163b:0x205aff,'light');
    }
    block(0,H+.029,.1,1.069,.044,.164,black);
  }
  optics({id,plan,lod,paint,accent,top,facePoint,fill,join,quad,rail,block});
  return finish();
}
