"""Independent original RS6 Avant-inspired performance wagon artwork.
Manually authored geometry, no imported mesh or texture. No badges.
Approximate dimensions 4.995 × 1.95 × 1.49m; wheelbase 2.93m.
"""
import base64,gzip,json,math,pathlib,sys
from collections import defaultdict
import numpy as np
from scipy.interpolate import PchipInterpolator
from math import sin,cos,pi,sqrt
ROOT=pathlib.Path(__file__).parent
OUTPUT=ROOT/'rs6-model'
OUTPUT.mkdir(exist_ok=True)
sections=np.array([
(-2.4975,.808,.854,.220),(-2.42,.880,.895,.183),(-2.25,.939,.938,.155),(-2.02,.970,.961,.153),(-1.73,.978,.988,.151),(-1.40,.975,1.005,.155),(-1.03,.938,1.023,.159),(-.65,.926,1.037,.16),(-.25,.929,1.043,.161),(.35,.947,1.058,.16),(.83,.974,1.064,.16),(1.29,.977,1.081,.165),(1.63,.970,1.087,.176),(1.94,.945,1.081,.184),(2.20,.915,1.069,.21),(2.34,.866,1.045,.25),(2.4975,.815,1.019,.285)])
S=PchipInterpolator(sections[:,0],sections[:,1:],axis=0)
cabin=np.array([(-1.00,.839,1.029),(-.78,.769,1.205),(-.48,.706,1.385),(-.20,.692,1.467),(.18,.694,1.490),(.65,.708,1.480),(1.12,.726,1.463),(1.55,.747,1.442),(1.83,.768,1.406),(2.05,.783,1.315),(2.27,.811,1.170),(2.4975,.835,1.019)])
C=PchipInterpolator(cabin[:,0],cabin[:,1:],axis=0)
wheel_y=[-1.465,1.465]
COL={'coat':(255,255,255),'glass':(27,39,49),'trim':(24,27,30),'alloy':(111,118,123),'light':(153,17,25),'rubber':(24,26,29),'interior':(39,42,45),'flat':(142,150,156),'lens':(157,171,182),'carbon':(34,37,42)}
def xyz(p):return np.array((p[0],p[2],p[1]),float)
def enc(data):return base64.b64encode(data).decode('ascii')
def safe_norm(x):
 n=np.linalg.norm(x,axis=-1,keepdims=True)
 return x/np.maximum(n,1e-12)
def frac01(x):return min(1,max(0,x))
def sec(y):return S(float(np.clip(y,-2.4975,2.4975)))
def width(y,z):
 w,t,b=sec(y);q=frac01((z-b)/(t-b))
 # narrower doors and a pronounced rear shoulder flare
 f=math.exp(-((y-1.42)/.48)**2)+.55*math.exp(-((y+1.46)/.43)**2)
 return w-.089*(1-q)**4-.086*q**7+.027*f*sin(pi*q)**2-.016*math.exp(-((q-.60)/.12)**2)-.012*math.exp(-((q-.35)/.14)**2)*math.exp(-((y-.0)/.9)**2)
def long(y,x):
 w,_,_=sec(y);u=min(1,abs(x)/w);f=max(0,1-(y+2.4975)/.43);b=max(0,1-(2.4975-y)/.35)
 return y+.227*f*f*u**2.2-.165*b*b*u**2.4
def arch(y):
 out=.153
 for cy in wheel_y:
  a=y-cy
  if abs(a)<.391:out=max(out,.358+sqrt(max(0,.391**2-a*a)))
 return out
def side(y,v,s):
 w,t,b=sec(y);lo=max(b,arch(y));z=lo+(t-lo)*v;x=s*width(y,z)
 return (x,long(y,x),z)
def deck(y,u):
 w,t,_=sec(y);x=width(y,t)*u;z=t+.045*(1-u*u)+.025*math.exp(-((abs(u)-.65)/.11)**2)*math.exp(-((y+1.54)/.7)**2)
 return (x,long(y,x),z)
def roof(y,u):
 w,h=C(np.clip(y,-.74,2.4975));_,t,_=sec(y);cr=.045*frac01((h-t)/.35)
 return (w*u,long(y,w*u),h-cr*abs(u)**3)
