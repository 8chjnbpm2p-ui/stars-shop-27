(function(){
  var base = document.currentScript && document.currentScript.src ? document.currentScript.src.replace(/[^/]+$/, '') : './retail/web/';
  function load(url){
    var xhr = new XMLHttpRequest();
    xhr.open('GET', url, false);
    xhr.send(null);
    if(xhr.status>=200 && xhr.status<300) return xhr.responseText;
    throw new Error('Failed to load '+url);
  }
  var code = load(base+'mini_part_0.js') + load(base+'mini_part_1.js');
  (0, eval)(code);
})();
