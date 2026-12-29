#!/usr/bin/env python3
"""Offline, opt-in conversion of authorized automotive meshes for Night Run.
Run in Blender background mode; no downloads, no network or game-rip inputs.
See game/night-run/IMPORTED-CARS.md for attribution and artist review steps.
"""
import bpy
import argparse
import base64
import json
import math
import re
import struct
import sys
from array import array
from collections import defaultdict
from pathlib import Path
from mathutils import Vector

BUDGETS = (4500, 18000, 48000)
WHEEL_OVERRIDES=set()
PREFER_SILHOUETTE=False
ROLES = {'coat', 'glass', 'carbon', 'flat', 'rubber', 'alloy', 'trim', 'interior', 'lens', 'light'}
LICENSES = {'CC0-1.0', 'CC-BY-4.0', 'CC-BY-3.0', 'OWNED'}
AXES = {'+x': Vector((1, 0, 0)), '-x': Vector((-1, 0, 0)),
        '+y': Vector((0, 1, 0)), '-y': Vector((0, -1, 0))}

def args(argv):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--input', type=Path)
    p.add_argument('--id')
    p.add_argument('--length', type=float, help='Overall catalog car length in metres')
    p.add_argument('--front', choices=AXES, help='Nose direction in Blender after import (Z up)')
    p.add_argument('--role-map', type=Path, help='JSON mapping exact material/object names to roles; null skips an object')
    p.add_argument('--output', type=Path, help='Output folder for this exact car ID')
    p.add_argument('--source', help='Authoritative source URL or user-provided:identifier for OWNED')
    p.add_argument('--author')
    p.add_argument('--license', choices=sorted(LICENSES))
    p.add_argument('--attribution')
    p.add_argument('--confirm-permission', action='store_true', help='Confirm rights to adapt and redistribute these source assets')
    p.add_argument('--weld', action='store_true', help='Offline weld duplicate seam vertices before simplifying high-poly source')
    p.add_argument('--prefer-silhouette',action='store_true',help='Allocate more LOD detail to visible body panels, glass and lamps')
    p.add_argument('--wheel-object',action='append',default=[],help='Exact wheel geometry object name override; repeat as needed')
    p.add_argument('--self-test', action='store_true', help='Synthetic geometry test in memory; writes no files')
    return p.parse_args(argv)

def read_map(path):
    if not path:
        return {}
    data=json.loads(path.read_text('utf8'))
    if not isinstance(data,dict):
        raise ValueError('Role map must be a JSON object')
    for name,role in data.items():
        if not isinstance(name,str) or (role is not None and role not in ROLES):
            raise ValueError('Invalid role mapping '+str(name))
    return data

def load_source(path):
    if not path.exists():
        raise FileNotFoundError(path)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    suffix=path.suffix.lower()
    if suffix in ('.glb','.gltf'):
        bpy.ops.import_scene.gltf(filepath=str(path))
    elif suffix=='.obj':
        if hasattr(bpy.ops.wm,'obj_import'):
            bpy.ops.wm.obj_import(filepath=str(path))
        else:
            bpy.ops.import_scene.obj(filepath=str(path))
    else:
        raise ValueError('Only GLB, glTF and OBJ sources supported; unpack authorized archives first')

def source_objects(role_map):
    found=[ob for ob in bpy.context.scene.objects if ob.type=='MESH' and role_map.get(ob.name,'keep') is not None]
    if not found:
        raise ValueError('No mesh objects found')
    # No automatic stripping by guess: an artist should explicitly exclude
    # vendor badges/logos or other components they lack rights to redistribute.
    return found

def role_of(ob, material, role_map):
    mn=material.name if material else ''
    if ob.name in role_map:
        return role_map[ob.name]
    if mn in role_map:
        return role_map[mn]
    name=(mn+' '+ob.name).lower()
    if re.search(r'(head.?light|tail.?light|brake.?light|signal.?light|lamp|emissive|led)',name):
        return 'light'
    if re.search(r'(lens|indicator.?cover)',name):
        return 'lens'
    if re.search(r'(wind.?shield|windscreen|glass|window|glazing)',name):
        return 'glass'
    if 'carbon' in name:
        return 'carbon'
    if re.search(r'(tire|tyre|rubber|tread)',name):
        return 'rubber'
    if re.search(r'(wheel|rim|brake.?disc|brake.?rotor|chrome|alloy|steel|exhaust|metal)',name):
        return 'alloy'
    if re.search(r'(seat|interior|dashboard|steering.?wheel|leather|cabin|carpet|console)',name):
        return 'interior'
    if re.search(r'(paint|body.?panel|body.?work|bonnet|hood|fender|door.?panel|bumper|coachwork|roof.?panel)',name):
        return 'coat'
    if re.search(r'(grille|grill|trim|plastic|gasket|vent|diffuser)',name):
        return 'trim'
    return 'flat'

