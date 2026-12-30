/* Modular, earned-credit-only car tuning.
 * Each installed slot contributes exactly one part, never a stack of levels.
 * The former levels map one-to-one onto this inventory; owned parts remain free
 * to reinstall. Weight modifiers are relative fractions; final weight is kg.
 */
import {cars,getCar,DEFAULT_CAR_ID,upgradeCost} from './car-catalog.js?v=38';
import {paintPalette} from './paint-palette.js?v=38';

const keys=['speed','accel','grip','nitro','armor','weight'];
const caps={speed:1.18,accel:1.25,grip:1.25,nitro:1.25,armor:1.25};
export const slotKeys=Object.freeze(['engine','transmission','suspension','tires','bodyKit']);
const legacyKeys=Object.freeze({engine:'speed',transmission:'accel',suspension:'grip',tires:'nitro',bodyKit:'armor'});
export const weights=Object.freeze({
  vortex:1320,ember:1180,frost:1260,onyx:1640,titan:1910,nomad:1760,
  ...Object.fromEntries(cars.filter(c=>c.kg).map(c=>[c.id,c.kg])),
  mirage:1110,pulse:1450,specter:1250,sable:1490,aurora:1340,comet:1220
});

const zeroVisual=()=>({bodykit:0,spoiler:0,wheels:0});
const spec=(ru,uz,values,visual={})=>({name:[ru,uz],values,visual});
const definition={
  engine:{name:['Двигатель','Dvigatel'],catalog:[
    spec('Серийный двигатель','Zavod dvigateli',[0,0,0,0,0,0]),
    spec('Спортивный впуск','Sport havo kirishi',[.008,.002,0,0,0,.004]),
    spec('Распредвал Stage 2','2-bosqich taqsimlash vali',[.016,.005,0,0,0,.008]),
    spec('Турбо Stage 3','3-bosqich turbo',[.024,.008,0,0,0,.012]),
    spec('Кованый блок','Mustahkam dvigatel bloki',[.032,.011,0,0,0,.014]),
    spec('Гоночный двигатель','Poyga dvigateli',[.040,.015,0,0,0,.016]),
  ]},
  transmission:{name:['Трансмиссия','Transmissiya'],catalog:[
    spec('Серийная КПП','Standart uzatmalar qutisi',[0,0,0,0,0,0]),
    spec('Короткие передачи','Qisqa uzatmalar',[.001,.018,0,.002,0,-.002]),
    spec('Спортивное сцепление','Sport ilashmasi',[.002,.036,0,.004,0,-.004]),
    spec('Усиленная КПП','Mustahkam uzatmalar qutisi',[.003,.054,0,.006,0,-.006]),
    spec('Секвентальная КПП','Ketma-ket uzatmalar qutisi',[.004,.072,0,.008,0,-.008]),
    spec('Гоночная трансмиссия','Poyga transmissiyasi',[.005,.090,0,.010,0,-.012]),
  ]},
  suspension:{name:['Подвеска','Osma'],catalog:[
    spec('Серийная подвеска','Standart osma',[0,0,0,0,0,0]),
    spec('Спортивные пружины','Sport prujinalari',[0,0,.018,0,.001,.002]),
    spec('Регулируемые амортизаторы','Sozlanadigan amortizatorlar',[0,0,.036,0,.002,.002]),
    spec('Койловеры','Koyloverlar',[0,0,.054,0,.003,0]),
    spec('Адаптивная подвеска','Moslashuvchan osma',[0,0,.072,0,.004,-.005]),
    spec('Трековая подвеска','Trek osmasi',[0,0,.090,0,.005,-.010]),
  ]},
  tires:{name:['Шины','Shinalar'],catalog:[
    spec('Серийные шины','Standart shinalar',[0,0,0,0,0,0]),
    spec('Спортивные шины','Sport shinalari',[0,0,.004,.018,0,.001],{wheels:1}),
    spec('Шины повышенного сцепления','Yuqori ilashuvli shinalar',[0,0,.008,.036,0,.002],{wheels:1}),
    spec('Полуслики','Yarim sliklar',[0,0,.012,.054,0,0],{wheels:2}),
    spec('Лёгкие диски и полуслики','Yengil disklar va yarim sliklar',[0,0,.016,.072,0,-.004],{wheels:2}),
    spec('Гоночные шины','Poyga shinalari',[0,0,.020,.090,0,-.006],{wheels:3}),
  ]},
  bodyKit:{name:['Обвес','Kuzov to‘plami'],catalog:[
    spec('Серийный кузов','Standart kuzov',[0,0,0,0,0,0]),
    spec('Защита бамперов','Bamper himoyasi',[.001,0,.001,0,.018,.003],{bodykit:1}),
    spec('Усиленный обвес','Mustahkamlangan kuzov to‘plami',[.002,0,.002,0,.036,.001],{bodykit:1,spoiler:1}),
    spec('Аэропакет','Aerodinamik to‘plam',[.003,0,.003,0,.054,-.003],{bodykit:2,spoiler:1}),
    spec('Композитный обвес','Kompozit kuzov to‘plami',[.004,0,.004,0,.072,-.012],{bodykit:2,spoiler:2}),
    spec('Карбоновый гоночный обвес','Karbon poyga kuzov to‘plami',[.005,0,.005,0,.090,-.020],{bodykit:3,spoiler:3}),
  ]},
};

