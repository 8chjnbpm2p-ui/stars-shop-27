// Original Night Run earned-credit emblem. Same geometry as credit.svg and the UI.
const N=[[14,44],[22,20],[30,20],[36,33],[41,20],[50,20],[42,44],[34,44],[28,31],[23,44]];
export function drawCredit(c,size=64){
  if(!(size>0))return;
  c.save();c.scale(size/64,size/64);c.translate(-32,-32);
  function circle(x,y,r,fill,stroke,width){c.beginPath();c.arc(x,y,r,0,Math.PI*2);if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke()}}
  const gold=c.createLinearGradient(6,3,58,61);gold.addColorStop(0,'#fff2a6');gold.addColorStop(.32,'#ffcf37');gold.addColorStop(.72,'#d48c13');gold.addColorStop(1,'#ffdc6e');
  const inset=c.createLinearGradient(12,8,49,54);inset.addColorStop(0,'#24304a');inset.addColorStop(1,'#101827');
  circle(32,32,30,'#8d5316');circle(32,31,28.5,gold,'#fff1b2',1.4);circle(32,31,23.5,null,'#8d591d',1.8);circle(32,31,20.8,inset,'#f9d45e',1.4);
  c.beginPath();N.forEach(([x,y],i)=>i?c.lineTo(3+x*.91,2+y*.91):c.moveTo(3+x*.91,2+y*.91));c.closePath();c.fillStyle=gold;c.fill();
  c.strokeStyle='#fff7c9';c.lineWidth=1.2;c.lineCap='round';c.globalAlpha*=.65;c.beginPath();c.arc(32,31,21,Math.PI*1.12,Math.PI*1.5);c.stroke();c.beginPath();c.arc(32,31,21,.12*Math.PI,.34*Math.PI);c.stroke();c.restore();
}