def is_wheel(ob, material):
    if ob.name in WHEEL_OVERRIDES:return True
    tag=(ob.name+' '+(material.name if material else '')).lower()
    return bool(re.search(r'(wheel|rim|tire|tyre|tread|brake.?disc|brake.?rotor|caliper|pneu|jante|disqu_frein|circle\.00[2-5]_material\.01[457]|^w[fr][lr]_)',tag)) and not bool(re.search(r'(steering|interior)',tag))

def uv_of(mesh,li):
    layer=mesh.uv_layers.active
    if layer is None:
        return (0.0,0.0)
    uv=layer.data[li].uv
    return float(uv.x),float(uv.y)

def shaders(material):
    base=(.40,.43,.47)
    image=None
    if not material:
        return base,image
    base=tuple(material.diffuse_color[:3])
    if material.use_nodes and material.node_tree:
        nodes=material.node_tree.nodes
        bs=next((n for n in nodes if n.type=='BSDF_PRINCIPLED'),None)
        if bs:
            inp=bs.inputs.get('Base Color')
            if inp:
                base=tuple(inp.default_value[:3])
                # glTF/OBJ importers generally link the image directly.
                # A complex procedural material needs an authored bake;
                # never pretend that an unknown node graph was reproduced.
                if inp.is_linked:
                    node=inp.links[0].from_node
                    if node.type=='TEX_IMAGE' and node.image:
                        image=node.image
                    else:
                        print('WARNING unresolved Base Color node:',material.name,node.type)
    return base,image

class ImageCache:
    def __init__(self):
        self.images={}
    def sample(self,image,u,v):
        if image is None or not image.size[0] or not image.size[1]:
            return None
        k=image.as_pointer()
        if k not in self.images:
            # Packed RGBA, read once per texture rather than one API call per vertex.
            pixels=array('f',[0])*len(image.pixels)
            image.pixels.foreach_get(pixels)
            self.images[k]=(int(image.size[0]),int(image.size[1]),pixels)
        w,h,pixels=self.images[k]
        x=min(w-1,int((u%1)*w));y=min(h-1,int((v%1)*h))
        i=(y*w+x)*4
        return tuple(float(pixels[i+j]) for j in range(3))

def srgb_byte(v):
    v=max(0,min(1,float(v)))
    s=v*12.92 if v<=.0031308 else 1.055*v**(1/2.4)-.055
    return max(0,min(255,round(s*255)))

def normal_loop(mesh,li):
    try:
        return mesh.corner_normals[li].vector
    except Exception:
        return mesh.loops[li].normal

def normalize_source(objects,front,length):
    up=Vector((0,0,1));tail=-AXES[front];right=up.cross(tail)
    def basis(p):
        return Vector((p.dot(right),p.dot(up),p.dot(tail)))
    points=[]
    deps=bpy.context.evaluated_depsgraph_get()
    for ob in objects:
        ev=ob.evaluated_get(deps);mesh=ev.to_mesh()
        try:
            points.extend(basis(ev.matrix_world@v.co) for v in mesh.vertices)
        finally:
            ev.to_mesh_clear()
    if not points:
        raise ValueError('Empty mesh')
    mins=Vector(tuple(min(p[i] for p in points) for i in range(3)))
    maxs=Vector(tuple(max(p[i] for p in points) for i in range(3)))
    extent=maxs-mins
    if extent.z<=1e-6:
        raise ValueError('Wrong orientation or empty vehicle')
    scale=length/extent.z
    dims=extent*scale
    if not (.9<=dims.x<=3.5 and .65<=dims.y<=3.2 and 2.6<=dims.z<=6.8):
        raise ValueError('Implausible dimensions after axis/scale normalization '+str(tuple(dims)))
    center=Vector(((mins.x+maxs.x)/2,mins.y,(mins.z+maxs.z)/2))
    return basis,center,scale,tuple(dims)

