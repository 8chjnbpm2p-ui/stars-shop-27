"""Original manually constructed Cobalt-inspired sedan artwork for Night Run.
Produces local nrmesh packages from authored geometry, no third-party mesh/texture.
Reference proportions: Chevrolet Uzbekistan 4479 x 1735 x 1514 mm, wheelbase 2620.
All geometry is descriptive, not extracted from any game. Badges omitted.
"""
import base64,gzip,json,math,pathlib,sys
from collections import defaultdict
import numpy as np
from scipy.interpolate import PchipInterpolator
from math import sin,cos,pi,sqrt
ROOT=pathlib.Path(__file__).parent
OUTPUT=ROOT/'cobalt-model'
OUTPUT.mkdir(exist_ok=True)
sections=np.array([
(-2.2395,.711,.773,.285),(-2.13,.774,.810,.231),(-1.96,.821,.854,.199),(-1.72,.853,.885,.195),(-1.35,.867,.919,.203),(-.95,.846,.947,.205),(-.68,.838,.974,.203),(-.36,.840,.983,.203),(.05,.844,.988,.203),(.50,.850,.999,.203),(.90,.862,1.008,.208),(1.29,.864,1.035,.21),(1.66,.850,1.051,.222),(1.97,.821,1.039,.245),(2.13,.782,1.012,.29),(2.2395,.718,.960,.355)])
S=PchipInterpolator(sections[:,0],sections[:,1:],axis=0)
cabin=np.array([(-.86,.795,1.024),(-.63,.744,1.165),(-.40,.668,1.355),(-.19,.615,1.45),(.08,.589,1.494),(.43,.590,1.515),(.69,.613,1.481),(.87,.652,1.390),(1.10,.718,1.191),(1.25,.795,1.076)])
C=PchipInterpolator(cabin[:,0],cabin[:,1:],axis=0)
wheel_y=[-1.320,1.300]
COL={
'coat':(255,255,255),'glass':(38,51,63),'trim':(27,30,35),'alloy':(151,159,165),'light':(127,10,19),'rubber':(26,28,30),'interior':(47,50,53),'flat':(140,145,151),'lens':(157,171,182)}
def xyz(p):return np.array((p[0],p[2],p[1]),float)
def enc(data):return base64.b64encode(data).decode('ascii')
def safe_norm(x):
 n=np.linalg.norm(x,axis=-1,keepdims=True)
 return x/np.maximum(n,1e-12)
def frac01(x):return min(1,max(0,x))
def sec(y):return S(float(np.clip(y,-2.2395,2.2395)))
def width(y,z):
 w,t,b=sec(y);q=frac01((z-b)/(t-b))
 # Door side is curved in section, a recessed rocker blends into the wheel arch.
 return w-.093*(1-q)**4-.042*q**7-.012*math.exp(-((q-.70)/.10)**2)+.005*sin(pi*q)
def long(y,x):
 w,_,_=sec(y);u=min(1,abs(x)/w);f=max(0,1-(y+2.2395)/.43);b=max(0,1-(2.2395-y)/.44)
 return y+.145*f*f*u**2.5-.155*b*b*u**2.6
def arch(y):
 out=.195
 for cy in wheel_y:
  a=y-cy
  if abs(a)<.355:out=max(out,.324+sqrt(max(0,.355**2-a*a)))
 return out
def side(y,v,s):
 w,t,b=sec(y);lo=max(b,arch(y));z=lo+(t-lo)*v;x=s*width(y,z)
 return (x,long(y,x),z)
def deck(y,u):
 w,t,_=sec(y);x=width(y,t)*u;z=t+.054*(1-u*u)-.007*math.exp(-((abs(u)-.76)/.1)**2)*(1-abs(u))
 return (x,long(y,x),z)
def roof(y,u):
 w,h=C(np.clip(y,-.86,1.25));_,t,_=sec(y);cr=.057*frac01((h-t)/.37)
 return (w*u,y,h-cr*abs(u)**2.4)
def cabin_side(y,v,s):
 _,t,_=sec(y);xt,_,zt=roof(y,s);xb=width(y,t)
 return (s*(xb*(1-v)+abs(xt)*v+.010*sin(pi*v)),y,t*(1-v)+zt*v)
