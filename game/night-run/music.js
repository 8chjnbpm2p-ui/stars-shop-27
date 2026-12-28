// Night Run – original procedural soundtrack, all sound synthesized locally.
// No network requests, samples, external dependencies or separate AudioContext.
// Share the racing game's master gain so its sound toggle controls the score too.
const bpm=132,stepSeconds=60/bpm/4,barSteps=16;
const frequency=n=>440*Math.pow(2,(n-69)/12);
// Eight bars, a slowly moving minor-key progression and a syncopated motif.
const harmony=[
  {bass:38,notes:[50,53,57,64],riff:[69,72,76,74]},
  {bass:34,notes:[46,53,57,60],riff:[65,69,72,76]},
  {bass:43,notes:[50,55,58,65],riff:[70,74,77,69]},
  {bass:45,notes:[49,55,57,62],riff:[69,67,62,73]},
  {bass:38,notes:[50,53,57,64],riff:[69,76,72,81]},
  {bass:41,notes:[48,53,57,62],riff:[74,72,69,65]},
  {bass:43,notes:[50,55,58,65],riff:[67,70,74,77]},
  {bass:45,notes:[49,55,57,64],riff:[76,73,71,69]}
];
const bassPattern=[0,-1,0,12,-1,0,-1,7,0,-1,12,-1,-1,0,7,-1];
const arpPattern=[-1,0,1,-1,2,-1,1,3,-1,0,-1,2,1,-1,0,-1];
const leadPattern=[0,-1,-1,-1,-1,-1,1,-1,2,-1,-1,-1,3,-1,-1,-1];
class MusicVoice {
  constructor(ctx,sources,nodes){this.nodes=nodes;this.sources=sources;this.dead=0;this.ctx=ctx;}
  stop(t){for(const node of this.sources)try{node.stop(t)}catch{}}
  disconnect(){for(const node of [...this.sources,...this.nodes])try{node.disconnect()}catch{}}
}
export class NightRunMusic{
  constructor(context,output=context.destination){
    this.ctx=context;this.output=output;this.master=context.createGain();
    this.master.gain.value=0;
    this.master.connect(output);
    // A restrained stereo-ish filtered echo for the upper arpeggio.
    this.echo=context.createDelay(.8);this.echo.delayTime.value=stepSeconds*3;
    this.feedback=context.createGain();this.feedback.gain.value=.23;
    this.echoFilter=context.createBiquadFilter();this.echoFilter.type='lowpass';this.echoFilter.frequency.value=2900;
    this.wet=context.createGain();this.wet.gain.value=.23;
    this.echo.connect(this.echoFilter);this.echoFilter.connect(this.feedback);
    this.feedback.connect(this.echo);this.echoFilter.connect(this.wet);this.wet.connect(this.master);
    this.noise=context.createBuffer(1,Math.floor(context.sampleRate*.35),context.sampleRate);
    let seed=327195;
    const wave=this.noise.getChannelData(0);
    for(let i=0;i<wave.length;i++){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;wave[i]=((seed>>>0)/4294967296)*2-1}
    this.index=0;this.next=0;this.timer=null;this.voices=new Set();
    this.muted=false;this.wanted=false;this.disposed=false;
  }
  start(){if(this.disposed)return;this.wanted=true;this._sync()}
  pause(){this.wanted=false;this._sync()}
  setMuted(muted){this.muted=Boolean(muted);this._sync()}
  dispose(){
    if(this.disposed)return;
    this.pause();this.disposed=true;
    for(const v of this.voices){v.stop(this.ctx.currentTime);v.disconnect()}
    this.voices.clear();
    for(const n of [this.master,this.echo,this.feedback,this.echoFilter,this.wet])try{n.disconnect()}catch{}
  }
  _volume(value){
    const t=this.ctx.currentTime,p=this.master.gain;
    p.cancelScheduledValues(t);p.setTargetAtTime(value,t,.023);
  }
  _sync(){
    if(this.disposed)return;
    if(this.wanted&&!this.muted&&this.ctx.state!=='closed'){
      if(this.timer!==null)return;
      this.next=this.ctx.currentTime+.065;
      this._volume(1.02);
      this._schedule();
      this.timer=setInterval(()=>this._schedule(),30);
    }else{
      if(this.timer!==null){clearInterval(this.timer);this.timer=null}
      if(this.ctx.state!=='closed'){
        this._volume(0);
        const t=this.ctx.currentTime+.085;
        for(const v of this.voices)v.stop(t);
      }
    }
  }
  _schedule(){
    if(this.ctx.state==='closed'){if(this.timer!==null)clearInterval(this.timer);this.timer=null;return}
    if(this.ctx.state!=='running')return;
    const now=this.ctx.currentTime;
    // Do not catch up an entire backgrounded or stalled page's worth of notes.
    if(this.next<now-.20)this.next=now+.065;
    let count=0;
    while(this.next<now+.16&&count++<8){
      this._step(this.index,this.next);
      this.index=(this.index+1)%(harmony.length*barSteps);
      this.next+=stepSeconds;
    }
  }
  _track(sources,nodes){
    const v=new MusicVoice(this.ctx,sources,nodes);this.voices.add(v);
    for(const s of sources)s.onended=()=>{if(++v.dead===sources.length){v.disconnect();this.voices.delete(v)}};
    return v;
  }
  _synth(note,t,length,level,{type='triangle',cut=2100,attack=.012,release=.07,detunes=[0],send=0,bend=0}={}){
    const c=this.ctx,amp=c.createGain(),filter=c.createBiquadFilter();
    filter.type='lowpass';filter.frequency.value=cut;filter.Q.value=.7;
    const a=amp.gain;a.setValueAtTime(.0001,t);
    a.exponentialRampToValueAtTime(Math.max(.0002,level/detunes.length),t+attack);
    a.exponentialRampToValueAtTime(Math.max(.0002,level/detunes.length*.44),t+length*.75);
    a.exponentialRampToValueAtTime(.0001,t+length+release);
    filter.connect(amp);amp.connect(this.master);
    const nodes=[amp,filter],sources=[];
    if(send){const dry=c.createGain();dry.gain.value=send;amp.connect(dry);dry.connect(this.echo);nodes.push(dry)}
    for(const detune of detunes){
      const o=c.createOscillator();o.type=type;
      o.frequency.setValueAtTime(frequency(note),t);
      if(bend)o.frequency.exponentialRampToValueAtTime(frequency(note+bend),t+length);
      o.detune.value=detune;o.connect(filter);sources.push(o);
    }
    this._track(sources,nodes);
    for(const o of sources){o.start(t);o.stop(t+length+release+.02)}
  }
  _kick(t){
    const c=this.ctx,o=c.createOscillator(),v=c.createGain();
    o.type='sine';o.frequency.setValueAtTime(116,t);o.frequency.exponentialRampToValueAtTime(44,t+.09);
    v.gain.setValueAtTime(.0001,t);v.gain.exponentialRampToValueAtTime(.205,t+.004);
    v.gain.exponentialRampToValueAtTime(.0001,t+.195);
    o.connect(v);v.connect(this.master);this._track([o],[v]);o.start(t);o.stop(t+.215)
  }
  _noise(t,level,length,cut,type){
    const c=this.ctx,o=c.createBufferSource(),f=c.createBiquadFilter(),v=c.createGain();
    o.buffer=this.noise;f.type=type;f.frequency.value=cut;
    v.gain.setValueAtTime(.0001,t);v.gain.exponentialRampToValueAtTime(level,t+.003);
    v.gain.exponentialRampToValueAtTime(.0001,t+length);
    o.connect(f);f.connect(v);v.connect(this.master);this._track([o],[f,v]);o.start(t);o.stop(t+length+.015);
  }
  _step(index,t){
    const beat=index%barSteps,bar=Math.floor(index/barSteps),ch=harmony[bar];
    if(beat%4===0)this._kick(t);
    if(beat===4||beat===12){this._noise(t,.092,.17,1700,'bandpass');this._synth(48,t,.045,.045,{type:'triangle',cut:900,attack:.004,release:.06,bend:-8})}
    if(beat%2===0)this._noise(t+.012,beat%4===2?.045:.026,beat%4===2?.09:.042,6600,'highpass');
    if(beat===7||beat===15)this._noise(t+.007,.023,.04,8300,'highpass');
    if(bassPattern[beat]>=0)this._synth(ch.bass+bassPattern[beat],t+.009,stepSeconds*.83,.147,{type:'sawtooth',cut:510,attack:.006,release:.028,detunes:[-4,4]});
    if(beat===0){
      for(const note of ch.notes)this._synth(note,t+.018,stepSeconds*14.1,.047,{type:'sawtooth',cut:1260,attack:.14,release:.30,detunes:[-7,7],send:.10});
    }
    const ap=arpPattern[beat];
    if(ap>=0)this._synth(ch.notes[ap]+12,t+(beat%2?.014:.002),stepSeconds*.72,(beat===6||beat===14)?.066:.052,{type:'triangle',cut:3700,attack:.005,release:.12,send:.65});
    if(bar>=4&&leadPattern[beat]>=0)this._synth(ch.riff[leadPattern[beat]],t,stepSeconds*(beat===0?2.45:1.55),.074,{type:'triangle',cut:3000,attack:.016,release:.18,detunes:[-3,3],send:.42});
  }
}
