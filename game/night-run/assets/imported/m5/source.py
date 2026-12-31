"""Original manually authored M5 F90-inspired performance sedan.
Independent geometry, no downloaded meshes or textures, no badges.
Approximate dimensions 4.98 x 1.90 x 1.47m, wheelbase 2.98m.
"""
import base64,gzip,json,math,pathlib,sys
from collections import defaultdict
import numpy as np
from scipy.interpolate import PchipInterpolator
from math import sin,cos,pi,sqrt
ROOT=pathlib.Path(__file__).parent
OUTPUT=ROOT/'m5-model'
OUTPUT.mkdir(exist_ok=True)
sections=np.array([
(-2.49,.796,.859,.225),(-2.40,.873,.900,.185),(-2.22,.927,.932,.153),(-2.00,.949,.949,.156),(-1.66,.953,.965,.155),(-1.35,.949,.983,.157),(-1.08,.916,1.002,.16),(-.72,.916,1.019,.16),(-.35,.919,1.025,.16),(.1,.922,1.033,.16),(.64,.938,1.048,.16),(1.06,.952,1.067,.162),(1.48,.956,1.079,.17),(1.90,.942,1.072,.18),(2.20,.908,1.042,.19),(2.40,.853,1.000,.23),(2.49,.786,.956,.255)])
S=PchipInterpolator(sections[:,0],sections[:,1:],axis=0)
cabin=np.array([(-.98,.838,1.048),(-.76,.771,1.177),(-.50,.701,1.332),(-.24,.662,1.422),(.08,.650,1.470),(.42,.657,1.473),(.75,.677,1.428),(1.00,.716,1.344),(1.25,.770,1.216),(1.48,.835,1.079)])
C=PchipInterpolator(cabin[:,0],cabin[:,1:],axis=0)
wheel_y=[-1.491,1.491]
COL={
'coat':(255,255,255),'glass':(38,51,63),'trim':(27,30,35),'alloy':(151,159,165),'light':(127,10,19),'rubber':(26,28,30),'interior':(47,50,53),'flat':(140,145,151),'lens':(157,171,182)}
def xyz(p):return np.array((p[0],p[2],p[1]),float)
def enc(data):return base64.b64encode(data).decode('ascii')
def safe_norm(x):
 n=np.linalg.norm(x,axis=-1,keepdims=True)
 return x/np.maximum(n,1e-12)
def frac01(x):return min(1,max(0,x))
def sec(y):return S(float(np.clip(y,-2.49,2.49)))
def width(y,z):
 w,t,b=sec(y);q=frac01((z-b)/(t-b))
 # Door side is curved in section, a recessed rocker blends into the wheel arch.
 return w-.105*(1-q)**4-.064*q**7-.012*math.exp(-((q-.70)/.10)**2)+.011*sin(pi*q)-.021*math.exp(-((q-.36)/.20)**2)*math.exp(-((y-.12)/.88)**2)
def long(y,x):
 w,_,_=sec(y);u=min(1,abs(x)/w);f=max(0,1-(y+2.49)/.43);b=max(0,1-(2.49-y)/.44)
 return y+.225*f*f*u**2.5-.190*b*b*u**2.6
def arch(y):
 out=.153
 for cy in wheel_y:
  a=y-cy
  if abs(a)<.387:out=max(out,.352+sqrt(max(0,.387**2-a*a)))
 return out
def side(y,v,s):
 w,t,b=sec(y);lo=max(b,arch(y));z=lo+(t-lo)*v;x=s*width(y,z)
 return (x,long(y,x),z)
def deck(y,u):
 w,t,_=sec(y);x=width(y,t)*u;z=t+.053*(1-u*u)+.020*math.exp(-((abs(u)-.46)/.12)**2)*math.exp(-((y+1.62)/.65)**2)
 return (x,long(y,x),z)
def roof(y,u):
 w,h=C(np.clip(y,-.98,1.48));_,t,_=sec(y);cr=.057*frac01((h-t)/.37)
 return (w*u,y,h-cr*abs(u)**2.4)
