import {readFileSync} from 'node:fs';
const SOURCE=readFileSync(new URL('../game/night-run/record-sync.js',import.meta.url),'utf8');
const {RecordSync}=await import('data:text/javascript;base64,'+Buffer.from(SOURCE).toString('base64'));
// The harness substitutes timers on globalThis for deterministic retry assertions.

const data=new Map,store={getItem:k=>data.has(k)?data.get(k):null,setItem:(k,v)=>data.set(k,v)};
const routes=[{length:2400},{length:4200},{length:Infinity},{length:6000},{length:8500},{length:10000},{length:12000},{length:15000}];
let uid='101',seq=[];const timers=new Map();let seqId=0;const originalTimeout=globalThis.setTimeout,originalClearTimeout=globalThis.clearTimeout;
globalThis.setTimeout=(fn,ms)=>{timers.set(++seqId,{fn,ms});return seqId};globalThis.clearTimeout=id=>timers.delete(id);
store.setItem('r:record0','46.4');store.setItem('r:record2','3050');store.setItem('r:record7','280');
const opts={storage:store,prefix:'r:',routes,getAccount:()=>uid,submit:async a=>{seq.push(a);return {accepted:a.map(v=>v.track),rejected:[]}}};
const a=new RecordSync({...opts,account:uid});const result=[];const assert=(v,m)=>{if(!v)throw Error(m);result.push(m)};
assert(a.best(0)===46.4&&a.best(2)===3050&&a.best(7)===280,'migrates prior records incl track 2');
assert(a.state.pending[2].time===null&&a.state.pending[0].distance===2400,'legacy endless duration not fabricated');
a.capture(0,2402,45);assert(a.best(0)===45&&a.state.pending[0].time===45,'new better record saved');
a.capture(0,2400,48);assert(a.best(0)===45,'slower result cannot overwrite');
await a.flush();assert(seq.length===1&&seq[0].length===3&&Object.keys(a.state.pending).length===0,'ack removes exactly sent records');
let fail=true;const b=new RecordSync({...opts,account:uid,submit:async records=>{if(fail)throw Error('unavailable');return {accepted:records.map(r=>r.track),rejected:[]}}});b.capture(1,4200,81);await b.flush();assert(b.state.pending[1].time===81,'failed server retains record');
const restart=new RecordSync({...opts,account:uid});assert(restart.state.pending[1].time===81,'persisted through restart');fail=false;await b.flush();assert(Object.keys(b.state.pending).length===0,'retry succeeds');
let resolve;const slow=new RecordSync({...opts,account:uid,submit:()=>new Promise(r=>resolve=r)});slow.capture(0,2400,44);const inflight=slow.flush();slow.capture(0,2400,43);resolve({accepted:[0],rejected:[]});await inflight;assert(slow.state.pending[0].time===43,'newer record not removed by old ack');
slow.markLive(0,2400,44);assert(slow.state.pending[0].time===43,'live confirmation only deletes exact match');slow.markLive(0,2400,43);assert(!slow.state.pending[0],'live acknowledgement avoids duplicate offline');
uid='102';const other=new RecordSync({...opts,account:uid});assert(other.best(0)===0&&other.best(2)===0,'second Telegram account does not import first account records');
assert(!slow.capture(0,2400,42),'account switch cannot mix records');
other.capture(0,2400,50);assert(other.best(0)===50,'second account independent');
const bad=new RecordSync({...opts,account:uid,submit:async()=>({accepted:[],rejected:[{track:0,reason:'impossible_speed'}]})});await bad.flush();assert(!bad.state.pending[0]&&bad.best(0)===50,'permanent failure retains local best');
globalThis.setTimeout=originalTimeout;globalThis.clearTimeout=originalClearTimeout;console.log(result.join('\n'));