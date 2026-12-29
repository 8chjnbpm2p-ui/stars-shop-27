/* Stable paint IDs: do not reorder legacy 0–5. Shared by the workshop,
 * model meshes, cloud codec and legacy relay adapter. All prices are CR.
 */
const entries=[
  [null,'Заводской','Zavod',0],
  [0xe9eff2,'Жемчуг','Marvarid',80],
  [0x174eca,'Кобальт','Kobalt',110],
  [0xc41324,'Кармин','Karmin',135],
  [0x007257,'Изумруд','Zumrad',165],
  [0x21222b,'Обсидиан','Obsidian',190],
  [0xa7b6c7,'Титан','Titan',130],
  [0x646a75,'Графит','Grafit',135],
  [0xa85a35,'Медь','Mis',145],
  [0xd8c292,'Шампань','Shampan',155],
  [0xffca16,'Солнечный','Quyosh',135],
  [0xf57d1a,'Апельсин','Apelsin',140],
  [0xf45146,'Коралл','Marjon',145],
  [0x7960e5,'Лаванда','Lavanda',150],
  [0x85308f,'Аметист','Ametist',160],
  [0xde4b9c,'Фуксия','Fuksiya',155],
  [0xf3a8bc,'Розовый','Pushti',145],
  [0x1dc5bf,'Бирюза','Firuza',150],
  [0xb1db3b,'Лайм','Laym',145],
  [0x74d3ab,'Мята','Yalpiz',150],
  [0x79bff3,'Лазурь','Lojuvard',150],
  [0x142b5d,'Ночная синь','Tun ko‘ki',170],
  [0x742637,'Бордо','Bordo',175],
  [0xf4ebd5,'Слоновая кость','Fil suyagi',155]
];
export const paintPalette=Object.freeze(entries.map(([color,ru,uz,cost],id)=>Object.freeze({id,color,name:Object.freeze([ru,uz]),cost})));
export const paintColors=Object.freeze(paintPalette.map(p=>p.color));
export const paintLevels=Object.freeze(paintPalette.map(p=>p.id));
export const maxPaint=paintPalette.length-1;
export const validPaint=n=>Number.isInteger(n)&&n>=0&&n<=maxPaint;
export function paintColorFor(factory,level){
  return validPaint(level)&&level!==0?paintColors[level]:factory;
}
function rgbNumber(color){
  if(Number.isInteger(color)&&color>=0&&color<=0xffffff)return color;
  if(typeof color==='string'&&/^#[\da-f]{6}$/i.test(color))return parseInt(color.slice(1),16);
  return null;
}
// Perceptual comparison in OKLab, so whites/greys and saturated colors
// receive a consistent, restrained near-factory duplicate threshold.
function oklab(n){
  const lin=x=>{const s=x/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4};
  const r=lin((n>>>16)&255),g=lin((n>>>8)&255),b=lin(n&255);
  const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b);
  const m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b);
  const s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
  return [.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s]
}
export function paintDistance(a,b){
  const x=rgbNumber(a),y=rgbNumber(b);if(x===null||y===null)return Infinity;
  const p=oklab(x),q=oklab(y);return Math.hypot(...p.map((v,i)=>v-q[i]))
}
export function factoryDuplicate(factory,level){
  return validPaint(level)&&level!==0&&paintDistance(factory,paintColors[level])<.068;
}
export function visiblePaintLevels(factory,owned=[],installed=0){
  // Hide equivalent swatches even when purchased earlier. Ownership and
  // the installed ID are stored unchanged; factory tile represents the shade.
  return paintLevels.filter(level=>level===0||!factoryDuplicate(factory,level));
}
export function legacyRelayPaint(factory,level){
  if(!validPaint(level))return 0;
  if(level<=5)return level;
  // The still-deployed relay accepts only original 0–5 colors. Your own
  // renderer always uses the full selected color; peers receive the nearest
  // compatible shade rather than an invalid finish packet.
  let best=0,d=Infinity;
  for(let i=0;i<=5;i++){
    const current=paintDistance(paintColors[level],paintColorFor(factory,i));
    if(current<d){d=current;best=i}
  }
  return best
}
