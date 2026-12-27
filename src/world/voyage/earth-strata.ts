import * as THREE from 'three';
import { glslList, glslNumber as n, glslVector as v, glslVectors } from '../mirage/glsl.ts';
import { BORE, LAYERS, type RockName } from './earth-plan.ts';
import type { RealmTools } from './realm.ts';

export const ROCKS: readonly RockName[] = ['basalt', 'limestone', 'cracked', 'iron', 'sandstone'];
const FILES: Readonly<Record<RockName, readonly [colour: string, relief: string]>> = {
  basalt: ['voyage/earth/basalt-colour.webp', 'voyage/earth/basalt-relief.webp'],
  limestone: ['voyage/earth/limestone-colour.webp', 'voyage/earth/limestone-relief.webp'],
  cracked: ['voyage/earth/cracked-colour.webp', 'voyage/earth/cracked-relief.webp'],
  iron: ['voyage/earth/iron-colour.webp', 'voyage/earth/iron-relief.webp'],
  sandstone: ['mirage/land/sandstone-colour.webp', 'mirage/land/sandstone-normal.webp'],
};

export const STRATA = {
  around: BORE.wide * Math.PI * 2,
  sandEven: [1.144, 2.72, 7.29],
  ramp: [0.085, 0.42],
  hue: 0.62,
  clouds: 0.031,
  tilt: { lean: [1.15, 1.05], turn: [0.0123, 0.0161], fold: 7, foldScale: [0.013, 0.021] },
  seam: { soft: 0.55, ragged: 1.4, dark: 0.45, wide: 0.5 },
  band: { scale: 0.047, wave: 0.006, gain: 1.5 },
  gold: { from: 0.16, to: 0.5, rough: 0.26, quartz: [0.3, 0.52, 0.86], white: [0.74, 0.71, 0.66] },
  veins: { wide: [0.34, 0.2] },
  shells: { cell: BORE.wide * Math.PI * 2 / 22, share: 0.5, size: [0.12, 0.26], strays: 0.24, ribs: 15, colour: [0.74, 0.69, 0.58] },
  wet: { from: 0.42, to: 0.72, rough: 0.2, dark: 0.72 },
} as const;

export type RockPictures = Readonly<Record<string, THREE.IUniform<THREE.Texture>>>;
const slot = (rock: RockName): string => `t${rock.charAt(0).toUpperCase()}${rock.slice(1)}`;

export async function loadRocks({ picture }: RealmTools): Promise<RockPictures> {
  const pairs = await Promise.all(ROCKS.flatMap((rock) => [
    picture(FILES[rock][0], { colour: true, anisotropy: 8 }).then((value) => [slot(rock), { value }] as const),
    picture(FILES[rock][1], { anisotropy: 8 }).then((value) => [`${slot(rock)}Relief`, { value }] as const),
  ]));
  return Object.fromEntries(pairs);
}

const { tilt, seam, band, gold, veins, shells, wet } = STRATA, layered = (pick: (layer: (typeof LAYERS)[number]) => number): number[] => LAYERS.map(pick);

export const ROCK_GLSL = `uniform sampler2D ${ROCKS.flatMap((rock) => [slot(rock), `${slot(rock)}Relief`]).join(', ')};
void readRock(int rock, vec2 at, vec2 dx, vec2 dy, out vec3 tone, out vec3 relief){
  ${ROCKS.map((rock, i) => `${i > 0 ? 'else ' : ''}${i < ROCKS.length - 1 ? `if (rock == ${i}) ` : ''}{ tone = textureGrad(${slot(rock)}, at, dx, dy).rgb${rock === 'sandstone' ? ` * ${v(STRATA.sandEven)}` : ''}; relief = textureGrad(${slot(rock)}Relief, at, dx, dy).rgb; }`).join('\n  ')}
}`;

export const STONE_GLSL = `struct Stone { vec3 colour; vec3 glow; vec2 tilt; float high; float rough; float metal; float crack; };
Stone mixStones(Stone a, Stone b, float share){
  Stone both;
  both.colour = mix(a.colour, b.colour, share);
  both.glow = mix(a.glow, b.glow, share);
  both.tilt = mix(a.tilt, b.tilt, share);
  both.high = mix(a.high, b.high, share);
  both.rough = mix(a.rough, b.rough, share);
  both.metal = mix(a.metal, b.metal, share);
  both.crack = mix(a.crack, b.crack, share);
  return both;
}`;

