// Block World · мастерские Северного тракта. Deterministic, no remote resources.
export const roles=['farmer','smith','merchant','builder','herbalist','mason','baker','miner'];
const styles={
 plains:['limestone','planks','terracotta','gravel','market_red'],
 forest:['moss_tile','birch_board','oak_panel','trail','market_blue'],
 taiga:['stone_tile','spruce_planks','pine_panel','gravel','market_red'],
 snow:['slate_tile','birch_board','frost_brick','stone_tile','market_blue'],
 desert:['sandstone','terracotta','sun_tile','sandstone','market_red']
};
export function settlements({radius:r,random,raw,biome,sea,spawn,top}){
 // Fixed sampling budget, independent of map area or chunk request order.
 const candidates=[],out=[],used=new Set(),limit=r<=64?1:r<=128?2:r<=256?4:6;
 const offset=random(23,13,801)*Math.PI*2;
 for(let n=0;n<48+limit*28;n++){
  const a=offset+n*2.39996323,near=Math.min(48,r*.49),d=near+random(n,11,810)*(n<48?Math.min(36,r-31-near):r-31-near);
  const x=Math.round(Math.cos(a)*d),z=Math.round(Math.sin(a)*d);
  if(Math.abs(x)>r-31||Math.abs(z)>r-29||Math.hypot(x-spawn.x,z-spawn.z)<near-1)continue;
  const kind=biome(x,z),y=raw(x,z);if(!(kind in styles)||y<=sea||y>top-11)continue;
  let wet=0,dev=0,peak=0;
  for(const i of [-22,-10,0,10,22])for(const j of [-15,0,15]){
   const h=raw(x+i,z+j),diff=Math.abs(h-y);if(h<=sea)wet++;dev+=diff;peak=Math.max(peak,diff)
  }
  if(wet>3||peak>8)continue;
  candidates.push({x,z,y,biome:kind,score:wet*25+dev+peak*3+d*.012+random(x,z,87),d})
 }
 while(out.length<limit){
  const priority=v=>v.score+(used.has(v.biome)?30:0)+(out.length?0:v.d*.5);
  const p=candidates.filter(c=>out.every(v=>Math.abs(c.x-v.x)>62||Math.abs(c.z-v.z)>56)).sort((a,b)=>priority(a)-priority(b))[0];
  if(!p)break;
  used.add(p.biome);out.push({...p,large:true,classic:true,homes:[],id:out.length+1})
 }
 return out
}

