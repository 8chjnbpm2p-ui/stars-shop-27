// Shared source geometry for the turntable, active driver and software poses.
// LOD 2: trimmed interior and running gear. LOD 1: exterior. LOD 0: silhouette,
// optical signatures and kit. All batches are transient, never one mesh per part.
import * as T from '../../game2/three.module.js';
import {plans} from './coachwork.js?v=1';
import {optics} from './optics.js?v=1';

const {sin,cos,abs,sqrt,pow,PI,min,max,exp}=Math, TAU=2*PI;
const mix=(a,b,f)=>a+(b-a)*f, clamp=f=>min(1,max(0,f));
const blend=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
const curve=(a,b,t)=>{const f=clamp((t-a)/(b-a));return f*f*(3-2*f)};
const black=0x080b11,coal=0x171c25,steel=0x87929f,chrome=0xe1eafd,ice=0xe4faff,red=0xff1027;
const ring=(n,begin=0,end=TAU)=>Array.from({length:n+1},(_,i)=>mix(begin,end,i/n));

function builder(lod,plan,drop){
  let rolling=false;
  const {L,N,D,W}=plan;
  const groups={},colors=new Map();
  function tri(a,b,c,color,key='flat',smooth=false){
    if(lod<2&&!['coat','carbon','glass','light'].includes(key))key='flat';
    if(!colors.has(color))colors.set(color,new T.Color(color));
    const col=colors.get(color);
    const g=groups[key]??={xyz:[],rgb:[],uv:[],points:new Map()};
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
    return Object.entries(groups).map(([key,b])=>{
      // Shape the overhangs across all adjacent panels together. Include the
      // grille surrounds, pipes and lighting so they stay seated at every LOD.
      for(let j=0;j<b.xyz.length;j+=3){
        const x=b.xyz[j],y=b.xyz[j+1],z=b.xyz[j+2],u=abs(z);
        if(u<=L-.49)continue;
        const h=z<0?N:D,t=(y-.12)/(h-.12);
        const w=curve(L-.49,L-.048,u)*(1-curve(1,1.28,t));
        const corner=curve(.531,.934,abs(x)/W);
        const inset=.072*curve(.44,.01,t)+.086*curve(.64,1,t);
        const nose=(z<0?.092:.077)*corner;
        b.xyz[j+2]+=Math.sign(z)*w*(.049-inset-nose);
        b.xyz[j]*=1-w*(.066*curve(.38,0,t)+.045*curve(.81,1,t));
        b.xyz[j+1]+=w*.032*curve(.17,0,t);
      }
      const geo=new T.BufferGeometry();
      for(const [att,buffer,n] of [['position',b.xyz,3],['color',b.rgb,3],['uv',b.uv,2]])
        geo.setAttribute(att,new T.Float32BufferAttribute(buffer,n));
      geo.computeVertexNormals();
      const norm=geo.attributes.normal.array;
      const v=new T.Vector3(),tmp=new T.Vector3();
      for(const offsets of b.points.values()){
        v.set(0,0,0);
        for(const i of offsets)v.add(tmp.fromArray(norm,i));
        if(v.lengthSq()<.0001)continue;
        v.normalize();
        for(const i of offsets)v.toArray(norm,i);
      }
      return {key,geo};
    });
  }
  return {tri,quad,join,fill,block,rail,finish,runningGear:on=>{rolling=on}};
}

