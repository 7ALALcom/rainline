import { BLOCKS } from '../../../sim/mirage/fold-blocks.ts';
import { GARDENS, YARDS } from './fold-garden-plan.ts';
import { FOLD_LOT } from './fold-layout.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';

export const FOLD_LAWN = {
  grass: [[0.052, 0.082, 0.022], [0.128, 0.146, 0.05]],
  soil: [[0.07, 0.046, 0.029], [0.142, 0.098, 0.063]],
  gravel: [[0.25, 0.22, 0.175], [0.37, 0.335, 0.275]],
  tile: [[0.31, 0.275, 0.225], [0.17, 0.115, 0.08]],
  coping: [0.4, 0.375, 0.325],
  water: { deep: [0.022, 0.066, 0.07], shallow: [0.075, 0.15, 0.145], lamps: [0.0022, 0.0062, 0.0058], rough: 0.05, shelf: 1.1, ripple: { size: 1.3, speed: [0.35, 0.3], lean: 0.09 } },
  grain: { fine: 4.2, patch: 0.55, bald: [0.62, 0.84], lean: 0.9, blurs: [0.1, 0.5], rough: 0.8 },
  share: { grass: [0.6, 0.5], soil: [0.5, 0.6], weeds: [0.52, 0.72], court: [0.7, 0.9] },
  path: { half: 0.55, stone: 0.9 },
  furrow: { wide: 0.62, tone: [0.72, 1.15] },
  tiles: { wide: 0.62, tone: [0.86, 1.14], blurs: [0.2, 0.7] },
  edge: { wide: 0.16, tone: 0.8 },
  foot: { dark: 0.42, falls: 1.9 },
  stain: { sizes: [0.31, 0.075], tone: [0.74, 1.14], spots: [0.7, 0.86], spot: 0.24, speck: 1.7 },
} as const;

const { grass, soil, gravel, tile, coping, water, grain, share, path, furrow, tiles, edge, foot, stain } = FOLD_LAWN;
const range = ([from, to]: readonly [number, number]): string => `${n(from)}, ${n(to)}`;
const { bands: [inner, outer], apron, crossing, reach, yards, kinds, pool } = GARDENS;
const HOME = FOLD_LOT.halfWidth + apron;
const [a, b, c, d, e, f, g] = BLOCKS.houses;

export const FOLD_NOISE = `float foldNoise(vec2 p){
  vec2 cell = floor(p), inside = fract(p);
  inside = inside * inside * (3.0 - 2.0 * inside);
  return mix(mix(shardHash(cell), shardHash(cell + vec2(1.0, 0.0)), inside.x), mix(shardHash(cell + vec2(0.0, 1.0)), shardHash(cell + vec2(1.0, 1.0)), inside.x), inside.y);
}`;

export const FOLD_LAWN_PARS = `const float FOLD_YARDS[${kinds.length * yards.count}] = float[${kinds.length * yards.count}](${kinds.flatMap((row) => row.map((yard) => n(YARDS.indexOf(yard)))).join(', ')});
${FOLD_NOISE}`;

