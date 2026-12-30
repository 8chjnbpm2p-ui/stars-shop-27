import {openAtlas} from './route-map.js?v=46';
import {bindWheel} from './controls.js?v=46';
import {Race,limit,routes} from './sim.js?v=46';
import {createSpectatorScene,followSpectator} from './spectator.js?v=46';
import {drivingPerformance,orderGarageCars} from './performance.js?v=46';
let garageOrder=Object.freeze(orderGarageCars(cars));
import {Weather} from './city.js?v=46';
import {Lite} from './lite.js?v=46';
import {Metro} from './webgl.js?v=46';
import {qualityOrder,graphicsProfile,displayMetrics,drawingBufferSize,effectsBufferSize} from './graphics-quality.js?v=46';

import {cars,classes} from './car-catalog.js?v=46';
import {slots,normalizeTuning,tuningStats,partCost,getPart,tuningVisuals,purchasePart} from './tuning.js?v=46';
import {progressiveTuning,ownedPaints,paintCost,applyPaint,paintColors} from './garage-style.js?v=46';
import {visiblePaintLevels,legacyRelayPaint,factoryDuplicate} from './paint-palette.js?v=46';
import {GarageView} from './garage-view.js?v=46';
import {carPreview,garagePreviewAngle} from './showroom-model.js?v=46';
import {NightRunMusic} from './music.js?v=46';
import {NightRunOnline,leaderboard,hasTelegramAuth,telegramAccountId,syncOfflineRecords,telegramGarageCloud} from './online.js?v=46';
import {RecordSync} from './record-sync.js?v=46';
import {GarageSync,normalizeGarage,CLOUD_KEY,summaryGarage} from './garage-sync.js?v=46';
import {preloadImportedVehicle,importedMeshStatus,importedModelCredits,importedPreviewAsset} from './imported-vehicle.js?v=46';

const el=id=>document.getElementById(id);
const nrQuery=new URLSearchParams(location.search);
const lang=nrQuery.get('lang')==='uz'?1:0;
document.documentElement.lang=lang?'uz':'ru';
const t=(ru,uz)=>lang?uz:ru;
const metre=t(' м',' m');
const strings={
  tag:t('Ночная погоня','Tungi ta’qib'),start:t('На старт','Boshlash'),kmh:t('км/ч','km/h'),
  ranking:t('Рейтинг','Reyting'),garage:t('Гараж','Garaj'),config:t('Настройки','Sozlamalar'),parts:t('Тюнинг','Sozlash'),slots:t('5 слотов','5 bo‘lim'),rotate:t('Проведи пальцем, чтобы повернуть','Aylantirish uchun suring'),turn:t('Руль','Rul'),gas:t('Газ','Gaz'),brake:t('Тормоз','Tormoz'),boost:t('Нитро','Nitro'),drift:t('Дрифт','Drift')
};
for(const n of document.querySelectorAll('[data-l]'))n.textContent=strings[n.dataset.l];
if(lang)for(const [id,v] of Object.entries({garageBack:'Orqaga',garagePrev:'Oldingi mashina',garageNext:'Keyingi mashina',raceSound:'Ovoz',garageOpen:'Garaj',mapSelect:'Yo‘lni tanlash',exit:'O‘yinlar',sound:'Ovoz',config:'Sozlamalar',help:'Qo‘llanma',prev:'Oldingi yo‘l',next:'Keyingi yo‘l',pause:'Pauza',left:'Chapga',right:'O‘ngga',wheel:'Rul',boost:'Nitro',drift:'Drift',labClose:'Orqaga',before:'Oldingi effekt',after:'Keyingi effekt'}))el(id).ariaLabel=v;
const storage='mirohodec:night-run:v1:';
function read(key,def=0){try{const v=JSON.parse(localStorage.getItem(storage+key));return typeof v===typeof def?v:def}catch{return def}}
function save(key,v){try{localStorage.setItem(storage+key,JSON.stringify(v))}catch{}}
let recordStorage=null;try{recordStorage=window.localStorage}catch{}
const records=new RecordSync({storage:recordStorage,prefix:storage,routes,account:telegramAccountId(),getAccount:telegramAccountId,submit:syncOfflineRecords,online:()=>navigator.onLine!==false});
const embedded=window.parent!==window;
const creditLabel='CR';
const creditNumberFormat=new Intl.NumberFormat(lang?'uz-UZ':'ru-RU');
const creditFmt=n=>creditNumberFormat.format(Math.floor(n))+' '+creditLabel;
const validInt=(n,lo,hi)=>Number.isFinite(n)?limit(Math.floor(n),lo,hi):lo;
const garageSync=new GarageSync({
  storage:recordStorage,prefix:storage,account:telegramAccountId(),getAccount:telegramAccountId,
  cloud:telegramGarageCloud(CLOUD_KEY),online:()=>navigator.onLine!==false,
  canSync:()=>!document.hidden&&!['run','count','pause','wreck'].includes(view),
  onChange:next=>{
    const was=garage.equipped;garage=next;
    if(garageCurrent===was)garageCurrent=garage.equipped;
    paintPreview=null;updateGarageFunds();
    if(was!==garage.equipped){prefetchRaceCar(garage.equipped);preloadImportedVehicle(garage.equipped,2)}
    if(view==='garage')renderGarage(false);else if(view==='home')menu()
  },onStatus:updateGarageSyncStatus
});
let garage=garageSync.current(),bankedRaceCredits=0,finishBonus=0,bonusPaid=false,garageObserver=null,garageRenderer=null,garageResizeObserver=null,garageCurrent=garage.equipped;
function updateGarageFunds(){for(const id of ['garageFunds','garageBalance'])if(el(id))el(id).textContent=creditFmt(garage.credits)}
function saveGarage(){garage=normalizeGarage(garage);garageSync.capture(garage);updateGarageFunds()}
function creditRun(){
  if(!race)return 0;const earned=validInt(race.credits,0,1e8),delta=earned-bankedRaceCredits;
  if(delta>0){garage.credits=validInt(garage.credits+delta,0,1e9);bankedRaceCredits=earned;saveGarage();return delta}
  return 0;
}
const selectedCar=()=>cars.find(c=>c.id===garage.equipped)||cars[0];
function carFinish(car,tuning){
  const parts=tuning.installed,base=tuningVisuals(tuning);
  return {...base,cooling:parts.engine,gear:parts.transmission,stance:parts.suspension,rubber:parts.tires};
}
function raceOptions(){const car=selectedCar(),tuning=garage.parts[car.id]||normalizeTuning();return {arcadeSteering:true,carId:car.id,condition:climate,tier:car.tier,brakes:1+.04*(tuning.installed.brakes||0),stats:tuningStats(car.id,tuning),tuningVisuals:carFinish(car,tuning)}}
function carName(car){return car?.name?.[lang]||car?.id||'Night Run'}
function prefetchRaceCar(id){
  // Fetch only the selected player's authorized local LODs, not all car models.
  return Promise.all([preloadImportedVehicle(id,0),preloadImportedVehicle(id,1)]);
}
function renderPreviewTo(img,car,paintOverride=null){
  try{
    const visual=carFinish(car,garage.parts[car.id]||normalizeTuning());
    if(paintOverride!==null)visual.paint=paintOverride;
    const c=carPreview(car.id,garagePreviewAngle,visual);
    img.src=typeof c==='string'?c:c.toDataURL('image/png');img.hidden=false;
  }catch{img.hidden=true}
}
function previewImage(car,paintOverride=null){
  const img=document.createElement('img');img.className='vehicle-preview';img.alt=carName(car);
  const state=importedMeshStatus(car.id,0),preview=importedPreviewAsset(car.id);
  if(preview&&state!=='ready'){img.src='./'+preview+'?v=46';img.hidden=false}else renderPreviewTo(img,car,paintOverride);
  if(state!=='procedural'&&state!=='ready')preloadImportedVehicle(car.id,0).then(ready=>{
    if(ready&&img.isConnected&&view==='garage')renderPreviewTo(img,car,paintOverride);
  });
  return img;
}
const duration=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')+'.'+Math.floor(s*10%10);
let route=limit(Math.round(read('track')),0,routes.length-1),muted=read('mute',false);
// Preserve the saved quality modes while selecting a larger pixel budget
// on tablets/desktop displays rather than scaling a phone-size canvas up.
const forceLite=nrQuery.get('engine')==='lite';
let quality=validInt(read('quality'),0,4),adaptiveStage=graphicsProfile(quality,displayMetrics()).stage;
const raceQuality=(lite=false)=>graphicsProfile(quality,displayMetrics(),'race',lite);
const climates=['auto','day','sunset','night','rain'];
let climate=read('condition','auto');if(!climates.includes(climate))climate='auto';
let arrows=read('arrows',false);
// Automatic acceleration is now standard; the old manual preference is retired.
document.querySelector('.steer').classList.toggle('arrows',arrows);
let reduced=read('calm',matchMedia('(prefers-reduced-motion:reduce)').matches);
let view='home',pausedFrom='',race,painter,weather,stage=6,world=el('world');
let scale=1,frames=0,elapsed=0,last=0,task=0,msgUntil=0,count=0,countTotal=0,endTimer=0;
const input={brake:false,boost:false,drift:false,left:false,right:false,axis:0,drag:0},held=new Map();
const driving=()=>view==='run'||view==='count';
const releaseWheel=bindWheel(el('wheel'),input,()=>!arrows&&driving());
let swipe=null;
let sound,gain,motor,volume,music,crashBuffer;
function prepareCrashSound(){
  if(crashBuffer||!sound?.createBuffer)return;
  // Original 119 → 25 Hz sawtooth sweep, precomputed before the race.
  // An impact only needs a one-shot playback node instead of building the
  // oscillator, envelope and ramps on the busy collision frame.
  const rate=sound.sampleRate,duration=.34,n=Math.ceil((duration+.02)*rate);
  const buffer=sound.createBuffer(1,n,rate),wave=buffer.getChannelData(0);
  let phase=0;
  for(let i=0;i<n;i++){
    const t=i/rate,f=Math.min(1,t/duration);
    phase=(phase+119*Math.pow(25/119,f)/rate)%1;
    wave[i]=(2*phase-1)*.86*Math.pow(.0001/.86,f)*(t>duration?Math.max(0,1-(t-duration)/.02):1);
  }
  crashBuffer=buffer;
}
function playCrashSound(){
  if(!sound||muted)return;
  try{
    if(crashBuffer){const source=sound.createBufferSource();source.buffer=crashBuffer;source.connect(gain);source.onended=()=>source.disconnect();source.start();return;}
  }catch{}
  ping(119,25,.34,.86,'sawtooth');
}
function soundStart(){
  if(muted)return;
  try{
    if(!sound){
      sound=new (window.AudioContext||window.webkitAudioContext)();
      gain=sound.createGain();gain.gain.value=.27;gain.connect(sound.destination);
      motor=sound.createOscillator();volume=sound.createGain();volume.gain.value=0;
      motor.type='triangle';motor.frequency.value=55;motor.connect(volume);volume.connect(gain);motor.start();music=new NightRunMusic(sound,gain);
      try{prepareCrashSound()}catch{}
    }
    sound.resume().catch(()=>{});
    music?.setMuted(muted);if(['count','run'].includes(view))music?.start();
  }catch{}
}
function ping(hz,end,length,level=.26,type='sine'){
  if(!sound||muted)return;
  const o=sound.createOscillator(),v=sound.createGain(),now=sound.currentTime;
  o.type=type;o.frequency.setValueAtTime(hz,now);o.frequency.exponentialRampToValueAtTime(end,now+length);
  v.gain.setValueAtTime(level,now);v.gain.exponentialRampToValueAtTime(.0001,now+length);
  o.connect(v);v.connect(gain);o.onended=()=>{o.disconnect();v.disconnect()};o.start(now);o.stop(now+length+.02);
}
function soundIcon(){
  for(const id of ['sound','raceSound']){const b=el(id);if(b){b.querySelector('use').setAttribute('href',muted?'#quiet':'#vol');b.setAttribute('aria-pressed',String(!muted))}}
}
function soundChange(){
  muted=!muted;save('mute',muted);soundIcon();
  if(!muted)soundStart();
  if(gain)gain.gain.value=muted?0:.27;
  music?.setMuted(muted);
  ping(520,700,.13)
}
function menu(){
  const r=routes[route],record=records.best(route);
  el('index').textContent=r.city[lang].split(' · ')[0];
  el('name').textContent=r.name[lang];
  el('length').textContent=route===2?'∞':(r.length/1000).toFixed(1).replace('.',',')+t(' км',' km');
  el('garageFunds').textContent=creditFmt(garage.credits);
  el('record').textContent=record?t('Рекорд  ','Rekord  ')+(route===2?record+metre:duration(record)):
    [t('Уйди от погони','Ta’qibdan qoching'),t('Плотный поток','Tirband yo‘l'),t('Продержись как можно дольше','Imkon qadar uzoq yuring') ][route]||t('Новая трасса','Yangi yo‘l');
}
function track(s){route=(route+s+routes.length)%routes.length;save('track',route);menu()}
function loseKeys(){
  held.clear();releaseWheel();swipe=null;
  input.axis=0;input.drag=0;
  for(const k of ['boost','drift','left','right']){input[k]=false;el(k).classList.remove('held')}
}
function schedule(){
  if(!task&&['count','run','lab','spectate'].includes(view)&&!document.hidden)task=requestAnimationFrame(tick)
}
let clearAtlas;
function mode(name){
  clearAtlas?.();clearAtlas=null;
  garageObserver?.disconnect();garageObserver=null;
  if(name!=='garage')disposeGarage();
  el('garageScreen').hidden=name!=='garage';
  if(name!=='wreck'&&endTimer){clearTimeout(endTimer);endTimer=0}
  view=name;document.body.dataset.mode=name;
  const home=['home','options','help','select-mode','lobby','connect','ranking','maps'].includes(name);
  el('home').hidden=el('art').hidden=!home;
  el('home').inert=name!=='home';
  el('hud').hidden=!['run','count','pause','end','wreck'].includes(name);
  el('hud').inert=!['run','count'].includes(name);
  el('spectator').hidden=name!=='spectate';
  el('count').hidden=name!=='count';
  el('lab').hidden=name!=='lab';
  el('panels').hidden=!['options','help','pause','end','select-mode','lobby','connect','ranking','maps'].includes(name);
  if(volume&&name!=='run')volume.gain.value=0;
  if(['count','run','spectate'].includes(name)&&!muted)music?.start();else music?.pause();
  if(name!=='run')loseKeys();
  if(name==='home')menu();
  if(['home','garage','end'].includes(name))garageSync.schedule(180,true);
  if(task)cancelAnimationFrame(task);task=0;
  last=0;schedule()
}
function panel(name,title){
  mode(name);
  const page=el('box');page.scrollTop=0;page.classList.remove('nr-garage-panel','nr-result-panel','nr-settings-panel','nr-promo-panel');page.replaceChildren();
  const h=document.createElement('h1');h.id='panelTitle';h.textContent=title;page.append(h);
  function row(label,css='soft',fn,value=''){
    const n=document.createElement(fn?'button':css==='metric'?'div':'p');
    n.textContent=label;n.className=css;
    if(value!==''){const b=document.createElement('b');b.textContent=value;n.append(b)}
    if(fn)n.onclick=fn;
    page.append(n);
    return n
  }
  return {page,text:label=>row(label,''),button:(label,fn,primary=false)=>row(label,primary?'gold':'soft',fn),
    pick:(label,v,fn)=>row(label,'option',fn,v),metric:(label,v)=>row(label,'metric',null,v)}
}
const toHome=()=>{leaveOnline();mode('home')};
const backLabel=t('Назад','Orqaga'),again=t('Ещё раз','Qayta o‘ynash'),mainLabel=t('В меню','Menyu');
function maps(){
  const p=panel('maps',t('Выбор трассы','Yo‘l tanlash'));
  clearAtlas=openAtlas(p.page,route,lang,climate,i=>{
    const v=records.best(i);return v?(i===2?v+metre:duration(v)):'';
  },i=>{route=i;save('track',route);toHome()},toHome,svgIcon('arrow'));
}
function disposeGarage(){
  garageObserver?.disconnect();garageObserver=null;
  garageResizeObserver?.disconnect();garageResizeObserver=null;
  if(garageRenderer){try{garageRenderer.stop();garageRenderer.dispose()}catch{}garageRenderer=null;const c=el('garageCanvas');if(c)c.replaceWith(c.cloneNode(false))}
}
function svgIcon(name){
  const n=document.createElementNS('http://www.w3.org/2000/svg','svg');
  const use=document.createElementNS('http://www.w3.org/2000/svg','use');use.setAttribute('href','#'+name);n.append(use);n.setAttribute('aria-hidden','true');return n
}
const newParts={wheels:'partWheels',brakes:'brakes',spoiler:'partSpoiler',paint:'partPaint',interior:'partSeat',tint:'partTint'};
let garagePanel='',paintPreview=null;
function garageCustomize(panel){
  garagePanel=panel;paintPreview=null;
  const show=Boolean(panel),painting=panel==='paint';
  el('garageScreen').classList.toggle('tuning',show);
  el('tuningPanel').hidden=!show;
  el('tuneToggle').setAttribute('aria-expanded',String(panel==='tuning'));
  el('paintToggle').setAttribute('aria-expanded',String(painting));
  el('garagePanelTitle').textContent=painting?t('Покраска','Bo‘yash'):strings.parts;
  el('garageParts').classList.toggle('paint-mode',painting);
  if(view==='garage')renderGarage(false);
  requestAnimationFrame(()=>garageRenderer?.resize());
}
function garageTuning(show){garageCustomize(show?'tuning':'')}
function garageBack(){
  if(garagePanel)garageCustomize('');else toHome()
}
function setThumbnail(img){
  if(img?.dataset.preview){img.src=img.dataset.preview;delete img.dataset.preview}
}
function populateStrip(stock){
  const rail=el('garageStrip');
  garageObserver?.disconnect();
  const cells=document.createDocumentFragment();
  if('IntersectionObserver' in window)garageObserver=new IntersectionObserver(entries=>{
    for(const e of entries)if(e.isIntersecting){setThumbnail(e.target);garageObserver.unobserve(e.target)}
  },{root:rail,rootMargin:'0px 135px'});
  for(const car of stock){
    const b=document.createElement('button');b.dataset.id=car.id;b.className='model-tile';
    const image=document.createElement('img');image.alt='';image.decoding='async';
    image.draggable=false;const importedPreview=importedPreviewAsset(car.id);image.classList.toggle('imported-thumb',Boolean(importedPreview));image.dataset.preview='./'+(importedPreview||'assets/cars/'+car.id+'.webp')+'?v=46';
    const info=document.createElement('span'),name=document.createElement('strong');
    const grade=document.createElement('small');grade.textContent=['C','B','A','S'][car.tier];grade.dataset.tier=car.tier;grade.title=classes[car.tier][lang];
    name.textContent=carName(car);b.append(image,grade,name,info);cells.append(b);
    b.onclick=()=>{if(garageCurrent!==car.id){garageCurrent=car.id;paintPreview=null;renderGarage(false)}};
    setThumbnail(image);
  }
  rail.replaceChildren(cells);rail.scrollLeft=0;
}
function markCurrent(car){
  const rail=el('garageStrip');
  for(const button of rail.children){
    const current=button.dataset.id===car.id;
    const c=cars.find(v=>v.id===button.dataset.id);
    button.setAttribute('aria-pressed',String(current));
    const active=garage.equipped===c.id,owned=garage.owned.includes(c.id);
    button.classList.toggle('owned',owned);
    button.querySelector('span').textContent=active?t('Выбрана','Tanlangan'):owned?t('В гараже','Garajda'):creditFmt(c.price);
    if(current){
      setThumbnail(button.querySelector('img'));
      const x=button.offsetLeft;
      if(x<rail.scrollLeft||x+button.offsetWidth>rail.scrollLeft+rail.clientWidth)
        rail.scrollTo({left:x-(rail.clientWidth-button.offsetWidth)/2,behavior:reduced?'instant':'smooth'});
    }
  }
}

