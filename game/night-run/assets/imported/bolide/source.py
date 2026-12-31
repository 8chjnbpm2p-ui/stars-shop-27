"""Six independently authored, stylized sport-car shapes, Night Run.
No downloaded geometry, trademark badges or game assets. Original profiles,
individual lights, intakes, silhouette, deck, wing, wheels and cabin shapes.
"""
from pathlib import Path
import sys, math, numpy as np
from scipy.interpolate import PchipInterpolator
from math import sin,cos,pi,sqrt
import base64,gzip,json
from collections import defaultdict
ROOT=Path(__file__).parent
ID=sys.argv[1] if len(sys.argv)>1 else 'bolide'
# normalized longitudinal position -1 to 1; widths and heights in metres.
# roof sections carry width and highest point, not a shared generic cabin.
DATA={
'c8':dict(L=2.345,W=1.015,wb=2.72,R=.343,front=.24,rear=.18,roof=[(-.56,.76,.79),(-.46,.69,.94),(-.23,.56,1.19),(-.05,.54,1.235),(.15,.56,1.226),(.34,.64,1.12),(.51,.76,.92),(.66,.83,.88)],body=[(-1,.74,.58,.21),(-.94,.88,.65,.16),(-.82,.96,.74,.145),(-.62,1.00,.84,.145),(-.41,.953,.844,.15),(-.10,.938,.84,.145),(.16,.96,.83,.145),(.37,1.00,.885,.15),(.60,1.015,.94,.155),(.81,.99,.91,.16),(.94,.88,.88,.205),(1,.83,.83,.25)], glass=(-.56,-.17,.24,.59),door=(-.43,.30),style='angular',wing=(.91,1.055,.96,.16)),
'viper':dict(L=2.23,W=.985,wb=2.51,R=.34,front=.25,rear=.21,roof=[(-.16,.75,.86),(-.07,.65,1.035),(.12,.55,1.19),(.29,.535,1.24),(.46,.55,1.225),(.61,.61,1.135),(.76,.725,.945)],body=[(-1,.67,.64,.23),(-.94,.85,.69,.16),(-.78,.965,.78,.15),(-.54,.975,.86,.135),(-.29,.925,.88,.14),(0,.895,.86,.14),(.28,.92,.875,.14),(.55,.985,.92,.15),(.72,.975,.92,.16),(.91,.89,.86,.20),(1,.78,.80,.245)],glass=(-.16,.19,.48,.73),door=(-.10,.49),style='viper',wing=(.91,1.285,1.025,.23)),
'gt3':dict(L=2.285,W=.95,wb=2.457,R=.34,front=.31,rear=.29,roof=[(-.45,.748,.835),(-.34,.68,1.012),(-.15,.57,1.225),(.04,.554,1.30),(.22,.57,1.289),(.42,.615,1.21),(.62,.689,1.067),(.84,.77,.94)],body=[(-1,.61,.59,.23),(-.93,.75,.67,.16),(-.82,.865,.79,.14),(-.59,.93,.91,.14),(-.36,.913,.90,.145),(-.10,.871,.865,.145),(.20,.897,.885,.145),(.44,.94,.935,.15),(.60,.95,.963,.165),(.81,.905,.90,.18),(.94,.81,.84,.22),(1,.71,.78,.255)],glass=(-.45,-.06,.37,.77),door=(-.28,.40),style='porsche',wing=(.82,1.38,1.02,.285)),
'sf90':dict(L=2.355,W=.986,wb=2.65,R=.337,front=.29,rear=.22,roof=[(-.53,.75,.76),(-.40,.66,.96),(-.17,.548,1.165),(.03,.528,1.205),(.18,.54,1.20),(.37,.62,1.055),(.57,.79,.865),(.68,.82,.84)],body=[(-1,.70,.54,.19),(-.94,.85,.62,.145),(-.80,.94,.74,.138),(-.55,.982,.815,.135),(-.36,.945,.80,.135),(-.08,.915,.785,.135),(.19,.95,.795,.135),(.55,.986,.895,.145),(.74,.968,.895,.16),(.92,.86,.805,.20),(1,.77,.77,.225)],glass=(-.53,-.13,.21,.62),door=(-.45,.42),style='sf90',wing=None),
'jesko':dict(L=2.305,W=1.015,wb=2.7,R=.344,front=.30,rear=.22,roof=[(-.52,.77,.79),(-.37,.63,1.038),(-.14,.57,1.18),(.08,.55,1.21),(.26,.58,1.17),(.46,.66,1.04),(.60,.76,.90)],body=[(-1,.67,.52,.17),(-.95,.82,.62,.13),(-.79,.955,.73,.12),(-.58,1.01,.83,.13),(-.36,.955,.825,.13),(-.08,.91,.79,.13),(.16,.925,.80,.13),(.40,1.0,.875,.145),(.64,1.015,.92,.15),(.84,.96,.87,.175),(.94,.81,.78,.21),(1,.74,.75,.225)],glass=(-.52,-.12,.17,.55),door=(-.38,.43),style='jesko',wing=(.79,1.35,1.055,.33)),
'bolide':dict(L=2.38,W=1.035,wb=2.75,R=.355,front=.34,rear=.29,roof=[(-.48,.56,.73),(-.34,.45,.94),(-.11,.39,1.12),(.08,.38,1.145),(.26,.40,1.105),(.46,.49,.93),(.67,.57,.79)],body=[(-1,.68,.46,.13),(-.94,.84,.50,.12),(-.77,.99,.72,.115),(-.57,1.035,.85,.12),(-.37,.92,.72,.13),(-.12,.81,.67,.145),(.14,.83,.69,.145),(.38,.96,.79,.12),(.59,1.035,.88,.115),(.79,.98,.82,.14),(.93,.82,.69,.17),(1,.75,.66,.21)],glass=(-.48,-.10,.18,.57),door=(-.37,.39),style='bolide',wing=(.83,1.35,1.10,.33))
}
cfg=DATA[ID];L,W,R=cfg['L'],cfg['W'],cfg['R'];miny,maxy=-L,L
OUTPUT=ROOT/(ID+'-model');OUTPUT.mkdir(exist_ok=True)
sections=np.array(cfg['body']);sections[:,0]*=L
cabin=np.array(cfg['roof']);cabin[:,0]*=L
S=PchipInterpolator(sections[:,0],sections[:,1:],axis=0)
C=PchipInterpolator(cabin[:,0],cabin[:,1:],axis=0)
wheel_y=[-cfg['wb']/2,cfg['wb']/2];A=R+.027
COL={'coat':(255,255,255),'glass':(27,39,49),'trim':(24,27,30),'alloy':(111,118,123),'light':(153,17,25),'rubber':(24,26,29),'interior':(39,42,45),'flat':(142,150,156),'lens':(157,171,182),'carbon':(34,37,42)}
def xyz(p):return np.array((p[0],p[2],p[1]),float)
def enc(data):return base64.b64encode(data).decode('ascii')
def safe_norm(x):return x/np.maximum(np.linalg.norm(x,axis=-1,keepdims=True),1e-12)
def frac01(x):return min(1,max(0,x))
def sec(y):return S(float(np.clip(y,miny,maxy)))
def width(y,z):
 w,t,b=sec(y);q=frac01((z-b)/(t-b))
 # different lower sill and shoulder cross sections; all smooth.
 carve=.055 if ID=='bolide' else .035 if ID in ('c8','sf90','jesko') else .013
 return w-.092*(1-q)**4-.091*q**7-carve*math.exp(-((q-.50)/.23)**2)*math.exp(-((y-.08)/.76)**2)
