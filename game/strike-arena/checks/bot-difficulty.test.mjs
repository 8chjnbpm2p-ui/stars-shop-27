import test from 'node:test';
import assert from 'node:assert/strict';
import {Session,DIFFICULTIES} from '../src/simulation.js';
import {visible} from '../src/arena.js';

test('three bot presets are clearly distinct against the same stationary avatar',()=>{
  assert.deepEqual(DIFFICULTIES,['Лёгкий','Средний','Сложный']);
  const means=DIFFICULTIES.map((_,difficulty)=>{
    let first=0,elapsed=0,hits=0,shots=0,defeats=0;
    for(let seed=10;seed<22;seed++){
      const g=new Session({difficulty,seed,limit:2});
      g.actors.length=2;
      const [p,b]=g.actors;b.team=1-p.team;
      g.map.solids=[];g.map.hills=[];
      Object.assign(p,{x:0,z:0,y:0,protection:0});
      Object.assign(b,{x:0,z:12,y:0,yaw:0,protection:0,scan:0});
      let firstPulse=-1;
      for(let f=0;f<8*60;f++){
        g.step();
        if(firstPulse<0&&b.shots>0)firstPulse=g.t;
        if(!p.alive)break;
      }
      first+=firstPulse<0?8:firstPulse;elapsed+=g.t;hits+=b.hits;shots+=b.shots;defeats+=p.falls;
    }
    return {first:first/12,elapsed:elapsed/12,accuracy:hits/shots,defeats};
  });
  assert.ok(means[0].first>means[1].first&&means[1].first>means[2].first,JSON.stringify(means));
  assert.ok(means[0].elapsed>means[1].elapsed&&means[1].elapsed>means[2].elapsed,JSON.stringify(means));
  assert.ok(means[0].accuracy<means[1].accuracy&&means[1].accuracy<means[2].accuracy,JSON.stringify(means));
});

test('hard bots drop a hidden opponent and do not track their unseen movements',()=>{
  const g=new Session({difficulty:2,seed:18});
  const [target,bot]=g.actors;
  for(const a of g.actors)a.alive=a===target||a===bot;
  bot.team=1-target.team;
  Object.assign(bot,{x:2.35,z:1.5,y:1.55,yaw:0,protection:0,scan:0});
  Object.assign(target,{x:2.35,z:-1.5,y:1.55,protection:0});
  assert.ok(visible(g.map,bot,target));
  g.scan(bot);assert.equal(bot.focus,target);
  const memory={...bot.memory},shots=bot.shots;
  Object.assign(bot,{x:0,z:3,y:1.55,scan:1,thought:-1,moved:0,goal:null,track:null});
  Object.assign(target,{x:0,z:-3,y:1.55});
  assert.equal(visible(g.map,bot,target,bot.targetHeight),false);
  g.bot(bot);
  assert.equal(bot.focus,null);assert.deepEqual(bot.memory,memory);assert.equal(bot.shots,shots);
});
