// All distances are metres, times seconds, velocities metres per second.
// This module owns the rules, never reads the DOM, and runs identically on both renderers.
export const lanes=[-5.4,-1.8,1.8,5.4];
export const routes=[
  {name:['Неоновый порт','Neon bandargohi'],length:2400,seed:7027,reach:47,gap:78,spacing:111},
  {name:['Северная эстакада','Shimoliy estakada'],length:4200,seed:382,reach:53,gap:68,spacing:96},
  {name:['Бесконечный город','Cheksiz shahar'],length:Infinity,seed:4421,reach:51,gap:72,spacing:104}
];
export const limit=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
export function randomSource(seed){
  let n=seed>>>0;
  return ()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296);
}
const fall=(x,t)=>Math.max(0,x-t);
export const curve=s=>16*Math.sin(s*.008)+6*Math.sin(s*.014+1.8)+28*Math.sin(s*.0034);
const derivative=s=>.128*Math.cos(s*.008)+.084*Math.cos(s*.014+1.8)+.0952*Math.cos(s*.0034);
export function bend(s,z){
  // Player-centric coordinates, subtract the tangent at the current car location.
  return (curve(s+z)-curve(s)-z*derivative(s))*.92;
}
export function roadRot(s,z){return (derivative(s)-derivative(s+z))*.92}
export class Race{
  constructor(id=0){
    this.id=id;this.route=routes[id];this.random=randomSource(this.route.seed);
    this.lane=1;this.x=lanes[1];this.vel=0;this.speed=24;this.d=0;this.time=0;
    this.gap=this.route.gap;this.nitro=62;this.boost=false;this.impact=0;
    this.invul=0;this.pulse=0;this.score=0;this.clean=0;this.crashes=0;this.passed=0;
    this.chain=0;this.chainTime=0;this.rivalV=23;this.done='';this.events=[];
    this.cars=[];this.cells=[];this.rows=0;this.next=102;this.fill();
  }
  get level(){return this.id===2?Math.min(1.5,this.d/4200):this.d/this.route.length}
  get remaining(){return Math.max(0,this.route.length-this.d)}
  get points(){return Math.floor(this.d)+this.score}
  fill(){
    // No full-width blockades. Cars in a wave share a speed, and a safe lane is
    // reserved for the charge cell. Stop placing traffic just before the finish.
    while(this.next<this.d+390 && this.next<this.route.length-18){
      const r=this.random,l=[0,1,2,3];let n=this.rows++;
      for(let i=3;i>0;i--){let j=Math.floor(r()*(i+1));[l[i],l[j]]=[l[j],l[i]]}
      if(n===0) l.splice(0,4,1,3,2,0);
      const v=16+(this.id===1?1:0);
      const count=n===0?1:(r()<(this.id===1?.71:.45)+this.level*.15?2:1);
      for(let i=0;i<count;i++){
        this.cars.push({z:this.next+i*7,x:lanes[l[i]],v,type:Math.floor(r()*5),passed:false,hit:false});
      }
      if(n%2===0)this.cells.push({z:n===0?61:this.next-21,x:lanes[l[2]],taken:false});
      this.next+=this.route.spacing+Math.round(r()*18)-13*this.level;
    }
  }
  steer(dir){
    if(!this.done)this.lane=limit(this.lane+Math.sign(dir),0,3);
  }
  getPoliceX(){return Math.sin(this.time*.84)*2.65+this.x*.32}
  step(dt,keys={}){
    if(this.done)return;
    // Substeps keep contact tests stable on a slow phone or after a dropped frame.
    dt=limit(dt,0,.12);
    while(dt>1e-8 && !this.done){const t=Math.min(dt,1/90);this.advance(t,keys);dt-=t}
  }
  advance(t,keys){
    this.time+=t;
    for(const n of ['impact','invul','pulse','chainTime'])this[n]=fall(this[n],t);
    if(!this.chainTime)this.chain=0;
    const nitro=!!keys.boost && !keys.brake && this.nitro>0 && (this.boost||this.nitro>4);
    if(nitro&&!this.boost)this.events.push('boost');
    this.boost=nitro;
    this.nitro=limit(this.nitro+t*(nitro?-30:1.25),0,100);
    const target=keys.brake?16:this.route.reach+(nitro?24:0);
    this.speed+=limit((target-this.speed)*2.05,-29,nitro?28:10.5)*t;
    this.d+=this.speed*t;
    const dx=lanes[this.lane]-this.x;
    this.vel+=limit(dx*110-this.vel*19,-104,104)*t;
    this.vel=limit(this.vel,-13.5,13.5);
    this.x=limit(this.x+this.vel*t,-5.58,5.58);
    const pressure=this.id===2?1+this.level*2.8:(this.id===1?1.8:.85)+this.level*.9;
    this.rivalV+=limit((this.route.reach+pressure-this.rivalV)*2,-22,10.2)*t;
    this.gap=limit(this.gap+t*(this.speed-this.rivalV),0,110);
    for(const c of this.cars){
      c.z+=c.v*t;
      const z=c.z-this.d,lateral=Math.abs(c.x-this.x);
      if(c.z>=this.route.length-4)c.passed=true;
      if(c.hit)c.x+=Math.sign(c.x||1)*t*3.1;
      if(c.passed)continue;
      if(!this.invul&&Math.abs(z)<4.08 && lateral<1.86){
        this.invul=1.65;this.impact=.64;this.crashes++;this.chain=this.chainTime=0;
        this.speed=Math.max(19,this.speed*.57);this.nitro=Math.max(0,this.nitro-12);
        this.gap-=this.id===1?21:17;c.passed=c.hit=true;c.v=10;
        // Nudge into a free neighbouring lane on impact.
        const from=lanes.indexOf(c.x);
        const free=[from-1,from+1].filter(i=>i>=0&&i<4&&!this.cars.some(a=>a!==c&&!a.passed&&a.x===lanes[i]&&Math.abs(a.z-this.d)<17));
        if(free.length)this.lane=free.sort((a,b)=>Math.abs(a-this.lane)-Math.abs(b-this.lane))[0];
        this.events.push('crash');
      }else if(z< -4.1){
        c.passed=true;this.passed++;this.score+=60;
        if(!this.invul && lateral<4.3){
          this.clean++;this.chain=Math.min(5,this.chain+1);this.chainTime=5.5;
          this.score+=120*this.chain;this.nitro=Math.min(100,this.nitro+7);
          this.gap=Math.min(110,this.gap+3.1);this.events.push('near');
        }
      }
    }
    for(const a of this.cells)if(!a.taken&&Math.abs(a.z-this.d)<2.35&&Math.abs(a.x-this.x)<1.56){
      a.taken=true;this.pulse=.4;this.score+=225;this.gap=Math.min(110,this.gap+5);
      this.nitro=Math.min(100,this.nitro+31);this.events.push('cell');
    }
    if(this.cars[0]?.z<this.d-25)this.cars.shift();
    if(this.cells[0]?.z<this.d-15)this.cells.shift();
    this.fill();
    if(this.gap<=0){this.gap=0;this.done='caught'}
    else if(this.d>=this.route.length){this.d=this.route.length;this.done='escape'}
    if(this.done)this.events.push(this.done);
  }
}