export const STRATA_GLSL = `${ROCK_GLSL}
const int LAYERS = ${LAYERS.length};
const int LAYER_ROCK[${LAYERS.length}] = int[${LAYERS.length}](${LAYERS.map(({ rock }) => ROCKS.indexOf(rock)).join(', ')});
${glslList('LAYER_AT', layered(({ at }) => at))}
${glslList('LAYER_ROUGH', layered(({ rough }) => rough))}
${glslList('LAYER_RELIEF', layered(({ relief }) => relief))}
${glslList('LAYER_BANDS', layered(({ bands }) => bands))}
${glslList('LAYER_GLEAM', layered(({ gleam }) => gleam))}
${glslVectors('LAYER_DARK', LAYERS.map(({ dark }) => dark))}
${glslVectors('LAYER_LIGHT', LAYERS.map(({ light }) => light))}
const vec2 LAYER_TILE[${LAYERS.length}] = vec2[${LAYERS.length}](${LAYERS.map(({ tile }) => v([STRATA.around / tile[0], tile[1]])).join(', ')});
${STONE_GLSL}
uniform float uLean;
float bedAt(vec3 at){
  float fold = textureLod(tGrain, vec2(at.z * ${n(tilt.foldScale[0])}, at.x * ${n(tilt.foldScale[1])} + at.y * ${n(tilt.foldScale[0])}), 1.0).r - 0.5;
  return at.z + uLean * (at.x * cos(at.z * ${n(tilt.turn[0])}) * ${n(tilt.lean[0])} + at.y * sin(at.z * ${n(tilt.turn[1])}) * ${n(tilt.lean[1])} + fold * ${n(tilt.fold)});
}
vec4 shellAt(vec2 at){
  vec2 cell = floor(at / ${n(shells.cell)}), inside = at / ${n(shells.cell)} - cell - 0.5, who = speck2(cell), off = (speck2(cell + 7.3) - 0.5) * ${n(shells.strays)};
  if (who.x > ${n(shells.share)}) return vec4(0.0);
  float spin = who.y * 6.2832, size = mix(${n(shells.size[0])}, ${n(shells.size[1])}, speck(cell + 3.1));
  vec2 p = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * (inside - off) / size;
  float fan = atan(p.x, p.y + 0.72), far = length(vec2(p.x, p.y + 0.72)), rib = sin(fan * ${n(shells.ribs)});
  float rim = 1.55 + 0.07 * rib - 0.28 * fan * fan, body = (1.0 - smoothstep(rim - 0.12, rim, far)) * (1.0 - smoothstep(1.2, 1.35, abs(fan)));
  return vec4(rib * cos(fan) * 0.8 + p.x * 0.5, rib * sin(fan) * 0.8 + (far - 0.8) * 0.6, 0.72 + 0.28 * cos(far * 21.0), body);
}
Stone stoneOf(int i, vec2 place, vec2 dx, vec2 dy, float bed, float wander){
  vec3 tone, relief;
  vec2 tile = LAYER_TILE[i];
  readRock(LAYER_ROCK[i], place / tile, dx / tile, dy / tile, tone, relief);
  float luma = dot(tone, LUMA), ramp = smoothstep(${n(STRATA.ramp[0])}, ${n(STRATA.ramp[1])}, luma);
  float line = textureLod(tGrain, vec2(bed * ${n(band.scale)} + float(i) * 0.37, wander * ${n(band.wave)} + 0.31), 0.0).r - 0.5;
  Stone stone;
  stone.glow = vec3(0.0);
  stone.crack = 1.0 - smoothstep(${n(veins.wide[1])}, ${n(veins.wide[0])}, sqrt(max(luma, 0.0)));
  stone.colour = mix(LAYER_DARK[i], LAYER_LIGHT[i], ramp) * mix(vec3(1.0), tone / max(luma, 0.03), ${n(STRATA.hue)}) * max(1.0 + line * LAYER_BANDS[i] * ${n(band.gain)} * 2.0, 0.15);
  stone.tilt = vec2(relief.x * 2.0 - 1.0, 1.0 - relief.y * 2.0) * LAYER_RELIEF[i];
  stone.high = relief.z;
  float shine = LAYER_GLEAM[i] * (1.0 - smoothstep(${n(gold.from)}, ${n(gold.to)}, ramp));
  if (LAYER_GLEAM[i] > 0.5) stone.colour = mix(stone.colour, ${v(gold.white)}, smoothstep(${n(gold.quartz[0])}, ${n(gold.quartz[1])}, ramp) * (1.0 - smoothstep(${n(gold.quartz[1])}, ${n(gold.quartz[2])}, ramp)));
  stone.metal = shine;
  stone.rough = mix(LAYER_ROUGH[i], ${n(gold.rough)}, shine);
  if (i == 0) {
    vec4 shell = shellAt(place);
    stone.colour = mix(stone.colour, ${v(shells.colour)} * shell.z, shell.w);
    stone.tilt = mix(stone.tilt, shell.xy, shell.w);
    stone.rough = mix(stone.rough, 0.34, shell.w);
  }
  return stone;
}
Stone groundAt(vec2 place, vec2 dx, vec2 dy, float bed, float wander, float at){
  vec2 around = vec2(place.x * ${n(1 / STRATA.around)}, place.y * ${n(STRATA.clouds)});
  float torn = bed + (textureLod(tGrain, around * 2.0, 0.0).g - 0.5) * ${n(seam.ragged)};
  int i = 0;
  for (int k = 1; k < LAYERS; k++) if (torn >= LAYER_AT[k]) i = k;
  float below = torn - LAYER_AT[i], above = i < LAYERS - 1 ? LAYER_AT[i + 1] - torn : 100.0;
  Stone stone = stoneOf(i, place, dx, dy, bed, wander);
  if (above < ${n(seam.soft)}) stone = mixStones(stone, stoneOf(i + 1, place, dx, dy, bed, wander), (1.0 - smoothstep(-${n(seam.soft)}, ${n(seam.soft)}, above)));
  else if (i > 0 && below < ${n(seam.soft)}) stone = mixStones(stoneOf(i - 1, place, dx, dy, bed, wander), stone, smoothstep(-${n(seam.soft)}, ${n(seam.soft)}, below));
  stone.colour *= mix(${n(seam.dark)}, 1.0, smoothstep(0.0, ${n(seam.wide)}, min(i > 0 ? below : 100.0, above)));
  float damp = smoothstep(${n(wet.from)}, ${n(wet.to)}, textureLod(tGrain, around + 0.4, 0.0).r) * (1.0 - stone.metal);
  stone.rough = mix(stone.rough, ${n(wet.rough)}, damp * 0.8);
  stone.colour *= mix(1.0, ${n(wet.dark)}, damp);
  return stone;
}`;
