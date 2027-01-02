import {Session,STEP,slot} from './simulation.js';
import {Renderer} from './renderer.js';
import {Input,editLayout,placePads,ACTIONS} from './input.js';
import {Hud,matchMarkup} from './hud.js';
import {AudioBus} from './audio.js';
import {COATS} from './rigs.js';
import {telegram,identity,loadProfile,layoutInsets,level,applyResult,DEFAULTS,padScale} from './profile.js';
import {icon} from './symbols.js';
import * as ui from './screens.js';
import {DuelConnection,Replica,hostGame,ROOM,inviteLink,shareLink} from './online.js';
import {Friends} from './friends.js';
import {GyroCamera} from './gyro.js';
import {FramePacer} from './quality.js';

const $=id=>document.getElementById(id);
const root=$('app'),splash=$('splash');
const api=telegram(),user=identity(api);
const touch=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0;
let disk;
try{disk=window.localStorage}catch{}
const storage=loadProfile(user,disk,touch),profile=storage.profile,cfg=profile.settings;
const s={api,user,touch,storage,profile,screen:'loading',team:0,difficulty:1,target:25,matchMode:'team',opponent:'bot',fast:false,net:null,lobby:null,replica:null,networkRunning:false,
  inspect:profile.primary,skin:profile.skins[profile.primary],gearBack:'home',settingsBack:'home',pref:0,award:null};
const sound=new AudioBus(cfg,api),syncInsets=layoutInsets(api);
const friends=new Friends({api,user,getRoom:()=>s.net?.waitingCode||'',join:code=>connectFriend(code),
  status:()=>s.networkRunning||!!(s.game&&!s.game.finished&&['run','count','pause','board','settings','confirmExit'].includes(s.screen))?'playing':s.net?.waitingCode||s.net?.phase==='prepare'?'lobby':'online',endpoint:'https://starsshopbot27.onrender.com'});
