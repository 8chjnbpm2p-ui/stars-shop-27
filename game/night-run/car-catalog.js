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
