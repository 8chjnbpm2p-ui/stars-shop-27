import {build} from 'esbuild';
import {mkdirSync,readFileSync as bytes,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
const root='node_modules/';
const read=p=>bytes(p,'utf8');
const names=['pulsar','vortex','zenith','spark','glove-l','glove-r','pilot','pilot-far'];
const packed=Object.fromEntries(names.map(key=>[key,gzipSync(bytes('assets/'+key+'.glb'),{level:9}).toString('base64')]));
const sound=bytes('assets/concourse.mp3').toString('base64');
const sfxNames=['pulsar','vortex','zenith','spark','hit','shield','damage','eliminate','reload','ready'];
const sfx=Object.fromEntries(sfxNames.map(n=>[n,bytes('assets/sfx/'+n+'.mp3').toString('base64')]));
const data='export const files='+JSON.stringify(packed)+';export const music="data:audio/mpeg;base64,'+sound+'";export const sfx='+JSON.stringify(sfx)+';';
const test=process.argv.includes('--probe');
const entry='src/main.js';
if(test)mkdirSync('.lab',{recursive:true});
const code=await build({entryPoints:[entry],bundle:true,format:'iife',minify:true,write:false,target:['safari16','chrome103'],
  legalComments:'none',define:{__PROBE__:String(test)},plugins:[{name:'packed',setup(ctx){
    ctx.onResolve({filter:/^arena:assets$/},()=>({path:'resources',namespace:'embedded'}));
    ctx.onLoad({filter:/.*/,namespace:'embedded'},()=>({contents:data,loader:'js'}));
  }}]});
const fonts=['inter','roboto-condensed'];
let css='';
for(const name of fonts)for(const subset of ['cyrillic','latin']){
  const b64=bytes(root+'@fontsource-variable/'+name+'/files/'+name+'-'+subset+'-wght-normal.woff2').toString('base64');
  css+='@font-face{font-family:'+(name==='inter'?'UI':'Cond')+';font-weight:100 900;font-display:swap;src:url(data:font/woff2;base64,'+b64+") format('woff2');unicode-range:"+
    (subset==='latin'?'U+0000-03FF,U+2000-206F,U+20AC,U+2122,U+2190-21FF,U+2212,U+FEFF,U+FFFD':'U+0400-052F,U+2116')+'}';
}
css+=read('src/style.css');
const licenses=['three','fflate',...fonts.map(x=>'@fontsource-variable/'+x)]
  .map(k=>k+'\n'+read(root+k+'/LICENSE')).join('\n\n')+'\n\n'+read('assets/sfx/LICENSE.txt');
const html=read('tools/frame.html').replace('/*STYLE*/',()=>css).replace('/*GAME*/',()=>code.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')).replace('/*LICENSE*/',()=>licenses.replace(/-->/g,'—>'));
mkdirSync('dist',{recursive:true});
const out=test?'.lab/inspect.html':'dist/Strike-Arena.html';
writeFileSync(out,html);writeFileSync('dist/LICENSES.txt',licenses);
console.log(out,Buffer.byteLength(html),'bytes ('+gzipSync(html).length+' gzipped), no CDN');