export function collectionCar(car,kit,lod){
  const {id,color:paint,tier}=car, plan=plans[id];
  const {L,W,H,F,R,r,N,B,D,A,U,V,C,K,T:taper,I,S,E,G}=plan;
  const {bodykit:skirt,spoiler:wing,wheels}=kit, hi=lod===2, med=lod>0;
  const {cooling=0,gear=0,stance=0,rubber=0}=kit;
  const {tri,quad,join,fill,block,rail,finish,runningGear}=builder(lod,plan,stance*.0048);
  const is=(...names)=>names.includes(id);
  const open=id==='mx5', long=is('rs6','golf','yaris','matiz'), saloon=is('m5','cobalt','rs6','golf','matiz','civic');
  const mid=tier>=2&&!is('r35','amg','viper','gt3');
  const carbonRoof=is('bolide','p1','laferrari','sf90','jesko','c8','yaris','m4','m5','revuelto','720s');
  const accent=is('jesko')?0xb9fc39:is('viper','civic','golf','gt3')?0xeb1a2d:paint;
  const floor=.142-(tier*.014),arch=r+.029;
  const sideRamp=z=>curve(F-.02,F+.91,z)*(1-curve(R-.91,R+.02,z));
  const width=z=>W*(1-(1-taper)*(1-curve(-L,F+.04,z))-(1-(long?.88:tier>=2?.855:.873))*curve(R,L,z)-I*sideRamp(z));
  const noseRound=tier>=2?.145:.101;
  const endZ=(z,x)=>z+noseRound*(1-curve(-L,F-.22,z))*x*x-.094*curve(R+.18,L,z)*x*x;
  const hump=(z,a,f)=>exp(-(((z-a)/f)**2));
  const centre=z=>mix(mix(N,B,1-(1-clamp((z+L)/(A+L)))**1.42),D,curve(A,L,z))
    -(mid?.082:.021)*hump(z,F,.49)+(mid?.021:0)*hump(z,R,.7);
  const fender=z=>max(centre(z)-.03+(mid?.116:.043)*hump(z,F,.65)+(.032+I)*hump(z,R,.61),
    (2*r+.128)*max(hump(z,F,.62),hump(z,R,.62)));
  const topY=(z,x)=>mix(centre(z),fender(z),curve(.35,.831,abs(x)))-.087*curve(.825,1,abs(x));
  const top=(x,z,up=0)=>[x*width(z),topY(z,x)+up,endZ(z,x)];
  function sill(z){
    const dz=min(abs(z-F),abs(z-R));
    return dz>arch+1e-6?floor:r+sqrt(max(0,arch*arch-dz*dz));
  }
  const sideX=(z,y)=>{
    const t=clamp((topY(z,1)-y)/max(.04,topY(z,1)-floor));
    return width(z)*(1-.077*curve(.12,.77,t)*sideRamp(z)-.052*curve(.77,1,t)
      +.021*sin(t*PI*1.57)+.009*curve(.89,1,t));
  };
  const sidePoint=(s,z,y,out=0)=>[s*(sideX(z,y)+out),y,endZ(z,1)];
  const facePoint=(s,x,t,extra=0)=>{
    const z=s*L,y=mix(floor,topY(z,x),t);
    return [sideX(z,y)*x,y,endZ(z,x)+s*extra];
  };
  // Split strips at the exact tangent points and at both wheel arches. The
  // tyre openings are true holes through the shell, including at low detail.
  const stations=[-L,L,A,U,V,C];
  for(const a of [F,R]){
    for(const t of ring([8,14,26][lod],0,PI))stations.push(a-arch*cos(t));
    stations.push(a-arch-.002,a+arch+.002);
  }
  for(let i=1,n=[16,30,52][lod];i<n;i++)stations.push(mix(-L,L,i/n));
  const zs=stations.sort((a,b)=>a-b).filter((z,i,a)=>!i||z-a[i-1]>.00005);
  const ts=hi?[0,.18,.37,.5,.62,.7,.78,.846,.91,.965,1]:[0,.37,.59,.78,.89,.965,1];
  const ys=med?[0,.078,.18,.32,.455,.575,.654,.76,.84,.933,1]:[0,.13,.41,.6,.807,.94,1];
  for(const s of [-1,1]){
    let prev;
    for(const z of zs){
      const low=sill(z),upper=topY(z,1);
      const roof=ts.map(x=>top(x*s,z));
      const wall=ys.map(f=>sidePoint(s,z,mix(low,upper,f)));
      wall[wall.length-1]=roof.at(-1);
      const edge=[wall[0],[s*(width(z)-.34),low-.01,z]];
      if(prev){
        const nz=(prev.z+z)*.5;
        const dark=id==='chiron'&&nz>.72||id==='bolide'&&nz>.33||id==='jesko'&&nz>1.8;
        const jacket=dark?0x111a2e:paint;
        for(let i=1;i<ts.length;i++){
          if(abs(ts[i])<.761&&nz>A+.048&&nz<(open?C-.02:C-.08))continue;
          const core=(id==='bolide'&&ts[i]<=.59)||(mid&&nz>C&&ts[i]<.60&&nz<L-.19);
          quad(prev.roof[i-1],prev.roof[i],roof[i],roof[i-1],core?coal:jacket,core?'carbon':'coat',true);
        }
        // Side winding follows the crown to avoid a dark stripe at the shoulder.
        join(wall,prev.wall,jacket,'coat',true);
        join(prev.edge,edge,black,'rubber');
        if(low>floor+.01)quad(prev.edge[1],edge[1],[s*(width(z)-.34),floor,z],[s*(width(prev.z)-.34),floor,prev.z],black,'rubber');
      }
      prev={roof,wall,edge,z};
    }
    for(const sign of [-1,1]){
      let last;
      for(const t of ys){
        const row=ts.map(x=>facePoint(sign,x*s,t));
        if(last)join(last,row,(id==='bolide'||id==='chiron')&&sign===1?0x101626:paint,'coat',true);
        last=row;
      }
    }
  }
  block(0,floor,.0,W*1.31,.043,L*1.875,black);


  // Greenhouse: continuous crown, raked glass, pillars, separate sill and
  // window rails. Drop the roof entirely for the open NA.
  const darkGlass=hi?0x648698:0x21354a,frame=carbonRoof?coal:paint;
  const doorZ=saloon?.11:min(R-arch-.12,V+.097);
  const roofAt=z=>z<U?1-pow(1-clamp((z-A)/(U-A)),1.62):z>V?1-pow(clamp((z-V)/(C-V)),long?1.91:is('gt3','a110','p1','r8','supra')?1.81:1.48):1;
  const base=(z,s)=>top(s*.858,z,.013);
  function crown(z,s){
    const f=roofAt(z),b=base(z,s);
    const y=H-.039-.031*((z-(U+V)*.5)/(.41+(V-U)*.51))**2;
    return [mix(b[0],s*K*W,f),mix(b[1],y,f),z];
  }
  const wind=(z,x)=>{
    const s=x<0?-1:1,v=abs(x),b=crown(z,s),f=roofAt(z);
    const height=mix(topY(z,x*.858)+.012,H-.032*hump(z,U,.27)-.028*hump(z,V,.34),f);
    return [b[0]*v,mix(height,b[1],v*v),z];
  };
  const screenZ=[A,U,V,C,doorZ,doorZ-.064, ...(saloon?[R-.05,R-.109]:[])].filter(z=>z>=A&&z<=C);
  for(const [a,b] of [[A,U],[U,V],[V,C]]){
    for(let i=1,n=hi?9:med?5:3;i<n;i++)screenZ.push(mix(a,b,i/n));
  }
  const glassZ=screenZ.sort((a,b)=>a-b).filter((z,i,a)=>!i||z-a[i-1]>.0001);
  for(const s of [-1,1]){
    let prev;
    const outline=[],lower=[];
    for(const z of glassZ){
      if(open&&z>U+.0001)break;
      const row=[0,.31,.63,.82,.907,1].map(x=>wind(z,x*s));
      const a=base(z,s),b=row.at(-1);
      outline.push(b);lower.push(a);
      if(prev){
        const t=(z+prev.z)*.5;
        const windscreen=t<U,rear=t>V;
        const closed=t>V+(C-V)*(long?.80:mid?.20:.44)||t<A+.06;
        for(let i=1;i<row.length;i++){
          const window=(windscreen||rear)&&i<5;
          quad(prev.row[i-1],prev.row[i],row[i],row[i-1],window?darkGlass:frame,window?'glass':'coat',true);
        }
        if(!open){
          const post=(t>doorZ-.064&&t<doorZ)||(saloon&&t>R-.109&&t<R-.05);
          quad(prev.a,a,b,prev.b,closed?frame:post?black:darkGlass,closed?'coat':post?'trim':'glass',true);
        }
      }
      prev={row,a,b,z};
    }
    if(med){
      rail(outline,open?.042:.024,frame,'coat');
      rail(lower,.018,id==='chiron'?chrome:black);
      rail(glassZ.filter(z=>z<=U).map(z=>wind(z,s*.907)),.017,black);
    }
    if(open)rail([wind(U,0),wind(U,s*.6),wind(U,s)],.042,black);
    if(id==='rs6')rail([[s*.63,H-.01,U+.07],[s*.63,H+.041,U+.22],[s*.63,H+.04,V-.12],[s*.63,H-.03,V+.056]],.039,steel,'alloy');
  }
  if(!hi&&!open){
    // Opaque panes on race LOD. Close off the sill under the rear glass.
    block(0,B-.11,(A+C)*.5,1.23*W,.084,C-A,black);
  }
  if(hi||open){
    const seatZ=min(R-.29,U+(V-U)*.59+.11),dash=A+(U-A)*.54;
    const trim=is('supra','a110','chiron')?0xc28a52:0x252837;
    block(0,floor+.135,(A+C)*.5,1.51*W,.24,C-A,black,'interior');
    block(0,B-.097,(A+dash)/2,W*1.48,.146,dash-A+.11,coal,'interior',.05);
    block(0,.525,(seatZ+dash)/2,.244,.178,seatZ-dash+.05,coal,'carbon');
    block(0,.657,seatZ-.135,.122,.09,.276,trim,'interior');
    block(0,.789,dash+.022,.31,.137,.025,0x111b29,'trim');
    if(hi)for(let j=0;j<3;j++)block(-.056,(B-.173)+j*.023,dash+.035,.086+j*.019,.009,.012,0x90c7ef,'light');
    for(const s of [-1,1]){
      const x=s*W*.41,h=H-.112;
      for(const side of [-1,1]){
        block(x+side*.179,(h+.47)/2,seatZ,.069,h-.47,.202,trim,'interior',-.5);
        rail([[x+side*.163,.462,seatZ-.372],[x+side*.163,.51,seatZ-.124],[x+side*.157,h-.092,seatZ+.03]],.033,accent);
      }
      block(x,.454,seatZ-.174,.36,.103,.446,trim,'interior');
      block(x,(h+.39)/2,seatZ,.327,h-.39,.118,coal,'interior');
      block(x,h-.09,seatZ+.018,.223,.19,.154,trim,'interior');
      if(open)rail(ring(14,0,PI).map(t=>[x+.19*cos(t),.796+.344*sin(t),seatZ+.167]),.048,steel,'alloy');
      const edge=glassZ.map(z=>base(z,s));
      join(edge,edge.map(([x,,z])=>[x,.35,z]),coal,'interior');
    }
    const st=[-W*.414,B-.09,dash+.151];
    rail(ring(18).map(t=>[st[0]+.151*cos(t),st[1]+.139*sin(t),st[2]-.051*sin(t)]),.031,black);
    for(const t of [0,PI,PI*1.5])rail([st,[st[0]+.144*cos(t),st[1]+.135*sin(t),st[2]-.054*sin(t)]],.032,steel);
    block(...st,.099,.081,.063,coal);
    block(0,.579,C-.112,W*1.52,.503,.238,coal,'interior');
    if(open)block(0,.767,C-.192,W*1.43,.06,.39,black,'rubber');
  }

  // The roof wraps over the sill. A second curved rail runs over each
  // rear haunch on cars with a flying buttress.
  if(is('c8','laferrari','sf90','jesko','p1','720s','revuelto','bolide'))for(const sign of [-1,1]){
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

  // Rockers, panel breaks, mirror housings and the side air ducts.
  for(const s of [-1,1]){
    const side=(z,y,out=.009)=>sidePoint(s,z,y,out);
    const flank=(pts,col=black,k='trim',ext=.016)=>fill(pts.map(([z,y])=>side(z,y,ext)),col,k);
    const front=F+arch+.043,rear=R-arch-.051;
    const x0=max(front,A+.016),x1=mid?min(doorZ,.422):doorZ;
    const ledge=skirt*.025,dy=skirt*.016;
    const sillPts=[front,(front+rear)*.5,rear].map(z=>side(z,floor+.087+.017*skirt,ledge));
    const lip=sillPts.map(([x,,z])=>[x+s*.045,floor-dy,z]);
    join(sillPts,lip,mid||skirt?black:paint,mid||skirt?'carbon':'coat');
    if(skirt||id==='civic')rail(lip,.027,accent,'coat');
    const mount=max(F+.16,A+(U-A)*.34);
    const sy=topY(mount,.87)+.106;
    rail([base(mount,s),[s*W*1.058,sy,mount+.039]],.043,black);
    const mirror=(delta,rad)=>ring(hi?12:7).map(t=>[s*(W*1.062+.099*rad*cos(t)),sy+.016+rad*.051*sin(t)+.008*cos(t),mount+delta]);
    const glass=mirror(.113,.9);
    join(mirror(-.026,.1),mirror(.05,1),carbonRoof?black:paint,'coat',true);
    join(mirror(.05,1),glass,coal,'trim',true);
    fill(glass.slice(1),steel,'alloy');
    if(med){
      const door=(a,b)=>{
        const cut=[[a,topY(a,1)],[a+.099,.29],[b-.111,.258],[b,.48],[b,topY(b,1)]];
        rail(cut.map(([z,y])=>side(z,y)),.009,0x323040,'trim',4);
        rail([side(b-.196,topY(b,1)-.081),side(b-.049,topY(b,1)-.081)],.023,is('m5','cobalt','r34')?chrome:coal);
      };
      door(x0,x1);if(saloon)door(x1,rear);
      const crease=[x0,(x0+x1)*.5,x1,rear].map(z=>side(z,topY(z,1)-.043,.002));
      rail(crease,.009,paint,'coat');
    }
    if(id==='chiron'){
      flank([[.06,.225],[.85,.24],[1.05,.706],[.82,.855],[.593,.609]],0x09122b);
      const cShape=[[s*.596,H-.025,-.02],[s*.683,H-.072,.508],[s*.819,1.046,.79],side(.901,.926,.026),side(.937,.791,.037),side(.91,.659,.046),side(.834,.476,.05),side(.713,.354,.053),side(.52,.253,.055),side(.17,.205,.071),side(-.43,.177,.077)];
      rail(cShape,.068,chrome,'alloy',8);
    }else if(id==='r8'){
      flank([[.456,.249],[.807,.21],[1.04,.707],[.93,.867],[.546,.764]],coal,'carbon',.032);
      flank([[.37,.293],[.571,.341],[.734,.705],[.378,.643]]);
    }else if(mid||id==='gt3'){
      const a=is('p1','720s','laferrari','bolide')?-.53:is('huracan','c8','aventador','revuelto','jesko')?-.24:.30;
      const p=R-arch-.044,lim=topY(p,1)-.045;
      const edge=[[a,.29],[p-.067,.21],[p,lim-.026],[p-.131,lim],[(a+p)*.59,.485]];
      flank(edge,black,'trim',.027);
      if(is('c8','jesko','bolide','revuelto','aventador','sf90','p1','720s'))rail(edge.slice(0,4).map(([z,y])=>side(z,y,.061)),.054,id==='revuelto'||id==='c8'?black:accent,'coat');
      if(hi)for(let j=0;j<4;j++)rail([side(p-.246,.337+j*.052,.042),side(p-.06,.35+j*.052,.045)],.009,coal);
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
  const alloy=[is('r34','r35','amg','viper','jesko','gt3','civic','bolide')?0x555c6b:0xb9c4cd,0xf3ca7e,0x8893ab,0x333b4c][wheels];
  const spokes=[S,6,10,5][wheels],split=wheels? wheels===3 : is('m4','m5','rs6','golf','r8','huracan','sf90','laferrari','bolide','p1','c8');
  const brake=[null,0x3de4fc,0xe87736,0x61fd77,0x815aff,0xff3038][gear]|| (is('bolide','r34','r35','chiron')?0x45baff:is('p1','sf90','jesko','gt3','aventador')?0xffac16:0xec3032);
  for(const s of [-1,1])for(const z of [F,R]){
    runningGear(true);
    const outside=W-.006+.006*skirt;
    const tread=(z===R&&tier>=2?.306:.235)-(tier===0?.04:0);
    const rad=r*min(.853,(tier===0||open?.634:tier>=2?.774:.729)+.025*wheels);
    const arc=ring([12,20,36][lod]);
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
      block(s*(outside-.037),r,z+(z===R?-1:1)*rad*.708,.023,rad*.93,rad*.255,brake,'trim');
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
    const lip=ring(hi?26:med?14:8,0,PI).map(t=>sidePoint(s,z-arch*cos(t),r+arch*sin(t),.004));
    join(lip,lip.map(([x,y,d])=>[x+s*.006,y+(y-r)*.034,z+(d-z)*1.035]),skirt>1||is('yaris','bolide')?black:paint,'coat',true);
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
    const path=ring(med?18:10,-1,1).map(x=>facePoint(end,x,.036,.044+.034*skirt));
    const bottom=path.map(([x,y,z])=>[x*1.047,y-.046-skirt*.016,z+end*.026]);
    join(path,bottom,coal,'carbon');
    join(bottom,bottom.map(([x,y,z])=>[x,y+.018,z-end*.39]),black);
    if(skirt>0)rail(bottom,.021,accent,'coat');
    if(skirt>1)for(const s of [-1,1]){
      for(let k=1;k<skirt;k++){
        const a=facePoint(end,s*.993,.18*k,.044);
        const b=sidePoint(s,end*(L-.345),a[1]+.088,.022);
        quad(a,[a[0]+s*.12,a[1],a[2]+end*.047],[b[0]+s*.091,b[1],b[2]],b,coal,'carbon');
      }
    }
  }
  if(!long)for(const s of [-1,1]){
    const profile=ring(10,0,1).map(f=>[s*(.43+f*.567),.32+.177*f*f]);
    const row=(offset,t)=>profile.map(([x,y])=>facePoint(1,x,y+t,offset));
    join(row(.009,0),row(.047,-.052),paint,'coat',true);
    join(row(.047,-.052),row(.023,-.089),tier>1?coal:paint,'coat',true);
  }
  if(tier>1||skirt||is('civic','m5','rs6','m4')){
    const fin=(tier>=2?3:2)+skirt;
    const curveRow=(t,e)=>ring(18,-.905,.905).map(x=>facePoint(1,x,t,e));
    join(curveRow(.013,.069),curveRow(.15+.025*skirt,.064),coal,'trim');
    for(let i=-fin;i<=fin;i++){
      const x=.63*i/fin;
      block(x,.132,L-.075-.075*x*x,.018,.092,.237,0x111625,'trim',.14);
    }
  }
  if(mid&&med)for(let i=0;i<6;i++){
    const z=mix(C+.041,L-.189,i/6);
    block(0,centre(z)+.038,z,.83-.035*i,.03,.076,coal,'carbon',.27);
  }
  if(is('viper','mustang','challenger','gt3','jesko','bolide','aventador','p1','laferrari')){
    for(const s of [-1,1]){
      const u=is('bolide','gt3')?.535:.307,d=is('viper','mustang')?.17:.192;
      fill([[u-d,-L+.326],[u+d,-L+.525],[u+d*.81,A-.208],[u-d*.7,A-.317]].map(([x,z])=>top(s*x,z,.019)),0x12151a,'carbon');
      if(med)for(let i=1;i<=3;i++){
        const z=mix(-L+.54,A-.24,i/4);
        rail([top(s*(u-d*.67),z,.026),top(s*(u+d*.87),z,.031)],.028,id==='gt3'?coal:steel);
      }
    }
  }
  if(is('viper','bolide','jesko','p1','chiron')){
    const wide=id==='viper'?.193:.023;
    for(const s of [-1,1]){
      for(const region of [zs.filter(z=>z<=A),zs.filter(z=>z>=C),glassZ.filter(z=>z>=U&&z<=V)]){
        const stripe=(z,x)=>region[0]>=U&&region[0]<C?wind(z,s*x):top(s*x,z);
        const row=x=>region.map(z=>{const p=stripe(z,x);p[1]+=.013;return p});
        join(row(.013),row(wide+.018),is('jesko')?accent:coal,'coat');
        if(id==='viper'&&s===1)join(row(.216),row(.274),accent,'coat');
      }
    }
  }
  if(is('bolide','jesko','p1','laferrari','gt3')){
    const y=H+.063;
    block(0,y-.046,V-.107,.234,.119,.379,coal,'carbon',-.112);
    block(0,y-.018,V-.3,.175,.068,.023,black);
    const a=[0,y-.007,V-.135],b=[0,centre(C),C+.248];
    rail([a,b],.091,coal,'carbon');
    if(id==='bolide')for(const s of [-1,1])quad(a,[s*.023,y+.102,L-.619],[s*.023,D+.246,L-.05],b,0x142034,'coat');
  }
  // Stock bridge, arch, ducktail, swan neck, and high mount. A purchased
  // wing replaces the stock piece and keeps model-specific mounting points.
  if(wing||G){
    const style=wing?wing===1?1:wing===2?2:3:G;
    const hatch=long&&!wing,high=[0,.054,.228,.463,.361,.509][style]+(wing?.031*wing:0);
    const z=hatch?V+.25:L-(style===1?.102:.178);
    const y=(hatch?H-.082:topY(z,.695))+high;
    const hW=W*(hatch?.78:style===3||style===5?1.065:.863)+wing*.048;
    const deep=[0,.153,.242,.334,.207,.39][style];
    const points=ring(style===4?22:12,-1,1).map(x=>[hW*x,y-(style===4?.211*x**6:style===5?-.144*x*x:.019*x*x),z-.108*x*x]);
    const rows=[[0,-.54],[.042,-.37],[.062,.51],[.014,.512],[0,-.54]].map(([h,k])=>points.map(([x,y,z])=>[x,y+h,z+k*deep]));
    for(let i=1;i<rows.length;i++)join(rows[i-1],rows[i],style===4||style===2||style===1?paint:coal,style>=3&&style!==4?'carbon':'coat');
    for(const s of [-1,1]){
      const t=style===4?.96:style===2?.78:style===1?.71:.465;
      const x=s*hW*t,zc=z-.108*t*t;
      const y0=hatch?wind(zc,s*.91)[1]:topY(zc,x/width(zc))-.012;
      const y1=y-(style===4?.199*t**6:0);
      const post=(xx)=>[[xx,y0,zc-.15],[xx,y0,zc+.046],[xx,y1+.046,zc+.092],[xx,y1+.046,zc-.034]];
      const a=post(x-.031),b=post(x+.031);
      join([...a,a[0]],[...b,b[0]],style<=2||style===4?paint:coal,'coat');
      for(const p of [a,b])quad(...p,style<=2||style===4?paint:coal,'coat');
      if(style===3||style===5){
        const tip=points[s>0?points.length-1:0];
        block(tip[0],tip[1]+.003,tip[2],.029,.18+.022*wing,deep*1.19,id==='gt3'?black:accent,'coat',.124);
        if(id==='gt3')rail([[x,y0,zc-.24],[x,y1+.134,zc-.28],[x,y1+.063,zc]],.061,coal,'carbon');
      }
    }
  }
  optics({id,plan,lod,paint,accent,top,facePoint,fill,join,quad,rail,block});
  return finish();
}