def long(y,x):
 w,_,_=sec(y);u=min(1,abs(x)/w)
 f=max(0,1-(y+L)/.66);b=max(0,1-(L-y)/.47)
 return y+cfg['front']*f*f*u**2.1-cfg['rear']*b*b*u**2.6
def arch(y):
 out=.12
 for cy in wheel_y:
  d=y-cy
  if abs(d)<A:out=max(out,R+sqrt(max(0,A*A-d*d)))
 return out
def side(y,v,s):
 w,t,b=sec(y);lo=max(b,arch(y));z=lo+(t-lo)*v;x=s*width(y,z)
 return x,long(y,x),z
def deck(y,u):
 w,t,_=sec(y);x=width(y,t)*u
 f=.065 if ID=='gt3' else .033
 z=t+.028*(1-u*u)+f*math.exp(-((abs(u)-.78)/.21)**2)*math.exp(-((y-wheel_y[0])/.74)**2)
 return x,long(y,x),z
def roof(y,u):
 w,h=C(np.clip(y,cabin[0,0],cabin[-1,0]));_,t,_=sec(y);cr=.044*frac01((h-t)/.32)
 return w*u,long(y,w*u),h-cr*abs(u)**3
def cabin_side(y,v,s):
 _,t,_=sec(y);xt,_,zt=roof(y,s);xb=width(y,t);x=s*(xb*(1-v)+abs(xt)*v+.005*sin(pi*v))
 return x,long(y,x),t*(1-v)+zt*v
