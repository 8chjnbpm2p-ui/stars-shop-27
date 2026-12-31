import {routes,curve,structures,spansBetween,randomSource,conditionsFor,Race} from './sim.js?v=53r1';

// The overview and launch sector share the road's bend profile. Icons come
// from the first actual pickup wave and the repeated structures on that road.
export function sector(id,wide){
  const route=routes[id],race=new Race(id);
  const length=wide?Math.min(15000,route.length):700;
  const [kind]=structures(route);
  const marks=spansBetween(route,0,length).map(({type,start,finish})=>[Math.max(start,0),Math.min(length,finish),type]);
  const points=[];
  for(let i=0,n=Math.ceil(length/5);i<=n;i++)points.push(curve(length*i/n,route));
  return {length,kind,marks,points,nitro:race.cells[0].z,credit:race.coins[1].z};
}
function paintRoute(canvas,id,wide){
  const route=routes[id],rng=randomSource(route.seed);
  const {length,marks,points,nitro,credit}=sector(id,wide);
  const ctx=canvas.getContext('2d'),w=680,h=228;
  canvas.width=w*2;canvas.height=h*2;ctx.scale(2,2);
  const mountain=['alps','polar'].includes(route.location);
  ctx.fillStyle=mountain?'#172f36':'#101d30';ctx.fillRect(0,0,w,h);
  ctx.save();
  if(mountain){
    for(let j=-4;j<22;j++){
      ctx.beginPath();
      for(let i=-5;i<=w+5;i+=4)ctx.lineTo(i,13*j+24*Math.sin(i*.032+j*.35)+35*Math.sin(i*.015-j*.23));
      ctx.strokeStyle=j%4?'#28484a':'#376055';ctx.lineWidth=j%4?1:1.7;ctx.stroke();
    }
  }else{
    ctx.translate(w/2,h/2);ctx.rotate(.48*rng()-.26);
    for(let x=-405;x<405;x+=54)for(let y=-260;y<260;y+=37){
      ctx.fillStyle=rng()<.07?'#214542':'#203249';
      ctx.fillRect(x,y,50,33);
      ctx.fillStyle='#1c2d42';ctx.fillRect(x+3,y+3,15+rng()*21,14+rng()*12);
      ctx.strokeStyle='#152237';ctx.strokeRect(x+8,y+5,21,15);
    }
  }
  ctx.restore();
  const at=d=>34+612*d/length;
  const lo=Math.min(...points),hi=Math.max(...points);
  const y=v=>h*.5+(v-(lo+hi)*.5)*136/Math.max(hi-lo,28);
  const point=d=>[at(d),y(curve(d,route))];
  if(['coast','la','port','tokyo'].includes(route.location)){
    ctx.beginPath();ctx.moveTo(0,h);
    for(let i=0;i<=w+10;i+=10)ctx.lineTo(i,180+Math.sin(i*.018+id)*28+Math.sin(i*.05)*6);
    ctx.lineTo(w,h);ctx.fillStyle='#0f4159';ctx.fill();ctx.strokeStyle='#256082';ctx.stroke();
  }
  ctx.lineJoin='round';ctx.lineCap='round';
  const line=(a,b,width,color)=>{
    ctx.beginPath();ctx.moveTo(...point(a));
    for(let i=Math.floor(a/length*(points.length-1))+1;i<points.length-1;i++){
      const d=i*length/(points.length-1);if(d>b)break;
      ctx.lineTo(at(d),y(points[i]));
    }
    ctx.lineTo(...point(b));ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
  };
  line(0,length,wide?8:17,'#061221');line(0,length,wide?3.3:6,'#49e5ec');
  for(const [a,b,type] of marks)line(a,b,wide?4:7,type==='bridge'?'#ffbc66':type==='tunnel'?'#ad98ff':'#72d7ff');
  const pxRatio=Math.max(.22,canvas.clientWidth/w);
  const round=pxRatio/Math.max(.15,canvas.clientHeight/h);
  const pin=(d,s,color,r=17)=>{
    const [x,py]=point(d);
    ctx.save();ctx.translate(x,py);ctx.scale(1,round);
    ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();ctx.lineWidth=2.8;ctx.strokeStyle='#071328';ctx.stroke();
    ctx.textBaseline='middle';ctx.textAlign='center';ctx.font='900 15px system-ui';
    ctx.fillStyle='#0a1425';
    if(s==='bolt'){
      ctx.fill(new Path2D('M1 -12 L-8 1 H-1 L-3 12 L8 -2 H2 L5 -12Z'));
    }else if(s==='start'){
      ctx.fill(new Path2D('M-4 -7 L8 0 L-4 7Z'));
    }else if(s==='finish'){
      ctx.fillRect(-7,-8,2,17);
      for(let j=0;j<3;j++)for(let k=0;k<4;k++)if((j+k)%2===0)ctx.fillRect(-5+k*3,-8+j*3,3,3);
    }else ctx.fillText(s,0,.7);
    ctx.restore();
  };
  pin(0,'start','#fbfcff',15);
  if(!wide){
    pin(nitro,'bolt','#4defff');pin(credit,'CR','#ffd247',19);
  }
  pin(length,wide&&isFinite(route.length)?'finish':'›','#fbfcff',15);
}
function make(tag,cls,label){
  const node=document.createElement(tag);node.className=cls;
  if(label)node.textContent=label;
  return node;
}
export function openAtlas(page,initial,lang,climate,best,confirm,leave,arrow){
  const t=(ru,uz)=>lang?uz:ru;
  const weather={rain:t('Дождь','Yomg‘ir'),night:t('Ночь','Tun'),day:t('День','Kun'),sunset:t('Закат','Quyosh botishi')};
  const places={bridge:t('Мост','Ko‘prik'),tunnel:t('Тоннель','Tunnel'),flyover:t('Развязка','Chorraha'),viaduct:t('Эстакада','Estakada')};
  const km=r=>Number.isFinite(r.length)?(r.length/1000).toLocaleString(lang?'uz-UZ':'ru-RU')+t(' км',' km'):'∞';
  const header=make('header','atlas-head'),back=make('button','icon');
  back.append(arrow);back.ariaLabel=t('Назад','Orqaga');back.onclick=leave;
  const summary=make('small','atlas-counter');
  header.append(back,page.querySelector('h1'),summary);
  const list=make('div','atlas-list'),detail=make('div','atlas-main');
  const hero=make('div','atlas-hero'),name=make('strong','atlas-title'),info=make('span','atlas-info');
  hero.append(name,info);
  const body=make('div','atlas-map'),canvas=make('canvas','atlas-curve');
  const legend=make('div','atlas-legend'),hint=make('span','atlas-hint');
  const toggle=make('button','atlas-zoom'),go=make('button','gold',t('Выбрать','Tanlash'));
  body.append(canvas);
  const foot=make('div','atlas-foot');foot.append(hint,go);
  detail.append(hero,body,legend,foot);page.replaceChildren(header,list,detail);
  let id=initial,wide=false;
  function draw(){
    const r=routes[id];
    const types=new Set(spansBetween(r,0,wide?Math.min(15000,r.length):700).map(s=>s.type));
    const names=['bridge','tunnel','viaduct','flyover'].filter(k=>types.has(k)).slice(0,2).map(k=>places[k]).join(' · ');
    paintRoute(canvas,id,wide);
    legend.replaceChildren(make('span','structure-name',names));
    if(!wide)legend.append(make('span','nitro-name',t('ϟ Нитро','ϟ Nitro')),make('span','credits-name','CR'));
    legend.append(toggle);
    const unit=wide?km(r)==='∞'?t('15 км','15 km'):km(r):t('700 м','700 m');
    toggle.textContent=unit+'  '+(wide?'＋':'−');
    toggle.ariaLabel=wide?t('Стартовый участок','Boshlang‘ich qism'):t('Обзор трассы','Yo‘l xaritasi');
    canvas.ariaLabel=r.city[lang]+' · '+unit+' · '+names;
  }
  toggle.onclick=()=>{wide=!wide;draw()};
  function select(i){
    id=i;const r=routes[i];
    for(const [index,b] of [...list.children].entries())b.setAttribute('aria-pressed',String(index===id));
    summary.textContent=String(id+1).padStart(2,'0')+' / '+routes.length;
    name.textContent=r.city[lang];
    hero.style.backgroundImage='linear-gradient(90deg,#050e20ee,transparent 84%),linear-gradient(0deg,#061022a1,transparent),url(./assets/routes/'+i+'.webp)';
    info.textContent=r.name[lang]+'  ·  '+km(r)+'  ·  '+weather[conditionsFor(r,climate)];
    const record=best(i);
    hint.replaceChildren(make('strong','',t('Сложность ','Qiyinlik ')+r.difficulty+'/5'));
    if(record)hint.append(make('small','',t('Рекорд  ','Rekord  ')+record));
    draw();
  }
  for(const [i,r] of routes.entries()){
    const tile=make('button','atlas-tile'),image=make('img','');
    image.alt='';image.loading='lazy';image.decoding='async';image.src='./assets/routes/'+i+'.webp';
    const label=make('div','');label.append(make('strong','',r.city[lang]),make('small','',km(r)+'   ·   '+weather[conditionsFor(r,climate)]));
    tile.dataset.route=i;tile.append(image,label);list.append(tile);tile.onclick=()=>select(i);
  }
  select(initial);
  requestAnimationFrame(()=>{list.scrollTop=list.children[initial].offsetTop-(list.clientHeight-list.children[initial].offsetHeight)/2});
  go.onclick=()=>confirm(id);
  if(typeof ResizeObserver!=='undefined'){
    const ro=new ResizeObserver(()=>{if(canvas.isConnected&&canvas.clientWidth)paintRoute(canvas,id,wide)});
    ro.observe(body);return ()=>ro.disconnect();
  }
}