def tri_count(objects):
    deps=bpy.context.evaluated_depsgraph_get();total=0
    for ob in objects:
        ev=ob.evaluated_get(deps);mesh=ev.to_mesh()
        try:
            mesh.calc_loop_triangles();total+=len(mesh.loop_triangles)
        finally:
            ev.to_mesh_clear()
    return total

def pack(group):
    def b64(a,fmt):
        # Explicit little-endian signed integer representation.
        return base64.b64encode(struct.pack('<'+str(len(a))+fmt,*a)).decode('ascii')
    return {'role':group['role'],'wheel':group['wheel'],'triangles':len(group['p'])//9,
            'position':b64(group['p'],'h'),'normal':b64(group['n'],'b'),
            'color':b64(group['c'],'B'),'uv':b64(group['uv'],'h')}

def gather(objects, transform, role_map, images, ratio):
    basis,center,scale,_=transform
    groups={}
    deps=bpy.context.evaluated_depsgraph_get()
    modifiers=[]
    try:
        if ratio<.999:
            for ob in objects:
                # Blender's offline collapse decimator keeps authored geometry,
                # material IDs and UVs; no approximated primitive replacement.
                m=ob.modifiers.new('Night Run offline LOD','DECIMATE')
                factor=1.0
                if PREFER_SILHOUETTE:
                    roles={role_of(ob,mat,role_map) for mat in ob.data.materials} if ob.data.materials else {role_of(ob,None,role_map)}
                    if 'coat' in roles:factor=6.0
                    elif roles.intersection({'glass','lens','light'}):factor=4.0
                    elif 'rubber' in roles:factor=1.7
                    elif 'interior' in roles:factor=1.3
                    else:factor=.7
                m.ratio=max(.00005,min(1.0,ratio*factor));m.use_collapse_triangulate=True
                modifiers.append((ob,m))
            bpy.context.view_layer.update()
        for ob in objects:
            ev=ob.evaluated_get(deps);mesh=ev.to_mesh()
            try:
                mesh.calc_loop_triangles()
                world=ev.matrix_world;normal_world=world.to_3x3().inverted_safe().transposed()
                materials=list(mesh.materials)
                material_info={}
                for tri in mesh.loop_triangles:
                    idx=tri.material_index
                    if idx not in material_info:
                        mat=materials[idx] if 0<=idx<len(materials) else None
                        role=role_of(ob,mat,role_map)
                        material_info[idx]=(role,is_wheel(ob,mat),*shaders(mat))
                    role,wheel,base,image=material_info[idx]
                    if role is None:
                        continue
                    g=groups.setdefault((role,wheel),{'role':role,'wheel':wheel,'p':[],'n':[],'c':[],'uv':[]})
                    for li,vi in zip(tri.loops,tri.vertices):
                        p=(basis(world@mesh.vertices[vi].co)-center)*scale
                        q=basis(normal_world@normal_loop(mesh,li)).normalized()
                        if q.length<.12:
                            q=basis(normal_world@tri.normal).normalized()
                        if q.length<.12:
                            q=Vector((0,1,0))
                        u,v=uv_of(mesh,li)
                        rgb=images.sample(image,u,v) or base
                        if role=='coat':
                            # Body paint is recolored by existing garage palette.
                            # Textured body luminance may retain shading; stock
                            # flat base colors use a neutral full-brightness tint.
                            shade=max(.15,min(1,.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2])) if image else 1
                            rgb=(shade,shade,shade)
                        g['p'].extend(max(-32768,min(32767,round(f*1000))) for f in p)
                        g['n'].extend(max(-127,min(127,round(f*127))) for f in q)
                        g['c'].extend(srgb_byte(f) for f in rgb)
                        g['uv'].extend(max(-32768,min(32767,round(f*4096))) for f in (u,v))
            finally:
                ev.to_mesh_clear()
    finally:
        for ob,m in modifiers:
            ob.modifiers.remove(m)
        bpy.context.view_layer.update()
    return [pack(g) for g in groups.values() if g['p']]

