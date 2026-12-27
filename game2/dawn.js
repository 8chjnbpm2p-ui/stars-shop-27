/* Dawn artwork. Original 16px tiles generated once at load time. */
function sheet(s=16){
 const c=document.createElement('canvas');c.width=c.height=s;const g=c.getContext('2d');
 g.imageSmoothingEnabled=false;
 return [c,(x,y,w,h,k)=>{if(k){g.fillStyle='#'+k;g.fillRect(x,y,w,h)}else g.clearRect(x,y,w,h)},g]
}
const ores={iron:'ed966a',gold:'ffbf34',coal:'313546',lapis:'5270eb',redstone:'fc4249',diamond:'40e3e7',quartz:'ffe1c3',emerald:'4be195'};
const woods={bark:'905031',birch:'e8d4b3',pine:'61403b',planks:'c78346',spruce_planks:'8f5340',crimson_planks:'a04964',crimson_stem:'79324f'};
const stone={stone:'91919a',sand:'f3d69c',dirt:'976043',gravel:'8b7d7e',bedrock:'454357',netherrack:'953639',basalt:'444054',end_stone:'d6cf96',obsidian:'29223f',cobblestone:'817c85',sandstone:'e6ba78',nether_brick:'572b42'};
const shade=(color,a)=>[0,2,4].map(i=>Math.max(0,Math.min(255,parseInt(color.slice(i,i+2),16)+a)).toString(16).padStart(2,'0')).join('');
export function drawTile(id){
 const [c,p]=sheet();let seed=1327;for(const a of id)seed=31*seed+a.charCodeAt(0)|0;
 const r=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)*n/4294967296)|0;
 const d=(a,b,h,w,col,amount=8)=>{for(let i=0;i<amount;i++)p(a+r(h),b+r(w),1+r(2),1,col)};
 const ore=ores[id.replace(/_ore$/,'')],base=ore?(id==='quartz_ore'?'91323e':'858690'):stone[id];
 if(base){
  p(0,0,16,16,base);const loose=['sand','dirt','gravel','end_stone'].includes(id);
  if(!loose)for(let i=0;i<4;i++){
   const off=i%2?4:0;
   for(let x=-off;x<16;x+=8){
    const col=shade(base,r(25)-13);
    p(x,4*i,8,4,col);p(x,4*i+3,7,1,shade(col,-11));p(x+1,4*i,4,1,shade(col,10));
    if(['cobblestone','nether_brick','sandstone'].includes(id)){p(x,4*i,1,4,shade(col,-29));p(x,4*i+3,8,1,shade(col,-27))}
   }
  }
  for(let i=0;i<35;i++)p(r(16),r(16),1+r(3),1+r(2),shade(base,r(39)-20));
  d(0,0,16,16,shade(base,24));d(0,0,16,16,shade(base,-25));
  if(ore)for(const [x,y] of [[1,2],[6,1],[11,4],[5,7],[1,11],[10,11]]){
   p(x,y+1,4,3,'4d4354');p(x+1,y,2,1,'4d4354');p(x,y+1,3,2,ore);p(x+1,y,2,1,ore);
   p(x+1,y+2,2,1,shade(ore,-48));p(x+1,y,1,1,shade(ore,84))
  }
 }else if(woods[id]){
  const wood=woods[id],boards=id.includes('planks');p(0,0,16,16,wood);
  if(boards)for(let y=0;y<16;y+=4){
   p(0,y,16,1,shade(wood,23));p(0,y+3,16,1,shade(wood,-51));
   p(y%8?4:12,y,1,4,shade(wood,-46));d(0,y+1,16,2,shade(wood,-17),4)
  }else if(id==='birch'){
   d(0,0,16,16,'bdaea0',18);for(let y=1;y<16;y+=4)p(r(14),y,2+r(4),1+r(2),'5b4850')
  }else for(let x=0;x<16;x+=2){
   p(x,0,1,16,shade(wood,13-r(48)));p(x+1,r(10),1,2+r(8),shade(wood,28));
   p(x,r(14),1,3,shade(wood,-43))
  }
 }else if(id==='rings'){
  for(let i=0;i<8;i++)p(i,i,16-i*2,16-i*2,['683828','e2a566','b87142','e5ac69','f3c57e','c78049','e6ac6b','ab6844'][i]);
  p(11,1,2,1,'a15a39');p(2,8,1,2,'edbc80')
 }else if(['meadow','edge','ice','snowedge','moss'].includes(id)){
  const snow=id==='ice'||id==='snowedge',edge=id.endsWith('edge'),col=snow?'e0f1fc':id==='moss'?'8c3868':'82b944';
  if(edge)c.getContext('2d').drawImage(drawTile('dirt'),0,0);
  for(let x=0;x<16;x++){
   const h=edge?3+r(3):16;
   if(edge){p(x,h,1,1,'79412e');p(x,h-1,1,1,shade(col,-35))}
   p(x,0,1,edge?h-1:h,col)
  }
  const h=edge?3:16;
  for(let i=0;i<(edge?13:56);i++){
   const x=r(16),y=r(h);
   p(x,y,1+r(3),1,shade(col,r(50)-24));
   if(!edge&&i%7===0)p(x+1,y-1,1,1,shade(col,29))
  }
 }else if(['leaves','spruce','orchard','crimson_leaves','frost'].includes(id)){
  const col={spruce:'227258',leaves:'649f3e',orchard:'eb6b60',crimson_leaves:'ae3664',frost:'80b6ab'}[id];
  p(0,0,16,16,shade(col,-21));for(let i=0;i<55;i++){
   const x=r(16),y=r(16);p(x,y,2+r(2),1+r(3),shade(col,r(64)-30));p(x,y,1+r(2),1,shade(col,36));
   if(id==='frost'&&i%3===0)p(x,y,3,2,'ebf6ff')
  }
  for(let i=0;i<9;i++)p(r(16),r(16),1,1,null)
 }else if(id==='cactus'||id==='bud'){
  p(0,0,16,16,'218362');
  if(id==='bud'){p(1,1,14,14,'79b750');p(4,4,8,8,'b8d376');p(6,6,4,4,'609b48')}
  else for(let i=0;i<16;i+=4){p(i,0,1,16,'14514b');p(i+1,0,1,16,'52af65');p(i+1,r(14),1,2,'daf297')}
 }else if(id==='flower'||id==='tuft'){
  for(let i=0;i<5;i++){
   const x=1+i*3,y=i%2?8:11;
   p(x,y,1,16-y,'528438');p(x-1,y-1,1,4,'96ba38');p(x+1,y+2,1,2,'cddd52')
  }
  if(id==='flower')for(const [x,y,col] of [[2,5,'ffa042'],[8,2,'fff6d5'],[12,7,'ff6f52']]){
   p(x,y,1,13,'3b7b45');p(x-2,y,5,2,col);p(x-1,y-1,3,4,col);p(x,y,1,2,'f8a028')
  }
 }else if(id==='glowstone'||id==='nether_lava'){
  p(0,0,16,16,'df4720');for(let i=0;i<42;i++)p(r(16),r(16),1+r(4),1+r(4),['ff9530','ffcf49','ffc42a','f86a22'][r(4)]);
  d(0,0,16,16,'fff599')
 }else return null;
 return c
}
export function palette(T,mats){
 const cache={};
 function tile(id){
  if(cache[id])return cache[id];
  const c=drawTile(id);if(!c)return;
  const t=new T.CanvasTexture(c);t.magFilter=T.NearestFilter;t.minFilter=T.NearestMipmapLinearFilter;t.colorSpace=T.SRGBColorSpace;
  return cache[id]=t
 }
 function paint(m,id){const t=tile(id);if(m?.isMaterial&&t){m.map=t;m.color.setHex(0xffffff);m.needsUpdate=true}}
 const face=(id)=>new T.MeshLambertMaterial({map:tile(id),alphaTest:.38});
 for(const id of Object.keys(mats))if(id!=='grass'&&id!=='wood')paint(mats[id],id);
 paint(mats.grass[0],'edge');paint(mats.grass[2],'meadow');paint(mats.wood[0],'bark');paint(mats.wood[2],'rings');
 paint(mats.cactus[0],'cactus');paint(mats.cactus[2],'bud');
 const ice=face('ice'),edge=face('snowedge'),pine=face('pine'),birch=face('birch');
 return {ice,edge,pine,birch,orchard:face('orchard'),spruce:face('spruce'),frost:face('frost'),tuft:new T.MeshLambertMaterial({map:tile('tuft'),alphaTest:.45,side:T.DoubleSide})}
}
export function gear(id){
 const match=/^(bronze|wooden|stone|iron|diamond|gold|leather)_(pickaxe|axe|sword|shovel|hoe|helmet|chestplate|boots|leggings)$/.exec(id);
 if(!match)return;
 const [,tier,type]=match,base={bronze:'de8a52',wooden:'cb8043',leather:'a05a38',stone:'8995a8',iron:'c6dae7',diamond:'38dec8',gold:'f3ac37'}[tier];
 const [c,p,g]=sheet();const ink='30283b',light=shade(base,56),dark=shade(base,-56);
 const stamp=(x,y,w,h,k)=>{p(x-1,y,w+2,h,ink);p(x,y-1,w,h+2,ink);p(x,y,w,h,k)};
 if(['helmet','chestplate','boots','leggings'].includes(type)){
  const rows={helmet:['..xxxxxxxx..','.xlllllllbx.','xlbbbbbbbbsx','xlbbddddbbsx','xlsxxxxxxssx','xbsx....xbsx','xssx....xssx','.xx......xx.'],
   chestplate:['.xxx....xxx.','xllbxxxxbblx','xlbbbllbbbsx','xbbbbaabbbbx','xxslbddblsxx','..xbbbbbbsx.'.slice(0,10),'..xlbbbbsx..','..xsaasssx..','...xxxxxx...'],
   leggings:['xxxxxxxxxx','xllbbaabbx','xbbbddbbsx','xbbxxxxbsx','xlbx..xbsx','xbbx..xbsx','xsbx..xssx','xxxx..xxxx'],
   boots:['.xxxx..xxxx.','.xlbx..xlbx.','.xbbx..xbbx.','xlbbx..xbbbx','xsssx..xsssx','xxxxx..xxxxx']}[type];
  rows.forEach((row,y)=>[...row].forEach((k,x)=>{if(k!=='.')p(x+Math.floor((16-rows[0].length)/2),y+Math.floor((16-rows.length)/2),1,1,({x:ink,b:base,l:light,d:dark,s:dark,a:'ffbb46'})[k])}))
 }else{
  for(let i=2;i<=10;i++)stamp(i,15-i,2,2,'945029');
  for(let i=2;i<=10;i++){p(i,15-i,1,1,'fac061');p(i+1,15-i,1,1,'97542d')}
  if(type==='pickaxe'||type==='hoe'){
   for(let i=0;i<8;i++)stamp(4+i,1+Math.floor((i*i)/15),2,2,dark);
   if(type==='pickaxe')for(let i=0;i<5;i++)stamp(11+Math.floor(i/2),5+i,1,2,dark);
   for(let i=0;i<7;i++)p(4+i,1+Math.floor((i*i)/15),2,1,light);
   p(11,5,1,3,base);p(9,3,2,2,base)
  }else if(type==='sword'){
   for(let i=6;i<14;i++)stamp(i,14-i,2,2,base);
   for(let i=6;i<14;i++){p(i,14-i,1,1,light);p(i+1,15-i,1,1,dark)}
   for(let i=0;i<5;i++)stamp(3+i,7+i,1,1,'eda340')
  }else if(type==='axe'){
   stamp(6,2,6,4,base);stamp(10,4,4,5,base);p(11,5,3,3,dark);p(6,2,5,1,light);p(13,4,1,4,light)
  }else{stamp(9,2,5,4,base);p(10,1,4,1,ink);p(9,2,4,1,light);p(11,4,3,2,dark)}
 }
 const c2=sheet(32);c2[2].drawImage(c,0,0,32,32);return c2[0]
}

