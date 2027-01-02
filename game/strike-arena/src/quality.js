export class Quality{
  constructor(mobile=false){this.mobile=mobile;this.reset('auto')}
  reset(q){
    this.rate=0;this.preset=q;this.stage=q==='auto'?1:+q;
    this.factor=q==='auto'&&this.mobile?.92:1;this.high=0;this.bad=0;this.newWindow();
  }
  onlineHost(){
    // Reserve some GPU headroom for the mobile host's extra network work.
    // Explicit graphics presets remain untouched; auto recovers on stable FPS.
    if(this.mobile&&this.preset==='auto'){this.stage=Math.min(this.stage,1);this.factor=Math.min(this.factor,.82);this.high=0;this.newWindow()}
  }
  onlineGuest(){
    // Start mobile guests with extra rendering headroom. Slow phones no
    // longer spend the first seconds trying an expensive medium preset.
    // Auto quality still recovers; manually chosen presets stay intact.
    if(this.mobile&&this.preset==='auto'){this.stage=0;this.factor=Math.min(this.factor,.94);this.high=0;this.bad=0;this.newWindow()}
  }
  newWindow(){this.time=0;this.frames=0;this.late=0;this.skip=0}
  observe(dt,cap){
    if(!Number.isFinite(dt)||dt<=0)return false;
    // Ignore one isolated stall. Repeated long frames must still lower
    // resolution, including on a software GPU or a thermally limited phone.
    if(dt>.085&&this.skip++===0&&this.frames>1)return false;
    dt=Math.min(3,dt);
    this.frames++;this.time+=dt;
    const goal=Math.min(60,cap);
    if(dt>1.6/goal)this.late++;
    if(this.time<(this.mobile?.8:1.25)||this.frames<3)return false;
    this.rate=this.frames/this.time;
    const slow=this.rate<(this.mobile?.9:.78)*goal||this.late>this.frames*.25,fast=this.rate>goal*.935&&this.late<.06*this.frames;
    this.bad=slow?this.bad+1:0;this.high=fast?this.high+1:0;
    const before=this.factor,stage=this.stage;
    if(this.preset==='auto'){
      if(this.bad>=2||this.rate<goal*(this.mobile?.77:.57)){
        if(this.rate<goal*.27){
          this.stage=0;
          this.factor=Math.max(.64,Math.min(this.factor-.135,.815));
        }else if(this.factor>.721)this.factor=Math.max(.72,this.mobile?this.factor*Math.min(.93,Math.sqrt(this.rate/goal)) :this.factor-.145);
        else if(this.stage>0){this.stage--;this.factor=.91}
        else if(this.mobile)this.factor=Math.max(.64,this.factor*.92);
        this.bad=0;
      }else if(this.high>=(this.mobile?6:4)){
        if(this.factor<.99)this.factor=Math.min(1,this.factor+.085);
        else if(this.stage<2&&this.rate>=54){this.stage++;this.factor=.88}
        this.high=0;
      }
    }
    this.newWindow();return stage!==this.stage||before!==this.factor;
  }
  size(w,h,dpr,menu=false){
    const level=menu?Math.max(1,this.stage):this.stage;
    const cap=[.49,.88,1.58][level]*1e6;
    const ratio=Math.min(dpr,[1,1.55,2.1][level],Math.sqrt(cap/Math.max(1,w*h)))*(menu?1:this.factor);
    return [Math.max(160,Math.round(w*ratio)),Math.max(94,Math.round(h*ratio))];
  }
}

// Paint at the requested cap without dropping nearly-on-time 60 Hz RAFs.
// A higher-refresh display still uses a fractional deadline rather than
// accumulating and discarding fractional frame time on each callback.
export class FramePacer{
  reset(){this.last=null;this.due=null;this.cap=0}
  constructor(){this.reset()}
  paint(now,cap,force=false){
    const period=1000/Math.max(1,cap);
    if(this.last===null||this.cap!==cap||now<this.last){this.cap=cap;this.last=now;this.due=now+period;return true}
    const gap=now-this.last;this.last=now;
    if(force||gap>=period*.94){this.due=now+period;return true}
    if(now+period*.08<this.due)return false;
    this.due=now-this.due>period?now+period:this.due+period;return true;
  }
}
