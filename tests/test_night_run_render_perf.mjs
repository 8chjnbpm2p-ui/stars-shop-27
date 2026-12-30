import assert from 'node:assert/strict';
import {pathAt,curve,derivative,elevation,gradeAt,bend,rise,roadRot,routes} from '../game/night-run/sim.js';

// Renderer sample reuse must be exact, even for negative road offsets,
// very distant routes and a new player position. The physics formulas stay
// untouched; memoization is scoped to a single pathAt sampler.
const samples=[-7.75,-4.3,0,0.007,16,53.032,145.6,200];
for(const route of routes)for(const d of [0,195.32,13000.045]){
  const path=pathAt(route,d);
  for(const z of samples){
    assert.equal(path.x(z),bend(d,z,route));
    assert.equal(path.y(z),rise(d,z,route));
    assert.equal(path.yaw(z),roadRot(d,z,route));
    assert.equal(path.pitch(z),Math.atan(gradeAt(d+z,route)-gradeAt(d,route)));
    assert.equal(path.x(z),bend(d,z,route));
    assert.equal(path.y(z),rise(d,z,route));
  }
  assert.equal(pathAt(route,d+.1).x(16),bend(d+.1,16,route));
}
const sin=Math.sin,cos=Math.cos;
let trig=0;
Math.sin=(...args)=>{trig++;return sin(...args)};
Math.cos=(...args)=>{trig++;return cos(...args)};
function counters(fn){
  trig=0;let checksum=0;
  const path=fn();
  for(let i=0;i<16;i++)for(const z of samples)checksum+=path.x(z)+path.y(z)+path.yaw(z)+path.pitch(z);
  return [trig,checksum];
}
try {
  const route=routes[4],d=1426.43;
  const old=counters(()=>{
    const x=curve(d,route),a=derivative(d,route),y=elevation(d,route),b=gradeAt(d,route);
    return {x:z=>(curve(d+z,route)-x-z*a)*.92,y:z=>elevation(d+z,route)-y-z*b,
      yaw:z=>Math.atan((a-derivative(d+z,route))*.92),pitch:z=>Math.atan(gradeAt(d+z,route)-b)};
  });
  const current=counters(()=>pathAt(route,d));
  assert.equal(old[1],current[1],'No change to coordinates or orientation');
  assert(current[0]<=old[0]/12,'Repeated station samples recompute no trigonometry');
  console.log('PASS exact road coordinates on all routes; repeated frame samples:',old[0],'→',current[0],'trig calls');
} finally {Math.sin=sin;Math.cos=cos}
