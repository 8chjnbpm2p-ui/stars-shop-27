# Authorized imported 3D vehicles

The original 42 vehicle IDs, saved cars/paint/tuning, price and performance
remain untouched. **An imported vehicle is not installed merely because the
loader exists.** A car without a reviewed local manifest entry continues to use
its existing original procedural model; it must not be advertised as an
imported, manufacturer-accurate mesh.

## Add a vehicle

1. Obtain the original GLB/glTF/OBJ and any local textures from the artist, a
   verified open-license source, or your own authorized asset library. Check
   that adaptation and web redistribution are allowed. No game-extracted
   meshes, unauthorized logo/textures, or third-party remote loaders.
2. Inspect the model in Blender, including default animation/doors, orientation,
   proportion, materials, badge/logo rights, and texture rights. Import source
   in Blender and determine nose axis after import (Blender Z up).
3. Write an exact material role mapping JSON. Material names are preferred;
   object names are also accepted, with null excluding an object entirely.
   Recognized roles: coat, glass, lens, light, carbon, rubber, alloy, interior,
   trim, flat. Only coat is painted by the existing 24-color palette.
4. Run Blender offline, using the catalog vehicle's actual length in metres.

```sh
blender -b --factory-startup --python tools/import_night_run_car.py -- \
  --input /path/to/authorized-car.glb --id example-id --length 4.4 \
  --front=-y --role-map /path/to/roles.json \
  --output game/night-run/assets/imported/example-id \
  --source 'https://artist.example/authorized-car' --author 'Artist Name' \
  --license CC-BY-4.0 --attribution 'Artist Name, model title; CC BY 4.0. Modified and converted.' \
  --confirm-permission
```

For original privately supplied work the OWNED license identifier is accepted only
when adaptation/redistribution is explicitly authorized; use a documented
user-provided:identifier if no public source URL exists. Keep evidence in the
project's authorized records. Do not list example.invalid URLs as real sources.

The converter emits lod0 (up to 4,500 triangles for thumbnails/Canvas), lod1
(up to 18,000 triangles for live race), lod2 (up to 48,000 triangles for the
garage). It normalizes the **whole evaluated source mesh** once to meters, with
X right, Y up, positive Z tail. World transforms, author normals, UVs, material
role and base-color samples are packed in compact little-endian typed buffers.
Blender collapse-decimation is offline and keeps actual source surface topology,
not replacement primitives. Inspect all LOD silhouettes and material mapping.
Reject bad decimation rather than publishing missing parts or broken wheels.
A professional asset can provide artist-authored LODs instead; the converter
bounds each package and never decimates in the browser.

Complex shader graphs, high-frequency texture logos, animated doors, and
aftermarket mesh variants are **not** reproduced automatically. Base Color
images directly connected to the Principled shader are sampled into vertex
colors. For exact texture detail, artists should bake authorized colors/material
regions and supply role overrides. Recoloring preserves the stock mesh shape;
paint, tint, stance and functional upgrade stats continue to work, but imported
models require authored aftermarket parts to change actual spoiler/wheel/bodykit
designs visually. Current saved upgrades and physics are retained even when a
stock imported model does not have those variants.

5. Review the three output files against the source. Retain the attribution in
   the asset folder and add the generated manifest-entry.json object to
   imported-car-manifest.js. Manifest entries must name verified source, author,
   license, attribution, and exact local file path. The game accepts only the
   expected assets/imported/<id>/lod<n>.nrmesh.json and allowed licenses
   (CC0-1.0, CC-BY-4.0, CC-BY-3.0, or OWNED as described above).
   Credits are surfaced in the game's Settings when a manifest entry is present.

6. Verify model data source in the real game: garageCanvas and world canvas
   expose data-model-source="imported" only when a decoded imported mesh is
   actually used. A pending/missing/invalid package falls back to the existing
   model and cannot crash the whole game. WebGL uses game-ready LOD1 in races
   even in Ultra; high garage uses LOD2; software fallback and thumbnails use
   LOD0. Only selected/visible/peer models are fetched from the same host,
   and decoded CPU data has a bounded cache. Race mesh choice is frozen after
   countdown to avoid allocating a late asset on an impact frame.

## Pilot model and licensing

The CarConcept from the official Khronos glTF Sample Assets repository is an
existing independently authored licensed concept mesh, **not a named real car
or Koenigsegg Agera**. If installed it belongs under an appropriate fictional
catalog ID (for example Vortex). Its public official source:
https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept

Licensing per the source README: model © 2024 Darmstadt Graphics Group GmbH,
Eric Chadwick, based on a public-domain model by Unity Fan; CC BY 4.0.
https://creativecommons.org/licenses/by/4.0/
The separate Khronos logo/trademark is not part of this license. Review
and omit all logo-bearing objects/textures; the included role-map excludes
the License Plate and InteriorSteeringEmblem. If any other logos remain,
remove or mask before redistribution. Preserve attribution and state changes.

The role map in tools/night-run-carconcept-roles.json is tailored to that
specific source. It maps its first paint material to the editable coat and the
second paint group to secondary trim, preserving the two-tone surface roles.
After Blender's official glTF import the vehicle's nose faces -Y, and overall
source length is about 4.357m, so an appropriate fictional model length is
4.338m (Vortex). A separate asset is needed for every named real car.

## Tests

```sh
blender -b --factory-startup --python tools/import_night_run_car.py -- --self-test
node tests/test_night_run_imported_mesh.mjs
```

The self-test constructs a small synthetic fixture in memory to verify axes,
roles and serialization. The fixture is not advertised or installed as a car.

## v34 reviewed assets

- Vortex (fictional): CarConcept GLB per attribution above. Source SHA256 `c272098089d78c5cd9fd9f24ff50ee8acf8d932c55f2d55fc10adb6c8998966b`. Garage and race verified; source has 213k triangles, runtime 4,321 / 17,039 / 45,530 triangles.
- Mazda MX-5 NA: Lexyc16, [Mazda Miata MX-5 NA](https://sketchfab.com/3d-models/mazda-miata-mx-5-na-d51fcd44b74f4daf8012c41e0400c041), CC BY 4.0 [license](https://creativecommons.org/licenses/by/4.0/). The original authorized CC mesh was obtained from the public [Objaverse release](https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/000-108/d51fcd44b74f4daf8012c41e0400c041.glb), SHA256 `56e6c972b7236fff190d8bee36d32bbe3f3f17a89a00be7b9b6ce5681e569cf6`. No generative AI processing; deterministic geometry adaptation only. Non-vehicle plane excluded; offline LOD conversion and recolorable coat role. Runtime 4,259 / 17,079 / 45,579 triangles. Garage WebGL and mobile race verified.

Only those two vehicle IDs are installed. Other catalog cars still use the existing original models. No third-party game assets are included.
