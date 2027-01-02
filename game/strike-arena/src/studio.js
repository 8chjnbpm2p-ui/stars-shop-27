import * as T from 'three';
// A procedural exhibition bay with an etched luminous circle and reflected
// floor strips. It uses one full-screen triangle, no background photograph.
const vert=`
varying vec2 vUV;
void main(){vUV=uv;gl_Position=vec4(position.xy,.999,1.);}
`;
const frag=`
uniform float time;
uniform float aspect;
uniform float offset;
uniform float strength;
uniform vec3 theme;
varying vec2 vUV;
float hash(vec2 p){vec3 u=fract(vec3(p.xyx)*.1031);u+=dot(u,u.yzx+33.33);return fract((u.x+u.y)*u.z);}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
float line(float d,float w){return 1.-smoothstep(w,w+max(fwidth(d),.0005),abs(d));}
void main(){
  vec2 uv=vUV;
  vec2 p=(uv-.5)*vec2(aspect,1.)-vec2(offset*aspect,.04);
  float radius=length(p);
  float light=max(0.,1.-radius*.91);
  float angle=atan(p.y,p.x);
  vec3 hue=vec3(.32,.48,.58);
  vec3 color=mix(vec3(.015,.027,.047),vec3(.115,.181,.22),light);
  vec2 drift=vec2(time*.023,time*.012);
  float cloud=noise(p*3.4-drift)*.6+noise(p*9.+drift)*.29+noise(p*24.-drift)*.11;
  color+=hue*.27*cloud*light;
  float up=clamp(.75+p.y,.01,1.);
  color+=hue*(.43*pow(light,2.1))*up;
  vec2 depot=p;depot.x+=p.y*.28;
  float wall=abs(depot.x);
  color+=vec3(.62,.76,.83)*(.05*line(wall-.74,.097)+.07*line(wall-.862,.076))*(.55+p.y);
  color+=hue*.105*line(wall-.715,.0025)*up;
  color+=hue*.41*line(wall-.774,.002)*up;
  color-=vec3(.054)*line(wall-.599,.033)*up;
  color+=vec3(.55,.77,.89)*.14*exp(-abs(p.x-.39)*7.)*smoothstep(-.19,.68,p.y);
  float portal=.342;
  float scale=radius-portal;
  float segment=step(.15,fract((angle+3.1415926)*1.2732395));
  color+=hue*(.39*line(scale,.0011)+.17*line(scale-.009,.0005));
  color+=vec3(.45,.59,.72)*line(scale+.012,.001)*.44*segment;
  color+=theme*.27*line(scale-.015,.0024)*step(.865,fract((angle+time*.052)*.95493));
  color+=hue*.41*line(scale+.022,.003)*step(.69,fract(angle*22.91831));
  float field=pow(max(0.,1.-abs(scale)),14.);
  color+=hue*field*.076;
  // Etched chevron, integrated into the glass behind the emitter.
  vec2 q=p;q.x-=q.y*.49;q.y+=.02;
  float mark=(1.-smoothstep(.078,.08,abs(abs(q.x)-.124)))*smoothstep(-.14,.25,q.y);
  color+=mark*vec3(.077,.092,.103)*(1.-smoothstep(.237,.274,abs(q.y)));
  float edge=(1.-smoothstep(-.257,-.221,p.y));
  float depth=.087/max(.002,-.196-p.y);
  float gx=p.x*depth;
  float floorNoise=noise(vec2(gx,depth)*vec2(100.,200.));
  float grid=line(fract(gx*1.5)-.5,.0018)+line(fract(depth*.56)-.5,.0017);
  vec3 deck=mix(vec3(.04,.069,.10),vec3(.206,.287,.339),exp(-p.x*p.x*5.))*(.71+.29*floorNoise);
  deck-=grid*.064;
  deck+=hue*line(abs(p.x)-.46+(.17+p.y)*1.43,.008)*.48;
  deck+=theme*(.15*exp(-abs(p.x)*4.7))*(.53+floorNoise*.43);
  color=mix(color,deck,edge);
  color+=hue*.21*exp(-abs(p.y+.21)*20.)*(.26+cloud)*light;
  color+=theme*.074*cloud*exp(-radius*2.1);
  color-=vec3(.094)*exp(-p.x*p.x*5.-(p.y+.255)*(p.y+.255)*277.);
  vec2 stars=p*vec2(108.,81.)-time*vec2(.23,.19);
  color+=step(.992,hash(floor(stars)))*(1.-smoothstep(.01,.135,length(fract(stars)-.5)))*.6;
  color*=.65+.35*light;
  color+=.017*(hash(gl_FragCoord.xy)-.5);
  color*=mix(1.,.48,smoothstep(.16,.51,abs(uv.y-.50)));
  gl_FragColor=vec4(color*strength,1.);
}`;
export function studioBack(){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  g.setAttribute('uv',new T.Float32BufferAttribute([0,0,2,0,0,2],2));
  const m=new T.ShaderMaterial({depthWrite:false,depthTest:false,vertexShader:vert,fragmentShader:frag,
    uniforms:{time:{value:0},aspect:{value:2},offset:{value:0},strength:{value:1},theme:{value:new T.Color()}}});
  const mesh=new T.Mesh(g,m);mesh.renderOrder=-50;mesh.frustumCulled=false;return mesh;
}