export function buildTown(v,{raw,random,sea,top,ground,set,loot}){
 const [base,wall,accent,road,cloth]=styles[v.biome],snow=v.biome==='snow',dry=v.biome==='desert';
 const surface=(x,z)=>raw(v.x+x,v.z+z),height=(x,z)=>Math.max(sea+1,Math.min(top-11,surface(x,z)));
 const put=(x,y,z,t)=>set(v.x+x,y,v.z+z,t),at=(x,y,z,t)=>put(x,y+v.y,z,t);
 // A local terrace per site. No overlap between roof envelopes or the public street.
 for(const side of [-1,1])for(const x of [-18,-6,6,18]){
  const i=v.homes.length,z=side*(11+(random(v.x+x,v.z+side,44)>.6?1:0)),role=roles[i];
  const w=[4,4,3,3,3,4,4,3][i],d=i%3?3:4,y=Math.max(v.y-2,Math.min(v.y+2,height(x,z)));
  v.homes.push({x,z,y,back:side,w,d,role})
 }
 // Blend the plateau into untouched terrain. The entrance and two porch steps
 // use exactly the house foundation height, including when the road climbs.
 for(let x=-29;x<=29;x++)for(let z=-25;z<=25;z++){
  const dx=Math.abs(x),dz=Math.abs(z),edge=Math.max(0,dx-23,dz-19);
  const home=v.homes[(z<0?0:4)+Math.min(3,Math.floor((x+24)/12)<0?0:Math.floor((x+24)/12))];
  const k=Math.min(1,Math.max(0,(dz-2)/(Math.abs(home.z)-home.d-4)));
  const blend=Math.max(0,1-edge/6);
  let h=v.y+(home.y-v.y)*k*Math.min(1,Math.max(0,(dx-1)/2));
  if(dz>=17)h=height(x<0?-14:14,z<0?-18:18);
  if(dz>=17)h=Math.max(v.y-1,Math.min(v.y+1,h));
  if(dz>=16&&dx<6)h=v.y;
  if(blend>0)ground(v.x+x,v.z+z,Math.round(h*blend+surface(x,z)*(1-blend)))
 }
 function floor(x,z,y,t){ground(v.x+x,v.z+z,y);put(x,y,z,t)}
 for(let x=-23;x<=23;x++)for(let z=-4;z<=4;z++){
  if(Math.abs(x)<=4||Math.abs(z)<=1)floor(x,z,v.y,Math.abs(x)<=4&&Math.abs(z)<=4?base:road)
 }
 for(let z=-20;z<=20;z++)for(let x=-1;x<=1;x++)floor(x,z,v.y,road);
 for(let x=-2;x<=2;x++)for(let z=-2;z<=2;z++){
  const rim=Math.abs(x)===2||Math.abs(z)===2;
  for(let y=-3;y<=0;y++)at(x,y,z,rim||y===-3?base:'water');
  if(rim)at(x,1,z,base);
  if(Math.abs(x)===2&&Math.abs(z)===2)for(let h=2;h<=3;h++)at(x,h,z,'fence');
  at(x,4,z,Math.abs(x)===1?cloth:wall)
 }
 at(0,3,0,'lantern');
 for(const [i,H] of v.homes.entries()){
  const {x,z,y,w,d,back:b,role}=H,post=dry?base:'wood',work=['crafting_table','furnace','bookshelf','crafting_table','brewing_stand','crafting_table','furnace','anvil'][i];
  const place=(a,l,c,t)=>put(x+a,y+l,z+c*b,t),start=Math.abs(z)-d;
  for(let q=2;q<start;q++)for(let a=-1;a<=1;a++)
   floor(x+a,q*b,q>=start-2?y:Math.round(v.y+(y-v.y)*(q-2)/(start-4)),q>=start-2?base:road);
  for(let a=-w;a<=w;a++)for(let c=-d;c<=d;c++){
   const corner=Math.abs(a)===w&&Math.abs(c)===d,border=Math.abs(a)===w||Math.abs(c)===d;
   floor(x+a,z+c*b,y,border?base:wall);
   if(!border)continue;
   for(let l=1;l<=3;l++){
    const entry=c===-d&&!a&&l<3,window=l===2&&!corner&&(Math.abs(c)===d?Math.abs(a)===2:Math.abs(c)===1);
    place(a,l,c,entry?(l===1?'door_z_bottom':'door_z_top'):corner?post:window?'glass':l===1?base:wall)
   }
  }
  const flat=dry&&i%2===0;
  for(let a=-w-1;a<=w+1;a++){
   const level=flat?4:4+w+1-Math.abs(a);
   for(let c=-d-1;c<=d+1;c++){
    if(Math.abs(c)===d)for(let h=4;h<level;h++)place(a,h,c,h===5&&a===0?'glass':accent);
    const slope=(dry||snow||role==='smith'?'stone':'wood')+'_stairs_'+(a<0?'px':'nx');
    place(a,level,c,!a||flat?accent:slope);
    if(flat&&(Math.abs(c)===d||Math.abs(a)===w)&&Math.abs(a)<=w&&Math.abs(c)<=d&&(a+c)%2===0)place(a,level+1,c,base)
   }
  }
  const dir=b===1?'pz':'nz';place(1,1,0,'bed_'+dir+'_foot');place(1,1,1,'bed_'+dir+'_head');
  place(1-w,1,1,'chest');loot(x+v.x+1-w,y+1,z+v.z+b,role==='smith'?'smithy':'home:'+v.biome);
  place(1-w,1,-1,work);place(-1,3,-d-1,'lantern');
  if(role==='smith'||role==='baker'){
   place(w-1,1,1,role==='smith'?'anvil':'furnace');
   for(let l=2;l<=8;l++)place(1-w,l,-1,base)
  }
  if(role==='farmer'||role==='herbalist')for(const a of [-2,2]){place(a,1,-d-1,'flower_box');place(a,2,-d-1,'flower')}
  if(role==='merchant'||role==='builder')for(let a=-2;a<=2;a++)place(a,3,-d-1,a%2?cloth:wall)
 }
 // Raised irrigation beds on both sides of the north/south path, away from roofs.
 for(const sign of [-1,1])for(const side of [-1,1]){
  const z=19*side,y=Math.max(v.y-1,Math.min(v.y+1,height(12*sign,z)));
  for(let a=2;a<=16;a++)for(let j=-2;j<=2;j++){
   const rim=a===2||a===16||Math.abs(j)===2,water=!rim&&j===0;
   floor(a*sign,z+j,y,rim?base:water?'water':'farmland');
   if(water)put(a*sign,y-1,z+j,base);
   if(!rim&&!water)put(a*sign,y+1,z+j,side<0?'wheat_crop':sign<0?'carrot_crop':'potato_crop')
  }
 }
}


