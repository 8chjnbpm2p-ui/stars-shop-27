(function(){
  var base = document.currentScript && document.currentScript.src ? document.currentScript.src.replace(/[^/]+$/, '') : './retail/web/';
  function load(url){
    var xhr = new XMLHttpRequest();
    xhr.open('GET', url, false);
    xhr.send(null);
    if(xhr.status < 200 || xhr.status >= 300) throw new Error('load failed '+url);
    return xhr.responseText.trim();
  }
  var b64 = load(base+'mini_b64_0.txt') + load(base+'mini_b64_1.txt') + load(base+'mini_b64_2.txt') + load(base+'mini_b64_3.txt') + load(base+'mini_b64_4.txt') + load(base+'mini_b64_5.txt') + load(base+'mini_b64_6.txt') + load(base+'mini_b64_7.txt');
  var bin = atob(b64);
  var bytes = new Uint8Array(bin.length);
  for(var i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
  var code = new TextDecoder('utf-8').decode(bytes);
  (0, eval)(code);
})();
