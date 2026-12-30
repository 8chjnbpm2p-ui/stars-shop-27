/* Environment detection is for visibility only. Real payments are never enabled by this check. */
(function(root){
  function isTelegramContext(w){
    try{
      if(w.top!==w)return true;
      const app=w.Telegram?.WebApp;
      if(typeof app?.initData==='string'&&app.initData.trim())return true;
      if(app?.initDataUnsafe?.user)return true;
      if(app?.platform&&app.platform!=='unknown')return true;
      const l=w.location||{},s=String(l.search||'')+'&'+String(l.hash||'');
      if(/(?:^|[?&#])tgWebApp(?:Data|Platform|Version|StartParam)=/i.test(s))return true;
      if(/telegram/i.test(w.navigator?.userAgent||''))return true;
      if(/^https?:\/\/(?:[^.]+\.)?telegram\.org\//i.test(w.document?.referrer||''))return true;
      return false;
    }catch{return true}
  }
  const api={isTelegramContext};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.S27XolisMode=Object.freeze(api);
})(typeof globalThis==='object'?globalThis:this);
