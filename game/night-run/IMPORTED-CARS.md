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
   expected assets/imported/<id>/lod<n>.nrmesh.json (or the explicit gzip-compressed .nrmesh.json.gz variant) and allowed licenses
   (CC0-1.0, CC-BY-4.0, CC-BY-3.0, or OWNED as described above).
   Credits are surfaced in the game's Settings when a manifest entry is present.
   v38 uses explicit gzip files for new models to reduce initial download volume.
   The decoded JSON schema and triangle budgets are identical. The loader uses
   native DecompressionStream when available and the bundled MIT fflate fallback
   otherwise; the decompressed mesh remains subject to the 9 MB limit.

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

Those two vehicle IDs were installed in v34. No third-party game assets are included.

## v35 reviewed assets

- Ford Mustang GT 2019: [broawz.n.nove](https://sketchfab.com/3d-models/ford-mustang-gt-2019-5b737fd21a5f432080ee32b12cf26a37), source CC BY 4.0, Objaverse source SHA-256 `174f7051032bb5fd91828a8764ae88f1f1a32f39160cf9e216e807c2dfc43058`. Per-object meshoptimizer simplification preserves actual author geometry. LODs 4,054 / 16,719 / 44,912.
- Bugatti Chiron: [ALIEEEN](https://sketchfab.com/3d-models/free-bugatti-chiron-374890e62c5a44e9a739ca638b6e0a18), [authorized derivative](https://github.com/freaxnx01/game-rhyflitzer/blob/main/assets/hyper.LICENSE.md), CC BY 4.0. Derivative file SHA-256 `351c1013bc03d695ce944502c3c46e371fcf41705954b24c5f5d792ea78b3471`. LODs 4,285 / 17,096 / 30,164.
- Nissan Skyline R34 GT-R: [Lexyc16](https://sketchfab.com/3d-models/nissan-skyline-r34-gt-r-ff8fb2251dfa4bb9979e7022c5a6666c), CC BY 4.0, Objaverse file SHA-256 `4436c0faad3892e6250856eff6b60dfbca7ee1e8b2e3b6336a6c4c2f6834a1b7`. Badge omitted, tire material corrected. LODs 4,268 / 17,090 / 45,589.
- Aurora (fictional): [V12 Goblin by Olli Teittinen](https://sketchfab.com/3d-models/fictional-supercar-v12-goblin-0a20e49ad5774d778567cb5c3f345786), CC BY 4.0, Objaverse SHA-256 `9e9c3e082c502bffc45b9313e9cfc1998a6a50339fda5763d9d04f6aedf129eb`. Authored paint mesh adapted to the game's Aurora catalog car, shadow removed, glass and clearcoat roles adjusted. LODs 4,265 / 17,088 / 45,586.
- Mercedes-AMG GT R 2017: [SimonStrikesBack](https://sketchfab.com/3d-models/mercedes-benz-amg-gt-r-2017-2c21b97ff3dc4fc3b1ef9e4bb0164318), CC BY 4.0, Objaverse SHA-256 `fc6f5fffae58df011263e6f0f67d2778b8ac6893574b095fb87f819951d40e7b`. Body/glass retained preferentially, logo meshes removed, glass tone corrected. LODs 4,441 / 16,457 / 42,578.

This review batch uses original licensed geometry, not an extracted commercial game mesh. The Audi R8 and Huracán candidates are deliberately not installed because visual optimization still needs work. Existing vehicle IDs, price, tuning statistics and saved progress remain unchanged.

## v36 reviewed candidates

- Pulse (fictional touring sedan): [Car model blender by artsydigitalartist](https://sketchfab.com/3d-models/car-model-blender-2be4c41ccc774fc79f3e598e0091e3b9), CC BY 4.0, original Objaverse SHA-256 `a2913a5098cdcce0f539f5a5ff5437c9d67486e5315d124a584900e02345a052`. Authored geometry converted with per-object simplification; lens and lighting roles adjusted. LODs 4,154 / 16,795 / 44,164. The fictional catalog ID is unchanged.
- Sable (fictional retro muscle coupe): [American Muscle car by massive-graphisme (greg-l)](https://sketchfab.com/3d-models/american-muscle-car-35d0e4c2310344f88823d7dbf955af26), CC BY 4.0, [public Objaverse release](https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/000-020/35d0e4c2310344f88823d7dbf955af26.glb), SHA-256 `77919901d4896febc1b15d99c1da507999b2b192fd03d6ab2009fd5b1cc31674`. License plate removed, game material roles, LODs 4,097 / 16,369 / 40,211.

Challenger, R8 and Huracán remain on their previous models pending further visual quality review.

## Imported garage thumbnails

Every installed mesh also includes a same-origin `assets/imported/<id>/preview.webp`, 400×260 transparent, generated from that exact model's showroom LOD and factory paint from a front three-quarter angle. The thumbnail is generated offline, not from the older procedural vehicle. Serve the repository locally and use `tools/night-run-meshopt/thumbnail-build.html` with `window.renderThumb(id)` to rebuild a preview. A selected imported model displays only its own preview while the showroom mesh is loading.

## v44 reviewed models

- Honda Civic Type-R: [shindedhirendra780](https://sketchfab.com/3d-models/honda-civic-type-r-770a5c9b025449f59769d8cd27d915bb), CC BY 4.0, original source SHA-256 `60138235dfa65d02f81697ca43a0fb0ccd6c1f671aac370c1d5e041b03bb9f8a`. The author describes the original as a Blender model for games and personal projects. Per-object LODs, body paint and wheel classifications: 4,288 / 17,846 / 43,521 triangles.
- BMW M4 Competition M Package: SRT Performance, CC BY 4.0, [archived attribution and file integrity](https://github.com/lukaizj/car-mod-saas/blob/main/public/models/ATTRIBUTION.md), original GLB SHA-256 `913ac951ba2645777c91393b86aed2def2433a807e57e626b203908aa474b8fb`. Adapted paint and material roles; separable badges omitted. LODs inspected in WebGL garage.
- Lamborghini Huracán Black-Panther widebody: [SDC PERFORMANCE](https://sketchfab.com/3d-models/huracan-black-panthertm-f61f211f21c442e68fb4a1fc0cc0d6ea), CC BY 4.0, original GLB SHA-256 `948a7f101398ffa0e2b44d9690f66455bdbbe6aa19a8b3a93b987e20d879cbf6`. Artist's custom-body work, recolorable coat and dark rubber, deterministic LODs 4,316 / 17,434 / 44,813 triangles.

All three models were reviewed from six angles in the WebGL garage. Existing vehicle ids, economy and physics remain unchanged.

## v45 reviewed model

- Lamborghini Revuelto: [Free Lamborghini Revuelto](https://sketchfab.com/3d-models/free-lamborghini-revuelto-cf52245eb68f48daa909c7ad2a8deaa3) by ALIEEEN, CC BY 4.0. Source from [TexVerse-1K](https://huggingface.co/datasets/YiboZhang2001/TexVerse-1K) (Zhang et al., 2025, ODC-BY 1.0 for the dataset; individual model licence CC BY 4.0). Source SHA-256 `c1660ab6203c2d2db975f6a02b8fcf6356cc07d97c20092dc7c143b0ccbbb353`; recolorable coat, wheel parts, separable badges omitted and three LODs 4,355 / 16,573 / 42,209 triangles. Preview from actual WebGL imported mesh.

## v46 reviewed models

The following sources were distributed in [TexVerse-1K](https://huggingface.co/datasets/YiboZhang2001/TexVerse-1K) (Zhang et al., 2025, ODC-BY 1.0 for the collection). Individual assets are under CC BY 4.0.

- Toyota Supra A80: [Toyota Supra](https://sketchfab.com/3d-models/toyota-supra-6cf7f742561048afa59a22d897da8172) by PedroRB. Source license independently checked on the authoritative Sketchfab model API. Source SHA-256 `29e5e811201cdaa0251815936bf6d4c44ecf11dea782828667d95bc6ce66ba15`. Adapted orientation, paint roles, tint, removed display floor, separable badges and duplicate overlay surfaces; three LODs 4,339 / 17,741 / 44,476 triangles. Front, side and rear verified on both WebGL LOD1 and LOD2.
- Daewoo Matiz 2005: [Matiz by Fratzica](https://sketchfab.com/3d-models/daewoo-matiz-2005-918ee57974854bc19e5480b6999755a1) with the [CC BY adaptation by SketchFabFan](https://sketchfab.com/3d-models/goofy-looking-car-daewoo-matiz-sims4-test-2d021d02917143dca3b4355efe7330e8). Source SHA-256 `3c72c6d10a5e65e4e994cf5b17724fa824df6eefbe07640cfca7b7f5e44f16a2`. Original shape, authored wheel geometry, UV and normal interpolation; adaptive UV sampling and connected-surface simplification avoid cracking adjacent material seams. Three LODs 4,125 / 16,879 / 37,447 triangles and exact-model preview. Compact LOD is intentionally lower detail; all three verified as actual imported WebGL mesh and a local mobile-size Lite race smoke test completed.

## v47 reviewed model and previews

- Ferrari LaFerrari: [Ferrari LaFerrari by SC / XENVOR creations](https://sketchfab.com/3d-models/ferrari-laferrari-f75b682bb0de4a14b3b6c1f52862ca48), CC BY 4.0, source from the [TexVerse-1K](https://huggingface.co/datasets/YiboZhang2001/TexVerse-1K) archive, original model license independently confirmed via Sketchfab. Source SHA-256 `c91a02ab9ef236f8dbb1e3a60005fe8c00e31ee30ab333e690a715caf8889652`. Original exterior geometry, authored wheels and interior retained; separate badges and additional brake components omitted, overlapping rear backing and carbon surfaces cleaned. Offline LODs: 4,344 / 17,216 / 43,100 triangles; six-angle race and showroom mesh reviews.
- All 42 catalog previews were freshly rendered using the actual WebGL showroom meshes and the same materials/camera, with transparent cutouts. For the 29 imported entries, the generator verifies exact imported LOD2; the remaining 13 show their existing procedural models. Selection displays the exact preview until the desired showroom LOD has finished drawing, never a compact or previous vehicle as a temporary WebGL model.

## v48 reviewed model

- McLaren 720S Spider: [MCLAREN 720s by 3dblender_1](https://sketchfab.com/3d-models/mclaren-720s-d4f3a373ea4f40bdaf5d87f59ea6b86b), CC BY 4.0, [TexVerse-1K](https://huggingface.co/datasets/YiboZhang2001/TexVerse-1K), original SHA-256 `994c7e6c8d1654cf9ab50cf0bd81e2f0aebe86da722978819c0ef1bb17611ccd`. Separable badges and original third-party seats by Yurii Chumak were excluded; generic original seats added. Normal-preserving conversion and exact primary body panel/wheel retention for race LOD. 3,719 / 17,970 / 44,859 triangles; six angles of each WebGL race and showroom LOD reviewed, exact preview rendered. The 720s catalog ID, economy and physics are unchanged. 30/42 catalog models now use their individually reviewed imported meshes.

## v49 original, individually built models

Three original, stylized vehicles were authored specifically for the game after
available source assets for these IDs failed the quality or provenance review.
These are independently designed meshes based on recognizable vehicle
proportions and styling, not manufacturer CAD, photogrammetry, ripped assets
or downloaded 3D models. Each source generator is retained beside its LODs
under `assets/imported/<id>/source.py`. No third-party textures, badges or
photos are packed in the assets. The generators emit the final runtime
orientation directly and use independent body, optics, glass, interior and
rolling wheel geometry with model-specific proportions and materials.

- Chevrolet Cobalt: 4,372 / 17,355 / 45,290 triangles. Four-door sedan body,
  separate wheels, split grille, wraparound lights and cabin. Chevrolet
  Uzbekistan publishes the 4,479 × 1,735 × 1,514 mm dimensions used as reference.
- VW Golf GTI Mk7: 4,446 / 17,116 / 47,454 triangles. Five-door hatchback,
  narrow red-accent grille, distinct GTI-style wheels, hatch/spoiler and cabin.
- Toyota GR Yaris: 4,440 / 17,544 / 44,770 triangles. Three-door hatchback,
  strongly shaped grille and rear fenders, carbon-style roof, distinct
  wheels and optics.

All three have individually generated, same-model previews and independently
budgeted LODs. Existing vehicle IDs, colors, prices, tuning, physics, progress
and other games remain unchanged. The compact LODs intentionally simplify the
small optical and trim details. These new meshes are original game artwork,
not claims of manufacturer-accurate models.

### Alpine A110 (v50)

Original stylized modern sports coupe, using individually shaped body panels,
four separate round headlamps, cabin, lights and rolling wheels. The generator
and three runtime LODs are included, without third-party geometry or textures.
Triangles: 4,334 / 16,686 / 46,782. Not a manufacturer CAD asset.

### M5 F90 (v51)

Original F90-inspired sedan geometry with paired kidney grilles, sculpted hood,
distinct light assemblies, five double-spoke wheels, four exhaust tips and
a separate cabin. Authored as stylized game art; no external 3D model or texture.
Triangles: 4,453 / 17,262 / 43,604.

### RS6 Avant (v52)

Original independently generated stylized performance wagon. Long roof with
separate rails and rear spoiler, four-door body, hexagonal honeycomb grille,
LED-style front/rear optics, separate wheels and oval exhausts. No external
mesh or textures. Triangles: 4,392 / 17,994 / 44,703.

### Final six sport and hypercar silhouettes (v53)

Corvette Z06 C8, Viper ACR, 911 GT3 RS, SF90, Jesko and Bolide are independently
authored stylized game models, rather than manufacturer CAD or borrowed game
assets. Distinct longitudinal and cabin profiles, individually shaped light
signatures, air intakes, engine covers, wheels and aerodynamic details. All use
three locally hosted LODs, seasonal paint colors from the game's catalog and exact
garage previews rendered from their own high LOD. Source generators are retained
alongside the runtime files. No third-party geometry or textures were used.

| Model | LOD0 | LOD1 | LOD2 |
|---|---:|---:|---:|
| C8 | 4,384 | 16,013 | 45,069 |
| Viper | 4,404 | 16,081 | 45,097 |
| GT3 | 4,396 | 16,155 | 45,164 |
| SF90 | 4,424 | 16,229 | 44,785 |
| Jesko | 4,364 | 16,277 | 44,937 |
| Bolide | 4,390 | 16,125 | 45,233 |