// Colours are sRGB. A separate seed is used for each material and end grain.
export const goods={
 amber_ore:['Янтарная жила','edac40','ore'],tin_ore:['Оловянная руда','bddae3','ore'],
 amber:['Янтарь','ffad39','gem'],tin_bar:['Олово','b2daea','bar'],bronze_bar:['Солнечная бронза','dc8b54','bar'],
 limestone:['Известняк','ddcfb1','brick'],stone_tile:['Гранёный камень','9493a2','brick'],
 slate_tile:['Сланцевая плитка','535a72','brick'],terracotta:['Терракота','c2694f','brick'],
 moss_tile:['Замшелая кладка','84905e','brick'],sun_tile:['Солнечный изразец','eea45b','tile'],
 frost_brick:['Ледяной изразец','8cc4d5','tile'],amber_tile:['Янтарный фонарь','ffc34c','tile'],
 trail:['Утоптанная тропа','a47850','path'],oak_panel:['Дубовая панель','b37545','panel'],
 pine_panel:['Сосновая панель','835043','panel'],birch_board:['Берёзовые доски','eed6ae','wood'],
 cedar_board:['Кедровые доски','ae5541','wood'],cedar_log:['Кедровое бревно','754834','log'],
 birch_log:['Берёзовое бревно','e6ded2','log'],bronze_tile:['Бронзовая плита','b87148','tile'],
 tin_tile:['Оловянная плита','88aabb','tile'],reed_mat:['Плетёный блок','d5a95c','weave'],
 berry:['Рябина','db4754','berry'],berry_pie:['Рябиновый пирог','ca6247','pie'],
 roots:['Корень горца','eead62','root'],broth:['Похлёбка','efa739','bowl'],rusk:['Сухарь','cf9152','bread'],
 potion_vigor:['Бодрость','fdb249','bottle'],potion_spring:['Живая вода','4ad8ca','bottle'],
 marble:['Мрамор','e4e0ea','tile'],rose_brick:['Розовый кирпич','d9808c','brick'],sky_tile:['Лазурная плитка','4f86d6','tile'],
 jade_panel:['Изумрудная панель','3f9d6e','panel'],straw_block:['Соломенный блок','d9bb55','weave'],
 carrot_pie:['Морковный пирог','e58a35','pie'],apple_pie:['Яблочный пирог','d9a441','pie'],
 hunter_stew:['Охотничье рагу','a8553a','bowl'],sweet_bun:['Сдобная булка','e0a85c','bread'],forest_totem:['Тотем Стража','63b35a','gem']
};
export const kit={pickaxe:'Кирка',sword:'Меч',shovel:'Лопата',axe:'Топор',hoe:'Мотыга',helmet:'Шлем',chestplate:'Кираса',leggings:'Поножи',boots:'Сапоги'};
export const buildable=Object.keys(goods).filter(k=>/^(ore|log|panel|tile|wood|brick|path|weave)$/.test(goods[k][2]));
export const smelts={tin_ore:'tin_bar',amber_ore:'amber',clay_ball:'terracotta',bread:'rusk',roots:'broth'};
export const brews=[['potion_vigor','Бодрость','berry','рябина · +7 сытости'],['potion_spring','Живая вода','amber','янтарь · +4 HP и +3 сытости']];
export const food={berry:2,roots:2,berry_pie:9,broth:7,rusk:6,carrot_pie:8,apple_pie:9,hunter_stew:14,sweet_bun:7};
export function newRecipes(){
 const rows=[],mix=(out,n,ingredients)=>rows.push({name:goods[out][0],kind:'shapeless',out:{[out]:n},ingredients});
 for(const [id,n,ingredients] of [
  ['bronze_bar',2,{tin_bar:1,gold_ingot:1}],['birch_board',4,{birch_log:1}],['cedar_board',4,{cedar_log:1}],
  ['oak_panel',4,{planks:3,stick:1}],['pine_panel',4,{cedar_board:2,stick:1,coal:1}],
  ['limestone',4,{sandstone:2,stone:2}],['stone_tile',4,{stone:3,cobblestone:1}],
  ['slate_tile',4,{basalt:2,stone:2}],['moss_tile',3,{cobblestone:3,leaves:1}],
  ['trail',3,{dirt:2,gravel:1}],['sun_tile',4,{terracotta:3,amber:1}],
  ['frost_brick',4,{glass:2,tin_bar:1,stone:1}],['amber_tile',2,{amber:2,torch:1,glass:1}],
  ['tin_tile',1,{tin_bar:4}],['reed_mat',2,{sugar_cane:3,stick:1}],
  ['berry_pie',1,{berry:2,wheat:1,sugar:1}],
  ['marble',4,{limestone:3,nether_quartz:1}],['rose_brick',4,{terracotta:3,berry:1}],
  ['sky_tile',4,{stone_tile:3,lapis:1}],['jade_panel',4,{oak_panel:3,emerald:1}],['straw_block',2,{wheat:4}],
  ['carrot_pie',1,{carrot:2,wheat:1,sugar:1}],['apple_pie',1,{apple:2,wheat:1,sugar:1}],
  ['hunter_stew',1,{cooked_beef:1,baked_potato:1,carrot:1}],['sweet_bun',1,{wheat:3,sugar:1}],['forest_totem',1,{amber:2,bone:2,emerald:1}]
 ])mix(id,n,ingredients);
 rows.push({name:goods.bronze_tile[0],kind:'shaped',pattern:[['bronze_bar','bronze_bar'],['bronze_bar','bronze_bar']],out:{bronze_tile:1}});
 const patterns={sword:['o','o','i'],pickaxe:['ooo',' i ',' i '],shovel:['o','i','i'],axe:['oo','oi',' i'],hoe:['oo',' i',' i'],helmet:['ooo','o o'],chestplate:['o o','ooo','ooo'],leggings:['ooo','o o','o o'],boots:['o o','o o']};
 for(const [type,pattern] of Object.entries(patterns)){
  const name=kit[type]+' · бронза';
  rows.push({name,kind:'shaped',station:'workbench',pattern:pattern.map(r=>[...r].map(c=>c===' '?null:c==='i'?'stick':'bronze_bar')),out:{['bronze_'+type]:1}})
 }
 return rows
}
const cache=new Map();
export function sprite(id,cap=false){
 if(!Object.hasOwn(goods,id))return;
 const key=id+cap;if(cache.has(key))return cache.get(key);
 const [,hex,mode]=goods[id],c=document.createElement('canvas');c.width=c.height=16;
 const g=c.getContext('2d');g.imageSmoothingEnabled=false;
 const rgb=i=>[0,2,4].map(j=>Math.min(255,Math.max(0,parseInt(hex.slice(j,j+2),16)+i)).toString(16).padStart(2,'0')).join('');
 const p=(x,y,w,h,v)=>{g.fillStyle='#'+(typeof v==='number'?rgb(v):v);g.fillRect(x,y,w,h)};
 let seed=427;for(const a of key)seed=seed*31+a.charCodeAt(0)|0;
 const random=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)*n/4294967296)|0;
 if(buildable.includes(id)){
  p(0,0,16,16,0);
  if(mode==='ore'){p(0,0,16,16,'696877');for(let i=0;i<40;i++)p(random(16),random(16),3,1,['595767','878491','767988'][i%3]);
   for(const [x,y] of [[2,3],[10,1],[6,7],[11,10],[2,12]]){p(x-1,y-1,5,4,'454056');p(x,y,3,3,-41);p(x,y,3,2,0);p(x,y,2,1,62)}
  }else{
   for(let i=0;i<58;i++)p(random(16),random(16),random(3)+1,1,random(39)-19);
   if(mode==='tile'||mode==='panel'||(mode==='log'&&cap)){
    for(const i of mode==='log'?[0,2,5,7]:[0,2]){const s=16-2*i;p(i,i,s,1,32);p(i,i,1,s,25);p(15-i,i,1,s,-40);p(i,15-i,s,1,-51)}
    if(mode==='tile')for(let i=0;i<5;i++){const w=1+Math.min(i,4-i);p(8-w,5+i,w*2,2,i<2?57:-29)}
    if(mode==='panel')for(const x of [4,7,10])p(x,4,1,8,-27)
   }else if(mode==='brick'||mode==='wood')for(let y=0;y<16;y+=4){
    p(0,y,16,1,-43);for(let x=(y%8?4:0);x<16;x+=mode==='brick'?8:16){p(x,y,1,4,-36);p(x+1,y+1,5,1,19)}
   }else if(mode==='log'){for(let x=0;x<16;x+=3)p(x,0,1,16,-20-random(22));for(let y=0;y<16;y+=3)p(random(13),y,3,1,'4b3941')}
   else if(mode==='weave')for(let x=0;x<16;x+=2)for(let y=0;y<16;y+=2)p(x,y,2,1,(x+y)%4?-37:32)
  }
 }else{
  const ink='342c3c',shine='fff1bc';
  if(mode==='berry'||mode==='root'){
   p(7,1,2,6,'386444');p(9,1,4,2,'86bf51');p(4,2,3,2,'599842');
   for(const [x,y] of mode==='berry'?[[3,6],[9,6],[6,10]]:[[5,5],[6,8],[7,11]]){
    p(x-1,y,6,4,ink);p(x,y-1,4,6,ink);p(x,y,4,4,-41);p(x,y,3,3,10);p(x,y,2,1,62)}
  }else if(mode==='bottle'){
   p(5,1,6,6,ink);p(6,1,4,2,'c68946');p(6,4,4,4,'b9eff4');
   p(2,7,12,6,ink);p(4,5,8,10,ink);p(3,8,10,4,0);p(4,7,8,6,-13);p(5,8,2,3,shine);p(7,12,4,1,-53)
  }else if(mode==='gem'){
   for(let y=0;y<12;y++){const n=Math.min(y+2,13-y,5);p(7-n,y+2,2*n+1,1,ink);p(8-n,y+2,2*n-1,1,y<6?12:-23)}
   p(5,5,2,4,shine);p(7,4,2,1,49)
  }else{
   const h=mode==='bar'?5:7;
   for(let y=0;y<h;y++){const n=y===0||y===h-1?4:6;p(7-n,5+y,2*n+2,2,ink);p(8-n,5+y,2*n,1,y<2?36:y<h-2?2:-39)}
   p(4,5,5,1,shine);
   if(mode==='pie'||mode==='bread')for(const x of [4,7,10])p(x,6,1,3,mode==='pie'?'ffcb69':-48);
   if(mode==='bowl'){p(2,9,12,3,'915440');p(4,12,8,1,ink);p(9,7,3,1,'87bb56')}
  }
 }
 cache.set(key,c);return c
}
export function materials(T,mats){
 for(const id of buildable){
  const face=cap=>{
   const t=new T.CanvasTexture(sprite(id,cap));t.colorSpace=T.SRGBColorSpace;t.magFilter=T.NearestFilter;t.minFilter=T.NearestMipmapLinearFilter;
   return new T.MeshLambertMaterial({map:t,emissive:id==='amber_tile'?0x603204:0})
  };
  const side=face(false);
  if(id.endsWith('_log')){const cap=face(true);mats[id]=[side,side,cap,cap,side,side]}
  else mats[id]=side
 }
}