// These additional slots are optional in a v1 save. Bundled wheels and
// spoilers from the original tyres and body kits remain the defaults.
const extra={
  wheels:[['Диски','Disklar'],110,[['Бронза · 6 спиц','Bronza · 6 kegay'],['Титан · 10 спиц','Titan · 10 kegay'],['Графит · 5 спиц','Grafit · 5 kegay']]],
  brakes:[['Тормоза','Tormozlar'],140,[['Колодки','Kolodkalar'],['Перфорация','Teshikli disklar'],['Спортивные диски','Sport disklari'],['Шестипоршневые','Olti porshenli'],['Карбон-керамика','Karbon-keramika']]],
  spoiler:[['Спойлер','Spoyler'],125,[['Кромка','Lab'],['Дорожный','Ko‘cha'],['Гоночный','Poyga']]],
  paint:[['Краска','Bo‘yoq'],80,paintPalette.slice(1).map(p=>p.name)],
  interior:[['Салон','Salon'],95,[['Бордо','Bordo'],['Коньяк','Konyak'],['Слоновая кость','Fil suyagi']]],
  tint:[['Тонировка','Tonirovka'],60,[['Дымка','Yengil'],['Графит','Grafit'],['Тёмная','Qora']]]
};
export const accessoryKeys=Object.freeze(Object.keys(extra));
export const allSlots=Object.freeze([...slotKeys,...accessoryKeys]);
for(const [key,[name,base,labels]] of Object.entries(extra)){
  const catalog=[['Заводской','Zavod'],...labels].map(([ru,uz],level)=>{
    const part=spec(ru,uz,[0,0,0,0,0,0]);
    part.cost=key==='paint'?paintPalette[level].cost:level?Math.round(base*(1+.35*(level-1))/5)*5:0;
    return part;
  });
  definition[key]={name,catalog};
}

export const slots=Object.freeze(Object.fromEntries(allSlots.map(key=>{
  const slot=definition[key];
  const parts=slot.catalog.map((part,level)=>Object.freeze({
    level,name:Object.freeze(part.name),
    // Reuse the exact old economy (220/190/170/180/160, factor 1.65).
    cost:part.cost??(level===0?0:upgradeCost(legacyKeys[key],level-1)),
    modifiers:Object.freeze(Object.fromEntries(keys.map((stat,i)=>[stat,part.values[i]]))),
    visual:Object.freeze({...zeroVisual(),...part.visual})
  }));
  return [key,Object.freeze({name:Object.freeze(slot.name),max:parts.length-1,parts:Object.freeze(parts)})];
})));
export const parts=Object.freeze(Object.fromEntries(allSlots.map(key=>[key,slots[key].parts])));

