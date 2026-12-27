import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { gradientNoise } from '../mirage/field-noise.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { basisAt, freshBasis, type RealmTools } from './realm.ts';
import { TRENCH, type SeaBed } from './sea-bed.ts';
import { THREE_WAY_GLSL } from './sea-glsl.ts';
import type { GroundPictures } from './sea-ground.ts';
import { layGrid, type Pacer } from './sea-grid.ts';
import { underWater, type Sea } from './sea-water.ts';
import type { VoyageShader } from './voyage-light.ts';

export const ROCK = {
  step: 1, around: 116, lightStep: 1.8, lightAround: 68, chunk: 34,
  layer: { tile: 8.6, broad: 23, mean: [0.214, 0.089, 0.029], bump: 1.15, power: 0.85 },
  dark: [0.075, 0.07, 0.068], brown: [0.2, 0.145, 0.095], pale: [0.3, 0.26, 0.2],
  silt: { colour: [0.27, 0.235, 0.178], level: [0.56, 0.94] },
  rust: { colour: [0.4, 0.15, 0.035], from: 0.56, to: 0.8, tall: 34, wide: 8 },
  reef: { from: -132, to: -92, tile: 4.4, broad: 18.7, far: [26, 80], hollows: [0.3, 1.32] },
  lava: { from: -196, to: -219, colour: [0.052, 0.047, 0.045] },
} as const;

export const SHELF = {
  ash: 2.1,
  radius: 40, rings: 46, around: 104, bend: 1.45,
  pillow: { metres: 3.3, high: 1.25, round: 0.78, calm: [2.5, 8] },
  crack: { broad: [7.5, 2], fine: [1.9, 0.42], half: [0.17, 0.52], deep: 1.1, opens: 2 },
  glow: { core: [8.6, 2.05, 0.24], edge: [2.6, 0.3, 0.02], veins: 0.85, reach: [2.6, 13], flicker: 0.16 },
  seams: [0.02, 0.34, 0.2],
} as const;

const SEED = { crack: 7211, pillow: 7219 } as const;
const { layer, silt, rust, reef: skin, lava } = ROCK;

const ROCK_PARS = `uniform sampler2D tLayer, tLayerBump, tReef, tReefBump;
${THREE_WAY_GLSL}
vec3 rockFacing, rockBump;
float rockRough;
vec3 seaRock(vec3 place, vec3 facing, float molten){
  vec3 share = threeShares(facing, 4.0), at = place / ${number(layer.tile)}, spots = mottled(place / 11.0), wide = mottled(place.zyx / 47.0);
  float tone = dot(mix(threeWay(tLayer, at, share).rgb, threeWay(tLayer, place.zyx / ${number(layer.broad)}, share.zyx).rgb, 0.4) / ${vector(layer.mean)}, vec3(0.3333));
  tone = pow(max(tone, 0.02), ${number(layer.power)});
  vec3 colour = mix(mix(${vector(ROCK.dark)}, ${vector(ROCK.brown)}, smoothstep(0.25, 0.75, wide.r)), ${vector(ROCK.pale)}, smoothstep(0.6, 0.95, spots.g) * 0.55) * tone;
  float streaks = texture2D(tMottle, vec2((place.x - place.z) / ${number(rust.wide)}, place.y / ${number(rust.tall)})).g;
  colour = mix(colour, ${vector(rust.colour)} * (0.5 + 0.6 * tone), smoothstep(${number(rust.from)}, ${number(rust.to)}, streaks * 0.6 + wide.g * 0.4) * 0.75);
  rockBump = threeBump(tLayerBump, at, share, ${number(layer.bump)});
  rockRough = mix(0.93, 0.7, smoothstep(0.55, 0.85, spots.r));
  float grown = smoothstep(${number(skin.from)}, ${number(skin.to)}, place.y + (spots.r - 0.5) * 26.0);
  if (grown > 0.0) {
    float away = smoothstep(${skin.far.map(number).join(', ')}, distance(place, cameraPosition));
    vec3 cover = mix(threeWay(tReef, place / ${number(skin.tile)}, share).rgb, threeWay(tReef, place.zyx / ${number(skin.broad)}, share.zyx).rgb, 0.3 + 0.62 * away) * mix(${skin.hollows.map(number).join(', ')}, smoothstep(0.28, 0.72, wide.b));
    colour = mix(colour, cover, grown * smoothstep(0.25, 0.6, spots.g + grown * 0.4));
    rockBump = mix(rockBump, threeBump(tReefBump, place / ${number(skin.tile)}, share, 0.95), grown * 0.8);
  }
  float dust = smoothstep(${silt.level.map(number).join(', ')}, facing.y + rockBump.y * 0.25 + (spots.b - 0.5) * 0.35) * (1.0 - molten);
  colour = mix(colour, ${vector(silt.colour)} * mix(0.75, 1.1, spots.b), dust * 0.85);
  rockBump *= 1.0 - 0.7 * dust;
  float burnt = max(molten, smoothstep(${number(-lava.from)}, ${number(-lava.to)}, -place.y + (spots.r - 0.5) * 14.0) * 0.8);
  colour = mix(colour, ${vector(lava.colour)} * (0.6 + 0.7 * tone), burnt);
  rockRough = mix(rockRough, 0.55, burnt * 0.7);
  return colour;
}`;

