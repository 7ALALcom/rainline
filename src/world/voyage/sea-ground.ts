import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import type { RealmTools } from './realm.ts';
import { BED, type SeaBed, type Spot } from './sea-bed.ts';
import { THREE_WAY_GLSL } from './sea-glsl.ts';
import { layGrid, type Pacer } from './sea-grid.ts';
import { underWater, type Sea } from './sea-water.ts';

export const GROUND = {
  rows: 236, columns: 76, lightRows: 150, lightColumns: 48, bend: 1.62, chunk: 26,
  falls: 46, fallBend: 1.35,
  sand: { colour: [0.3, 0.276, 0.224], dark: [0.16, 0.143, 0.112], mean: [0.288, 0.241, 0.199], fine: 2.1, broad: 8.3, bright: [0.8, 1.16] },
  ripple: { tile: 5.6, turn: [0.72, 0.694], strength: 0.85, trough: [0.6, 1.16], calm: [0.36, 0.62], calmMetres: 21, fades: [16, 48], warp: 0.55 },
  road: { tile: 3.6, stone: [0.066, 0.069, 0.066], mean: [0.059, 0.037, 0.024], ragged: 0.95, cracks: { tile: 9.3, from: 0.66, to: 0.95, dark: 0.62 }, silt: [0.05, 0.34], turf: [0.085, 0.095, 0.038], line: [0.42, 0.39, 0.29], lineHalf: 0.1, dash: [7, 0.46], edgeLine: 0.55, worn: { tile: 5.3, level: [0.4, 0.68], left: 0.62 } },
  rock: { tile: 4.4, broad: 13.7, bump: 0.95, sand: [0.62, 0.86] },
  meadow: { colour: [0.056, 0.062, 0.032], other: [0.105, 0.092, 0.05], until: 0.9 },
} as const;

const VERTEX_PARS = 'attribute vec2 aLine; attribute vec3 aBed; varying vec2 vLine; varying vec3 vBed;';
const VERTEX = 'vLine = aLine; vBed = aBed;';

const { sand, ripple, road, rock, meadow } = GROUND;

const FRAGMENT_PARS = `varying vec2 vLine; varying vec3 vBed;
uniform sampler2D tSand, tRipples, tRoad, tReef, tReefBump;
${THREE_WAY_GLSL}
vec3 groundFacing, groundBump;
float groundRough;
vec3 seaRoad(vec3 sand, vec3 reef, vec3 spots, float broad){
  vec2 lane = vLine;
  vec3 tar = texture2D(tRoad, lane / ${number(road.tile)}).rgb / ${vector(road.mean)} * ${vector(road.stone)};
  float crack = smoothstep(${number(road.cracks.from)}, ${number(road.cracks.to)}, texture2D(tCaustics, lane / ${number(road.cracks.tile)}).g), beside = abs(lane.x);
  float middle = (1.0 - smoothstep(${number(road.lineHalf)}, ${number(road.lineHalf + 0.03)}, beside)) * step(fract(lane.y / ${number(road.dash[0])}), ${number(road.dash[1])}), edge = 1.0 - smoothstep(${number(road.lineHalf)}, ${number(road.lineHalf + 0.03)}, abs(beside - ${number(BED.road.half - road.edgeLine)}));
  tar = mix(tar, ${vector(road.line)}, max(middle, edge) * smoothstep(0.24, 0.52, spots.b) * smoothstep(${road.worn.level.map(number).join(', ')}, mottle(lane / ${number(road.worn.tile)}).g) * ${number(road.worn.left)});
  tar *= 1.0 - crack * ${number(road.cracks.dark)};
  tar = mix(tar, ${vector(road.turf)} + reef * 0.25, smoothstep(0.5, 0.78, mottle(lane / 13.0).g) * 0.85);
  return mix(tar, sand, mix(${road.silt.map(number).join(', ')}, broad));
}
vec3 seaGround(vec3 place, vec3 facing){
  float metres = distance(place, cameraPosition), close = 1.0 - smoothstep(${ripple.fades.map(number).join(', ')}, metres);
  vec2 at = place.xz, turned = vec2(at.x * ${number(ripple.turn[0])} - at.y * ${number(ripple.turn[1])}, at.x * ${number(ripple.turn[1])} + at.y * ${number(ripple.turn[0])});
  vec3 spots = mottle(at / 9.7), wide = mottle(at.yx / ${number(ripple.calmMetres)});
  vec4 wave = texture2D(tRipples, turned / ${number(ripple.tile)} + (wide.gb - 0.5) * ${number(ripple.warp)});
  float rippled = smoothstep(${ripple.calm.map(number).join(', ')}, wide.r) * (1.0 - vBed.y) * close;
  vec3 grain = mix(texture2D(tSand, at / ${number(sand.fine)}).rgb, texture2D(tSand, at.yx / ${number(sand.broad)}).rgb, 0.45) / ${vector(sand.mean)};
  vec3 colour = mix(${vector(sand.dark)}, ${vector(sand.colour)}, smoothstep(0.12, 0.8, spots.g * 0.55 + wide.g * 0.45)) * mix(vec3(1.0), grain, 0.8);
  colour *= mix(1.0, mix(${ripple.trough.map(number).join(', ')}, wave.b), rippled);
  vec2 bump = (wave.xy * 2.0 - 1.0) * vec2(1.0, -1.0) * rippled * ${number(ripple.strength)};
  bump = vec2(bump.x * ${number(ripple.turn[0])} + bump.y * ${number(ripple.turn[1])}, -bump.x * ${number(ripple.turn[1])} + bump.y * ${number(ripple.turn[0])});
  groundBump = vec3(bump.x, 0.0, bump.y) * mix(0.35, 1.0, close);
  groundRough = 0.95;
  vec3 flatReef = texture2D(tReef, at / ${number(rock.tile)}).rgb;
  float reach = ${number(BED.road.half)} + (spots.g - 0.5) * ${number(road.ragged * 2)} + (spots.b - 0.5) * 0.7, beside = abs(vLine.x);
  float weeds = smoothstep(0.3, 0.62, vBed.z + (spots.b - 0.5) * 0.5) * smoothstep(0.2, 1.6, beside - reach);
  colour = mix(colour, mix(${vector(meadow.colour)}, ${vector(meadow.other)}, spots.g) * (0.55 + spots.b) + flatReef * 0.12, weeds * ${number(meadow.until)});
  groundBump *= 1.0 - 0.6 * weeds;
  float on = 1.0 - smoothstep(-0.12, 0.12, beside - reach);
  if (on > 0.0) {
    float bare = on * (1.0 - smoothstep(-0.05, 0.07, vBed.x + (wave.b - 0.45) * 0.12 + (spots.b - 0.5) * 0.24));
    colour = mix(colour, seaRoad(colour, flatReef, spots, smoothstep(0.3, 0.7, spots.r)), bare);
    groundBump *= 1.0 - bare;
    groundRough = mix(groundRough, 0.82, bare);
  }
  float steep = 1.0 - smoothstep(${rock.sand.map(number).join(', ')}, facing.y + (spots.b - 0.5) * 0.3), stone = max(steep, smoothstep(0.28, 0.6, vBed.y + (spots.g - 0.5) * 0.7));
  if (stone > 0.0) {
    vec3 share = threeShares(facing, 4.0), reef = threeWay(tReef, place / ${number(rock.tile)}, share).rgb, broad = threeWay(tReef, place.zxy / ${number(rock.broad)}, share).rgb;
    colour = mix(colour, mix(reef, broad, 0.35) * mix(0.7, 1.3, mottled(place / 31.0).r), stone);
    groundBump = mix(groundBump, threeBump(tReefBump, place / ${number(rock.tile)}, share, ${number(rock.bump)}), stone);
  }
  return colour;
}`;