// The on-disk delta array stays compatible with old worlds and the room protocol.
// Index on insertion so streaming a chunk never scans unrelated edits.
export class ChunkEdits extends Map{
 constructor(key){super();this.key=key;this.pages=new Map();this.revision=0}
 set(k,v){
  const id=this.key(v.x,v.z);
  if(!this.pages.has(id))this.pages.set(id,new Map());
  this.pages.get(id).set(k,v);this.revision++;return super.set(k,v)
 }
 delete(k){
  const old=this.get(k);if(!old)return false;
  const id=this.key(old.x,old.z),page=this.pages.get(id);
  page.delete(k);if(!page.size)this.pages.delete(id);this.revision++;return super.delete(k)
 }
 clear(){this.pages.clear();this.revision++;super.clear()}
 inChunk(id){return this.pages.get(id)?.values()||[]}
 *near(cx,cz){for(let x=cx-1;x<=cx+1;x++)for(let z=cz-1;z<=cz+1;z++)yield* this.inChunk(x+','+z)}
}
// Sufficient (never probabilistic) occlusion test. Project a whole 2³ cell group
// from the camera box onto a transverse voxel plane. An opening anywhere keeps it.
export function covered(eye,box,opaque){
 const d=box.map((v,i)=>v-eye[i]);
 let a=0;
 if(Math.abs(d[1])>Math.abs(d[a]))a=1;
 if(Math.abs(d[2])>Math.abs(d[a]))a=2;
 const gap=Math.abs(d[a]);
 if(gap<4)return false;
 const b=(a+1)%3,c=(a+2)%3;
 const dir=Math.sign(d[a]),pos=[];
 for(const offset of [2,Math.floor(gap*.55),Math.floor(gap)-2]){
  const plane=Math.round(eye[a]+dir*offset);
  if((plane-eye[a])*dir<.6||(box[a]-plane)*dir<1.01)continue;
  const min=(Math.abs(plane-eye[a])-.5)/(gap+.5),max=(Math.abs(plane-eye[a])+.5)/(gap-.5);
  const range=i=>{
   const lo=Math.min(min*(d[i]-1),max*(d[i]-1)),hi=Math.max(min*(d[i]+1),max*(d[i]+1));
   return [Math.floor(eye[i]+lo+.5-.5*(1-min)),Math.floor(eye[i]+hi+.5+.5*(1-min))]
  };
  const [u,v]=range(b),[m,n]=range(c);pos[a]=plane;
  let sealed=true;
  outer:for(let j=u;j<=v;j++)for(let k=m;k<=n;k++){
   pos[b]=j;pos[c]=k;
   if(!opaque(pos[0],pos[1],pos[2])){sealed=false;break outer}
  }
  if(sealed)return true
 }
 return false
}
// Coarse distant, non-interactive skirted patches. Each patch is one buffer
// with a few material ranges. The block data and physics never read these meshes.
export function terrainLOD(T,scene,software=false){
 const palette=[0x87aa53,0x4d8554,0x3d7569,0xe4bd72,0xdcecf3,0x918697,0x409eb7,0x76604e];
 const paints=palette.map(color=>new T.MeshLambertMaterial({color,side:T.DoubleSide}));
 const group=new T.Group();scene.add(group);
 const tiles=new Map();let queue=[],signature='';
 function remove(k){const mesh=tiles.get(k);if(mesh){group.remove(mesh);mesh.geometry.dispose();tiles.delete(k)}}
 function reset(){for(const k of tiles.keys())remove(k);signature='';queue=[];group.visible=false}
 function create(t,at){
  const parts=paints.map(()=>[]),s=t.step;
  const quad=(i,a,b,c,d)=>parts[i].push(...a,...b,...c,...a,...c,...d);
  for(let x=t.x;x<t.x+8;x+=s)for(let z=t.z;z<t.z+8;z+=s){
   const {y,color}=at(x,z),l=x-.5,r=l+s,b=z-.5,f=b+s,h=y+.5;
   const a=[l,h,b],c=[l,h,f],d=[r,h,f],e=[r,h,b];
   quad(color,a,c,d,e);
   for(const [p,q,dx,dz] of [[a,c,-s,0],[c,d,0,s],[d,e,s,0],[e,a,0,-s]]){
    const edge=(dx<0&&x===t.x)||(dz<0&&z===t.z)||(dx>0&&x+s===t.x+8)||(dz>0&&z+s===t.z+8);
    const low=edge?Math.min(h-1,at(x+dx,z+dz).y-.5,0):at(x+dx,z+dz).y+.5;
    if(low<h)quad(color===6?6:7,q,p,[p[0],low,p[2]],[q[0],low,q[2]])
   }
  }
  const geo=new T.BufferGeometry(),list=[];
  parts.forEach((arr,i)=>{if(arr.length){geo.addGroup(list.length/3,arr.length/3,i);list.push(...arr)}});
  geo.setAttribute('position',new T.Float32BufferAttribute(list,3));geo.computeVertexNormals();geo.computeBoundingSphere();
  const mesh=new T.Mesh(geo,paints);mesh.matrixAutoUpdate=false;mesh.userData.patch72=true;
  group.add(mesh);tiles.set(t.key,mesh)
 }
 return {group,reset,tiles,update(p,distance,radius,inner,stamp,at,on){
  group.visible=on;
  if(!on){if(tiles.size&&distance<=24)reset();return}
  const cx=Math.floor((p.x+.5)/8),cz=Math.floor((p.z+.5)/8),tag=[cx,cz,distance,stamp].join('/');
  if(signature!==tag){
   const keep=new Set(),range=Math.ceil(distance/8)+1;queue=[];signature=tag;
   for(let i=-range;i<=range;i++)for(let j=-range;j<=range;j++){
    const x=(cx+i)*8,z=(cz+j)*8,d=Math.hypot(i,j)*8;
    if(x< -radius||x>=radius||z< -radius||z>=radius||d>distance+10||d+10<inner.r)continue;
    const step=software?(d<36?2:4):d<29?1:2,key=[x,z,step].join('/');
    keep.add(key);if(!tiles.has(key))queue.push({x,z,key,step,d})
   }
   for(const k of tiles.keys())if(!keep.has(k))remove(k);
   queue.sort((a,b)=>a.d-b.d)
  }
  const start=performance.now();
  for(let i=0;i<6&&queue.length&&performance.now()-start<2.2;i++)create(queue.shift(),at);
  for(const [k,o] of tiles){
   const [x,z]=k.split('/').map(Number);
   o.visible=!inner.ready(x,z)
  }
 }}
}