const COLOUR = 'rockFacing = facingWorld(normalize(vNormal)); diffuseColor.rgb = seaRock(vVoyage, rockFacing, 0.0);';
const NORMAL = 'normal = facingView(rockFacing + rockBump);';
const ROUGH = 'roughnessFactor = rockRough;';

export interface TrenchPictures extends GroundPictures {
  readonly layer: THREE.Texture;
  readonly layerBump: THREE.Texture;
}

const texturesOf = ({ layer: tone, layerBump, reef, reefBump }: TrenchPictures) => ({ tLayer: { value: tone }, tLayerBump: { value: layerBump }, tReef: { value: reef }, tReefBump: { value: reefBump } });

export function rockFinish(sea: Sea, pictures: TrenchPictures, key = 'rock', { fragmentPars = '', colour = '', ...own }: Pick<VoyageShader, 'vertexPars' | 'vertex' | 'fragmentPars' | 'colour' | 'glow'> = {}): THREE.MeshStandardMaterial {
  return underWater(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), sea, { ...own, key, fragmentPars: `${fragmentPars}\n${ROCK_PARS}`, colour: `${COLOUR}\n${colour}`, normal: NORMAL, rough: ROUGH, uniforms: texturesOf(pictures) });
}

export interface Pillows {
  readonly high: number;
  readonly rim: number;
}

export function createPillows(): (x: number, z: number) => Pillows {
  const noise = gradientNoise(SEED.pillow), jitter = (ix: number, iz: number, k: number): number => noise(ix * 0.731 + k * 17.3 + 0.37, iz * 0.617 + k * 5.9 + 0.21) * 0.75;
  return (x, z) => {
    const { metres, round } = SHELF.pillow, u = x / metres, v = z / metres, cu = Math.floor(u), cv = Math.floor(v);
    let first = 64, second = 64;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const far = Math.hypot(cu + i + 0.5 + jitter(cu + i, cv + j, 1) - u, cv + j + 0.5 + jitter(cu + i, cv + j, 2) - v);
      if (far < first) { second = first; first = far; } else if (far < second) second = far;
    }
    return { high: Math.sqrt(Math.max(0, 1 - (first / round) ** 2)), rim: second - first };
  };
}

export function crackAt(noise: (x: number, z: number) => number, along: number): { readonly aside: number; readonly half: number } {
  const { broad, fine, half } = SHELF.crack, calm = smoothstep(0.5, 5, Math.abs(along));
  return { aside: (noise(along / broad[0], 0.7) * broad[1] + noise(along / fine[0], 5.3) * fine[1]) * calm, half: half[0] + (half[1] - half[0]) * (0.5 + 0.5 * noise(along / 3.1, 9.7)) * (1 - 0.6 * smoothstep(8, 26, Math.abs(along))) };
}

const SHELF_PARS = `attribute vec4 aLava; varying vec4 vLava;`;
const { glow } = SHELF;
const SHELF_GLOW = `
  vec3 stir = mottle(vVoyage.xz / 7.0);
  float open = vLava.y * (0.75 + 0.6 * stir.g), beside = abs(vLava.x) + (stir.b - 0.5) * 0.24;
  float heat = 1.0 - smoothstep(open * 0.35, open + 0.34, beside), veins = (1.0 - smoothstep(0.02, 0.11, vLava.z + (stir.b - 0.5) * 0.09)) * (1.0 - smoothstep(${glow.reach.map(number).join(', ')}, beside)) * smoothstep(0.35, 0.7, stir.r);
  float pulse = 1.0 + ${number(glow.flicker)} * sin(uVoyageTime * 1.7 + vLava.w * 0.8) * sin(uVoyageTime * 0.9 + vLava.w * 0.33);
  float crust = smoothstep(0.62, 0.8, stir.g) * smoothstep(0.1, 0.7, beside / max(open, 0.05));
  totalEmissiveRadiance += (mix(${vector(glow.edge)}, ${vector(glow.core)}, heat * heat) * heat * (1.0 - 0.85 * crust) + ${vector(glow.edge)} * veins * ${number(glow.veins)}) * pulse;`;

