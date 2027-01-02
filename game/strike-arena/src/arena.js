// World coordinates are metres. Camera forward at yaw 0 is -Z.
// One geometric definition drives rendering, movement, shot tests and the radar.
export const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
export const damp=(a,b,rate,dt)=>a+(b-a)*-Math.expm1(-rate*dt);
export const angle=a=>Math.atan2(Math.sin(a),Math.cos(a));
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export const R=.395, HEIGHT=1.94;
export const EYE=1.64;
export const eye=p=>p.y+EYE-.55*p.duck;
export const forward=(yaw,pitch=0)=>({x:Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:-Math.cos(yaw)*Math.cos(pitch)});
export function random(seed){
  let s=seed|0;
  return ()=>{s=s+0x6D2B79F5|0;let a=Math.imul(s^s>>>15,1|s);a^=a+Math.imul(a^a>>>7,61|a);return ((a^a>>>14)>>>0)/4294967296};
}
const hill=(x,z,w,d,h,rx,rz)=>({x,z,w,d,h,rx,rz});
function terrace(p,x,z){
  return Math.max(0,Math.min(1,1-(Math.abs(x-p.x)-p.w)/p.rx,1-(Math.abs(z-p.z)-p.d)/p.rz))*p.h;
}
export function ground(map,x,z){
  let y=0;
  for(const p of map.hills)y=Math.max(y,terrace(p,x,z));
  return y;
}
export function createMap(practice=false){
  const map={practice,w:practice?14:22,d:practice?18:27,
    hills:practice?[]:[hill(0,0,4.6,4.2,1.55,4.5,4.6),hill(-19,0,3,7.2,2.6,5.4,8.4),hill(19,0,3,7.2,2.6,5.4,8.4)],
    solids:[],pads:[[],[]],goals:[]};
  function block(x,z,w,d,h,kind='cargo',facing=1){
    const y=ground(map,x,z);
    const b={x,z,w,d,h,y,kind,facing,top:y+h,left:x-w/2,right:x+w/2,front:z-d/2,back:z+d/2};
    map.solids.push(b);
    return b;
  }
  if(practice){
    for(const x of [-12,12])block(x,1,3,3,2.95,'post');
    for(const x of [-8,8])block(x,6,3,1.4,1.22,'guard');
    for(const x of [-10,10])block(x,-12,3.6,2.8,2.1,'cargo');
    map.pads[0].push({x:0,z:13});
    map.pads[1].push(...[[-7,-6],[0,-11],[7,-5],[-4,0],[4,1]].map(([x,z])=>({x,z})));
    return map;
  }
  // The north and south halves are point-symmetric. Offset the openings
  // so no straight ray joins the two starting formations.
  block(0,0,3.55,3.55,3.35,'reactor');
  for(const s of [-1,1]){
    const b=(x,z,w,d,h,k)=>block(s*x,s*z,w,d,h,k,s);
    b(3.5,2.85,1.75,2.12,1.17,'guard');
    b(-3.7,1.65,1.53,2.56,1.94,'shard');
    b(9.9,4.42,2.1,6.2,3.9,'pylon');
    b(9.55,-3.68,2.24,2.62,1.43,'cargo');
    b(-18.85,3.75,4,2.62,2.95,'booth');
    b(16.98,1.05,1.78,3.1,1.14,'guard');
    b(6.45,11.8,7.55,2.48,3.42,'booth');
    b(-5.68,12.35,5.8,2.8,2.5,'cargo');
    b(-1.37,10.5,2.38,1.75,1.14,'guard');
    b(13.38,15.23,3.35,3.27,2.44,'cargo');
    b(-16.3,16.95,6.44,2.25,3.65,'pylon');
    b(2.17,18.9,7.92,2.2,3.13,'booth');
    b(-7.32,19.3,3.43,3.07,2.4,'cargo');
    b(10.21,21.82,3.42,2.65,1.5,'cargo');
    b(20.9,18.93,2.16,2.77,3.6,'post');
    b(-20.97,11.45,2.06,2.92,3.3,'post');
    const team=s===1?0:1;
    for(const [x,z] of [[-3.25,22.65],[-10.85,22.32],[7.68,23.42],[1.53,23.72],[15.2,23.28],[-17.15,22.34],[18.54,23],[-12.5,25.15],[10.37,25.03],[-1,25.35],[-5.94,23.52],[5.2,21.94]]){
      map.pads[team].push({x:s*x,z:s*z});
    }
    for(const [x,z] of [[-19.5,0],[13,4],[6.8,1],[0,4.7],[2,8.8],[-11.25,11.48],[10.65,17],[-4,15.65],[15,7.5],[-7,6]]){
      map.goals.push({x:s*x,z:s*z});
    }
  }
  return map;
}
export function free(map,x,z,r=R){
  if(Math.abs(x)>map.w-r||Math.abs(z)>map.d-r)return false;
  for(const b of map.solids){
    const dx=x-clamp(x,b.left,b.right),dz=z-clamp(z,b.front,b.back);
    if(dx*dx+dz*dz<r*r-1e-7)return false;
  }
  return true;
}
// The simulation uses 1/60 s steps, with substeps for external displacements.
export function moveBody(map,p,dx,dz){
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.18));
  for(let k=0;k<steps;k++){
    p.x+=dx/steps;p.z+=dz/steps;
    for(let pass=0;pass<3;pass++){
      let changed=false;
      p.x=clamp(p.x,R-map.w,map.w-R);p.z=clamp(p.z,R-map.d,map.d-R);
      for(const b of map.solids){
        if(p.x<=b.left-R||p.x>=b.right+R||p.z<=b.front-R||p.z>=b.back+R)continue;
        const x=p.x-clamp(p.x,b.left,b.right),z=p.z-clamp(p.z,b.front,b.back);
        const rr=x*x+z*z;
        if(rr>=R*R||rr<1e-10)continue;
        const m=R/Math.sqrt(rr)-1;
        p.x+=x*m;p.z+=z*m;changed=true;
      }
      if(!changed)break;
    }
  }
}
// Entry distance into an axis-aligned volume, including grazing rays.
function hitBox(b,o,v,max){
  let a=0,c=max;
  if(Math.abs(v.x)<1e-8){if(o.x<b.left||o.x>b.right)return max}
  else{
    const x=(b.left-o.x)/v.x,u=(b.right-o.x)/v.x;
    a=Math.max(a,Math.min(x,u));c=Math.min(c,Math.max(x,u));
    if(a>c)return max;
  }
  if(Math.abs(v.z)<1e-8){if(o.z<b.front||o.z>b.back)return max}
  else{
    const z=(b.front-o.z)/v.z,u=(b.back-o.z)/v.z;
    a=Math.max(a,Math.min(z,u));c=Math.min(c,Math.max(z,u));
    if(a>c)return max;
  }
  if(o.y+v.y*a<=b.top)return a;
  if(v.y<0){const t=(b.top-o.y)/v.y;if(t<=c)return t}
  return max;
}
// A plateau and its four ramps form one convex volume. Clip the ray
// against the top and four sloped planes, avoiding per-pixel sampling.
function hitHill(b,o,v,max){
  let a=0,c=max;
  for(let i=0;i<5;i++){
    const sign=i%2?1:-1;
    const slope=i===0?0:(i<3?b.h/b.rx:b.h/b.rz);
    const q=o.y-b.h+(i<3?(o.x-b.x)*sign-b.w:(o.z-b.z)*sign-b.d)*slope;
    const dq=v.y+(i<3?v.x:v.z)*slope*sign;
    if(dq>1e-8)c=Math.min(c,-q/dq);
    else if(dq< -1e-8)a=Math.max(a,-q/dq);
    else if(q>0)return max;
    if(a>c)return max;
  }
  return a;
}
export function obstruction(map,o,v,max=120){
  if(v.y< -1e-7)max=Math.min(max,-o.y/v.y);
  if(Math.abs(v.x)>1e-7)max=Math.min(max,(Math.sign(v.x)*map.w-o.x)/v.x);
  if(Math.abs(v.z)>1e-7)max=Math.min(max,(Math.sign(v.z)*map.d-o.z)/v.z);
  for(const b of map.solids)max=hitBox(b,o,v,max);
  for(const b of map.hills)max=hitHill(b,o,v,max);
  return max;
}
export function visible(map,p,t,height=.72){
  const a={x:p.x,y:eye(p),z:p.z};
  const v={x:t.x-a.x,y:t.y+(HEIGHT-t.duck*.56)*height-a.y,z:t.z-a.z};
  return obstruction(map,a,v,1)>=.99999;
}
export function capsule(o,v,p,r=.397){
  const bottom=p.y+.34,top=p.y+HEIGHT-.33-p.duck*.56;
  const x=o.x-p.x,z=o.z-p.z,b=x*v.x+z*v.z,c=x*x+z*z-r*r;
  const a=v.x*v.x+v.z*v.z,h=b*b-a*c;
  if(h<0)return Infinity;
  if(a>1e-9){
    const t=(-b-Math.sqrt(h))/a;
    if(t>0&&o.y+t*v.y>=bottom&&o.y+t*v.y<=top)return t;
  }
  let first=Infinity;
  for(const y of [o.y-bottom,o.y-top]){
    const f=b+y*v.y,d=f*f-c-y*y;
    if(d>=0){const t=-f-Math.sqrt(d);if(t>0)first=Math.min(first,t)}
  }
  return first;
}
// Distinct routes are cached per destination. Diagonal connections and
// path smoothing both test the swept radius, not just the centre line.
export class Nav{
  constructor(map){
    this.map=map;this.nodes=[];this.index=new Map();this.fields=new Map();
    let id=0;
    for(let z=1-map.d;z<map.d;z++)for(let x=1-map.w;x<map.w;x++){
      if(!free(map,x,z,R+.25))continue;
      const n={x,z,i:id++,neighbors:[]};this.nodes.push(n);this.index.set(x+z*128,n);
    }
    for(const n of this.nodes)for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const other=this.index.get(n.x+i+(n.z+j)*128);
      if((i||j)&&other&&this.clear(n,other))n.neighbors.push(other);
    }
  }
  closest(p){
    const n=this.index.get(Math.round(p.x)+Math.round(p.z)*128);
    if(n)return n;
    let best,dist=Infinity;
    for(const q of this.nodes){
      const d=(p.x-q.x)**2+(p.z-q.z)**2;
      if(d<dist){best=q;dist=d}
    }
    return best;
  }
  clear(a,b){
    const v={x:b.x-a.x,z:b.z-a.z,y:0},o={x:a.x,z:a.z,y:0};
    for(const w of this.map.solids){
      const r=R+.04;
      if(hitBox({left:w.left-r,right:w.right+r,front:w.front-r,back:w.back+r,top:10},o,v,1)<1)return false;
    }
    return true;
  }
  field(goal){
    const end=this.closest(goal);
    if(this.fields.has(end.i))return this.fields.get(end.i);
    const step=new Int16Array(this.nodes.length).fill(-1);
    const queue=[end];step[end.i]=end.i;
    for(let i=0;i<queue.length;i++){
      const node=queue[i];
      for(const edge of node.neighbors){
        if(step[edge.i]!==-1)continue;
        step[edge.i]=node.i;queue.push(edge);
      }
    }
    if(this.fields.size>=32)this.fields.delete(this.fields.keys().next().value);
    this.fields.set(end.i,step);
    return step;
  }
  steer(p,goal){
    const field=this.field(goal);
    let n=this.closest(p);
    for(let i=0;i<6;i++){
      const next=this.nodes[field[n.i]];
      if(!next||next===n||!this.clear(p,next))break;
      n=next;
    }
    return n;
  }
}
