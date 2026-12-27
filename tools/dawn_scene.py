"""Original Block World title scene. blender -b -t 6 -P tools/dawn_scene.py -- /absolute/output.png 1600"""
import bpy, math, sys, random
from mathutils import Vector
from math import sin,cos,pi
args=sys.argv[sys.argv.index('--')+1:]
random.seed(71)
r=random.random
choose=random.choice
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
sc.render.engine='CYCLES'
sc.cycles.samples=32
sc.cycles.max_bounces=2
sc.cycles.use_denoising=False
sc.render.resolution_x=int(args[1])
sc.render.resolution_y=int(args[1]) * 10 // 16
sc.render.resolution_percentage=100
sc.world=bpy.data.worlds.new('Sky')
sc.world.color=(.51,.61,.96)
sc.view_settings.view_transform='AgX'
sc.view_settings.look='AgX - Medium High Contrast'
mats={}
v=[]; f=[]; ids=[]
def col(c):return tuple((int(c[i:i+2],16)/255)**2.2 for i in (0,2,4))
def mat(c):
 if c not in mats:
  a=bpy.data.materials.new(c)
  a.use_nodes=True
  s=a.node_tree.nodes.get('Principled BSDF')
  s.inputs['Base Color'].default_value=(*col(c),1)
  s.inputs['Roughness'].default_value=.13 if c=='3688a5' else .85
  if len(c)>6:
   s.inputs['Emission Color'].default_value=(*col(c),1)
   s.inputs['Emission Strength'].default_value=float(c[6:])
  mats[c]=(a,len(mats))
 return mats[c][1]
def cube(x,y,z,w,d,h,c,tilt=0,turn=0):
 b=len(v)
 for i,j,k in ((-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)):
  u=(i*w*cos(tilt)-k*h*sin(tilt))*.5
  a=j*d*.5
  v.append((x+u*cos(turn)-a*sin(turn),y+a*cos(turn)+u*sin(turn),z+(i*w*sin(tilt)+k*h*cos(tilt))*.5))
 for q in ((3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)):f.append(tuple(b+i for i in q))
 ids.extend([mat(c)]*6)
# layered sky
for i in range(125):
 t=min(1,max(0,(i-22)/85))
 colors=[(255,168,114),(255,138,114),(173,110,183),(70,89,173),(26,46,116)]
 j=min(3,int(t*4));u=t*4-j
 c=''.join('%02x'%round(a+(b-a)*u) for a,b in zip(colors[j],colors[j+1]))
 cube(0,110,i*.61-12,210,.1,.63,c+'1.7')
cube(3.8,82,19.2,8,.2,8,'ffcd757')
for i in range(39):
 x=r()*136-68;y=65+r()*10;z=8+r()*24
 for j in range(random.randint(1,5)):
  cube(x+r()*7,y+j*.1,z+j*.6,2+r()*11,1,.7,choose(['ff98771.9','ffb8781.8','ef97a71.3']))
for i in range(120):
 x=r()*140-70;z=r()*17+19
 cube(x,92,z,.15,.1,.15,'fce1d63')
for band in range(3):
 for x in range(-72,73):
  h=int(7+3*sin(x*.135+band*3)+1.6*cos(x*.4-band)+r()*2+max(0,5-abs(x-22+band*8))*.8-band*2.1)
  y=50-11*band+round(2*sin(x/4));h=max(1,h)
  cube(x,y,h/2-2,1,6,h+4,['ab6d980.35','7562900.32','394a730.25'][band])
  if band==0 and h>=9:cube(x,y,h+.5,1,6,1,'ffd3b01')
cube(0,0,-.1,120,92,.2,'3688a5')
for i in range(510):
 x=r()*50-25;y=r()*36-14
 cube(x,y,.007,.25+r()*2,.035+r()*.12,.01,'ffad683' if abs(x-4)<r()*2 else choose(['77c6da.4','7786cb.3','ea9d9c.7']))
bark='552e30'
def tree(x,y,z,a,kind=0):
 def b(u,v,h,w,d,l,c):cube(x+u*a,y+v*a,z+h*a,w*a,d*a,l*a,c)
 b(0,0,2,.65,.65,4,bark)
 if kind:
  for j in range(5):
   k=2.8-j*.45
   b(0,0,1.9+j*.91,k,k,.95,choose(['195454','225c54','20534e','337365']))
   for n in (-1,1):b(0,n*k*.52,1.74+j*.91,k*.48,.42,.65,'225957')
 else:
  for j in range(95):
   u=random.randint(-4,4);o=random.randint(-4,4);t=random.randint(-2,3)
   if u*u+o*o+t*t*2>19:continue
   b(u*.57,o*.57,4.1+t*.58,1.22,1.22,1.25,choose(['ac3559','df525f','f8816d','fe996a','e2615c'] if kind==0 else ['6f993f','a9bc40','b49c36']))
for x in range(-43,44):
 for y in range(8,28):
  h=round((sin(x*.25)+cos(y*.24+x*.15))*1.3+y*.17)
  if h<=0:continue
  cube(x,y,h*.5-1,1,1,h+2,choose(['255056','3b6156','2a5455']))
  if r()<.082 and abs(x)>4:tree(x,y,h,.24+r()*.41,1)