export async function* buildTrench({ path }: Pick<RealmTools, 'path'>, sea: Sea, bed: SeaBed, pictures: TrenchPictures, pacer: Pacer): AsyncGenerator<void, THREE.Group> {
  const group = new THREE.Group(), step = sea.light ? ROCK.lightStep : ROCK.step, around = sea.light ? ROCK.lightAround : ROCK.around, rows = Math.round((TRENCH.to - TRENCH.from) / step), stone = rockFinish(sea, pictures);
  group.name = 'Trench';
  const alongOf = (row: number): number => TRENCH.from + row / rows * (TRENCH.to - TRENCH.from), angleOf = (column: number): number => column / around * Math.PI * 2, reaches = new Float32Array((rows + 1) * (around + 1));
  const reachAt = (row: number, column: number): number => reaches[row * (around + 1) + column % around] ?? 0;
  const walls = yield* layGrid({
    rows, columns: around, chunk: ROCK.chunk, closed: true, turned: true,
    put(row, column, into) {
      const v = alongOf(row), angle = angleOf(column);
      bed.wall(v, angle, into);
      const { x, y, z } = into;
      basisAt(path, v, 'down', basis);
      reaches[row * (around + 1) + column] = Math.hypot(x - basis.point.x, y - basis.point.y, z - basis.point.z);
    },
    keeps: (row, column) => Math.min(reachAt(row, column), reachAt(row + 1, column), reachAt(row, column + 1)) < TRENCH.unseen,
  }, pacer);
  for (const geometry of walls) {
    const mesh = new THREE.Mesh(geometry, stone);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  yield;
  const noise = gradientNoise(SEED.crack), pillows = createPillows(), { radius, rings, around: turns, bend, pillow, crack } = SHELF, centre = basisAt(path, TRENCH.shelf, 'down', freshBasis());
  const spotOf = (row: number, column: number) => {
    const reach = (row / rings) ** bend * radius, turn = column / turns * Math.PI * 2, along = Math.cos(turn) * reach, across = Math.sin(turn) * reach, { aside, half } = crackAt(noise, along);
    const x = centre.point.x + centre.up.x * along + centre.left.x * across, z = centre.point.z + centre.up.z * along + centre.left.z * across, lump = pillows(x, z), calm = smoothstep(...pillow.calm, reach);
    return { x, z, away: across - aside, half, along, rim: lump.rim + (1 - calm), y: bed.shelf + (lump.high - 0.35) * pillow.high * calm + smoothstep(9, 30, reach) * 2.4 - crack.deep * (1 - smoothstep(half * 0.5, half + crack.opens, Math.abs(across - aside))) * smoothstep(1, 5, reach) };
  };
  const floors = yield* layGrid({
    rows: rings, columns: turns, chunk: rings, closed: true, turned: true,
    put(row, column, into) { const { x, y, z } = spotOf(row, column); into.x = x; into.y = y; into.z = z; },
    notes: { aLava: { size: 4, put(row, column, into, at) { const { away, half, rim, along } = spotOf(row, column); into.set([away, half, rim, along], at); } } },
  }, pacer);
  const molten = underWater(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, emissive: 0xffffff, emissiveIntensity: 0 }), sea, {
    key: 'shelf', vertexPars: SHELF_PARS, vertex: 'vLava = aLava;', fragmentPars: `varying vec4 vLava;\n${ROCK_PARS}`, colour: `${COLOUR.replace('0.0);', '0.9);')} diffuseColor.rgb *= ${number(SHELF.ash)} * mix(${number(SHELF.seams[2])}, 1.0, smoothstep(${number(SHELF.seams[0])}, ${number(SHELF.seams[1])}, vLava.z)) * (0.55 + 0.9 * mottled(vVoyage / 3.1).g);`, normal: NORMAL, rough: ROUGH, glow: SHELF_GLOW, uniforms: texturesOf(pictures),
  });
  for (const geometry of floors) group.add(new THREE.Mesh(geometry, molten));
  return group;
}

const basis = freshBasis();