// A low-detail far ring sampled from the same seed as the playable columns.
// No far proxies in physics, saves, ray casting, the Nether or caves.
export function landscape(T,scene){
 const group=new T.Group(),boxes=new T.BoxGeometry(1,1,1),mx=new T.Matrix4();
 const colors=[0x759f86,0x66909b,0x6697b3,0x54847a,0xb7b38c,0xbcd1d8,0x92b6bb,0x759da7,0x605b55];
 const shades=[];
 for(const value of [.86,.78,1.1,.6,.93,.71])for(let v=0;v<4;v++)shades.push(value,value,value);
 boxes.setAttribute('color',new T.Float32BufferAttribute(shades,3));
 const batches=colors.map((color,i)=>{
  const mesh=new T.InstancedMesh(boxes,new T.MeshBasicMaterial({color,fog:false,vertexColors:true}),i===0||i===6?1400:1000);
  mesh.frustumCulled=false;mesh.count=0;mesh.userData.base=new T.Color(color);
  group.add(mesh);return mesh
 });
 group.visible=false;scene.add(group);let stamp='';
 function column(i,x,y,z,width,bottom=-9){
  const b=batches[i];if(b.count>=b.instanceMatrix.count)return;
  mx.makeScale(width,y-bottom,width).setPosition(x,(y+bottom)/2,z);
  b.setMatrixAt(b.count++,mx)
 }
 return (enabled,cam,r,seed,bound,height,climate,hash,day)=>{
  group.visible=enabled;if(!enabled){stamp='';return}
  for(const b of batches)b.material.color.copy(b.userData.base).multiplyScalar(.1+.9*day).lerp(scene.fog.color,.31);
  const step=3,u=Math.round(cam.x/step),v=Math.round(cam.z/step),next=[u,v,r,seed,bound].join(':');
  if(next===stamp)return;stamp=next;
  for(const b of batches)b.count=0;
  const reach=Math.min(57,r+31),n=Math.ceil(reach/step);
  for(let dx=-n;dx<=n;dx++)for(let dz=-n;dz<=n;dz++){
   const d=Math.hypot(dx,dz)*step,x=(dx+u)*step,z=(dz+v)*step;
   if(d<r+1||d>reach||Math.abs(x)>=bound||Math.abs(z)>=bound)continue;
   const h=height(x,z),kind=climate(x,z),water=h<=5,far=d>reach-13;
   const i=far?6:water?2:kind==='desert'?4:kind==='snow'?5:kind==='mountains'?1:0;
   const y=Math.max(5,h)+.42-(d<r+4?.9:0);
   column(i,x,y,z,3.005);
   if(!water&&['forest','taiga','plains','snow'].includes(kind)){
    const q=hash(x,z,945);if(q<(kind==='forest'||kind==='taiga'?.51:.115)){
     const top=y+3+hash(x,z,84)*2;
     column(far?7:8,x,y+2.4,z,.85,y);column(far?7:3,x,top,z,2.92,y+2);
     if(kind==='taiga'||kind==='snow')column(kind==='snow'?5:far?7:3,x,top+1.5,z,1.2,top)
    }
   }
  }
  for(const b of batches)b.instanceMatrix.needsUpdate=true
 }
}

