import assert from 'node:assert/strict';
import {routes,curve,gradeAt,derivative,elevation,roadRot,pathAt,spansBetween,landmarkAt} from '../sim.js';
import {sector} from '../route-map.js';

for(const [id,r] of routes.entries()){
  const length=Math.min(30000,r.length*2);
  const sections=spansBetween(r,0,length);
  assert(sections.some(s=>s.type==='bridge')&&sections.some(s=>s.type==='tunnel'));
  for(const [i,s] of sections.entries()){
    assert(i===0||sections[i-1].finish<s.start);
    for(const z of [s.start,s.start+.005,(s.start+s.finish)/2,s.finish-.005]){
      assert.equal(landmarkAt(r,z),s.type);
    }
    assert.equal(landmarkAt(r,s.finish),'');
  }
  assert(spansBetween(r,length+500,length).length===0);
  for(const wide of [false,true]){
    const {points,marks,length:d}=sector(id,wide);
    assert(points.every((x,j)=>x===curve(j*d/(points.length-1),r)));
    assert(marks.every(([a,b,k])=>a>=0&&b<=d&&b>a&&landmarkAt(r,(a+b)*.5)===k));
  }
  let turn=0,grade=0,gap=0,maxGap=0;
  for(let s=-40;s<length;s+=4){
    const epsilon=.001;
    const diff=f=>(f(s+epsilon,r)-f(s-epsilon,r))/(epsilon*2);
    assert(Math.abs(diff(curve)-derivative(s,r))<1e-6);
    assert(Math.abs(diff(elevation)-gradeAt(s,r))<1e-6);
    const rot=Math.abs(roadRot(s,60,r));
    grade=Math.max(grade,Math.abs(gradeAt(s,r)));
    turn=Math.max(turn,rot);
    gap=rot>.12||landmarkAt(r,s)?0:gap+4;maxGap=Math.max(gap,maxGap);
    const path=pathAt(r,s);
    // The carrier slab sits 17 cm below the chord under a hill.
    assert((path.y(4)+path.y(-4))*.5<.16);
    assert(Math.abs(path.x(4)+path.x(-4))<.54);
  }
  assert(grade<.28&&turn<.97&&turn>.53&&maxGap<140,r.location);
  console.log(r.location,sections.length,'spans, max 60m heading change',Math.round(turn*180/Math.PI),'deg, peak grade',grade.toFixed(3),'longest open straight',maxGap+'m');
}
console.log('PASS eight routes, tangents, bridges, portals, map and road clearance');
