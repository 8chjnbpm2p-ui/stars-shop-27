// Block World 76: sky, weather particles, damage numbers and moving water.
// Decoration only: nothing here is saved, synced or used by the game rules.
export function createEffects(T,scene,camera,get){
 const cloud=(count,size,color,opacity,blending=T.NormalBlending)=>{
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(count*3),3));
  const points=new T.Points(geometry,new T.PointsMaterial({color,size,transparent:true,opacity,depthWrite:false,fog:false,blending}));
  points.frustumCulled=false;points.visible=false;scene.add(points);return points
 };
 const stars=cloud(260,.55,0xf4f7ff,0);
 {const a=stars.geometry.attributes.position.array;
  for(let i=0;i<a.length;i+=3){
   const noise=n=>{const v=Math.sin(n*127.1+31.7)*43758.5453;return v-Math.floor(v)};
   const turn=noise(i+1)*Math.PI*2,up=.12+.86*noise(i+2),flat=Math.sqrt(1-up*up);
   a[i]=Math.cos(turn)*flat*46;a[i+1]=up*46;a[i+2]=Math.sin(turn)*flat*46
  }}
 const fall=(points,spread,height)=>{
  const a=points.geometry.attributes.position.array;
  for(let i=0;i<a.length;i+=3){a[i]=(Math.random()-.5)*spread;a[i+1]=Math.random()*height-2;a[i+2]=(Math.random()-.5)*spread}
  return points
 };
 const snow=fall(cloud(320,.09,0xffffff,.9),18,9);
 const leaves=fall(cloud(46,.12,0xb9d45a,.9),18,7);
 const flies=fall(cloud(34,.11,0xffe873,.95,T.AdditiveBlending),14,3);

 function drift(points,spread,height,t,dt,speed,sway){
  const a=points.geometry.attributes.position.array;
  for(let i=0;i<a.length;i+=3){
   a[i+1]-=dt*speed;a[i]+=Math.sin(t*1.3+i)*dt*sway;a[i+2]+=Math.cos(t*1.1+i)*dt*sway;
   if(a[i+1]<-2)a[i+1]+=height;
   if(Math.abs(a[i])>spread/2)a[i]=-a[i]*.98
  }
  points.geometry.attributes.position.needsUpdate=true
 }

 const numbers=[],digits=new Map();
 function digitTexture(text){
  if(digits.has(text))return digits.get(text);
  const c=document.createElement('canvas');c.width=96;c.height=48;
  const g=c.getContext('2d');g.font='900 34px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';
  g.lineWidth=7;g.strokeStyle='#2a1010';g.strokeText(text,48,25);g.fillStyle='#ffd45a';g.fillText(text,48,25);
  const texture=new T.CanvasTexture(c);digits.set(text,texture);return texture
 }
 function damage(position,height,value){
  if(!get.enabled()||!(value>0))return;
  if(numbers.length>=12){const old=numbers.shift();scene.remove(old.sprite);old.sprite.material.dispose()}
  const sprite=new T.Sprite(new T.SpriteMaterial({map:digitTexture('-'+Math.round(value)),transparent:true,depthTest:false}));
  sprite.scale.set(.8,.4,1);sprite.position.set(position.x+(Math.random()-.5)*.35,position.y+height+.1,position.z);
  scene.add(sprite);numbers.push({sprite,age:0})
 }

 const sunset=new T.Color(0xff9a56),night=new T.Color();
 let last=0,biomeAt=0,biome='';
 function tick(now){
  const t=now/1000,dt=Math.min(.1,Math.max(0,t-last));last=t;
  for(let i=numbers.length-1;i>=0;i--){
   const n=numbers[i];n.age+=dt;n.sprite.position.y+=dt*.9;n.sprite.material.opacity=Math.max(0,1-n.age);
   if(n.age>=1){scene.remove(n.sprite);n.sprite.material.dispose();numbers.splice(i,1)}
  }
  const on=get.enabled(),open=on&&get.overworld()&&!get.underground();
  const water=get.water();
  if(on&&water){water.wrapS=water.wrapT=T.RepeatWrapping;water.offset.set((t*.035)%1,(Math.sin(t*.7)*.04+t*.02)%1)}
  if(now-biomeAt>700){biomeAt=now;biome=get.biome()}
  const hour=get.hour(),dark=hour>=20||hour<5?1:hour>=18?(hour-18)/2:hour<6?6-hour:0;
  const dusk=Math.max(0,1-Math.abs(hour-18.4)/1.4,1-Math.abs(hour-5.8)/1.2);
  const rain=get.weather()==='rain';
  if(open&&dusk>0){
   // The game rewrites the sky colour every frame, so this tint never accumulates.
   const amount=dusk*(rain?.15:.55);
   scene.background.lerp(sunset,amount);scene.fog.color.lerp(sunset,amount*.75)
  }
  stars.visible=open&&!rain&&dark>0;stars.material.opacity=dark*.95;
  if(stars.visible){stars.position.copy(camera.position);stars.rotation.y=t*.004}
  snow.visible=open&&biome==='snow';
  if(snow.visible){snow.position.copy(camera.position);drift(snow,18,9,t,dt,rain?2.6:.8,.5)}
  get.rainLines().visible=rain&&!(on&&biome==='snow');
  leaves.visible=open&&!rain&&(biome==='forest'||biome==='taiga');
  if(leaves.visible){leaves.position.copy(camera.position);drift(leaves,18,7,t,dt,.55,1.1)}
  flies.visible=open&&!rain&&dark>.5&&biome!=='snow'&&biome!=='desert';
  if(flies.visible){flies.position.copy(camera.position);flies.material.opacity=.6+.35*Math.sin(t*3);drift(flies,14,3,t*2,dt,0,.9)}
 }
 return {tick,damage}
}
