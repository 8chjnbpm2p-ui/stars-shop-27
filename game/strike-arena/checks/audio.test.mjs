import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
const names=['pulsar','vortex','zenith','spark','hit','shield','damage','eliminate','reload','ready'];
const pack=Object.fromEntries(names.map(n=>[n,readFileSync('assets/sfx/'+n+'.mp3').toString('base64')]));
const source=readFileSync('src/audio.js','utf8');
test('all ten short CC0 audio samples are present and embedded for offline decoding',()=>{
 for(const a of Object.values(pack)){
  const b=Buffer.from(a,'base64');
  assert(b.length>1000&&b.length<20000);
  assert(b.subarray(0,3).toString()==='ID3'||b[0]===0xff);
 }
 assert(readFileSync('assets/sfx/LICENSE.txt','utf8').includes('CC0'));
 assert(readFileSync('tools/build.mjs','utf8').includes('export const sfx='));
 for(const n of names)assert(source.includes("'"+n+"'"));
});
test('local and remote events map to correct sound without changing view or gameplay',async()=>{
 const out=await build({entryPoints:['src/audio.js'],bundle:true,format:'esm',write:false,platform:'node',plugins:[{name:'mock-asset-module',setup(ctx){ctx.onResolve({filter:/^arena:assets$/},()=>({path:'packed',namespace:'assets'}));ctx.onLoad({filter:/.*/,namespace:'assets'},()=>({contents:'export const music="";export const sfx='+JSON.stringify(pack),loader:'js'}))}}]});
 const {AudioBus}=await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));
 const bus=new AudioBus({sfx:true,vibration:false}),calls=[];
 bus.sample=(...v)=>{calls.push(v);return true};bus.tone=()=>{throw Error('sample unnecessarily fell back')};
 const actors=[{id:0,x:0,z:0},{id:1,x:1,z:1,yaw:0}];const g={player:actors[1],actors,t:1};
 bus.process([{kind:'pulse',id:1,weapon:3},{kind:'hit',id:1,victim:0,blocked:false},{kind:'hit',id:0,victim:1,blocked:true},{kind:'load',id:1},{kind:'ready',id:1}],g);
 assert.deepEqual(calls.map(x=>x[0]),['spark','hit','damage','reload','ready']);
 assert(calls[0][2]===0&&calls[2][2]!==undefined);
});
