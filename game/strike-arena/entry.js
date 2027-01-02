// Isolated fourth-game entry. No game renderer is loaded until the card is opened.
(()=>{
  'use strict';
  const library=document.getElementById('gameLibrary'),template=library?.querySelector('.block-world-card');
  if(!template||document.getElementById('strikeArenaCard'))return;
  const base=new URL('.',document.currentScript.src);
  const card=template.cloneNode(true);
  card.id='strikeArenaCard';card.removeAttribute('onclick');card.classList.remove('block-world-card');
  card.style.cssText='padding:0;overflow:hidden;cursor:pointer;scroll-margin-bottom:calc(90px + env(safe-area-inset-bottom,0px))';
  const image=card.querySelector('.game-library-art img');
  image.src=new URL('cover-v3.webp',base).href;image.alt='';image.loading='lazy';image.decoding='async';
  card.querySelector('strong').textContent='STRIKE ARENA';
  const uz=()=>document.documentElement.lang==='uz';
  function translate(){
    const label=uz()?'Jamoaviy 3D jang · 5×5 / 1×1':'3D-бой · 5×5 / 1×1';
    const small=card.querySelector('small'),action=card.querySelector('.amber-play-action');
    if(small.textContent!==label)small.textContent=label;
    const play=uz()?'O‘ynash':'Играть';
    if(action.lastChild.textContent!==play)action.lastChild.textContent=play;
    card.setAttribute('aria-label',uz()?'STRIKE ARENA o‘ynash':'Играть в STRIKE ARENA');
  }
  translate();library.append(card);
  new MutationObserver(translate).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  const api=window.Telegram?.WebApp,viewport=document.querySelector('meta[name="viewport"]');
  const events=['safeAreaChanged','contentSafeAreaChanged','fullscreenChanged','viewportChanged'];
  let frame=null,ready=false,oldOverflow='',oldViewport='',oldBack=false,oldSwipes=false,colors=[],fallback=null;
  function sync(){
    if(!frame)return;
    const w=Math.max(1,Math.round(innerWidth)),h=Math.max(1,Math.round(innerHeight));
    frame.style.width=w+'px';frame.style.height=h+'px';
  }
  function restore(){
    if(!frame)return;
    const old=frame;frame=null;ready=false;
    try{old.contentWindow?.strikeArenaDispose?.()}catch{}
    old.remove();fallback?.remove();fallback=null;
    document.documentElement.classList.remove('strike-arena-open');
    document.body.style.overflow=oldOverflow;
    if(viewport)viewport.content=oldViewport;
    window.removeEventListener('resize',sync);
    window.removeEventListener('orientationchange',sync);
    window.visualViewport?.removeEventListener('resize',sync);
    for(const e of events)api?.offEvent?.(e,sync);
    try{api?.BackButton?.offClick?.(back);if(!oldBack)api?.BackButton?.hide?.();if(oldSwipes)api?.enableVerticalSwipes?.()}catch{}
    for(const [method,color] of colors){if(color)try{api?.[method]?.(color)}catch{}}
    card.focus({preventScroll:true});
  }
  function back(){
    if(!frame)return;
    try{if(ready&&typeof frame.contentWindow?.strikeArenaHostBack==='function'){frame.contentWindow.strikeArenaHostBack();return}}catch{}
    restore();
  }
  function openGame(trusted,room=''){
    if(frame||document.getElementById('nightRunFrame'))return;
    ready=false;oldOverflow=document.body.style.overflow;oldViewport=viewport?.content||'';
    oldBack=!!api?.BackButton?.isVisible;oldSwipes=!!api?.isVerticalSwipesEnabled;
    colors=[['setHeaderColor',api?.headerColor],['setBackgroundColor',api?.backgroundColor],['setBottomBarColor',api?.bottomBarColor]];
    if(viewport)viewport.content='width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover';
    const styleId='strikeArenaHostStyle';
    if(!document.getElementById(styleId)){
      const style=document.createElement('style');style.id=styleId;
      style.textContent='html.strike-arena-open,html.strike-arena-open body{background:#090f17!important;overflow:hidden!important;overscroll-behavior:none!important}html.strike-arena-open body>.app,html.strike-arena-open body>.bottom-nav{visibility:hidden!important}html.strike-arena-open body::before,html.strike-arena-open body::after{visibility:hidden!important}';document.head.append(style);
    }
    document.documentElement.classList.add('strike-arena-open');document.body.style.overflow='hidden';
    frame=document.createElement('iframe');frame.id='strikeArenaFrame';frame.title='STRIKE ARENA';frame.allow='fullscreen; autoplay; gyroscope; accelerometer';const link=new URL('dist/Strike-Arena.html?v=11tg',base);if(/^SA[0-9A-F]{24}$/.test(room))link.searchParams.set('sa_room',room);frame.src=link.href;
    frame.style.cssText='display:block!important;position:fixed!important;inset:0 auto auto 0!important;width:100vw;height:100dvh;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;transform:none!important;z-index:2147483646;background:#090f17;box-sizing:border-box';
    frame.onload=()=>{sync();try{frame?.contentWindow?.focus()}catch{}};
    document.body.appendChild(frame);sync();
    for(const e of events)api?.onEvent?.(e,sync);
    window.addEventListener('resize',sync);window.addEventListener('orientationchange',sync);window.visualViewport?.addEventListener('resize',sync);
    for(const [method] of colors)try{api?.[method]?.('#090f17')}catch{}
    try{
      if(trusted&&typeof requestStarsFullscreen==='function')requestStarsFullscreen(true);
      api?.BackButton?.onClick?.(back);api?.BackButton?.show?.();if(oldSwipes)api?.disableVerticalSwipes?.();
    }catch{}
    if(!api?.BackButton?.onClick||(!api.initData&&(!api.platform||api.platform==='unknown'))){
      fallback=document.createElement('button');fallback.type='button';fallback.id='strikeArenaFallbackBack';fallback.setAttribute('aria-label','Назад');fallback.textContent='‹';fallback.style.cssText='position:fixed;top:calc(4px + env(safe-area-inset-top,0px));left:calc(4px + env(safe-area-inset-left,0px));z-index:2147483647;border:1px solid #697584cc;border-radius:9px;background:#090f17d9;color:#fff;font:700 26px system-ui;width:36px;height:36px;line-height:30px';fallback.onclick=back;document.body.append(fallback);
    }
  }
  window.addEventListener('message',ev=>{
    if(!frame||ev.origin!==location.origin||ev.source!==frame.contentWindow)return;
    if(ev.data?.type==='strike-arena-ready')ready=true;
    if(ev.data?.type==='strike-arena-close')restore();
  });
  card.addEventListener('click',e=>openGame(e.isTrusted));
  const params=new URLSearchParams(location.search);
  const start=String(api?.initDataUnsafe?.start_param||'');
  const room=(params.get('sa_room')||(/^sa_(SA[0-9A-F]{24})$/i.exec(start)?.[1])||'').toUpperCase();
  if(/^SA[0-9A-F]{24}$/.test(room)){
    try{if(typeof showPage==='function')showPage('game')}catch{}
    openGame(false,room);
    try{const clean=new URL(location.href);clean.searchParams.delete('sa_room');history.replaceState(history.state,'',clean.href)}catch{}
  }
  window.addEventListener('pagehide',restore);
})();
