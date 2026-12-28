// Per-route original environments. CSS colors are display colors; road vectors
// are linear-light shader values. One palette is loaded at a time on mobile.
const byKey={
  neon:{neon:['#24dcff','#fb3679','#ffad43','#63a5ff','#b37bff','#2bf5cc'],sky:['#060f29','#2b3772','#93658b'],bands:['#263563','#192c55','#121e48'],wall:['#152347','#0a122c','#272658'],glow:'#ea5eae',fog:'#4a5484',road:'#12192e',rail:'#273353',light:'#ffe0af',roadBase:[.016,.024,.053],edgeL:[.007,.16,.24],edgeR:[.27,.005,.03],mist:[.062,.075,.178],rim:['#37bcff','#ff3666'],height:1,landscape:'city',labels:['NOVA','KAI','RUSH','NITE','VOID','ECHO']},
  overpass:{neon:['#44c4ff','#92e8ff','#ffdb95','#317bce','#a0b7e7','#56e2eb'],sky:['#020a1b','#123359','#54799c'],bands:['#203b58','#142f4c','#0c1d34'],wall:['#183858','#0b1c2d','#22435b'],glow:'#4495d8',fog:'#456481',road:'#101c2a',rail:'#253e55',light:'#cee8ff',roadBase:[.011,.023,.042],edgeL:[.018,.19,.32],edgeR:[.07,.15,.23],mist:[.06,.12,.19],rim:['#57c6ff','#c6efff'],height:.72,landscape:'bridge',labels:['SKY','LINK','NORD','AIR','ARC','LINE']},
  endless:{neon:['#b97bff','#ff69ae','#f5be64','#6b80f5','#d374f1','#44eff0'],sky:['#160a32','#43235b','#c76892'],bands:['#3b285b','#291946','#1a1233'],wall:['#36234d','#140d2d','#4b255e'],glow:'#ef60c4',fog:'#6f4788',road:'#22152f',rail:'#3c2b50',light:'#fbd1ec',roadBase:[.035,.012,.057],edgeL:[.15,.016,.3],edgeR:[.36,.018,.13],mist:[.13,.052,.19],rim:['#a576ff','#ff5fa8'],height:1.28,landscape:'city',labels:['DUSK','VIBE','LUNA','ORBIT','HALO','FREQ']},
  metropolis:{neon:['#ffd05e','#70e7ef','#ff7b32','#f3e5b3','#e5b653','#49b2e5'],sky:['#101423','#38405d','#ba8a50'],bands:['#535044','#393948','#252633'],wall:['#4b4650','#19212e','#64503d'],glow:'#ffc76b',fog:'#756957',road:'#262633',rail:'#504b4a',light:'#ffe8bd',roadBase:[.036,.031,.038],edgeL:[.025,.22,.21],edgeR:[.37,.17,.018],mist:[.17,.13,.09],rim:['#66f0ed','#ffba63'],height:1.52,landscape:'city',labels:['GOLD','MALL','CROWN','TOWER','PRIME','AXIS']},
  mountain:{neon:['#4bd9b3','#8ff5a9','#e9c987','#65c6ea','#ade6ed','#53b48a'],sky:['#081b29','#284d56','#7c9a8b'],bands:['#365859','#213e48','#102e37'],wall:['#1b393e','#101c28','#374f44'],glow:'#83b8a8',fog:'#557872',road:'#18272a',rail:'#274642',light:'#d7e9bc',roadBase:[.018,.036,.034],edgeL:[.018,.21,.15],edgeR:[.20,.12,.026],mist:[.07,.15,.14],rim:['#46d8c0','#a2d68c'],height:.38,landscape:'mountain',labels:['PINE','PASS','WIND','RIDGE','NORTH','VISTA']},
  industrial:{neon:['#ffaa59','#ff593e','#ffd58a','#76a2b6','#ee9163','#c8d8d1'],sky:['#18171d','#57362e','#9f6b46'],bands:['#51433d','#362d32','#241f28'],wall:['#483734','#211c22','#5c453b'],glow:'#fd985c',fog:'#76594f',road:'#272126',rail:'#493b3b',light:'#ffd0a1',roadBase:[.043,.025,.022],edgeL:[.25,.065,.016],edgeR:[.36,.033,.014],mist:[.15,.09,.07],rim:['#ffa865','#ff564b'],height:.62,landscape:'factory',labels:['YARD','MILL','CORE','STEEL','DOCK','WORK']},
  desert:{neon:['#ffd07a','#f99c64','#ffeaad','#df8a63','#eca487','#8ed8ca'],sky:['#321637','#824547','#e5a56d'],bands:['#865c51','#5a4147','#3b3041'],wall:['#563b3f','#302631','#916247'],glow:'#ffc27d',fog:'#a47b6c',road:'#34242c',rail:'#584145',light:'#ffe8bd',roadBase:[.058,.026,.023],edgeL:[.32,.16,.035],edgeR:[.31,.062,.025],mist:[.24,.135,.09],rim:['#ffc271','#ef7564'],height:.26,landscape:'desert',labels:['DUNE','OASIS','SAND','HEAT','SUN','MESA']},
  polar:{neon:['#9dfbff','#c4dfff','#7da7ec','#effaff','#79d9ee','#ccbbff'],sky:['#06152a','#28627a','#b5deeb'],bands:['#7294a8','#456a87','#263e59'],wall:['#37566d','#182d47','#66889a'],glow:'#b5efff',fog:'#779bb9',road:'#263347',rail:'#4f6783',light:'#d9faff',roadBase:[.027,.049,.075],edgeL:[.045,.24,.31],edgeR:[.14,.20,.31],mist:[.135,.24,.31],rim:['#75edff','#b0c7ff'],height:.48,landscape:'polar',labels:['ICE','FROST','SNOW','AURORA','POLAR','STAR']}
};
for(const [key,p] of Object.entries(byKey))p.key=key;
export const mapPalettes=byKey;
export function paletteFor(route){
  if(typeof route==='string')return byKey[route]||byKey.neon;
  return byKey[route?.palette]||byKey[route?.seed===382?'overpass':route?.seed===4421?'endless':'neon'];
}

