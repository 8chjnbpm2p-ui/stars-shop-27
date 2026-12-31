// Original control points in metres. Two continuous derivatives at every
// join, including the loop in endless mode. Skyline, events and traffic do
// not share a period, so the next crossing has a different approach.
const layouts={
  tokyo:{
    step:81,
    turns:[0,5,-36,19,41,-24,-22,26,4,8,-33,28,35,1,-18,-12,32,-19,-34,28,19,-13,32,0],
    climb:[0,1,4,1,-3,-5,1,6,7,2,-2,1,4,3,0,1,5,8,3,-1,-4,-3,2,0],
    cycle:1952,
    spans:[['viaduct',104,88],['tunnel',304,144],['bridge',568,192],['viaduct',896,88],
      ['tunnel',1064,96],['bridge',1368,216],['viaduct',1712,88]]
  },
  coast:{
    step:96,
    turns:[0,0,-12,18,44,-28,23,19,-32,-39,21,52,8,-25,10,2,-43,32,44,-31,-11,11,18,0],
    climb:[1,3,6,8,1,-4,-1,6,11,9,2,-2,-1,5,10,7,-2,-5,0,6,2,-3,-2,0],
    cycle:2336,
    spans:[['bridge',-24,248],['tunnel',408,128],['bridge',720,304],['flyover',1136,88],
      ['tunnel',1384,184],['bridge',1752,240],['viaduct',2112,88]]
  },
  la:{
    step:88,
    turns:[0,7,33,-19,-5,48,-12,-42,-10,23,-26,9,42,31,-20,-26,30,-10,-44,28,12,-8,9,0],
    climb:[0,2,7,4,-3,0,6,6,0,-3,4,7,1,-2,0,2,1,7,4,0,-6,-2,1,0],
    cycle:2160,
    spans:[['bridge',72,192],['flyover',384,88],['tunnel',680,144],['gallery',896,64],['viaduct',1000,88],
      ['bridge',1264,224],['gallery',1584,72],['tunnel',1744,120],['flyover',1968,88]]
  },
  nyc:{
    step:74,
    turns:[0,8,26,-24,-37,9,11,-13,21,28,-22,-25,27,-12,24,1,-14,-18,31,19,-9,-18,7,0],
    climb:[0,-3,-6,-5,1,5,6,3,-1,-3,-1,3,6,2,-3,-5,0,3,5,6,-1,-3,-2,0],
    cycle:1824,
    spans:[['tunnel',64,144],['bridge',352,216],['viaduct',688,88],['tunnel',936,240],
      ['bridge',1312,176],['viaduct',1616,88]]
  },
  alps:{
    step:82,
    turns:[0,-7,13,25,-16,-23,21,-29,-33,26,15,-30,15,38,-19,-10,29,-18,-29,30,18,0,-19,0],
    climb:[0,4,11,10,4,-3,-7,-6,4,9,10,3,-7,-10,-4,4,12,14,7,1,-6,-9,-5,0],
    cycle:2240,
    spans:[['tunnel',296,96],['bridge',528,168],['tunnel',840,176],['bridge',1256,192],
      ['tunnel',1496,120],['bridge',1840,208]]
  },
  port:{
    step:89,
    turns:[0,4,36,-26,-37,8,38,-31,-12,29,13,-20,-23,19,43,-32,-41,13,3,23,-16,17,-13,0],
    climb:[0,4,6,1,-1,-4,1,6,7,3,-4,-3,1,6,4,1,-2,0,4,8,4,-2,-3,1],
    cycle:2112,
    spans:[['bridge',-40,240],['viaduct',312,88],['gallery',472,72],['tunnel',608,136],['bridge',848,296],
      ['flyover',1264,88],['bridge',1488,208],['tunnel',1872,104]]
  },
  dubai:{
    step:115,
    turns:[0,-7,-52,37,52,-35,25,39,-36,-60,1,35,-28,7,63,-32,-16,24,-39,49,31,-27,-16,0],
    climb:[0,1,4,9,4,-3,-2,2,7,10,2,-2,-7,-5,0,4,8,8,3,-2,4,4,0,-1],
    cycle:2608,
    spans:[['flyover',88,96],['gallery',248,72],['bridge',376,256],['gallery',712,88],['viaduct',864,88],
      ['tunnel',1072,208],['flyover',1472,88],['bridge',1776,320],['viaduct',2320,88],['gallery',2472,64]]
  },
  polar:{
    step:85,
    turns:[0,8,-21,35,10,-32,14,23,-29,-46,23,17,-31,32,25,-11,13,-20,-44,33,41,-29,-13,0],
    climb:[0,-4,-8,-4,3,8,8,3,-2,0,4,0,-7,-8,1,7,3,-4,-7,-1,3,6,1,0],
    cycle:2192,
    spans:[['tunnel',24,216],['bridge',344,192],['tunnel',640,328],['bridge',1112,224],
      ['tunnel',1464,160],['tunnel',1800,280]]
  }
};

function spline(values,step){
  const n=values.length;
  const spans=values.map((b,i)=>{
    const a=values[(i+n-1)%n],c=values[(i+1)%n],d=values[(i+2)%n];
    return [(a+4*b+c)/6,(c-a)/2,(a-2*b+c)/2,(d-3*c+3*b-a)/6];
  });
  return (station,slope=false)=>{
    const v=station/step,k=Math.floor(v),u=v-k,p=spans[(k%n+n)%n];
    return slope?(p[1]+u*(2*p[2]+3*u*p[3]))/step:p[0]+u*(p[1]+u*(p[2]+u*p[3]));
  };
}
export const courses=Object.fromEntries(Object.entries(layouts).map(([id,c])=>{
  const [kind,start,length]=c.spans[0];
  const landmarks=c.spans.map(([type,at,size])=>({type,at,end:at+size}));
  return [id,{x:spline(c.turns,c.step),y:spline(c.climb,c.step),landmarks,cycle:c.cycle,
    primary:[kind,c.cycle,length,start]}];
}));

// Include the previous cycle where the starting line is on a bridge.
export function spansBetween(route,from,to){
  const result=[],c=courses[route.location];
  if(!c||!Number.isFinite(from)||!Number.isFinite(to)||to<=from)return result;
  for(let n=Math.floor((from-c.primary[3])/c.cycle);n*c.cycle+c.primary[3]<to;n++){
    for(const {type,at,end} of c.landmarks){
      const start=n*c.cycle+at,finish=n*c.cycle+end;
      if(start<to&&finish>from)result.push({type,start,finish});
    }
  }
  return result;
}
export function landmarkAt(route,s){
  const c=courses[route.location];
  if(!c)return '';
  const x=s-Math.floor((s-c.primary[3])/c.cycle)*c.cycle;
  for(const section of c.landmarks){
    if(section.at>x)break;
    if(section.end>x)return section.type;
  }
  return '';
}
