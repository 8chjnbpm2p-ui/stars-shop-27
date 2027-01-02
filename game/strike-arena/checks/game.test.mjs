import test from 'node:test';
import assert from 'node:assert/strict';
import {createMap,Nav,moveBody,R,free,ground,obstruction,visible,eye,random} from '../src/arena.js';
import {Session,slot,gear,GEAR,STEP} from '../src/simulation.js';

test('every spawn, waypoint and nav node is reachable by a player-sized avatar',()=>{
  const m=createMap(), nav=new Nav(m);
  const field=nav.field(m.pads[0][0]);
  assert.ok(nav.nodes.length>1500);assert.equal(field.includes(-1),false);
  for(const p of [...m.pads.flat(),...m.goals])assert.ok(free(m,p.x,p.z));
  for(const n of nav.nodes)for(const next of n.neighbors){
    const p={x:n.x,z:n.z};moveBody(m,p,next.x-n.x,next.z-n.z);
    assert.ok(Math.hypot(p.x-next.x,p.z-next.z)<1e-4);
  }
});
test('swept player disk slides at walls and does not pass through corners',()=>{
  const m=createMap(),p={...m.pads[0][0]},r=random(4582);
  for(let i=0;i<7000;i++){
    const old={...p};
    moveBody(m,p,(r()-.5)*11,(r()-.5)*11);
    assert.ok(free(m,p.x,p.z));
    assert.ok(Math.hypot(old.x-p.x,old.z-p.z)<=Math.sqrt(2)*5.5+.05);
  }
  const q={x:0,z:5};moveBody(m,q,0,-14);
  assert.ok(q.z>m.solids[0].back+R-.001);
});
test('analytic inclined deck occlusion and edges',()=>{
  const m=createMap();m.solids=[];
  for(const p of m.hills){
    const x=p.x,z=p.z;
    assert.equal(ground(m,x,z),p.h);
    const ray={x,y:p.h*.55,z:p.d+p.rz+.2};
    assert.ok(Math.abs(obstruction(m,ray,{x:0,z:-1,y:0})-(.2+.55*p.rz))<.001);
    assert.ok(obstruction(m,{...ray,y:p.h+.1},{x:0,z:-1,y:0})>p.d+p.rz+.5);
  }
});
test('solid cover stops a pulse, exposure allows it, shield absorbs first and one point is counted',()=>{
  const g=new Session({seed:18,limit:1});
  const p=g.player,q=g.actors[5];
  for(const a of g.actors)a.alive=a===p||a===q;
  Object.assign(p,{x:0,z:3,y:1.55,protection:0,yaw:0});
  Object.assign(q,{x:0,z:-3,y:1.55,protection:0});
  assert.ok(!visible(g.map,p,q));g.fire(p);
  assert.equal(q.shield,40);assert.ok(!g.trace(p,0,0).target);
  p.x=q.x=2.35;p.z=1.5;q.z=-1.5;
  assert.equal(g.trace(p,0,0).target,q);
  for(let i=0;i<6;i++){
    p.cooldown=0;g.fire(p);
    if(i===0){assert.equal(q.hp,100);assert.equal(q.shield,15)}
  }
  assert.equal(g.finished,true);assert.equal(g.winner,0);assert.equal(p.score,1);
  assert.equal(q.falls,1);assert.deepEqual(g.scores,[1,0]);
  assert.equal(g.takeEvents().filter(e=>e.kind==='end').length,1);g.finish();assert.equal(g.events.length,0);
});
test('four loadouts, reserve accounting, reload interruption, jump and crouch',()=>{
  for(let id=0;id<GEAR.length;id++){
    const g=new Session({seed:22,primary:id,practice:true}),a=g.player;
    const mag=slot(a),m=gear(a);
    assert.equal(mag.id,id);
    g.step({fire:true,jump:true});assert.ok(!a.grounded&&a.y>0);
    g.step({reload:true});assert.ok(a.reload>0);
    g.step({swap:true});assert.notEqual(slot(a).id,id);assert.equal(a.reload,0);
    for(let i=0;i<48;i++)g.step({});
    g.step({swap:true});assert.equal(slot(a).id,id);
    for(let i=0;i<26;i++)g.step({});
    g.step({reload:true});
    for(let j=0;j<m.load/STEP+2;j++)g.step({duck:true});
    assert.ok(eye(a)<1.2);assert.equal(a.grounded,true);assert.equal(mag.left,m.capacity);
    assert.equal(mag.reserve,m.reserve);
  }
});
test('seeded 5v5, both teams, difficulty levels and automatic end',()=>{
  for(let i=0;i<6;i++){
    const g=new Session({difficulty:i%3,seed:47+i,team:i%2});
    let ends=0;
    for(let k=0;k<10900&&!g.finished;k++){
      g.step();
      for(const p of g.actors)assert.ok(free(g.map,p.x,p.z));
      for(const e of g.takeEvents()){
        if(e.kind==='end')ends++;
        if(e.kind==='pulse'&&e.hit!==-1){
          const v={x:e.end.x-e.origin.x,y:e.end.y-e.origin.y,z:e.end.z-e.origin.z};
          assert.ok(obstruction(g.map,e.origin,v,1)>.9999);
        }
      }
    }
    assert.ok(g.finished);assert.equal(g.actors.length,10);assert.equal(ends,1);
    assert.equal(g.actors.filter(p=>p.team===0).length,5);
    assert.equal(g.scores[0]+g.scores[1],g.actors.reduce((sum,p)=>sum+p.falls,0));
    assert.equal(Math.max(...g.scores),g.limit);
    assert.ok(g.actors.slice(1).every(a=>a.traveled>10));
  }
});
test('a respawn is never forced in the rival camera',()=>{
  const g=new Session({seed:122});const q=g.actors[5];
  g.map.solids=[];g.map.hills=[];Object.assign(g.player,{x:0,z:9,y:0,yaw:0});
  q.alive=false;assert.equal(g.deploy(q),false);assert.equal(q.alive,false);
  g.player.yaw=Math.PI;assert.equal(g.deploy(q),true);
  assert.ok(q.protection>0);
});
test('timer tie and practice session without time pressure',()=>{
  const g=new Session({seconds:.5});for(let i=0;i<31;i++)g.step();
  assert.equal(g.winner,-1);assert.ok(g.finished);
  const p=new Session({practice:true,seconds:.5});for(let i=0;i<180;i++)p.step();
  assert.ok(!p.finished);assert.equal(p.player.hp,100);assert.equal(p.player.shield,40);
});


