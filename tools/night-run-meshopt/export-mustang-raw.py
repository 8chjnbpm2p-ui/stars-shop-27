import sys,json,pathlib,bpy
root=pathlib.Path(sys.argv[-1]);sys.path.insert(0,str(root/'nr-models/tools'));import import_night_run_car as c
source=root/'nr-licensed-sources/mustang.glb';mapping=c.read_map(root/'nr-licensed-sources/roles/mustang.json');c.load_source(source);obs=c.source_objects(mapping);transform=c.normalize_source(obs,'-y',4.79);cache=c.ImageCache();out=root/'nr-licensed-sources/mustang-raw';out.mkdir(exist_ok=True)
items=[]
for i,ob in enumerate(obs):
 gs=c.gather([ob],transform,mapping,cache,1)
 for j,g in enumerate(gs):
  file=f'{i:03d}-{j:02d}.json';(out/file).write_text(json.dumps(g,separators=(',',':')));items.append({'file':file,'object':ob.name,'role':g['role'],'wheel':g['wheel'],'triangles':g['triangles']})
 print(ob.name,sum(g['triangles'] for g in gs),flush=True)
(out/'index.json').write_text(json.dumps(items));print('DONE',len(items),flush=True)
