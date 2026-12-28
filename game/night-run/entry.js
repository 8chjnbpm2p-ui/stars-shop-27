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
  let frame,oldOverflow,hadBack,swipes;
  function sync(){
    const root=frame?.contentDocument?.documentElement;
    if(!root)return;
    for(const side of ['top','bottom','left','right']){
      const size=(api?.safeAreaInset?.[side]||0)+(api?.contentSafeAreaInset?.[side]||0);
      root.style.setProperty('--inset-'+side,Math.max(0,Number(size)||0)+'px');
    }
  }
  function back(){
    if(frame?.contentWindow?.nightRunBack)frame.contentWindow.nightRunBack();
    else close()
  }
  function close(){
    if(!frame)return;
    const old=frame;frame=null;old.remove();
    document.body.style.overflow=oldOverflow;
    window.removeEventListener('resize',sync);
    for(const e of events)api?.offEvent?.(e,sync);
    try{
      api?.BackButton?.offClick(back);
      if(!hadBack)api?.BackButton?.hide();
      if(swipes)api?.enableVerticalSwipes?.();
    }catch{}
    card.focus({preventScroll:true})
  }
  window.addEventListener('message',ev=>{
    if(frame&&ev.origin===location.origin&&ev.source===frame.contentWindow&&ev.data?.type==='night-run:exit')close()
  });
  card.onclick=ev=>{
    if(frame)return;
    const url=new URL('game.html',base);
    url.searchParams.set('lang',uz()?'uz':'ru');
    frame=document.createElement('iframe');
    frame.id='nightRunFrame';frame.title='Night Run';frame.allow='fullscreen';frame.src=url.href;
    frame.style.cssText='display:block;position:fixed;inset:0;width:100%;height:100%;height:100dvh;border:0;z-index:2147483646;background:#070c1c';
    oldOverflow=document.body.style.overflow;document.body.style.overflow='hidden';
    frame.onload=()=>{sync();frame?.contentWindow?.focus()};
    document.body.appendChild(frame);
    window.addEventListener('resize',sync);
    for(const e of events)api?.onEvent?.(e,sync);
    hadBack=api?.BackButton?.isVisible;
    swipes=api?.isVerticalSwipesEnabled&&api?.isVersionAtLeast?.('7.7');
    try{
      if(ev.isTrusted&&typeof requestStarsFullscreen==='function')requestStarsFullscreen(true);
      api?.BackButton?.onClick(back);api?.BackButton?.show();
      if(swipes)api.disableVerticalSwipes();
    }catch{}
  };
  window.addEventListener('pagehide',close)
})();
