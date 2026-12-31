"""Original handcrafted modern Alpine A110-inspired sports coupe for Night Run.
Independent procedural mesh authored from general reference proportions; no extracted artwork.
Dimensions approximately 4.18 x 1.80 x 1.25m, wheelbase 2.42m. Badges omitted.
"""
import base64,gzip,json,math,pathlib,sys
from collections import defaultdict
import numpy as np
from scipy.interpolate import PchipInterpolator
from math import sin,cos,pi,sqrt
ROOT=pathlib.Path(__file__).parent
OUTPUT=ROOT/'a110-model'
OUTPUT.mkdir(exist_ok=True)
sections=np.array([
(-2.09,.635,.625,.245),(-2.00,.74,.663,.205),(-1.86,.825,.721,.18),(-1.64,.875,.782,.161),(-1.38,.895,.817,.160),(-1.10,.893,.839,.160),(-.78,.870,.865,.160),(-.46,.858,.885,.158),(0,.855,.886,.155),(.52,.867,.888,.159),(.87,.884,.901,.162),(1.21,.899,.918,.165),(1.52,.887,.932,.177),(1.77,.843,.918,.19),(1.94,.793,.879,.222),(2.09,.700,.824,.258)])
S=PchipInterpolator(sections[:,0],sections[:,1:],axis=0)
cabin=np.array([(-.80,.733,.878),(-.59,.671,1.034),(-.26,.608,1.188),(.09,.581,1.249),(.35,.587,1.247),(.61,.615,1.206),(.87,.661,1.131),(1.15,.709,1.023),(1.49,.757,.932)])
C=PchipInterpolator(cabin[:,0],cabin[:,1:],axis=0)
wheel_y=[-1.21,1.21]
COL={'coat':(255,255,255),'glass':(27,39,49),'trim':(24,27,30),'alloy':(111,118,123),'light':(153,17,25),'rubber':(24,26,29),'interior':(39,42,45),'flat':(142,150,156),'lens':(157,171,182),'carbon':(34,37,42)}
def xyz(p):return np.array((p[0],p[2],p[1]),float)
def enc(data):return base64.b64encode(data).decode('ascii')
def safe_norm(x):
 n=np.linalg.norm(x,axis=-1,keepdims=True)
 return x/np.maximum(n,1e-12)
def frac01(x):return min(1,max(0,x))
def sec(y):return S(float(np.clip(y,-2.09,2.09)))
def width(y,z):
 w,t,b=sec(y);q=frac01((z-b)/(t-b))
 # narrower doors and a pronounced rear shoulder flare
 f=math.exp(-((y-1.20)/.39)**2)+.55*math.exp(-((y+1.31)/.36)**2)
 return w-.088*(1-q)**4-.105*q**7+.018*f*sin(pi*q)**2-.026*math.exp(-((q-.49)/.18)**2)*math.exp(-((y-.14)/.65)**2)
def long(y,x):
 w,_,_=sec(y);u=min(1,abs(x)/w);f=max(0,1-(y+2.09)/.54);b=max(0,1-(2.09-y)/.48)
 return y+.265*f*f*u**2.6-.200*b*b*u**2.6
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
 w,t,_=sec(y);x=width(y,t)*u;z=t+.026*(1-u*u)+.030*math.exp(-((abs(u)-.72)/.18)**2)*math.exp(-((y+1.35)/.8)**2)
 return (x,long(y,x),z)
def roof(y,u):
 w,h=C(np.clip(y,-.80,1.49));_,t,_=sec(y);cr=.040*frac01((h-t)/.35)
 return (w*u,long(y,w*u),h-cr*abs(u)**3)
def cabin_side(y,v,s):
 _,t,_=sec(y);xt,_,zt=roof(y,s);xb=width(y,t)
 x=s*(xb*(1-v)+abs(xt)*v+.005*sin(pi*v))
 return (x,long(y,x),t*(1-v)+zt*v)
def cap(u,z,front=True,off=0):
 y=(-2.09 if front else 2.09);w,t,b=sec(y);x=width(y,min(t,z))*u;q=frac01((z-b)/(t-b))
 bulge=(.029*sin(pi*q)+(0 if front else .035*math.exp(-((q-.39)/.22)**2)*sin(pi*q)))*(1-u*u)
 return (x,long(y,x)-(1 if front else -1)*(bulge+off),z)
