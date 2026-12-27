import * as THREE from 'three';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import { tiledTexture } from '../surfaces.ts';
import { DAY_FILL_GLSL } from './day-fill.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';
import { TOWN_SHADE, TOWN_SHADE_GLSL, type TownShade } from './town-shade.ts';
import { TOWN_SKIN } from './town-skin.ts';
import { STUFF } from './village-works.ts';

export const VILLAGE_SKIN = {
  scan: { colour: 'mirage/roadside/wall-colour.webp', normal: 'mirage/roadside/wall-normal.webp', metres: 3, relief: 1.35, mean: [0.2719, 0.2389, 0.2014], shares: { rubble: 0.94, boulder: 0.34, block: 0.42, slab: 0.36 }, leans: { boulder: 0.5, block: 0.4, slab: 0.34 }, melts: [70, 220], least: 0.001 },
  open: 0.7,
  rough: { stone: 0.9, grain: 0.22, stony: [0.72, 1], paint: 0.62, cloth: 0.95, glass: 0.14, wet: 0.46 },
  pixel: 0.0005,
  patches: { metres: [5.7, 1.45], shift: [3.7, 9.1], wide: [0.8, 1.16], close: [0.88, 1.1] },
  streak: { metres: [0.46, 5.5], from: [0.5, 0.86], share: 0.55, colour: [0.105, 0.095, 0.08], dry: [0.7, 1.4] },
  joint: { wide: 0.024, soft: 1.5, dark: 0.5, melt: [0.06, 0.3] },
  slab: { size: [0.94, 0.62], tone: [0.84, 1.15], offset: 0.37, rows: 3 },
  tide: { wet: [0.16, 0.46], ragged: 0.42, run: 1.3, ways: [[0.71, 0.7], [-0.7, 0.71]], dark: 0.36, weed: { colour: [0.026, 0.036, 0.016], share: 0.62 }, salt: { to: 0.98, colour: [0.4, 0.365, 0.305], share: 0.28 }, damp: { to: 1.75, dark: 0.74 } },
  worn: { metres: 0.55, lean: [0.7, -0.4], tone: [0.72, 1.18] },
  cloth: 1.9,
  shade: { colour: [1.12, 0.985, 0.85], share: 0.84, dusk: 0.72, fill: [0.2, 0.166, 0.128], shine: 0.3, sunk: [0.7, 0.8], least: 0.1 },
  bob: { heave: [0.034, 0.02], pace: [1.07, 0.61], shift: [37, 71] },
  night: { glass: 2.1, spill: 1, byDay: 0.12 },
  fade: [0.618, 3.1],
} as const;

const { scan, rough, patches, streak, joint, slab, tide, worn, bob, night, fade, shade: warm } = VILLAGE_SKIN, { lamp, sky } = TOWN_SKIN.night;
const range = (values: readonly number[]): string => values.map(n).join(', ');
const between = (low: number, high: number): string => `step(${n(low)}, vWork.x) * (1.0 - step(${n(high)}, vWork.x))`;

export const VILLAGE_VERTEX = {
  declare: 'attribute vec4 aTag;\nvarying vec4 vWork;\nvarying vec2 vWorkUv;\nuniform float uTime;',
  body: `vWork = aTag;
vWorkUv = uv;
transformed.y += step(0.0001, aTag.w) * dot(sin(uTime * vec2(${range(bob.pace)}) + aTag.w * vec2(${range(bob.shift)})), vec2(${range(bob.heave)}));`,
} as const;

export const VILLAGE_PARS = `varying vec4 vWork;
varying vec2 vWorkUv;
uniform float uShown;
float workNoise(vec2 at){
  vec2 cell = floor(at), part = fract(at);
  part = part * part * (3.0 - 2.0 * part);
  return mix(mix(shardHash(cell), shardHash(cell + vec2(1.0, 0.0)), part.x), mix(shardHash(cell + vec2(0.0, 1.0)), shardHash(cell + vec2(1.0, 1.0)), part.x), part.y);
}`;

