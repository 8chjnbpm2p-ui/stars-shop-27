(function(){
  var base = document.currentScript && document.currentScript.src ? document.currentScript.src.replace(/[^/]+$/, '') : './retail/web/';
  function load(url){
    var xhr = new XMLHttpRequest();
    xhr.open('GET', url, false);
    xhr.send(null);
    if(xhr.status < 200 || xhr.status >= 300) throw new Error('load failed '+url);
    return xhr.responseText.trim();
  }
  var b64 = load(base+'mini_b64_00.txt') + load(base+'mini_b64_01.txt') + load(base+'mini_b64_02.txt') + load(base+'mini_b64_03.txt') + load(base+'mini_b64_04.txt') + load(base+'mini_b64_05.txt') + load(base+'mini_b64_06.txt') + load(base+'mini_b64_07.txt') + load(base+'mini_b64_08.txt') + load(base+'mini_b64_09.txt') + load(base+'mini_b64_10.txt') + load(base+'mini_b64_11.txt') + load(base+'mini_b64_12.txt') + load(base+'mini_b64_13.txt');
  var bin = atob(b64);
  var bytes = new Uint8Array(bin.length);
  for(var i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
  var code = new TextDecoder('utf-8').decode(bytes);
  (0, eval)(code);
})();
