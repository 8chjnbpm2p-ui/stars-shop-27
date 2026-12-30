// Cars use metres, +Y up, +Z toward the tail. The axle is parallel to X.
// Rotation is distance-based, so braking, countdown, pause and spectating
// use the same phase without accumulating frame-rate-dependent drift.
const tau=2*Math.PI;
export function wheelAngle(distance,radius){
  return distance!==0&&Number.isFinite(distance)&&Number.isFinite(radius)&&radius>0?-(distance/radius)%tau:0;
}
export function wheelTransform(wheel,distance){
  const angle=wheelAngle(distance,wheel.radius),c=Math.cos(angle),s=Math.sin(angle);
  const {y,z}=wheel;
  return {angle,y:y-c*y+s*z,z:z-s*y-c*z};
}
// Wheel centres measured in metres from the licensed normalized meshes.
// Imported material batches can also contain an axle, bumper or caliper:
// only triangles inside the matching wheel envelope are allowed to roll.
const axles={
  mustang:[-1.36,.36,1.38,.36],amg:[-1.40,.34,1.25,.34],
  sable:[-1.44,.35,1.335,.35],aurora:[-1.235,.355,1.425,.37],
  comet:[-1.145,.355,1.555,.36],r34:[-1.38,.325,1.28,.325],
  challenger:[-1.545,.36,1.425,.36],ember:[-1.155,.28,1.30,.28],
  pulse:[-1.545,.375,1.375,.375],onyx:[-1.63,.33,1.12,.33],
  r8:[-1.20,.34,1.435,.34],p1:[-1.20,.32,1.47,.33],
  r35:[-1.43,.37,1.36,.37],nomad:[-1.575,.35,1.195,.35],
  aventador:[-1.235,.34,1.445,.355],vortex:[-1.245,.38,1.54,.375],
  titan:[-1.39,.38,1.31,.38],specter:[-1.35,.335,1.57,.335],
  chiron:[-1.32,.37,1.415,.375],mirage:[-1.31,.33,1.37,.33],
  mx5:[-1.19,.30,1.13,.30],frost:[-1.275,.315,1.055,.315]
};
function inferredAxles(groups){
  const out=[];
  for(const end of [-1,1]){
    const zs=[];
    for(const g of groups)if(g.wheel)for(let i=0;i<g.position.length;i+=3){
      const p=g.position;if(Math.abs(p[i])>.3&&p[i+2]*end>.3&&p[i+1]<.075)zs.push(p[i+2]);
    }
    if(!zs.length)return null;
    zs.sort((a,b)=>a-b);const z=zs[zs.length>>1];
    let h=0;
    for(const g of groups)if(g.wheel)for(let i=0;i<g.position.length;i+=3){
      const p=g.position;if(Math.abs(p[i])>.3&&Math.abs(p[i+2]-z)<.4&&p[i+1]<.87)h=Math.max(h,p[i+1]);
    }
    out.push(z,Math.max(.23,Math.min(.43,h/2)));
  }
  return out;
}
export function splitRollingGroups(id,groups){
  const a=axles[id]||inferredAxles(groups);if(!a)return groups.map(g=>({...g,originalWheel:g.wheel,wheel:null}));
  const wheels=[-1,1].flatMap(side=>[0,2].map(n=>({side,z:a[n],y:a[n+1],radius:a[n+1]})));
  return groups.flatMap(g=>{
    // A material group marked as a wheel can include stationary trim.
    if(!g.wheel||g.role==='trim')return [{...g,originalWheel:g.wheel,wheel:null}];
    const slices=Array.from({length:5},()=>[]);
    for(let i=0;i<g.position.length;i+=9){
      const p=g.position,x=(p[i]+p[i+3]+p[i+6])/3,z=(p[i+2]+p[i+5]+p[i+8])/3;
      const n=(x>0?2:0)+(z>0?1:0),w=wheels[n];
      let fits=Math.abs(x)>.36;
      for(let j=i;j<i+9&&fits;j+=3){
        if(p[j]*w.side<.29||Math.hypot(p[j+1]-w.y,p[j+2]-w.z)>w.radius+.075)fits=false;
      }
      slices[fits?n:4].push(i);
    }
    return slices.flatMap((indices,n)=>{
      if(!indices.length)return [];
      const position=new Float32Array(indices.length*9),normal=new Float32Array(position.length),color=new Float32Array(position.length),uv=new Float32Array(indices.length*6);
      indices.forEach((i,j)=>{
        position.set(g.position.subarray(i,i+9),j*9);normal.set(g.normal.subarray(i,i+9),j*9);
        color.set(g.color.subarray(i,i+9),j*9);uv.set(g.uv.subarray(i/3*2,i/3*2+6),j*6);
      });
      return [{...g,originalWheel:true,position,normal,color,uv,triangles:indices.length,wheel:n<4?wheels[n]:null}];
    });
  });
}
