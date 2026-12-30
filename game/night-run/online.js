/* Night Run authenticated transport, independent of the renderer. */
const BASE = 'https://starsshopbot27.onrender.com/api/game/night-run/';
function endpoint(path){return new URL(path,BASE)}
function initData(){
  // Same-origin parent owns Telegram.WebApp when this game is embedded.
  try{
    if(window.parent!==window&&window.parent.location.origin===window.location.origin){
      const raw=window.parent.Telegram?.WebApp?.initData;
      if(typeof raw==='string'&&raw.length>0&&raw.length<=15000)return raw;
    }
  }catch{}
  const raw=window.Telegram?.WebApp?.initData;
  return typeof raw==='string'&&raw.length>0&&raw.length<=15000?raw:'';
}
export const hasTelegramAuth=()=>!!initData();
// Account ID is only a local-storage namespace. The server verifies initData independently.
export function telegramAccountId(){
  try{const user=JSON.parse(new URLSearchParams(initData()).get('user')||'null');
    return Number.isSafeInteger(user?.id)&&user.id>0?String(user.id):'';
  }catch{return ''}
}
// Same-origin Telegram parent owns the native CloudStorage bridge.
// The platform itself scopes this storage to the bot and signed Telegram user.
export function telegramGarageCloud(key){
  const candidates=[];
  try{if(window.parent!==window&&window.parent.location.origin===window.location.origin)candidates.push(window.parent.Telegram?.WebApp)}catch{}
  candidates.push(window.Telegram?.WebApp);
  const webapp=candidates.find(app=>app&&app.initData===initData()&&typeof app.CloudStorage?.getItem==='function'&&typeof app.CloudStorage?.setItem==='function'&&(!app.isVersionAtLeast||app.isVersionAtLeast('6.9')));
  if(!webapp||!telegramAccountId())return null;
  const api=webapp.CloudStorage;
  const call=(method,args)=>new Promise((resolve,reject)=>{
    let settled=false;
    const finish=(err,value)=>{if(settled)return;settled=true;clearTimeout(timer);if(err)reject(Error('CloudStorage unavailable'));else resolve(value)};
    const timer=setTimeout(()=>finish('timeout'),8000);
    try{api[method](...args,finish)}catch(e){finish(e)}
  });
  return {get:()=>call('getItem',[key]).then(v=>{if(v==null||typeof v==='string')return v||'';throw Error('Invalid cloud value')}),
    set:value=>call('setItem',[key,value]).then(ok=>{if(ok!==true)throw Error('CloudStorage write failed');return true})}
}
export async function syncOfflineRecords(records){
  const raw=initData();if(!raw)throw Error('Открой игру через Telegram.');
  if(!Array.isArray(records)||records.length<1||records.length>8)throw Error('Неизвестные рекорды.');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6500);
  try{
    const r=await fetch(endpoint('records/sync'),{method:'POST',headers:{'Content-Type':'application/json','X-Telegram-Init-Data':raw},credentials:'omit',cache:'no-store',signal:controller.signal,redirect:'error',body:JSON.stringify({records})});
    if(!r.ok)throw Error(errorText);
    const data=await r.json();if(!Array.isArray(data?.accepted)||!Array.isArray(data?.rejected))throw Error(errorText);
    return data;
  }finally{clearTimeout(timer)}
}
// Stable route IDs 0–7 mirror Night Run simulation and relay validation.
const trackValid=v=>Number.isInteger(v)&&v>=0&&v<8;
const errorText='Сервер гонок недоступен. Попробуй снова.';
export async function leaderboard(track){
  if(!trackValid(track))throw Error('Неизвестная трасса.');
  const raw=initData();
  if(!raw)throw Error('Открой игру через Telegram.');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
  try{
    const r=await fetch(endpoint('leaderboard/'+track),{
      headers:{'X-Telegram-Init-Data':raw},credentials:'omit',cache:'no-store',signal:controller.signal,redirect:'error'
    });
    if(!r.ok)throw Error(r.status===401?'Открой игру через Telegram заново.':errorText);
    const data=await r.json();
    if(data?.track!==track||!Array.isArray(data.entries)||!['time','distance'].includes(data.metric))throw Error(errorText);
    return data;
  }finally{clearTimeout(timer)}
}
export class NightRunOnline{
  constructor({onEvent=()=>{},vehicle,condition}={}){
    this.vehicle=vehicle;this.condition=condition;
    this.onEvent=onEvent;this.ws=null;this.timer=0;this.pingTimer=0;this.pending=null;
    this.id=null;this.code=null;this.track=null;this.role=null;this.phase='idle';this.players=[];
    this.last=0;this.finished=false;this.targetId=null;this.pursuitRevision=0;this.rematch=false;
  }
  emit(e){try{this.onEvent(e)}catch(err){console.error('Night Run callback failed',err)}}
  acceptPursuit(msg){
    if(!Number.isSafeInteger(msg.revision)||msg.revision<=this.pursuitRevision)return false;
    if(msg.targetId!==null&&!this.players.some(p=>p.id===msg.targetId))return false;
    // The local role may still be waiting for the countdown, so do not
    // require phase=run. The first authoritative event precedes start.
    this.targetId=msg.targetId;this.pursuitRevision=msg.revision;return true;
  }
  create(track){return this.connect('create',track)}
  solo(track){return this.connect('solo',track)}
  join(code){return this.connect('join',String(code||'').trim().toUpperCase())}
  connect(mode,arg){
    this.close();
    if(!hasTelegramAuth())return Promise.reject(Error('Открой игру через Telegram.'));
    if(mode==='join'&&!/^NR[0-9A-F]{8}$/.test(arg))return Promise.reject(Error('Проверь код комнаты.'));
    if(mode!=='join'&&!trackValid(arg))return Promise.reject(Error('Неизвестная трасса.'));
    this.phase='connecting';this.finished=false;this.last=0;
    const url=endpoint('relay');url.protocol='wss:';
    return new Promise((resolve,reject)=>{
      let ws;
      try{ws=new WebSocket(url.href)}catch(e){this.phase='idle';reject(Error(errorText));return}
      this.ws=ws;
      this.pending={resolve,reject};
      const fail=(message,code='network')=>{
        if(this.ws!==ws)return;
        const pending=this.pending;
        if(pending){this.pending=null;pending.reject(Error(message))}
        this.emit({type:'error',code,message});
        if(this.ws===ws)this.close();
      };
      this.timer=setTimeout(()=>fail(errorText,'timeout'),8000);
      ws.onopen=()=>{
        if(this.ws!==ws)return;
        const raw=initData();
        if(!raw){fail('Открой игру через Telegram заново.','auth');return}
        this.send({type:'auth',initData:raw,mode,vehicle:this.vehicle,condition:this.condition,rematch:true,...(mode==='join'?{code:arg}:{track:arg})});
      };
      ws.onmessage=e=>{
        if(this.ws!==ws||typeof e.data!=='string')return;
        let msg;
        try{msg=JSON.parse(e.data)}catch{return}
        if(!msg||typeof msg!=='object')return;
        if(msg.type==='room'){
          if(!trackValid(msg.track)||!Array.isArray(msg.players)||!['host','guest'].includes(msg.role))return;
          this.id=msg.id;this.code=msg.code;this.track=msg.track;this.role=msg.role;
          this.players=msg.players;this.phase=msg.phase;this.rematch=msg.rematch===true;
          const pending=this.pending;
          if(pending){
            clearTimeout(this.timer);this.timer=0;this.pending=null;
            this.pingTimer=setInterval(()=>this.send({type:'ping'}),20000);
            pending.resolve(msg);
          }
          this.emit(msg);
        }else if(msg.type==='start'){
          if(!trackValid(msg.track)||!Number.isFinite(msg.startAt)||!Number.isFinite(msg.serverNow))return;
          this.phase='run';this.finished=false;this.last=0;this.track=msg.track;
          // Use relative server time rather than trusting device wall clock.
          const delayMs=Math.min(3000,Math.max(0,msg.startAt-msg.serverNow));
          // Start repeats the initial target as fallback. Retain any newer
          // revision already received while another socket began moving.
          if(Object.prototype.hasOwnProperty.call(msg,'targetId')){
            this.acceptPursuit(msg);
            this.emit({...msg,targetId:this.targetId,revision:this.pursuitRevision,delayMs});
          }else this.emit({...msg,delayMs});
        }else if(msg.type==='pursuit'){
          if(this.acceptPursuit(msg))this.emit(msg);
        }else if(msg.type==='result'){
          this.phase='end';this.rematch=msg.rematch===true;this.emit(msg);
        }else if(msg.type==='peer'||msg.type==='ranked'||msg.type==='ranking-error'){
          this.emit(msg);
        }else if(msg.type==='error'){
          if(this.pending){fail(String(msg.message||errorText),msg.code);return}
          this.emit(msg);
        }else if(msg.type==='closed'){
          this.emit(msg);
          if(this.ws===ws)this.close();
        }
      };
      ws.onerror=()=>{if(this.ws===ws&&this.pending)fail(errorText)};
      ws.onclose=()=>{
        if(this.ws!==ws)return;
        const pending=this.pending,wasEnd=this.phase==='end'&&!this.rematch;
        this.ws=null;this.pending=null;this.phase='idle';this.targetId=null;this.pursuitRevision=0;
        clearTimeout(this.timer);clearInterval(this.pingTimer);this.timer=this.pingTimer=0;
        if(pending)pending.reject(Error(errorText));
        else if(!wasEnd)this.emit({type:'closed',reason:'network'});
      };
    });
  }
  send(packet){
    if(!this.ws||this.ws.readyState!==WebSocket.OPEN||this.ws.bufferedAmount>32000)return false;
    try{this.ws.send(JSON.stringify(packet));return true}catch{return false}
  }
  start(){return this.role==='host'&&this.phase==='wait'&&this.players.length===2&&this.send({type:'start'})}
  chooseTrack(track){return this.rematch&&this.role==='host'&&this.phase==='wait'&&trackValid(track)&&this.send({type:'track',track})}
  update(race){
    if(this.phase!=='run'||this.finished||!race||race.done||race.id!==this.track)return false;
    const now=performance.now();if(now-this.last<125)return false;
    if(this.send({type:'progress',d:race.d,x:race.x,speed:race.speed,time:race.time,done:''})){
      this.last=now;return true;
    }
    return false;
  }
  finish(race){
    if(this.phase!=='run'||this.finished||!race||race.id!==this.track||!['escape','caught'].includes(race.done))return false;
    const sent=this.send({type:'finish',d:race.d,x:race.x,speed:race.speed,time:race.time,done:race.done});
    if(sent)this.finished=true;
    return sent;
  }
  close(){
    const ws=this.ws,pending=this.pending;
    this.ws=null;this.pending=null;this.phase='idle';this.players=[];this.role=null;this.track=null;this.id=null;this.code=null;this.targetId=null;this.pursuitRevision=0;this.rematch=false;
    clearTimeout(this.timer);clearInterval(this.pingTimer);this.timer=this.pingTimer=0;
    if(pending)pending.reject(Error('Соединение отменено.'));
    if(ws){ws.onclose=ws.onopen=ws.onmessage=ws.onerror=null;try{ws.close()}catch{}}
  }
}
