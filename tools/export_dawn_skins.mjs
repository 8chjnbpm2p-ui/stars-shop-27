// Export the game's own 64x64 outfits without a browser. Node >= 22.2.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import assert from 'node:assert/strict';

const folder=process.argv[2];
if (!folder) throw Error('Provide an output directory');
mkdirSync(folder,{recursive:true});

// The atlas painter uses solid, integer rectangles only.
globalThis.document={createElement(kind){
  assert.equal(kind,'canvas');
  const pixels=Buffer.alloc(64*64*4);
  function rect(x,y,w,h,colour){
    assert.ok([x,y,w,h].every(Number.isInteger) && x>=0 && y>=0 && x+w<=64 && y+h<=64);
    for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)pixels.writeUInt32BE(colour,(j*64+i)*4);
  }
  const ctx={
    fillRect(x,y,w,h){
      assert.match(this.fillStyle,/^#[a-fA-F0-9]{6}$/);
      rect(x,y,w,h,parseInt(this.fillStyle.slice(1)+'ff',16));
    },
    clearRect(x,y,w,h){rect(x,y,w,h,0)}
  };
  return {getContext:()=>ctx,pixels};
}};
const moduleBytes=readFileSync(new URL('../game2/dawn.js',import.meta.url));
const {outfit}=await import('data:text/javascript;base64,'+moduleBytes.toString('base64'));
function chunk(id,data=Buffer.alloc(0)){
  const body=Buffer.concat([Buffer.alloc(4),Buffer.from(id),data,Buffer.alloc(4)]);
  body.writeUInt32BE(data.length);
  body.writeUInt32BE(crc32(body.subarray(4,-4)),body.length-4);
  return body;
}
for(const [id,name] of Object.entries({steve:'Trail',alex:'Forest',explorer:'Explorer',knight:'Knight'})){
  const {pixels,width,height}=outfit(id);
  assert.equal(width,64);assert.equal(height,64);
  const scan=Buffer.alloc(257*64);
  for(let i=0;i<64;i++)pixels.copy(scan,1+257*i,256*i,256*(i+1));
  const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.from('00000040000000400806000000','hex')),
    chunk('IDAT',deflateSync(scan)),chunk('IEND')]);
  writeFileSync(join(folder,name+'.png'),png,{flag:'wx'});
}
