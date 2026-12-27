/* Block World. CPU fallback for devices with WebGL disabled. Draw the same
   Three geometries, cameras and textures. No remote scripts or canvas readback
   of the WebGL context. Perspective-correct UVs and a reciprocal depth buffer. */
export function lowSpec(T){
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{alpha:false});
 let W,H,px,depth,frame,w=1,h=1,scale=1,F,Fr,Fg,Fb,near,far,day;
 const view=new T.Matrix4(),model=new T.Matrix4(),mv=new T.Matrix4(),inst=new T.Matrix4();
 let pixels=330000,lastFrame=0,slow=0;
 const frustum=new T.Frustum(),projectionView=new T.Matrix4();
 const texels=new WeakMap(),cache=new WeakMap(),tint=new T.Color();
 function size(){
  const ratio=Math.min(scale,Math.sqrt(pixels/(w*h)),1);
  W=canvas.width=Math.max(1,Math.floor(w*ratio));H=canvas.height=Math.max(1,Math.floor(h*ratio));
  canvas.style.width=w+'px';canvas.style.height=h+'px';
  frame=ctx.createImageData(W,H);px=frame.data;depth=new Float32Array(W*H)
 }
 function tex(map){
  const a=map?.image;if(!a?.width||!a?.height)return;
  let row=texels.get(map);if(row?.version===map.version)return row;
  const c=document.createElement('canvas');c.width=a.width;c.height=a.height;
  const p=c.getContext('2d');try{p.drawImage(a,0,0)}catch{return}
  row={version:map.version,w:c.width,h:c.height,d:p.getImageData(0,0,c.width,c.height).data};
  texels.set(map,row);return row;
 }
 // Near-plane clipping is required for the arm, walls and underwater camera.
 function clip(a,b){
  const t=(.035-a.z)/(b.z-a.z);
  return {x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y),z:.035,u:a.u+t*(b.u-a.u),v:a.v+t*(b.v-a.v)}
 }
 let red,green,blue,opacity,map,water,now,noFog,side;
 function triangle(a,b,c){
  if(a.z<.035||b.z<.035||c.z<.035){
   if(a.z<.035&&b.z<.035&&c.z<.035)return;
   const q=[];let last=c;
   for(const p of [a,b,c]){
    if((last.z<.035)!==(p.z<.035))q.push(clip(last,p));
    if(p.z>=.035)q.push(p);last=p
   }
   if(q.length===4)triangle(q[0],q[2],q[3]);
   return triangle(q[0],q[1],q[2])
  }
  const ia=1/a.z,ib=1/b.z,ic=1/c.z;
  const x0=W*.5+F*a.x*ia,y0=H*.5-F*a.y*ia,x1=W*.5+F*b.x*ib,y1=H*.5-F*b.y*ib,x2=W*.5+F*c.x*ic,y2=H*.5-F*c.y*ic;
  const det=(x1-x0)*(y2-y0)-(x2-x0)*(y1-y0);
  if(Math.abs(det)<.01||(!side&&det>=0))return;
  const xlo=Math.max(0,Math.ceil(Math.min(x0,x1,x2))),xhi=Math.min(W-1,Math.floor(Math.max(x0,x1,x2)));
  const ylo=Math.max(0,Math.ceil(Math.min(y0,y1,y2))),yhi=Math.min(H-1,Math.floor(Math.max(y0,y1,y2)));
  if(xlo>xhi||ylo>yhi)return;
  const du=(y2-y0)/det,dv=(y0-y1)/det,eu=(x0-x2)/det,ev=(x1-x0)/det;
  for(let y=ylo;y<=yhi;y++){
   let s=(xlo-x0)*du+(y-y0)*eu,t=(xlo-x0)*dv+(y-y0)*ev;
   for(let x=xlo;x<=xhi;x++,s+=du,t+=dv){
    if(s<-.000001||t<-.000001||s+t>1.000001)continue;
    const k=y*W+x,za=(1-s-t)*ia,zb=s*ib,zc=t*ic,d=za+zb+zc;
    if(d<=depth[k]||(!noFog&&d<1/(far+1)))continue;
    const z=1/d;
    let r=red,g=green,bv=blue,alpha=opacity;
    if(map){
     const u=Math.max(0,Math.min(.999999,(za*a.u+zb*b.u+zc*c.u)*z));
     const v=Math.max(0,Math.min(.999999,1-(za*a.v+zb*b.v+zc*c.v)*z));
     const j=((u*map.w|0)+(v*map.h|0)*map.w)*4;
     if(map.d[j+3]<46)continue;
     r*=map.d[j]/255;g*=map.d[j+1]/255;bv*=map.d[j+2]/255;alpha*=map.d[j+3]/255
    }
    if(water){
     const wave=Math.sin(Math.round(y/3)*4.1+Math.floor(x/12)*.32+now*.0009);
     r+=wave*10;g+=wave*14;bv+=wave*8
    }
    const haze=noFog?0:Math.max(0,Math.min(1,(z-near)/(far-near))),f=haze*haze*(3-2*haze);
    const i=k*4,rm=(1-alpha);
    px[i]=rm*px[i]+alpha*(r+(Fr-r)*f);
    px[i+1]=rm*px[i+1]+alpha*(g+(Fg-g)*f);
    px[i+2]=rm*px[i+2]+alpha*(bv+(Fb-bv)*f);
    if(alpha>.23)depth[k]=d
   }
  }
 }
 function draw(geo,material,m,lit){
  const p=geo.attributes.position,uv=geo.attributes.uv,n=geo.attributes.normal;
  if(!p?.count)return;
  mv.multiplyMatrices(view,m);const b=mv.elements,e=m.elements;
  // Reject individual back-facing terrain quads before transforming vertices.
  if(p.count===4&&!Array.isArray(material)&&material.side===T.FrontSide&&n){
   const x=n.getX(0),y=n.getY(0),z=n.getZ(0);
   if((b[0]*x+b[4]*y+b[8]*z)*b[12]+(b[1]*x+b[5]*y+b[9]*z)*b[13]+(b[2]*x+b[6]*y+b[10]*z)*b[14]>=0)return
  }
  const radius=(geo.boundingSphere||((geo.computeBoundingSphere()),geo.boundingSphere))?.radius||1;
  if(radius<2){
   const rad=2.5+radius*Math.max(Math.hypot(e[0],e[1],e[2]),Math.hypot(e[4],e[5],e[6]),Math.hypot(e[8],e[9],e[10]));
   if(b[14]>rad||(material.fog!==false&&-b[14]>far+rad)||Math.abs(b[12])>rad+(rad-b[14])*.5*W/F||Math.abs(b[13])>rad+(rad-b[14])*.5*H/F)return;
  }
  let pts=cache.get(geo);
  if(!pts||pts.length!==p.count){pts=Array.from({length:p.count},()=>({x:0,y:0,z:0,u:0,v:0}));cache.set(geo,pts)}
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i),a=pts[i];
   a.x=b[0]*x+b[4]*y+b[8]*z+b[12];a.y=b[1]*x+b[5]*y+b[9]*z+b[13];a.z=-(b[2]*x+b[6]*y+b[10]*z+b[14]);a.u=uv?uv.getX(i):0;a.v=uv?uv.getY(i):0;
  }
  const index=geo.index?.array,arr=Array.isArray(material);
  const groups=arr&&geo.groups.length?geo.groups:[{start:0,count:index?index.length:p.count,materialIndex:0}];
  for(const group of groups){
   const mat=arr?material[group.materialIndex]:material;
   if(!mat||!mat.visible||mat.opacity<=0)continue;
   noFog=mat.fog===false;map=tex(mat.map);water=mat.userData.bwWater;side=mat.side!==0;opacity=mat.opacity;
   const c=mat.color?tint.copy(mat.color).convertLinearToSRGB():tint.setRGB(1,1,1);
   for(let i=group.start;i<group.start+group.count;i+=3){
    const j=index?index[i]:i;
    let light=1;
    if(n&&!mat.isMeshBasicMaterial){
     const x=n.getX(j),y=n.getY(j),z=n.getZ(j);
     light=Math.min(1.28,day*(.84+.23*(e[1]*x+e[5]*y+e[9]*z)+.12*(e[2]*x+e[6]*y+e[10]*z)-.08*(e[0]*x+e[4]*y+e[8]*z))+lit);
     if(noFog)light=Math.min(1.06,(.76+.11*y)*day+.11);if(mat.emissive&&(mat.emissive.r||mat.emissive.g||mat.emissive.b))light=Math.max(light,1)
    }
    const vc=mat.vertexColors&&geo.attributes.color;
    red=255*c.r*light*(vc?vc.getX(j):1);green=255*c.g*light*(vc?vc.getY(j):1);blue=255*c.b*light*(vc?vc.getZ(j):1);
    triangle(pts[j],pts[index?index[i+1]:i+1],pts[index?index[i+2]:i+2]);
   }
  }
 }
 function render(scene,cam){
  now=performance.now();
  // Only the Canvas2D fallback adapts the internal render target. Text and WebGL
  // continue to use their own display scale, and the selected resolution is kept.
  if(this.autoClear){
   if(lastFrame&&now-lastFrame>72)slow++;else slow=Math.max(0,slow-1);
   if(slow>=5&&pixels>104000){pixels=104000;size()}
   lastFrame=now
  }
  scene.updateMatrixWorld();cam.updateMatrixWorld();
  view.copy(cam.matrixWorldInverse);F=cam.projectionMatrix.elements[5]*H/2;
  frustum.setFromProjectionMatrix(projectionView.multiplyMatrices(cam.projectionMatrix,view));
  day=1;near=100;far=120;
  if(this.autoClear){
   depth.fill(0);const col=tint.copy(scene.fog.color).convertLinearToSRGB();
   Fr=col.r*255;Fg=col.g*255;Fb=col.b*255;
   near=scene.fog.near;far=scene.fog.far;
   const sky=tint.copy(scene.background).convertLinearToSRGB(),horizon=H*.5-view.elements[6]*F/Math.max(.1,view.elements[5]);
   day=Math.min(1.03,.17+scene.children.find(m=>m.isHemisphereLight).intensity*.42);
   for(let y=0;y<H;y++){
    const t=Math.min(1,Math.max(0,(horizon-y)/(H*.59)));
    const rr=sky.r*255*(1-.53*t),gg=sky.g*255*(1-.26*t),bb=sky.b*255*(1-.08*t);
    for(let i=4*y*W;i<4*(y+1)*W;i+=4){px[i]=rr;px[i+1]=gg;px[i+2]=bb;px[i+3]=255}
   }
  }
  const later=[],distant=[];
  scene.traverseVisible(o=>{
   if(!o.isMesh||o.userData.skipCPU)return;
   if((o.userData.chunk72||o.userData.patch72)&&!frustum.intersectsObject(o))return;
   if(o.userData.patch72){distant.push(o);return}
   if(o.isInstancedMesh){
    for(let i=0;i<o.count;i++){
     o.getMatrixAt(i,inst);model.multiplyMatrices(o.matrixWorld,inst);
     draw(o.geometry,o.material,model,o.instanceColor?.getX(i)||0)
    }
   }else if(o.material?.transparent)later.push(o);
   else draw(o.geometry,o.material,o.matrixWorld,0)
  });
  for(const o of distant)draw(o.geometry,o.material,o.matrixWorld,0);
  for(const o of later)draw(o.geometry,o.material,o.matrixWorld,0);
  ctx.putImageData(frame,0,0)
 }
 return {isCPU:true,domElement:canvas,shadowMap:{},autoClear:true,render,
  setSize(a,b){w=a;h=b;size()},setPixelRatio(x){scale=x;size()},clearDepth(){depth.fill(0)}}
}
