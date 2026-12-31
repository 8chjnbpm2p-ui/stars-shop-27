"""Original manually constructed Golf GTI Mk7-inspired hatchback artwork for Night Run.
Produces local nrmesh packages from authored geometry, no third-party mesh/texture.
Reference proportions: Chevrolet Uzbekistan 4268 x 1799 x 1442 mm, wheelbase 2631.
All geometry is descriptive, not extracted from any game. Badges omitted.
"""
import base64,gzip,json,math,pathlib,sys
from collections import defaultdict
import numpy as np
from scipy.interpolate import PchipInterpolator
from math import sin,cos,pi,sqrt
ROOT=pathlib.Path(__file__).parent
OUTPUT=ROOT/'golf-model'
OUTPUT.mkdir(exist_ok=True)
sections=np.array([
(-2.134,.756,.779,.278),(-2.06,.827,.809,.23),(-1.91,.870,.842,.18),(-1.67,.898,.877,.175),(-1.315,.899,.910,.175),(-.94,.880,.941,.177),(-.75,.869,.963,.18),(-.36,.872,.978,.181),(.1,.878,.984,.180),(.58,.888,.99,.180),(.99,.898,.997,.182),(1.32,.899,1.008,.185),(1.64,.882,1.020,.195),(1.90,.860,1.027,.22),(2.05,.814,1.035,.26),(2.134,.775,1.032,.32)])
S=PchipInterpolator(sections[:,0],sections[:,1:],axis=0)
cabin=np.array([(-.80,.824,1.015),(-.59,.763,1.178),(-.34,.705,1.34),(-.13,.660,1.415),(.14,.657,1.442),(.64,.663,1.441),(1.06,.666,1.429),(1.36,.684,1.422),(1.61,.704,1.378),(1.84,.756,1.230),(2.134,.826,1.032)])
C=PchipInterpolator(cabin[:,0],cabin[:,1:],axis=0)
wheel_y=[-1.3155,1.3155]
COL={'coat':(255,255,255),'glass':(33,40,47),'trim':(24,27,30),'alloy':(163,169,174),'light':(153,17,25),'rubber':(24,26,29),'interior':(39,42,45),'flat':(142,150,156),'lens':(157,171,182)}
def xyz(p):return np.array((p[0],p[2],p[1]),float)
def enc(data):return base64.b64encode(data).decode('ascii')
def safe_norm(x):
 n=np.linalg.norm(x,axis=-1,keepdims=True)
 return x/np.maximum(n,1e-12)
def frac01(x):return min(1,max(0,x))
def sec(y):return S(float(np.clip(y,-2.134,2.134)))
def width(y,z):
 w,t,b=sec(y);q=frac01((z-b)/(t-b))
 # squared and subtly sculpted Mk7 shoulders, recessed sill and upper character crease
 return w-.053*(1-q)**5-.033*q**11+.013*sin(pi*q)-.013*math.exp(-((q-.73)/.075)**2)
def long(y,x):
 w,_,_=sec(y);u=min(1,abs(x)/w);f=max(0,1-(y+2.134)/.40);b=max(0,1-(2.134-y)/.38)
 return y+.135*f*f*u**2.5-.10*b*b*u**2.4
def arch(y):
 out=.175
 for cy in wheel_y:
  a=y-cy
  if abs(a)<.355:out=max(out,.325+sqrt(max(0,.355**2-a*a)))
 return out
def side(y,v,s):
 w,t,b=sec(y);lo=max(b,arch(y));z=lo+(t-lo)*v;x=s*width(y,z)
 return (x,long(y,x),z)
def deck(y,u):
 w,t,_=sec(y);x=width(y,t)*u;z=t+.055*(1-u*u)-.015*math.exp(-((abs(u)-.77)/.09)**2)*(1-abs(u))
 return (x,long(y,x),z)
def roof(y,u):
 w,h=C(np.clip(y,-.80,2.134));_,t,_=sec(y);cr=.044*frac01((h-t)/.35)
 return (w*u,long(y,w*u),h-cr*abs(u)**3)