def cabin_side(y,v,s):
 _,t,_=sec(y);xt,_,zt=roof(y,s);xb=width(y,t)
 x=s*(xb*(1-v)+abs(xt)*v+.005*sin(pi*v))
 return (x,long(y,x),t*(1-v)+zt*v)
def cap(u,z,front=True,off=0):
 y=(-2.4975 if front else 2.4975);w,t,b=sec(y);x=width(y,min(t,z))*u;q=frac01((z-b)/(t-b))
 bulge=(.029*sin(pi*q)+(0 if front else .035*math.exp(-((q-.39)/.22)**2)*sin(pi*q)))*(1-u*u)
 return (x,long(y,x)-(1 if front else -1)*(bulge+off),z)
def cap_grid(u,v,front):
 y=-2.4975 if front else 2.4975;_,t,b=sec(y);z=b+((deck(y,u)[2] if front else t)-b)*v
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
  cx=s*.852;cz=.358
  def revol(profile,role,color=None,N=60):
   pts=[];f=[];N=max(12,self.n(N,12))
   for x,r in profile:
    for i in range(N):
     a=2*pi*i/N;pts.append((cx+s*x,cy+r*cos(a),cz+r*sin(a)))
   for j in range(len(profile)-1):
    for i in range(N):
     a=j*N+i;b=j*N+(i+1)%N;c=(j+1)*N+i;d=(j+1)*N+(i+1)%N;f.extend([(a,b,d),(a,d,c)])
   self.add(pts,f,role,True,color)
  revol([(-.129,.274),(-.128,.314),(-.109,.349),(-.074,.358),(.074,.358),(.109,.349),(.128,.314),(.129,.274),(-.129,.274)],'rubber')
  revol([(.03,.252),(.125,.255),(.133,.273),(.118,.278),(.027,.272),(.03,.252)],'alloy',(82,89,97),N=48)
  revol([(.033,0),(.033,.233),(.050,.233),(.050,0)],'flat',(64,69,75),N=40)
  revol([(.05,0),(.09,.068),(.131,.062),(.135,0)],'alloy',(94,102,111),N=30)
  # ten narrow Y spokes in dark forged alloy, deliberately distinct from GTI.
  for i in range(5):
   a=2*pi*i/5
   pts=[]
   for r,t,x in [(.051,-.20,.127),(.084,.17,.129),(.16,.23,.130),(.263,.16,.131),(.274,.075,.133),(.164,-.06,.129)]:
    pts.append((cx+s*x,cy+r*cos(a+t),cz+r*sin(a+t)))
   self.add(pts,[(0,1,2),(0,2,5),(2,3,4),(2,4,5)],'alloy',True,(176,184,194),orientation=(s,0,0))
   p=[]
   for r,t,x in [(.14,-.035,.127),(.185,-.17,.130),(.267,-.23,.132),(.270,-.14,.133)]:p.append((cx+s*x,cy+r*cos(a+t),cz+r*sin(a+t)))
   self.add(p,[(0,1,2),(0,2,3)],'alloy',True,(176,184,194),orientation=(s,0,0))
  for i in range(5):
   a=2*pi*i/5;self.ell((cx+s*.136,cy+.044*cos(a),cz+.044*sin(a)),(.007,.009,.009),'trim',wheel=True,seg=10,rings=8)
 def build(self):
  for s in (-1,1):
   ys=sorted(set(np.linspace(-2.4975,2.4975,self.n(134,35)+1).tolist()+[c+.391*cos(pi*i/self.n(32,8)) for c in wheel_y for i in range(self.n(32,8)+1)]))
   n=self.n(14,5);pts=[side(y,j/n,s) for y in ys for j in range(n+1)];f=[]
   for i in range(len(ys)-1):
    for j in range(n):
     a=i*(n+1)+j;b=a+1;c=a+n+1;d=c+1;f.extend([(a,b,d),(a,d,c)])
   self.add(pts,f,'coat',orientation=(s,0,0))
   # unique long single-door side with rear fixed quarter window and pronounced wide fenders.
   for y in (-.91,.14,1.25):
    _,t,b=sec(y);lo=max(b+.065,arch(y)+.026);pts=[]
    for i in range(self.n(28,8)+1):
     v=i/self.n(28,8);z=lo+(t-lo)*v;yy=y+.034*(1-v);x=s*(width(yy,z)+.0065);pts.append((x,long(yy,x),z))
    self.tube(pts,.0026,'trim',(38,41,46))
   for y in (-.20,.91):
    _,t,_=sec(y);z=t-.125;x=s*(width(y,z)+.014);self.ell((x,y,z),(.015,.083,.017),'coat',seg=20,rings=10)
   self.grid(lambda a,b: (s*(width(-1.09+2.28*a,.172+.075*b)+.010),-1.09+2.28*a,.172+.075*b),'carbon',48,6,orientation=(s,0,0))
   self.grid(lambda a,b:cabin_side(-1.00+3.4975*a,.09*b,s),'coat',62,4,orientation=(s,0,0))
   self.grid(lambda a,b:cabin_side(-1.00+3.4975*a,.92+.08*b,s),'coat',62,4,orientation=(s,0,0))
   for a,b,r in [(-1.00,-.78,'coat'),(-.78,.07,'glass'),(.07,.18,'trim'),(.18,1.14,'glass'),(1.14,1.25,'trim'),(1.25,1.88,'glass'),(1.88,2.4975,'coat')]:
    self.grid(lambda u,v:cabin_side(a+(b-a)*u,.09+.83*v,s),r,25,11,orientation=(s,0,0))
   self.ell((s*.921,-.65,1.10),(.063,.046,.039),'trim',seg=16,rings=10)
   self.ell((s*1.021,-.65,1.13),(.104,.095,.051),'carbon',seg=24,rings=12)
   self.ell((s*1.031,-.572,1.13),(.082,.012,.040),'glass',seg=20,rings=10)
   if s>0:self.tube([(width(1.48+.085*cos(a),.91+.078*sin(a))+.0065,1.48+.085*cos(a),.91+.078*sin(a)) for a in np.linspace(0,2*pi,self.n(32,12)+1)],.002,'trim')
   for cy in wheel_y:self.wheel(s,cy)
  self.grid(lambda a,b:deck(-2.4975+1.4975*a,2*b-1),'coat',50,32,orientation=(0,0,1))
  for a,b,r in [(-1.00,-.19,'glass'),(-.19,1.86,'coat'),(1.86,2.4975,'glass')]:self.grid(lambda u,v:roof(a+(b-a)*u,2*v-1),r,32,34,orientation=(0,0,1))
  self.grid(lambda a,b:tuple(np.array(deck(-1.00,2*a-1))*(1-b)+np.array(roof(-1.00,2*a-1))*b),'coat',30,3)
  for fr in (True,False):self.grid(lambda a,b:cap_grid(2*a-1,b,fr),'coat',36,24,orientation=(0,-1 if fr else 1,0))
  self.box_round((0,.0,.27),(.77,2.15,.078),'interior')
  def patch(poly,role,fr=True,off=.012,color=None):
   gu,gv=np.array(poly).mean(axis=0);edge=[];steps=max(3,self.n(6,2))
   for i,(u,v) in enumerate(poly):
    U,V=poly[(i+1)%len(poly)]
    for j in range(steps):
     t=j/steps;edge.append((u*(1-t)+U*t,v*(1-t)+V*t))
   rings=max(3,self.n(5,2));pts=[cap(gu,gv,fr,off)];f=[];N=len(edge)
   for k in range(1,rings+1):pts.extend(cap(gu+(u-gu)*k/rings,gv+(v-gv)*k/rings,fr,off) for u,v in edge)
   for j in range(N):f.append((0,1+j,1+(j+1)%N))
   for k in range(rings-1):
    for j in range(N):
     a=1+k*N+j;b=1+k*N+(j+1)%N;c=a+N;d=b+N;f.extend([(a,b,d),(a,d,c)])
   self.add(pts,f,role,color=color,orientation=(0,-1 if fr else 1,0))
  # Single-frame hexagonal honeycomb grille with black air curtains.
  hexpoly=[(-.55,.845),(.55,.845),(.70,.731),(.57,.335),(.47,.297),(-.47,.297),(-.57,.335),(-.70,.731)]
  patch(hexpoly,'trim',off=.026)
  self.tube([cap(u,z,True,.035) for u,z in hexpoly+[hexpoly[0]]],.008,'alloy',(115,127,140),n=8)
  if self.lod>=1:
   for row in range(8):
    for j in range(17):
     u=-.57+.069*j+(.034 if row%2 else 0);z=.342+.061*row
     edge=.5+.11*(1-abs(z-.7)/.41)
     if abs(u)>edge or (.56<z<.64 and abs(u)<.24):continue
     self.tube([cap(u+.034*cos(a),z+.031*sin(a),True,.044) for a in np.linspace(0,2*pi,7)],.0031,'alloy',(50,56,62),n=5)
  else:
   for z in [.36,.44,.52,.66,.74,.81]:self.tube([cap(u,z,True,.042) for u in np.linspace(-.47,.47,10)],.006,'flat',(47,53,59))
  patch([(-.24,.635),(.24,.635),(.24,.565),(-.24,.565)],'trim',off=.051)
  patch([(-.20,.624),(.20,.624),(.20,.578),(-.20,.578)],'flat',off=.056,color=(148,158,164))
  # Sculpted hood grooves, thin lower splitter and wagon roof rails.
  for s in (-1,1):
   self.tube([(x,Y,Z+.004) for x,Y,Z in [deck(y,s*(.81-.25*(y+2.32)/1.32)) for y in np.linspace(-2.32,-1,self.n(40,14))]],.0027,'trim')
   self.tube([(s*.61,y,roof(y,s*.82)[2]+.030) for y in np.linspace(-.08,1.65,self.n(42,15))],.013,'trim',n=8)
   for y in (.02,1.54):self.ell((s*.61,y,roof(y,s*.82)[2]+.013),(.029,.046,.025),'trim',seg=16,rings=8)
   H=PchipInterpolator([0,.24,.52,.78,1],np.array([[.745,.848],[.703,.866],[.732,.889],[.801,.930],[.867,.907]]),axis=0)
   def lamp(a,b,off):
    lo,hi=H(a);z=lo+(hi-lo)*b
    if a<=.55:return cap(s*(.59+.41*a/.55),z,True,off)
    y=-2.4975+.34*(a-.55)/.45;x=s*(width(y,z)+off);return (x,long(y,x),z)
   self.grid(lambda a,b:lamp(a,b,.025),'trim',38,12)
   self.grid(lambda a,b:lamp(.04+.92*a,.11+.8*b,.033),'flat',34,11,color=(96,114,132))
   self.tube([lamp(a,.84,.039) for a in np.linspace(.04,.94,self.n(35,12))],.007,'flat',(208,232,250),n=8)
   for i in range(7):
    u=.10+.12*i
    self.tube([lamp(u,.70,.041),lamp(u-.035,.37,.041)],.006,'flat',(208,232,250))
   patch([(s*.73,.618),(s*.96,.639),(s*.992,.54),(s*.935,.31),(s*.77,.31),(s*.69,.42)],'trim',off=.027)
   self.tube([cap(s*u,z,True,.039) for u,z in [( .93,.61),(.96,.51),(.90,.35)]],.012,'alloy',(140,152,161))
   if self.lod>=1:
    for zz in (.36,.43,.50,.57):self.tube([cap(s*u,zz,True,.038) for u in np.linspace(.77,.91,self.n(9,4))],.004,'alloy',(60,68,75))
   R=PchipInterpolator([0,.24,.52,.80,1],np.array([[.818,.935],[.784,.961],[.792,.969],[.824,.967],[.901,.954]]),axis=0)
   def tail(a,b,off):
    lo,hi=R(a);z=lo+(hi-lo)*b
    if a<=.67:return cap(s*(.36+.64*a/.67),z,False,off)
    y=2.4975-.25*(a-.67)/.33;x=s*(width(y,z)+off);return (x,long(y,x),z)
   self.grid(lambda a,b:tail(a,b,.018),'trim',37,12)
   self.grid(lambda a,b:tail(.04+.92*a,.10+.81*b,.026),'flat',34,11,color=(96,10,20))
   self.tube([tail(a,.77-.48*max(0,(a-.77)/.23),.033) for a in np.linspace(.05,.96,self.n(40,14))],.008,'light',(216,17,31))
   for i in range(7):
    aa=.13+.11*i;self.tube([tail(aa,.55,.033),tail(aa+.022,.30,.034)],.006,'light',(193,14,29))
   patch([(s*.72,.48),(s*.94,.50),(s*.93,.456),(s*.72,.439)],'flat',False,.022,(146,14,25))
   x=s*.67
   # Twin oval exhaust shells, hollow-looking dark centre.
   self.ell((x,2.483,.346),(.126,.072,.059),'alloy',(156,161,170),seg=30,rings=12)
   self.ell((x,2.534,.346),(.103,.016,.044),'trim',seg=27,rings=10)
  self.tube([cap(u,.265,True,.021) for u in np.linspace(-.91,.91,self.n(44,14))],.010,'carbon')
  patch([(-.83,.429),(.83,.429),(.90,.31),(.61,.255),(-.61,.255),(-.90,.31)],'carbon',False,.021)
  patch([(-.34,.723),(.34,.723),(.31,.574),(-.31,.574)],'trim',False,.019)
  patch([(-.24,.695),(.24,.695),(.23,.602),(-.23,.602)],'flat',False,.025,(161,169,176))
  self.tube([cap(u,.870,False,.017) for u in np.linspace(-.42,.42,self.n(30,11))],.007,'alloy',(154,160,170))
  self.grid(lambda a,b:(.753*(2*b-1),1.85+.28*a,1.427-.036*a-.032*abs(2*b-1)**3),'carbon',17,30,orientation=(0,0,1))
  self.tube([(.72*u,2.13,1.391-.03*abs(u)**3) for u in np.linspace(-1,1,self.n(32,12))],.010,'carbon')
  self.tube([(.38*u,2.144,1.399) for u in np.linspace(-1,1,self.n(20,10))],.006,'light',(194,17,24))
  for s in (-1,1):
   self.box_round((s*.38,-.05,.59),(.21,.26,.085),'interior',(47,49,53))
   self.box_round((s*.38,.17,.81),(.20,.073,.25),'interior',(49,52,55))
   self.box_round((s*.38,.21,1.11),(.10,.065,.09),'interior')
   self.box_round((s*.78,.10,.718),(.035,.65,.105),'interior')
  self.box_round((0,.76,.61),(.68,.32,.090),'interior',(47,49,52))
  self.box_round((0,.99,.81),(.66,.07,.20),'interior',(49,52,55))
  for x in (-.33,.33):self.box_round((x,1.01,1.04),(.10,.065,.067),'interior')
  self.box_round((0,-.57,.87),(.69,.22,.09),'interior',(32,34,39))
  self.box_round((-.38,-.48,.985),(.15,.09,.04),'interior')
  self.box_round((0,-.02,.65),(.11,.40,.085),'interior')
  self.box_round((0,-.20,.75),(.045,.05,.058),'trim')
  self.tube([(-.38+.15*cos(a),-.38-.04*sin(a),.96+.14*sin(a)) for a in np.linspace(0,2*pi,self.n(34,12)+1)],.018,'interior')
  self.ell((-.38,-.38,.96),(.065,.033,.055),'interior')
  self.box_round((0,1.57,.76),(.67,.45,.06),'interior')
 def write(self):
  groups=[]
  for (r,w),(ps,ns,cs,us) in self.g.items():
   p,n,c,u=(np.concatenate(x) for x in (ps,ns,cs,us));t=len(p)//9
   assert t and len(n)==len(p) and len(c)==len(p) and len(u)==t*6
   groups.append(dict(role=r,wheel=w,triangles=t,position=enc(p.tobytes()),normal=enc(n.tobytes()),color=enc(c.tobytes()),uv=enc(u.tobytes())))
  total=sum(x['triangles'] for x in groups)
  payload=dict(format=1,id='rs6',lod=self.lod,units='m',orientation='x-right-y-up-z-tail',groups=groups)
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