def cap(u,z,front=True,off=0):
 y=-L if front else L;w,t,b=sec(y);x=width(y,min(t,z))*u;q=frac01((z-b)/(t-b))
 bulge=(.090 if ID=='c8' else .050 if ID=='sf90' else .04)*sin(pi*q)*(1-abs(u)**1.4)
 return x,long(y,x)-(1 if front else -1)*(bulge+off),z
def cap_grid(u,v,front):
 y=-L if front else L;_,t,b=sec(y);z=b+(deck(y,u)[2]-b)*v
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
  cx=s*(W-.145);cz=R
  k=R/.326
  def revol(profile,role,color=None,N=60):
   pts=[];f=[];N=max(12,self.n(N,12))
   for x,r in profile:
    for i in range(N):
     a=2*pi*i/N;pts.append((cx+s*x*k,cy+r*k*cos(a),cz+r*k*sin(a)))
   for j in range(len(profile)-1):
    for i in range(N):
     a=j*N+i;b=j*N+(i+1)%N;c=(j+1)*N+i;d=(j+1)*N+(i+1)%N;f.extend([(a,b,d),(a,d,c)])
   self.add(pts,f,role,True,color)
  revol([(-.116,.239),(-.113,.285),(-.094,.316),(-.06,.326),(.06,.326),(.094,.316),(.113,.285),(.116,.239),(-.116,.239)],'rubber')
  revol([(.03,.219),(.113,.224),(.119,.236),(.105,.243),(.027,.237),(.03,.219)],'alloy',(82,89,97),N=48)
  revol([(.033,0),(.033,.205),(.050,.205),(.050,0)],'flat',(64,69,75),N=40)
  revol([(.05,0),(.09,.068),(.115,.062),(.121,0)],'alloy',(94,102,111),N=30)
  # ten narrow Y spokes in dark forged alloy, deliberately distinct from GTI.
  for i in range(5):
   a=2*pi*i/5
   pts=[]
   for r,t,x in [(0.052,-.15,.114),(.074,.10,.116),(.148,.10,.116),(.226,.047,.118),(.226,-.025,.118),(.145,-.057,.115)]:
    pts.append((cx+s*x*k,cy+r*k*cos(a+t),cz+r*k*sin(a+t)))
   self.add(pts,[(0,1,2),(0,2,5),(2,3,4),(2,4,5)],'alloy',True,(105,114,124),orientation=(s,0,0))
   p=[]
   for r,t,x in [(.14,-.035,.112),(.17,-.11,.115),(.228,-.17,.118),(.228,-.12,.118)]:p.append((cx+s*x*k,cy+r*k*cos(a+t),cz+r*k*sin(a+t)))
   self.add(p,[(0,1,2),(0,2,3)],'alloy',True,(105,114,124),orientation=(s,0,0))
  for i in range(5):
   a=2*pi*i/5;self.ell((cx+s*.122*k,cy+.044*k*cos(a),cz+.044*k*sin(a)),(.007,.009,.009),'trim',wheel=True,seg=10,rings=8)
 def poly(self,poly,fn,role,orientation,color=None):
  # Smooth, surface-conforming polygon, triangulated in rings.
  center=np.mean(poly,axis=0);edge=[];steps=max(2,self.n(6,2))
  for i,(u,v) in enumerate(poly):
   U,V=poly[(i+1)%len(poly)]
   for j in range(steps):
    t=j/steps;edge.append((u*(1-t)+U*t,v*(1-t)+V*t))
  rings=max(2,self.n(4,2));pts=[fn(*center)];f=[];N=len(edge)
  for k in range(1,rings+1):pts.extend(fn(center[0]+(u-center[0])*k/rings,center[1]+(v-center[1])*k/rings) for u,v in edge)
  for j in range(N):f.append((0,1+j,1+(j+1)%N))
  for k in range(rings-1):
   for j in range(N):
    a=1+k*N+j;b=1+k*N+(j+1)%N;c=a+N;d=b+N;f.extend([(a,b,d),(a,d,c)])
  self.add(pts,f,role,color=color,orientation=orientation)
 def build(self):
  start,end=cabin[0,0],cabin[-1,0];g0,g1,g2,g3=[x*L for x in cfg['glass']]
  sty=cfg['style'];frontTop=sec(-L)[1];rearTop=sec(L)[1]
  for s in (-1,1):
   ys=sorted(set(np.linspace(-L,L,self.n(126,32)+1).tolist()+[cy+A*cos(pi*i/self.n(28,8)) for cy in wheel_y for i in range(self.n(28,8)+1)]))
   n=self.n(14,5);pts=[side(y,j/n,s) for y in ys for j in range(n+1)];f=[]
   for i in range(len(ys)-1):
    for j in range(n):
     a=i*(n+1)+j;b=a+1;c=a+n+1;d=c+1;f.extend([(a,b,d),(a,d,c)])
   self.add(pts,f,'coat',orientation=(s,0,0))
   # wheel wells / skirt, around the open arch.
   for cy in wheel_y:
    pts=[]
    for a in np.linspace(0,pi,self.n(38,12)+1):
     y=cy+A*cos(a);z=R+A*sin(a);x=s*(width(y,z)-.005);pts.append((x,long(y,x),z))
    self.tube(pts,.011,'trim',n=9)
    self.grid(lambda a,b:(s*(width(cy+A*cos(pi*a),R+A*sin(pi*a))-.085*b),cy+A*cos(pi*a),R+A*sin(pi*a)),'trim',38,4,orientation=(0,0,-1))
    self.wheel(s,cy)
   # side sill and line around door.
   y0=wheel_y[0]+A+.03;y1=wheel_y[1]-A-.03
   self.grid(lambda a,b:(s*(width(y0+(y1-y0)*a,.15+.07*b)+.009),y0+(y1-y0)*a,.15+.07*b),'carbon',32,5,orientation=(s,0,0))
   for y in [d*L for d in cfg['door']]:
    _,t,b=sec(y);lo=max(b+.08,arch(y)+.02);pts=[]
    for i in range(self.n(24,8)+1):
     v=i/self.n(24,8);z=lo+(t-lo)*v;yy=y+.095*(1-v);x=s*(width(yy,z)+.006);pts.append((x,long(yy,x),z))
    self.tube(pts,.0045,'trim')
   y=cfg['door'][1]*L-.10;t=sec(y)[1];z=t-.105;x=s*(width(y,z)+.009)
   self.ell((x,y,z),(.012,.080,.013),'trim',seg=16,rings=8)
   # Side inlet architecture: mid-engine C8, SF90, Jesko and Bolide differ.
   def sd(y,z,off=.009):x=s*(width(y,z)+off);return x,long(y,x),z
   if sty in ('angular','sf90','jesko','bolide'):
    profiles={'angular':[(.13,.38),(.54,.36),(.69,.70),(.43,.83),(.21,.70)],
              'sf90':[(.22,.48),(.64,.42),(.72,.71),(.38,.78)],
              'jesko':[(.12,.35),(.63,.29),(.67,.71),(.39,.83),(.21,.59)],
              'bolide':[(-.11,.28),(.53,.22),(.73,.70),(.27,.68)]}
    P=[(a*L,z) for a,z in profiles[sty]]
    # trim stays within available side panels and does not cover wheel space.
    P=[(min(wheel_y[1]-A-.03,y),max(arch(min(wheel_y[1]-A-.03,y))+.018,min(sec(min(wheel_y[1]-A-.03,y))[1]-.025,z))) for y,z in P]
    self.poly(P,sd,'trim',(s,0,0))
    # inlet lip/tapered strake, from a real edge of the panel
    self.tube([sd(y,z,.019) for y,z in P[:3]],.016,'coat',n=9)
   if sty=='viper':
    y=wheel_y[0]+A+.14
    P=[(y,.45),(y+.33,.43),(y+.29,.69),(y+.03,.73)]
    self.poly(P,sd,'trim',(s,0,0))
    for u in (.065,.14,.22):
     self.tube([sd(y+u+t*.08,.47+t*.20,.02) for t in np.linspace(0,1,self.n(10,5))],.007,'flat',(100,103,108))
    self.tube([sd(-.36,.228,.024),sd(.25,.228,.024)],.067,'alloy',(101,108,115),n=13)
    self.ell(sd(.25,.228,.025),(.06,.022,.058),'trim',seg=15,rings=8)
   if sty=='porsche':
    for j in range(3):
     y=wheel_y[0]-.17+j*.10
     self.tube([tuple(np.array(deck(y,u))+np.array([0,0,.013])) for u in [s*.67,s*.79,s*.89]],.014,'trim')
   # glass strips and slant pillar.
   self.grid(lambda a,b:cabin_side(start+(end-start)*a,.11*b,s),'coat',50,4,orientation=(s,0,0))
   self.grid(lambda a,b:cabin_side(start+(end-start)*a,.91+.09*b,s),'coat',50,4,orientation=(s,0,0))
   B=g2-.08
   for a,b,r in [(start,g0+.11,'coat'),(g0+.11,B,'glass'),(B,B+.062,'trim'),(B+.062,g3-.09,'glass'),(g3-.09,end,'coat')]:
    if b>a:self.grid(lambda u,v:cabin_side(a+(b-a)*u,.11+.8*v,s),r,30,12,orientation=(s,0,0))
   yy=start+.25;z=sec(yy)[1]+.085
   mount=cabin_side(yy,.12,s);outx=s*(W+.006)
   self.tube([mount,(outx,yy,z+.018)],.024,'trim',n=10)
   self.ell((s*(W-.15),yy,z),(.072,.040,.032),'trim',seg=14,rings=8)
   self.ell((s*(W+.033),yy,z+.035),(.112,.091,.044),'coat',seg=22,rings=10)
   self.ell((s*(W+.034),yy+.069,z+.035),(.078,.012,.03),'glass',seg=18,rings=8)
  # body top, compound-curved windshield and center roof.
  self.grid(lambda a,b:deck(-L+(start+L)*a,2*b-1),'coat',58,38,orientation=(0,0,1))
  self.grid(lambda a,b:deck(end+(L-end)*a,2*b-1),'coat',42,34,orientation=(0,0,1))
  for a,b,r in [(start,g1,'glass'),(g1,g2,'coat'),(g2,g3,'glass'),(g3,end,'coat')]:
   if b>a:self.grid(lambda u,v:roof(a+(b-a)*u,2*v-1),r,32,34,orientation=(0,0,1))
  for y in (start,end):self.grid(lambda a,b:tuple(np.array(deck(y,2*a-1))*(1-b)+np.array(roof(y,2*a-1))*b),'coat',32,3)
  for fr in (True,False):self.grid(lambda a,b:cap_grid(2*a-1,b,fr),'coat',40,24,orientation=(0,-1 if fr else 1,0))
  self.box_round((0,0,.235),(W*.67,L*.80,.075),'interior')
  def patch(p,role,fr=True,off=.02,color=None):
   self.poly(p,lambda u,z:cap(u,z,fr,off),role,(0,-1 if fr else 1,0),color)
  def top(p,role,s=1,off=.012,color=None):
   self.poly(p,lambda y,u:tuple(np.array(deck(y*L,s*u))+np.array([0,0,off])),role,(0,0,1),color)
  def normalized(p,s,fr=True):
   w,t,b=sec(-L if fr else L);return [(s*u,b+(t-b)*z) for u,z in p]
  def face_z(z,fr=True):
   _,t,b=sec(-L if fr else L);return b+(t-b)*z
  # Individual front fascia. Black vents and splitter are layered above the painted shell.
  fronts={
   'angular':[(-.69,.72),(.69,.72),(.76,.50),(.57,.15),(-.57,.15),(-.76,.50)],
   'viper':[(-.64,.73),(.64,.73),(.71,.43),(.42,.17),(-.42,.17),(-.71,.43)],
   'porsche':[(-.50,.62),(.50,.62),(.57,.18),(-.57,.18)],
   'sf90':[(-.70,.66),(.70,.66),(.81,.40),(.61,.15),(-.61,.15),(-.81,.40)],
   'jesko':[(-.52,.75),(.52,.75),(.63,.21),(-.63,.21)],
   'bolide':[(-.60,.86),(.60,.86),(.55,.40),(-.55,.40)]}
  patch(normalized(fronts[sty],1),'trim',True,.034)
  for s in (-1,1):
   p=[(.61,.71),(.98,.85),(.96,.38),(.80,.14),(.68,.28)] if sty in ('angular','jesko','sf90','bolide') else [(.57,.63),(.94,.66),(.92,.38),(.66,.34)]
   patch(normalized(p,s),'trim',True,.027)
   for z in (.43,.50):
    self.tube([cap(s*u,face_z(z),True,.041) for u in np.linspace(.68,.89,self.n(14,5))],.0045,'flat',(74,79,87))
   # headlights are projected onto true hood curvature with distinct silhouettes.
   if sty=='porsche':
    def head(a,b,off=.012):
     theta=2*pi*a; yy=(-.72+.125*sin(theta)*b)*L;u=s*(.78+.161*cos(theta)*b)
     return tuple(np.array(deck(yy,u))+np.array([0,0,off]))
    self.grid(lambda a,b:head(a,b),'trim',36,11,orientation=(0,0,1))
    self.grid(lambda a,b:head(a,b*.90,.018),'flat',36,9,orientation=(0,0,1),color=(92,109,128))
    self.tube([head(a,.75,.025) for a in np.linspace(0,1,self.n(42,14)+1)],.006,'flat',(224,237,249))
    for u in (-.04,.04):
     self.ell(tuple(np.array(head(.25,0,.027))+np.array([s*u,0,0])),(.024,.032,.012),'flat',(206,222,232),seg=14,rings=8)
   else:
    lamps={
     'angular':[(-.95,.81),(-.86,.93),(-.62,.84),(-.77,.67),(-.92,.59)],
     'viper':[(-.94,.78),(-.84,.90),(-.56,.84),(-.58,.69),(-.81,.58)],
     'sf90':[(-.965,.78),(-.86,.95),(-.67,.91),(-.75,.84),(-.93,.61)],
     'jesko':[(-.95,.80),(-.86,.94),(-.63,.84),(-.70,.77),(-.88,.80),(-.93,.61)],
     'bolide':[(-.94,.79),(-.86,.96),(-.72,.90),(-.78,.73),(-.91,.62)]}
    P=lamps[sty];top(P,'trim',s,.012)
    Q=np.array(P);mean=Q.mean(axis=0);Q.tolist()
    top((mean+.78*(Q-mean)).tolist(),'flat',s,.020,(81,95,111))
    line=[P[0],P[1],P[2]] if sty!='viper' else [P[0],P[1],P[2],P[3]]
    self.tube([tuple(np.array(deck(y*L,s*u))+np.array([0,0,.029])) for y,u in line],.008,'flat',(232,242,247),n=10)
    if sty=='bolide':
     for u1,u2 in ((.70,.89),(.89,.70)):
      self.tube([cap(s*u1,face_z(.52),True,.051),cap(s*u2,face_z(.81),True,.051)],.013,'flat',(212,239,250))
    else:
     for y,u in (mean+.34*(Q[:2]-mean)):
      self.ell(tuple(np.array(deck(y*L,s*u))+np.array([0,0,.024])),(.026,.038,.008),'flat',(164,181,194),seg=14,rings=8)
   # rear light treatment is unique to each car.
   if sty=='angular':
    for lo,hi in ((.25,.49),(.57,.86)):
     p=[(lo,.81),(hi,.92),(hi+.04,.75),(lo,.70)]
     patch(normalized(p,s,False),'trim',False,.031)
     self.tube([cap(s*u,face_z(z,False),False,.052) for u,z in [p[0],p[1],p[2],p[3]]],.011,'light',(210,26,38))
   elif sty=='sf90':
    for lo,hi in ((.23,.49),(.55,.85)):
     p=[(lo,.91),(hi,.91),(hi,.69),(lo,.69)]
     patch(normalized(p,s,False),'trim',False,.026)
     self.tube([cap(s*u,face_z(z,False),False,.049) for u,z in p+[p[0]]],.012,'light',(206,20,31))
   elif sty=='porsche':
    p=[(.04,.91),(.95,.97),(.95,.88),(.04,.84)]
    patch(normalized(p,s,False),'light',False,.030)
    self.tube([cap(s*u,face_z(z,False),False,.043) for u,z in [(.02,.90),(.48,.91),(.96,.95)]],.008,'flat',(211,44,50))
   elif sty=='viper':
    p=[(.33,.86),(.94,.93),(.98,.81),(.80,.73),(.33,.73)]
    patch(normalized(p,s,False),'trim',False,.028)
    self.tube([cap(s*u,face_z(z,False),False,.049) for u,z in p[:4]],.014,'light',(213,22,31))
   elif sty=='jesko':
    p=[(.25,.78),(.94,.95),(.93,.77),(.58,.68)]
    patch(normalized(p,s,False),'trim',False,.033)
    self.tube([cap(s*u,face_z(z,False),False,.045) for u,z in p],.013,'light',(219,28,35))
   else:
    p=[(.49,.55),(.93,.93),(.88,.55),(.54,.93)]
    for a,b in ((p[0],p[1]),(p[2],p[3])):
     self.tube([cap(s*a[0],face_z(a[1],False),False,.052),cap(s*b[0],face_z(b[1],False),False,.052)],.016,'light',(236,28,43))
  # Functional visual undertrays and rear diffuser / exhausts.
  def split(a,b):
   u=2*a-1;xx=width(-L,sec(-L)[2])*u
   yy=long(-L,xx)-.078+.19*b
   zz=sec(-L)[2]-.045+.019*b
   return xx,yy,zz
  self.grid(split,'carbon',38,7,orientation=(0,0,1))
  self.tube([split(a,0) for a in np.linspace(0,1,self.n(40,12)+1)],.013,'carbon')
  patch(normalized([(-.82,.57),(.82,.57),(.88,.37),(.57,.27),(-.57,.27),(-.88,.37)],1,False),'carbon',False,.055)
  for x in np.linspace(-W*.64,W*.64,5 if sty!='bolide' else 7):
   self.box_round((x,L-.16,.225),(.012,.18,.055),'carbon',ex=.25)
  ex={'angular':[-.52,-.37,.37,.52],'viper':[],'porsche':[-.12,.12],'sf90':[-.22,.22],'jesko':[0],'bolide':[-.12,.12]}
  for x in ex[sty]:
   z=rearTop*.49 if sty in ('angular','sf90','jesko','bolide') else .31
   self.tube([(x,L-.07,z),(x,L+.031,z)],.045 if sty!='jesko' else .084,'alloy',(142,151,159),n=14)
   self.ell((x,L+.036,z),(.035 if sty!='jesko' else .07,.006,.035 if sty!='jesko' else .053),'trim',seg=18,rings=10)
  # distinct hood vents and engine cover: no flat pasted panel texture.
  hood={
   'angular':[[(-.84,.13),(-.55,.24),(-.50,.37),(-.72,.29)]],
   'viper':[[(-.80,.21),(-.33,.25),(-.31,.42),(-.78,.42)],[(-.51,.60),(-.31,.62),(-.31,.74),(-.47,.76)]],
   'porsche':[[(-.86,.28),(-.67,.22),(-.65,.51),(-.84,.57)]],
   'sf90':[[(-.82,.13),(-.54,.31),(-.52,.46),(-.71,.25)]],
   'jesko':[[(-.86,.28),(-.57,.35),(-.55,.59),(-.73,.50)]],
   'bolide':[[(-.98,.12),(-.55,.27),(-.49,.64),(-.88,.56)]]}
  for s in (-1,1):
   for p in hood[sty]:
    top(p,'carbon',s,.016)
    if sty in ('viper','porsche','bolide'):
     for yy in np.linspace(p[0][0]+.04,p[1][0]-.025,4):
      self.tube([tuple(np.array(deck(yy*L,s*u))+np.array([0,0,.024])) for u in [p[0][1],p[2][1]]],.005,'flat',(76,83,91))
  if sty in ('angular','sf90','jesko','bolide'):
   for s in (-1,1):
    a=min(.96,end/L+.045);b=.96
    if a<b:
     top([(a,.24),(b,.33),(b,.64),(a,.50)],'carbon',s,.014)
     for yy in np.linspace(a+.02,b-.015,5):
      self.tube([tuple(np.array(deck(yy*L,s*u))+np.array([0,0,.026])) for u in (.30,.55)],.005,'flat',(80,87,94))
  if cfg['wing']:
   y,h,wide,depth=cfg['wing'];y*=L
   # airfoil section with swept outer ends, camber, proper thickness and end plates.
   def foil(a,b):
    x=wide*(2*a-1);u=abs(2*a-1);t=2*pi*b
    yy=y+.05*u*u+depth*cos(t)
    zz=h+.055*u**2+.038*sin(t)+.026*cos(t)
    if sty=='jesko':zz+=.045*math.exp(-((u-.8)/.22)**2);yy+=.10*u
    return x,yy,zz
   self.grid(foil,'carbon',36,20,orientation=(0,0,1))
   for s in (-1,1):
    x=s*(wide-.018)
    if sty in ('viper','bolide'):self.box_round((x,y,h+.018),(.024,depth+.025,.105),'carbon',ex=.22)
    if sty=='porsche':
     self.tube([(s*.49,y+.18,sec(min(L,y+.18))[1]),(s*.49,y+.07,h+.14),(s*.49,y-.03,h+.052)],.032,'carbon',n=10)
    elif sty=='jesko':
     self.tube([(s*.39,y+.10,sec(min(L,y+.10))[1]),(s*.36,y-.03,h-.03)],.044,'carbon',n=10)
    else:self.tube([(s*.56,y-.05,sec(y-.05)[1]),(s*.60,y+.035,h-.025)],.040,'carbon',n=11)
  # Central fin (Bolide only), full length intake snorkel and front aero blades.
  if sty=='bolide':
   self.add([(0,.20*L,1.115),(0,.40*L,1.365),(0,.97*L,1.33),(0,.98*L,.69)],[(0,1,2),(0,2,3),(2,1,0),(3,2,0)],'carbon')
   self.ell((0,.23*L,1.13),(.14,.26,.075),'trim',seg=20,rings=12)
   for s in (-1,1):
    for y in (-L+.19,-L+.40):
     self.box_round((s*.89,y,.265),(.17,.07,.025),'carbon',ex=.22)
  # interior follows the individual canopy midpoint.
  cy=(g1+g2)/2;ch=C(cy)[1]
  for s in (-1,1):
   self.box_round((s*.30,cy-.12,.48),(.184,.25,.065),'interior')
   self.box_round((s*.30,cy+.13,.65),(.18,.075,.19),'interior',(48,49,55))
   self.box_round((s*.30,cy+.18,min(ch-.11,.90)),(.095,.06,.07),'interior')
  self.box_round((0,cy-.49,.72),(.56,.17,.069),'interior')
  self.tube([(-.30+.13*cos(a),cy-.33-.035*sin(a),.80+.12*sin(a)) for a in np.linspace(0,2*pi,self.n(30,12)+1)],.016,'interior')
 def write(self):
  groups=[]
  for (r,w),(ps,ns,cs,us) in self.g.items():
   p,n,c,u=(np.concatenate(x) for x in (ps,ns,cs,us));t=len(p)//9
   assert t and len(n)==len(p) and len(c)==len(p) and len(u)==t*6
   groups.append(dict(role=r,wheel=w,triangles=t,position=enc(p.tobytes()),normal=enc(n.tobytes()),color=enc(c.tobytes()),uv=enc(u.tobytes())))
  total=sum(x['triangles'] for x in groups)
  return dict(format=1,id=ID,lod=self.lod,units='m',orientation='x-right-y-up-z-tail',groups=groups),total
for lod,budget in enumerate([4500,18000,48000]):
 factor=[.31,.63,1.0][lod]
 for attempt in range(12):
  m=Mesh(lod);m.d=factor;m.build();p,count=m.write()
  if count<=budget:break
  factor*=max(.70,min(.94,sqrt(budget/count)*.96))
 else:raise RuntimeError('budget exceeded')
 (OUTPUT/f'lod{lod}.nrmesh.json.gz').write_bytes(gzip.compress(json.dumps(p,separators=(',',':')).encode(),mtime=0))
 print(ID,lod,count,flush=True)
