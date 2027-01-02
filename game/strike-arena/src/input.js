import {clamp} from './arena.js';
import {icon} from './symbols.js';
import {padScale} from './profile.js';
// Thumb-friendly layout: movement on the lower left, independent left fire,
 // right fire and ADS above jump/crouch, utility actions at the lower edge.
export const ACTIONS=[
  ['stick','',.135,.755,154,'Движение'],
  ['leftfire','fire',.205,.365,67,'Огонь слева'],
  ['fire','fire',.884,.495,86,'Огонь справа'],
  ['aim','target',.923,.273,56,'Прицел'],
  ['jump','jump',.946,.714,61,'Прыжок'],
  ['duck','duck',.839,.835,59,'Приседание'],
  ['reload','load',.724,.852,58,'Перезарядка'],
  ['swap','swap',.625,.773,56,'Сменить бластер']
];
export function controlsMarkup(){
  return ACTIONS.map(([key,svg,x,y,s,label])=>'<button aria-label="'+label+'" class="action '+key+'" data-pad="'+key+'">'+(svg?icon(svg):'<i></i><b></b>')+'</button>').join('');
}
export function placePads(root,cfg,editing=root.id==='arrange'){
  const w=root.clientWidth,h=root.clientHeight;
  const unit=Math.min(w/930,h/446,1.48);
  for(const [id,_,x,y,size] of ACTIONS){
    const b=root.querySelector('[data-pad="'+id+'"]');
    const d=Math.max(size>=140?84:38,Math.min(unit*size*padScale(cfg,id),h*.49));
    const pos=cfg.positions[id]||[x,y];
    b.hidden=!editing&&id==='leftfire'&&cfg.leftFire===false;
    const l=clamp((Number.isFinite(+pos[0])?+pos[0]:x)*w,d*.5+3,w-d*.5-3),t=clamp((Number.isFinite(+pos[1])?+pos[1]:y)*h,d*.5+3,h-d*.5-3);
    Object.assign(b.style,{width:d+'px',height:d+'px',left:l+'px',top:t+'px',opacity:cfg.opacity});
  }
}
export function editLayout(root,cfg,onSelect=()=>{}){
  let node=null,pointer=-1,shift={};
  root.onpointerdown=e=>{
    const b=e.target.closest('[data-pad]');if(!b||node)return;
    pointer=e.pointerId;node=b;onSelect(b.dataset.pad);
    try{node.setPointerCapture(pointer)}catch{}
    const r=node.getBoundingClientRect();shift={x:r.left+r.width*.5-e.clientX,y:r.top+r.height*.5-e.clientY};
    node.classList.add('held');e.preventDefault();
  };
  root.onpointermove=e=>{
    if(!node||e.pointerId!==pointer)return;
    const r=root.getBoundingClientRect();
    cfg.positions[node.dataset.pad]=[(e.clientX+shift.x-r.x)/r.width,(e.clientY+shift.y-r.y)/r.height];placePads(root,cfg);
  };
  root.onpointerup=root.onpointercancel=root.onlostpointercapture=e=>{
    if(e.pointerId!==pointer)return;
    node?.classList.remove('held');node=null;pointer=-1;
  };
  root.onclick=e=>{const b=e.target.closest('[data-pad]');if(b)onSelect(b.dataset.pad)};
  root.onfocusin=e=>{const b=e.target.closest('[data-pad]');if(b)onSelect(b.dataset.pad)};
  placePads(root,cfg);
}
export class Input{
  constructor(root,config,isRunning,onPause,onBoard,onEnable){
    this.cfg=config;this.isRunning=isRunning;this.root=root;
    this.refs=new Map();this.keys=new Set();this.shots={};
    this.pointers=new Map();this.reset();
    this.listening=new AbortController();
    const opts={signal:this.listening.signal};
    root.addEventListener('contextmenu',e=>e.preventDefault(),opts);
    root.addEventListener('pointerdown',e=>{
      if(!isRunning()||e.target.closest('[data-act]'))return;
      e.preventDefault();onEnable();
      let tag=e.target.closest('[data-pad]')?.dataset.pad||'look';
      if(e.pointerType==='mouse'){
        if(e.button===0){
          this.lock();
          this.keys.add('Mouse0');this.shots.fire=true;
        }
        if(e.button===2)this.keys.add('Mouse2');
        this.drag=true;
        this.mouseX=e.clientX;this.mouseY=e.clientY;
        try{root.setPointerCapture(e.pointerId)}catch{}
        return;
      }
      // Only a joystick or a look contact needs layout measurements.
      // Other buttons must not force a synchronous layout on pointer down.
      let box;
      if(tag==='look'||tag==='stick'){
        box=root.getBoundingClientRect();
        const stick=root.querySelector('[data-pad="stick"]'),sr=stick.getBoundingClientRect();
        const nearStick=Math.hypot(e.clientX-(sr.x+sr.width/2),e.clientY-(sr.y+sr.height/2))<=sr.width*.67;
        if(tag==='look'&&!this.down('stick')&&(this.cfg.floatingStick?
          e.clientX<box.x+box.width*.36&&e.clientY>box.y+box.height*.4:nearStick))tag='stick';
      }
      if(tag==='stick'&&this.down('stick'))return;
      const node=root.querySelector('[data-pad="'+tag+'"]');
      node?.classList.add('held');
      const rec={tag,node,x:e.clientX,y:e.clientY};
      if(tag==='stick'){
        const a=node.getBoundingClientRect(),d=a.width;
        rec.r=d*.37;rec.cx=a.x+d/2;rec.cy=a.y+d/2;
        if(this.cfg.floatingStick&&!e.target.closest('.stick')){
          rec.cx=clamp(e.clientX,box.x+d*.5,box.right-d*.5);rec.cy=clamp(e.clientY,box.y+d*.5,box.bottom-d*.5);
          node.style.left=rec.cx-box.x+'px';node.style.top=rec.cy-box.y+'px';
        }
        this.analog(rec,e);
      }else if(tag==='duck')this.toggleDuck=!this.toggleDuck;
      else if(tag==='leftfire')this.shots.fire=true;
      else if(tag!=='look'&&tag!=='aim')this.shots[tag]=true;
      this.pointers.set(e.pointerId,rec);
      try{root.setPointerCapture(e.pointerId)}catch{}
    },opts);
    window.addEventListener('pointermove',e=>{
      if(!isRunning())return;
      if(e.pointerType==='mouse'){
        // Some engines emit a screen-sized cursor warp on lock. WebKit
        // can expose zero movementX/Y while an unlocked pointer is captured.
        const locked=document.pointerLockElement===root;
        if(!locked&&!this.drag)return;
        const dx=locked?e.movementX:e.clientX-this.mouseX;
        const dy=locked?e.movementY:e.clientY-this.mouseY;
        this.mouseX=e.clientX;this.mouseY=e.clientY;
        if(Number.isFinite(dx+dy)&&Math.abs(dx)<Math.max(220,root.clientWidth*.42)&&
            Math.abs(dy)<Math.max(160,root.clientHeight*.42))this.rotate(dx,dy,false);
        return;
      }
      const rec=this.pointers.get(e.pointerId);if(!rec)return;
      if(rec.tag==='stick')this.analog(rec,e);
      // One contact owns camera movement at a time, so holding a second
      // fire button cannot double the turn. A fire-button drag aims only
      // when no independent camera swipe is active.
      if(this.cameraOwner()===rec)this.rotate(e.clientX-rec.x,e.clientY-rec.y,true);
      rec.x=e.clientX;rec.y=e.clientY;
    },opts);
    const up=e=>{
      if(e.pointerType==='mouse'){
        if(e.buttons===0||e.type==='pointercancel'){this.keys.delete('Mouse0');this.keys.delete('Mouse2');this.drag=false}
        else this.keys.delete('Mouse'+e.button);
        this.releaseAimIfUp();
        return;
      }
      const rec=this.pointers.get(e.pointerId);if(!rec)return;
      this.pointers.delete(e.pointerId);
      if(rec.tag==='aim')this.releaseAimIfUp();
      if(!this.down(rec.tag))rec.node?.classList.remove('held');
      if(rec.tag==='stick'){
        this.jx=this.jz=0;rec.node?.style.setProperty('--sx','0px');rec.node?.style.setProperty('--sy','0px');
        placePads(root,config);
      }
    };
    for(const ev of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(ev,up,opts);
    // Pointer events only send one down/up pair for a chord of mouse buttons.
    const mouseButtons=e=>{
      if(!isRunning()||(!this.drag&&document.pointerLockElement!==root))return;
      if(e.buttons&1){
        if(!this.keys.has('Mouse0'))this.shots.fire=true;
        this.keys.add('Mouse0');
      }else this.keys.delete('Mouse0');
      if(e.buttons&2)this.keys.add('Mouse2');else this.keys.delete('Mouse2');
      this.releaseAimIfUp();
    };
    window.addEventListener('mousedown',mouseButtons,opts);
    window.addEventListener('mouseup',mouseButtons,opts);
    window.addEventListener('keydown',e=>{
      if(e.defaultPrevented||!isRunning())return;
      const c=e.code;
      if(!['KeyW','KeyA','KeyS','KeyD','Space','ShiftLeft','ShiftRight','ControlRight','ControlLeft','KeyC','KeyR','KeyQ','KeyF','KeyE','KeyP','Digit1','Digit2','Escape','Tab','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter'].includes(c))return;
      e.preventDefault();if(e.repeat)return;
      if(c==='Escape'||c==='KeyP'){onPause();return}
      if(c==='Tab'){onBoard();return}
      if(c==='KeyQ'||c==='KeyE')this.shots.swap=true;
      if(c==='Digit1'||c==='Digit2')this.shots.index=Number(c.slice(-1))-1;
      if(c==='Space'){this.shots.jump=true;this.toggleDuck=false}
      if(c==='KeyR')this.shots.reload=true;
      if(c==='Enter')this.shots.fire=true;
      this.keys.add(c);
    },opts);
    window.addEventListener('keyup',e=>{this.keys.delete(e.code);this.releaseAimIfUp()},opts);
    root.addEventListener('wheel',e=>{
      if(!isRunning())return;e.preventDefault();if(Math.abs(e.deltaY)>3)this.shots.swap=true;
    },{...opts,passive:false});
    document.addEventListener('pointerlockchange',()=>{
      if(document.pointerLockElement===root)this.locked=true;
      else if(this.locked){
        this.locked=false;
        if(isRunning())onPause();
      }
    },opts);
  }
  down(key){for(const rec of this.pointers.values())if(rec.tag===key)return true;return false}
  releaseAimIfUp(){if(!this.keys.has('Mouse2')&&!this.keys.has('KeyF')&&!this.down('aim'))this.aimBlocked=false}
  cameraOwner(){
    const contacts=[...this.pointers.values()];
    return contacts.find(r=>r.tag==='look')||contacts.find(r=>r.tag==='fire'||r.tag==='aim');
  }
  lock(){
    if(!this.root.requestPointerLock||document.pointerLockElement)return;
    try{this.root.requestPointerLock()?.catch(()=>{})}catch{}
  }
  rotate(x,y,touch){
    const factor=touch?2.72/Math.max(this.root.clientWidth*.74,400):.00236;
    this.rx+=x*factor;this.ry-=y*factor*(touch?.86:1);
  }
  analog(rec,e){
    const dx=(e.clientX-rec.cx)/rec.r,dz=(rec.cy-e.clientY)/rec.r;
    const length=Math.hypot(dx,dz);
    // Small motions inside the centre dead zone do not make the avatar creep.
    const force=length>.10?Math.min(1,(length-.10)/.90):0;
    this.jx=length?dx/length*force:0;this.jz=length?dz/length*force:0;
    rec.node.style.setProperty('--sx',this.jx*rec.r+'px');
    rec.node.style.setProperty('--sy',-this.jz*rec.r+'px');
  }
  reset(){
    this.rx=this.ry=this.jx=this.jz=0;this.toggleDuck=false;this.aimBlocked=false;this.drag=false;
    this.shots={};this.keys.clear();this.pointers.clear();
    for(const b of this.root.querySelectorAll('[data-pad]')){
      b.classList.remove('held','latched');b.style.removeProperty('--sx');b.style.removeProperty('--sy');
    }
    if(this.root.clientWidth)placePads(this.root,this.cfg);
    this.locked=false;
    if(document.pointerLockElement===this.root)document.exitPointerLock?.();
  }
  next(p){
    const held=k=>this.keys.has(k),tap=this.shots;
    const x=Number(held('KeyD'))-Number(held('KeyA'))+this.jx;
    const z=Number(held('KeyW'))-Number(held('KeyS'))+this.jz;
    // Touch ADS is momentary, just like holding the mouse/key. A real
    // reload, weapon change or respawn requires releasing the control
    // before ADS can engage again, even if a finger stays on the button.
    const aimHeld=held('Mouse2')||held('KeyF')||this.down('aim');
    const aimBusy=p.reload>0||p.change>0||p.alive===false;
    if(aimBusy)this.aimBlocked=aimHeld;
    else if(!aimHeld)this.aimBlocked=false;
    const aim=!aimBusy&&aimHeld&&!this.aimBlocked;
    if(tap.jump)this.toggleDuck=false;
    const duck=this.toggleDuck||held('KeyC')||held('ControlLeft')||held('ControlRight');
    // Blend independent look/ADS multipliers through the existing aim transition.
    // Defaults reproduce the old aiming slowdown; mobile and mouse share it.
    const aimMix=clamp(p.aim,0,1),sense=this.cfg.sensitivity*(1-aimMix)+this.cfg.aimSensitivity*aimMix;
    const o={x,z,aim,duck,turn:this.rx*sense+.038*(held('ArrowRight')-held('ArrowLeft')),
      look:this.ry*sense+.028*(held('ArrowUp')-held('ArrowDown')),
      fire:this.down('fire')||this.down('leftfire')||held('Mouse0')||held('Enter')||!!tap.fire,firePressed:!!tap.fire,swap:!!tap.swap||(tap.index!=null&&tap.index!==p.active),
      jump:!!tap.jump,reload:!!tap.reload};
    this.rx=this.ry=0;this.shots={};return o;
  }
  destroy(){this.reset();this.listening.abort()}
}
