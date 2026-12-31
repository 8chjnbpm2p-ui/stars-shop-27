// node game/night-run/checks/contact.mjs
import assert from 'node:assert/strict';
import {Race,lanes} from '../sim.js';

function road(speed,x){
  const g=new Race(0,{arcadeSteering:true,carId:'sf90'});
  g.speed=speed;g.x=x;
  g.route={...g.route,bends:[],hills:[0,0],crests:[],course:null};
  g.cars=[];g.policeCars=[];g.cells=[];g.coins=[];g.next=Infinity;
  return g;
}
const obstacle=(x,z,v)=>({x,z,v,flow:v<0?-1:1,wreck:!v,passed:false,hit:false});
let count=0;
for(const speed of [18,38,64,88])for(const v of [0,16,-20])for(const x of lanes){
  for(const offset of [-1.73,-.45,0,.45,1.73])for(const axis of [-1,0,1]){
    if(Math.abs(x+offset)>5.58)continue;
    const g=road(speed,x+offset),c=obstacle(x,6.2,v);
    g.cars.push(c);
    for(let i=0;i<160;i++){
      const before=g.x,d=g.d;
      g.step(1/90,{axis:c.hit?axis:0});
      assert(Math.abs(g.x-before)<.145,'no lane jump');
      assert(g.d>=d,'distance must remain monotonic');
      assert(Math.abs(c.x-g.x)>=1.86||Math.abs(c.z-g.d)>=4,'overlap after contact');
      assert(Math.abs(c.x)<7&&Math.abs(g.x)<=5.58,'inside barriers');
    }
    assert(c.hit&&c.z<g.d-4.1,'exit past the struck car');
    assert.equal(g.crashes,1);
    count++;
  }
}
// The second obstacle arrives during immunity. It still has a physical body.
// Keep the first wreck behind its neighbour rather than pushing it through.
for(const side of [-1,1]){
  const g=road(38,side*1.8);
  const first=obstacle(g.x,7,0),second=obstacle(g.x,14,0);
  g.cars.push(first,second);
  for(let j=0;j<234;j++){
    const d=g.d;g.step(1/90,{axis:0});
    assert(g.d>=d);
    assert(Math.abs(first.x-second.x)>=2.05||second.z-first.z>=5.8-1e-6);
    for(const car of [first,second])assert(Math.abs(g.x-car.x)>=1.86||Math.abs(g.d-car.z)>=4);
  }
  assert.equal(g.crashes,1);assert.equal(g.health,2);
  assert(g.d>second.z+5,'clear the pile-up');
}
console.log('PASS',count,'front contacts including both shoulders, held countersteer and two queues');