const COLOUR = 'groundFacing = facingWorld(normalize(vNormal)); diffuseColor.rgb = seaGround(vVoyage, groundFacing);';
const NORMAL = 'normal = facingView(groundFacing + groundBump);';
const ROUGH = 'roughnessFactor = groundRough;';

export interface GroundPictures {
  readonly reef: THREE.Texture;
  readonly reefBump: THREE.Texture;
}

export async function* buildGround({ picture }: Pick<RealmTools, 'picture'>, sea: Sea, bed: SeaBed, { reef, reefBump }: GroundPictures, pacer: Pacer): AsyncGenerator<void, THREE.Group> {
  const [tSand, tRipples, tRoad] = await Promise.all([picture('textures/beach_sand_diff.jpg', { colour: true }), picture('voyage/sea/ripples.webp', { anisotropy: 8 }), picture('textures/worn_asphalt_diff.jpg', { colour: true })]);
  yield;
  const rows = sea.light ? GROUND.lightRows : GROUND.rows, columns = sea.light ? GROUND.lightColumns : GROUND.columns, { lip } = BED, falls = GROUND.falls;
  const acrossOf = (column: number): number => {
    const share = column / columns * 2 - 1;
    return Math.sign(share) * Math.abs(share) ** GROUND.bend * BED.wide;
  };
  const alongOf = (row: number, across: number): number => {
    const plain = BED.from + (lip.at - BED.from) * Math.min(row, rows) / rows;
    return plain + (bed.lip(across) - lip.at) * smoothstep(lip.at - lip.eases, lip.at, plain);
  };
  const deepOf = (row: number): number => ((row - rows) / falls) ** GROUND.fallBend * BED.fall.deep;
  const put = (row: number, column: number, into: Spot): void => {
    const across = acrossOf(column);
    if (row > rows) bed.fall(across, deepOf(row), into);
    else bed.floor(alongOf(row, across), across, into);
  };
  const geometries = yield* layGrid({
    rows: rows + falls, columns, chunk: GROUND.chunk, turned: true, put,
    notes: {
      aLine: { size: 2, put: (row, column, into, at) => { const across = acrossOf(column), v = alongOf(row, across); into[at] = across - bed.roadAt(v); into[at + 1] = v; } },
      aBed: { size: 3, put: (row, column, into, at) => {
        const across = acrossOf(column), v = alongOf(row, across);
        into[at] = bed.sandOver(v, across);
        into[at + 1] = Math.max(bed.stony(v, across), smoothstep(-3, 1, row - rows));
        into[at + 2] = row > rows ? 0 : bed.meadow(v, across);
      } },
    },
  }, pacer);
  const material = underWater(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), sea, {
    key: 'ground', vertexPars: VERTEX_PARS, vertex: VERTEX, fragmentPars: FRAGMENT_PARS, colour: COLOUR, normal: NORMAL, rough: ROUGH,
    uniforms: { tSand: { value: tSand }, tRipples: { value: tRipples }, tRoad: { value: tRoad }, tReef: { value: reef }, tReefBump: { value: reefBump } },
  });
  const group = new THREE.Group();
  group.name = 'Sea floor';
  for (const geometry of geometries) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
