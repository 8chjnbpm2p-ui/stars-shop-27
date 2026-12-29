// Keep the saved numeric modes compatible with earlier releases.
export const qualityOrder=Object.freeze([0,2,3,1,4]);
const raceSmall=[
  {stage:5,pixels:1220000,dpr:1.75,samples:0,wet:.51,shadow:1024,floor:.65},
  {stage:5,pixels:1910000,dpr:2.2,samples:0,wet:.51,shadow:1024,floor:.73},
  {stage:2,pixels:530000,dpr:1.15,samples:0,wet:.34,shadow:1024,floor:.65},
  {stage:4,pixels:970000,dpr:1.55,samples:0,wet:.34,shadow:1024,floor:.65},
  {stage:6,pixels:2630000,dpr:2.6,samples:2,wet:.72,shadow:1536,floor:.76}
];
const raceLarge=[
  {stage:6,pixels:3140000,dpr:2,samples:2,wet:.64,shadow:1536,floor:.53},
  {stage:5,pixels:3550000,dpr:2.35,samples:2,wet:.64,shadow:1536,floor:.65},
  raceSmall[2],
  {stage:4,pixels:1800000,dpr:1.75,samples:0,wet:.42,shadow:1024,floor:.65},
  {stage:6,pixels:4600000,dpr:3,samples:4,wet:.72,shadow:2048,floor:.68}
];
const garageSmall=[
  {pixels:850000,dpr:2,sharp:false,shadow:0},
  {pixels:1350000,dpr:2.5,sharp:true,shadow:1024},
  {pixels:530000,dpr:1.15,sharp:false,shadow:0},
  {pixels:850000,dpr:1.75,sharp:false,shadow:0},
  {pixels:1900000,dpr:3,sharp:true,shadow:1536}
];
const garageLarge=[
  {pixels:3100000,dpr:2.2,sharp:true,shadow:1536},
  {pixels:3850000,dpr:2.5,sharp:true,shadow:1536},
  garageSmall[2],
  {pixels:1500000,dpr:1.7,sharp:false,shadow:0},
  {pixels:4600000,dpr:3,sharp:true,shadow:2048}
];
const valid=n=>Number.isFinite(n)&&n>0;
export function displayMetrics(win=globalThis){
  return {width:Number(win.innerWidth)||0,height:Number(win.innerHeight)||0,
    screenWidth:Number(win.screen?.width)||0,screenHeight:Number(win.screen?.height)||0,dpr:Number(win.devicePixelRatio)||1};
}
export function largeDisplay(m={}){
  // Screen dimensions recognize landscape tablets even when the game is
  // embedded or split-screen. CSS short side identifies desktop canvases,
  // not the long dimension of a tall phone.
  return (valid(m.screenWidth)&&valid(m.screenHeight)&&Math.min(m.screenWidth,m.screenHeight)>=600)
    ||(valid(m.width)&&valid(m.height)&&Math.min(m.width,m.height)>=600);
}
const mode=n=>Number.isInteger(n)&&n>=0&&n<=4?n:0;
export function graphicsProfile(quality,metrics={},kind='race',lite=false){
  const large=largeDisplay(metrics),q=mode(quality);
  let p=kind==='garage'?(large?garageLarge:garageSmall)[q]:(large?raceLarge:raceSmall)[q];
  if(lite){
    // Software fallback still stays bounded. On larger displays preserve a
    // sharper settled garage pose; racing fallback avoids a CPU pixel storm.
    const limit=kind==='garage'?(large&&q!==2?1500000:850000):(large&&q!==2?1150000:760000);
    p={...p,pixels:Math.min(limit,p.pixels),dpr:Math.min(kind==='garage'?1.8:1.5,p.dpr),samples:0,sharp:false,shadow:0};
  }
  return {...p,large};
}
export function drawingBufferSize(width,height,dpr,profile,scale=1,maxDimension=8192){
  if(!valid(width)||!valid(height))return {width:0,height:0,density:0};
  const boundedScale=Math.max(.15,Math.min(1,Number(scale)||1));
  const max=valid(maxDimension)?maxDimension:8192;
  const density=Math.min(profile.dpr,valid(dpr)?dpr:1,Math.sqrt(profile.pixels/(width*height)),max/width,max/height)*boundedScale;
  // Floor dimensions so the actual buffer never exceeds the pixel budget.
  return {width:Math.max(2,Math.floor(width*density)),height:Math.max(2,Math.floor(height*density)),density};
}
export function resolveSamples(requested,width,height,hardware=0){
  // Keep full-resolution colour + depth multisampling inside a bounded
  // allocation on mobile GPUs. Larger targets trade four taps for two.
  const max=Math.min(Math.max(0,Number(hardware)||0),Math.max(0,Number(requested)||0),width*height>2700000?2:4);
  return max>=4?4:max>=2?2:0;
}

// The transparent effects layer contains soft particles, line art and flashes,
// not the 3D world. Its own modest backing buffer avoids repainting millions
// of transparent pixels on every collision, including in Ultra mode.
export function effectsBufferSize(width,height,dpr,graphicsWidth,graphicsHeight){
  if(!valid(width)||!valid(height))return {width:0,height:0,density:0};
  const cap=graphicsWidth>0&&graphicsHeight>0?Math.min(1250000,graphicsWidth*graphicsHeight):1250000;
  return drawingBufferSize(width,height,dpr,{pixels:cap,dpr:1.45},1,8192);
}
