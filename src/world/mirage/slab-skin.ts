import * as THREE from 'three';
import { ROAD } from '../road-material.ts';
import { surfaceMaps } from '../surfaces.ts';
import { DAY_FILL_GLSL } from './day-fill.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';
import { SLAB_VERTEX } from './slab-shape.ts';

export const SLAB_LOOK = {
  luma: [0.2126, 0.7152, 0.0722],
  scan: { metres: ROAD.tileMetres, mean: 0.223, range: [0.45, 1.75], share: 0.7, lean: 0.9 },
  grit: { metres: [0.61, 0.23, 0.08], shares: [0.42, 0.34, 0.34], lean: [0.1, 0.17, 0.26], turned: [0.8, 0.6], apart: 31.7, gone: [0.35, 1], tone: 0.8, side: 5.9, curve: [3, 6] },
  tar: { colour: [0.06, 0.058, 0.056], from: [0.043, 0.056], ragged: 0.045 },
  concrete: { colour: [0.205, 0.198, 0.184], dark: [0.146, 0.139, 0.126] },
  gravel: { colour: [0.138, 0.124, 0.104], from: [0.17, 0.225], ragged: 0.09 },
  rust: { colour: [0.09, 0.043, 0.021], deep: 0.14, wide: 0.05, spots: [1.7, 1.3], from: [0.62, 0.78], share: 0.7 },
  bar: [0.07, 0.036, 0.02],
  own: 0.3,
  crumb: [31, 53],
  least: '0.0000001',
  facing: [0, 0.34],
  soften: { from: 0.2, by: 1.9 },
  shine: 0.25,
  bounce: { road: [0.72, 0.58, 0.45], under: 2.6, sky: [0.5, 0.53, 0.57], side: 1.15, dusk: 0.6 },
} as const;

const LUMA = v(SLAB_LOOK.luma), { grit, crumb } = SLAB_LOOK, [along, across] = grit.turned.map(n);

export const SLAB_NOISE = `vec3 slabNoise(vec2 p){
  vec2 cell = floor(p), t = fract(p), s = t * t * (${n(grit.curve[0])} - 2.0 * t), rise = ${n(grit.curve[1])} * t * (1.0 - t);
  float a = shardHash(cell), b = shardHash(cell + vec2(1.0, 0.0)), c = shardHash(cell + vec2(0.0, 1.0)), d = shardHash(cell + vec2(1.0));
  return vec3(mix(mix(a, b, s.x), mix(c, d, s.x), s.y) - 0.5, rise * vec2(mix(b - a, d - c, s.y), mix(c - a, d - b, s.x)));
}
vec3 slabGrit(vec2 p, float metres, float size, float share, float lean){
  vec3 one = slabNoise(vec2(${along} * p.x - ${across} * p.y, ${across} * p.x + ${along} * p.y) / size + ${n(grit.apart)} * size);
  return vec3(one.x * share, vec2(${along} * one.y + ${across} * one.z, ${along} * one.z - ${across} * one.y) * lean) * (1.0 - smoothstep(${grit.gone.map(n).join(', ')}, metres / size));
}
vec3 slabGritty(vec2 p, float metres){
  return ${grit.metres.map((size, i) => `slabGrit(p, metres, ${n(size)}, ${n(grit.shares[i] ?? 0)}, ${n(grit.lean[i] ?? 0)})`).join(' + ')};
}`;

export function slabRelief(): string {
  const { scan } = SLAB_LOOK;
  return `vec3 slabFace = abs(cross(dFdx(vSlab), dFdy(vSlab)));
vec2 slabFlat = slabFace.y > max(slabFace.x, slabFace.z) ? vSlab.xz : slabFace.x > slabFace.z ? vSlab.zy + ${n(grit.side)} : vSlab.xy;
vec2 slabDx = dFdx(slabFlat), slabDy = dFdy(slabFlat);
float slabStep = length(abs(slabDx) + abs(slabDy));
vec3 slabBumps = slabGritty(slabFlat, slabStep);
slabLump = clamp(0.5 + slabBumps.x, 0.0, 1.0);
slabGrain = clamp(texture2D(tSlabScan, slabFlat / ${n(scan.metres)}).g / ${n(scan.mean)}, ${scan.range.map(n).join(', ')});
vec2 slabSlope = ((texture2D(tSlabLean, slabFlat / ${n(scan.metres)}).xy * 2.0 - 1.0) * ${n(scan.lean)} - slabBumps.yz) * (1.0 - vSlabOwn.x);
vec3 slabX = dFdx(vViewPosition), slabY = dFdy(vViewPosition), slabUp = cross(slabY, normal), slabSide = cross(normal, slabX);
float slabTurn = dot(slabX, slabUp);
vec3 slabLean = abs(slabTurn) * normal + sign(slabTurn) * (dot(slabSlope, slabDx) * slabUp + dot(slabSlope, slabDy) * slabSide);
normal = slabLean / max(length(slabLean), ${SLAB_LOOK.least});`;
}

