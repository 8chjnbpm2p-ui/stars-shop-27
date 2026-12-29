import assert from 'node:assert/strict';
import {Weather} from '../game/night-run/city.js';
import {Race,routes,lanes} from '../game/night-run/sim.js';
import {effectsBufferSize,drawingBufferSize,graphicsProfile} from '../game/night-run/graphics-quality.js';

const tablet={width:1280,height:800,screenWidth:800,screenHeight:1280,dpr:2};
const ultra=drawingBufferSize(1280,800,2,graphicsProfile(4,tablet));
const fx=effectsBufferSize(1280,800,2,ultra.width,ultra.height);
assert.equal(ultra.width,2560);assert.equal(ultra.height,1600);
assert(fx.width*fx.height<=1250000);
assert(fx.width*fx.height<ultra.width*ultra.height*.32,'effects cut transparent pixel work, not 3D quality');
assert(effectsBufferSize(932,430,2,620,280).width<=620);

class FakeContext{
  constructor(canvas){this.canvas=canvas;this.globalAlpha=1;this.stack=[];this.gradients=0;this.lines=0;this.blits=0;this.red=0;}
  createRadialGradient(){this.gradients++;return {addColorStop(){}}}
  save(){this.stack.push(this.globalAlpha)}
  restore(){this.globalAlpha=this.stack.pop()??1}
  translate(){}
  scale(){}
  fillRect(){if(typeof this.fillStyle==='string'&&this.fillStyle.startsWith('rgba(255,49,42,'))this.red++}
  clearRect(){}
  beginPath(){}
  moveTo(){}
  lineTo(){this.lines++}
  stroke(){}
  drawImage(){this.blits++}
}
function canvas(width=300,height=150){
  const c={width,height,clientWidth:width};
  const ctx=new FakeContext(c);c.getContext=()=>ctx;return c;
}
const oldDocument=globalThis.document;
globalThis.document={createElement:()=>canvas()};
try{
  const layer=canvas(fx.width,fx.height),ctx=layer.getContext();
  const overlay=new Weather(layer);
  overlay.resize(fx.width,fx.height);
  assert.equal(overlay.glows.size,12);
  const initialGradients=ctx.gradients;
  const g={condition:'rain',route:routes[0],d:0,speed:40,slip:.7,gap:10,boost:true,impact:0,pulse:.4,playerNumber:0};
  overlay.draw(g,1/60,6,false,false);
  const baseline=ctx.lines,priorBlits=ctx.blits;
  assert.equal(ctx.gradients,initialGradients);
  ctx.lines=0;g.impact=.9;
  overlay.draw(g,1/60,6,false,false);
  assert.equal(ctx.lines-baseline,22,'all collision sparks remain visible');
  assert.equal(ctx.red,1,'impact retains red flash');
  assert(ctx.blits>priorBlits);
  assert.equal(ctx.gradients,initialGradients,'collision/rain/near-patrol frame creates no new gradients');
  overlay.resize(fx.width,fx.height);
  assert.equal(ctx.gradients,initialGradients,'same size does not recreate vignette');
  overlay.resize(fx.width-2,fx.height-2);
  assert.equal(ctx.gradients,initialGradients+1);
}finally{globalThis.document=oldDocument}
const race=new Race(0);race.next=Infinity;race.policeCars=[];race.cells=[];race.coins=[];
race.speed=40;race.cars=[{z:2,x:race.x,v:0,wreck:true,type:0,passed:false,hit:false}];race.step(.01,{gas:false});
assert.equal(race.crashes,1);assert.equal(race.health,2);assert(race.impact>.8&&race.invul>1.5&&race.speed<40);assert(race.events.includes('crash'));
race.step(.05,{gas:false});assert.equal(race.crashes,1);
console.log('PASS impact overlay budgets, cached glows/vignette, all sparks, flash, speed/damage/immunity unchanged');