export const VILLAGE_NORMAL = `if (uShown < 1.0 && shardHash(floor(gl_FragCoord.xy) * ${n(fade[0])} + ${n(fade[1])}) >= uShown) discard;
float workLean = vWork.x < ${n(STUFF.rubble + 0.5)} ? mix(1.0, ${n(scan.leans.boulder)}, step(0.5, vWork.z)) : vWork.x < ${n(STUFF.block + 0.5)} ? ${n(scan.leans.block)} : vWork.x < ${n(STUFF.slab + 0.5)} ? ${n(scan.leans.slab)} : 0.0;
normal = normalize(mix(nonPerturbedNormal, normal, workLean * (1.0 - smoothstep(${range(scan.melts)}, length(vViewPosition)))));`;

export const VILLAGE_FRAGMENT = `float workUp = vMirage.y - ${n(SEA_LEVEL)}, workRubble = 1.0 - step(${n(STUFF.rubble + 0.5)}, vWork.x), workBlock = ${between(STUFF.rubble + 0.5, STUFF.block + 0.5)}, workSlab = ${between(STUFF.block + 0.5, STUFF.slab + 0.5)}, workStone = workRubble + workBlock + workSlab, workGlass = step(${n(STUFF.glass - 0.5)}, vWork.x), workCloth = ${between(STUFF.cloth - 0.5, STUFF.cloth + 0.5)}, workRock = workRubble * step(0.5, vWork.z), workNook = clamp(1.0 + vWork.w, ${n(warm.least)}, 1.0);
vec2 workWide = max(fwidth(vWorkUv), vec2(${n(VILLAGE_SKIN.pixel)}));
vec3 workTone = vColor.rgb, workGrain = diffuseColor.rgb / max(vColor.rgb * ${v(scan.mean)}, vec3(${n(scan.least)}));
workTone *= mix(vec3(1.0), workGrain, workRubble * mix(${n(scan.shares.rubble)}, ${n(scan.shares.boulder)}, workRock) + workBlock * ${n(scan.shares.block)} + workSlab * ${n(scan.shares.slab)});
workTone *= mix(1.0, mix(${range(patches.wide)}, workNoise(vWorkUv / ${n(patches.metres[0])} + ${n(patches.shift[0])})) * mix(${range(patches.close)}, workNoise(vWorkUv / ${n(patches.metres[1])} + ${n(patches.shift[1])})), workStone);
float workRun = smoothstep(${range(streak.from)}, workNoise(vec2(vWorkUv.x / ${n(streak.metres[0])}, vWorkUv.y / ${n(streak.metres[1])}))) * smoothstep(${range(streak.dry)}, workUp) * workRubble * (1.0 - workRock);
workTone = mix(workTone, ${v(streak.colour)}, workRun * ${n(streak.share)});
float workEdge = min(vWorkUv.x, vWork.z - vWorkUv.x), workFade = 1.0 - smoothstep(${range(joint.melt)}, workWide.x);
workTone *= 1.0 - ${n(joint.dark)} * workBlock * (1.0 - smoothstep(${n(joint.wide)}, ${n(joint.wide)} + workWide.x * ${n(joint.soft)}, workEdge)) * workFade;
vec2 workCell = vWorkUv / ${v(slab.size)};
workCell.x += ${n(slab.offset)} * mod(floor(workCell.y), ${n(slab.rows)});
vec2 workGap = min(fract(workCell), 1.0 - fract(workCell)) * ${v(slab.size)}, workSoft = workWide * ${n(joint.soft)}, workOpen = 1.0 - smoothstep(vec2(${n(joint.melt[0])}), vec2(${n(joint.melt[1])}), workWide);
float workSeam = max((1.0 - smoothstep(${n(joint.wide)}, ${n(joint.wide)} + workSoft.x, workGap.x)) * workOpen.x, (1.0 - smoothstep(${n(joint.wide)}, ${n(joint.wide)} + workSoft.y, workGap.y)) * workOpen.y);
workTone *= mix(1.0, mix(1.0, mix(${range(slab.tone)}, shardHash(floor(workCell))), min(workOpen.x, workOpen.y)) * (1.0 - ${n(joint.dark)} * workSeam), workSlab);
workTone *= mix(1.0, mix(${range(worn.tone)}, workNoise((vMirage.xz + vMirage.y * ${v(worn.lean)}) / ${n(worn.metres)})), (1.0 - workStone) * vWork.z);
float workLap = workUp + (workNoise(vec2(dot(vMirage.xz, ${v(tide.ways[0])}), dot(vMirage.xz, ${v(tide.ways[1])})) / ${n(tide.run)}) - 0.5) * ${n(tide.ragged)}, workWet = (1.0 - smoothstep(${range(tide.wet)}, workLap)) * workStone;
workTone *= mix(1.0, mix(${n(tide.damp.dark)}, 1.0, smoothstep(${n(tide.salt.to)}, ${n(tide.damp.to)}, workLap)), workStone);
workTone = mix(workTone, ${v(tide.salt.colour)}, (1.0 - workWet) * (1.0 - smoothstep(${n(tide.wet[1])}, ${n(tide.salt.to)}, workLap)) * ${n(tide.salt.share)} * workStone);
workTone = mix(workTone * mix(1.0, ${n(tide.dark)}, workWet), ${v(tide.weed.colour)}, workWet * ${n(tide.weed.share)});
diffuseColor.rgb = workTone;
float workRough = clamp(${n(rough.stone)} - (dot(workGrain, ${v(TOWN_SKIN.luma)}) - 1.0) * ${n(rough.grain)}, ${range(rough.stony)});
roughnessFactor = mix(mix(mix(${n(rough.paint)}, workRough, workStone), ${n(rough.cloth)}, workCloth), ${n(rough.glass)}, workGlass);
roughnessFactor = mix(roughnessFactor, ${n(rough.wet)}, workWet);
diffuseColor.rgb *= mix(1.0, ${n(night.byDay)}, workGlass * (1.0 - uTurn));
totalEmissiveRadiance += workTone * uTurn * (${v(lamp.colour)} * max(vWork.y, 0.0) * ${n(night.spill)} + ${v(sky.wall)} * workNook + ${n(night.glass)} * workGlass);
${DAY_FILL_GLSL}`;