const own=(o,k)=>o!=null&&Object.prototype.hasOwnProperty.call(o,k);
function numeric(v){
  return typeof v==='number'||typeof v==='string'&&v.trim()!==''?Number(v):NaN;
}
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
function clampLevel(v,max=5){
  const n=numeric(v);return Number.isFinite(n)?clamp(Math.floor(n),0,max):0;
}
function exactLevel(v,max=5){
  const n=numeric(v);return Number.isInteger(n)&&n>=0&&n<=max?n:null;
}
export function normalizeTuning(raw={},legacyLevels){
  const old=legacyLevels??raw;
  const unlocked={},installed={};
  for(const key of slotKeys){
    // Migration never revokes earlier purchases, including saves that have
    // both representations. Explicitly installed lower parts stay lower.
    unlocked[key]=Math.max(clampLevel(raw?.unlocked?.[key]),clampLevel(old?.[legacyKeys[key]]));
    installed[key]=own(raw?.installed,key)?Math.min(unlocked[key],clampLevel(raw.installed[key])):unlocked[key];
  }
  for(const key of accessoryKeys){
    const level=clampLevel(raw?.unlocked?.[key],slots[key].max);
    if(!level)continue;
    unlocked[key]=level;
    installed[key]=own(raw?.installed,key)?Math.min(level,clampLevel(raw.installed[key],slots[key].max)):level;
  }
  return {unlocked,installed};
}
export function getPart(slot,level){
  if(!own(slots,slot))return null;
  const n=exactLevel(level,slots[slot].max);
  return n!==null?slots[slot].parts[n]??null:null;
}
export function serviceMultiplier(carId){
  if(carId===undefined)return 1; // neutral legacy API/test callers
  return .65+Math.max(0,getCar(carId).price||0)/1700;
}
export function partCost(slot,nextLevel,carId){
  const base=getPart(slot,nextLevel)?.cost;
  if(base==null)return null;
  return carId===undefined?base:Math.round(base*serviceMultiplier(carId)/5)*5;
}
function installedParts(tuning){
  const state=normalizeTuning(tuning);
  return slotKeys.map(key=>slots[key].parts[state.installed[key]]);
}
export function tuningStats(carId,tuning={}){
  const car=getCar(carId??DEFAULT_CAR_ID),mods=Object.fromEntries(keys.map(key=>[key,0]));
  for(const part of installedParts(tuning))
    for(const key of keys)mods[key]+=part.modifiers[key];
  const baseWeight=weights[car.id]??weights[DEFAULT_CAR_ID];
  const weightRatio=clamp(1+mods.weight,.90,1.10);
  const stats={};
  for(const key of ['speed','accel','grip','nitro','armor']){
    // Preserve unmodified catalog values. Weight affects effective agility,
    // not the raw motor tuning or nitro energy; both remain within physics
    // and server validation caps.
    const impact=key==='accel'?Math.pow(weightRatio,-.65):key==='grip'?Math.pow(weightRatio,-.35):1;
    stats[key]=clamp((car.stats[key]+mods[key])*impact,.90,caps[key]);
  }
  return {...stats,weight:Math.round(baseWeight*weightRatio)};
}
export function tuningVisuals(tuning={}){
  const visual=zeroVisual();
  for(const part of installedParts(tuning))
    for(const key of Object.keys(visual))visual[key]=Math.max(visual[key],part.visual[key]||0);
  const {installed}=normalizeTuning(tuning);
  for(const key of accessoryKeys)if(installed[key])visual[key]=installed[key];
  return visual;
}
function creditBalance(v){
  const n=numeric(v);return Number.isFinite(n)?clamp(Math.floor(n),0,1e9):0;
}
export function installPart(tuning,slot,level){
  const state=normalizeTuning(tuning),part=getPart(slot,level);
  if(!part)return {ok:false,reason:'invalid',tuning:state};
  if(part.level>(state.unlocked[slot]||0))return {ok:false,reason:'locked',tuning:state};
  state.installed[slot]=part.level;
  return {ok:true,reason:'installed',tuning:state};
}
export function purchasePart(tuning,slot,level,credits,carId){
  const state=normalizeTuning(tuning),part=getPart(slot,level),balance=creditBalance(credits);
  const fail=reason=>({ok:false,reason,tuning:state,credits:balance,charged:0});
  if(!part)return fail('invalid');
  // Owned parts can be swapped with no extra payment, including stock level.
  if(part.level<=(state.unlocked[slot]||0)){
    state.installed[slot]=part.level;
    return {ok:true,reason:'owned',tuning:state,credits:balance,charged:0};
  }
  if(part.level!==(state.unlocked[slot]||0)+1)return fail('sequence');
  const cost=partCost(slot,level,carId);
  if(balance<cost)return fail('credits');
  state.unlocked[slot]=part.level;state.installed[slot]=part.level;
  return {ok:true,reason:'purchased',tuning:state,credits:balance-cost,charged:cost};
}
