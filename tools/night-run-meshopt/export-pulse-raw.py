import sys,json,pathlib,bpy,base64
root=pathlib.Path(sys.argv[-1]);sys.path.insert(0,str(root/'nr-asset-qa/tools'));import import_night_run_car as c
source=root/'nr-licensed-sources/car-artsy-opt.glb';mapping=c.read_map(root/'nr-asset-qa/tools/pulse.json');c.load_source(source);obs=c.source_objects(mapping);transform=c.normalize_source(obs,'-y',4.9);cache=c.ImageCache();out=root/'nr-licensed-sources/pulse-raw';out.mkdir(exist_ok=True)
items=[]
for i,ob in enumerate(obs):
 gs=c.gather([ob],transform,mapping,cache,1)
 for j,g in enumerate(gs):

  if ob.name.startswith(('front_light.base','rear_light.base')):g['color']=base64.b64encode(bytes([75,90,105])*g['triangles']*3).decode()
  file=f'{i:03d}-{j:02d}.json';(out/file).write_text(json.dumps(g,separators=(',',':')));items.append({'file':file,'object':ob.name,'role':g['role'],'wheel':g['wheel'],'triangles':g['triangles']})
 print(ob.name,sum(g['triangles'] for g in gs),flush=True)
(out/'index.json').write_text(json.dumps(items));print('DONE',len(items),flush=True)
