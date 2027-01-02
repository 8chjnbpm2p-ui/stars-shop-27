// Local motion control for the virtual camera. No raw sensor samples are
// recorded, retained across matches, or sent to any server.
const RAD=Math.PI/180, DEAD=.012, STALE=125, LIMIT=6;
const zero=()=>({turn:0,look:0});
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function clean(v){return Math.abs(v)<DEAD?0:clamp(v,-LIMIT,LIMIT)}
export function screenAngle(w){
  const wide=w.innerWidth>w.innerHeight;
  // The game is a same-origin frame in Telegram. Safari's legacy angle
  // is the compensating screen angle (left turn +90, right turn -90).
  // Use the parent when WebKit's frame reports an unchanged angle.
  const contexts=[w];
  try{if(w.parent&&w.parent!==w&&w.parent.location.origin===w.location.origin)contexts.push(w.parent)}catch{}
  for(const ctx of contexts){
    for(const value of [ctx.orientation,ctx.screen?.orientation?.angle]){
      if(Number.isFinite(value)&&(wide?Math.abs(value)%180===90:value%180===0))return value;
    }
  }
  return wide?(contexts.find(c=>c.screen?.orientation?.type==='landscape-secondary')?270:90):0;
}
export function cameraMotion(x,y,angle,dt,sensitivity=1,invertX=false,invertY=false){
  if(![x,y,angle,dt,sensitivity].every(Number.isFinite)||dt<=0||dt>.05)return zero();
  const a=angle*RAD,c=Math.cos(a),s=Math.sin(a);
  // Convert device axes using the compensating screen rotation. With a
  // left-turned phone (+90), device +X points up and +Y points left.
  const horizontal=clean(x)*c-clean(y)*s, vertical=clean(x)*s+clean(y)*c;
  const gain=clamp(sensitivity,.1,2.5)*dt;
  return {turn:clamp(-vertical*gain*(invertX?-1:1),-.16,.16)||0,look:clamp(horizontal*gain*(invertY?-1:1),-.16,.16)||0};
}
export class GyroCamera{
  constructor(api,w=globalThis.window,onStatus=()=>{},clock=()=>performance.now()){
    this.api=api;this.w=w;this.onStatus=onStatus;this.clock=clock;
    this.native=!!(api?.Gyroscope?.start&&api?.Gyroscope?.stop&&api?.onEvent&&api?.offEvent);
    this.motion=w?.DeviceMotionEvent;
    this.permission=this.motion?.requestPermission?'ask':'granted';
    this.running=false;this.source='';this.stamp=-Infinity;this.x=0;this.y=0;this.generation=0;
    this.status=this.native?'ready':!this.motion?'unavailable':this.permission==='ask'?'permission':'ready';
    this.readNative=()=>{const g=this.api?.Gyroscope;if(this.source==='native')this.sample(g?.x,g?.y)};
    this.readBrowser=e=>{if(this.source==='browser'){const r=e.rotationRate;if(Number.isFinite(r?.beta)&&Number.isFinite(r?.gamma))this.sample(r.beta*RAD,r.gamma*RAD)}};
    this.failed=()=>{if(this.source==='native')this.nativeFailure(this.generation)};
  }
  state(value){if(this.status!==value){this.status=value;this.onStatus(value)}}
  sample(x,y){
    if(!this.running||![x,y].every(Number.isFinite))return;
    this.x=clamp(x,-LIMIT,LIMIT);this.y=clamp(y,-LIMIT,LIMIT);this.stamp=this.clock();
    this.state('active');
  }
  // Called only on an explicit settings or play button gesture.
  prepare(retry=false){
    if(this.native)return Promise.resolve(true);
    if(!this.motion){this.state('unavailable');return Promise.resolve(false)}
    if(this.permission==='granted'||this.permission==='pending'||this.permission==='denied'&&!retry)return Promise.resolve(this.permission==='granted');
    this.permission='pending';this.state('permission');
    let result;
    try{result=this.motion.requestPermission()}catch{this.permission='denied';this.state('denied');return Promise.resolve(false)}
    return Promise.resolve(result).then(value=>{
      this.permission=value==='granted'?'granted':'denied';
      if(this.permission==='granted'){
        this.state('ready');
        if(this.running&&!this.source)this.startBrowser();
        return true;
      }
      this.state('denied');return false;
    },()=>{this.permission='denied';this.state('denied');return false});
  }
  start(mode){
    this.stop();
    if(mode!=='always'&&mode!=='ads')return;
    this.running=true;
    const gen=this.generation;
    if(this.native){
      this.source='native';this.state('starting');
      try{
        this.api.onEvent('gyroscopeChanged',this.readNative);
        this.api.onEvent('gyroscopeFailed',this.failed);
        this.api.Gyroscope.start({refresh_rate:20},ok=>{
          if(!this.running||gen!==this.generation)return;
          if(!ok)this.nativeFailure(gen);
          else if(this.status!=='active')this.state('ready');
        });
      }catch{this.nativeFailure(gen)}
    }else this.startBrowser();
  }
  startBrowser(){
    if(!this.running||this.source)return;
    if(!this.motion){this.state('unavailable');return}
    if(this.permission!=='granted'){this.state(this.permission==='denied'?'denied':'permission');return}
    this.source='browser';
    this.w.addEventListener('devicemotion',this.readBrowser);
    this.state('ready');
  }
  nativeFailure(gen){
    if(gen!==this.generation||!this.running||this.source!=='native')return;
    this.detachNative();this.native=false;this.source='';this.stamp=-Infinity;
    this.startBrowser();
  }
  detachNative(){
    try{this.api.offEvent('gyroscopeChanged',this.readNative)}catch{}
    try{this.api.offEvent('gyroscopeFailed',this.failed)}catch{}
    try{this.api.Gyroscope.stop()}catch{}
  }
  stop(){
    this.generation++;this.running=false;this.stamp=-Infinity;this.x=this.y=0;
    if(this.source==='native')this.detachNative();
    if(this.source==='browser')this.w.removeEventListener('devicemotion',this.readBrowser);
    this.source='';
    if(this.status==='active'||this.status==='starting')this.state('ready');
  }
  delta(mode,aim,alive,dt,sensitivity,invertX=false,invertY=false){
    if(!this.running||!alive||mode==='off'||(mode==='ads'&&!aim)||this.clock()-this.stamp>STALE)return zero();
    if(mode!=='always'&&mode!=='ads')return zero();
    return cameraMotion(this.x,this.y,screenAngle(this.w),dt,sensitivity,invertX,invertY);
  }
}
