/* Account-scoped, durable best-record queue. The server authenticates every sync.
   Offline scores are explicitly marked offline on the server leaderboard. */
export class RecordSync {
  constructor({storage,prefix,routes,account,getAccount,submit,online=()=>true}){
    this.storage=storage;this.prefix=prefix;this.routes=routes;this.account=account;
    this.getAccount=getAccount;this.submit=submit;this.online=online;
    this.key='records-v1:'+account;this.state={best:{},pending:{}};this.anon={};
    this.timer=0;this.inflight=null;this.retry=10000;this.closed=false;
    if(account){this.reload();this.migrate()}
  }
  read(key,fallback){try{const v=this.storage?.getItem(this.prefix+key);return v===null||v===undefined?fallback:JSON.parse(v)}catch{return fallback}}
  write(key,value){try{this.storage?.setItem(this.prefix+key,JSON.stringify(value))}catch{}}
  valid(r,track){return r&&r.track===track&&Number.isInteger(track)&&track>=0&&track<this.routes.length&&Number.isFinite(r.distance)&&r.distance>0&&(Number.isFinite(r.time)&&r.time>0||track===2&&r.time===null)}
  candidate(track,distance,time){
    if(!Number.isInteger(track)||track<0||track>=this.routes.length)return null;
    const r={track,distance:track===2?Math.floor(distance):this.routes[track].length,time:time===null?null:Number(time)};
    return this.valid(r,track)?r:null
  }
  equal(a,b){return a&&b&&a.track===b.track&&a.distance===b.distance&&a.time===b.time}
  better(a,b){
    if(!a)return false;if(!b)return true;
    if(a.track===2)return a.distance>b.distance||(a.distance===b.distance&&a.time!==null&&(b.time===null||a.time<b.time));
    return a.time<b.time
  }
  reload(){
    const raw=this.read(this.key,this.state);const out={best:{},pending:{}};
    for(let track=0;track<this.routes.length;track++){
      for(const field of ['best','pending']){const val=raw?.[field]?.[track];if(this.valid(val,track))out[field][track]=val}
    }
    this.state=out;return out
  }
  persist(){this.write(this.key,this.state)}
  legacy(track){const x=this.read('record'+track,0);return typeof x==='number'&&Number.isFinite(x)&&x>0?this.candidate(track,track===2?x:this.routes[track].length,track===2?null:x):null}
  migrate(){
    // Legacy scalar records are from the user's existing Mini App on this device.
    // Claim once for its first authenticated Telegram owner, never another account.
    const owner=this.read('recordLegacyOwner','');
    if(owner&&owner!==this.account)return;
    this.write('recordLegacyOwner',this.account);
    this.reload();let changed=false;
    for(let track=0;track<this.routes.length;track++){
      const r=this.legacy(track);
      if(this.better(r,this.state.best[track])){this.state.best[track]=r;this.state.pending[track]=r;changed=true}
    }
    if(changed)this.persist()
  }
  best(track){const r=this.account?this.reload().best[track]:this.anon[track]||this.legacy(track);return r?(track===2?r.distance:r.time):0}
  capture(track,distance,time,delay=500){
    const r=this.candidate(track,distance,time);if(!r)return false;
    if(!this.account){
      const old=this.anon[track]||this.legacy(track);if(!this.better(r,old))return false;
      this.anon[track]=r;this.write('record'+track,track===2?r.distance:r.time);return true
    }
    if(this.getAccount()!==this.account)return false;
    this.reload();if(!this.better(r,this.state.best[track]))return false;
    this.state.best[track]=r;this.state.pending[track]=r;this.persist();this.schedule(delay);return true
  }
  markLive(track,distance,time){
    if(!this.account||this.getAccount()!==this.account)return;
    const r=this.candidate(track,distance,time);this.reload();
    if(this.equal(this.state.pending[track],r)){delete this.state.pending[track];this.persist()}
  }
  schedule(delay=500,urgent=false){
    if(this.closed||!this.account||!Object.keys(this.reload().pending).length)return;
    if(this.timer){if(!urgent)return;clearTimeout(this.timer);this.timer=0}
    this.timer=setTimeout(()=>{this.timer=0;this.flush()},Math.max(0,delay))
  }
  async flush(){
    if(this.closed||!this.account||this.getAccount()!==this.account)return false;
    if(this.inflight)return this.inflight;
    if(this.timer){clearTimeout(this.timer);this.timer=0}
    const batch=Object.values(this.reload().pending);
    if(!batch.length)return true;
    if(!this.online()){this.schedule(this.retry);return false}
    this.inflight=(async()=>{
      let ok=false;
      try{
        const answer=await this.submit(batch),accepted=new Set(answer.accepted);
        // Only delete an exact record that the server has confirmed; a better
        // result captured while the request was in flight remains pending.
        const reject=new Set((answer.rejected||[]).filter(x=>['invalid_record','unknown_track','invalid_distance','incomplete_track','invalid_time','impossible_speed'].includes(x.reason)).map(x=>x.track));
        this.reload();
        for(const r of batch)if((accepted.has(r.track)||reject.has(r.track))&&this.equal(this.state.pending[r.track],r))delete this.state.pending[r.track];
        this.persist();ok=true;this.retry=10000;
      }catch{this.retry=Math.min(120000,Math.max(10000,this.retry*2))}
      return ok
    })();
    try{return await this.inflight}
    finally{this.inflight=null;if(!this.closed&&Object.keys(this.reload().pending).length)this.schedule(this.retry)}
  }
  resume(){this.closed=false;this.schedule(100,true)}
  close(){this.closed=true;if(this.timer)clearTimeout(this.timer);this.timer=0}
}