// Four local 64 × 64 atlases. Use the same face layout as imported PNGs so
// the inventory, first-person sleeves and remote players agree.
const portraits=new Map();
export function outfit(id){
 if(portraits.has(id))return portraits.get(id);
 const colors={
  steve:['e4a373','452938','3573bd','264473','ffc35b','3a435f'],
  alex:['efae78','a7442b','498e70','264d4b','ffe1a0','4c4a51'],
  explorer:['bb7758','302337','b9423c','742e3b','68e1da','4a3845'],
  knight:['dda17b','40506b','8099b2','42516e','fbb347','33445d']
 };
 if(!Object.hasOwn(colors,id))return null;
 const [skin,hair,jacket,trim,scarf,jeans]=colors[id],ink='28233b',leather='63403b';
 const [atlas,p]=sheet(64);
 p(0,0,32,16,hair);p(8,8,8,8,skin);p(8,8,8,2,hair);p(8,10,2,1,hair);
 p(14,10,2,1,hair);p(8,11,1,2,hair);p(15,11,1,2,hair);
 p(9,15,6,1,shade(skin,-25));p(11,14,2,1,'984d45');
 for(const x of [9,13]){
  p(x,12,2,1,'fff1de');p(x+(x===9?1:0),12,1,2,ink);p(x,13,1,1,shade(skin,-17))
 }
 for(const x of [1,6,11,17,23,29])p(x,2+x%3,2,3,shade(hair,14));
 // A cap and brass goggles, a hood, a headlamp and a visor.
 p(32,8,32,2,trim);p(40,9,8,1,scarf);
 if(id==='steve')for(const x of [41,45]){p(x,8,3,2,ink);p(x,8,2,1,'78d4e2')}
 if(id==='alex'){p(41,9,3,1,jacket);p(46,8,1,3,scarf);p(45,9,3,1,scarf)}
 if(id==='explorer'){p(42,8,4,2,ink);p(43,8,2,2,'fff5bb')}
 if(id==='knight'){p(40,10,8,2,jacket);p(40,12,1,4,trim);p(47,12,1,4,trim);p(42,15,4,1,trim)}
 p(16,16,24,16,jacket);p(16,20,24,2,trim);p(20,21,8,2,scarf);p(21,23,2,3,scarf);
 p(24,23,1,9,trim);p(16,29,24,2,leather);p(23,29,2,2,'eeb856');
 p(25,24,2,1,'fff1c8');p(31,21,8,9,leather);p(32,22,6,6,'935a38');p(34,23,2,2,'f8bd5d');
 for(const [x,y] of [[40,16],[32,48]]){
  p(x,y,16,12,jacket);p(x,y+4,16,1,shade(jacket,24));p(x,y+10,16,2,trim);
  p(x,y+12,16,4,skin);p(x,y+12,16,1,shade(skin,-26));p(x,y+9,16,1,scarf);
  for(let k=0;k<4;k++)p(x+1+4*k,y+14,1,1,shade(skin,-18))
 }
 for(const [x,y] of [[0,16],[16,48]]){
  p(x,y,16,16,jeans);p(x+4,y+9,4,2,shade(jeans,14));p(x,y+13,16,3,leather);
  p(x,y+15,16,1,ink);p(x+5,y+13,2,1,scarf)
 }
 portraits.set(id,atlas);return atlas
}
