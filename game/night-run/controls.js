// Pointer IDs belong to separate fingers. A brake or boost release must
// never end an active wheel gesture or release the accelerator.
export function bindWheel(button,input,enabled){
  const dial=button.querySelector('svg');
  let hand=null;
  const angleLimit=Math.PI*.647;
  const clamp=n=>Math.max(-1,Math.min(1,n));
  function show(angle){
    dial.style.transform='rotate('+angle+'rad)';
    const unit=clamp(angle/angleLimit);
    input.axis=unit*(.77+.23*Math.abs(unit));
  }
  function release(event){
    if(!hand||(event&&event.pointerId!==hand.id))return;
    const id=hand.id;
    hand=null;show(0);button.classList.remove('held');
    if(button.hasPointerCapture(id))button.releasePointerCapture(id);
  }
  button.onpointerdown=e=>{
    if(!enabled()||hand)return;
    e.preventDefault();button.setPointerCapture(e.pointerId);
    const box=button.getBoundingClientRect();
    const cx=box.left+box.width/2,cy=box.top+box.height/2;
    const x=e.clientX-cx,y=e.clientY-cy;
    hand={id:e.pointerId,cx,cy,start:e.clientX,r:box.width/2,
      center:Math.hypot(x,y)<box.width*.2,angle:0,prev:Math.atan2(y,x)};
    button.classList.add('held');show(0);
  };
  button.onpointermove=e=>{
    if(!hand||hand.id!==e.pointerId||!enabled())return;
    const h=hand;
    if(h.center){
      h.angle=clamp((e.clientX-h.start)/h.r)*angleLimit;
    }else{
      const x=e.clientX-h.cx,y=e.clientY-h.cy;
      if(Math.hypot(x,y)<h.r*.22)return;
      const next=Math.atan2(y,x),delta=next-h.prev;
      h.prev=next;
      // Unwrap through +/- pi at the left edge of the rim.
      h.angle=clamp((h.angle+Math.atan2(Math.sin(delta),Math.cos(delta)))/angleLimit)*angleLimit;
    }
    show(h.angle);
  };
  button.onlostpointercapture=button.onpointercancel=button.onpointerup=release;
  return release;
}