for x in range(-28,29):
 for y in range(-20,14):
  t=min(math.hypot((x-8)*.72,y-4)-6,math.hypot(x+10,y-1)-7,math.hypot((x-3)*.54,y+20)-6.5)
  if t>r()*.84:continue
  h=max(.45,round(min(3.7,1-t*.58+r()*.5)*2)/2)
  if 3<=x<=11 and 0<=y<=8:h=3.5
  cube(x,y,h/2-1,1,1,h+2,choose(['754339','965238','7d4940']))
  cube(x,y,h,1,1,.3,choose(['91aa39','649436','759b39','b1be41']))
  if (x<3 or y<0 or x>11) and r()<.52:
   for _ in range(4):
    u=x+r()-.5;o=y+r()-.5
    cube(u,o,h+.24,.07,.07,.35,choose(['879d31','698c28','afbc34']))
    if r()<.29:cube(u,o,h+.49,.16,.17,.17,choose(['ff795b.8','ffd961.8','fff0c3.8']))
for x,y,h,a,k in [(13,2,3,1.41,0),(13,4,3,1.48,1),(-9,2,3,2,0),(-7,1,3,1.3,1),(3,6,3.5,.71,1),(10,8,3,1.21,1),(5,7,3,.74,1),(1,2,1,.64,2),(-10,-8,0,1.75,1),(16,-5,0,2.3,1)]:tree(x,y,h,a,k)
# Timber-frame observatory
def hut(x,y,z,w,d,h,c):
 a=.52
 def b(i,j,k,u,v,l,col):cube(x+i*cos(a)-j*sin(a),y+j*cos(a)+i*sin(a),z+k,u,v,l,col,0,a)
 b(0,0,h/2,w,d,h,'df8d50')
 for i in (-1,1):
  for j in (-1,1):b(i*w/2,j*d/2,h/2,.32,.32,h+.3,'552836')
 for j in (-1,1):
  b(0,j*d/2,h,w+.4,.22,.28,bark)
  for i in (-w*.3,w*.3):
   b(i,j*d/2,h*.54,.86,.24,1.27,bark)
   for o in (-1,1):
    for t in (-1,1):b(i+o*.18,j*(d/2+.14),h*.54+t*.27,.28,.05,.43,'ff9e328')
 b(0,-d/2,1,.9,.19,2,bark)
 for o in range(1,6):
  b(-w/2,-d/2+o*d/6,h*.53,.18,.44,1,'ffac3c4')
 for j in range(7):
  u=(w+1.25)*(7-j)/7
  b(0,0,h+j*.34,u-.33,d,.38,'b36640')
  for i in (-1,1):
   b(i*(u/2-.17),0,h+j*.34,.57,d+1,.42,choose([c,'8f3540','bc4541']))
   b(i*(u/2-.17),-d/2-.54,h+j*.34,.57,.12,.42,'4a2836')
 b(0,-d/2-.03,h+.7,.68,.21,.88,'ffbd506')
 b(.85,.7,h+1.75,.72,.65,3.5,'543037')
 for i in range(6):b(.85+i*.24,.7,h+3.7+.48*i,.3+i*.06,.39,.31+i*.05,'ffe39d.6')
hut(7.0,3.5,3.56,4,4,3.1,'ea6845')
# wooden jetty, posts and festoon lights
for i in range(22):
 y=-6+.34*i;cube(4,y,.49,1.65,.327,.2,choose(['b77547','bd824f','955332']))
 if i%7==0:
  for j in (-1,1):
   cube(4+j*.78,y,.39,.2,.22,1.5,bark)
   if j==1:cube(4+j*.78,y,1.33,.28,.27,.39,'ffaf388')
for i in range(6):cube(4,-1+i*.44,.82+i*.48,1.7,.48,.51,'804536')
for i in range(20):
 x=2+i*.5
 z=7-.96*sin(i*.33)
 cube(x,-.4,z,.56,.034,.04,'4d282b')
 if i%2:cube(x,-.4,z-.14,.12,.12,.21,'ffb64e8')
for i in (2,11.5):cube(i,-.4,4.1,.11,.11,6,bark)
mesh=bpy.data.meshes.new('Dawn')
mesh.from_pydata(v,[],f)
for m,_ in mats.values():mesh.materials.append(m)
mesh.polygons.foreach_set('material_index',ids)
sc.collection.objects.link(bpy.data.objects.new('Islands',mesh))
bpy.ops.object.light_add(type='SUN',location=(-10,-10,12))
sun=bpy.context.object
sun.data.energy=4.5;sun.data.color=(1,.61,.31);sun.data.angle=.16
sun.rotation_euler=Vector((.9,.45,-.68)).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(location=(0,-26,9.2))
cam=sc.camera=bpy.context.object
cam.rotation_euler=Vector((0,29,-3.5)).to_track_quat('-Z','Y').to_euler()
cam.data.lens=31
cam.data.clip_end=320
sc.render.filepath=args[0]
bpy.ops.render.render(write_still=True)
