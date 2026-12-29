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
  let frame,hadBack,swipes,nativeColors,oldViewport,scrollPosition;
  const viewport=document.querySelector('meta[name="viewport"]');
  const surface='#070c1c';
  // The shop refreshes its own chrome on each Telegram viewport event.
  // Reapply the game surface afterwards, only while this iframe is open.
  function paintNative(){
    if(!frame)return;
    for(const [method,,key] of nativeColors||[]){
      try{if(api?.[key]!==surface)api?.[method]?.(surface)}catch{}
    }
  }
  function sync(){
    if(!frame)return;
    const vv=window.visualViewport;
    // WKWebView can report an inset visual rectangle for several frames
    // during rotation. Fill the layout viewport. Only follow the smaller
    // visual viewport for an on-screen keyboard or an actual zoom.
    const editing=frame.contentDocument?.activeElement?.matches('input,textarea');
    const follow=vv&&(editing||vv.scale>1.01);
    const w=Math.ceil(follow?vv.width:Math.max(innerWidth,vv?.width||0));
    const h=Math.ceil(follow?vv.height:Math.max(innerHeight,vv?.height||0));
    frame.style.setProperty('left',(follow?Math.max(0,vv.offsetLeft):0)+'px','important');
    frame.style.setProperty('top',(follow?Math.max(0,vv.offsetTop):0)+'px','important');
    frame.style.setProperty('width',w+'px','important');
    frame.style.setProperty('height',h+'px','important');
    const root=frame?.contentDocument?.documentElement;
    if(!root)return;
    for(const side of ['top','bottom','left','right']){
      const size=(Number(api?.safeAreaInset?.[side])||0)+(Number(api?.contentSafeAreaInset?.[side])||0);
      root.style.setProperty('--inset-'+side,Math.max(0,Number(size)||0)+'px');
    }
  }
  function syncLater(){
    if(!frame)return;
    sync();paintNative();requestAnimationFrame(()=>{sync();paintNative()});
    setTimeout(sync,160);setTimeout(sync,450)
  }
  function back(){
    if(frame?.contentWindow?.nightRunBack)frame.contentWindow.nightRunBack();
    else close()
  }
  function close(){
    if(!frame)return;
    const old=frame;frame=null;old.remove();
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
    window.scrollTo(...scrollPosition);
    card.focus({preventScroll:true})
  }
  window.addEventListener('message',ev=>{
    if(frame&&ev.origin===location.origin&&ev.source===frame.contentWindow&&ev.data?.type==='night-run:exit')close()
  });
  function openRace(invitedRoom='',trusted=false){
    if(frame)return;
    const url=new URL('game.html?v=22',base);
    url.searchParams.set('lang',uz()?'uz':'ru');
    if(/^NR[0-9A-F]{8}$/.test(invitedRoom))url.searchParams.set('nr_room',invitedRoom);
    frame=document.createElement('iframe');
    frame.id='nightRunFrame';frame.title='Night Run';frame.allow='fullscreen';frame.allowFullscreen=true;frame.src=url.href;
    frame.style.cssText='display:block!important;position:fixed!important;inset:0 auto auto 0!important;width:100vw!important;height:100dvh!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;transform:none!important;z-index:2147483646;background:#070c1c;box-sizing:border-box';
    scrollPosition=[scrollX,scrollY];oldViewport=viewport?.content;
    if(viewport)viewport.content='width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover,user-scalable=no';
    if(!document.querySelector('#nightRunViewportStyle')){
      const style=document.createElement('style');style.id='nightRunViewportStyle';style.textContent=`
      html.night-run-open,html.night-run-open body.game-mode,html.night-run-open body:has(>#nightRunFrame){
        background:#070c1c!important;--amber-paper:#070c1c!important;overflow:hidden!important;
        overscroll-behavior:none!important;margin:0!important;padding:0!important;
        width:100%!important;max-width:none!important;height:100%!important;
        transform:none!important;filter:none!important;contain:none!important;zoom:1!important;
      }
      html.night-run-open body{position:fixed!important;inset:0!important}
      html.night-run-open body>:not(#nightRunFrame){visibility:hidden!important;pointer-events:none!important}
      html.night-run-open body::before,html.night-run-open body::after{display:none!important}
    `;document.head.appendChild(style);
    }
    document.documentElement.classList.add('night-run-open');
    const dark=document.documentElement.dataset.appearance==='dark';
    const paper=dark?'#171719':'#faf9f6';
    nativeColors=[['setBackgroundColor',api?.backgroundColor||paper,'backgroundColor'],
      ['setHeaderColor',api?.headerColor||paper,'headerColor'],
      ['setBottomBarColor',api?.bottomBarColor||(dark?'#222226':'#fffdfa'),'bottomBarColor']];
    frame.onload=()=>{syncLater();frame?.contentWindow?.focus()};
    document.body.appendChild(frame);syncLater();
    window.addEventListener('resize',syncLater);
    window.addEventListener('orientationchange',syncLater);
    window.visualViewport?.addEventListener('resize',syncLater);
    window.visualViewport?.addEventListener('scroll',sync);
    for(const e of events)api?.onEvent?.(e,syncLater);
    hadBack=api?.BackButton?.isVisible;
    swipes=api?.isVerticalSwipesEnabled&&api?.isVersionAtLeast?.('7.7');
    try{
      if(trusted&&!api?.isFullscreen){
        api?.expand?.();
        if(api?.isVersionAtLeast?.('8.0')&&api.requestFullscreen)api.requestFullscreen();
        else if(typeof requestStarsFullscreen==='function')requestStarsFullscreen(true);
      }
    }catch{}
    try{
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