export const VILLAGE_LIT = `${TOWN_SHADE_GLSL.lit}
float workReached = 1.0 - smoothstep(${range(warm.sunk)}, -vWork.w);
reflectedLight.directDiffuse *= workReached;
reflectedLight.directSpecular *= workReached;
#if defined( RE_IndirectDiffuse )
  irradiance = mix(irradiance, dot(irradiance, ${v(TOWN_SKIN.luma)}) * ${v(warm.colour)}, ${n(warm.share)} * (1.0 - uTurn) * mix(1.0, ${n(warm.dusk)}, uDusk));
  irradiance += ${v(warm.fill)} * workStone * (1.0 - uTurn) * (1.0 - uDusk);
  irradiance *= workNook * (1.0 - ${n(TOWN_SHADE.around.dark)} * townHemmed) * mix(1.0, ${n(VILLAGE_SKIN.cloth)}, workCloth);
#endif`;

export const VILLAGE_OCCLUDED = `reflectedLight.indirectSpecular *= workNook * mix(1.0, ${n(warm.shine)}, workStone);`;

export function villageSkin(shared: MirageUniforms, shade: TownShade, shown: THREE.IUniform<number>): THREE.MeshStandardMaterial {
  const repeat = 1 / scan.metres, made = new THREE.MeshStandardMaterial({ map: tiledTexture(scan.colour, true, repeat, repeat), normalMap: tiledTexture(scan.normal, false, repeat, repeat), normalScale: new THREE.Vector2(scan.relief, scan.relief), roughness: 1, metalness: 0, vertexColors: true });
  return finish(made, shared, 'village', {
    probes: true, open: VILLAGE_SKIN.open, vertex: VILLAGE_VERTEX, uniforms: { ...shade, uShown: shown }, declare: `${VILLAGE_PARS}\n${TOWN_SHADE_GLSL.pars}`, normal: VILLAGE_NORMAL, fragment: VILLAGE_FRAGMENT, lit: VILLAGE_LIT, occluded: VILLAGE_OCCLUDED,
  });
}
