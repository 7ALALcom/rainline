# Round the world lighting

| File | Source | Licence |
| --- | --- | --- |
| `public/mirage/voyage-light.bin` | Directional irradiance along the 5.2 km course, captured with Blender Cycles. Atmospheric flight uses [Evening Road 01 (Pure Sky)](https://polyhaven.com/a/evening_road_01_puresky) and [Scythian Tombs (Pure Sky)](https://polyhaven.com/a/scythian_tombs_puresky), both by Jarod Guest and Sergej Majboroda, Poly Haven. | MIT, own work with CC0 skies |

Run these commands in the project root after installing dependencies. Blender 4.4.3 was used for this bake.

```sh
node tools/voyage-fields.ts /tmp/voyage.json
blender -b --factory-startup -noaudio --python-exit-code 1 --python blender/voyage_fields.py -- /tmp/voyage.json public/mirage/voyage-light.bin
```

The export samples route frames, seafloor, trench, rock and chamber profiles, large crystal placements, regional light colours and orbit environments. It represents broad surfaces with simplified geometry. The atmospheric skies use diffuse mips of the locally bundled 4096 × 2048 photos, each rotated to match its visible sun. Moving fish, vehicles, lamps, clouds, small clutter and heat effects are excluded from the static capture.

Each station has 9 columns and 5 rows. The probe grid widens through the core and extends above and below the centre line to cover the rising and diving streams in the magma chamber, core and orbit. The 521 stations are spaced 10 m apart. Cycles samples the six opposing diffuse hemispheres at each of 23,445 positions with four vertices per direction, 96 samples per vertex and four diffuse bounces. Three rows of RGBA half-float data store the dominant vector and strength, colour and luminance, and ambient RGB and luminance. Adjacent pages share an end station for continuous trilinear sampling. The live sun remains separate from indirect illumination. Local lamps and exhaust contribute a range-limited bounce at runtime.
