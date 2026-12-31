(function(){
  var base = document.currentScript && document.currentScript.src ? document.currentScript.src.replace(/[^/]+$/, '') : './retail/web/';
  function load(url){
    var xhr = new XMLHttpRequest();
    xhr.open('GET', url, false);
    xhr.send(null);
    if(xhr.status < 200 || xhr.status >= 300) throw new Error('load failed '+url);
    return xhr.responseText;
  }
  var code = load(base + 'half_a.js?v=43') + '\n' + load(base + 'half_b.js?v=43');
  (0, eval)(code);
})();