export function slabBody(): string {
  const { scan, tar, concrete, gravel, rust, bar, own } = SLAB_LOOK;
  return `float slabDeep = -vSlab.y + (slabLump - 0.5) * ${n(tar.ragged)}, slabPixel = fwidth(vSlab.y) * 0.5;
vec3 slabTone = mix(${v(concrete.dark)}, ${v(concrete.colour)}, slabLump);
slabTone = mix(slabTone, ${v(gravel.colour)}, smoothstep(${gravel.from.map(n).join(', ')}, slabDeep + (slabLump - 0.5) * ${n(gravel.ragged)}));
float slabRusty = (slabDeep - ${n(rust.deep)}) / ${n(rust.wide)};
slabTone = mix(slabTone, ${v(rust.colour)}, exp(-slabRusty * slabRusty) * smoothstep(${rust.from.map(n).join(', ')}, slabNoise(vSlab.xz * ${v(rust.spots)}).x + 0.5) * ${n(rust.share)});
slabTone = mix(${v(tar.colour)}, slabTone, smoothstep(${n(tar.from[0])} - slabPixel, ${n(tar.from[1])} + slabPixel, slabDeep));
slabTone *= (1.0 + (slabLump - 0.5) * ${n(grit.tone)}) * mix(1.0, slabGrain, ${n(scan.share)});
diffuseColor.rgb = mix(slabTone * (1.0 + (vSlabOwn.y - 0.5) * ${n(own)}), ${v(bar)}, vSlabOwn.x);
${DAY_FILL_GLSL}`;
}

export function slabLit(): string {
  const { soften, shine, bounce, facing } = SLAB_LOOK;
  return `#if NUM_DIR_LIGHTS > 0
reflectedLight.directDiffuse *= mix(smoothstep(${facing.map(n).join(', ')}, dot(nonPerturbedNormal, directionalLights[0].direction)), 1.0, uTurn);
#endif
reflectedLight.directSpecular *= ${n(shine)};
reflectedLight.directDiffuse /= 1.0 + max(dot(reflectedLight.directDiffuse, ${LUMA}) - ${n(soften.from)}, 0.0) * ${n(soften.by)};
radiance *= ${n(shine)};
float slabRise = inverseTransformDirection(normal, viewMatrix).y;
irradiance += (${v(bounce.road)} * ((0.5 - 0.5 * slabRise) * ${n(bounce.under)}) + ${v(bounce.sky)} * ((1.0 - abs(slabRise)) * ${n(bounce.side)})) * (1.0 - uTurn) * mix(1.0, ${n(bounce.dusk)}, uDusk);`;
}

export const CRUMB_VERTEX = {
  declare: 'attribute vec2 aCrumb; varying vec3 vSlab; varying vec2 vSlabOwn;',
  body: `vSlabOwn = vec2(0.0, aCrumb.x);
#ifdef USE_INSTANCING
vSlab = position * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)) + vec3(aCrumb.x * ${n(crumb[0])}, -aCrumb.y, aCrumb.x * ${n(crumb[1])});
#else
vSlab = position;
#endif`,
} as const;

type SlabPart = 'plate-slab' | 'plate-crumb';

export function slabSkin(shared: MirageUniforms, part: SlabPart = 'plate-slab'): THREE.MeshStandardMaterial {
  const { map, normalMap } = surfaceMaps('asphalt', 1);
  return finish(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, flatShading: true }), shared, part, {
    probes: true,
    open: 1,
    uniforms: { tSlabScan: { value: map }, tSlabLean: { value: normalMap } },
    vertex: part === 'plate-crumb' ? CRUMB_VERTEX : SLAB_VERTEX,
    declare: `varying vec3 vSlab; varying vec2 vSlabOwn; uniform sampler2D tSlabScan; uniform sampler2D tSlabLean; float slabLump = 0.5; float slabGrain = 1.0;\n${SLAB_NOISE}`,
    normal: slabRelief(),
    fragment: slabBody(),
    lit: slabLit(),
  });
}