def build_package(objects,id,lod,transform,role_map,images,count):
    budget=BUDGETS[lod]
    ratio=min(1.,budget/max(count,1)*.95)
    for attempt in range(10):
        groups=gather(objects,transform,role_map,images,ratio)
        total=sum(g['triangles'] for g in groups)
        print('LOD',lod,'attempt',attempt,'ratio',ratio,'triangles',total,flush=True)
        if 0<total<=budget:
            if not any(g['role']=='coat' for g in groups):
                raise ValueError('No paint role; supply material mappings')
            return {'format':1,'id':id,'lod':lod,'units':'m','orientation':'x-right-y-up-z-tail','groups':groups}
        ratio*=min(.86,budget/max(total,1)*.91)
    raise ValueError(f'Decimation could not meet LOD {lod} triangle budget; artist-authored low-LOD source required')

def self_test():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    # Deliberately synthetic test-only fixture, never a production car.
    for name,location,scale,role in [
        ('FixturePaint',(0,0,.9),(1,2.1,.75),'coat'),
        ('FixtureGlass',(0,.2,1.45),(.7,.8,.25),'glass'),
        ('FixtureTire',(1.04,1.3,.32),(.24,.32,.32),'rubber')]:
        bpy.ops.mesh.primitive_cube_add(size=2,location=location)
        ob=bpy.context.object;ob.name=name;ob.scale=scale
        mat=bpy.data.materials.new(name);ob.data.materials.append(mat)
    mapping={'FixturePaint':'coat','FixtureGlass':'glass','FixtureTire':'rubber'}
    objects=source_objects(mapping)
    transform=normalize_source(objects,'-y',4.2)
    count=tri_count(objects);images=ImageCache()
    for lod in range(3):
        p=build_package(objects,'fixture',lod,transform,mapping,images,count)
        assert set(g['role'] for g in p['groups'])=={'coat','glass','rubber'}
        assert sum(g['triangles'] for g in p['groups'])<=BUDGETS[lod]
        assert all(len(base64.b64decode(g['position']))==g['triangles']*18 for g in p['groups'])
    print('PASS Blender source normalization, role mapping, binary packing and all LOD budgets (synthetic fixture only)')

def main(a):
    if a.self_test:
        self_test();return
    if not (a.input and a.id and re.fullmatch(r'[a-z0-9_-]{1,32}',a.id) and a.front and a.length and 2.6<=a.length<=6.8 and a.output):
        raise ValueError('Input, safe car ID, front axis, length, output required')
    if not (a.confirm_permission and a.license in LICENSES and a.author and a.attribution and a.source and
            (a.source.startswith('https://') or a.license=='OWNED' and a.source.startswith('user-provided:'))):
        raise ValueError('Verified source/author/license/attribution and redistribution permission required')
    global PREFER_SILHOUETTE
    PREFER_SILHOUETTE=a.prefer_silhouette
    WHEEL_OVERRIDES.update(a.wheel_object)
    load_source(a.input.resolve())
    mapping=read_map(a.role_map)
    objects=source_objects(mapping)
    if a.weld:
        import bmesh
        for ob in objects:
            bm=bmesh.new();bm.from_mesh(ob.data)
            if bm.verts:
                span=max(max(v.co[j] for v in bm.verts)-min(v.co[j] for v in bm.verts) for j in range(3))
                before=len(bm.verts);bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=max(1e-7,span*1e-5));bm.to_mesh(ob.data);ob.data.update()
                print('Weld',ob.name,before,len(bm.verts),flush=True)
            bm.free()
    transform=normalize_source(objects,a.front,a.length);count=tri_count(objects);images=ImageCache()
    print('Source triangles',count,'normalized width,height,length',transform[-1])
    print('Material names',sorted({m.name for o in objects for m in o.data.materials if m}))
    # Build and verify all packages before writing any output.
    packages=[build_package(objects,a.id,lod,transform,mapping,images,count) for lod in range(3)]
    a.output.mkdir(parents=True,exist_ok=True)
    for lod,data in enumerate(packages):
        path=a.output/f'lod{lod}.nrmesh.json'
        path.write_text(json.dumps(data,separators=(',',':')),'utf8')
        print(path, sum(g['triangles'] for g in data['groups']),'triangles',path.stat().st_size,'bytes')
    metadata={'author':a.author,'license':a.license,'source':a.source,'attribution':a.attribution,
              'lods':{str(lod):f'assets/imported/{a.id}/lod{lod}.nrmesh.json' for lod in range(3)}}
    (a.output/'manifest-entry.json').write_text(json.dumps({a.id:metadata},ensure_ascii=False,indent=2)+'\n','utf8')
    print('Review all orientations, material mapping, license and logo exclusion before adding manifest entry.')

if __name__=='__main__':
    argv=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    main(args(argv))
