import {clamp} from './arena.js';

const copy=o=>JSON.parse(JSON.stringify(o));
export const PAD_SIZE_MIN=.55,PAD_SIZE_MAX=1.75;
export const PAD_IDS=['stick','leftfire','fire','aim','jump','duck','swap','reload'];
// Older versions saved one scale for every control. An individual setting
// is absolute, with the old scale as the fallback until that control is edited.
export function padScale(cfg,id){
  const value=cfg.sizes?.[id];
  if(Number.isFinite(value))return clamp(value,PAD_SIZE_MIN,PAD_SIZE_MAX);
  return Number.isFinite(cfg.scale)?clamp(cfg.scale,.72,1.34):1;
}
export const DEFAULTS={
  quality:'auto',fps:60,sensitivity:1,aimSensitivity:.47,gyroMode:'off',gyroSensitivity:1,gyroInvertX:false,gyroInvertY:false,music:true,sfx:true,vibration:true,showfps:false,scale:1,opacity:.67,positions:{},sizes:{},autoFire:false,leftFire:true,floatingStick:false
};
export const level=profile=>1+Math.floor(profile.xp/300);
export const rank=profile=>['Кадет','Разведчик','Пилот','Лидер','Мастер'][clamp(Math.floor((profile.rating-800)/150),0,4)];
export function telegram(){
  try{
    const api=window.Telegram?.WebApp;
    if(api?.initDataUnsafe?.user)return api;
    if(window.parent!==window&&window.parent.location.origin===location.origin)return parent.Telegram?.WebApp||api;
    return api;
  }catch{return undefined}
}
export function identity(api){
  const u=api?.initDataUnsafe?.user;
  if(!u||!Number.isSafeInteger(u.id)||u.id<1)return {id:'guest',name:'Гость',photo:''};
  const name=(String(u.first_name||'').trim()||String(u.username||'Игрок')).replace(/[\u0000-\u001f\u202a-\u202e]/g,'').slice(0,24)||'Игрок';
  const photo=/^https:\/\/(?:[a-z\d-]+\.)*(?:t\.me|telegram\.org|telesco\.pe)\//i.test(u.photo_url||'')?u.photo_url:'';
  return {id:'tg-'+u.id,name,photo};
}
export function loadProfile(user,storage,touch){
  const key='strike-arena:v1:'+user.id;
  let persisted=true,data={};
  try{data=JSON.parse(storage.getItem(key)||'{}')||{}}catch{persisted=false}
  const settings={...copy(DEFAULTS),autoFire:!!touch};
  for(const key of Object.keys(DEFAULTS)){
    const value=data.settings?.[key];
    if(typeof value===typeof settings[key])settings[key]=value;
  }
  if(!['auto','0','1','2'].includes(settings.quality))settings.quality='auto';
  if(![30,60,120].includes(settings.fps))settings.fps=60;
  if(!['off','ads','always'].includes(settings.gyroMode))settings.gyroMode='off';
  settings.gyroSensitivity=Number.isFinite(settings.gyroSensitivity)?clamp(settings.gyroSensitivity,.1,2.5):DEFAULTS.gyroSensitivity;
  const savedPositions=settings.positions;settings.positions={};
  const savedSizes=settings.sizes;settings.sizes={};
  for(const key of PAD_IDS){
    const size=savedSizes?.[key];
    if(Number.isFinite(size))settings.sizes[key]=clamp(size,PAD_SIZE_MIN,PAD_SIZE_MAX);
    const pair=savedPositions?.[key];
    if(Array.isArray(pair)&&pair.length===2&&pair.every(Number.isFinite)){
      settings.positions[key]=pair.map(v=>clamp(v,0,1));
    }
  }
  for(const [key,low,high] of [['sensitivity',.25,2.5],['scale',.72,1.34],['opacity',.24,1]]){
    settings[key]=Number.isFinite(settings[key])?clamp(settings[key],low,high):DEFAULTS[key];
  }
  const savedAim=data.settings?.aimSensitivity;
  settings.aimSensitivity=Number.isFinite(savedAim)?clamp(savedAim,.1,2.5):settings.sensitivity*.47;
  function num(k,fallback=0){return Number.isSafeInteger(data[k])?Math.max(0,data[k]):fallback}
  const profile={settings,primary:clamp(num('primary'),0,3),skins:[0,1,2,3].map(i=>clamp(Number(data.skins?.[i])|0,0,3)),
    xp:num('xp'),rating:num('rating',850),wins:num('wins'),games:num('games'),points:num('points'),falls:num('falls'),best:num('best'),
    history:Array.isArray(data.history)?data.history.filter(m=>m&&typeof m==='object'&&Array.isArray(m.scores)).slice(0,12):[]};
  const save=()=>{try{storage.setItem(key,JSON.stringify(profile));persisted=true}catch{persisted=false}return persisted};
  return {profile,save,key,get persisted(){return persisted}};
}
// Match identity is session-local. History never includes Telegram ids, avatar
// URLs, authentication data or shop credentials.
const complete=new WeakSet();
export function applyResult(store,g,now=Date.now()){
  if(!g.finished||g.practice||g.online||complete.has(g))return null;
  complete.add(g);
  const a=g.player,p=store.profile;
  const won=g.winner===a.team,draw=g.winner===-1;
  const active=a.shots>0||a.traveled>=3;
  const xp=active?45+a.score*12+a.helps*4+(won?60:draw?30:10):0;
  const points=active?won?22:draw?2:-12:0;
  const before=level(p),old=p.rating;
  p.xp+=xp;p.games++;p.rating=Math.max(0,old+points);p.best=Math.max(p.best,a.bestStreak);
  if(won)p.wins++;
  p.points+=a.score;p.falls+=a.falls;
  p.history.unshift({at:now,scores:[...g.scores],team:a.team,points:a.score,falls:a.falls,help:a.helps,win:won,draw});
  p.history.length=Math.min(p.history.length,12);
  const saved=store.save();
  return {xp,change:p.rating-old,newLevel:level(p)>before,saved};
}
export function layoutInsets(api){
  const env=['top','right','bottom','left'];
  const apply=()=>{
    const root=document.documentElement;
    for(const k of env){
      const inset=[api?.safeAreaInset,api?.contentSafeAreaInset].reduce((n,o)=>n+(Number(o?.[k])||0),0);
      root.style.setProperty('--tg-'+k,Math.max(0,inset)+'px');
    }
    const vv=window.visualViewport;
    const w=vv?.width||innerWidth,h=Math.min(vv?.height||innerHeight,api?.viewportHeight||Infinity);
    root.style.setProperty('--vw',w+'px');root.style.setProperty('--vh',h+'px');
  };
  return apply;
}