test('automatic fire shoots only a visible opponent and obeys the setting',()=>{
  const g=new Session({seed:18,autoFire:true});
  const p=g.player,q=g.actors[5];
  for(const a of g.actors)a.alive=a===p||a===q;
  Object.assign(p,{x:0,z:3,y:1.55,protection:0,yaw:0,pitch:0});
  Object.assign(q,{x:0,z:-3,y:1.55,protection:0});
  g.control(p,{});
  assert.equal(p.shots,0,'cover blocks auto fire');
  p.x=q.x=2.35;p.z=1.5;q.z=-1.5;
  p.y=1.55;q.y=1.55;
  p.cooldown=0;g.autoFire=false;g.control(p,{});
  assert.equal(p.shots,0,'option off');
  p.cooldown=0;g.autoFire=true;g.control(p,{});
  assert.equal(p.shots,1,'no fire button required');
  p.cooldown=0;p.yaw=Math.PI;g.control(p,{});
  assert.equal(p.shots,1,'look away');
});


test('automatic fire never moves the sight, even with former assist preference',()=>{
  const g=new Session({seed:18,practice:true,autoFire:true,assist:true});
  const p=g.player;
  // Target 2 is straight ahead; nudge the sight just off it but inside
  // the former magnetic assistance cone. No steering or pulse is allowed.
  p.yaw=.055;p.pitch=.001;
  const old=[p.yaw,p.pitch];
  assert.ok(!g.trace(p,p.yaw,p.pitch).target);
  for(let i=0;i<30;i++)g.control(p,{aim:true});
  assert.ok(Math.abs(p.yaw-old[0])<1e-12&&Math.abs(p.pitch-old[1])<1e-12);
  assert.equal(p.shots,0);
  g.control(p,{aim:true,turn:-old[0],look:-old[1]});
  assert.ok(Math.abs(p.yaw)<1e-12&&Math.abs(p.pitch)<1e-12);
  assert.equal(p.shots,1);
});
