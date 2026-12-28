// Original garage designs. Prices and upgrades use only earned in-game credits.
export const DEFAULT_CAR_ID='vortex';
const car=(id,ru,uz,price,color,kind,values)=>({id,name:[ru,uz],price,color,kind,
  stats:Object.fromEntries(['speed','accel','grip','nitro','armor'].map((k,i)=>[k,values[i]]))});
export const cars=[
  car('vortex','Vortex','Vortex',0,'#ffbe08','classic',[1,1,1,1,1]),
  car('ember','Ember','Ember',450,'#f25c23','hatch',[.98,1.07,1.10,1.01,.97]),
  car('frost','Frost','Frost',700,'#4c91f8','rally',[1.01,1.08,1.12,1,1.04]),
  car('onyx','Onyx','Onyx',950,'#3f4658','muscle',[1.07,1.04,.97,1.05,1.07]),
  car('titan','Titan','Titan',1250,'#8e5cda','suv',[.96,1.02,1.04,1.04,1.16]),
  car('nomad','Nomad','Nomad',1450,'#d69963','pickup',[1.01,1.06,1.03,1.04,1.16]),
  car('mirage','Mirage','Mirage',1850,'#38d0ca','roadster',[1.07,1.11,1.13,1.03,.96]),
  car('pulse','Pulse','Pulse',2200,'#d9e8f7','touring',[1.08,1.09,1.12,1.08,1.07]),
  car('specter','Specter','Specter',2700,'#96ed4b','wedge',[1.10,1.07,1.14,1.10,1.02]),
  car('sable','Sable','Sable',3200,'#ae6050','retro',[1.09,1.12,1.11,1.13,1.09]),
  car('aurora','Aurora','Aurora',4200,'#fa4caf','hyper',[1.12,1.13,1.15,1.12,1.02]),
  car('comet','Comet','Comet',5500,'#506de9','prototype',[1.14,1.14,1.16,1.15,1.06])
];
export const upgrades={
  speed:{name:['Скорость','Tezlik'],max:5,baseCost:220,gain:.008},
  accel:{name:['Разгон','Tezlanish'],max:5,baseCost:190,gain:.018},
  grip:{name:['Управление','Boshqaruv'],max:5,baseCost:170,gain:.018},
  nitro:{name:['Нитро','Nitro'],max:5,baseCost:180,gain:.018},
  armor:{name:['Прочность','Mustahkamlik'],max:5,baseCost:160,gain:.018}
};
const caps={speed:1.18,accel:1.25,grip:1.25,nitro:1.25,armor:1.25};
export function getCar(id){return cars.find(c=>c.id===id)||cars[0]}
function level(k,v){
  const n=Number(v);
  return Number.isFinite(n)?Math.min(upgrades[k].max,Math.max(0,Math.floor(n))):0;
}
export function upgradeCost(key,currentLevel=0){
  if(!Object.prototype.hasOwnProperty.call(upgrades,key))return null;
  const u=upgrades[key],n=level(key,currentLevel);
  return n>=u.max?null:Math.round(u.baseCost*Math.pow(1.65,n)/5)*5;
}
export function statsFor(carId,levels={}){
  const car=getCar(carId);
  return Object.fromEntries(Object.keys(upgrades).map(k=>[k,
    Math.min(caps[k],Math.max(.9,car.stats[k]+level(k,levels?.[k])*upgrades[k].gain))]));
}

// Stable ids only. CR prices, mass and performance are game parameters.
// Append to the original list so every old index and saved id stays valid.
export const classes=[
  ['Обычные','Oddiy'],['Спортивные','Sport'],['Суперкары','Superkarlar'],['Гиперкары','Giperkarlar']
];
cars.forEach((c,i)=>{c.tier=[0,0,1,1,0,0,1,1,2,2,3,3][i]});
function add(id,name,tier,price,kg,color,speed,accel,grip,nitro,armor){
  const values=[speed,accel,grip,nitro,armor].map(n=>n/100);
  cars.push({...car(id,name,name,price,color,'collection',values),tier,kg});
}
add('matiz','Daewoo Matiz',0,280,810,'#55dab8',96,104,106,101,94);
add('cobalt','Chevrolet Cobalt',0,390,1170,'#e5efff',99,101,103,101,102);
add('golf','VW Golf GTI Mk7',0,610,1360,'#fa263b',101,106,108,102,99);
add('mx5','Mazda MX-5 NA',1,740,970,'#ffb90c',100,108,112,102,96);
add('yaris','Toyota GR Yaris',1,820,1280,'#edf2fb',101,109,111,101,98);
add('civic','Honda Civic Type R',1,990,1380,'#16a9f0',103,107,110,103,101);
add('a110','Alpine A110',1,1140,1100,'#1775f4',104,109,112,103,96);
add('mustang','Ford Mustang GT',1,1280,1680,'#f87519',107,105,101,106,106);
add('challenger','Dodge Challenger SRT',1,1420,2010,'#a05ae4',108,104,98,108,110);
add('r34','Nissan Skyline R34',1,1580,1560,'#205cf1',104,109,111,105,104);
add('supra','Toyota Supra A80',1,1770,1510,'#fa5322',107,108,108,110,102);
add('m4','BMW M4 G82',1,1910,1730,'#bdda27',106,110,112,105,104);
add('m5','BMW M5 F90',1,2090,1895,'#2846ad',108,109,107,107,109);
add('rs6','Audi RS6 Avant',1,2320,2075,'#8998ac',107,109,108,106,113);
add('r35','Nissan GT-R R35',2,2450,1750,'#cbced6',108,112,111,108,106);
add('amg','Mercedes-AMG GT R',2,2570,1630,'#68c139',109,109,112,109,106);
add('r8','Audi R8 V10',2,2730,1595,'#22c1db',109,111,113,108,104);
add('c8','Corvette Z06 C8',2,2880,1560,'#ff6127',110,111,111,110,103);
add('viper','Dodge Viper ACR',2,2970,1530,'#e8edf9',111,109,113,109,103);
add('gt3','Porsche 911 GT3 RS',2,3260,1450,'#fbd126',108,111,116,110,103);
add('huracan','Lamborghini Huracán',2,3480,1420,'#a4ed17',110,112,113,112,102);
add('aventador','Lamborghini Aventador',2,3690,1570,'#f65512',112,111,112,112,105);
add('720s','McLaren 720S',2,3810,1420,'#f88912',111,113,114,111,101);
add('sf90','Ferrari SF90',3,4290,1570,'#f2192a',112,114,113,113,104);
add('revuelto','Lamborghini Revuelto',3,4520,1772,'#fc6717',112,113,114,111,107);
add('laferrari','Ferrari LaFerrari',3,4670,1365,'#e51526',112,114,115,113,102);
add('p1','McLaren P1',3,4830,1490,'#ffac16',113,113,114,114,103);
add('chiron','Bugatti Chiron',3,5070,1995,'#208fe8',114,113,111,114,109);
add('jesko','Koenigsegg Jesko',3,5290,1420,'#e0e8ef',114,114,114,115,103);
add('bolide','Bugatti Bolide',3,5480,1450,'#188bf8',113,114,116,114,104);