const gyro=new GyroCamera(api,window,status=>{
  s.gyroStatus=status;
  const label=$('gyroStatus');if(label)label.textContent=gyroText(status);
  const button=root.querySelector('[data-act=gyroPermission]');if(button)button.hidden=!['permission','denied'].includes(status);
});
const gyroText=status=>({ready:'Включится в матче',unavailable:'Датчик недоступен',starting:'Подключение…',active:'Датчик подключён',permission:'Нужно разрешить доступ',denied:'Доступ к движению запрещён'})[status]||'';
s.gyroStatus=gyro.status;
function motionCommand(keys,player){
  const m=gyro.delta(cfg.gyroMode,!!keys.aim&&!player.reload&&!player.change,player.alive!==false,STEP,cfg.gyroSensitivity,cfg.gyroInvertX,cfg.gyroInvertY);
  keys.turn=(keys.turn||0)+m.turn;keys.look=(keys.look||0)+m.look;
  return keys;
}
let onlineAt=0,onlineEvents=[];
const menuMap={...ui,choose:ui.choice,gear:ui.equipment,bag:ui.equipment};
let renderer,hud=null,input=null,count=0,bank=0,last=0,lastFrame=0,frameId;
const pacer=new FramePacer();
let active=false,pendingPaint=true,lost=false,shutting=false,busy=false;
const phone= document.createElement('div');
phone.className='mobileTurn';
phone.innerHTML=icon('phone')+'<span>Поверни телефон горизонтально</span>';
document.body.append(phone);
const nextPaint=()=>new Promise(resolve=>requestAnimationFrame(resolve));
const emit=(type,extra={})=>{
  if(parent!==window&&location.origin!=='null')parent.postMessage({type,...extra},location.origin);
};
function progress(n,title){
  splash.hidden=false;$('loaderror').hidden=true;
  $('phase').textContent=title||'STRIKE ARENA';
  splash.querySelector('progress').value=n;
  emit('strike-arena-progress',{progress:n});
}
function mode(name){
  s.screen=name;document.body.dataset.mode=name;pendingPaint=true;friends.presenceChanged();
}
function stopInput(){
  gyro.stop();input?.destroy();input=null;hud=null;
}
function resolution(){
  syncInsets();
  const region=document.createElement('div');region.className='safezone';region.style.pointerEvents='none';
  root.append(region);const b=region.getBoundingClientRect();region.remove();
  const scale=Math.max(.51,Math.min(b.width/957,b.height/472,1.97));
  document.documentElement.style.setProperty('--u',scale+'px');
  if(renderer)renderer.resize();
  hud?.resize();
  if(s.screen==='layout'&&$('arrange'))placePads($('arrange'),s.draft);
  if(touch&&innerWidth<innerHeight&&active)pause();
  pendingPaint=true;
}
function switchMenu(name){
  active=false;stopInput();mode(name);
  if(!s.game||s.game.finished){
    if(name==='result')renderer.showWinner(s.game);
    else{
      if(renderer.view!=='menu')renderer.studioMode();
      if(name==='home')renderer.showGear(profile.primary,profile.skins[profile.primary]);
      if(name==='gear'||name==='bag')renderer.showGear(s.inspect,s.skin);
    }
  }
  const fn=menuMap[name];
  if(!fn)throw Error('Screen '+name);
  root.innerHTML=fn(s);
  friends.badge();
  if(name==='layout'){
    const arrange=$('arrange'),selector=$('layoutPad'),slider=root.querySelector('[data-setting="padSize"]');
    const selectPad=id=>{
      if(!ACTIONS.some(a=>a[0]===id))return;
      s.selectedPad=id;selector.value=id;
      slider.value=padScale(s.draft,id);
      slider.nextElementSibling.textContent=Math.round(Number(slider.value)*100)+'%';
      for(const node of arrange.querySelectorAll('[data-pad]')){
        const selected=node.dataset.pad===id;
        node.classList.toggle('selectedPad',selected);
        node.setAttribute('aria-pressed',String(selected));
      }
    };
    selector.addEventListener('change',()=>selectPad(selector.value));
    editLayout(arrange,s.draft,selectPad);
    selectPad(s.selectedPad||'stick');
  }
  const spin=root.querySelector('[data-spin]');
  if(spin){
    let drag=null;
    spin.onpointerdown=e=>{
      sound.unlock();spin.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,id:e.pointerId};
    };
    spin.onpointermove=e=>{
      if(drag?.id!==e.pointerId)return;
      renderer.turnHero(e.clientX-drag.x,e.clientY-drag.y);
      drag.x=e.clientX;drag.y=e.clientY;pendingPaint=true;
    };
    spin.onlostpointercapture=spin.onpointercancel=spin.onpointerup=()=>{drag=null};
  }
  if(!s.game||s.game.finished)paintMenu(.016);
}
function paintMenu(dt){
  const style=s.screen==='home'?'home':s.screen==='gear'||s.screen==='bag'?'gear':s.screen==='result'?'result':'dim';
  renderer.menu(dt,style);pendingPaint=false;
}
function pause(board=false){
  if(!active)return;
  active=false;last=0;
  switchMenu(board?'board':'pause');
}
function resume(){
  if(!s.game||s.game.finished)return;
  const g=s.game;
  g.autoFire=cfg.autoFire;
  mode(count>0?'count':'run');
  root.innerHTML=matchMarkup(touch);
  hud=new Hud(g,cfg,touch);
  input=new Input(hud.pads,cfg,()=>active&&!busy,()=>pause(),()=>pause(true),()=>sound.unlock());
  bank=0;last=0;pacer.reset();lastFrame=0;active=true;gyro.start(cfg.gyroMode);
  renderer.quality.newWindow();
  renderer.draw(g,.016,[],profile.skins[slot(g.player).id]);
  hud.draw(.016,renderer,[],count);
}
async function start(practice){
  if(busy)return;
  busy=true;active=false;stopInput();
  mode('loading');progress(15,practice?'ПОЛИГОН':'НЕОНОВЫЙ ТЕРМИНАЛ');
  sound.mix('game');sound.wait=0;
  if(api?.requestFullscreen&&!api.isFullscreen&&api.isVersionAtLeast?.('8.0')){
    try{api.requestFullscreen()}catch{}
  }
  try{
    await nextPaint();
    s.game=new Session({team:s.team,practice,profile:user.name,primary:profile.primary,difficulty:s.difficulty,
      limit:s.target,duel:!practice&&s.matchMode==='duel',autoFire:cfg.autoFire});
    progress(54,practice?'ПОЛИГОН':'НЕОНОВЫЙ ТЕРМИНАЛ');
    renderer.turn=renderer.yaw=renderer.pitch=0;
    renderer.enter(s.game);count=practice?.84:3;
    await nextPaint();progress(91,'СТАРТ');
    resume();
    splash.hidden=true;
    sound.count(false);
    if(document.hidden||touch&&innerHeight>innerWidth)pause();
  }catch(e){
    fail(e,true);
  }finally{busy=false}
}
function closeNetwork(notify=true){
  s.networkRunning=false;const net=s.net;s.net=null;
  net?.close(notify);s.replica=null;s.lobby=null;onlineEvents=[];onlineAt=0;
}
function leaveLobby(){
  closeNetwork();busy=false;splash.hidden=true;s.game=null;
  sound.mix('menu');switchMenu('choose');
}
function networkError(message,net){
  if(net!==s.net)return;
  if(s.game?.finished)return;
  closeNetwork(false);busy=false;active=false;stopInput();friends.close();s.game=null;splash.hidden=true;
  s.lobby={error:message};sound.mix('menu');switchMenu('lobby');
}
function connectFriend(code=''){
  code=String(code||'').trim().toUpperCase();
  if(code&&!ROOM.test(code)){s.lobby={error:'Неверный код комнаты. Используй приглашение друга.'};return switchMenu('lobby')}
  closeNetwork();s.game=null;s.opponent='friend';
  s.lobby={message:'Подключение к серверу…'};sound.mix('menu');switchMenu('lobby');
  const net=new DuelConnection({api,variant:s.matchMode==='duel'?'duel':'party',code,
    limit:s.target,difficulty:s.difficulty,primary:profile.primary,autoFire:cfg.autoFire,
    onEvent:(p,n)=>networkEvent(p,n),onError:(message,n)=>networkError(message,n)});
  s.net=net;
}
async function prepareNetwork(packet,net){
  if(net!==s.net)return;
  busy=true;friends.close();mode('loading');progress(20,'НЕОНОВЫЙ ТЕРМИНАЛ');
  try{
    await nextPaint();if(net!==s.net)return;
    s.matchMode=packet.mode==='duel'?'duel':'team';s.target=packet.limit;s.opponent='friend';
    if(packet.role===0)s.game=hostGame(packet,cfg);
    else {s.replica=new Replica(packet,cfg);s.game=s.replica.g}
    progress(65,'НЕОНОВЫЙ ТЕРМИНАЛ');renderer.turn=renderer.yaw=renderer.pitch=0;if(packet.role===0)renderer.quality.onlineHost();else renderer.quality.onlineGuest();renderer.enter(s.game);
    await nextPaint();if(net!==s.net)return;
    s.lobby={message:'Ждём загрузку остальных игроков…'};splash.hidden=true;
    switchMenu('lobby');busy=false;
    if(!net.ready())networkError('Связь с лобби потеряна.',net);
  }catch(e){if(net===s.net){console.error(e);networkError('Не удалось подготовить арену.',net)}}
  finally{if(net===s.net)busy=false}
}
function networkEvent(packet,net){
  if(net!==s.net)return;
  if(packet.type==='lobby'){
    s.matchMode=packet.mode==='duel'?'duel':'team';s.target=packet.limit;
    s.lobby={packet};switchMenu('lobby');
  }else if(packet.type==='match'){
    prepareNetwork(packet,net);
  }else if(packet.type==='go'){
    if(!s.game)return networkError('Арена ещё не готова.',net);
    s.networkRunning=true;onlineAt=0;onlineEvents=[];count=3;bank=0;
    sound.mix('game');sound.wait=0;resume();splash.hidden=true;sound.count(false);
    if(document.hidden||touch&&innerHeight>innerWidth)pause();
  }else if(packet.type==='snapshot'){
    if(!s.replica?.apply(packet))return;
    if(s.game.finished&&!active){s.networkRunning=false;finish()}
  }
}
function copyInvitation(){
  const link=inviteLink(s.net?.waitingCode||'');
  if(!link)return;
  const net=s.net;
  function copied(){
    if(net===s.net&&s.lobby?.packet){s.lobby.copied=true;switchMenu('lobby')}
  }
  function fallback(){
    const field=$('inviteText');if(!field)return;
    field.focus();field.select();
    try{if(document.execCommand('copy'))copied()}catch{}
  }
  if(navigator.clipboard?.writeText)navigator.clipboard.writeText(link).then(copied,fallback);
  else fallback();
}
function shareInvitation(){
  const code=s.net?.waitingCode;
  if(!ROOM.test(code||''))return;
  const url=shareLink(code);
  if(api?.openTelegramLink){try{api.openTelegramLink(url);return}catch{}}
  copyInvitation();
}
function onlineStep(dt,shown){
  const g=s.game,n=s.net;
  if(!g||!n||!s.networkRunning)return;
  n.measure();
  if(n.stale())return networkError('Связь с хозяином потеряна. Создай новую комнату.',n);
  let yaw=0,tilt=0,events=[];
  if(count>0){
    const was=Math.ceil(count);count=Math.max(0,count-dt);
    if(shown&&Math.ceil(count)!==was)sound.count(count===0);
    if(count<=0){if(shown)mode('run');bank=0}
  }else{
    bank+=dt;
    while(bank+1e-7>=STEP&&!g.finished){
      const keys=shown&&input?motionCommand(input.next(g.player),g.player):{};
      yaw+=keys.turn||0;tilt+=keys.look||0;
      if(n.role===0){
        g.autoFire=shown&&cfg.autoFire;
        const remote=n.remote.map(r=>r?.consume()||{});
        g.step(keys,remote);
      }else{
        const seq=n.input({...keys,autoFire:shown&&cfg.autoFire});
        if(seq!==null)s.replica.predict(seq,keys);
      }
      bank-=STEP;
    }
  }
  if(n.role===0){
    events=g.takeEvents();onlineEvents.push(...events);onlineAt+=dt;
  }else events=s.replica.takeEvents();
  // Publish local feedback first: a host action must never wait for a
  // snapshot to be serialized or handed to the network transport.
  if(shown)sound.process(events,g);
  if(shown&&!g.finished){
    const paint=()=>{renderer.draw(g,dt,events,profile.skins[slot(g.player).id],yaw,tilt);hud.draw(dt,renderer,events,count,n)};
    if(n.role>0)s.replica.present(dt,paint);else paint();
  }
  if(n.role===0){
    if(onlineAt>=.05||g.finished){
      if(n.state(g,onlineEvents)){onlineEvents=[];onlineAt=0}
      else if(g.finished||onlineAt>=2)return networkError('Связь с игровой комнатой потеряна.',n);
    }
    if(onlineEvents.length>64)onlineEvents.splice(0,onlineEvents.length-64);
  }
  if(g.finished){s.networkRunning=false;finish();return}
}
function finish(){
  if(!s.game)return;
  const g=s.game;
  g.finish();s.networkRunning=false;s.award=applyResult(storage,g);
  active=false;stopInput();
  sound.mix('menu');switchMenu('result');
}
function home(){
  closeNetwork();friends.close();active=false;stopInput();s.game=null;
  renderer.turn=renderer.pitch=renderer.yaw=0;
  sound.mix('menu');switchMenu('home');
}
function commitSettings(refresh=false){
  storage.save();sound.mix();
  if(refresh){renderer.quality.reset(cfg.quality);renderer.resize()}
}
function act(action,key,node){
  if(busy||lost)return;
  const n=Number(key),current=s.screen;
  sound.unlock();sound.click();
  if(cfg.gyroMode!=='off'&&['start','practice','resume','launchFriend','replay'].includes(action))gyro.prepare();
  switch(action){
    case 'home':case 'abandon':return home();
    case 'prev':case 'next':case 'gear-id':
      profile.primary=action==='gear-id'?n:(profile.primary+(action==='prev'?3:1))%4;
      renderer.turn=renderer.pitch=renderer.yaw=0;
      storage.save();return switchMenu('home');
    case 'gear':case 'bag':case 'loadout':
      if(current!=='gear'&&current!=='bag'){
        s.gearBack=action==='loadout'?'choose':'home';
        s.inspect=profile.primary;
      }
      s.skin=profile.skins[s.inspect];
      return switchMenu(action==='loadout'?'gear':action);
    case 'inspect':
      s.inspect=n;s.skin=profile.skins[n];renderer.turn=renderer.yaw=renderer.pitch=0;return switchMenu(current);
    case 'skin':s.skin=n;return switchMenu('bag');
    case 'equip':
      if(current==='bag'){
        if(COATS[s.skin].level>level(profile))return;
        profile.skins[s.inspect]=s.skin;
      }else profile.primary=s.inspect;
      storage.save();return switchMenu(current);
    case 'profile':case 'choose':case 'confirmExit':return switchMenu(action);
    case 'friends':friends.open();return;
    case 'matchMode':
      s.matchMode=key==='duel'?'duel':'team';s.target=s.matchMode==='duel'?10:25;return switchMenu('choose');
    case 'opponent':s.opponent=key==='friend'?'friend':'bot';return switchMenu('choose');
    case 'createFriend':return connectFriend();
    case 'joinFriend': {const field=$('joinRoom'),code=field?.value.trim();if(!code){field?.focus();return}return connectFriend(code)}
    case 'cancelFriend':return leaveLobby();
    case 'launchFriend':s.net?.launch();return;
    case 'copyInvite':return copyInvitation();
    case 'shareInvite':return shareInvitation();
    case 'side':s.team=n;return switchMenu('choose');
    case 'difficulty':s.difficulty=n;return switchMenu('choose');
    case 'limit':s.target=n;return switchMenu('choose');
    case 'replay':if(s.game?.online)return connectFriend();return start(!!s.game?.practice);
    case 'start':case 'practice':return start(action==='practice');
    case 'pause':return active?pause():switchMenu('pause');
    case 'resume':return resume();
    case 'board':return active?pause(true):switchMenu('board');
    case 'endRange':return finish();
    case 'settings':
      if(current!=='layout')s.settingsBack=current==='pause'?'pause':'home';
      return switchMenu('settings');
    case 'layout':
      s.draft=JSON.parse(JSON.stringify(cfg));s.selectedPad='stick';return switchMenu('layout');
    case 'applyLayout':
      Object.assign(cfg,s.draft);commitSettings();return switchMenu('settings');
    case 'cancelLayout':return switchMenu('settings');
    case 'resetLayout':
      Object.assign(s.draft,{positions:{},sizes:{},scale:DEFAULTS.scale,opacity:DEFAULTS.opacity});return switchMenu('layout');
    case 'pref':s.pref=n;return switchMenu('settings');
    case 'quality':cfg.quality=key;commitSettings(true);return switchMenu('settings');
    case 'fps':
      if(n!==120||s.fast)cfg.fps=n;
      commitSettings();return switchMenu('settings');
    case 'gyroMode':
      if(!['off','ads','always'].includes(key))return;
      cfg.gyroMode=key;commitSettings();if(key!=='off')gyro.prepare(true);return switchMenu('settings');
    case 'gyroPermission':gyro.prepare(true);return;
    case 'toggle':
      cfg[key]=!cfg[key];
      node.setAttribute('aria-pressed',String(cfg[key]));
      if(key==='vibration'&&cfg[key])sound.buzz(12);
      commitSettings();return;
  }
}
function back(){
  if(friends.visible){friends.close();return}
  if(busy)return;
  if(s.screen==='lobby')return leaveLobby();
  if(active)return pause();
  if(s.screen==='pause'||s.screen==='board')return resume();
  if(s.screen==='confirmExit')return switchMenu('pause');
  if(s.screen==='layout')return switchMenu('settings');
  if(s.screen==='settings')return switchMenu(s.settingsBack);
  if(s.screen==='gear'||s.screen==='bag')return switchMenu(s.gearBack);
  if(s.screen==='home'){emit('strike-arena-close');return}
  if(!s.game||s.game.finished)home();
}
function step(dt){
  if(s.networkRunning)return onlineStep(dt,true);
  const g=s.game;let yaw=0,tilt=0;
  if(count>0){
    const old=Math.ceil(count);count=Math.max(0,count-dt);
    if(Math.ceil(count)!==old)sound.count(count===0);
    if(count<=0){mode('run');bank=0}
  }else{
    bank+=dt;
    while(bank+1e-7>=STEP&&!g.finished){
      const keys=motionCommand(input.next(g.player),g.player);
      yaw+=keys.turn;tilt+=keys.look;
      g.step(keys);
      bank-=STEP;
    }
  }
  const events=g.takeEvents();
  sound.process(events,g);
  if(g.finished){finish();return}
  renderer.draw(g,dt,events,profile.skins[slot(g.player).id],yaw,tilt);
  hud.draw(dt,renderer,events,count);
}
let fastFrames=0;
function tick(now){
  frameId=requestAnimationFrame(tick);
  if(document.hidden||lost||shutting||busy)return;
  const gap=lastFrame?now-lastFrame:16.667;
  lastFrame=now;
  // Expose the 120 option only after sustained high-refresh callbacks.
  if(!s.fast){
    fastFrames=gap>0&&gap<10.5?fastFrames+1:Math.max(0,fastFrames-3);
    if(fastFrames>=42)s.fast=true;
  }
  const cap=active?Math.min(cfg.fps,s.fast?120:60):30;
  if(!pacer.paint(now,cap,pendingPaint))return;
  const elapsed=last?Math.max(.001,(now-last)*.001):.01667;
  last=now;const dt=Math.min(.25,elapsed);
  try{
    if(active){
      pendingPaint=false;
      if(!count&&renderer.quality.observe(elapsed,cap))renderer.resize();
      step(dt);
    }else if(s.networkRunning){onlineStep(dt,false);if(pendingPaint&&s.game&&!s.game.finished){renderer.draw(s.game,0,[],profile.skins[slot(s.game.player).id]);pendingPaint=false}}
    else if(renderer.view==='menu'&&(pendingPaint||['home','gear','bag','result'].includes(s.screen)))paintMenu(dt);
    else if(pendingPaint&&s.game&&!s.game.finished){
      renderer.draw(s.game,0,[],profile.skins[slot(s.game.player).id]);pendingPaint=false;
    }
  }catch(e){fail(e,!!s.game)}
}
function fail(e,canReturn){
  console.error(e);busy=false;active=false;mode('error');stopInput();
  cancelAnimationFrame(frameId);
  window.startError('Не удалось загрузить арену');
  if(canReturn){
    $('leave').textContent='В меню';$('leave').onclick=()=>{
      splash.hidden=true;home();frameId=requestAnimationFrame(tick);
    };
  }
}
function sleep(){
  if(active)pause();
  sound.suspend();last=lastFrame=0;pacer.reset();input?.reset();
}
function wire(){
  // A fling or a joystick drag can suppress the following synthesized click.
  // Track taps independently, keep scroll gestures and ignore the duplicate
  // click only for the just-completed touch. Keyboard activation stays native.
  const taps=new Map();
  let lastTouch=null;
  const trigger=b=>{if(b?.isConnected&&!b.disabled)act(b.dataset.act,b.dataset.key,b)};
  root.addEventListener('pointerdown',e=>{
    if(e.pointerType!=='touch'){lastTouch=null;return}
    const b=e.target.closest('[data-act]');
    if(b&&!b.disabled)taps.set(e.pointerId,{b,x:e.clientX,y:e.clientY});
  });
  root.addEventListener('pointermove',e=>{
    const t=taps.get(e.pointerId);
    if(t&&Math.hypot(t.x-e.clientX,t.y-e.clientY)>13)t.moved=true;
  });
  root.addEventListener('pointercancel',e=>taps.delete(e.pointerId));
  window.addEventListener('blur',()=>taps.clear());
  root.addEventListener('pointerup',e=>{
    const t=taps.get(e.pointerId);if(!t)return;
    taps.delete(e.pointerId);e.preventDefault();
    lastTouch={at:performance.now(),x:e.clientX,y:e.clientY};
    if(t.moved||Math.hypot(t.x-e.clientX,t.y-e.clientY)>13)return;
    const under=document.elementFromPoint(e.clientX,e.clientY);
    if(under?.closest('[data-act]')===t.b)trigger(t.b);
    // WebKit may follow a touch with a mouse-labelled compatibility
    // click on a replacement node, even after an expensive scene paint.
    lastTouch.at=performance.now();
  });
  root.addEventListener('click',e=>{
    const b=e.target.closest('[data-act]');if(!b)return;
    e.preventDefault();
    if(e.detail&&lastTouch&&performance.now()-lastTouch.at<900&&
        Math.hypot(lastTouch.x-e.clientX,lastTouch.y-e.clientY)<18)return;
    trigger(b);
  });
  root.addEventListener('input',e=>{
    const key=e.target.dataset.setting;if(!key)return;
    const val=parseFloat(e.target.value);
    e.target.nextElementSibling.textContent=Math.round(val*100)+'%';
    if(s.screen==='layout'){
      if(key==='padSize')s.draft.sizes[s.selectedPad]=val;
      else s.draft[key]=val;
      placePads($('arrange'),s.draft);
    }
    else{cfg[key]=val;commitSettings()}
  });
  document.addEventListener('keydown',e=>{
    if(!active&&e.code==='Escape'&&!e.repeat){e.preventDefault();back()}
    if(!active&&e.code==='Tab'&&s.screen==='board'){e.preventDefault();resume()}
  });
  window.addEventListener('blur',sleep);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)sleep();else{last=lastFrame=0;pacer.reset();resolution()}});
  window.addEventListener('pagehide',sleep);window.addEventListener('pageshow',resolution);
  window.addEventListener('resize',resolution);window.visualViewport?.addEventListener('resize',resolution);
  document.addEventListener('gesturestart',e=>e.preventDefault(),{passive:false});
  for(const k of ['safeAreaChanged','contentSafeAreaChanged','fullscreenChanged','viewportChanged'])api?.onEvent?.(k,resolution);
  api?.onEvent?.('deactivated',sleep);
  if(api&&api===window.Telegram?.WebApp){
    api.ready?.();api.expand?.();api.disableVerticalSwipes?.();api.BackButton?.onClick?.(back);
  }
  $('world').addEventListener('webglcontextlost',e=>{
    e.preventDefault();sleep();lost=true;
    window.startError('Связь с графикой потеряна');
  });
  $('world').addEventListener('webglcontextrestored',()=>{
    lost=false;splash.hidden=true;resolution();pendingPaint=true;
  });
}
async function boot(){
  try{
    friends.start();progress(4);resolution();
    await nextPaint();
    await Promise.all([document.fonts.load('900 26px Cond','Терминал 07'),document.fonts.load('700 16px UI','Профиль XP')]);
    renderer=s.renderer=new Renderer($('world'));renderer.quality.reset(cfg.quality);
    await renderer.load(v=>progress(v));
    progress(65);await nextPaint();
    renderer.picture('map');progress(90);
    wire();resolution();home();await nextPaint();
    splash.hidden=true;emit('strike-arena-ready');performance.mark('strike-menu');
    frameId=requestAnimationFrame(tick);
    const invited=new URLSearchParams(location.search).get('sa_room')?.toUpperCase();
    if(ROOM.test(invited||''))connectFriend(invited);
  }catch(e){fail(e,false)}
}
boot();
// Same-origin Mini App wrapper owns Telegram's native BackButton.
if(parent!==window){
  window.strikeArenaHostBack=back;
  window.strikeArenaDispose=()=>{
    shutting=true;active=false;cancelAnimationFrame(frameId);stopInput();sound.suspend();closeNetwork();friends.dispose();
    for(const k of ['safeAreaChanged','contentSafeAreaChanged','fullscreenChanged','viewportChanged'])api?.offEvent?.(k,resolution);
    api?.offEvent?.('deactivated',sleep);
  };
}
if(__PROBE__)window.inspection={s,sound,step,get input(){return input},get hud(){return hud},get active(){return active},get count(){return count},renderer:()=>renderer};
