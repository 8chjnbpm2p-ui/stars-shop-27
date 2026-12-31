// Non-musical race effects. The wave tables and noise are synthesized
// locally without media requests. No dependency on the music player.
import {landmarkAt} from './course.js?v=53r1';

const unit=x=>Math.max(0,Math.min(1,x));
function noiseBuffer(ctx){
  const rate=ctx.sampleRate,buffer=ctx.createBuffer(1,Math.ceil(rate*1.7),rate);
  const a=buffer.getChannelData(0);
  let seed=1721;
  for(let i=0;i<a.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    a[i]=seed/2147483648-1;
  }
  return buffer;
}

// Precompute a short, decaying metal transient before the countdown.
export function impactBuffer(ctx){
  const rate=ctx.sampleRate,n=Math.ceil(rate*.51),buf=ctx.createBuffer(1,n,rate);
  const data=buf.getChannelData(0);
  let phase=0,seed=3141,low=0;
  for(let i=0;i<n;i++){
    const t=i/rate;
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const noise=seed/2147483648-1;
    low+=(noise-low)*.18;
    phase+=2*Math.PI*(36+106*Math.exp(-t*31))/rate;
    const thud=Math.sin(phase)*Math.exp(-t*12);
    const crunch=low*2.2*Math.exp(-t*12)+noise*Math.exp(-t*42);
    const rattle=(Math.sin(t*3572)+Math.sin(t*4471))*.12*Math.exp(-t*17);
    const scatter=(noise-low)*Math.exp(-Math.abs(t-.116)*17)*.24;
    data[i]=Math.tanh((thud*.9+crunch*.79+rattle+scatter)*1.36)*unit((.51-t)*35);
  }
  return buf;
}

export class RaceAudio{
  constructor(ctx,output){
    this.ctx=ctx;
    const gain=(level,destination)=>{
      const g=ctx.createGain();g.gain.value=level;g.connect(destination);return g;
    };
    const filter=(type,hz,q,to)=>{
      const f=ctx.createBiquadFilter();f.type=type;f.frequency.value=hz;f.Q.value=q;f.connect(to);return f;
    };
    this.master=gain(0,output);
    const dry=gain(1,this.master);
    this.reflection=gain(0,this.master);
    const delay=ctx.createDelay(.22);delay.delayTime.value=.087;
    const damp=filter('lowpass',1950,.36,this.reflection);
    dry.connect(delay);delay.connect(damp);
    const feedback=gain(.24,delay);damp.connect(feedback);
    this.engine=gain(0,dry);
    this.intake=filter('lowpass',780,.89,this.engine);
    const oscillator=(wave,to)=>{
      const o=ctx.createOscillator();
      if(Array.isArray(wave)){
        const cos=new Float32Array(wave.length),sin=Float32Array.from(wave);
        o.setPeriodicWave(ctx.createPeriodicWave(cos,sin));
      }else o.type=wave;
      o.frequency.value=48;o.connect(to);o.start();return o;
    };
    // Firing pulses, crankshaft growl and transmission whine follow engine
    // and road speed independently, particularly during upshifts and slides.
    this.fire=oscillator([0,1,.48,.39,.18,.26,.11,.075,.12,.055,.061,.04,.027],this.intake);
    this.crank=oscillator([0,.85,.28,.55,.15,.13,.08,.16,.07],gain(.54,this.intake));
    this.transmission=oscillator('sine',gain(.065,this.intake));
    this.sirenVolume=gain(0,dry);
    this.siren=oscillator('sine',this.sirenVolume);
    const noise=ctx.createBufferSource();
    noise.buffer=noiseBuffer(ctx);noise.loop=true;
    const bed=(type,hz,q,to=dry)=>{
      const amp=gain(0,to),voice=filter(type,hz,q,amp);
      noise.connect(voice);return {level:amp.gain,hz:voice.frequency};
    };
    this.road=bed('bandpass',265,.86);
    this.wind=bed('lowpass',800,.24);
    this.rain=bed('highpass',4800,.45);
    this.tyres=bed('bandpass',1350,7.8);
    this.turbo=bed('bandpass',1960,1.24);
    this.passPan=ctx.createStereoPanner?.();
    this.passPan?.connect(dry);
    this.pass=bed('bandpass',470,.74,this.passPan||dry);
    noise.start();
    this.last=-Infinity;this.lastGear=0;
  }
  quiet(now=this.ctx.currentTime){
    const g=this.master.gain;
    g.cancelScheduledValues(now);g.setTargetAtTime(0,now,.012);
    this.last=-Infinity;this.lastGear=0;
  }
  update(g,now=this.ctx.currentTime){
    if(!Number.isFinite(g.rpm)||!Number.isFinite(g.speed))return;
    if(now-this.last<1/45&&g.gear===this.lastGear&&g.boost===this.lastBoost)return;
    const set=(p,v,t=.046)=>p.setTargetAtTime(v,now,t);
    const m=g.motion,load=m?.motorLoad??.4,boost=m?.jet??Number(g.boost);
    const pace=unit(g.speed/65),rpm=Math.max(830,g.rpm),rev=unit(rpm/7800);
    const slip=unit(Math.abs(g.slip)*1.45+(m?.scrub||0)*.9);
    const section=landmarkAt(g.route,g.d),inside=section==='tunnel';
    const power=g.tier||0,heavy=unit((g.mass-850)/1280);
    const firing=[1.5,2,2.5,3][power]-(heavy*.12);
    const shift=g.shiftTime>0||this.lastGear&&g.gear!==this.lastGear;
    const wobble=Math.sin(g.time*8.7)*.003+Math.cos(g.time*13.4)*.002;
    if(this.last===-Infinity)set(this.master.gain,.94,.022);
    set(this.fire.frequency,rpm/60*firing*(1+wobble),.027);
    set(this.crank.frequency,rpm/60*(1.006+heavy*.024),.033);
    set(this.transmission.frequency,146+g.speed*15.4,.06);
    set(this.intake.frequency,379+rev*1170+load*810+boost*535,.037);
    set(this.engine.gain,(.16+load*.133+.026*power+boost*.064)*(shift?.58:1),.027);
    set(this.reflection.gain,inside?.41:section==='viaduct'?.16:.02,.105);
    set(this.wind.hz,230+pace*955);
    set(this.wind.level,pace*pace*(inside?.14:.26));
    const joint=section==='bridge'&&Math.abs((g.d%24)-12)<1.25;
    set(this.road.hz,103+pace*242);
    set(this.road.level,(.095+pace*.27+(joint?.33:0))*unit(g.speed/9),joint?.009:.057);
    set(this.rain.level,g.condition==='rain'&&!inside?.019+.024*pace:0,.11);
    set(this.tyres.hz,830+pace*540+Math.sin(g.time*24)*73+(m?.scrub||0)*750);
    set(this.tyres.level,slip*(.19+pace*.38),.029);
    set(this.turbo.hz,1280+boost*1040+rev*350);
    set(this.turbo.level,boost*.21+unit((m?.launch||0)/.36)*.215,.033);
    const near=unit((m?.near||0)/.38);
    set(this.pass.hz,240+near*886,.027);set(this.pass.level,near*.42,.024);
    if(this.passPan)set(this.passPan.pan,.78*(m?.passSide||0));
    set(this.siren.frequency,738+Math.sin(g.time*4.95)*202,.077);
    set(this.sirenVolume.gain,g.pursued===false?0:.085*unit(1-g.gap/64),.125);
    this.last=now;this.lastGear=g.gear;this.lastBoost=g.boost;
  }
}
