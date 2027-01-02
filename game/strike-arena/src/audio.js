import {music} from 'arena:assets';
import {distance,clamp} from './arena.js';

// The lobby uses an original offline loop. Game events use short Web Audio
// envelopes with parameters driven by the simulation, never network samples.
export class AudioBus{
  constructor(settings,api){this.cfg=settings;this.api=api;this.room='menu';this.wait=0}
  unlock(){
    try{
      if(!this.ctx){
        const A=window.AudioContext||window.webkitAudioContext;
        if(!A)return;
        const c=this.ctx=new A();
        const master=this.master=c.createGain();master.gain.value=.55;
        const limit=c.createDynamicsCompressor();limit.threshold.value=-13;limit.ratio.value=5;
        master.connect(limit);limit.connect(c.destination);
        const tone=this.noise=c.createBuffer(1,c.sampleRate*.5,c.sampleRate);
        const data=tone.getChannelData(0);
        for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
        const loop=this.loop=c.createGain();loop.gain.value=0;loop.connect(master);
        const src=atob(music.split(',')[1]),raw=new Uint8Array(src.length);
        for(let i=0;i<src.length;i++)raw[i]=src.charCodeAt(i);
        c.decodeAudioData(raw.buffer).then(buffer=>{
          const s=c.createBufferSource();s.buffer=buffer;s.loop=true;s.connect(loop);s.start();this.track=s;
          this.mix();
        }).catch(()=>{this.noMusic=true});
      }
      if(this.ctx.state!=='running')this.ctx.resume().catch(()=>{});
    }catch{this.unavailable=true}
  }
  mix(room=this.room){
    this.room=room;
    if(this.loop)this.loop.gain.setTargetAtTime(this.cfg.music&&room==='menu'?.29:0,this.ctx.currentTime,.1);
  }
  suspend(){if(this.ctx?.state==='running')this.ctx.suspend().catch(()=>{})}
  buzz(ms,weight='light'){
    if(!this.cfg.vibration)return;
    try{
      if(this.api?.HapticFeedback?.impactOccurred)this.api.HapticFeedback.impactOccurred(weight);
      else navigator.vibrate?.(ms);
    }catch{}
  }
  tone(start,end,duration,volume,kind='sine',delay=0,pan=0){
    const c=this.ctx;
    if(!c||!this.cfg.sfx||c.state!=='running')return;
    const t=c.currentTime+delay,env=c.createGain();
    let source,head;
    if(kind==='noise'){
      source=c.createBufferSource();source.buffer=this.noise;
      head=c.createBiquadFilter();head.type='bandpass';head.Q.value=.62;
      source.connect(head);
    }else{
      source=head=c.createOscillator();source.type=kind;
    }
    head.frequency.setValueAtTime(start,t);head.frequency.exponentialRampToValueAtTime(end,t+duration);
    env.gain.setValueAtTime(.0001,t);env.gain.exponentialRampToValueAtTime(Math.max(.0002,volume),t+.004);
    env.gain.exponentialRampToValueAtTime(.0001,t+duration);
    head.connect(env);
    if(c.createStereoPanner&&pan){
      const p=c.createStereoPanner();p.pan.value=pan;env.connect(p);p.connect(this.master);
    }else env.connect(this.master);
    source.start(t);source.stop(t+duration+.013);
  }
  click(){this.tone(1030,580,.061,.12,'triangle')}
  count(start=false){this.tone(start?980:520,start?1280:520,start?.23:.116,.17)}
  process(events,g){
    let count=0;
    for(const e of events){
      const a=g.actors[e.id],p=g.player,local=e.id===0;
      if(e.kind==='end'){
        this.tone(225,740,.32,.2,'triangle');
        this.tone(680,1560,.47,.12,'sine',.12);continue;
      }
      const d=distance(a,p),vol=local?1:Math.max(.025,1-d/26)*.38;
      const pan=local?0:clamp(((a.x-p.x)*Math.cos(p.yaw)+(a.z-p.z)*Math.sin(p.yaw))/(d+.01),-.88,.88);
      if(e.kind==='pulse'){
        if(local&&this.cfg.vibration&&this.wait<g.t){this.wait=g.t+.26;this.buzz(9)}
        if(!local&&(d>27||count++>=3))continue;
        this.tone([485,745,282,906][e.weapon],68,.135,.33*vol,'triangle',0,pan);
        this.tone(4300,435,.17,.27*vol,'noise',0,pan);
        if(local)this.tone(127,38,.21,.27);
      }else if(e.kind==='hit'){
        if(local){
          this.tone(e.blocked?1580:1120,e.eliminated?2650:795,.102,.165,'sine',.027);
          if(e.eliminated){this.tone(320,1460,.215,.21,'triangle',.055);this.buzz(17,'medium')}
        }else if(e.victim===0){
          this.tone(280,63,.26,.36,'noise',0,pan);this.buzz(21,'medium');
        }
      }else if(local){
        if(e.kind==='load'){this.tone(1400,168,.255,.25,'noise');this.tone(235,552,.32,.125,'triangle',.184)}
        else if(e.kind==='ready'||e.kind==='change')this.tone(339,1655,.12,.153,'triangle');
        else if(e.kind==='jump')this.tone(240,620,.164,.135,'noise');
        else if(e.kind==='land'){this.tone(97,41,.126,.31);this.tone(812,230,.14,.171,'noise')}
        else if(e.kind==='step')this.tone(624,116,.115,.14,'noise');
      }else if(e.kind==='step'&&d<8)this.tone(508,177,.105,.113*vol,'noise',0,pan);
    }
  }
}
