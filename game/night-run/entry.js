// The third library card owns its iframe only while the game is open.
(()=>{
  'use strict';
  const lib=document.getElementById('gameLibrary');
  const template=lib?.querySelector('.block-world-card');
  if(!template||lib.querySelector('#nightRunCard'))return;
  const base=new URL('.',document.currentScript.src);
  const card=template.cloneNode(true);
  card.id='nightRunCard';card.removeAttribute('onclick');
  card.classList.remove('block-world-card');
  Object.assign(card.style,{padding:'0',overflow:'hidden',cursor:'pointer',scrollMarginBottom:'calc(90px + env(safe-area-inset-bottom,0px))'});
  const art=card.querySelector('.game-library-art'),img=art.querySelector('img');
  img.src=new URL('cover.webp',base).href;img.alt='';img.loading='lazy';img.decoding='async';
  const mark=document.createElement('span');
  mark.style.cssText='position:absolute;inset:0;display:block;background:linear-gradient(110deg,#040a21b5,transparent 60%)';
  const logo=document.createElement('img');
  logo.alt='';logo.src=new URL('mark.svg',base).href;
  logo.style.cssText='inset:12% auto auto 6%;width:40%;height:auto;filter:drop-shadow(0 3px 1px #080b1a)';
  mark.append(logo);art.append(mark);
  card.querySelector('strong').textContent='Night Run';
  const uz=()=>document.documentElement.lang==='uz';
  function translate(){
    const label=uz()?'O‘ynash':'Играть';
    card.querySelector('small').textContent=uz()?'Tungi poyga':'Ночная гонка';
    card.setAttribute('aria-label',uz()?'Night Run o‘ynash':'Играть в Night Run');
    card.querySelector('.amber-play-action').lastChild.textContent=label;
    const title=lib.querySelector('.amber-games-hero p'),info=lib.querySelector('#amberGameInfo p');
    if(title)title.textContent=uz()?'Sarguzasht, qurilish yoki tungi poyga':'Приключения, стройка или ночная гонка';
    if(info)info.textContent=uz()?'O‘yinni tanlab «O‘ynash» tugmasini bosing. O‘yin shu yerda ochiladi.':'Выбери игру и нажми «Играть». Она откроется прямо в магазине.';
  }
  translate();template.after(card);
  new MutationObserver(translate).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  const api=window.Telegram?.WebApp;
  const events=['safeAreaChanged','contentSafeAreaChanged','fullscreenChanged','viewportChanged'];
  let frame,closingFrame,oldOverflow,hadBack,swipes,nativeColors,oldViewport,loader,loadTimer,loadPoll;
  const viewport=document.querySelector('meta[name="viewport"]');
  const loadingText=()=>uz()?'O‘yin yuklanmoqda…':'Загружаем Night Run…';
  function hideLoader(){
    clearTimeout(loadTimer);clearInterval(loadPoll);loadTimer=loadPoll=0;
    loader?.remove();loader=null;
  }
  function showLoader(url,invitedRoom){
    hideLoader();
    if(!document.querySelector('#nightRunLoadingStyle')){
      const style=document.createElement('style');style.id='nightRunLoadingStyle';
      style.textContent=`
        #nightRunLoader{position:fixed!important;inset:0!important;width:100vw!important;height:100dvh!important;z-index:2147483647!important;display:grid!important;place-items:center!important;overflow:hidden!important;background:#070c19;color:#fff;font:650 16px/1.35 system-ui,sans-serif;text-align:center;box-sizing:border-box;padding:24px}
        #nightRunLoader .nr-loading-bg{position:absolute;inset:0;background-size:cover;background-position:center;opacity:.24;transform:scale(1.04);pointer-events:none}
        #nightRunLoader .nr-loading-card{position:relative;display:grid;place-items:center;gap:16px;width:min(510px,86vw);padding:clamp(18px,4vh,32px);border:1px solid #b9d8ff2a;border-radius:24px;background:linear-gradient(135deg,#111e33ec,#07111dee);box-shadow:0 24px 80px #0009}
        #nightRunLoader img{width:min(260px,60vw);height:auto;display:block;filter:drop-shadow(0 8px 18px #0008)}
        #nightRunLoader .nr-spinner{box-sizing:border-box;width:52px;height:52px;border-radius:50%;border:3px solid #d7efff23;border-top-color:#ffcb24;border-right-color:#52e4ff;box-shadow:0 0 22px #45dcff25;animation:nr-loading-spin .85s linear infinite}
        #nightRunLoader .nr-load-line{width:min(300px,72vw);height:5px;background:#b9d8ff25;overflow:hidden;border-radius:8px}
        #nightRunLoader .nr-load-line i{display:block;width:38%;height:100%;border-radius:8px;background:linear-gradient(90deg,transparent,#52e4ff,#ffce24,transparent);animation:nr-loading-slide 1.15s ease-in-out infinite}
        #nightRunLoader .nr-load-label{font-size:clamp(13px,2.5vw,16px);letter-spacing:.03em;color:#dce9fd}
        #nightRunLoader .nr-load-actions{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
        #nightRunLoader button{border:1px solid #c2e5ff45;border-radius:12px;color:#e9f4ff;background:#1b2c43;font:700 14px system-ui;padding:11px 18px;cursor:pointer}
        #nightRunLoader button[hidden]{display:none}
        @keyframes nr-loading-spin{to{transform:rotate(360deg)}}@keyframes nr-loading-slide{from{transform:translateX(-100%)}to{transform:translateX(265%)}}
        @media(prefers-reduced-motion:reduce){#nightRunLoader .nr-spinner,#nightRunLoader .nr-load-line i{animation:none}}
      `;document.head.appendChild(style)
    }
    const box=document.createElement('div');box.id='nightRunLoader';box.setAttribute('role','status');box.setAttribute('aria-live','polite');
    const bg=document.createElement('div');bg.className='nr-loading-bg';bg.style.backgroundImage='linear-gradient(135deg,#06101bb3,#0a1228cc),url("'+new URL('cover.webp',base).href+'")';
    const panel=document.createElement('div');panel.className='nr-loading-card';
    const logo=document.createElement('img');logo.alt='Night Run';logo.src=new URL('mark.svg',base).href;
    const spinner=document.createElement('div');spinner.className='nr-spinner';spinner.setAttribute('aria-hidden','true');
    const bar=document.createElement('div');bar.className='nr-load-line';bar.setAttribute('aria-hidden','true');bar.append(document.createElement('i'));
    const label=document.createElement('div');label.className='nr-load-label';label.textContent=loadingText();
    const actions=document.createElement('div');actions.className='nr-load-actions';
    const cancel=document.createElement('button');cancel.textContent=uz()?'Orqaga':'Назад';cancel.onclick=close;
    const retry=document.createElement('button');retry.hidden=true;retry.textContent=uz()?'Qayta urinish':'Повторить';retry.onclick=()=>{close();openRace(invitedRoom,false)};
    actions.append(cancel,retry);panel.append(logo,spinner,bar,label,actions);box.append(bg,panel);document.body.append(box);loader=box;
    loadTimer=setTimeout(()=>{
      if(loader!==box)return;
      label.textContent=uz()?'Yuklanish cho‘zildi. Qayta urinib ko‘ring.':'Загрузка затянулась. Можно повторить или вернуться.';
      retry.hidden=false;
    },18000);
    // Readiness handshake is primary. The same-origin enabled start button
    // is a fallback if the ready message was missed during iframe load.
    loadPoll=setInterval(()=>{try{if(frame?.contentDocument?.querySelector('#start:enabled'))hideLoader()}catch{}},150);
  }

  function sync(){
    if(!frame)return;
    const vv=window.visualViewport;
    let editing=false;try{editing=!!frame.contentDocument?.activeElement?.matches('input,textarea')}catch{}
    const follow=!!(vv&&editing);
    const w=Math.ceil(Math.max(1,follow?vv.width:Math.max(innerWidth,vv?.width||0))),h=Math.ceil(Math.max(1,follow?vv.height:Math.max(innerHeight,vv?.height||0)));
    frame.style.setProperty('left',(follow?Math.max(0,vv.offsetLeft):0)+'px','important');
    frame.style.setProperty('top',(follow?Math.max(0,vv.offsetTop):0)+'px','important');
    frame.style.setProperty('width',w+'px','important');
    frame.style.setProperty('height',h+'px','important');
    let root;try{root=frame?.contentDocument?.documentElement}catch{return;}
    if(!root)return;
    for(const side of ['top','bottom','left','right']){
      const size=(api?.safeAreaInset?.[side]||0)+(api?.contentSafeAreaInset?.[side]||0);
      root.style.setProperty('--inset-'+side,Math.max(0,Number(size)||0)+'px');
    }
  }
  function syncLater(){sync();requestAnimationFrame(sync);setTimeout(sync,160);setTimeout(sync,450)}
  const paintNative = color => {
    for(const [method,previous] of nativeColors||[])if(previous)try{api?.[method]?.(color)}catch{}
  };
  function back(){
    if(loader){close();return}
    if(frame?.contentWindow?.nightRunBack)frame.contentWindow.nightRunBack();
    else close()
  }
  function close(){
    if(!frame)return;
    const old=frame;frame=null;hideLoader();old.remove();
    document.body.style.overflow=oldOverflow;
    if(viewport&&oldViewport!=null)viewport.content=oldViewport;
    document.documentElement.classList.remove('night-run-open');
    window.removeEventListener('resize',syncLater);
    window.removeEventListener('orientationchange',syncLater);
    window.visualViewport?.removeEventListener('resize',syncLater);
    window.visualViewport?.removeEventListener('scroll',sync);
    for(const e of events)api?.offEvent?.(e,syncLater);
    for(const [method,color] of nativeColors||[])if(color)try{api?.[method]?.(color)}catch{}
    try{
      api?.BackButton?.offClick(back);
      if(!hadBack)api?.BackButton?.hide();
      if(swipes)api?.enableVerticalSwipes?.();
    }catch{}
    card.focus({preventScroll:true})
  }
  async function requestClose(){
    const old=frame;
    if(!old||closingFrame===old)return;
    closingFrame=old;
    // Give the already-persisted save a short opportunity to sync through the
    // native parent API. Never trap the user: offline work retries next open.
    try{
      const flush=old.contentWindow?.nightRunFlushGarage;
      if(typeof flush==='function')await Promise.race([flush(),new Promise(resolve=>setTimeout(resolve,1000))]);
    }catch{}
    finally{if(frame===old)close();if(closingFrame===old)closingFrame=null}
  }
  window.addEventListener('message',ev=>{
    if(!frame||ev.origin!==location.origin||ev.source!==frame.contentWindow)return;
    if(ev.data?.type==='night-run:progress'&&loader){
      const progress=Math.min(100,Math.max(0,Number(ev.data.progress)||0));
      const label=loader.querySelector('.nr-load-label'),bar=loader.querySelector('.nr-load-line i');
      label.textContent=(uz()?'Garaj va avtomobillar · ':'Гараж и автомобили · ')+progress+'%';
      bar.style.animation='none';bar.style.width=progress+'%';bar.style.transform='none';
      bar.style.background='linear-gradient(90deg,#52e4ff,#ffce24)';
    }
    if(ev.data?.type==='night-run:ready')hideLoader();
    if(ev.data?.type==='night-run:exit')requestClose()
  });
  function openRace(invitedRoom='',trusted=false){
    if(frame)return;
    const url=new URL('game.html?v=53r1',base);
    url.searchParams.set('lang',uz()?'uz':'ru');
    if(/^NR[0-9A-F]{8}$/.test(invitedRoom))url.searchParams.set('nr_room',invitedRoom);
    frame=document.createElement('iframe');
    frame.id='nightRunFrame';frame.title='Night Run';frame.allow='fullscreen';frame.src=url.href;
    frame.style.cssText='display:block!important;position:fixed!important;inset:0 auto auto 0!important;width:100vw!important;height:100dvh!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;transform:none!important;z-index:2147483646;background:#070c1c;box-sizing:border-box';
    oldOverflow=document.body.style.overflow;document.body.style.overflow='hidden';
    oldViewport=viewport?.content;if(viewport)viewport.content='width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover';
    if(!document.querySelector('#nightRunViewportStyle')){
      const style=document.createElement('style');style.id='nightRunViewportStyle';style.textContent='html.night-run-open,html.night-run-open body{background:#070c1c!important;overflow:hidden!important;overscroll-behavior:none!important;margin:0!important;padding:0!important;min-height:100%!important;touch-action:none!important}html.night-run-open body>.app,html.night-run-open body>.bottom-nav{visibility:hidden!important}html.night-run-open body::before,html.night-run-open body::after{visibility:hidden!important}';document.head.appendChild(style);
    }
    document.documentElement.classList.add('night-run-open');
    nativeColors=[['setBackgroundColor',api?.backgroundColor||'#faf9f6'],['setHeaderColor',api?.headerColor||'#faf9f6'],['setBottomBarColor',api?.bottomBarColor||'#fffdfa']];paintNative('#070c1c');
    frame.onload=()=>{syncLater();frame?.contentWindow?.focus()};
    showLoader(url,invitedRoom);document.body.appendChild(frame);syncLater();
    window.addEventListener('resize',syncLater);
    window.addEventListener('orientationchange',syncLater);
    window.visualViewport?.addEventListener('resize',syncLater);
    window.visualViewport?.addEventListener('scroll',sync);
    for(const e of events)api?.onEvent?.(e,syncLater);
    hadBack=api?.BackButton?.isVisible;
    swipes=api?.isVerticalSwipesEnabled&&api?.isVersionAtLeast?.('7.7');
    try{
      if(trusted&&typeof requestStarsFullscreen==='function')requestStarsFullscreen(true);
      api?.BackButton?.onClick(back);api?.BackButton?.show();
      if(swipes)api.disableVerticalSwipes();
    }catch{}
  }
  card.onclick=ev=>openRace('',ev.isTrusted);
  const params=new URLSearchParams(location.search);
  const start=String(api?.initDataUnsafe?.start_param||'');
  const room=(params.get('nr_room')||(/^nr_(NR[0-9A-F]{8})$/i.exec(start)?.[1])||'').toUpperCase();
  if(/^NR[0-9A-F]{8}$/.test(room)){
    try{if(typeof showPage==='function')showPage('game')}catch{}
    openRace(room,false);
    try{const clean=new URL(location.href);clean.searchParams.delete('nr_room');history.replaceState(history.state,'',clean.href)}catch{}
  }
  window.addEventListener('pagehide',close)
})();