// Physical lighting presets are applied independently of the route's signs.
const skies={
  day:{sky:['#347cbd','#81bfee','#e6f1fb'],bands:['#b9cbd5','#9fb5c6','#7393ae'],wall:['#7697ad','#405571','#d5dad8'],
    fog:'#b3cfe1',rail:'#9ba7b0',road:'#353941',light:'#edf5f4',glow:'#fffcf1',rim:['#bddcff','#fff6da'],sun:'#fff5da',power:2.3,ambient:1.42},
  sunset:{sky:['#4e66a1','#ed9c82','#ffda99'],bands:['#edaf8b','#b28379','#6e6273'],wall:['#9f8082','#473f51','#d3a88a'],
    fog:'#e0a884',rail:'#8c7b77',road:'#453d42',light:'#ffe9ba',glow:'#ffca71',rim:['#bcd7ff','#ff9754'],sun:'#ffc384',power:2.35,ambient:1.2},
  night:{sky:['#06112a','#213966','#975e82'],bands:['#474669','#293556','#182746'],wall:['#233851','#0a1422','#28364b'],
    fog:'#414d6d',rail:'#404d64',road:'#161e34',light:'#ffddab',glow:'#ff74b2',rim:['#52d4ff','#ff4872'],sun:'#c8dafb',power:.81,ambient:.91},
  rain:{sky:['#0b172d','#294461','#906389'],bands:['#495673','#31415b','#202c48'],wall:['#213347','#101727','#293451'],
    fog:'#4d5b73',rail:'#34435a',road:'#161e31',light:'#f7eddf',glow:'#e067af',rim:['#38c6ff','#f8418a'],sun:'#c0d6f5',power:.76,ambient:1.13}
};
const scenes=new Map();
export function lighting(route,condition){
  const base=paletteFor(route),key=base.key+'/'+condition;
  if(scenes.has(key))return scenes.get(key);
  const wet=condition==='rain',day=condition==='day',dusk=condition==='sunset',night=!day&&!dusk;
  const p={...base,...skies[condition],condition,wet,day,dusk,night,key,location:route.location};
  if(route.location==='tokyo')p.labels=['東京','環状','港','京橋','新宿','首都'];
  if(route.location==='nyc')p.labels=['MIDTOWN','WEST','PARK','GRAND','SOHO','CENTRAL'];
  if(route.location==='la')p.labels=['SUNSET','VENICE','MELROSE','STUDIO','WEST','PACIFIC'];
  if(route.location==='coast')p.labels=['MARINA','BEACH','PORT','BAY','PALM','REEF'];
  if(route.location==='alps'&&day)p.fog='#bdd4db';
  scenes.set(key,p);return p;
}