def cap_grid(u,v,front):
 y=-2.09 if front else 2.09;_,t,b=sec(y);z=b+((deck(y,u)[2] if front else t)-b)*v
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
  cx=s*.775;cz=.326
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
  for i in range(5):
   a=2*pi*i/5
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
   ys=sorted(set(np.linspace(-2.09,2.09,self.n(134,35)+1).tolist()+[c+.355*cos(pi*i/self.n(32,8)) for c in wheel_y for i in range(self.n(32,8)+1)]))
   n=self.n(14,5);pts=[side(y,j/n,s) for y in ys for j in range(n+1)];f=[]
   for i in range(len(ys)-1):
    for j in range(n):
     a=i*(n+1)+j;b=a+1;c=a+n+1;d=c+1;f.extend([(a,b,d),(a,d,c)])
   self.add(pts,f,'coat',orientation=(s,0,0))
   for y in (-.77,.62):
    _,t,b=sec(y);lo=max(b+.065,arch(y)+.026);pts=[]
    for i in range(self.n(28,8)+1):
     v=i/self.n(28,8);z=lo+(t-lo)*v;yy=y+.12*(1-v);x=s*(width(yy,z)+.007);pts.append((x,long(yy,x),z))
    self.tube(pts,.003,'trim',(38,41,46))
   y=.39;_,t,_=sec(y);z=t-.125;x=s*(width(y,z)+.015);self.ell((x,y,z),(.016,.095,.017),'alloy',seg=20,rings=10)
   self.grid(lambda a,b: (s*(width(-.81+1.55*a,.168+.076*b)+.010),-.81+1.55*a,.168+.076*b),'coat',42,6,orientation=(s,0,0))
   self.grid(lambda a,b:cabin_side(-.80+2.29*a,.10*b,s),'coat',65,4,orientation=(s,0,0))
   self.grid(lambda a,b:cabin_side(-.80+2.29*a,.92+.08*b,s),'coat',65,4,orientation=(s,0,0))
   for a,b,r in [(-.80,-.65,'coat'),(-.65,.50,'glass'),(.50,.57,'trim'),(.57,.91,'glass'),(.91,1.49,'coat')]:
    self.grid(lambda u,v:cabin_side(a+(b-a)*u,.10+.82*v,s),r,32,12,orientation=(s,0,0))
   self.ell((s*.82,-.51,.960),(.06,.046,.039),'coat',seg=16,rings=10)
   self.ell((s*.922,-.52,.996),(.10,.095,.051),'coat',seg=24,rings=12)
   self.ell((s*.940,-.447,.996),(.071,.014,.032),'glass',seg=20,rings=10)
   for cy in wheel_y:self.wheel(s,cy)
  self.grid(lambda a,b:deck(-2.09+1.29*a,2*b-1),'coat',65,40,orientation=(0,0,1))
  self.grid(lambda a,b:deck(1.49+.60*a,2*b-1),'coat',30,38,orientation=(0,0,1))
  for a,b,r in [(-.80,-.19,'glass'),(-.19,.67,'coat'),(.67,1.35,'glass'),(1.35,1.49,'coat')]:
   self.grid(lambda u,v:roof(a+(b-a)*u,2*v-1),r,31,34,orientation=(0,0,1))
  for y in (-.80,1.49):self.grid(lambda a,b:tuple(np.array(deck(y,2*a-1))*(1-b)+np.array(roof(y,2*a-1))*b), 'coat',30,3)
  for fr in (True,False):self.grid(lambda a,b:cap_grid(2*a-1,b,fr),'coat',40,25,orientation=(0,-1 if fr else 1,0))
  self.box_round((0,.0,.24),(.64,1.74,.07),'interior')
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
  # Wide low intake, two outer air scoops, two distinct round headlamp pairs.
  patch([(-.58,.432),(.58,.432),(.68,.365),(.52,.277),(-.52,.277),(-.68,.365)],'trim',off=.033)
  for z in (.301,.333,.369,.403):
   self.tube([cap(u,z,True,.045) for u in np.linspace(-.51,.51,self.n(24,7))],.005,'flat',(73,81,91))
  for x in (-1,1):
   patch([(x*.66,.448),(x*.95,.490),(x*.88,.373),(x*.79,.28),(x*.67,.301)],'trim',off=.026)
   # Main headlight pods follow sloping front fenders, oval backing & circular rings.
   def head(a,b,shift=0):
    A=2*pi*a;rad=b;yy=-1.755+.215*sin(A)*rad
    # Fit the elliptical lens to the actual compound-curved fender surface.
    u=x*.77+.138*cos(A)*rad
    xx,Y,Z=deck(yy,u)
    return (xx,Y,Z+.004+.007*(1-rad*rad)+shift)
   self.grid(lambda a,b:head(a,b,.006),'trim',40,12,orientation=(0,0,1))
   self.grid(lambda a,b:head(a,b*.92,.012),'flat',40,10,orientation=(0,0,1),color=(86,102,120))
   self.tube([head(a,.75,.019) for a in np.linspace(0,1,self.n(48,16)+1)],.0055,'flat',(215,231,242),n=10)
   p=head(0,0,.020);self.ell(p,(.035,.051,.011),'flat',(143,164,179),seg=20,rings=10)
   # Separate inset round driving lights on the nose.
   xx=x*.38;yy=long(-2.09,xx)-.030;zz=.557
   self.ell((xx,yy,zz),(.082,.017,.082),'trim',seg=26,rings=12)
   self.ell((xx,yy-.008,zz),(.072,.009,.072),'flat',(165,185,201),seg=26,rings=12)
   self.tube([(xx+.060*cos(a),yy-.016,zz+.060*sin(a)) for a in np.linspace(0,2*pi,self.n(40,13)+1)],.005,'flat',(225,235,244),n=9)
   # Rear red narrow, tapered X-shaped light elements.
   poly=[(x*.37,.694),(x*.91,.745),(x*.99,.716),(x*.92,.658),(x*.50,.650)]
   patch(poly,'trim',False,.014)
   self.tube([cap(x*u,z,False,.025) for u,z in [(.42,.684),(.66,.698),(.91,.728),(.80,.693),(.61,.665)]],.008,'light',(196,23,34))
   self.tube([cap(x*u,z,False,.026) for u,z in [(.46,.656),(.68,.692),(.91,.705)]],.005,'flat',(195,44,55))
   patch([(x*.68,.455),(x*.90,.468),(x*.90,.445),(x*.70,.428)],'light',False,.015)
  patch([(-.39,.616),(.39,.616),(.36,.535),(-.36,.535)],'trim',False,.018)
  patch([(-.27,.598),(.27,.598),(.27,.553),(-.27,.553)],'flat',False,.022,(157,165,175))
  patch([(-.72,.414),(.72,.414),(.65,.301),(.46,.269),(-.46,.269),(-.65,.301)],'carbon',False,.04)
  # Finished upper edge of the rear deck.
  self.grid(lambda a,b:deck(1.43+.64*a,2*b-1),'coat',32,40,orientation=(0,0,1))
  # One central polygonal exhaust, no wing.
  self.tube([(.0,2.055,.33),(.0,2.147,.33)],.061,'alloy',(179,185,191),n=10)
  self.ell((0,2.153,.33),(.047,.009,.047),'trim',seg=24,rings=12)
  for s in (-1,1):
   self.box_round((s*.34,-.08,.51),(.19,.27,.078),'interior',(47,49,53))
   self.box_round((s*.34,.16,.71),(.19,.073,.22),'interior',(45,47,51))
   self.box_round((s*.34,.20,.958),(.095,.06,.09),'interior')
   self.box_round((s*.65,.10,.65),(.025,.55,.09),'interior')
  self.box_round((0,-.52,.783),(.66,.24,.080),'interior',(32,34,39))
  self.box_round((-.34,-.44,.876),(.14,.08,.037),'interior')
  self.box_round((0,-.02,.58),(.10,.38,.07),'interior')
  self.tube([(-.34+.14*cos(a),-.38-.04*sin(a),.845+.13*sin(a)) for a in np.linspace(0,2*pi,self.n(34,12)+1)],.016,'interior')
  self.ell((-.34,-.38,.845),(.060,.030,.053),'interior')
 def write(self):
  groups=[]
  for (r,w),(ps,ns,cs,us) in self.g.items():
   p,n,c,u=(np.concatenate(x) for x in (ps,ns,cs,us));t=len(p)//9
   assert t and len(n)==len(p) and len(c)==len(p) and len(u)==t*6
   groups.append(dict(role=r,wheel=w,triangles=t,position=enc(p.tobytes()),normal=enc(n.tobytes()),color=enc(c.tobytes()),uv=enc(u.tobytes())))
  total=sum(x['triangles'] for x in groups)
  payload=dict(format=1,id='a110',lod=self.lod,units='m',orientation='x-right-y-up-z-tail',groups=groups)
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