function refreshGarageOrder(force=false){
  const ordered=orderGarageCars(cars,routes[route],car=>tuningStats(car.id,garage.parts[car.id]||normalizeTuning()));
  if(force||ordered.some((car,i)=>car.id!==garageOrder[i]?.id)){
    garageOrder=Object.freeze(ordered);
    populateStrip(garageOrder);
  }
}
function fillGarage(){
  if(!cars.some(c=>c.id===garageCurrent))garageCurrent=garage.equipped;
  refreshGarageOrder(!el('garageStrip').children.length);
  renderGarage(false);
}
function garageMenu(){
  leaveOnline();disposeGarage();if(painter)resetView();
  garageCurrent=garage.equipped;
  mode('garage');garageTuning(false);el('garageFallback').hidden=true;
  el('zoomIn').ariaLabel=t('Приблизить','Yaqinlashtirish');
  el('zoomOut').ariaLabel=t('Отдалить','Uzoqlashtirish');
  el('closeParts').ariaLabel=t('Закрыть','Yopish');
  el('paintToggle').querySelector('span').textContent=t('Покраска','Bo‘yash');
  el('garageStrip').ariaLabel=t('Автомобили','Avtomobillar');
  fillGarage();
  requestAnimationFrame(()=>{
    if(view!=='garage')return;
    try{
      garageRenderer=new GarageView(el('garageCanvas'),garageCurrent,quality);
      garageRenderer.setCar(garageCurrent,carFinish(cars.find(c=>c.id===garageCurrent),garage.parts[garageCurrent]||normalizeTuning()));
      garageRenderer.resize();garageRenderer.start();
      el('garageFallback').hidden=true;
      if(typeof ResizeObserver==='function'){garageResizeObserver=new ResizeObserver(()=>{garageRenderer?.resize()});garageResizeObserver.observe(el('garageStage'))}
    }catch{
      garageRenderer=null;showGarageFallback()
    }
  })
}
function showGarageFallback(){
  const car=cars.find(c=>c.id===garageCurrent)||cars[0],box=el('garageFallback');
  box.hidden=false;box.replaceChildren(previewImage(car,garagePanel==='paint'?paintPreview:null))
}
function moveGarage(step){
  const stock=garageOrder,i=stock.findIndex(c=>c.id===garageCurrent);
  const next=limit(Math.max(0,i)+step,0,stock.length-1);garageCurrent=stock[next].id;paintPreview=null;renderGarage(false)
}
const partIcons={...newParts,engine:'partEngine',transmission:'partTransmission',suspension:'partSuspension',tires:'partTires',bodyKit:'partBodyKit'};
const statNames={speed:['Скорость','Tezlik'],accel:['Разгон','Tezlanish'],grip:['Сцепление','Ilashish'],nitro:['Нитро','Nitro'],armor:['Прочность','Mustahkamlik'],weight:['Вес','Vazn']};
function partLabel(part){return part?.name?.[lang]||part?.name?.[0]||t('Штатная деталь','Standart qism')}
function modifierLabel(part){
  const modifiers=part?.modifiers||{};
  return Object.entries(modifiers).filter(([k,v])=>Number.isFinite(v)&&v!==0).map(([k,v])=>{
    const unit=Math.round(Math.abs(v)*100),prefix=v>0?'+':'−';
    return (statNames[k]?.[lang]||k)+' '+prefix+unit+'%'
  }).join(' · ')
}
function renderGarage(preserveScroll=true){
  if(view!=='garage')return;
  refreshGarageOrder();
  const car=cars.find(c=>c.id===garageCurrent)||cars[0];garageCurrent=car.id;
  const owned=garage.owned.includes(car.id),tuning=garage.parts[car.id]||normalizeTuning();
  el('garageBalance').textContent=creditFmt(garage.credits);
  el('garageName').textContent=carName(car);markCurrent(car);
  const stageLoading=el('garageModelLoading'), preview=importedPreviewAsset(car.id);
  const stageImage=stageLoading.querySelector('img');
  if(preview){const url='./'+preview+'?v=46';if(stageImage.getAttribute('src')!==url)stageImage.src=url;}else stageImage.removeAttribute('src');
  stageLoading.querySelector('.garage-loading-label').textContent=t('Загрузка автомобиля…','Avtomobil yuklanmoqda…');
  stageLoading.querySelector('.garage-unavailable-label').textContent=t('Модель не загрузилась','Model yuklanmadi');
  const stock=garageOrder,stats=tuningStats(car.id,tuning);
  el('garagePrev').disabled=stock.indexOf(car)<=0;el('garageNext').disabled=stock.indexOf(car)>=stock.length-1;
  el('garageOrdinal').textContent=classes[car.tier][lang]+' · '+(stock.indexOf(car)+1)+' / '+stock.length;
  const action=el('garageEquip');action.disabled=owned&&garage.equipped===car.id||!owned&&garage.credits<car.price;
  action.textContent=owned?(garage.equipped===car.id?t('Выбрана','Tanlangan'):t('Выбрать','Tanlash')):t('Купить · ','Sotib olish · ')+creditFmt(car.price);action.classList.toggle('credit-price',!owned);
  action.onclick=()=>{
    if(!garage.owned.includes(car.id)){
      if(garage.credits<car.price)return;
      garage.credits-=car.price;garage.owned.push(car.id);garage.parts[car.id]=progressiveTuning();garage.paints[car.id]=[0];
    }
    garage.equipped=car.id;prefetchRaceCar(car.id);preloadImportedVehicle(car.id,2);saveGarage();renderGarage()
  };
  const list=el('garageParts'),scroll=preserveScroll?list.scrollTop:0;list.replaceChildren();
  const measures=document.createElement('div');measures.className='garage-specs';
  measures.title=t('Игровые характеристики выбранной трассы','Tanlangan yo‘lning o‘yin xususiyatlari');
  const perf=drivingPerformance(car.id,stats,routes[route]);
  for(const [label,amount] of [[t('Макс. скорость','Maks. tezlik'),Math.round(perf.cruise*3.6)+t(' км/ч',' km/h')],[t('0–100 км/ч','0–100 km/h'),perf.zeroTo100.toFixed(1)+t(' с',' s')],[t('С нитро','Nitro bilan'),Math.round(perf.boosted*3.6)+t(' км/ч',' km/h')]]){
    const box=document.createElement('div'),value=document.createElement('b');
    box.textContent=label;value.textContent=amount;box.append(value);measures.append(box)
  }
  el('garageStats').replaceChildren(measures);
  if(!owned){const note=document.createElement('p');note.className='tune-lock';
    const missing=Math.max(0,car.price-garage.credits);
    note.textContent=missing?t('Не хватает ','Yana kerak ')+creditFmt(missing):t('Купи машину для тюнинга','Tuning uchun mashinani sotib oling');list.append(note)
  }
  if(garagePanel==='paint')renderPaintPanel(list,car,owned,tuning);
  else for(const [slot,meta] of Object.entries(slots)){
    if(slot==='paint')continue;
    const installed=tuning.installed[slot]||0,unlocked=tuning.unlocked[slot]||0,max=meta.max||5;
    const item=document.createElement('article');item.className='tune-part'+(owned&&unlocked===0?' tune-stock':'');
    const heading=document.createElement('div');heading.className='tune-heading';const icon=document.createElement('i');icon.append(svgIcon(partIcons[slot]||'settings'));
    const title=document.createElement('div'),name=document.createElement('strong'),badge=document.createElement('b');
    name.textContent=meta.name?.[lang]||slot;badge.textContent=installed+'/'+max;title.append(name);heading.append(icon,title,badge);item.append(heading);
    const progress=document.createElement('div');progress.className='tune-levels';progress.setAttribute('role','progressbar');progress.setAttribute('aria-valuemin','0');progress.setAttribute('aria-valuemax',String(max));progress.style.gridTemplateColumns='repeat('+max+',minmax(0,1fr))';progress.setAttribute('aria-valuenow',String(installed));
    for(let i=1;i<=max;i++){const seg=document.createElement('i');if(i<=installed)seg.className='installed';else if(i<=unlocked)seg.className='owned';progress.append(seg)}
    item.append(progress);
    const detail=document.createElement('small');detail.className='part-caption';
    const nextPart=getPart(slot,Math.min(max,unlocked+1));
    detail.textContent=installed?partLabel(getPart(slot,installed)):partLabel(getPart(slot,0));
    if(slot==='brakes'&&installed)detail.textContent+=' · +'+installed*4+'%';
    item.dataset.slot=slot;item.append(detail);
    if(owned){
      const actions=document.createElement('div');actions.className='tune-actions';
      const next=document.createElement('button');next.className='tune-buy';const cost=unlocked<max?partCost(slot,unlocked+1,car.id):null;
      next.textContent=cost===null?t('Максимум','Maksimum'):t('Улучшить · ','Yaxshilash · ')+creditFmt(cost);
      if(cost!==null){next.classList.add('credit-price');const upgrade=getPart(slot,unlocked+1);next.title=partLabel(upgrade);next.setAttribute('aria-label',partLabel(upgrade)+' · '+creditFmt(cost))}
      next.disabled=cost===null||garage.credits<cost;
      next.onclick=()=>{
        if(!garage.owned.includes(car.id))return;const current=garage.parts[car.id],nextLevel=(current.unlocked[slot]||0)+1,result=purchasePart(current,slot,nextLevel,garage.credits,car.id);
        if(result.ok){garage.credits=result.credits;garage.parts[car.id]=result.tuning;saveGarage();renderGarage()}
      };
      actions.classList.add('single');actions.append(next);item.append(actions);
    }
    list.append(item)
  }
  list.scrollTop=scroll;
  const visual=carFinish(car,tuning);
  if(garagePanel==='paint'&&paintPreview!==null)visual.paint=paintPreview;
  if(garageRenderer){try{garageRenderer.setCar(car.id,visual);el('garageFallback').hidden=true}catch{showGarageFallback()}}
  else if(!el('garageFallback').hidden)showGarageFallback();
}
function renderPaintPanel(list,car,owned,tuning){
  const installed=tuning.installed.paint||0,collection=ownedPaints(garage.paints[car.id],tuning);
  if(paintPreview===null)paintPreview=installed;
  const displayInstalled=factoryDuplicate(car.color,installed)?0:installed;
  const displayPreview=factoryDuplicate(car.color,paintPreview)?0:paintPreview;
  const choices=document.createElement('div');choices.className='paint-choices';
  for(const level of visiblePaintLevels(car.color,collection,installed)){
    const label=level===0?t('Заводской цвет','Zavod rangi'):partLabel(getPart('paint',level));
    const cost=paintCost(collection,level,car.id);
    const b=document.createElement('button');b.type='button';b.className='paint-option';b.dataset.paint=String(level);b.setAttribute('aria-pressed',String(level===displayPreview));
    const swatch=document.createElement('span');swatch.className='paint-swatch';
    swatch.style.setProperty('--paint-color',level===0?car.color:'#'+paintColors[level].toString(16).padStart(6,'0'));swatch.setAttribute('aria-hidden','true');
    const name=document.createElement('strong');name.textContent=label;
    const info=document.createElement('small');info.textContent=level===displayInstalled?t('Установлен','O‘rnatilgan'):cost===0?t('Доступен','Mavjud'):creditFmt(cost);
    b.append(swatch,name,info);
    b.onclick=()=>{paintPreview=level;renderGarage()};
    choices.append(b)
  }
  list.append(choices);
  const cost=paintCost(collection,paintPreview,car.id),action=document.createElement('button');
  action.id='paintApply';action.className='tune-buy paint-apply';action.textContent=!owned?t('Сначала купи машину','Avval mashinani sotib oling'):paintPreview===installed?t('Цвет установлен','Rang o‘rnatilgan'):cost===0?t('Применить цвет','Rangni qo‘llash'):t('Купить цвет · ','Rang sotib olish · ')+creditFmt(cost);
  action.disabled=!owned||paintPreview===installed||cost===null||garage.credits<cost;
  if(cost>0)action.classList.add('credit-price');
  action.onclick=()=>{
    if(!garage.owned.includes(car.id))return;
    const result=applyPaint(garage.parts[car.id],garage.paints[car.id],paintPreview,garage.credits,car.id);
    if(result.ok){garage.parts[car.id]=result.tuning;garage.paints[car.id]=result.owned;garage.credits=result.credits;saveGarage();renderGarage()}
  };
  list.append(action)
}
function carDetail(id){if(view!=='garage')garageMenu();garageCurrent=id;paintPreview=null;fillGarage()}
function ownerBonus(){
  const p=panel('options',t('Промокоды','Promokodlar'));
  p.page.classList.add('nr-promo-panel');
  const hero=document.createElement('div');hero.className='nr-promo-hero';
  hero.append(svgIcon('credit'));
  const details=document.createElement('div');
  const headline=document.createElement('strong');headline.textContent=t('Награды Night Run','Night Run mukofotlari');
  const instructions=document.createElement('p');instructions.textContent=t('Введи промокод. Награда за каждый код начисляется один раз на аккаунт Telegram.','Promokodni kiriting. Har bir kod uchun mukofot Telegram hisobiga bir marta beriladi.');
  details.append(headline,instructions);hero.append(details);p.page.append(hero);
  const label=document.createElement('label');label.htmlFor='nightRunPromoCode';label.textContent=t('Промокод','Promokod');p.page.append(label);
  const field=document.createElement('input');field.id='nightRunPromoCode';field.type='text';field.placeholder='NR-…';field.maxLength=32;field.autocomplete='off';field.autocapitalize='characters';field.spellcheck=false;field.setAttribute('aria-describedby','nightRunPromoMessage');p.page.append(field);
  const msg=document.createElement('p');msg.id='nightRunPromoMessage';msg.setAttribute('role','status');msg.setAttribute('aria-live','polite');p.page.append(msg);
  const button=p.button(t('Активировать','Faollashtirish'),async()=>{
    if(button.disabled)return;button.disabled=true;msg.className='';msg.textContent=t('Проверяем код…','Kod tekshirilmoqda…');
    try{
      if(!telegramAccountId()||!hasTelegramAuth())throw Error(t('Открой игру в Telegram.','Telegramda o‘yin oching.'));
      const value=field.value.trim().toUpperCase();
      if(!/^NR-[0-9A-F]{16}$/.test(value))throw Error(t('Неверный код.','Noto‘g‘ri kod.'));
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
      const bonusKey=({'8ed821533760949f7f2de7a541c892a79aa335c64fa0727f267af3e4ee4c0fcb':'ownerBonus2026','4df3cccd0ad38b43ba39217dc5b89303f0bbbb6c8d61aa86e4c0e08e655e227c':'ownerBonus2026b'})[hash];
      if(!bonusKey)throw Error(t('Неверный код.','Noto‘g‘ri kod.'));
      // A cloud-backed fresh snapshot prevents redeeming a consumed bonus on
      // another device. A cloud conflict must be resolved first.
      if(!await garageSync.flush()||garageSync.conflict)throw Error(t('Сначала синхронизируй облачный гараж.','Avval bulutli garajni sinxronlang.'));
      const latest=garageSync.current();
      if(latest[bonusKey])throw Error(t('Промокод уже использован.','Promokod ishlatilgan.'));
      latest.credits=validInt(latest.credits+100000,0,1e9);latest[bonusKey]=true;
      garage=latest;saveGarage();field.value='';field.disabled=true;
      // Do not announce success until the existing cloud save confirms it.
      const confirmed=await garageSync.flush();
      if(confirmed){msg.className='promo-success';msg.textContent=t('Начислено +100 000 CR.','+100 000 CR qo‘shildi.')}
      else{msg.className='promo-error';msg.textContent=t('Облачное подтверждение пока недоступно. Не вводи код повторно; синхронизируй гараж.','Bulut tasdig‘i hozircha mavjud emas. Kodni qayta kiritmang; garajni sinxronlang.')}
      return;
    }catch(e){msg.className='promo-error';msg.textContent=e.message||t('Не удалось начислить.','Mukofot berilmadi.')}
    button.disabled=false;
  },true);
  // The entry stays visible even when both previously issued codes are used.
  // Guest/offline states explain what is needed rather than hiding the form.
  if(!telegramAccountId()||!hasTelegramAuth()){
    field.disabled=button.disabled=true;msg.className='promo-error';
    msg.textContent=t('Открой игру через Telegram, чтобы активировать промокод.','Promokodni faollashtirish uchun Telegram orqali o‘yinni oching.');
  }else if(!garageSync.cloud){
    field.disabled=button.disabled=true;msg.className='promo-error';
    msg.textContent=t('Облачный гараж недоступен. Обнови Telegram и открой игру снова.','Bulutli garaj mavjud emas. Telegramni yangilang va o‘yinni qayta oching.');
  }else if(garageSync.conflict||garageSync.status==='offline'){
    msg.className='promo-error';
    msg.textContent=t('Проверь состояние облачного гаража. Для активации нужна синхронизация.','Bulutli garajni tekshiring. Faollashtirish uchun sinxronlash kerak.');
  }else if(garage.ownerBonus2026&&garage.ownerBonus2026b){
    msg.textContent=t('Ранее выданные коды уже использованы. Повторно награда не начисляется.','Avval berilgan kodlar ishlatilgan. Mukofot qayta berilmaydi.');
  }
  field.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();button.click()}});
  p.button(backLabel,settings);
}
function garageSyncLabel(status){
  return ({synced:t('Сохранён','Saqlandi'),pending:t('Сохранение…','Saqlanmoqda…'),loading:t('Загрузка…','Yuklanmoqda…'),offline:t('Локально · нет связи','Mahalliy · aloqa yo‘q'),conflict:t('Две версии','Ikki nusxa'),unavailable:t('Облако недоступно','Bulut mavjud emas'),guest:t('Гость','Mehmon')})[status]||t('Локально','Mahalliy')
}
function updateGarageSyncStatus(status){
  const notice=el('garageSyncNotice');if(notice)notice.hidden=status!=='conflict';
  const indicator=el('garageSyncState');if(indicator)indicator.textContent=garageSyncLabel(status);
  const setting=el('garageSyncOpen');if(setting){const label=setting.querySelector('b');if(label)label.textContent=garageSyncLabel(status)}
}
function garageCloudPanel(){
  const p=panel('options',t('Облачный гараж','Bulutli garaj'));
  const state=p.text(garageSyncLabel(garageSync.status));state.id='garageSyncState';
  const fmt=g=>{const s=summaryGarage(g);return creditFmt(s.credits)+' · '+s.cars+t(' авто',' mashina')};
  if(garageSync.conflict){
    p.text(t('Найдены разные сохранения. Выбери одну версию целиком: баланс и покупки не суммируются. Прежняя локальная копия сохранится как резервная.','Turli saqlanmalar topildi. Bitta nusxani tanlang: balans va xaridlar qo‘shilmaydi. Eski mahalliy nusxa zaxirada qoladi.'));
    p.metric(t('На устройстве','Qurilmada'),fmt(garageSync.current()));
    p.metric(t('В Telegram','Telegramda'),fmt(garageSync.conflict.garage));
    const resolve=async choice=>{
      for(const b of p.page.querySelectorAll('button'))b.disabled=true;
      await garageSync.resolve(choice);
      if(el('garageSyncState')===state)garageCloudPanel()
    };
    p.button(t('Использовать Telegram','Telegram nusxasini tanlash'),()=>resolve('cloud'),true);
    p.button(t('Сохранить эту версию в Telegram','Bu nusxani Telegramga saqlash'),()=>resolve('device'));
  }else{
    p.metric(t('Гараж','Garaj'),fmt(garageSync.current()));
    p.text(t('Машины, CR, улучшения и цвет сохраняются для твоего аккаунта Telegram. Без связи игра сохраняется на устройстве.','Mashinalar, CR, yangilanishlar va rang Telegram hisobingiz uchun saqlanadi. Aloqasiz qurilmada saqlanadi.'));
    p.button(t('Обновить сейчас','Hozir yangilash'),async()=>{
      await garageSync.flush();if(el('garageSyncState')===state)garageCloudPanel()
    },true);
  }
  p.button(backLabel,settings)
}
function modelCredits(){
  const p=panel('options',t('Авторы 3D-моделей','3D model mualliflari'));
  for(const item of importedModelCredits()){
    const car=cars.find(c=>c.id===item.id);if(!car)continue;
    p.metric(carName(car),item.license);
    p.text(item.attribution);
    if(/^https:\/\//.test(item.source)){
      const a=document.createElement('a');a.href=item.source;a.target='_blank';a.rel='noopener noreferrer';
      a.textContent=t('Источник модели','Model manbasi');a.style.color='var(--blue)';p.page.append(a);
    }
  }
  p.button(backLabel,settings,true);
}
function settings(){
  const previous=el('box'),scroll=previous.classList.contains('nr-settings-panel')?previous.scrollTop:0;
  const p=panel('options',t('Настройки','Sozlamalar'));p.page.classList.add('nr-settings-panel');
  function group(title){
    const section=document.createElement('section');section.className='nr-settings-group';
    const heading=document.createElement('h2');heading.textContent=title;section.append(heading);p.page.append(section);return section
  }
  function decorate(section,row,icon){
    const label=row.firstChild.textContent,value=row.querySelector('b');
    const badge=document.createElement('i');badge.className='nr-setting-icon';badge.append(svgIcon(icon));
    const caption=document.createElement('span');caption.textContent=label;
    const chevron=svgIcon('arrow');chevron.classList.add('nr-setting-chevron');
    row.replaceChildren(badge,caption,...(value?[value]:[]),chevron);
    section.append(row);return row
  }
  const screen=group(t('Изображение','Tasvir'));
  const modes=[t('Авто','Avto'),t('Высокая','Yuqori'),t('Низкая','Past'),t('Средняя','O‘rta'),t('Ультра','Ultra')];
  decorate(screen,p.pick(t('Графика','Grafika'),modes[quality],()=>{
    quality=qualityOrder[(qualityOrder.indexOf(quality)+1)%qualityOrder.length];
    save('quality',quality);resetView();settings()
  }),'settings');
  decorate(screen,p.pick(t('Погода','Ob-havo'),[t('По карте','Xaritadan'),t('День','Kunduzi'),t('Закат','Quyosh botishi'),t('Ночь','Tun'),t('Дождь','Yomg‘ir')][climates.indexOf(climate)],()=>{
    climate=climates[(climates.indexOf(climate)+1)%climates.length];save('condition',climate);settings()
  }),'partTint');
  decorate(screen,p.pick(t('Эффекты','Effektlar'),reduced?t('Мягкие','Yumshoq'):t('Полные','To‘liq'),()=>{reduced=!reduced;save('calm',reduced);settings()}),'bolt');
  decorate(screen,p.button(t('Сравнить эффекты','Effektlarni solishtirish'),labOpen),'partPaint');
  const control=group(t('Управление и звук','Boshqaruv va ovoz'));
  decorate(control,p.pick(t('Управление','Boshqaruv'),arrows?t('Стрелки','Strelkalar'):t('Руль','Rul'),()=>{
    arrows=!arrows;save('arrows',arrows);document.querySelector('.steer').classList.toggle('arrows',arrows);settings()
  }),'partTires');
  decorate(control,p.pick(t('Звук','Ovoz'),muted?t('Выкл.','O‘chiq'):t('Вкл.','Yoqiq'),()=>{soundChange();settings()}),muted?'quiet':'vol');
  const promo=decorate(control,p.pick(t('Промокоды','Promokodlar'),t('Ввести','Kiritish'),ownerBonus),'credit');promo.id='promoOpen';promo.classList.add('nr-promo-entry');
  if(hasTelegramAuth()){
    const sync=decorate(control,p.pick(t('Облачный гараж','Bulutli garaj'),garageSyncLabel(garageSync.status),garageCloudPanel),'garageCar');sync.id='garageSyncOpen';
  }
  if(importedModelCredits().length)decorate(control,p.button(t('Авторы 3D-моделей','3D model mualliflari'),modelCredits),'question');
  p.button(backLabel,toHome,true).classList.add('nr-settings-back');
  p.page.scrollTop=scroll
}
function help(){
  const p=panel('help',t('Как играть','Qanday o‘ynash kerak'));
  p.text(t('Доберись до финиша, пока патруль не догнал тебя. Рядом с мигалкой виден отрыв в метрах. Удары и заносы сокращают отрыв.','Patrul yetib olmasidan marraga yeting. Sirena yonida oraliq masofa metrda ko‘rsatiladi. To‘qnashuv va drift masofani qisqartiradi.'));
  p.text(t('Вращай руль или тяни за его центр. В режиме стрелок удерживай кнопку для поворота. Выбор руля или стрелок — в настройках. Собирай голубые молнии для пополнения нитро.','Rulni burang yoki markazidan torting. Strelkani ushlab tursangiz, mashina asta buriladi. Sozlamalarda rul yoki strelkalarni tanlang. Nitro uchun moviy chaqmoqlarni yig‘ing.'));
  p.text(t('Машина разгоняется сама. Рулём, стрелками или движением пальца проходи повороты. Удерживай «Дрифт» при входе в вираж и отпускай на выходе. Молния — нитро. Слева встречный поток. На ПК: ← → или A/D, C — дрифт, пробел — нитро, Esc — пауза.','Mashina avtomatik tezlashadi. Rul yoki strelkalar bilan buriling, burilishda Drift tugmasini ushlang. Chaqmoq — nitro. Chapda qarama-qarshi oqim. Kompyuterda ← → yoki A/D, drift C, nitro probel, pauza Esc.'));
  p.button(backLabel,toHome,true)
}
function resetView(){
  const old=painter;painter=null;
  world.replaceWith(world=world.cloneNode(false));old?.dispose?.();scale=1;adaptiveStage=raceQuality().stage;
}
function size(){
  if(!painter)return;
  const w=innerWidth,h=innerHeight;
  if(!w||!h)return;
  const p=raceQuality(painter.lite);
  const {width:W,height:H}=drawingBufferSize(w,h,devicePixelRatio||1,p,scale,painter.maxDimension);
  // Keep the main canvas at the chosen quality. Effects are semitransparent
  // and soft; their independent backing buffer keeps impact blits cheap.
  if(painter.backingWidth!==W||painter.backingHeight!==H){painter.resize(W,H);painter.backingWidth=W;painter.backingHeight=H;}
  const fx=effectsBufferSize(w,h,devicePixelRatio||1,W,H);
  weather?.resize(fx.width,fx.height);
}
function fallback(){
  resetView();painter=new Lite(world);size()
}
function init(){
  if(!weather)weather=new Weather(el('spray'));
  if(!painter){
    if(!forceLite){
      try{
        const profile=raceQuality();
        adaptiveStage=profile.stage;
        painter=new Metro(world,profile.stage,profile);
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
// Prepare shaders/textures during menu idle time rather than after a race tap.
let warmRenderQueued=false;
function warmRaceRenderer(){
  if(warmRenderQueued||painter||document.hidden)return;
  warmRenderQueued=true;
  const run=()=>{warmRenderQueued=false;if(!painter&&!document.hidden&&['select-mode','connect','lobby'].includes(view)){try{init()}catch{}}};
  if(typeof requestIdleCallback==='function')requestIdleCallback(run,{timeout:800});else setTimeout(run,350);
}
function paint(dt){
  const scene=view==='spectate'&&spectatorScene?spectatorScene:race;
  scene.cameraCalm=reduced;scene.cameraLite=!!painter?.lite;
  const k=view==='lab'?stage:quality===0?adaptiveStage:(painter.profile?.stage??raceQuality(painter.lite).stage);
  try{painter.draw(scene,k,view==='lab',view==='spectate'?false:input.brake)}
  catch(err){
    if(painter.lite)throw err;
    fallback();painter.draw(scene,k,view==='lab',view==='spectate'?false:input.brake);
  }
  weather.draw(scene,dt,k,painter.lite||scale<.8,reduced)
}
function labOpen(){
  stage=1;race=new Race(route,raceOptions());race.d=38;race.cars[0].x=5.4;race.cars[0].z=61;race.cells[0].z=54;
  init();mode('lab');labStep(0)
}
function labStep(n){
  stage=(stage+n+5)%6+1;
  el('stageNumber').textContent='0'+stage+' / 06';
  el('effect').textContent=[t('Город','Shahar'),t('Материалы','Materiallar'),t('Отражения','Akslar'),t('Свечение','Yorqinlik'),t('Свет в дожде','Yomg‘irda nur'),t('Цветокоррекция','Ranglar')][stage-1];
  paint(0);
  el('renderer').textContent=painter.lite?t('Экономный режим','Tejamkor rejim'):'WebGL · Three.js'
}
// Frequent readouts change independently; avoid mutating text nodes and
// data/style attributes whose displayed value is already correct.
function hudText(id,value){
  const node=el(id),text=String(value);if(node.textContent!==text)node.textContent=text;
}
function display(){
  const g=race;updateHealth(g.health);
  hudText('dist',(route===2?Math.floor(g.d):Math.ceil(g.remaining))+metre);
  hudText('time',duration(g.time));
  el('path').style.transform='scaleX('+(route===2?g.d%1000/1000:g.level)+')';
  const safe=g.duel&&!g.pursued;hudText('gap',safe?t('За P','P ortidan ')+(3-g.playerNumber):Math.ceil(g.gap)+metre);
  el('gap').parentNode.classList.toggle('hot',!safe&&g.gap<28);el('gap').parentNode.classList.toggle('safe',safe);
  hudText('speed',Math.round(g.speed*3.6));
  hudText('gear',g.speed<.4?'N':g.gear);
  el('revs').style.strokeDashoffset=String(100-g.rpm/80);
  el('nitro').style.transform='scaleX('+g.nitro/100+')';
  const event=el('event');if(g.time>=msgUntil&&event.className)event.className='';
  hudText('damage',g.crashes+' '+t('аварий','to‘qnashuv'));
  hudText('earned','+'+creditFmt(g.credits||0));
  const peer=g.peer,peerLine=el('peer');
  if(peerLine.hidden===Boolean(peer))peerLine.hidden=!peer;
  if(peer){const delta=Math.round(peer.d-g.d);hudText('peer','P'+peer.playerNumber+' · '+(peer.done?t('Финиш','Marra'):(delta>0?'+':'')+delta+metre))}
}

let online=null,onlineKind='',onlineStartAt=0,soloConnectTimer=0,countEndsAt=0,connectionEpoch=0,friendRoom=null,peerState=null,peerSeenAt=0,pursuitTarget=null;
let onlineRanked=false,netLost=false,spectatorScene=null;
function leaveOnline(){
  clearTimeout(soloConnectTimer);soloConnectTimer=0;
  spectatorScene=null;connectionEpoch++;const previous=online;online=null;onlineKind='';friendRoom=null;peerState=null;peerSeenAt=0;pursuitTarget=null;onlineRanked=false;onlineStartAt=0;netLost=false;
  try{previous?.close()}catch{}
}
let displayedHealth=-1;
function updateHealth(value,reset=false){
  const hp=limit(Number(value)||0,0,3),bar=el('health');if(!bar||(!reset&&hp===displayedHealth))return;
  displayedHealth=hp;
  bar.setAttribute('aria-label',t('Здоровье машины: ','Mashina holati: ')+hp+'/3');
  const hearts=bar.querySelectorAll('.nr-heart');
  hearts.forEach((heart,i)=>{
    const alive=i<hp;
    if(reset){heart.classList.remove('shatter');heart.dataset.alive=String(alive)}
    else if(heart.dataset.alive==='true'&&!alive){heart.dataset.alive='false';heart.classList.add('shatter');heart.addEventListener('animationend',()=>heart.classList.remove('shatter'),{once:true})}
    else if(heart.dataset.alive!==String(alive))heart.dataset.alive=String(alive);
  });
}
function updatePeer(dt=0){
  if(!race?.duel||!peerState)return;
  const age=peerSeenAt?limit((performance.now()-peerSeenAt)/1000,0,.18):0;
  const targetD=peerState.d+(peerState.done?0:(peerState.speed||0)*age);
  const old=race.peer;const blend=dt>0?1-Math.exp(-dt*14):1;
  race.peer={...peerState,d:old&&Math.abs(old.d-targetD)<55?old.d+(targetD-old.d)*blend:targetD,
    x:old?old.x+(peerState.x-old.x)*blend:peerState.x};
}
function countdownValue(){
  return Math.max(1,Math.min(3,Math.ceil(count/Math.max(.05,countTotal/3))));
}
function showCountdown(value){
  const digit=el('count'),valueText=String(value);
  if(digit.textContent===valueText)return;
  digit.textContent=valueText;
  if(!reduced&&digit.animate)digit.animate([
    {transform:'rotate(-6deg) scale(1.24)',opacity:.15},
    {transform:'rotate(-5deg) scale(1)',opacity:1,offset:.28},
    {transform:'rotate(-5deg) scale(1)',opacity:1}
  ],{duration:Math.min(500,Math.max(220,countTotal*270)),easing:'cubic-bezier(.18,.72,.32,1)'});
}
function launchRace(delayMs=2100){
  spectatorScene=null;prefetchRaceCar(garage.equipped);
  clearTimeout(soloConnectTimer);soloConnectTimer=0;
  soundStart();init();
  const number=onlineKind==='friend'?(online?.role==='guest'?2:1):0;
  const pursued=number? (pursuitTarget!==null?pursuitTarget===online?.id:number===2):true;
  race=new Race(route,{...raceOptions(),condition:number?(friendRoom?.condition||'auto'):climate,playerNumber:number,pursued});
  race.introProgress=delayMs>250?0:1;race.cameraCalm=reduced;
  bankedRaceCredits=0;finishBonus=0;bonusPaid=false;updateHealth(3,true);
  if(number){
    if(!peerState){const other=(friendRoom?.players||[]).find(p=>p.id!==online?.id);peerState={vehicle:other?.vehicle,id:other?.id||'',role:number===1?'guest':'host',playerNumber:3-number,d:0,x:number===1?5.4:1.8,speed:0,time:0,done:''}}
    updatePeer();
  }
  countEndsAt=performance.now()+Math.max(0,delayMs);onlineStartAt=online?countEndsAt:0;
  count=countTotal=Math.max(0,delayMs/1000);msgUntil=0;el('count').textContent='';el('event').className='';
  mode('count');showCountdown(countdownValue());display();paint(0);
  // The offline start is measured from the first visible frame. Preserve
  // the server countdown in a room, even when graphics preparation is slow.
  if(!online)countEndsAt=performance.now()+Math.max(0,delayMs);
  ping(380,330,.14);
}
function start(){ 
  prefetchRaceCar(garage.equipped);
  leaveOnline();
  const p=panel('select-mode',t('Режим игры','O‘yin rejimi'));
  p.text(routes[route].name[lang]);
  p.button(t('Одиночная гонка','Yakka poyga'),startSolo,true);
  p.button(t('С другом онлайн','Do‘st bilan onlayn'),friendMenu);
  p.button(t('Рейтинг трассы','Yo‘l reytingi'),showRanking);
  p.button(backLabel,toHome);
  warmRaceRenderer();
}
function raceLoadingArt(panel){
  const artwork=document.createElement('div');artwork.className='nr-race-loading';
  const hero=document.createElement('div');hero.className='nr-race-load-picture';
  const image=document.createElement('img');image.alt='';image.decoding='async';image.src='./assets/routes/'+route+'.webp';
  const caption=document.createElement('span');caption.textContent=routes[route].city[lang];
  hero.append(image,caption);
  const ring=document.createElement('div');ring.className='nr-race-spinner';ring.setAttribute('aria-hidden','true');
  const bar=document.createElement('div');bar.className='nr-race-load-line';bar.append(document.createElement('i'));bar.setAttribute('aria-hidden','true');
  const hint=document.createElement('small');hint.className='nr-race-loading-tip';
  const tips=[t('Держи дрифт одновременно с рулём','Burilishda drift tugmasini ushlang'),t('Следи за жёлтыми указателями поворота','Sariq burilish belgilarini kuzating'),t('Нитро помогает оторваться на прямой','Nitro tekis yo‘lda tezlashtiradi')];
  hint.textContent=tips[route%tips.length];
  artwork.append(hero,ring,bar,hint);panel.page.querySelector('h1')?.after(artwork);
}
function startSolo(){
  soundStart();leaveOnline();
  if(!hasTelegramAuth()){
    const p=panel('connect',t('Загрузка трассы','Yo‘l yuklanmoqda'));
    raceLoadingArt(p);p.text(routes[route].city[lang]);p.button(backLabel,toHome);
    const rev=connectionEpoch;
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(view==='connect'&&connectionEpoch===rev)launchRace()
    }));
    return;
  }
  connectOnline('solo');
}
function friendMenu(inviteCode=''){
  leaveOnline();
  const p=panel('lobby',t('Гонка с другом','Do‘st bilan poyga'));
  p.text(routes[route].name[lang]);
  if(!hasTelegramAuth()){
    p.text(t('Открой игру через Telegram, чтобы играть онлайн.','Onlayn o‘ynash uchun Telegram orqali oching.'));
    if(validRoom(inviteCode)){p.text(t('Код комнаты: ','Xona kodi: ')+inviteCode);p.button(t('Открыть Telegram','Telegramni ochish'),()=>window.open(roomInviteLink(inviteCode),'_blank','noopener,noreferrer'),true)}
    p.button(backLabel,start);return;
  }
  p.button(t('Создать комнату','Xona yaratish'),()=>{soundStart();connectOnline('create')},true);
  const inputCode=document.createElement('input');inputCode.className='room-code-input';
  inputCode.placeholder=t('Код комнаты','Xona kodi');if(validRoom(inviteCode))inputCode.value=inviteCode;inputCode.autocomplete='off';inputCode.maxLength=12;inputCode.autocapitalize='characters';inputCode.setAttribute('aria-label',inputCode.placeholder);
  const join=()=>{const code=inputCode.value.trim().toUpperCase();if(code){soundStart();connectOnline('join',code)}};
  inputCode.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();join()}});
  p.page.append(inputCode);p.button(t('Войти в комнату','Xonaga kirish'),join);
  p.button(backLabel,start);
}
function connectionPanel(kind){
  const p=panel('connect',kind==='solo'?t('Загрузка трассы','Yo‘l yuklanmoqda'):t('Подключение','Ulanmoqda'));
  raceLoadingArt(p);
  p.text(kind==='solo'?routes[route].city[lang]:t('Соединяемся с сервером игры…','O‘yin serveriga ulanmoqda…'));
  p.button(t('Отмена','Bekor qilish'),kind==='solo'?start:friendMenu);
}
async function connectOnline(kind,code){
  leaveOnline();onlineKind=kind==='solo'?'solo':'friend';connectionPanel(kind);
  const rev=connectionEpoch;
  // A cold Render service must never hold up a single-player start.
  // Keep ranking when the authenticated relay answers promptly; otherwise
  // start a local run and reject stale connection callbacks by epoch.
  if(kind==='solo')soloConnectTimer=setTimeout(()=>{if(rev===connectionEpoch&&view==='connect'){leaveOnline();launchRace()}},900);
  let client;
  try{
    const {carId,tuningVisuals}=raceOptions();
    const relayVisuals={...tuningVisuals,paint:legacyRelayPaint(selectedCar().color,tuningVisuals.paint||0)};
    client=new NightRunOnline({vehicle:{carId,tuningVisuals:relayVisuals},condition:climate,onEvent:event=>{if(online===client&&rev===connectionEpoch)onlineEvent(event)}});
    online=client;
    if(kind==='solo')await client.solo(route);
    else if(kind==='create')await client.create(route);
    else await client.join(code);
  }catch(e){if(rev===connectionEpoch)onlineFailed()}
}
function onlineFailed(){
  const kind=onlineKind;leaveOnline();
  if(kind==='solo'){launchRace();return}
  const p=panel('lobby',t('Не удалось подключиться','Ulanib bo‘lmadi'));
  p.text(t('Проверь интернет или код комнаты и попробуй ещё раз.','Internet yoki xona kodini tekshirib qayta urinib ko‘ring.'));
  p.button(t('Повторить','Qayta urinish'),friendMenu,true);p.button(backLabel,start);
}
const validRoom=room=>typeof room==='string'&&/^NR[0-9A-F]{8}$/.test(room);
function roomInviteLink(room){
  if(!validRoom(room))return '';
  try{if(embedded&&typeof parent.getNightRunInviteLink==='function')return parent.getNightRunInviteLink(room)}catch{}
  return 'https://t.me/Star_Shop_27_Bot?start=nr_'+room;
}
function shareRoom(room){
  const link=roomInviteLink(room);if(!link)return;
  const message=t('🏎 Night Run — присоединяйся к моей гонке!','🏎 Night Run — poygamga qo‘shiling!');
  const share='https://t.me/share/url?url='+encodeURIComponent(link)+'&text='+encodeURIComponent(message);
  try{
    const tg=(embedded?parent.Telegram:window.Telegram)?.WebApp;
    if(tg?.initData&&typeof tg.openTelegramLink==='function'){tg.openTelegramLink(share);return}
  }catch{}
  window.open(share,'_blank','noopener,noreferrer');
}
function roomMaps(){
  if(!friendRoom?.rematch||online?.phase!=='wait'||online.role!=='host')return;
  const p=panel('maps',t('Выбор трассы','Yo‘l tanlash'));
  clearAtlas=openAtlas(p.page,friendRoom.track,lang,friendRoom.condition||climate,i=>{
    const v=records.best(i);return v?(i===2?v+metre:duration(v)):'';
  },i=>{if(online?.chooseTrack(i)){p.page.querySelectorAll('button').forEach(b=>b.disabled=true)}else roomView(friendRoom)},()=>roomView(friendRoom),svgIcon('arrow'));
}
function roomView(room){
  friendRoom=room;prefetchRaceCar(garage.equipped);
  for(const player of room.players||[])if(player.vehicle?.carId)prefetchRaceCar(player.vehicle.carId);
  if(Number.isInteger(room.track)&&routes[room.track])route=room.track;
  const p=panel('lobby',t('Комната','Xona'));
  p.text(routes[route].name[lang]);
  const tag=document.createElement('button');tag.className='room-code';
  tag.textContent=String(room.code);tag.onclick=async()=>{try{await navigator.clipboard.writeText(String(room.code));tag.textContent=t('Скопировано','Nusxalandi');setTimeout(()=>{if(tag.isConnected)tag.textContent=String(room.code)},1000)}catch{}};
  p.page.append(tag);
  if(room.role==='host'&&validRoom(room.code)){
    p.button(t('Пригласить друга','Do‘stni taklif qilish'),()=>shareRoom(room.code),true);
    const copy=p.button(t('Скопировать ссылку','Havolani nusxalash'),async()=>{
      try{await navigator.clipboard.writeText(roomInviteLink(room.code));copy.textContent=t('Ссылка скопирована','Havola nusxalandi')}
      catch{const field=document.createElement('input');field.className='room-code-input';field.value=roomInviteLink(room.code);field.readOnly=true;p.page.append(field);field.focus();field.select()}
    });
  }
  p.text(t('Друг откроет приглашение и войдёт в твою комнату.','Do‘stingiz taklifni ochib xonaga kiradi.'));
  p.metric(t('Игроки','O‘yinchilar'),String(room.players?.length||1)+'/2');
  for(const player of room.players||[])p.text((player.role==='host'?'P1':'P2')+' · '+(player.id===online?.id?t('Ты','Siz'):t('Друг','Do‘st'))+(player.vehicle?' · '+carName(cars.find(c=>c.id===player.vehicle.carId)) : ''));
  const audio=p.button(t('Включить звук','Ovozni yoqish'),()=>{muted=false;save('mute',false);soundIcon();soundStart();if(gain)gain.gain.value=.27;ping(520,700,.15);audio.textContent=t('Звук включён','Ovoz yoqildi')});
  if(room.role==='host'){
    if(room.rematch)p.button(t('Выбрать другую трассу','Boshqa yo‘lni tanlash'),roomMaps);
    const b=p.button(t('Старт гонки','Poyga boshlash'),()=>{try{if(!online?.start())onlineFailed()}catch{onlineFailed()}},true);
    b.disabled=(room.players?.length||0)<2;
  }else p.text(t('Ждём старта от создателя комнаты.','Xona egasi startini kutamiz.'));
  p.button(t('Покинуть комнату','Xonadan chiqish'),friendMenu);
}
function onlineEvent(e){
  if(e.type==='room'){
    if(onlineKind==='friend'){
      friendRoom=e;
      if(['lobby','connect','maps'].includes(view))roomView(e);
      if(view==='end')refreshRoomResult();
      if(view==='spectate'&&e.phase==='wait')showRaceResult();
    }
    return;
  }
  if(e.type==='start'){
    if(!['connect','lobby','end','spectate'].includes(view))return;
    peerState=null;peerSeenAt=0;netLost=false;
    if(e.targetId!==undefined)pursuitTarget=e.targetId;
    if(Number.isInteger(e.track)&&routes[e.track])route=e.track;
    onlineRanked=true;launchRace(Number.isFinite(e.delayMs)?Math.max(0,e.delayMs):3000);return;
  }
  if(e.type==='pursuit'){
    pursuitTarget=e.targetId??null;
    if(race?.duel)race.setPursuit(pursuitTarget===online?.id);
    return;
  }
  if(e.type==='peer'){const role=e.player?.role;peerState={...e.player,vehicle:peerState?.vehicle||(friendRoom?.players||[]).find(p=>p.id===e.player?.id)?.vehicle,playerNumber:role==='host'?1:role==='guest'?2:(online?.role==='host'?2:1)};if(peerState.time===0&&peerState.d===0){peerState.x=peerState.playerNumber===2?5.4:1.8;peerState.speed=0;}peerSeenAt=performance.now();return}
  if(e.type==='ranked'||e.type==='ranking-error'){
    if(e.type==='ranked'&&race?.done&&race.id===e.track)records.markLive(e.track,race.d,race.time);
    const status=el('rankStatus');if(status)status.textContent=e.type==='ranked'?t('В рейтинге','Reytingda'):t('Локально','Mahalliy');
    return;
  }
  if(e.type==='result'){
    const r=el('onlineResult');if(r)r.textContent=e.winner===online?.id?t('Победа в гонке!','Poygada g‘alaba!'):e.winner?t('Друг победил','Do‘st g‘olib'):t('Гонка завершена','Poyga tugadi');if(view==='spectate')showRaceResult();refreshRoomResult(e.rematch===true);return;
  }
  if(e.type==='closed'||e.type==='error'){
    if(['connect','lobby','maps'].includes(view)){onlineFailed();return}
    if(['count','run','pause','end','wreck','spectate'].includes(view)){netLost=true;if(view==='spectate')showRaceResult();refreshRoomResult();onlineRanked=false;const r=el('onlineResult');if(r)r.textContent=t('Связь потеряна','Aloqa uzildi');const status=el('rankStatus');if(status)status.textContent=t('Локально','Mahalliy');if(race){race.peer=null;race.duel=false;race.playerNumber=0;race.pursued=true}}
  }
}
async function showRanking(){
  leaveOnline();
  const p=panel('ranking',t('Рейтинг трассы','Yo‘l reytingi'));
  p.text(routes[route].name[lang]);const current=route;
  const ownName=p.text(t('Имена из Telegram · офлайн-рекорды отмечены','Telegram nomlari · oflayn rekordlar belgilangan'));ownName.className='rank-note';
  const best=records.best(route);p.metric(t('Твой рекорд','Rekordingiz'),best?(route===2?best+metre:duration(best)):'—');
  const state=p.text(t('Загрузка рейтинга…','Reyting yuklanmoqda…'));
  p.button(t('Другая трасса','Boshqa yo‘l'),()=>{track(1);showRanking()});
  p.button(backLabel,start,true);
  try{
    await records.flush();
    if(view!=='ranking'||route!==current||!state.isConnected)return;
    const result=await leaderboard(current);
    if(view!=='ranking'||route!==current||!state.isConnected)return;
    const entries=result.entries||[];state.textContent=entries.length?t('Лучшие гонщики','Eng yaxshi poygachilar'):t('Результатов пока нет.','Hozircha natija yo‘q.');
    const table=document.createElement('div');table.className='rank-table';
    for(const entry of entries.slice(0,20)){
      const row=document.createElement('div');row.className='rank-row'+(entry.you?' mine':'');
      const name=document.createElement('span'),score=document.createElement('strong');
      const label=entry.username?'@'+String(entry.username).replace(/^@/,''):String(entry.name||'Racer');
      name.textContent=entry.rank+' · '+label+(entry.you?' · '+t('Ты','Siz'):'');
      if(entry.source==='offline'){const badge=document.createElement('small');badge.className='rank-source';badge.textContent=t('Офлайн','Oflayn');badge.title=t('Рекорд записан без подключения к серверу','Rekord serverga ulanmasdan yozilgan');name.append(badge)}
      score.textContent=current===2?Math.floor(entry.distance)+metre:duration(entry.time);
      row.append(name,score);table.append(row)
    }
    state.after(table);
  }catch{if(state.isConnected)state.textContent=t('Рейтинг пока недоступен.','Reyting hozircha mavjud emas.')}
}
function pause(){
  if(!['count','run'].includes(view))return;
  if(onlineKind==='friend'&&!netLost){notice(t('Онлайн-гонка без паузы','Onlayn poygada pauza yo‘q'),true);return}
  if(onlineKind==='solo'){if(view==='count')count=Math.min(count,1.05);leaveOnline()}
  pausedFrom=view;
  const p=panel('pause',t('Пауза','Pauza'));
  p.text(routes[route].name[lang]+'  ·  '+Math.round(race.d)+metre);
  p.button(t('Продолжить','Davom etish'),resume,true);
  p.button(t('Заново','Qaytadan'),start);p.button(mainLabel,toHome)
}
function resume(){
  if(pausedFrom==='count')countEndsAt=performance.now()+Math.max(0,count)*1000;
  soundStart();mode(pausedFrom)
}
function canWatchFriend(){return onlineKind==='friend'&&!netLost&&online?.phase==='run'&&!!race?.done&&!peerState?.done}
function showRaceResult(){
  if(!race?.done)return;
  mode('end');refreshRoomResult();if(painter)paint(0);
}
function beginSpectate(){
  if(!canWatchFriend())return;
  const other=(friendRoom?.players||[]).find(p=>p.id!==online?.id);
  const number=peerState?.playerNumber||(online?.role==='host'?2:1);
  const vehicle=peerState?.vehicle||other?.vehicle;
  if(!spectatorScene){
    spectatorScene=createSpectatorScene(route,vehicle,number,friendRoom?.condition||climate);
    if(vehicle?.carId)prefetchRaceCar(vehicle.carId);
  }
  el('spectatorTitle').textContent=t('Наблюдение','Kuzatuv')+' · P'+number;
  el('spectatorCar').textContent=vehicle?.carId?t('Машина: ','Mashina: ')+carName(cars.find(c=>c.id===spectatorScene.carId)):t('Машина друга · модель не передана','Do‘st mashinasi · model yuborilmagan');
  el('spectatorBack').textContent=t('Результаты','Natijalar');
  el('spectatorExit').textContent=t('Покинуть комнату','Xonadan chiqish');
  el('spectatorHint').textContent=t('Позиция друга в реальном времени · трафик приблизительный','Do‘stning jonli holati · taxminiy tirbandlik');
  mode('spectate');spectateFrame(0);paint(0);
}
function spectateFrame(dt){
  const reported=peerState?.vehicle;
  if(reported?.carId&&reported.carId!==spectatorScene.carId){
    spectatorScene=createSpectatorScene(route,reported,peerState.playerNumber,friendRoom?.condition||climate);prefetchRaceCar(reported.carId);
  }
  if(reported?.carId)hudText('spectatorCar',t('Машина: ','Mashina: ')+carName(cars.find(c=>c.id===spectatorScene.carId)));
  const age=peerSeenAt?(performance.now()-peerSeenAt)/1000:0;
  const followed=followSpectator(spectatorScene,peerState,dt,age);
  hudText('spectatorSpeed',followed?Math.round(peerState.speed*3.6)+' '+strings.kmh:'—');
  hudText('spectatorDistance',followed?Math.floor(peerState.d)+metre:'—');
  hudText('spectatorTime',followed?duration(peerState.time):'—');
  hudText('spectatorSignal',(!followed||!peerSeenAt||age>1.5)?t('Ждём данные друга…','Do‘st ma’lumoti kutilmoqda…'):peerState.done?t('Друг завершил гонку','Do‘st poygani tugatdi'):t('Эфир','Jonli'));
}
function refreshRoomResult(pendingRematch=false){
  const watch=el('watchFriend');if(watch)watch.hidden=!canWatchFriend();
  const b=el('roomAgain');if(!b)return;
  const active=!netLost&&online?.phase==='run',waiting=!netLost&&(pendingRematch||online?.rematch)&&online?.phase==='end';
  const sameRoom=!netLost&&online?.phase==='wait'&&friendRoom;
  const label=active?t('Друг ещё в гонке…','Do‘st hali poygada…'):waiting?t('Готовим комнату…','Xona tayyorlanmoqda…'):sameRoom?t('В комнату','Xonaga qaytish'):t('Новая комната','Yangi xona');
  b.replaceChildren(svgIcon('go'),document.createTextNode(label));b.disabled=!!(active||waiting);
  b.onclick=()=>sameRoom?roomView(friendRoom):friendMenu();
}
function finish(){
  const win=race.done==='escape',endless=route===2;
  if(online&&!netLost)try{online.finish(race)}catch{}
  creditRun();if(win&&!bonusPaid){finishBonus=Math.max(50,Math.round(routes[route].length/40));garage.credits=validInt(garage.credits+finishBonus,0,1e9);bonusPaid=true;saveGarage()}
  const friend=onlineKind==='friend';
  const best=records.best(route),score=endless?Math.floor(race.d):race.time;
  const record=endless?score>best:win&&(!best||score<best);
  if(record)records.capture(route,race.d,race.time,onlineRanked?6000:500);
  const p=panel('end',win?t('Ты ушёл от погони','Ta’qibdan qutuldingiz'):race.lossReason==='damage'?t('Машина разбита','Mashina shikastlandi'):t('Патруль догнал','Patrul yetib oldi'));
  p.page.classList.add('nr-result-panel');
  if(record){const h=el('panelTitle'),badge=document.createElement('span');badge.className='result-record';badge.textContent=t('Рекорд','Rekord');h.append(badge)}
  const grid=document.createElement('div');grid.className='result-grid';p.page.append(grid);
  const items=[
    ['finish',t('Дистанция','Masofa'),Math.floor(race.d)+metre],
    ['chrono',t('Время','Vaqt'),duration(race.time)],
    ['go',t('Обгоны','Quvib o‘tishlar'),String(race.passed)],
    ['heart',t('Аварии','To‘qnashuvlar'),String(race.crashes)],
    ['credit',t('Заработано','Daromad'),'+'+creditFmt((race.credits||0)+finishBonus)],
    ['finish',t('Очки','Ballar'),String(race.points)]
  ];
  for(const [icon,label,value] of items){
    const metric=document.createElement('div');metric.className='result-metric';const heading=document.createElement('span');heading.append(svgIcon(icon),document.createTextNode(label));const val=document.createElement('strong');val.textContent=value;metric.append(heading,val);grid.append(metric)
  }
  if((win||endless)&&onlineRanked){const status=p.text(t('В рейтинг…','Reytingga…'));status.id='rankStatus';status.className='result-caption result-short'}
  if(friend){const result=p.text(netLost?t('Связь потеряна','Aloqa uzildi'):t('Ждём друга…','Do‘st kutilmoqda…'));result.id='onlineResult';result.className='result-caption result-short'}
  const resultActions=document.createElement('div');resultActions.className='result-actions'+(friend?' friend-result':'');p.page.append(resultActions);
  const resultButton=(icon,label,fn,primary=false)=>{const b=document.createElement('button');b.className=primary?'result-action primary-home':'result-action';b.append(svgIcon(icon),document.createTextNode(label));b.onclick=fn;resultActions.append(b);return b};
  if(friend){
    const watch=resultButton('go',t('Наблюдать за другом','Do‘stni kuzatish'),beginSpectate,true);watch.id='watchFriend';
    resultButton('go',t('В комнату','Xonaga qaytish'),()=>{},true).id='roomAgain';refreshRoomResult();
    resultButton('arrow',t('Покинуть комнату','Xonadan chiqish'),toHome);
  }else{
    resultButton('go',again,startSolo,true);
    resultButton('garageCar',t('Гараж','Garaj'),garageMenu);
    resultButton('arrow',mainLabel,toHome);
  }
  ping(win?450:150,win?1020:42,.56);
  if(!win&&canWatchFriend())beginSpectate();
}
function notice(text,warn=false){
  const msg=el('event');msg.textContent=text;msg.className=warn?'on bad':'on';msgUntil=race.time+1.08
}
function tick(now){
  task=0;
  const dt=last?Math.max(.001,(now-last)/1000):0;last=now;
  if(view==='count'){
    const n=countdownValue();
    count=Math.max(0,(countEndsAt-performance.now())/1000);
    race.introProgress=countTotal>0?limit(1-count/countTotal,0,1):1;
    if(count<=0){race.introProgress=1;mode('run');ping(660,840,.21);notice(t('Уйди от погони','Ta’qibdan qoching'))}
    else if(n!==countdownValue()){showCountdown(countdownValue());ping(380,330,.14)}
  }else if(view==='run'){
    updatePeer(dt);race.step(dt,input);
    creditRun();
    if(online&&!netLost)try{online.update(race)}catch{}
    if(volume&&!muted){
      volume.gain.setTargetAtTime(race.boost?.18:.105,sound.currentTime,.04);
      motor.frequency.setTargetAtTime(29+race.rpm*.0145,sound.currentTime,.06);
    }
    for(const e of race.events){
      if(e==='crash'){notice(race.events.includes('police')?t('Столкновение с патрулём','Patrul bilan to‘qnashuv'):t('Столкновение','To‘qnashuv'),true);playCrashSound()}
      if(e==='near'){notice(t('Обгон','Quvib o‘tish')+' ×'+race.chain);ping(470,650,.13,.14)}
      if(e==='cell')ping(660,1200,.26);
      if(e==='coin')ping(740,1440,.18,.23);
      if(e==='boost')ping(87,336,.41,.27,'triangle');
      if(e==='drift')notice(t('Дрифт','Drift'));
    }
    race.events.length=0;display();
  }else if(view==='spectate'){
    if(!canWatchFriend()){showRaceResult();return}
    spectateFrame(dt);paint(dt);schedule();return;
  }else if(view==='lab')race.time+=Math.min(dt,.1);
  else return;
  // Ignore shader compilation and isolated long frames. Keep WebGL active
  // while reducing the backing resolution before changing visible effects.
  if(view==='run'&&race.time>.5&&race.impact<=0&&dt>0&&dt<.12&&!painter.lite){
    elapsed+=dt;frames++;
    if(frames>=60||elapsed>=2.1){
      const avg=elapsed/frames;
      const profile=painter.profile??raceQuality(),floor=profile.floor;
      if(avg>1/27&&scale>floor+.01){scale=Math.max(floor,scale*.86);size()}
      else if(avg>1/25&&quality===0&&adaptiveStage>2)adaptiveStage--;
      else if(avg<1/48&&scale<.99){scale=Math.min(1,scale+.075);size()}
      else if(avg<1/48&&quality===0&&adaptiveStage<profile.stage)adaptiveStage++;
      elapsed=frames=0;
    }
  }
  paint(dt);
  if(race.done){
    if(race.lossReason==='damage'){notice(t('Машина разбита','Mashina shikastlandi'),true);mode('wreck');endTimer=setTimeout(()=>{if(view==='wreck')finish()},700)}
    else finish();return
  }
  schedule()
}
function back(){
  if(view==='pause')resume();
  else if(view==='count'||view==='run'){if(onlineKind==='friend'&&!netLost)toHome();else pause()}
  else if(view==='home'&&embedded)parent.postMessage({type:'night-run:exit'},location.origin);
  else if(view==='lab')settings();
  else if(view==='spectate')showRaceResult();
  else if(view==='maps'&&onlineKind==='friend'&&friendRoom)roomView(friendRoom);
  else if(view==='end'&&onlineKind==='friend'&&!netLost){if(online?.phase==='wait'&&friendRoom)roomView(friendRoom);else if(online?.phase==='run')return;else toHome()}
  else if(view==='garage')garageBack();
  else toHome()
}
window.nightRunBack=back;
window.nightRunFlushGarage=()=>garageSync.flush(); // parent may allow a bounded final upload before removing iframe
window.addEventListener('pagehide',()=>{garageSync.close();records.close();disposeGarage();leaveOnline();music?.dispose();music=null;sound?.close().catch(()=>{});sound=motor=volume=gain=crashBuffer=null});
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(onlineKind==='friend'){loseKeys();music?.pause()}else pause();last=0}else{records.schedule(100,true);garageSync.schedule(100,true);if(['run','spectate'].includes(view)&&!muted)music?.start();schedule()}});
window.addEventListener('online',()=>{records.schedule(100,true);garageSync.schedule(100,true)});
window.addEventListener('pageshow',e=>{if(e.persisted){records.resume();garageSync.resume()}});
window.addEventListener('focus',()=>garageSync.schedule(100,true));
window.addEventListener('blur',()=>{if(onlineKind==='friend')loseKeys();else pause()});
window.addEventListener('resize',()=>{garageRenderer?.resize();if(painter){size();if(race&&view!=='home')paint(0)}});
function pedal(id,key,pressed){
  if(pressed)held.set(key,id);else held.delete(key);
  for(const v of ['boost','drift','left','right']){
    input[v]=Array.from(held.values()).includes(v);el(v).classList.toggle('held',input[v])
  }
}
for(const id of ['boost','drift','left','right']){
  const b=el(id);
  b.onpointerdown=e=>{
    if(view!=='run'&&view!=='count')return;
    e.preventDefault();b.setPointerCapture(e.pointerId);
    pedal(id,e.pointerId,true)
  };
  b.onlostpointercapture=b.onpointercancel=b.onpointerup=e=>pedal(id,e.pointerId,false)
}
el('screen').addEventListener('pointerdown',e=>{
  if(view==='run'&&!swipe&&!e.target.closest('button'))swipe={id:e.pointerId,x:e.clientX}
});
window.addEventListener('pointermove',e=>{
  if(view!=='run'||e.pointerId!==swipe?.id)return;
  const x=e.clientX-swipe.x;
  input.drag=limit(x/Math.max(105,innerWidth*.19),-.7,.7)
});
for(const event of ['pointerup','pointercancel'])window.addEventListener(event,e=>{if(e.pointerId===swipe?.id){swipe=null;input.drag=0}});
window.addEventListener('keydown',e=>{
  const k=e.code;
  if(e.target?.matches?.('input,textarea'))return;
  if(k==='Escape'||k==='KeyP'){if(!e.repeat)back();return}
  const dir=['ArrowLeft','KeyA'].includes(k)?-1:['ArrowRight','KeyD'].includes(k)?1:0;
  if(dir&&driving())e.preventDefault();
  if(dir&&!e.repeat){
    if(view==='home')track(dir);
    if(view==='lab')labStep(dir);
    if(driving())pedal(dir<0?'left':'right',k,true);
  }
  if(view==='home'&&k==='Enter'&&!e.repeat&&!e.target.closest('button')){e.preventDefault();start()}
  if(view!=='run'&&view!=='count')return;
  const drifting=k==='KeyC'||k==='ControlLeft'||k==='ControlRight';
  if(drifting||['Space','ShiftRight','ShiftLeft'].includes(k)){
    e.preventDefault();pedal(drifting?'drift':'boost',k,true)
  }
});
window.addEventListener('keyup',e=>pedal('',e.code,false));
document.addEventListener('pointerdown',()=>{if(!muted&&['lobby','count','run'].includes(view)&&(!sound||sound.state!=='running'))soundStart()},{passive:true});
document.addEventListener('contextmenu',e=>e.preventDefault());
for(const type of ['dblclick','gesturestart','gesturechange'])document.addEventListener(type,e=>{if(!e.target.closest?.('input,textarea,select'))e.preventDefault()},{passive:false});
el('prev').onclick=()=>track(-1);el('next').onclick=()=>track(1);
el('exit').hidden=!embedded;el('exit').onclick=back;
el('garageOpen').onclick=garageMenu;el('garageBack').onclick=garageBack;el('garagePrev').onclick=()=>moveGarage(-1);el('garageNext').onclick=()=>moveGarage(1);el('mapSelect').onclick=maps;el('help').onclick=help;el('config').onclick=settings;el('sound').onclick=soundChange;el('raceSound').onclick=soundChange;
el('tuneToggle').onclick=()=>garageTuning(el('tuningPanel').hidden);
el('paintToggle').onclick=()=>garageCustomize(garagePanel==='paint'?'':'paint');
el('closeParts').onclick=()=>garageCustomize('');
el('zoomIn').onclick=()=>garageRenderer?.setZoom(garageRenderer.zoom*1.18);
el('zoomOut').onclick=()=>garageRenderer?.setZoom(garageRenderer.zoom/1.18);
el('garageStrip').addEventListener('wheel',e=>{
  if(Math.abs(e.deltaY)>Math.abs(e.deltaX)){e.preventDefault();e.currentTarget.scrollLeft+=e.deltaY}
},{passive:false});
el('spectatorBack').onclick=showRaceResult;el('spectatorExit').onclick=toHome;
el('start').onclick=start;el('pause').onclick=pause;el('ranking').onclick=showRanking;
el('garageSyncNotice').onclick=garageCloudPanel;
el('before').onclick=()=>labStep(-1);el('after').onclick=()=>labStep(1);
el('labClose').onclick=settings;
menu();soundIcon();
// The outer cinematic loader reflects real asset preparation, not merely
// module initialization. Compact geometry for ALL imported cars and every
// catalog thumbnail are loaded before entering; selected car gets race and
// showroom detail as well. Heavy meshes for other cars upgrade seamlessly.
el('garageOpen').disabled=true;
async function prepareGarageAssets(){
  const jobs=[],selected=garage.equipped;
  const importIds=cars.filter(c=>importedPreviewAsset(c.id)).map(c=>c.id);
  const warmImage=src=>new Promise(resolve=>{
    const im=new Image();im.onload=im.onerror=()=>resolve();im.src=src;
  });
  if(importIds.includes(selected))for(const lod of [0,1,2])jobs.push(()=>preloadImportedVehicle(selected,lod));
  for(const id of importIds)if(id!==selected)jobs.push(()=>preloadImportedVehicle(id,0));
  for(const car of cars)jobs.push(()=>warmImage('./'+(importedPreviewAsset(car.id)||'assets/cars/'+car.id+'.webp')+'?v=46'));
  let next=0,done=0;
  function report(){
    const progress=Math.round(done*100/Math.max(1,jobs.length));
    document.documentElement.dataset.assetProgress=String(progress);
    if(embedded)try{parent.postMessage({type:'night-run:progress',progress},location.origin)}catch{}
  }
  report();
  async function worker(){while(next<jobs.length){const job=jobs[next++];try{await job()}catch{}done++;report()}}
  await Promise.all(Array.from({length:4},worker));
}
const garagePreparation=prepareGarageAssets();
let initTimeout;
Promise.race([garagePreparation,new Promise(resolve=>{initTimeout=setTimeout(resolve,15000)})]).finally(()=>{
  clearTimeout(initTimeout);
  el('start').disabled=false;el('garageOpen').disabled=false;
  if(embedded)try{parent.postMessage({type:'night-run:ready'},location.origin)}catch{}
});
// Wake the existing free server independently of the start button. No Telegram data is sent here.
if(hasTelegramAuth())fetch('https://starsshopbot27.onrender.com/health',{mode:'no-cors',credentials:'omit',cache:'no-store'}).catch(()=>{});
records.schedule(700);
el('garageSyncNotice').textContent=t('Две версии гаража · выбрать','Ikki garaj nusxasi · tanlash');updateGarageSyncStatus(garageSync.status);garageSync.schedule(100);
const incomingRoom=(nrQuery.get('nr_room')||'').toUpperCase();
if(validRoom(incomingRoom)){
  if(hasTelegramAuth())connectOnline('join',incomingRoom);
  else friendMenu(incomingRoom);
}
