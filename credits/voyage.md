# The trip round the world

The trip through the sea, the ground and space that leaves Mirage Coast and comes back to it. The rows are grouped by the place they belong to.

## The sea

The drowned town, its reef, the whales and the trench. Our own pictures are computed by scripts with numpy, without photographs. The four pictures of the arch and the trench are half-size copies of the course's scans. Wall, sand, asphalt, the stones of the aqueduct, the puffs of smoke and the fishing boat are the course's own files, credited in `credits/mirage-coast.md`, `credits/aqueduct.md`, `credits/malibu-coast-survey.md`, `credits/launch-day.md` and `credits/landmarks.md`.

| File | Source | Licence |
| --- | --- | --- |
| `public/voyage/sea/caustics.webp` | Light focused by a rippled water surface, traced ray by ray for three depths | MIT, own work |
| `public/voyage/sea/ripples.webp` | Normals and height of wave ripples in sand, grown from filtered noise | MIT, own work |
| `public/voyage/sea/reef-colour.webp` | Encrusting corals, sponges and algae packed into one tile | MIT, own work |
| `public/voyage/sea/reef-normal.webp` | Normals and height of the same tile | MIT, own work |
| `public/voyage/sea/brain.webp` | Normals and height of brain coral, grown from filtered noise | MIT, own work |
| `public/voyage/sea/cups.webp` | Normals and height of coral cups, packed as Voronoi cells | MIT, own work |
| `public/voyage/sea/growth.webp` | Eight cards with sea fans, sea grass and weeds, grown branch by branch | MIT, own work |
| `public/voyage/sea/mottle.webp` | Three layers of soft noise for tints and dirt | MIT, own work |
| `public/voyage/sea/layer-colour.webp` | [Cliff Side](https://polyhaven.com/a/cliff_side) by James Ray Cock and Jenelle van Heerden and Dario Barresi, Poly Haven, reduced to 1024 pixels | CC0 |
| `public/voyage/sea/layer-normal.webp` | [Cliff Side](https://polyhaven.com/a/cliff_side) by James Ray Cock and Jenelle van Heerden and Dario Barresi, Poly Haven, reduced to 1024 pixels | CC0 |
| `public/voyage/sea/arch-colour.webp` | Baked from [Rock 2](https://polyhaven.com/a/rock_2) by Rob Tuytel, [Worn Rock Natural 01](https://polyhaven.com/a/worn_rock_natural_01) by Rob Tuytel and Dimitrios Savva, and [Marble Rock 02](https://polyhaven.com/a/marble_rock_02) by Amal Kumar, Poly Haven, reduced to 1024 pixels | CC0 |
| `public/voyage/sea/arch-normal.webp` | Baked from the same three scans, reduced to 1024 pixels | CC0 |

## Inside the earth

The rock deep under the earth is painted from four scans of Poly Haven. Their colours are evened out to one brightness, so that every layer can be tinted in the shader, and each relief picture holds the slope in red and green and the height in blue. The sandstone layer reuses the sandstone of the course. The lava and the grain are drawn by our own Python script from seeded noise. Everything else in the earth (crystals, columns, falls, core) is built in code.

| File | Source | Licence |
|---|---|---|
| `public/voyage/earth/basalt-colour.webp` | [Dark Rock](https://polyhaven.com/a/dark_rock) by Amal Kumar, Poly Haven; evened out, 1K | CC0 1.0 |
| `public/voyage/earth/basalt-relief.webp` | Normal and height maps of [Dark Rock](https://polyhaven.com/a/dark_rock) by Amal Kumar, Poly Haven; packed into one picture, 1K | CC0 1.0 |
| `public/voyage/earth/limestone-colour.webp` | [Marble Cliff 01](https://polyhaven.com/a/marble_cliff_01) by Amal Kumar, Poly Haven; evened out, 1K | CC0 1.0 |
| `public/voyage/earth/limestone-relief.webp` | Normal and height maps of [Marble Cliff 01](https://polyhaven.com/a/marble_cliff_01) by Amal Kumar, Poly Haven; packed into one picture, 1K | CC0 1.0 |
| `public/voyage/earth/cracked-colour.webp` | [Marble Rock 01](https://polyhaven.com/a/marble_rock_01) by Amal Kumar, Poly Haven; evened out, 1K | CC0 1.0 |
| `public/voyage/earth/cracked-relief.webp` | Normal and height maps of [Marble Rock 01](https://polyhaven.com/a/marble_rock_01) by Amal Kumar, Poly Haven; packed into one picture, 1K | CC0 1.0 |
| `public/voyage/earth/iron-colour.webp` | [Tiger Rock](https://polyhaven.com/a/tiger_rock) by Dario Barresi, Poly Haven; evened out, 1K | CC0 1.0 |
| `public/voyage/earth/iron-relief.webp` | Normal and height maps of [Tiger Rock](https://polyhaven.com/a/tiger_rock) by Dario Barresi, Poly Haven; packed into one picture, 1K | CC0 1.0 |
| `public/voyage/earth/grain.webp` | Drawn for Rainline from seeded noise: soft clouds, warped wisps and faceted cells in one picture, 512 px | Own work, MIT |
| `public/voyage/earth/lava.webp` | Drawn for Rainline from seeded noise: the crust, the distance to its cracks and the tone of its plates, 1K | Own work, MIT |

## Space

The planet is drawn from NASA's own pictures, which are in the public domain; the small tiling materials were computed for Rainline.

| File | Source | Licence |
|---|---|---|
| `public/voyage/space/globe-day.webp` | NASA Earth Observatory, Blue Marble Next Generation, from NASA GIBS (layer BlueMarble_NextGeneration), regraded, water mask added in the alpha | Public domain |
| `public/voyage/space/near-day.webp` | The same Blue Marble pictures, eastern Mediterranean, 24 to 42 east and 29 to 42.5 north | Public domain |
| `public/voyage/space/coast-day.webp` | NASA and USGS Landsat, WELD true colour mosaic of 2000, from NASA GIBS, 29.7 to 31 east and 35.95 to 36.85 north, regraded, water mask added in the alpha | Public domain |
| `public/voyage/space/lights.webp` | NASA Earth Observatory, Black Marble 2012 (VIIRS city lights), from NASA GIBS, 2 west to 27 east and 37.5 to 54.5 north, sharpened | Public domain |
| `public/voyage/space/globe-lights.webp` | NASA Earth Observatory, Black Marble 2012, the whole globe, shrunk | Public domain |
| `public/voyage/space/swirl.webp` | NASA VIIRS on NOAA-20, true colour of 14 August 2023 over the South Atlantic, from NASA GIBS, turned into cloud cover | Public domain |
| `public/voyage/space/milky.webp` | NASA Goddard Space Flight Center Scientific Visualization Studio, Deep Star Maps 2020, with data of ESA Gaia DR2, shrunk and regraded | Public domain |
| `public/voyage/space/moon.webp` | NASA Goddard Space Flight Center Scientific Visualization Studio, Moon Phase and Libration 2024, from Lunar Reconnaissance Orbiter data, cropped | Public domain |
| `public/voyage/space/billow.webp` | Height of boiling ash, computed for Rainline | MIT, own work |
| `public/voyage/space/cumulus.webp` | Height of fair weather clouds, computed for Rainline | MIT, own work |
| `public/voyage/space/deck.webp` | A flat layer of cloud seen from below, with its light from one side and from the sky, computed for Rainline | MIT, own work |
| `public/voyage/space/cirrus.webp` | High ice clouds, computed for Rainline | MIT, own work |
| `public/voyage/space/quilt.webp` | Quilted insulation of the space station, height in the alpha, computed for Rainline | MIT, own work |
| `public/voyage/space/plates.webp` | Hull plates of the space station, height in the alpha, computed for Rainline | MIT, own work |
| `public/voyage/space/solar.webp` | Solar cells of the space station, cell mask in the alpha, computed for Rainline | MIT, own work |
| `public/voyage/space/foil.webp` | Crinkled foil, height only, computed for Rainline | MIT, own work |

## The vehicles

Rainline’s five hulls use original lofts, lathed parts and swept surfaces from `cad/voyage_forms.py`. The helical cutter follows the playable profile in `sim/mirage/auger.ts`. The Blender pass in `blender/voyage_forms.py` sets the hard edges, computes tangents, samples 18 rays for local occlusion per vertex and authors a shared 1024 × 1024 panel finish with base color, tangent normal and packed roughness and metalness maps. The hulls move through the scene’s directional light field. To rebuild the hulls, write the JSON value of the exported `DRILL` profile to `auger.json`, run `blender -b --factory-startup --python-exit-code 1 -P blender/voyage_forms.py -- auger.json forms.glb` with Blender 4.4.3 and pass the resulting bytes through `packModel` in `tools/parcels.ts`.

The rocket gimbals follow `src/world/voyage/kit-plan.ts`. CadQuery builds the parts from `cad/voyage_kit.py` and `cad/voyage_shapes.py`. The Blender pass in `blender/voyage_kit.py` bakes local occlusion and produces two levels of detail. All models use Meshopt compression from `tools/parcels.ts`.

| File | Source | Licence |
|---|---|---|
| `public/voyage/kit/forms.glb` | Aircraft, hydrofoil, submarine, borer and orbital glider with moving assemblies and panel textures | Own work, MIT |
| `public/voyage/kit/voyage-kit.glb` | Rocket motors, gimbals and sliding skirts | Own work, MIT |
| `public/voyage/kit/voyage-kit-light.glb` | Rocket assembly with fewer faces for phones and tablets | Own work, MIT |
