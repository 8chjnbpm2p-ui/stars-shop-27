"""Original manually constructed GR Yaris-inspired rally hatchback artwork for Night Run.
Produces local nrmesh packages from authored geometry, no third-party mesh/texture.
Reference proportions: Chevrolet Uzbekistan 3995 x 1805 x 1455 mm, wheelbase 2560.
All geometry is descriptive, not extracted from any game. Badges omitted.
"""
import base64,gzip,json,math,pathlib,sys
from collections import defaultdict
import numpy as np
from scipy.interpolate import PchipInterpolator
from math import sin,cos,pi,sqrt
ROOT=pathlib.Path(__file__).parent
OUTPUT=ROOT/'yaris-model'
OUTPUT.mkdir(exist_ok=True)
sections=np.array([
(-1.9975,.739,.754,.257),(-1.92,.814,.815,.198),(-1.76,.862,.853,.172),(-1.55,.894,.888,.169),(-1.28,.900,.921,.172),(-.98,.869,.945,.172),(-.73,.849,.973,.174),(-.36,.846,.991,.176),(.10,.852,1.005,.177),(.52,.868,1.020,.176),(.88,.897,1.048,.178),(1.28,.903,1.075,.184),(1.57,.886,1.080,.195),(1.80,.852,1.063,.216),(1.92,.800,1.047,.25),(1.9975,.751,1.038,.305)])
S=PchipInterpolator(sections[:,0],sections[:,1:],axis=0)
cabin=np.array([(-.74,.799,1.017),(-.53,.720,1.200),(-.27,.660,1.377),(.0,.631,1.450),(.34,.628,1.455),(.68,.631,1.433),(.98,.644,1.391),(1.23,.661,1.352),(1.47,.680,1.294),(1.72,.731,1.176),(1.9975,.752,1.038)])
C=PchipInterpolator(cabin[:,0],cabin[:,1:],axis=0)
wheel_y=[-1.28,1.28]
COL={'coat':(255,255,255),'glass':(27,39,49),'trim':(24,27,30),'alloy':(111,118,123),'light':(153,17,25),'rubber':(24,26,29),'interior':(39,42,45),'flat':(142,150,156),'lens':(157,171,182),'carbon':(34,37,42)}
def xyz(p):return np.array((p[0],p[2],p[1]),float)
def enc(data):return base64.b64encode(data).decode('ascii')
def safe_norm(x):
 n=np.linalg.norm(x,axis=-1,keepdims=True)
 return x/np.maximum(n,1e-12)
def frac01(x):return min(1,max(0,x))
def sec(y):return S(float(np.clip(y,-1.9975,1.9975)))
def width(y,z):
 w,t,b=sec(y);q=frac01((z-b)/(t-b))
 # narrower doors and a pronounced rear shoulder flare
 f=math.exp(-((y-1.20)/.39)**2)+.55*math.exp(-((y+1.31)/.36)**2)
 return w-.074*(1-q)**4-.075*q**7+.016*f*sin(pi*q)**2-.010*math.exp(-((q-.73)/.065)**2)
def long(y,x):
 w,_,_=sec(y);u=min(1,abs(x)/w);f=max(0,1-(y+1.9975)/.43);b=max(0,1-(1.9975-y)/.35)
 return y+.145*f*f*u**2.5-.125*b*b*u**2.4
def arch(y):
 out=.17
 for cy in wheel_y:
  a=y-cy
  if abs(a)<.355:out=max(out,.326+sqrt(max(0,.355**2-a*a)))
 return out
def side(y,v,s):
 w,t,b=sec(y);lo=max(b,arch(y));z=lo+(t-lo)*v;x=s*width(y,z)
 return (x,long(y,x),z)
def deck(y,u):
 w,t,_=sec(y);x=width(y,t)*u;z=t+.054*(1-u*u)-.015*math.exp(-((abs(u)-.77)/.09)**2)*(1-abs(u))
 return (x,long(y,x),z)
def roof(y,u):
 w,h=C(np.clip(y,-.74,1.9975));_,t,_=sec(y);cr=.045*frac01((h-t)/.35)
 return (w*u,long(y,w*u),h-cr*abs(u)**3)
def cabin_side(y,v,s):
 _,t,_=sec(y);xt,_,zt=roof(y,s);xb=width(y,t)
 x=s*(xb*(1-v)+abs(xt)*v+.005*sin(pi*v))
 return (x,long(y,x),t*(1-v)+zt*v)
def cap(u,z,front=True,off=0):
 y=(-1.9975 if front else 1.9975);w,t,b=sec(y);x=width(y,min(t,z))*u;q=frac01((z-b)/(t-b))
 bulge=(.029*sin(pi*q)+(0 if front else .035*math.exp(-((q-.39)/.22)**2)*sin(pi*q)))*(1-u*u)
 return (x,long(y,x)-(1 if front else -1)*(bulge+off),z)
