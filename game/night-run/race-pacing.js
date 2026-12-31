// Race-only feedback control. Flight of the camera and elapsed race time
// never depend on this sampler. Use windows of time, not a fixed frame count,
// so high-refresh phones do not make more resize decisions per second.
export class RacePacing {
  constructor(){this.reset()}
  reset(){
    this.scale=1;this.rangeCut=0;this.targetCut=0;this.drop=0;
    this.begin();
  }
  begin(){
    this.elapsed=this.frames=this.late=this.slow=this.fast=this.stalls=0;
  }
  sample(dt,floor,auto,maxStage){
    if(!(dt>0&&dt<.5))return false;
    // One interrupted frame (e.g. a shader or browser UI) is not a sustained
    // drop. Repeated slow frames still count on a thermally limited device.
    if(dt>.105){
      if(++this.stalls===1)return false;
      dt=.105;
    }else this.stalls=0;
    this.elapsed+=dt;this.frames++;
    if(dt>.037)this.late++;
    if(this.elapsed<1.5)return false;
    const mean=this.elapsed/this.frames,late=this.late/this.frames;
    this.elapsed=this.frames=this.late=0;
    const slow=mean>1/28||late>.32;
    const fast=mean<1/48&&late<.065;
    this.slow=slow?this.slow+1:0;
    this.fast=fast?this.fast+1:0;
    const before=this.scale;
    if(this.slow>=2||mean>1/22){
      // Trade distant detail before dropping a whole render pass. Never
      // change manually selected effects, player geometry or HUD resolution.
      this.slow=mean>1/25?1:0;
      this.targetCut=Math.min(36,this.targetCut+(mean>1/22?18:12));
      if(this.scale>floor+.001)this.scale=Math.max(floor,this.scale*(mean>1/25?.84:.9));
      else if(auto&&this.drop<maxStage-2)this.drop++;
    }else if(this.fast>=4){
      this.fast=0;
      // Bring back passes while the buffers are small, then recover pixels.
      if(this.drop>0)this.drop--;
      else if(this.scale<1)this.scale=Math.min(1,this.scale+.085);
      this.targetCut=Math.max(0,this.targetCut-8);
    }
    return this.scale!==before;
  }
  range(dt){
    this.rangeCut+=(this.targetCut-this.rangeCut)*-Math.expm1(-Math.min(.1,Math.max(0,dt))*3);
    return this.rangeCut;
  }
}