export const FOLD_LAWN_LAID = `float yardAt = local.y - ${n(BLOCKS.middle)}, yardAway = abs(yardAt), yardLand = step(0.0, local.x), yardRow = step(${n(BLOCKS.side)}, lateral);
vec4 yardHomes = abs(vec4(yardAway) - ${v([a, b, c, d])});
vec3 yardMore = abs(vec3(yardAway) - ${v([e, f, g])});
float yardHome = min(min(min(yardHomes.x, yardHomes.y), min(yardHomes.z, yardHomes.w)), yardLand > 0.5 ? yardMore.x : min(yardMore.x, min(yardMore.y, yardMore.z)));
float yardOut = lateral - mix(${n(inner.middle)}, ${n(outer.middle)}, yardRow), yardHalf = mix(${n(inner.half)}, ${n(outer.half)}, yardRow);
float yardIn = min(min(yardHalf - abs(yardOut), yardHome - ${n(HOME)}), min(block - ${n(crossing)}, mix(${n(reach.sea)}, ${n(reach.land)}, yardLand) - yardAway));
float yardSoft = max(aa.x, aa.y), yard = smoothstep(-yardSoft, yardSoft, yardIn) * street;
float stainWide = foldNoise(local * ${n(stain.sizes[0])}) * 0.5 + foldNoise(local * ${n(stain.sizes[1])} + 17.0) * 0.5, stainSpot = smoothstep(${range(stain.spots)}, foldNoise(local * ${n(stain.speck)} + 5.0));
stone *= mix(${range(stain.tone)}, stainWide) * (1.0 - ${n(stain.spot)} * stainSpot);
float yardFoot = max(max(yardHome - ${n(FOLD_LOT.halfWidth)}, abs(yardOut) - ${n(FOLD_LOT.halfDepth)}), 0.0);
stone *= 1.0 - ${n(foot.dark)} * exp(-yardFoot * ${n(foot.falls)}) * street;
if (yard > 0.0) {
  float yardNth = floor((yardAway - ${n(yards.first - yards.every / 2)}) / ${n(yards.every)}), yardMid = ${n(yards.first)} + yardNth * ${n(yards.every)};
  int yardPlace = int(yardNth + ${n(yards.count)} * (4.0 * yardLand + 2.0 * yardRow + step(0.0, yardAt)) + 0.5);
  float yardKind = yardAway < ${n(yards.from)} ? 1.0 : FOLD_YARDS[clamp(yardPlace, 0, ${kinds.length * yards.count - 1})];
  float yardFine = foldNoise(local * ${n(grain.fine)}), yardGrain = mix(0.5, yardFine, 1.0 - smoothstep(${range(grain.blurs)}, yardSoft)), yardPatch = foldNoise(local * ${n(grain.patch)} + 31.0);
  float yardWay = yardAway - yardMid, yardStep = stripeMask(yardWay, ${n(path.half)}, yardSoft) * step(${n(yards.from)}, yardAway);
  vec3 yardGrass = mix(${v(grass[0])}, ${v(grass[1])}, clamp(dot(vec2(yardGrain, yardPatch), ${v(share.grass)}), 0.0, 1.0)), yardSoil = mix(${v(soil[0])}, ${v(soil[1])}, clamp(dot(vec2(yardGrain, yardPatch), ${v(share.soil)}), 0.0, 1.0)), yardGravel = mix(${v(gravel[0])}, ${v(gravel[1])}, yardGrain);
  vec3 ground = mix(yardGrass, yardSoil, smoothstep(${range(grain.bald)}, yardPatch)), yardLean = vec3((vec2(yardFine, foldNoise(local.yx * ${n(grain.fine)} + 9.0)) - 0.5) * ${n(grain.lean)}, 1.0);
  float yardRough = 1.0;
  if (yardKind < 0.5 || (yardKind > 2.5 && yardKind < 3.5)) ground = mix(ground, yardGravel, yardStep * smoothstep(0.1, 0.3, abs(fract(yardOut / ${n(path.stone)}) - 0.5)) * (yardKind < 0.5 ? 1.0 : 0.0));
  else if (yardKind < 1.5) ground = mix(yardSoil * mix(${range(furrow.tone)}, abs(fract(yardOut / ${n(furrow.wide)}) - 0.5) * 2.0), yardGrass, smoothstep(${range(share.weeds)}, yardPatch + yardGrain * 0.2));
  else if (yardKind < 2.5) ground = mix(yardGravel, yardSoil, smoothstep(${range(share.court)}, yardPatch));
  else {
    vec2 yardTile = floor(local / ${n(tiles.wide)});
    ground = mix(${v(tile[0])}, ${v(tile[1])}, mod(yardTile.x + yardTile.y, 2.0)) * mix(${range(tiles.tone)}, shardHash(yardTile));
    ground = mix(ground, ${v(tile[0].map((part, i) => (part + (tile[1][i] ?? part)) / 2))}, smoothstep(${range(tiles.blurs)}, yardSoft));
    yardRough = ${n(grain.rough)};
    yardLean = vec3(0.0, 0.0, 1.0);
  }
  if (yardKind > 2.5 && yardKind < 3.5) {
    vec2 poolAt = abs(vec2(yardWay, yardOut)) - ${v(pool.half)};
    float poolOff = max(poolAt.x, poolAt.y), poolRim = 1.0 - smoothstep(${n(pool.rim)} - yardSoft, ${n(pool.rim)} + yardSoft, poolOff), poolWet = 1.0 - smoothstep(-yardSoft, yardSoft, poolOff);
    ground = mix(ground, ${v(coping)} * (0.9 + 0.2 * yardGrain), poolRim);
    ground = mix(ground, mix(${v(water.shallow)}, ${v(water.deep)}, smoothstep(0.0, ${n(water.shelf)}, -poolOff)), poolWet);
    yardRough = mix(yardRough, ${n(water.rough)}, poolWet);
    yardLean = mix(yardLean, vec3((vec2(foldNoise(local * ${n(water.ripple.size)} + uTime * ${n(water.ripple.speed[0])}), foldNoise(local.yx * ${n(water.ripple.size)} - uTime * ${n(water.ripple.speed[1])})) - 0.5) * ${n(water.ripple.lean)}, 1.0), max(poolRim, poolWet));
    totalEmissiveRadiance += ${v(water.lamps)} * poolWet * uTurn * smoothstep(0.0, ${n(water.shelf)}, -poolOff);
  }
  float yardCurb = (1.0 - smoothstep(${n(edge.wide)} - yardSoft, ${n(edge.wide)} + yardSoft, yardIn)) * yard;
  ground = mix(ground, stone * ${n(edge.tone)}, yardCurb);
  stone = mix(stone, ground, yard);
  relief = mix(relief, normalize(yardLean), yard * (1.0 - yardCurb));
  slabRough = mix(slabRough, yardRough, yard);
}`;
