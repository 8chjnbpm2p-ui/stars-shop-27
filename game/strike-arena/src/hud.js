import {angle,clamp,eye} from './arena.js';
import {icon,safe,timeText} from './symbols.js';
import {slot,gear,TEAM,TINT,GEAR} from './simulation.js';
import {controlsMarkup,placePads} from './input.js';

function text(node,s){if(node.textContent!==String(s))node.textContent=s}
export function matchMarkup(touch){
  return '<section id="field" class="layer '+(touch?'isTouch':'desk')+'">'+
    '<canvas id="response"></canvas><div id="pads" class="pads safezone">'+controlsMarkup()+'</div>'+
    '<div id="meters" class="safezone">'+
      '<div class="radar"><canvas id="map" width="256" height="256"></canvas><span id="fps" hidden></span></div>'+
      '<button class="score" aria-label="Таблица матча" data-act="board"><strong id="blue"></strong><div><b id="timer"></b><small id="goal"></small></div><strong id="red"></strong></button>'+
      '<div class="rightkeys"><button data-act="board" class="hudbtn" aria-label="Таблица игроков">'+icon('podium')+'</button><button data-act="pause" aria-label="Пауза" class="hudbtn">'+icon('pause')+'</button></div>'+
      '<div id="feed"></div><div class="vitals">'+icon('health')+'<b id="health"></b><span id="bar"><i></i></span>'+icon('shield')+'<b id="shield"></b></div>'+
      '<div class="ammo"><strong id="rounds"></strong><span id="reserve"></span><b id="tool"></b></div>'+
      '<div class="toast" id="notice"></div><div class="toast" id="badge"></div>'+
      '<div id="rebirth" hidden></div><div id="count" hidden></div>'+
    '</div></section>';
}
function mapTexture(map){
  const c=document.createElement('canvas');c.width=c.height=256;
  const g=c.getContext('2d');
  g.translate(128,128);const s=218/(2*map.d);g.scale(s,s);
  g.fillStyle='#0b1623da';g.fillRect(-map.w,-map.d,map.w*2,map.d*2);
  g.lineWidth=.4;g.strokeStyle='#bfd0e0b0';g.strokeRect(-map.w,-map.d,map.w*2,map.d*2);
  for(const h of map.hills){
    g.fillStyle='#53627b59';g.fillRect(h.x-h.w-h.rx,h.z-h.d-h.rz,(h.w+h.rx)*2,(h.d+h.rz)*2);
    g.strokeStyle='#9eb2c966';g.strokeRect(h.x-h.w,h.z-h.d,h.w*2,h.d*2);
  }
  for(const b of map.solids){
    g.fillStyle=b.kind==='guard'?'#566373':'#95a5b7';
    g.fillRect(b.left,b.front,b.w,b.d);
  }
  return c;
}
function arrow(g,x,y,yaw,r,c){
  g.save();g.translate(x,y);g.rotate(yaw);g.fillStyle=c;
  g.beginPath();g.moveTo(0,-r);g.lineTo(r*.82,r*.79);g.lineTo(0,r*.45);g.lineTo(-r*.82,r*.79);
  g.closePath();g.strokeStyle='#091b27';g.lineWidth=3;g.stroke();g.fill();g.restore();
}
export class Hud{
  constructor(game,config,touch){
    this.g=game;this.cfg=config;this.touch=touch;
    for(const id of ['field','response','pads','map','fps','blue','red','timer','goal','feed','health','bar','shield','rounds','reserve','tool','notice','badge','rebirth','count']){
      this[id]=document.getElementById(id);
    }
    this.top=this.map.getContext('2d');this.ctx=this.response.getContext('2d');
    this.base=mapTexture(game.map);this.radarAt=0;this.dot=0;
    this.clear();this.resize();
    this.goal.textContent=game.practice?'ПОЛИГОН':'ДО '+game.limit;
    this.rebirth.innerHTML='<b></b><small>ВОЗВРАЩЕНИЕ</small>';
    this.aimCtl=this.pads.querySelector('.aim');this.lowCtl=this.pads.querySelector('.duck');
  }
  clear(){
    this.damage=0;this.hit=0;this.elim=0;this.banner=0;this.feeds=[];
    this.indicators=[];this.noteTime=0;this.feed.innerHTML='';this.notice.textContent='';
  }
  resize(){
    const c=this.response,r=c.getBoundingClientRect();this.w=r.width;this.h=r.height;
    this.unit=clamp(this.h/470,.8,1.85);
    // World rendering and HUD composition are separate canvases. The HUD
    // contains vector markers, not textures, so 1.35x is plenty on touch.
    const dpr=Math.min(this.touch?(this.g.online&&this.cfg.quality==='auto'?1.12:1.35):1.75,window.devicePixelRatio||1);
    c.width=Math.round(this.w*dpr);c.height=Math.round(this.h*dpr);this.ctx.setTransform(dpr,0,0,dpr,0,0);
    placePads(this.pads,this.cfg);
  }
  info(msg,until=1.2){
    this.notice.textContent=msg;this.noteTime=this.g.t+until;
  }
  updateFeed(){
    this.feed.innerHTML=this.feeds.map(f=>{
      const a=this.g.actors[f.id],victim=this.g.actors[f.victim];
      return '<div class="'+(!f.id||!f.victim?'involved':'')+'"><b style="color:'+TINT[a.team]+'">'+safe(a.name)+'</b>'+icon('boost')+'<b style="color:'+TINT[victim.team]+'">'+safe(victim.name)+'</b></div>';
    }).join('');
  }
  onEvents(events){
    const p=this.g.player;
    for(const e of events){
      if(e.kind==='point'){
        this.feeds.unshift({...e,time:this.g.t});this.feeds.length=Math.min(3,this.feeds.length);
        this.updateFeed();
        if(e.id===0){
          this.elim=.31;this.banner=1.23;
          this.badge.innerHTML=icon('cross')+'<b>+1</b> '+safe(this.g.actors[e.victim].name)+(p.streak>=2?'<strong>×'+p.streak+'</strong>':'');
        }
      }
      if(e.kind==='hit'){
        if(e.id===0){this.hit=.17;this.shieldHit=e.blocked}
        if(e.victim===0){
          const a=this.g.actors[e.id];
          this.damage=.302;
          this.indicators.push({angle:Math.atan2(a.x-p.x,p.z-a.z),ttl:.75});
          if(this.indicators.length>4)this.indicators.shift();
        }
      }
      if(e.kind==='spawn'&&e.id===0){this.damage=0;this.indicators=[];this.info('Защита при старте',1.12)}
    }
  }
  radar(){
    const a=this.top,m=this.g.map,f=218/(2*m.d);
    a.clearRect(0,0,256,256);a.drawImage(this.base,0,0);
    const me=this.g.player;
    const k=me.team===1?-1:1;
    for(const p of this.g.actors){
      if(!p.alive||p===me)continue;
      if(p.team!==me.team&&!this.g.practice&&!this.renderer.labels.some(o=>o.id===p.id))continue;
      const x=128+p.x*f,y=128+p.z*f;
      a.beginPath();a.fillStyle=TINT[p.team];a.arc(x,y,6,0,Math.PI*2);
      a.lineWidth=2.4;a.strokeStyle='#030d1a';a.stroke();a.fill();
    }
    const x=128+me.x*f,y=128+me.z*f;
    a.fillStyle='#e0ff5832';a.beginPath();a.moveTo(x,y);
    a.arc(x,y,67,me.yaw-Math.PI*.5-.94,me.yaw-Math.PI*.5+.94);a.closePath();a.fill();
    arrow(a,x,y,me.yaw,13,'#edff68');
  }
  draw(dt,render,events,countdown=0,network=null){
    this.renderer=render;
    this.onEvents(events);
    const g=this.g,p=g.player,s=slot(p);
    const f=this.feeds.length;this.feeds=this.feeds.filter(k=>g.t-k.time<3.5);
    if(f!==this.feeds.length)this.updateFeed();
    this.radarAt-=dt;
    if(this.radarAt<=0){this.radar();this.radarAt=.074}
    text(this.blue,g.scores[0]);text(this.red,g.practice?'∞':g.scores[1]);
    text(this.timer,timeText(g.practice?g.t:Math.ceil(g.remaining)));
    this.timer.classList.toggle('urgent',!g.practice&&g.remaining<16);
    text(this.health,Math.ceil(p.hp));text(this.shield,Math.ceil(p.shield));
    this.bar.firstElementChild.style.transform='scaleX('+p.hp/100+')';
    this.bar.parentElement.classList.toggle('low',p.hp<=25);
    text(this.rounds,s.left);text(this.reserve,g.practice?'/ ∞':'/ '+s.reserve);
    this.rounds.classList.toggle('urgent',s.left<=Math.ceil(gear(p).capacity*.21));
    text(this.tool,gear(p).name);
    this.aimCtl.classList.toggle('latched',p.aim>.5);this.lowCtl.classList.toggle('latched',p.duck>.5);
    this.fps.hidden=!this.cfg.showfps;
    if(this.cfg.showfps||network){
      this.fps.hidden=false;
      const ms=network?.ackDelay,ping=network?.pingMs;
      text(this.fps,(render.quality.rate?Math.round(render.quality.rate):'—')+' FPS'+(network?' · сервер '+(ping==null?'—':Math.round(ping)+' мс')+(network.role>0?' · отклик '+(ms==null?'—':Math.round(ms)+' мс'):''):''));
    }
    this.rebirth.hidden=p.alive;
    if(!p.alive)text(this.rebirth.firstElementChild,Math.ceil(p.respawn));
    this.count.hidden=countdown<=0;
    if(countdown>0){
      this.count.innerHTML='<b>'+Math.ceil(countdown)+'</b><div style="color:'+TINT[p.team]+'">'+(g.practice?'Тренировка':TEAM[p.team])+'</div>';
    }
    this.noteTime<g.t&&text(this.notice,'');
    this.notice.hidden=!this.notice.textContent||!p.alive;
    this.badge.hidden=this.banner<=0||!p.alive;
    this.badge.style.opacity=clamp(this.banner*3.1,0,1);
    const a=this.ctx,w=this.w,h=this.h,x=w*.5,y=h*.5,u=this.unit,tau=Math.PI*2;
    a.clearRect(0,0,w,h);
    if(this.damage>0||!p.alive){
      const grad=a.createRadialGradient(x,y,h*.31,x,y,w*.58);
      grad.addColorStop(0,'rgba(39,96,218,0)');grad.addColorStop(1,'rgba(255,96,55,'+(p.alive?this.damage*1.79:.31)+')');
      a.fillStyle=grad;a.fillRect(0,0,w,h);
    }
    a.save();
    for(const ell of render.labels){
      const q=g.actors[ell.id],X=w*ell.x,Y=h*ell.y,ally=q.team===p.team;
      if(Y<16*u||X<0||X>w)continue;
      a.globalAlpha=ally?.85:.98;
      const c=TINT[q.team];a.fillStyle=c;
      a.beginPath();a.moveTo(X,Y+5*u);a.lineTo(X-5*u,Y);a.lineTo(X+5*u,Y);a.closePath();a.fill();
      if(ally&&ell.d<19&&Math.abs(X-x)>45*u){
        a.font='700 '+Math.max(10,11*u)+'px UI';a.textAlign='center';a.shadowColor='black';a.shadowBlur=4;
        a.fillText(q.name,X,Y-5*u,90*u);a.shadowBlur=0;
      }else if(!ally&&q.hp<100&&p.alive){
        a.fillStyle='#172031';a.fillRect(X-16*u,Y-7*u,32*u,3*u);
        a.fillStyle=c;a.fillRect(X-16*u,Y-7*u,32*u*q.hp/100,3*u);
      }
    }
    a.restore();
    this.damage=Math.max(0,this.damage-dt);this.hit=Math.max(0,this.hit-dt);this.elim=Math.max(0,this.elim-dt);this.banner-=dt;
    if(!p.alive||countdown>0)return;
    a.save();a.translate(x,y);a.scale(u,u);
    const ads=p.aim>.1,scope=p.aim>.89&&s.id===2;
    if(scope){
      const r=h*.417/u;
      a.beginPath();a.rect(-w/u,-h/u,2*w/u,2*h/u);a.arc(0,0,r,0,tau,true);
      a.fillStyle='#071221da';a.fill('evenodd');a.beginPath();a.arc(0,0,r,0,tau);
      a.lineWidth=3;a.strokeStyle='#8ffaff';a.stroke();
      a.strokeStyle='#232333e0';a.lineWidth=1;
      for(let i=0;i<4;i++){
        a.rotate(Math.PI/2);a.beginPath();a.moveTo(16,0);a.lineTo(r,0);a.stroke();
        for(let n=1;n<8;n++){a.beginPath();a.moveTo(20*n,-4);a.lineTo(20*n,4);a.stroke()}
      }
    }
    for(const q of this.indicators){
      q.ttl-=dt;if(q.ttl<=0)continue;
      const dir=angle(q.angle-p.yaw)-Math.PI/2;
      a.lineWidth=4;a.strokeStyle='rgba(255,92,55,'+Math.min(1,q.ttl*3)+')';
      a.beginPath();a.arc(0,0,65,dir-.27,dir+.27);a.stroke();
    }
    this.indicators=this.indicators.filter(i=>i.ttl>0);
    const col=this.elim>0?'#caff40':this.hit>0?(this.shieldHit?'#56eaff':'#ffb054'):'#f5fffb';
    a.lineCap='round';a.shadowBlur=3;a.shadowColor='#000a';
    // The visible optic is the only persistent reticle in ADS. Keep the
    // hip-fire crosshair for non-ADS and preserve brief hit feedback.
    if(!ads){
      const gap=4+gear(p).spread*125+p.kick*6+(1-p.aim)*p.pace*3;
      for(let pass=0;pass<2;pass++){
        a.lineWidth=pass?1.85:3.46;a.strokeStyle=pass?col:'#101b28b5';
        a.beginPath();
        for(let i=0;i<4;i++){a.rotate(Math.PI*.5);a.moveTo(gap,0);a.lineTo(gap+6,0)}
        a.stroke();
      }
      a.fillStyle=col;a.beginPath();a.arc(0,0,1.51,0,tau);a.fill();
    }
    if(this.hit>0||this.elim>0){
      a.save();a.rotate(Math.PI*.25);a.lineWidth=2.43;a.strokeStyle=col;
      for(let i=0;i<4;i++){a.rotate(Math.PI*.5);a.beginPath();a.moveTo(10,0);a.lineTo(this.elim>0?22:16,0);a.stroke()}
      a.restore();
    }
    if(p.reload>0){
      a.beginPath();a.lineWidth=2.6;a.strokeStyle='#dcff4b';a.arc(0,0,24,-Math.PI*.5,(1-p.reload/gear(p).load)*tau-Math.PI*.5);a.stroke();
      a.fillStyle='#fff';a.font='700 12px UI';a.textAlign='center';a.fillText('Перезарядка',0,46);
    }
    a.restore();
    if(render.flash>0&&!scope){
      const pt=render.hands.tip,X=(pt.x+1)*x,Y=(1-pt.y)*y,r=(22+render.flash*344)*u;
      const flare=a.createRadialGradient(X,Y,0,X,Y,r);
      flare.addColorStop(0,'#fff');flare.addColorStop(.19,'#fbffbfeb');flare.addColorStop(.58,'#b5ff474a');flare.addColorStop(1,'#91ffe000');
      a.globalCompositeOperation='lighter';a.fillStyle=flare;a.fillRect(X-r,Y-r,r*2,r*2);a.globalCompositeOperation='source-over';
    }
  }
}