def cabin_side(y,v,s):
 _,t,_=sec(y);xt,_,zt=roof(y,s);xb=width(y,t)
 return (s*(xb*(1-v)+abs(xt)*v+.010*sin(pi*v)),y,t*(1-v)+zt*v)
def cap(u,z,front=True,off=0):
 y=(-2.49 if front else 2.49);w,t,b=sec(y);x=width(y,min(t,z))*u;q=frac01((z-b)/(t-b))
 bulge=(.025*sin(pi*q)+(0 if front else .043*math.exp(-((q-.38)/.20)**2)*sin(pi*q)))*(1-u*u)
 return (x,long(y,x)-(1 if front else -1)*(bulge+off),z)
def cap_grid(u,v,front):
 y=-2.49 if front else 2.49;_,t,b=sec(y);z=b+(deck(y,u)[2]-b)*v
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
  cx=s*.826;cz=.352
  def revol(profile,role,color=None,N=64):
   pts=[];f=[];N=max(12,self.n(N,12))
   for x,r in profile:
    for i in range(N):
     a=2*pi*i/N;pts.append((cx+s*x,cy+r*cos(a),cz+r*sin(a)))
   for j in range(len(profile)-1):
    for i in range(N):
     a=j*N+i;b=j*N+(i+1)%N;c=(j+1)*N+i;d=(j+1)*N+(i+1)%N;f.extend([(a,b,d),(a,d,c)])
   self.add(pts,f,role,True,color)
  tire=[(-.129,.267),(-.128,.307),(-.109,.341),(-.074,.352),(.074,.352),(.109,.341),(.128,.307),(.129,.267),(-.129,.267)]
  revol(tire,'rubber',N=52)
  revol([(.03,.239),(.125,.245),(.131,.263),(.118,.271),(.023,.263),(.03,.239)],'alloy',N=44)
  revol([(.052,0),(.07,.059),(.130,.06),(.134,0)],'alloy',N=28)
  revol([(.024,0),(.024,.222),(.038,.222),(.038,0)],'flat',(48,51,55),N=32)
  # 10 separate two-branch sculpted alloy spokes with narrow ends, recessed brake disc.
  for i in range(5):
   a=2*pi*i/5
   f=[]
   for r,t,x in [(0.050,-.19,.127),(.075,.16,.128),(.248,.135,.129),(.263,.05,.131)]:
    f.append((cx+s*x,cy+r*cos(a+t),cz+r*sin(a+t)))
   self.add(f,[(0,1,2),(0,2,3)],'alloy',True,(149,162,176),orientation=(s,0,0))
   p=[(cx+s*x,cy+r*cos(a+t),cz+r*sin(a+t)) for r,t,x in [(.070,-.12,.129),(.092,-.05,.130),(.254,-.18,.130),(.265,-.24,.131)]]
   self.add(p,[(0,1,2),(0,2,3)],'alloy',True,(149,162,176),orientation=(s,0,0))
  for i in range(5):
   a=2*pi*i/5;self.ell((cx+s*.135,cy+.04*cos(a),cz+.04*sin(a)),(.007,.009,.009),'trim',wheel=True,seg=10,rings=8)
 def build(self):
  # Body and cap surfaces. They meet along matching, smoothly curved boundaries.
  for s in (-1,1):
   # sample exact arch positions to keep clear wheel openings, even at compact LOD.
   ys=sorted(set(np.linspace(-2.49,2.49,self.n(134,35)+1).tolist()+[c+.387*cos(pi*i/self.n(32,8)) for c in wheel_y for i in range(self.n(32,8)+1)]))
   n=self.n(14,5);pts=[side(y,j/n,s) for y in ys for j in range(n+1)];f=[]
   for i in range(len(ys)-1):
    for j in range(n):
     a=i*(n+1)+j;b=a+1;c=a+n+1;d=c+1;f.extend([(a,b,d),(a,d,c)])
   self.add(pts,f,'coat',orientation=(s,0,0))
   # actual seams just 4 mm above the body (no intersecting painted overlay).
   for y in (-.92,.10,1.20):
    _,t,b=sec(y);lo=max(b+.055,arch(y)+.026);pts=[]
    for i in range(self.n(25,7)+1):
     v=i/self.n(25,7);z=lo+(t-lo)*v;yy=y+.032*(1-v);x=s*(width(yy,z)+.0065);pts.append((x,long(yy,x),z))
    self.tube(pts,.0026,'trim',(38,41,46))
   for y in [-.16,.80]:
    _,t,_=sec(y);z=t-.137;x=s*(width(y,z)+.012);self.ell((x,y,z),(.019,.079,.019),'coat',seg=20,rings=10)
   # Rear fuel filler with a thin edge; no raised painted feature.
   if s>0:
    pts=[]
    for i in range(self.n(32,12)+1):
     a=2*pi*i/self.n(32,12);y=1.23+.085*cos(a);z=.91+.078*sin(a);pts.append((width(y,z)+.0065,y,z))
    self.tube(pts,.0019,'trim',(53,57,62))
   # shoulder styling line, machined vent and wheel well scallops
   self.tube([(s*(width(y,.925+.045*(y+.82)/2)+.006),y,.925+.045*(y+.82)/2) for y in np.linspace(-.82,1.14,self.n(34,10))],.0028,'coat')
   self.ell((s*.90,-.55,1.10),(.061,.040,.034),'trim',seg=16,rings=10)
   self.ell((s*1.011,-.55,1.14),(.101,.104,.057),'coat',seg=24,rings=12)
   self.ell((s*1.025,-.475,1.14),(.082,.013,.043),'glass',seg=20,rings=10)
   # window areas and pillars.
   self.grid(lambda a,b:cabin_side(-.98+2.46*a,.1*b,s),'coat',62,4,orientation=(s,0,0))
   self.grid(lambda a,b:cabin_side(-.98+2.46*a,.93+.07*b,s),'coat',62,4,orientation=(s,0,0))
   for a,b,r in [(-.98,-.78,'coat'),(-.78,.01,'glass'),(.01,.13,'trim'),(.13,1.16,'glass'),(1.16,1.48,'coat')]:
    self.grid(lambda u,v:cabin_side(a+(b-a)*u,.10+.83*v,s),r,25,11,orientation=(s,0,0))
   for cy in wheel_y:self.wheel(s,cy)
   self.grid(lambda a,b:(s*(width(-1.04+.23*a,.80+.07*b)+.011),-1.04+.23*a,.80+.07*b),'trim',21,5,orientation=(s,0,0))
   self.grid(lambda a,b:(s*(width(-1.06+2.12*a,.179+.064*b)+.012),-1.06+2.12*a,.179+.064*b),'trim',45,6,orientation=(s,0,0))
  self.grid(lambda a,b:deck(-2.49+(2.49-.98)*a,2*b-1),'coat',50,32,orientation=(0,0,1))
  self.grid(lambda a,b:deck(1.48+(2.49-1.48)*a,2*b-1),'coat',37,32,orientation=(0,0,1))
  for a,b,r in [(-.98,-.24,'glass'),(-.24,.78,'trim'),(.78,1.48,'glass')]:
   self.grid(lambda u,v:roof(a+(b-a)*u,2*v-1),r,28,34,orientation=(0,0,1))
  for y in (-.98,1.48):
   self.grid(lambda a,b:tuple(np.array(deck(y,2*a-1))*(1-b)+np.array(roof(y,2*a-1))*b),'coat',30,3)
  # slab underbody and closures
  for fr in (True,False):
   self.grid(lambda a,b:cap_grid(2*a-1,b,fr),'coat',36,24,orientation=(0,-1 if fr else 1,0))
  self.box_round((0,.0,.27),(.75,2.12,.075),'interior')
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
  # Hood seam and two raised power creases, integrated into the compound deck.
  for ss in (-1,1):
   self.tube([(x,Y,Z+.004) for x,Y,Z in [deck(y,ss*(.82-.19*(y+2.35)/1.37)) for y in np.linspace(-2.35,-.98,self.n(48,15))]],.0029,'trim',(58,69,86))
  self.tube([(x,Y,Z+.004) for x,Y,Z in [deck(-2.35,u) for u in np.linspace(-.82,.82,self.n(38,12))]],.0025,'trim')
  # Distinct F90 kidneys: vertical recessed vanes within separate rounded surrounds.
  for sign in (-1,1):
   kidney=[(sign*.018,.686),(sign*.070,.655),(sign*.290,.650),(sign*.409,.684),(sign*.449,.791),(sign*.411,.855),(sign*.087,.859),(sign*.018,.830)]
   patch(kidney,'trim',off=.019)
   self.tube([cap(u,z,True,.030) for u,z in kidney+[kidney[0]]],.009,'alloy',(96,105,119),n=8)
   for j in range(8):
    u=sign*(.072+.044*j);lo=.665+.028*(j/7)**2;hi=.846-.019*(j/7)**3
    self.tube([cap(u,lo+(hi-lo)*q,True,.034) for q in np.linspace(0,1,self.n(18,8))],.006,'alloy',(76,84,96))
  # large central hexagonal lower air intake
  patch([(-.49,.536),(.49,.536),(.61,.475),(.53,.282),(.41,.253),(-.41,.253),(-.53,.282),(-.61,.475)],'trim',off=.029)
  if self.lod>=1:
   for row in range(5):
    for j in range(15):
     u=-.46+.066*j+(.033 if row%2 else 0);z=.292+.046*row
     if abs(u)>.49:continue
     self.tube([cap(u+.034*cos(a),z+.024*sin(a),True,.040) for a in np.linspace(0,2*pi,7)],.003,'alloy',(53,59,67),n=5)
  else:
   for z in (.31,.38,.45):self.tube([cap(u,z,True,.035) for u in np.linspace(-.45,.45,12)],.007,'flat',(55,63,74))
  H=PchipInterpolator([0,.24,.55,.77,1],np.array([[.690,.819],[.681,.839],[.707,.857],[.766,.887],[.835,.875]]),axis=0)
  R=PchipInterpolator([0,.27,.56,.80,1],np.array([[.807,.907],[.778,.921],[.773,.930],[.810,.937],[.876,.936]]),axis=0)
  for s in (-1,1):
   def lamp(a,b,off):
    lo,hi=H(a);z=lo+(hi-lo)*b
    if a<=.58:return cap(s*(.465+.535*a/.58),z,True,off)
    yy=-2.49+.30*(a-.58)/.42;x=s*(width(yy,z)+off)
    return x,long(yy,x),z
   self.grid(lambda a,b:lamp(a,b,.020),'trim',43,13,color=(37,44,52))
   self.grid(lambda a,b:lamp(.035+.93*a,.10+.84*b,.027),'flat',39,12,color=(79,93,110))
   for g in (.03,.42):
    path=[(g+.015,.82),(g+.046,.24),(g+.21,.15),(g+.28,.52),(g+.35,.78)]
    self.tube([lamp(a,b,.034) for a,b in path],.008,'flat',(200,223,240),n=8)
   self.tube([lamp(a,.85,.031) for a in np.linspace(.03,.96,self.n(26,9))],.006,'flat',(191,208,226))
   # angular side air curtain with black horizontal split.
   scoop=[(s*.69,.555),(s*.95,.579),(s*.986,.515),(s*.89,.285),(s*.69,.285),(s*.63,.372)]
   patch(scoop,'trim',off=.03)
   self.tube([cap(s*u,.451-.055*(u-.70),True,.043) for u in np.linspace(.68,.95,self.n(16,6))],.012,'alloy',(72,78,87))
   def rear(a,b,off):
    lo,hi=R(a);z=lo+(hi-lo)*b
    if a<=.65:return cap(s*(.33+.67*a/.65),z,False,off)
    yy=2.49-.29*(a-.65)/.35;x=s*(width(yy,z)+off)
    return x,long(yy,x),z
   self.grid(lambda a,b:rear(a,b,.016),'trim',38,12)
   self.grid(lambda a,b:rear(.02+.96*a,.08+.84*b,.026),'flat',34,12,color=(99,11,18))
   self.tube([rear(a,.72-.60*max(0,(a-.79)/.21),.032) for a in np.linspace(.04,.97,self.n(40,14))],.010,'light',(216,20,31),n=9)
   self.tube([rear(a,.40-.27*max(0,(a-.70)/.30),.036) for a in np.linspace(.20,.93,self.n(30,10))],.006,'light',(161,17,27))
   patch([(s*.72,.530),(s*.94,.552),(s*.94,.508),(s*.74,.487)],'flat',False,.014,(138,14,25))
   for offset in (.57,.72):
    x=s*offset;self.tube([(x,2.36,.318),(x,2.50,.318)],.052,'alloy',(155,160,168),n=18)
    self.ell((x,2.505,.318),(.039,.008,.039),'trim',seg=22,rings=10)
  patch([(-.39,.728),(.39,.728),(.34,.588),(-.34,.588)],'trim',False,.012)
  patch([(-.27,.699),(.27,.699),(.25,.615),(-.25,.615)],'flat',False,.023,(151,164,180))
  patch([(-.84,.445),(.84,.445),(.90,.305),(.71,.268),(-.71,.268),(-.90,.305)],'trim',False,.022)
  self.tube([cap(u,.253,True,.018) for u in np.linspace(-.94,.94,self.n(45,15))],.008,'trim')
  self.tube([cap(u,.750+.025*abs(u),False,.009) for u in np.linspace(-.76,.76,self.n(36,12))],.003,'trim')
  self.grid(lambda a,b:(.785*(2*b-1),2.32+.095*a,1.016+.012*a-.033*abs(2*b-1)**3),'trim',16,35,orientation=(0,0,1))
  # Interior is additional real 3D geometry visible through the glazing.
  for s in (-1,1):
   self.box_round((s*.40,-.06,.63),(.225,.275,.09),'interior',(59,62,66))
   self.box_round((s*.40,.17,.865),(.22,.065,.24),'interior',(59,62,66))
   self.box_round((s*.40,.205,1.145),(.115,.067,.085),'interior',(52,56,60))
   self.box_round((s*.82,.16,.80),(.044,.78,.16),'interior')
   self.box_round((s*.78,.04,.77),(.057,.40,.04),'interior',(55,60,65))
  self.box_round((0,.83,.65),(.65,.255,.095),'interior',(56,59,63))
  self.box_round((0,1.03,.87),(.65,.065,.235),'interior',(56,59,63))
  for x in (-.38,0,.38):self.box_round((x,1.05,1.09),(.09,.055,.075),'interior',(50,53,56))
  self.box_round((0,-.62,.89),(.68,.24,.11),'interior',(35,38,42))
  self.box_round((-.38,-.52,1.005),(.165,.10,.05),'interior',(28,31,34))
  self.box_round((0,-.01,.65),(.11,.44,.085),'interior',(36,39,42))
  self.box_round((0,-.22,.76),(.045,.05,.058),'trim')
  self.tube([(-.39+.15*cos(a),-.39-.04*sin(a),.99+.14*sin(a)) for a in np.linspace(0,2*pi,self.n(36,12)+1)],.019,'interior')
  self.ell((-.39,-.39,.99),(.066,.035,.057),'interior')
  for a in (pi/6,5*pi/6,3*pi/2):self.tube([(-.39,-.39,.99),(-.39+.135*cos(a),-.39-.04*sin(a),.99+.125*sin(a))],.011,'interior')
  for s in (-1,1):self.tube([(x,y-.013,z+.010) for x,y,z in [roof(-.91,s*(.14+.62*i/self.n(24,7))) for i in range(self.n(24,7)+1)]],.0042,'trim')
 def write(self):
  groups=[]
  for (r,w),(ps,ns,cs,us) in self.g.items():
   p,n,c,u=(np.concatenate(x) for x in (ps,ns,cs,us));t=len(p)//9
   assert t and len(n)==len(p) and len(c)==len(p) and len(u)==t*6
   groups.append(dict(role=r,wheel=w,triangles=t,position=enc(p.tobytes()),normal=enc(n.tobytes()),color=enc(c.tobytes()),uv=enc(u.tobytes())))
  total=sum(x['triangles'] for x in groups)
  payload=dict(format=1,id='m5',lod=self.lod,units='m',orientation='x-right-y-up-z-tail',groups=groups)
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
