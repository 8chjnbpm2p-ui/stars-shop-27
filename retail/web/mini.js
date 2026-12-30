(function(){
  var base = document.currentScript && document.currentScript.src ? document.currentScript.src.replace(/[^/]+$/, '') : './retail/web/';
  function load(url){
    var xhr = new XMLHttpRequest();
    xhr.open('GET', url, false);
    xhr.send(null);
    if(xhr.status < 200 || xhr.status >= 300) throw new Error('load failed '+url);
    return xhr.responseText;
  }
  var code = '';
  for (var i = 0; i < 22; i++) {
    var n = (i < 10 ? '0' : '') + i;
    code += load(base + 'mini_seg_' + n + '.js');
  }
  (0, eval)(code);
})();
