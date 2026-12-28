import {Race,limit,routes} from './sim.js';
import {Weather} from './city.js';
import {Lite} from './lite.js';
import {Metro} from './webgl.js';

const el=id=>document.getElementById(id);
const nrQuery=new URLSearchParams(location.search);
const lang=nrQuery.get('lang')==='uz'?1:0;
document.documentElement.lang=lang?'uz':'ru';
const t=(ru,uz)=>lang?uz:ru;
const metre=t(' м',' m');
const strings={
  tag:t('Ночная погоня','Tungi ta’qib'),start:t('На старт','Boshlash'),kmh:t('км/ч','km/h'),
  turn:t('Руль','Rul'),brake:t('Тормоз','Tormoz'),boost:t('Нитро','Nitro')
};
for(const n of document.querySelectorAll('[data-l]'))n.textContent=strings[n.dataset.l];
if(lang)for(const [id,v] of Object.entries({exit:'O‘yinlar',sound:'Ovoz',config:'Sozlamalar',help:'Qo‘llanma',prev:'Oldingi yo‘l',next:'Keyingi yo‘l',pause:'Pauza',left:'Chapga',right:'O‘ngga',brake:'Tormoz',boost:'Nitro',labClose:'Orqaga',before:'Oldingi effekt',after:'Keyingi effekt'}))el(id).ariaLabel=v;
const storage='mirohodec:night-run:v1:';
function read(key,def=0){try{const v=JSON.parse(localStorage.getItem(storage+key));return typeof v===typeof def?v:def}catch{return def}}
function save(key,v){try{localStorage.setItem(storage+key,JSON.stringify(v))}catch{}}
const embedded=window.parent!==window;
const duration=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')+'.'+Math.floor(s*10%10);
let route=limit(Math.round(read('track')),0,2),muted=read('mute',false);
let quality=nrQuery.get('engine')==='lite'?2:limit(Math.round(read('quality')),0,2);
let reduced=read('calm',matchMedia('(prefers-reduced-motion:reduce)').matches);
let view='home',pausedFrom='',race,painter,weather,stage=6,world=el('world');
let scale=1,frames=0,elapsed=0,last=0,task=0,msgUntil=0,count=0;
const input={brake:false,boost:false},held=new Map();
let sound,gain,motor,volume;
function soundStart(){
  if(muted)return;
  try{
    if(!sound){
      sound=new (window.AudioContext||window.webkitAudioContext)();
      gain=sound.createGain();gain.gain.value=.27;gain.connect(sound.destination);
      motor=sound.createOscillator();volume=sound.createGain();volume.gain.value=0;
      motor.type='triangle';motor.frequency.value=55;motor.connect(volume);volume.connect(gain);motor.start()
    }
    sound.resume().catch(()=>{})
  }catch{}
}
function ping(hz,end,length,level=.26,type='sine'){
  if(!sound||muted)return;
  const o=sound.createOscillator(),v=sound.createGain(),now=sound.currentTime;
  o.type=type;o.frequency.setValueAtTime(hz,now);o.frequency.exponentialRampToValueAtTime(end,now+length);
  v.gain.setValueAtTime(level,now);v.gain.exponentialRampToValueAtTime(.0001,now+length);
  o.connect(v);v.connect(gain);o.start(now);o.stop(now+length+.02);
}
function soundIcon(){
  el('sound').querySelector('use').setAttribute('href',muted?'#quiet':'#vol');
  el('sound').setAttribute('aria-pressed',String(!muted))
}
function soundChange(){
  muted=!muted;save('mute',muted);soundIcon();
  if(!muted)soundStart();
  if(gain)gain.gain.value=muted?0:.27;
  ping(520,700,.13)
}
function menu(){
  const r=routes[route],record=read('record'+route);
  el('index').textContent=t('Трасса ','Yo‘l ')+'0'+(route+1);
  el('name').textContent=r.name[lang];
  el('length').textContent=route===2?'∞':(r.length/1000).toFixed(1).replace('.',',')+t(' км',' km');
  el('record').textContent=record?t('Рекорд  ','Rekord  ')+(route===2?record+metre:duration(record)):
    [t('Уйди от погони','Ta’qibdan qoching'),t('Плотный поток','Tirband yo‘l'),t('Продержись как можно дольше','Imkon qadar uzoq yuring')][route];
}
function track(s){route=(route+s+routes.length)%routes.length;save('track',route);menu()}
function loseKeys(){
  held.clear();
  for(const k of ['brake','boost']){input[k]=false;el(k).classList.remove('held')}
}
function schedule(){
  if(!task&&['count','run','lab'].includes(view)&&!document.hidden)task=requestAnimationFrame(tick)
}
function mode(name){
  view=name;document.body.dataset.mode=name;
  const home=name==='home'||name==='options'||name==='help';
  el('home').hidden=el('art').hidden=!home;
  el('home').inert=name!=='home';
  el('hud').hidden=!['run','count','pause','end'].includes(name);
  el('hud').inert=!['run','count'].includes(name);
  el('count').hidden=name!=='count';
  el('lab').hidden=name!=='lab';
  el('panels').hidden=!['options','help','pause','end'].includes(name);
  if(volume&&name!=='run')volume.gain.value=0;
  if(name!=='run')loseKeys();
  if(name==='home')menu();
  if(task)cancelAnimationFrame(task);task=0;
  last=0;schedule()
}
function panel(name,title){
  mode(name);
  const page=el('box');page.replaceChildren();
  const h=document.createElement('h1');h.id='panelTitle';h.textContent=title;page.append(h);
  function row(label,css='soft',fn,value=''){
    const n=document.createElement(fn?'button':css==='metric'?'div':'p');
    n.textContent=label;n.className=css;
    if(value!==''){const b=document.createElement('b');b.textContent=value;n.append(b)}
    if(fn)n.onclick=fn;
    page.append(n);
    return n
  }
  return {text:label=>row(label,''),button:(label,fn,primary=false)=>row(label,primary?'gold':'soft',fn),
    pick:(label,v,fn)=>row(label,'option',fn,v),metric:(label,v)=>row(label,'metric',null,v)}
}
const toHome=()=>mode('home');
const backLabel=t('Назад','Orqaga'),again=t('Ещё раз','Qayta o‘ynash'),mainLabel=t('В меню','Menyu');
function settings(){
  const p=panel('options',t('Настройки','Sozlamalar'));
  p.pick(t('Графика','Grafika'),[t('Авто','Avto'),t('Высокая','Yuqori'),t('Экономная','Tejamkor')][quality],()=>{
    quality=(quality+1)%3;save('quality',quality);resetView();settings()
  });
  p.pick(t('Звук','Ovoz'),muted?t('Выкл.','O‘chiq'):t('Вкл.','Yoqiq'),()=>{soundChange();settings()});
  p.pick(t('Эффекты','Effektlar'),reduced?t('Мягкие','Yumshoq'):t('Полные','To‘liq'),()=>{reduced=!reduced;save('calm',reduced);settings()});
  p.button(t('Сравнить эффекты','Effektlarni solishtirish'),labOpen);
  p.button(backLabel,toHome,true)
}
function help(){
  const p=panel('help',t('Как играть','Qanday o‘ynash kerak'));
  p.text(t('Доберись до финиша, пока патруль не догнал тебя. Рядом с мигалкой виден отрыв в метрах. Удары и торможение сокращают отрыв.','Patrul yetib olmasidan marraga yeting. Sirena yonida oraliq masofa metrda ko‘rsatiladi. To‘qnashuv va tormoz masofani qisqartiradi.'));
  p.text(t('Газ автоматический. Перестраивайся свайпами или стрелками. Обгоняй вплотную и собирай голубые молнии, чтобы пополнить нитро.','Gaz avtomatik. Yo‘lakni surish yoki strelkalar bilan almashtiring. Yaqindan o‘tib keting va nitro uchun moviy chaqmoqlarni yig‘ing.'));
  p.text(t('Удерживай молнию для ускорения. На ПК используй ← → или A и D, ↓ для тормоза, пробел для нитро и Esc для паузы.','Tezlanish uchun chaqmoqni bosib turing. Kompyuterda ← → yoki A va D, tormoz ↓, nitro probel, pauza Esc.'));
  p.button(backLabel,toHome,true)
}
function resetView(){
  const old=painter;painter=null;
  world.replaceWith(world=world.cloneNode(false));old?.dispose?.();scale=1;
}
function size(){
  if(!painter)return;
  const w=innerWidth,h=innerHeight;
  if(!w||!h)return;
  const max=painter.lite?760000:quality===1?1900000:1100000;
  const ratio=Math.min(quality===1?2:1.65,devicePixelRatio||1,Math.sqrt(max/(w*h)))*scale;
  const W=Math.max(1,Math.round(w*ratio)),H=Math.max(1,Math.round(h*ratio));
  painter.resize(W,H);
  el('spray').width=W;el('spray').height=H;
}
function fallback(){
  resetView();painter=new Lite(world);size()
}
function init(){
  if(!weather)weather=new Weather(el('spray'));
  if(!painter){
    if(quality!==2){
      try{
        painter=new Metro(world);
        const canvas=world;
        canvas.addEventListener('webglcontextlost',e=>{
          e.preventDefault();if(canvas===world){fallback();if(race)paint(0)}
        })
      }catch{fallback()}
    }else fallback();
    size();
  }
  frames=elapsed=0;
}
function paint(dt){
  const k=view==='lab'?stage:6;
  try{painter.draw(race,k,view==='lab',input.brake)}
  catch(err){
    if(painter.lite)throw err;
    fallback();painter.draw(race,k,view==='lab',input.brake);
  }
  weather.draw(race,dt,k,painter.lite||scale<.8,reduced)
}
function labOpen(){
  stage=1;race=new Race(route);race.d=38;race.cars[0].x=5.4;race.cars[0].z=61;race.cells[0].z=54;
  init();mode('lab');labStep(0)
}
function labStep(n){
  stage=(stage+n+5)%6+1;
  el('stageNumber').textContent='0'+stage+' / 06';
  el('effect').textContent=[t('Город','Shahar'),t('Материалы','Materiallar'),t('Отражения','Akslar'),t('Свечение','Yorqinlik'),t('Свет в дожде','Yomg‘irda nur'),t('Цветокоррекция','Ranglar')][stage-1];
  paint(0);
  el('renderer').textContent=painter.lite?t('Экономный режим','Tejamkor rejim'):'WebGL · Three.js'
}
function display(){
  let g=race;
  el('dist').textContent=(route===2?Math.floor(g.d):Math.ceil(g.remaining))+metre;
  el('time').textContent=duration(g.time);
  el('path').style.transform='scaleX('+(route===2?g.d%1000/1000:g.level)+')';
  el('gap').textContent=Math.ceil(g.gap)+metre;
  el('gap').parentNode.classList.toggle('hot',g.gap<28);
  el('speed').textContent=Math.round(g.speed*3.6);
  el('nitro').style.transform='scaleX('+g.nitro/100+')';
  if(g.time>=msgUntil)el('event').className='';
}
function start(){
  soundStart();init();race=new Race(route);
  count=2.1;msgUntil=0;el('count').textContent='3';el('event').className='';
  mode('count');display();paint(0);ping(380,330,.14)
}
function pause(){
  if(!['count','run'].includes(view))return;
  pausedFrom=view;
  const p=panel('pause',t('Пауза','Pauza'));
  p.text(routes[route].name[lang]+'  ·  '+Math.round(race.d)+metre);
  p.button(t('Продолжить','Davom etish'),resume,true);
  p.button(t('Заново','Qaytadan'),start);p.button(mainLabel,toHome)
}
function resume(){
  soundStart();mode(pausedFrom)
}
function finish(){
  const win=race.done==='escape',endless=route===2;
  const best=read('record'+route),score=endless?Math.floor(race.d):race.time;
  const record=endless?score>best:win&&(!best||score<best);
  if(record)save('record'+route,score);
  const p=panel('end',win?t('Ты ушёл от погони','Ta’qibdan qutuldingiz'):t('Патруль догнал','Patrul yetib oldi'));
  if(record)p.text(t('Новый рекорд!','Yangi rekord!'));
  p.metric(t('Дистанция','Masofa'),Math.floor(race.d)+metre);
  p.metric(t('Время','Vaqt'),duration(race.time));
  p.metric(t('Обгоны','Quvib o‘tishlar'),String(race.passed));
  p.metric(t('Очки','Ballar'),String(race.points));
  p.button(again,start,true);
  if(win&&route===0)p.button(t('Следующая трасса','Keyingi yo‘l'),()=>{track(1);start()});
  p.button(mainLabel,toHome);
  ping(win?450:150,win?1020:42,.56)
}
function notice(text,warn=false){
  const msg=el('event');msg.textContent=text;msg.className=warn?'on bad':'on';msgUntil=race.time+1.08
}
function tick(now){
  task=0;
  const dt=last?Math.max(.001,(now-last)/1000):0;last=now;
  if(view==='count'){
    const n=Math.ceil(count/.7);count-=Math.min(dt,.16);
    if(count<=0){mode('run');ping(660,840,.21);notice(t('Уйди от погони','Ta’qibdan qoching'))}
    else if(n!==Math.ceil(count/.7)){el('count').textContent=Math.ceil(count/.7);ping(380,330,.14)}
  }else if(view==='run'){
    race.step(dt,input);
    if(volume&&!muted){
      volume.gain.setTargetAtTime(race.boost?.18:.105,sound.currentTime,.04);
      motor.frequency.setTargetAtTime(32+race.speed*1.45+(race.speed%11)*2.5,sound.currentTime,.06);
    }
    for(const e of race.events){
      if(e==='crash'){notice(t('Столкновение','To‘qnashuv'),true);ping(119,25,.34,.86,'sawtooth')}
      if(e==='near'){notice(t('Обгон','Quvib o‘tish')+' ×'+race.chain);ping(470,650,.13,.14)}
      if(e==='cell'){notice(t('Нитро +31','Nitro +31'));ping(660,1200,.26)}
      if(e==='boost')ping(87,336,.41,.27,'triangle');
    }
    race.events.length=0;display();
  }else if(view==='lab')race.time+=Math.min(dt,.1);
  else return;
  // Changing the backing store clears a canvas. Always resize before drawing
  // the same frame, including the frame that switches to the lighter renderer.
  if((view==='run'||view==='count')&&dt>0&&quality!==1){
    elapsed+=dt;frames++;
    if(frames>=30||elapsed>1.9||(frames>=5&&elapsed>.8)){
      const fps=frames/elapsed;
      if(fps<9&&!painter.lite)fallback();
      else if(fps<25&&scale>.67){scale*=.79;size()}
      else if(fps<19&&!painter.lite)fallback();
      elapsed=frames=0;
    }
  }
  paint(dt);
  if(race.done){finish();return}
  schedule()
}
function back(){
  if(view==='pause')resume();
  else if(view==='count'||view==='run')pause();
  else if(view==='home'&&embedded)parent.postMessage({type:'night-run:exit'},location.origin);
  else if(view==='lab')settings();
  else toHome()
}
window.nightRunBack=back;
window.addEventListener('pagehide',()=>{pause();sound?.close().catch(()=>{});sound=motor=volume=gain=null});
document.addEventListener('visibilitychange',()=>{if(document.hidden){pause();last=0}else schedule()});
window.addEventListener('blur',pause);
window.addEventListener('resize',()=>{if(painter){size();if(race&&view!=='home')paint(0)}});
function pedal(id,key,pressed){
  if(pressed)held.set(key,id);else held.delete(key);
  for(const v of ['brake','boost']){
    input[v]=Array.from(held.values()).includes(v);el(v).classList.toggle('held',input[v])
  }
}
for(const id of ['brake','boost','left','right']){
  const b=el(id);
  b.onpointerdown=e=>{
    if(view!=='run'&&view!=='count')return;
    e.preventDefault();b.setPointerCapture(e.pointerId);
    if(id==='left'||id==='right')race.steer(id==='left'?-1:1);
    else pedal(id,e.pointerId,true)
  };
  b.onlostpointercapture=b.onpointercancel=b.onpointerup=e=>pedal(id,e.pointerId,false)
}
let swipe;
el('screen').addEventListener('pointerdown',e=>{
  if(view==='run'&&!e.target.closest('button'))swipe={id:e.pointerId,x:e.clientX}
});
window.addEventListener('pointermove',e=>{
  if(view!=='run'||e.pointerId!==swipe?.id)return;
  const x=e.clientX-swipe.x;
  if(Math.abs(x)>Math.max(38,Math.min(78,innerWidth*.16))){race.steer(x);swipe.x=e.clientX}
});
for(const event of ['pointerup','pointercancel'])window.addEventListener(event,e=>{if(e.pointerId===swipe?.id)swipe=null});
window.addEventListener('keydown',e=>{
  const k=e.code;
  if(k==='Escape'||k==='KeyP'){if(!e.repeat)back();return}
  const dir=['ArrowLeft','KeyA'].includes(k)?-1:['ArrowRight','KeyD'].includes(k)?1:0;
  if(dir&&!e.repeat){
    if(view==='home')track(dir);
    if(view==='lab')labStep(dir);
    if(view==='run'||view==='count')race.steer(dir);
  }
  if(view==='home'&&k==='Enter'&&!e.repeat&&!e.target.closest('button')){e.preventDefault();start()}
  if(view!=='run'&&view!=='count')return;
  const braking=k==='ArrowDown'||k==='KeyS';
  if(braking||['Space','ShiftRight','ShiftLeft','ArrowUp'].includes(k)){
    e.preventDefault();pedal(braking?'brake':'boost',k,true)
  }
});
window.addEventListener('keyup',e=>pedal('',e.code,false));
document.addEventListener('contextmenu',e=>e.preventDefault());
el('prev').onclick=()=>track(-1);el('next').onclick=()=>track(1);
el('exit').hidden=!embedded;el('exit').onclick=back;
el('help').onclick=help;el('config').onclick=settings;el('sound').onclick=soundChange;
el('start').onclick=start;el('pause').onclick=pause;
el('before').onclick=()=>labStep(-1);el('after').onclick=()=>labStep(1);
el('labClose').onclick=settings;
menu();soundIcon();el('start').disabled=false;