def cap_grid(u,v,front):
 y=-1.9975 if front else 1.9975;_,t,b=sec(y);z=b+((deck(y,u)[2] if front else t)-b)*v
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
  cx=s*.786;cz=.326
  def revol(profile,role,color=None,N=60):
   pts=[];f=[];N=max(12,self.n(N,12))
   for x,r in profile:
    for i in range(N):
     a=2*pi*i/N;pts.append((cx+s*x,cy+r*cos(a),cz+r*sin(a)))
   for j in range(len(profile)-1):
    for i in range(N):
     a=j*N+i;b=j*N+(i+1)%N;c=(j+1)*N+i;d=(j+1)*N+(i+1)%N;f.extend([(a,b,d),(a,d,c)])
   self.add(pts,f,role,True,color)
  revol([(-.116,.239),(-.113,.285),(-.094,.316),(-.06,.326),(.06,.326),(.094,.316),(.113,.285),(.116,.239),(-.116,.239)],'rubber')
  revol([(.03,.219),(.113,.224),(.119,.236),(.105,.243),(.027,.237),(.03,.219)],'alloy',(82,89,97),N=48)
  revol([(.033,0),(.033,.205),(.050,.205),(.050,0)],'flat',(64,69,75),N=40)
  revol([(.05,0),(.09,.068),(.115,.062),(.121,0)],'alloy',(94,102,111),N=30)
  # ten narrow Y spokes in dark forged alloy, deliberately distinct from GTI.
  for i in range(10):
   a=2*pi*i/10
   pts=[]
   for r,t,x in [(0.052,-.15,.114),(.074,.10,.116),(.148,.10,.116),(.226,.047,.118),(.226,-.025,.118),(.145,-.057,.115)]:
    pts.append((cx+s*x,cy+r*cos(a+t),cz+r*sin(a+t)))
   self.add(pts,[(0,1,2),(0,2,5),(2,3,4),(2,4,5)],'alloy',True,(105,114,124),orientation=(s,0,0))
   p=[]
   for r,t,x in [(.14,-.035,.112),(.17,-.11,.115),(.228,-.17,.118),(.228,-.12,.118)]:p.append((cx+s*x,cy+r*cos(a+t),cz+r*sin(a+t)))
   self.add(p,[(0,1,2),(0,2,3)],'alloy',True,(105,114,124),orientation=(s,0,0))
  for i in range(5):
   a=2*pi*i/5;self.ell((cx+s*.122,cy+.044*cos(a),cz+.044*sin(a)),(.007,.009,.009),'trim',wheel=True,seg=10,rings=8)
 def build(self):
  for s in (-1,1):
   ys=sorted(set(np.linspace(-1.9975,1.9975,self.n(134,35)+1).tolist()+[c+.355*cos(pi*i/self.n(32,8)) for c in wheel_y for i in range(self.n(32,8)+1)]))
   n=self.n(14,5);pts=[side(y,j/n,s) for y in ys for j in range(n+1)];f=[]
   for i in range(len(ys)-1):
    for j in range(n):
     a=i*(n+1)+j;b=a+1;c=a+n+1;d=c+1;f.extend([(a,b,d),(a,d,c)])
   self.add(pts,f,'coat',orientation=(s,0,0))
   # unique long single-door side with rear fixed quarter window and pronounced wide fenders.
   for y in (-.68,.74):
    _,t,b=sec(y);lo=max(b+.065,arch(y)+.026);pts=[]
    for i in range(self.n(28,8)+1):
     v=i/self.n(28,8);z=lo+(t-lo)*v;yy=y+.034*(1-v);x=s*(width(yy,z)+.0065);pts.append((x,long(yy,x),z))
    self.tube(pts,.0026,'trim',(38,41,46))
   y=.39;_,t,_=sec(y);z=t-.135;x=s*(width(y,z)+.014);self.ell((x,y,z),(.018,.075,.020),'coat',seg=20,rings=10)
   self.grid(lambda a,b: (s*(width(-.91+1.79*a,.205+.09*b)+.010),-.91+1.79*a,.205+.09*b),'carbon',48,6,orientation=(s,0,0))
   self.grid(lambda a,b:cabin_side(-.74+2.7375*a,.09*b,s),'coat',62,4,orientation=(s,0,0))
   self.grid(lambda a,b:cabin_side(-.74+2.7375*a,.92+.08*b,s),'coat',62,4,orientation=(s,0,0))
   for a,b,r in [(-.74,-.61,'coat'),(-.61,.62,'glass'),(.62,.72,'trim'),(.72,1.12,'glass'),(1.12,1.9975,'coat')]:
    self.grid(lambda u,v:cabin_side(a+(b-a)*u,.09+.83*v,s),r,25,11,orientation=(s,0,0))
   self.ell((s*.865,-.52,1.093),(.063,.046,.039),'trim',seg=16,rings=10)
   self.ell((s*.949,-.52,1.117),(.104,.095,.051),'carbon',seg=24,rings=12)
   self.ell((s*.961,-.443,1.12),(.082,.012,.040),'glass',seg=20,rings=10)
   if s>0:self.tube([(width(1.10+.083*cos(a),.89+.081*sin(a))+.0065,1.10+.083*cos(a),.89+.081*sin(a)) for a in np.linspace(0,2*pi,self.n(32,12)+1)],.002,'trim')
   for cy in wheel_y:self.wheel(s,cy)
  self.grid(lambda a,b:deck(-1.9975+1.2575*a,2*b-1),'coat',50,32,orientation=(0,0,1))
  for a,b,r in [(-.74,-.09,'glass'),(-.09,1.37,'carbon'),(1.37,1.9975,'glass')]:self.grid(lambda u,v:roof(a+(b-a)*u,2*v-1),r,32,34,orientation=(0,0,1))
  self.grid(lambda a,b:tuple(np.array(deck(-.74,2*a-1))*(1-b)+np.array(roof(-.74,2*a-1))*b),'trim',30,3)
  for fr in (True,False):self.grid(lambda a,b:cap_grid(2*a-1,b,fr),'coat',36,24,orientation=(0,-1 if fr else 1,0))
  self.box_round((0,.0,.27),(.67,1.68,.078),'interior')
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
  # GR Yaris unique oversized black central intake and slim upper grille.
  patch([(-.48,.708),(.48,.708),(.52,.759),(-.52,.759)],'trim',off=.009)
  self.tube([cap(u,.735,True,.016) for u in np.linspace(-.48,.48,self.n(32,12))],.006,'alloy',(110,117,127))
  patch([(-.64,.681),(.64,.681),(.70,.614),(.72,.321),(.60,.297),(-.60,.297),(-.72,.321),(-.70,.614)],'trim',off=.033)
  if self.lod>=1:
   for row in range(7):
    for j in range(18):
     u=-.60+.068*j+(.034 if row%2 else 0);z=.337+.045*row
     if abs(u)>.61 or (.505<z<.63 and abs(u)<.29):continue
     vertices=[cap(u+.034*cos(a),z+.025*sin(a),True,.042) for a in np.linspace(0,2*pi,7)]
     self.tube(vertices,.0028,'alloy',(52,56,60),n=5)
  patch([(-.26,.604),(.26,.604),(.26,.535),(-.26,.535)],'flat',off=.055,color=(149,156,162))
  self.tube([cap(u,.288,True,.018) for u in np.linspace(-.90,.90,self.n(44,13))],.011,'coat')
  for s in (-1,1):
   H=PchipInterpolator([0,.27,.54,.79,1],np.array([[.707,.750],[.672,.791],[.681,.822],[.742,.866],[.845,.868]]),axis=0)
   def lamp(a,b,off):
    lo,hi=H(a);z=lo+(hi-lo)*b
    if a<=.57:return cap(s*(.48+.52*a/.57),z,True,off)
    y=-1.9975+.43*(a-.57)/.43;x=s*(width(y,z)+off);return (x,long(y,x),z)
   if self.lod<=1:self.grid(lambda a,b:lamp(a,b,.037),'flat',40,15,color=(145,164,179))
   else:
    self.grid(lambda a,b:lamp(a,b,.012),'trim',36,12)
    self.grid(lambda a,b:lamp(.04+.92*a,.10+.81*b,.019),'flat',34,11,color=(145,164,179))
   self.tube([lamp(a,.10,.027) for a in np.linspace(.035,.96,self.n(32,9))],.007,'light',(154,195,223))
   for x in [.24,.49]:
    pts=[lamp(x+.12*cos(a),.54+.34*sin(a),.028) for a in np.linspace(0,2*pi,self.n(30,10)+1)]
    self.tube(pts,.005,'alloy',(179,186,191))
    u,y,z=lamp(x,.55,.033);self.ell((u,y,z),(.018,.01,.021),'trim',seg=18,rings=8)
   # upright black bumper vent and foglight
   patch([(s*.76,.596),(s*.96,.625),(s*.91,.555),(s*.95,.338),(s*.79,.331),(s*.80,.51)],'trim',off=.013)
   x,y,z=cap(s*.865,.39,True,.023);self.ell((x,y,z),(.037,.013,.037),'alloy',(145,157,169))
   # swept angular red C-shaped light bars across the rear and black connecting panel.
   R=PchipInterpolator([0,.34,.68,1],np.array([[.872,.941],[.826,.964],[.804,.948],[.886,.932]]),axis=0)
   def tail(a,b,off):
    lo,hi=R(a);z=lo+(hi-lo)*b
    if a<=.66:return cap(s*(.32+.68*a/.66),z,False,off)
    y=1.9975-.26*(a-.66)/.34;x=s*(width(y,z)+off);return (x,long(y,x),z)
   self.grid(lambda a,b:tail(a,b,.020),'trim',32,12)
   self.grid(lambda a,b:tail(.05+.92*a,.10+.80*b,.028),'flat',31,11,color=(100,9,20))
   self.tube([tail(a,.20,.027) for a in np.linspace(.06,.94,self.n(32,10))]+[tail(.94,b,.027) for b in np.linspace(.20,.80,self.n(10,4))]+[tail(a,.80,.027) for a in np.linspace(.94,.07,self.n(32,10))],.010,'light',(170,12,22))
   patch([(s*.70,.461),(s*.90,.477),(s*.91,.438),(s*.71,.424)],'flat',False,.014,(128,12,21))
   x=s*.48;self.tube([(x,1.92,.300),(x,2.035,.300)],.038,'alloy');self.ell((x,2.047,.30),(.026,.008,.026),'trim',seg=20,rings=10)
  patch([(-.33,.855),(.33,.855),(.32,.954),(-.32,.954)],'trim',False,.017)
  patch([(-.25,.78),(.25,.78),(.23,.677),(-.23,.677)],'trim',False,.009)
  patch([(-.19,.762),(.19,.762),(.18,.70),(-.18,.70)],'flat',False,.017,(165,171,176))
  patch([(-.72,.480),(.72,.480),(.81,.344),(.65,.312),(-.65,.312),(-.81,.344)],'carbon',False,.035)
  self.tube([cap(u,.808+.028*abs(u),False,.009) for u in np.linspace(-.64,.64,self.n(34,10))],.0024,'trim')
  # black roof spoiler with separate lip and brake lamp.
  self.grid(lambda a,b:(.689*(2*b-1),1.31+.35*a,1.344-.029*a-.037*abs(2*b-1)**3),'carbon',18,28,orientation=(0,0,1))
  self.tube([(.67*u,1.66,1.312-.035*abs(u)**3) for u in np.linspace(-1,1,self.n(27,10))],.009,'carbon')
  self.tube([(.35*u,1.667,1.315-.035*abs(u)**3) for u in np.linspace(-1,1,self.n(23,9))],.006,'light',(170,12,23))
  for s in (-1,1):
   self.box_round((s*.38,-.05,.59),(.21,.26,.085),'interior',(47,49,53))
   self.box_round((s*.38,.17,.81),(.20,.073,.25),'interior',(49,52,55))
   self.box_round((s*.38,.21,1.11),(.10,.065,.09),'interior')
   self.box_round((s*.685,.10,.718),(.035,.65,.105),'interior')
  self.box_round((0,.76,.61),(.59,.25,.090),'interior',(47,49,52))
  self.box_round((0,.99,.81),(.58,.07,.20),'interior',(49,52,55))
  for x in (-.33,.33):self.box_round((x,1.01,1.04),(.10,.065,.067),'interior')
  self.box_round((0,-.57,.87),(.69,.22,.09),'interior',(32,34,39))
  self.box_round((-.38,-.48,.985),(.15,.09,.04),'interior')
  self.box_round((0,-.02,.65),(.11,.40,.085),'interior')
  self.box_round((0,-.20,.75),(.045,.05,.058),'trim')
  self.tube([(-.38+.15*cos(a),-.38-.04*sin(a),.96+.14*sin(a)) for a in np.linspace(0,2*pi,self.n(34,12)+1)],.018,'interior')
  self.ell((-.38,-.38,.96),(.065,.033,.055),'interior')
  for s in (-1,1):self.tube([(x,y-.011,z+.01) for x,y,z in [roof(-.67,s*(.13+.61*i/self.n(22,7))) for i in range(self.n(22,7)+1)]],.0045,'trim')
  self.ell((0,1.22,1.345),(.038,.065,.026),'carbon')
 def write(self):
  groups=[]
  for (r,w),(ps,ns,cs,us) in self.g.items():
   p,n,c,u=(np.concatenate(x) for x in (ps,ns,cs,us));t=len(p)//9
   assert t and len(n)==len(p) and len(c)==len(p) and len(u)==t*6
   groups.append(dict(role=r,wheel=w,triangles=t,position=enc(p.tobytes()),normal=enc(n.tobytes()),color=enc(c.tobytes()),uv=enc(u.tobytes())))
  total=sum(x['triangles'] for x in groups)
  payload=dict(format=1,id='yaris',lod=self.lod,units='m',orientation='x-right-y-up-z-tail',groups=groups)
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
