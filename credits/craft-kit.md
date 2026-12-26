# The kit that turns a car into a plane and a speedboat

We designed the kit for Rainline. The aircraft has a telescoping nose, a smoked canopy, sliding dorsal panels, a petal nozzle and two folding tailplanes driven by pinned rams. The speedboat has a hinged foredeck, twin extending hulls, trim tabs and steerable water jets on a sliding frame. The game poses each joint by distance along the sky route so a replay can start in the middle of a movement.

The dimensions and pivots live in `sim/mirage/craft.ts` and `src/world/craft-{pose,airframe,hydro,spine}.ts`. The matching scripts in `cad/craft_*.py` use the same data. `blender/craft_kit.py` shades the parts in their air and water configurations and packs the player and rival models. Each kit inherits its car’s paint, trim and metal finishes in Three.js. Contact shapes approximate the moving exterior. The machinery is animated for the game and some parts share space while stowed.

The lids the parts come out of (two sill doors, four leaves of the rear deck, the visor and two doors at the back) are cut from the bodies of the four cars by `tools/craft-lids.ts`, so each lies in its own car's paint. After a change to a body, to the fits in `src/world/rival-fleet.ts` or to the outlines in `src/world/craft-lids.ts`, bake them again with `node --experimental-strip-types tools/craft-lids.ts public/models/craft-lids.bin`. The same run evens out the reflection of our own rear fenders, so it is also due after a change to those parts of `strada.glb`.

| File | Source | Licence |
| --- | --- | --- |
| `public/models/craft-kit.glb` | Designed and built for Rainline in CAD and Blender by the scripts above, for the player's car | Own work, MIT |
| `public/models/craft-kit-light.glb` | The same parts from the same scripts with fewer faces, for the rivals | Own work, MIT |
| `public/models/craft-lids.bin` | Cut by `tools/craft-lids.ts` from the bodies in `strada.glb`, `rival-ostro.bin`, `rival-libeccio.bin` and `rival-ponente.bin`, with plates, ribs, rims and hinges added. It also holds the rear fenders of `strada.glb` with finer faces and evened normals (`tools/craft-taut.ts`), for the player's car | Each lid keeps the licence of its body: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) for STRADA (SDC PERFORMANCE, see [widebody.md](widebody.md)) and OSTRO (ollitei, see [rival-ostro.md](rival-ostro.md)), MIT for LIBECCIO, CC0 1.0 and MIT for PONENTE ([rival-ponente.md](rival-ponente.md)). The added parts are our own work, MIT |