// Keep the old active-world key and flat network deltas intact. Store the list
// of saves as a single atomic value, with page-local coordinates for new worlds.
// Old generators pass through unchanged. Open only the selected world's pages.
const packedPages=new WeakMap();
export function encodeWorlds(records){
 return JSON.stringify(records.map(w=>{
  if(w?.meta?.generator!==14)return w;
  let pages=packedPages.get(w);
  if(!pages){
   if(!Array.isArray(w.edits))return w;
   const groups=new Map();
   for(const {x,y,z,op,type,treeId,bedId,...extra} of w.edits){
    if(!Number.isInteger(x)||!Number.isInteger(z)||!Number.isInteger(y)||Object.keys(extra).length||!['add','del'].includes(op))return w;
    const id=(x>>3)+','+(z>>3);
    if(!groups.has(id))groups.set(id,[]);
    const cell=[(x&7)*8+(z&7),y];
    if(op==='add'){
     if(typeof type!=='string')return w;
     cell.push(type);
     if(treeId||bedId)cell.push(treeId||null);
     if(bedId)cell.push(bedId)
    }
    groups.get(id).push(cell)
   }
   pages=[...groups];packedPages.set(w,pages)
  }
  const result={chunks72:pages};
  for(const k of Object.keys(w))if(k!=='edits'&&k!=='chunks72')result[k]=w[k];
  return result
 }))
}
export function decodeWorlds(text){
 const records=JSON.parse(text);
 if(!Array.isArray(records))return [];
 for(const w of records){
  if(w?.meta?.generator!==14||!Array.isArray(w.chunks72)||Array.isArray(w.edits))continue;
  const pages=w.chunks72;packedPages.set(w,pages);delete w.chunks72;
  Object.defineProperty(w,'edits',{enumerable:true,configurable:true,get(){
   const result=[];
   for(const [id,list] of pages){
    const [cx,cz]=id.split(',').map(Number);
    for(const [n,y,type,treeId,bedId] of list){
     const x=cx*8+(n>>3),z=cz*8+(n&7);
     result.push(type?{op:'add',x,y,z,type,...(treeId?{treeId}:{}),...(bedId?{bedId}:{})}:{op:'del',x,y,z})
    }
   }
   Object.defineProperty(w,'edits',{value:result,enumerable:true,writable:true,configurable:true});
   return result
  }})
 }
 return records
}