def cabin_side(y,v,s):
 _,t,_=sec(y);xt,_,zt=roof(y,s);xb=width(y,t)
 x=s*(xb*(1-v)+abs(xt)*v+.005*sin(pi*v))
 return (x,long(y,x),t*(1-v)+zt*v)
def cap(u,z,front=True,off=0):
 y=(-2.134 if front else 2.134);w,t,b=sec(y);x=width(y,min(t,z))*u;q=frac01((z-b)/(t-b))
 bulge=(.022*sin(pi*q)+(0 if front else .035*math.exp(-((q-.44)/.21)**2)*sin(pi*q)))*(1-u*u)
 return (x,long(y,x)-(1 if front else -1)*(bulge+off),z)
def cap_grid(u,v,front):
 y=-2.134 if front else 2.134;_,t,b=sec(y)
 z=b+((deck(y,u)[2] if front else t)-b)*v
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
  cx=s*.788;cz=.325
  def revol(profile,role,color=None,N=60):
   pts=[];f=[];N=max(12,self.n(N,12))
   for x,r in profile:
    for i in range(N):
     a=2*pi*i/N;pts.append((cx+s*x,cy+r*cos(a),cz+r*sin(a)))
   for j in range(len(profile)-1):
    for i in range(N):
     a=j*N+i;b=j*N+(i+1)%N;c=(j+1)*N+i;d=c+(1 if i<N-1 else -(N-1));f.extend([(a,b,d),(a,d,c)])
   self.add(pts,f,role,True,color)
  revol([(-.112,.241),(-.112,.286),(-.091,.318),(-.06,.325),(.06,.325),(.091,.318),(.112,.286),(.115,.241),(-.112,.241)],'rubber')
  revol([(.03,.216),(.110,.219),(.117,.231),(.108,.239),(.027,.237),(.03,.216)],'alloy',N=48)
  revol([(.036,0),(.036,.206),(.050,.206),(.050,0)],'flat',(48,51,55),N=40)
  revol([(.05,0),(.089,.078),(.117,.063),(.121,0)],'alloy',N=30)
  # distinct original 5 broad asymmetric diamond-cut GTI alloy spokes.
  for i in range(5):
   a=2*pi*i/5
   pts=[]
   for r,t,x in [(0.064,-.22,.114),(.074,.21,.115),(.135,.28,.112),(.217,.19,.115),(.228,-.03,.116),(.169,-.14,.114)]:
    pts.append((cx+s*x,cy+r*cos(a+t),cz+r*sin(a+t)))
   self.add(pts,[(0,1,2),(0,2,5),(2,3,4),(2,4,5)],'alloy',True,(197,203,207),orientation=(s,0,0))
   p2=[]
   for r,t,x in [(.09,.15,.116),(.128,.25,.115),(.214,.15,.118),(.2,.07,.118)]:
    p2.append((cx+s*x,cy+r*cos(a+t),cz+r*sin(a+t)))
   self.add(p2,[(0,1,2),(0,2,3)],'flat',True,(57,61,64),orientation=(s,0,0))
  for i in range(5):
   a=2*pi*i/5;self.ell((cx+s*.122,cy+.044*cos(a),cz+.044*sin(a)),(.007,.009,.009),'trim',wheel=True,seg=10,rings=8)
 def build(self):
  for s in (-1,1):
   ys=sorted(set(np.linspace(-2.134,2.134,self.n(134,35)+1).tolist()+[c+.355*cos(pi*i/self.n(32,8)) for c in wheel_y for i in range(self.n(32,8)+1)]))
   n=self.n(14,5);pts=[side(y,j/n,s) for y in ys for j in range(n+1)];f=[]
   for i in range(len(ys)-1):
    for j in range(n):
     a=i*(n+1)+j;b=a+1;c=a+n+1;d=c+1;f.extend([(a,b,d),(a,d,c)])
   self.add(pts,f,'coat',orientation=(s,0,0))
   for y in (-.70,.22,1.16):
    _,t,b=sec(y);lo=max(b+.065,arch(y)+.026);pts=[]
    for i in range(self.n(27,8)+1):
     v=i/self.n(27,8);z=lo+(t-lo)*v;yy=y+.025*(1-v);x=s*(width(yy,z)+.0065);pts.append((x,long(yy,x),z))
    self.tube(pts,.0026,'trim',(38,41,46))
   for y in [-.12,.74]:
    _,t,_=sec(y);z=t-.125;x=s*(width(y,z)+.014);self.ell((x,y,z),(.018,.069,.018),'coat',seg=20,rings=10)
   # GTI side skirt integrated along lower edges; covered wheel openings remain clear.
   self.grid(lambda a,b: (s*(width(-.92+1.79*a,.22+.10*b)+.010),-.92+1.79*a,.22+.10*b),'trim',48,6,orientation=(s,0,0),color=(35,38,42))
   # distinctive boxy side windows with wider C-pillar and angular rear quarter.
   self.grid(lambda a,b:cabin_side(-.80+2.934*a,.09*b,s),'coat',66,4,orientation=(s,0,0))
   self.grid(lambda a,b:cabin_side(-.80+2.934*a,.92+.08*b,s),'coat',66,4,orientation=(s,0,0))
   for a,b,r in [(-.80,-.65,'coat'),(-.65,.18,'glass'),(.18,.27,'trim'),(.27,1.12,'glass'),(1.12,1.30,'trim'),(1.30,1.57,'glass'),(1.57,2.134,'coat')]:
    self.grid(lambda u,v:cabin_side(a+(b-a)*u,.09+.83*v,s),r,25,11,orientation=(s,0,0))
   self.ell((s*.88,-.53,1.093),(.063,.046,.039),'trim',seg=16,rings=10)
   self.ell((s*.963,-.53,1.117),(.104,.095,.051),'coat',seg=24,rings=12)
   self.ell((s*.975,-.451,1.12),(.082,.012,.040),'glass',seg=20,rings=10)
   if s>0:
    self.tube([(width(1.25+.083*cos(a),.866+.081*sin(a))+.0065,1.25+.083*cos(a),.866+.081*sin(a)) for a in np.linspace(0,2*pi,self.n(32,12)+1)],.002,'trim')
   for cy in wheel_y:self.wheel(s,cy)
  self.grid(lambda a,b:deck(-2.134+1.334*a,2*b-1),'coat',50,32,orientation=(0,0,1))
  for a,b,r in [(-.80,-.18,'glass'),(-.18,1.61,'coat'),(1.61,2.134,'glass')]:self.grid(lambda u,v:roof(a+(b-a)*u,2*v-1),r,32,34,orientation=(0,0,1))
  self.grid(lambda a,b:tuple(np.array(deck(-.80,2*a-1))*(1-b)+np.array(roof(-.80,2*a-1))*b),'trim',30,3)
  # close the tall hatch/bumper at precisely matching edges
  for fr in (True,False):self.grid(lambda a,b:cap_grid(2*a-1,b,fr),'coat',36,24,orientation=(0,-1 if fr else 1,0))
  self.box_round((0,.0,.27),(.67,1.83,.078),'interior')
  def patch(poly,role,fr=True,off=.012,color=None):
   gu,gv=np.array(poly).mean(axis=0);edge=[];steps=self.n(6,2)
   for i,(u,v) in enumerate(poly):
    U,V=poly[(i+1)%len(poly)]
    for j in range(steps):
     t=j/steps;edge.append((u*(1-t)+U*t,v*(1-t)+V*t))
   rings=self.n(5,2);pts=[cap(gu,gv,fr,off)];f=[];N=len(edge)
   for k in range(1,rings+1):pts.extend(cap(gu+(u-gu)*k/rings,gv+(v-gv)*k/rings,fr,off) for u,v in edge)
   for j in range(N):f.append((0,1+j,1+(j+1)%N))
   for k in range(rings-1):
    for j in range(N):
     a=1+k*N+j;b=1+k*N+(j+1)%N;c=a+N;d=b+N;f.extend([(a,b,d),(a,d,c)])
   self.add(pts,f,role,color=color,orientation=(0,-1 if fr else 1,0))
  # signature narrow horizontal upper grille with authentic red accent, original honeycomb
  patch([(-.54,.713),(.54,.713),(.56,.769),(-.56,.769)],'trim',off=.009)
  self.tube([cap(u,.735,True,.016) for u in np.linspace(-.60,.60,self.n(32,12))],.006,'flat',(175,15,28))
  # lower front grille is much wider and has a GTI hex-pattern
  lower=[(-.65,.511),(.65,.511),(.59,.352),(.46,.330),(-.46,.330),(-.59,.352)]
  patch(lower,'trim',off=.010)
  if self.lod>=1:
   for row in range(3):
    for j in range(18):
     u=-.57+.064*j+(.031 if row%2 else 0);z=.375+.046*row
     if abs(u)>.55 and row==0:continue
     vertices=[cap(u+.034*cos(a),z+.025*sin(a),True,.019) for a in np.linspace(0,2*pi,7)]
     self.tube(vertices,.0028,'alloy',(47,50,53),n=5)
  # front splitter and number plate strip without text.
  self.tube([cap(u,.302,True,.016) for u in np.linspace(-.84,.84,self.n(42,13))],.009,'trim')
  patch([(-.215,.586),(.215,.586),(.215,.522),(-.215,.522)],'flat',off=.018,color=(168,174,177))
  for s in (-1,1):
   # sharply defined narrow LEDs and upper headlights, wrapping along fender.
   H=PchipInterpolator([0,.27,.54,.79,1],np.array([[.707,.766],[.669,.779],[.674,.807],[.728,.825],[.811,.832]]),axis=0)
   def lamp(a,b,off):
    lo,hi=H(a);z=lo+(hi-lo)*b
    if a<=.60:return cap(s*(.55+.45*a/.60),z,True,off)
    y=-2.134+.36*(a-.60)/.4;x=s*(width(y,z)+off);return (x,long(y,x),z)
   if self.lod==0:self.grid(lambda a,b:lamp(a,b,.030),'flat',40,15,color=(125,140,151))
   else:
    self.grid(lambda a,b:lamp(a,b,.012),'trim',36,12)
    self.grid(lambda a,b:lamp(.04+.92*a,.10+.81*b,.019),'flat',34,11,color=(125,140,151))
   self.tube([lamp(a,.11,.027) for a in np.linspace(.035,.96,self.n(32,9))],.005,'flat',(177,19,30))
   for x in [.24,.49]:
    pts=[lamp(x+.12*cos(a),.54+.34*sin(a),.028) for a in np.linspace(0,2*pi,self.n(30,10)+1)]
    self.tube(pts,.0045,'alloy',(179,186,191))
    u,y,z=lamp(x,.55,.033);self.ell((u,y,z),(.018,.01,.021),'trim',seg=18,rings=8)
   # side intake four horizontal vanes
   patch([(s*.72,.502),(s*.95,.503),(s*.96,.355),(s*.72,.355)],'trim',off=.013)
   for z in [.377,.417,.458]:self.tube([cap(s*u,z,True,.020) for u in np.linspace(.73,.945,self.n(18,6))],.006,'alloy',(64,68,72))
   # tail lights: slim red angular double-part L clusters
   R=PchipInterpolator([0,.34,.68,1],np.array([[.867,.923],[.818,.946],[.786,.942],[.838,.925]]),axis=0)
   def tail(a,b,off):
    lo,hi=R(a);z=lo+(hi-lo)*b
    if a<=.68:return cap(s*(.33+.67*a/.68),z,False,off)
    y=2.134-.25*(a-.68)/.32;x=s*(width(y,z)+off);return (x,long(y,x),z)
   self.grid(lambda a,b:tail(a,b,.010),'trim',32,12)
   self.grid(lambda a,b:tail(.025+.95*a,.07+.86*b,.019),'flat',30,11,color=(156,13,22))
   for b in [.22,.68]:self.tube([tail(a,b,.026) for a in np.linspace(.06,.94,self.n(32,9))],.007,'light',(169,12,22))
   self.tube([tail(.32,a,.027) for a in np.linspace(.13,.85,self.n(10,4))],.0035,'trim')
   # rear reflectors
   patch([(s*.69,.477),(s*.90,.488),(s*.90,.447),(s*.72,.432)],'flat',False,.014,(128,12,21))
   # dual exposed exhaust outlets, black inner rings
   x=s*.48;loc=(x,2.096,.295)
   self.tube([(x,2.032,.30),(x,2.159,.30)],.042,'alloy')
   self.ell((x,2.174,.30),(.032,.009,.031),'trim',seg=20,rings=10)
  # lower rear diffuser, hatch panel seam, plate area and roof spoiler.
  patch([(-.74,.424),(.74,.424),(.65,.327),(-.65,.327)],'trim',False,.012)
  patch([(-.28,.72),(.28,.72),(.24,.62),(-.24,.62)],'trim',False,.009)
  patch([(-.215,.697),(.215,.697),(.20,.641),(-.20,.641)],'flat',False,.018,(166,172,174))
  self.tube([cap(u,.772+.032*abs(u),False,.009) for u in np.linspace(-.66,.66,self.n(36,12))],.0024,'trim')
  self.grid(lambda a,b:(.697*(2*b-1),1.52+.25*a,1.401-.037*a-.035*abs(2*b-1)**3),'coat',12,28,orientation=(0,0,1))
  self.tube([(.66*u,1.735,1.361-.031*abs(u)**3) for u in np.linspace(-1,1,self.n(28,10))],.006,'trim')
  self.tube([(.39*u,1.742,1.366-.03*abs(u)**3) for u in np.linspace(-1,1,self.n(24,9))],.007,'light',(173,12,24))
  # 4-seat dark GTI interior and dash
  for s in (-1,1):
   self.box_round((s*.40,-.07,.59),(.23,.28,.085),'interior',(47,49,53))
   self.box_round((s*.40,.16,.835),(.22,.073,.25),'interior',(49,52,55))
   self.box_round((s*.40,.20,1.13),(.11,.065,.09),'interior')
   self.box_round((s*.79,.10,.79),(.045,.82,.16),'interior')
  self.box_round((0,.86,.61),(.63,.26,.092),'interior',(47,49,52))
  self.box_round((0,1.08,.835),(.62,.07,.22),'interior',(49,52,55))
  for x in (-.39,0,.39):self.box_round((x,1.11,1.05),(.10,.065,.073),'interior')
  self.box_round((0,-.61,.87),(.72,.23,.09),'interior',(32,34,39))
  self.box_round((-.39,-.50,.99),(.165,.095,.049),'interior',(33,35,38))
  self.box_round((0,-.02,.65),(.11,.44,.085),'interior')
  self.box_round((0,-.21,.75),(.045,.05,.058),'trim')
  self.tube([(-.39+.15*cos(a),-.39-.04*sin(a),.96+.14*sin(a)) for a in np.linspace(0,2*pi,self.n(34,12)+1)],.018,'interior')
  self.ell((-.39,-.39,.96),(.065,.033,.055),'interior')
  for s in (-1,1):self.tube([(x,y-.011,z+.01) for x,y,z in [roof(-.73,s*(.13+.61*i/self.n(22,7))) for i in range(self.n(22,7)+1)]],.0045,'trim')
  self.ell((0,1.40,1.431),(.05,.085,.029),'trim')
 def write(self):
  groups=[]
  for (r,w),(ps,ns,cs,us) in self.g.items():
   p,n,c,u=(np.concatenate(x) for x in (ps,ns,cs,us));t=len(p)//9
   assert t and len(n)==len(p) and len(c)==len(p) and len(u)==t*6
   groups.append(dict(role=r,wheel=w,triangles=t,position=enc(p.tobytes()),normal=enc(n.tobytes()),color=enc(c.tobytes()),uv=enc(u.tobytes())))
  total=sum(x['triangles'] for x in groups)
  payload=dict(format=1,id='golf',lod=self.lod,units='m',orientation='x-right-y-up-z-tail',groups=groups)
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