def cap(u,z,front=True,off=0):
 y=(-2.2395 if front else 2.2395);w,t,b=sec(y);x=width(y,min(t,z))*u;q=frac01((z-b)/(t-b))
 bulge=(.025*sin(pi*q)+(0 if front else .043*math.exp(-((q-.38)/.20)**2)*sin(pi*q)))*(1-u*u)
 return (x,long(y,x)-(1 if front else -1)*(bulge+off),z)
def cap_grid(u,v,front):
 y=-2.2395 if front else 2.2395;_,t,b=sec(y);z=b+(deck(y,u)[2]-b)*v
 return cap(u,z,front)
class Mesh:
 def __init__(self,lod):
  self.lod=lod;self.g=defaultdict(lambda:[[],[],[],[]]);self.d=[.31,.63,1][lod]
 def n(self,x,m=3):return max(min(m,2) if self.lod==0 else m,int(round(x*self.d)))
 def add(self,p,f,role,wheel=False,color=None,normal=None,orientation=None):
  p=np.array([xyz(q) for q in p]);f=np.array(f,dtype=int)
  if not len(f):return
  # The geometry uses right-handed Blender axes; change winding after swapping y/z.
  f=f[:,[0,2,1]]
  cross=np.cross(p[f[:,1]]-p[f[:,0]],p[f[:,2]]-p[f[:,0]])
  keep=np.linalg.norm(cross,axis=1)>1e-8;f=f[keep];cross=cross[keep]
  if not len(f):return
  if orientation is not None:
   v=xyz(orientation);dot=np.sum(cross,axis=0)@v
   if dot<0:f=f[:,[0,2,1]];cross=-cross
  n=np.zeros_like(p)
  for col in range(3):np.add.at(n,f[:,col],cross)
  n=safe_norm(n);nf=n[f]
  bad=np.linalg.norm(nf,axis=2)<.1
  if bad.any():nf=np.where(bad[:,:,None],safe_norm(cross)[:,None,:],nf)
  pts=p[f].reshape(-1,3)
  # all packages use same center and base (vehicle dimensions are in metres)
  key=(role,wheel);d=self.g[key];d[0].append(np.round(pts*1000).astype('<i2').reshape(-1));d[1].append(np.round(nf.reshape(-1,3)*127).astype('i1').reshape(-1))
  c=np.array(color or COL[role],dtype='u1');d[2].append(np.tile(c,len(pts)));d[3].append(np.zeros(len(pts)*2,dtype='<i2'))
 def grid(self,fn,role,nu,nv,orientation=None,wheel=False,color=None):
  nu,nv=self.n(nu),self.n(nv);p=[fn(i/nu,j/nv) for i in range(nu+1) for j in range(nv+1)];f=[]
  for i in range(nu):
   for j in range(nv):
    a=i*(nv+1)+j;b=a+1;c=a+nv+1;d=c+1;f.extend([(a,b,d),(a,d,c)])
  self.add(p,f,role,wheel,color,orientation=orientation)
 def tube(self,pts,r,role,color=None,wheel=False,n=8):
  
  if self.lod==0 and r<.007:return
  pts=np.array(pts,float);N=max(5,self.n(n,5));arr=[];indices=[]
  for i,q in enumerate(pts):
   t=safe_norm((pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)])[None,:])[0]
   ref=np.array((0,0,1.)) if abs(t[2])<.9 else np.array((1.,0,0))
   u=safe_norm(np.cross(t,ref)[None,:])[0];v=np.cross(t,u)
   for a in range(N):arr.append(tuple(q+r*(cos(2*pi*a/N)*u+sin(2*pi*a/N)*v)))
  for i in range(len(pts)-1):
   for j in range(N):
    a=i*N+j;b=i*N+(j+1)%N;c=(i+1)*N+j;d=(i+1)*N+(j+1)%N;indices.extend([(a,b,d),(a,d,c)])
  self.add(arr,indices,role,wheel,color)
 def ell(self,loc,scale,role,color=None,wheel=False,seg=22,rings=12):
  if self.lod==0 and max(scale)<.05:return
  self.grid(lambda a,b: (loc[0]+scale[0]*sin(pi*b)*cos(2*pi*a),loc[1]+scale[1]*sin(pi*b)*sin(2*pi*a),loc[2]+scale[2]*cos(pi*b)),role,seg,rings,wheel=wheel,color=color)
 def box_round(self,loc,sc,role,color=None,ex=.35):
  if self.lod==0:
   pts=[(loc[0]+x*sc[0],loc[1]+y*sc[1],loc[2]+z*sc[2]) for x,y,z in [(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]];self.add(pts,[(0,2,1),(0,3,2),(4,5,6),(4,6,7),(0,1,5),(0,5,4),(1,2,6),(1,6,5),(2,3,7),(2,7,6),(3,0,4),(3,4,7)],role,color=color);return
  def shape(a,b):
   def power(x):return math.copysign(abs(x)**ex,x)
   A=2*pi*a;B=pi*b
   return (loc[0]+sc[0]*power(sin(B)*cos(A)),loc[1]+sc[1]*power(sin(B)*sin(A)),loc[2]+sc[2]*power(cos(B)))
  self.grid(shape,role,16,10,color=color)
 def wheel(self,s,cy):
  cx=s*.756;cz=.324
  def revol(profile,role,color=None,N=64):
   pts=[];f=[];N=max(12,self.n(N,12))
   for x,r in profile:
    for i in range(N):
     a=2*pi*i/N;pts.append((cx+s*x,cy+r*cos(a),cz+r*sin(a)))
   for j in range(len(profile)-1):
    for i in range(N):
     a=j*N+i;b=j*N+(i+1)%N;c=(j+1)*N+i;d=(j+1)*N+(i+1)%N;f.extend([(a,b,d),(a,d,c)])
   self.add(pts,f,role,True,color)
  tire=[(-.103,.224),(-.102,.270),(-.085,.307),(-.055,.324),(.055,.324),(.085,.307),(.102,.270),(.105,.224),(-.103,.224)]
  revol(tire,'rubber',N=52)
  revol([(.03,.192),(.104,.198),(.109,.212),(.090,.215),(.023,.208),(.03,.192)],'alloy',N=44)
  revol([(.052,0),(.07,.059),(.106,.06),(.110,0)],'alloy',N=28)
  revol([(.024,0),(.024,.177),(.038,.177),(.038,0)],'flat',(48,51,55),N=32)
  # 10 separate two-branch sculpted alloy spokes with narrow ends, recessed brake disc.
  for i in range(10):
   a=2*pi*i/10
   f=[]
   for r,t,x in [(0.046,-.22,.102),(.067,.17,.103),(.185,.080,.103),(.200,-.06,.105)]:
    f.append((cx+s*x,cy+r*cos(a+t),cz+r*sin(a+t)))
   self.add(f,[(0,1,2),(0,2,3)],'alloy',True,(186,191,195),orientation=(s,0,0))
  for i in range(5):
   a=2*pi*i/5;self.ell((cx+s*.115,cy+.04*cos(a),cz+.04*sin(a)),(.007,.009,.009),'trim',wheel=True,seg=10,rings=8)
 def build(self):
  # Body and cap surfaces. They meet along matching, smoothly curved boundaries.
  for s in (-1,1):
   # sample exact arch positions to keep clear wheel openings, even at compact LOD.
   ys=sorted(set(np.linspace(-2.2395,2.2395,self.n(134,35)+1).tolist()+[c+.355*cos(pi*i/self.n(32,8)) for c in wheel_y for i in range(self.n(32,8)+1)]))
   n=self.n(14,5);pts=[side(y,j/n,s) for y in ys for j in range(n+1)];f=[]
   for i in range(len(ys)-1):
    for j in range(n):
     a=i*(n+1)+j;b=a+1;c=a+n+1;d=c+1;f.extend([(a,b,d),(a,d,c)])
   self.add(pts,f,'coat',orientation=(s,0,0))
   # actual seams just 4 mm above the body (no intersecting painted overlay).
   for y in (-.70,.09,.99):
    _,t,b=sec(y);lo=max(b+.055,arch(y)+.026);pts=[]
    for i in range(self.n(25,7)+1):
     v=i/self.n(25,7);z=lo+(t-lo)*v;yy=y+.032*(1-v);x=s*(width(yy,z)+.0065);pts.append((x,long(yy,x),z))
    self.tube(pts,.0026,'trim',(38,41,46))
   for y in [-.18,.63]:
    _,t,_=sec(y);z=t-.137;x=s*(width(y,z)+.012);self.ell((x,y,z),(.019,.079,.019),'coat',seg=20,rings=10)
   # Rear fuel filler with a thin edge; no raised painted feature.
   if s>0:
    pts=[]
    for i in range(self.n(32,12)+1):
     a=2*pi*i/self.n(32,12);y=1.17+.083*cos(a);z=.85+.079*sin(a);pts.append((width(y,z)+.0065,y,z))
    self.tube(pts,.0019,'trim',(53,57,62))
   self.ell((s*.85,-.54,1.084),(.061,.040,.034),'trim',seg=16,rings=10)
   self.ell((s*.929,-.54,1.12),(.101,.104,.057),'coat',seg=24,rings=12)
   self.ell((s*.944,-.465,1.12),(.082,.013,.043),'glass',seg=20,rings=10)
   # window areas and pillars.
   self.grid(lambda a,b:cabin_side(-.86+2.11*a,.1*b,s),'coat',62,4,orientation=(s,0,0))
   self.grid(lambda a,b:cabin_side(-.86+2.11*a,.93+.07*b,s),'coat',62,4,orientation=(s,0,0))
   for a,b,r in [(-.86,-.67,'coat'),(-.67,.05,'glass'),(.05,.15,'trim'),(.15,.91,'glass'),(.91,1.25,'coat')]:
    self.grid(lambda u,v:cabin_side(a+(b-a)*u,.10+.83*v,s),r,25,11,orientation=(s,0,0))
   for cy in wheel_y:self.wheel(s,cy)
  self.grid(lambda a,b:deck(-2.2395+(2.2395-.86)*a,2*b-1),'coat',50,32,orientation=(0,0,1))
  self.grid(lambda a,b:deck(1.25+(2.2395-1.25)*a,2*b-1),'coat',37,32,orientation=(0,0,1))
  for a,b,r in [(-.86,-.23,'glass'),(-.23,.78,'coat'),(.78,1.25,'glass')]:
   self.grid(lambda u,v:roof(a+(b-a)*u,2*v-1),r,28,34,orientation=(0,0,1))
  for y in (-.86,1.25):
   self.grid(lambda a,b:tuple(np.array(deck(y,2*a-1))*(1-b)+np.array(roof(y,2*a-1))*b),'trim',30,3)
  # slab underbody and closures
  for fr in (True,False):
   self.grid(lambda a,b:cap_grid(2*a-1,b,fr),'coat',36,24,orientation=(0,-1 if fr else 1,0))
  self.box_round((0,.0,.27),(.63,1.94,.075),'interior')
  # all fascia detail surfaces are formed on the curved cap, with closed masks.
  def patch(poly,role,fr=True,off=.012,color=None):
   # convex outline, smooth rings on cap, with actual solid central fan
   gu,gv=np.array(poly).mean(axis=0);edge=[];steps=self.n(6,2)
   for i,(u,v) in enumerate(poly):
    U,V=poly[(i+1)%len(poly)]
    for j in range(steps):
     t=j/steps;edge.append((u*(1-t)+U*t,v*(1-t)+V*t))
   rings=self.n(5,2);pts=[cap(gu,gv,fr,off)];f=[]
   N=len(edge)
   for k in range(1,rings+1):
    r=k/rings;pts.extend(cap(gu+(u-gu)*r,gv+(v-gv)*r,fr,off) for u,v in edge)
   for j in range(N):f.append((0,1+j,1+(j+1)%N))
   for k in range(rings-1):
    for j in range(N):
     a=1+k*N+j;b=1+k*N+(j+1)%N;c=a+N;d=b+N;f.extend([(a,b,d),(a,d,c)])
   self.add(pts,f,role,color=color,orientation=(0,-1 if fr else 1,0))
  def grille(poly,slats,chrome=True):
   patch(poly,'trim',off=.009)
   if chrome:self.tube([cap(u,z,True,.016) for u,z in poly+[poly[0]]],.0058,'alloy',(173,180,185))
   lo=min(z for u,z in poly);hi=max(z for u,z in poly)
   for j in range(slats):
    z=lo+(hi-lo)*(j+1)/(slats+1);xs=[]
    for i,(a,b) in enumerate(poly):
     c,d=poly[(i+1)%len(poly)]
     if b!=d and min(b,d)<=z<max(b,d):xs.append(a+(c-a)*(z-b)/(d-b))
    if len(xs)>1:self.tube([cap(u,z,True,.019) for u in np.linspace(min(xs)+.01,max(xs)-.01,self.n(18,6))],.0033,'alloy',(65,70,76))
  grille([(-.43,.723),(-.39,.75),(.39,.75),(.43,.723)],2)
  grille([(-.50,.687),(.50,.687),(.40,.558),(.34,.544),(-.34,.544),(-.40,.558)],5)
  grille([(-.45,.429),(.45,.429),(.36,.327),(-.36,.327)],3,False)
  H=PchipInterpolator([0,.17,.38,.55,.72,.88,1],np.array([[.613,.718],[.559,.748],[.575,.776],[.608,.788],[.654,.825],[.742,.866],[.828,.850]]),axis=0)
  R=PchipInterpolator([0,.36,.65,1],np.array([[.685,.949],[.642,.965],[.672,.966],[.785,.933]]),axis=0)
  for s in (-1,1):
   def head(g,v,off):
    lo,hi=H(g);z=lo+(hi-lo)*v
    if g<=.55:return cap(s*(.48+.52*g/.55),z,True,off)
    yy=-2.2395+.59*(g-.55)/.45;x=s*(width(yy,z)+off)
    return (x,long(yy,x),z)
   if self.lod==0:
    self.grid(lambda a,b:head(a,b,.030),'flat',47,17,color=(145,158,168))
   else:
    self.grid(lambda a,b:head(a,b,.012),'trim',40,14)
    self.grid(lambda a,b:head(.021+.958*a,.065+.89*b,.019),'alloy',39,13,color=(95,108,119))
    self.grid(lambda a,b:head(.045+.91*a,.10+.80*b,.024),'flat',36,12,color=(169,181,192))
   # two realistic shaped grey reflectors, chrome rims and darker central pupils.
   for g,v,rg,rv in [(.22,.51,.15,.35),(.55,.53,.12,.33)]:
    pts=[head(g+rg*cos(a),v+rv*sin(a),.030) for a in np.linspace(0,2*pi,self.n(34,12)+1)]
    self.tube(pts,.0057,'alloy',(190,198,203))
    x,y,z=head(g,v,.036)
    self.ell((x,y,z),(.033,.014,.036),'alloy',(174,187,198),seg=20,rings=12)
    self.ell((x,y-.011,z),(.014,.007,.015),'trim',seg=14,rings=8)
   # fog lamp housing and angled reflective fog light
   patch([(s*.81,.459),(s*.96,.46),(s*.97,.377),(s*.91,.33),(s*.71,.342),(s*.68,.397)],'trim',off=.014)
   x,y,z=cap(s*.84,.392,True,.023);self.ell((x,y,z),(.043,.013,.043),'alloy',(161,174,187))
   # rear lights wrap around the rear fenders
   def rear(g,v,off):
    lo,hi=R(g);z=lo+(hi-lo)*v
    if g<=.65:return cap(s*(.72+.28*g/.65),z,False,off)
    yy=2.2395-.22*(g-.65)/.35;x=s*(width(yy,z)+off);return (x,long(yy,x),z)
   self.grid(lambda a,b:rear(a,b,.011),'trim',30,13)
   self.grid(lambda a,b:rear(.025+.95*a,.048+.90*b,.016),'flat',29,12,color=(151,15,27))
   for v0,v1 in [(0.20,.31),(.49,.60),(.77,.85)]:
    self.grid(lambda a,b:rear(.05+.9*a,v0+(v1-v0)*b,.022),'flat',25,5,color=(116,128,135))
   self.grid(lambda a,b:rear(.08+.84*a,.80+.14*b,.024),'light',22,4,color=(125,10,17))
   S0=2.2395
   # rear bumper seam follows cap into quarter panel instead of floating above paint
   seam=[cap(s*u,.615+.016*u*u,False,.006) for u in np.linspace(.40,1,self.n(20,7))]
   for y in np.linspace(S0,S0-.35,self.n(18,6))[1:]:
    z=.631+(S0-y)*.10;x=s*(width(y,z)+.0065);seam.append((x,long(y,x),z))
   self.tube(seam,.0018,'trim',(66,70,75))
  # Trunk and bumper lines, integrated rear plate cutout.
  self.tube([cap(u,.735+.065*(abs(u)**1.6),False,.009) for u in np.linspace(-.65,.65,self.n(38,12))],.0024,'trim',(49,52,55))
  patch([(-.37,.638),(.37,.638),(.31,.488),(-.31,.488)],'trim',False,.009)
  patch([(-.25,.609),(.25,.609),(.235,.516),(-.235,.516)],'flat',False,.016,(167,177,185))
  self.tube([cap(u,.654,False,.017) for u in np.linspace(-.39,.39,self.n(32,12))],.006,'alloy')
  # Interior is additional real 3D geometry visible through the glazing.
  for s in (-1,1):
   self.box_round((s*.40,-.06,.63),(.225,.275,.09),'interior',(59,62,66))
   self.box_round((s*.40,.17,.865),(.22,.065,.24),'interior',(59,62,66))
   self.box_round((s*.40,.205,1.145),(.115,.067,.085),'interior',(52,56,60))
   self.box_round((s*.755,.16,.80),(.044,.78,.16),'interior')
   self.box_round((s*.70,.04,.77),(.057,.40,.04),'interior',(55,60,65))
  self.box_round((0,.83,.65),(.60,.255,.095),'interior',(56,59,63))
  self.box_round((0,1.03,.87),(.60,.065,.235),'interior',(56,59,63))
  for x in (-.38,0,.38):self.box_round((x,1.05,1.09),(.09,.055,.075),'interior',(50,53,56))
  self.box_round((0,-.62,.89),(.68,.24,.11),'interior',(35,38,42))
  self.box_round((-.38,-.52,1.005),(.165,.10,.05),'interior',(28,31,34))
  self.box_round((0,-.01,.65),(.11,.44,.085),'interior',(36,39,42))
  self.box_round((0,-.22,.76),(.045,.05,.058),'trim')
  self.tube([(-.39+.15*cos(a),-.39-.04*sin(a),.99+.14*sin(a)) for a in np.linspace(0,2*pi,self.n(36,12)+1)],.019,'interior')
  self.ell((-.39,-.39,.99),(.066,.035,.057),'interior')
  for a in (pi/6,5*pi/6,3*pi/2):self.tube([(-.39,-.39,.99),(-.39+.135*cos(a),-.39-.04*sin(a),.99+.125*sin(a))],.011,'interior')
  for s in (-1,1):self.tube([(x,y-.013,z+.010) for x,y,z in [roof(-.79,s*(.14+.62*i/self.n(24,7))) for i in range(self.n(24,7)+1)]],.0042,'trim')
  self.tube([(0,.68,1.475),(0,.83,1.565),(0,.93,1.60)],.005,'trim')
  self.tube([(.34,2.04,.31),(.34,2.21,.285)],.023,'alloy')
 def write(self):
  groups=[]
  for (r,w),(ps,ns,cs,us) in self.g.items():
   p,n,c,u=(np.concatenate(x) for x in (ps,ns,cs,us));t=len(p)//9
   assert t and len(n)==len(p) and len(c)==len(p) and len(u)==t*6
   groups.append(dict(role=r,wheel=w,triangles=t,position=enc(p.tobytes()),normal=enc(n.tobytes()),color=enc(c.tobytes()),uv=enc(u.tobytes())))
  total=sum(x['triangles'] for x in groups)
  payload=dict(format=1,id='cobalt',lod=self.lod,units='m',orientation='x-right-y-up-z-tail',groups=groups)
  print('lod',self.lod,total,flush=True)
  return payload,total
for lod,budget in enumerate([4500,18000,48000]):
 factor=[.31,.63,1.0][lod]
 for attempt in range(9):
  m=Mesh(lod);m.d=factor;m.build();p,count=m.write()
  if count<=budget:break
  factor*=max(.72,min(.94,sqrt(budget/count)*.97))
 else:raise RuntimeError('budget exceeded')
 (OUTPUT/f'lod{lod}.nrmesh.json.gz').write_bytes(gzip.compress(json.dumps(p,separators=(',',':')).encode(),mtime=0))