// Resending a room packet after a slow acknowledgement must not apply it twice.
// Store bounded lightweight receipts per connection, not whole container snapshots.
export function receipts(){
 const sessions=new WeakMap();
 return (conn,scope,request,apply)=>{
  const token=request.token;
  if(request.action==='open')return apply();
  if(typeof token!=='string'||token.length<8||token.length>80)return null;
  if(!sessions.has(conn))sessions.set(conn,new Map());
  const ledger=sessions.get(conn),k=scope+':'+token;
  if(ledger.has(k))return ledger.get(k);
  const r=apply();ledger.set(k,r);if(ledger.size>512)ledger.delete(ledger.keys().next().value);
  return r
 }
}


// Merge by stable ID, never by display name or list position. A background
// tab with an obsolete revision must not overwrite a more recent save.
export function putWorld(storage,key,known,record,baseline) {
 const text=storage.getItem(key)||'[]';
 const live=text===baseline?known:decodeWorlds(text);
 if(!record.id || record.meta?.id!==record.id)throw Error('World identity mismatch');
 const current=live.find(w=>w.id===record.id);
 const previous=known.find(w=>w.id===record.id);
 if(Boolean(current)!==Boolean(previous)||current?.updatedAt!==previous?.updatedAt)return null;
 const next=live.slice();
 record.updatedAt=Math.max(Date.now(),(Number(previous?.updatedAt)||0)+1);
 if(current)next[next.indexOf(current)]=record;
 else next.push(record);
 const encoded=encodeWorlds(next);
 storage.setItem(key,encoded);
 return {worlds:next,text:encoded}
}

// A circle through the middle of a roof leaves half a house hanging in view.
// Request the rest of each intersecting footprint, including its supporting
// ground and one cell of margin. The rest of the stream keeps its normal radius.
export function townFringe(plans,px,pz,range){
 const chunks=new Set(),columns=new Set();
 for(const village of plans){
  if(Math.abs(px-village.x)>range+27||Math.abs(pz-village.z)>range+22)continue;
  for(const home of [...village.homes,{x:0,z:0,w:1,d:1}]){
   const a=village.x+home.x,b=village.z+home.z;
   const dx=Math.max(0,Math.abs(px-a)-home.w-1),dz=Math.max(0,Math.abs(pz-b)-home.d-1);
   if(dx*dx+dz*dz>(range+1)**2)continue;
   for(let x=a-home.w-2;x<=a+home.w+2;x++)for(let z=b-home.d-2;z<=b+home.d+2;z++){
    chunks.add((x>>3)+','+(z>>3));columns.add(x*2048+z)
   }
  }
 }
 return {chunks,columns}
}
