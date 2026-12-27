import * as THREE from 'three';
import { glslNumber as glsl } from './glsl.ts';

export const FAR_LAND = {
  file: 'mirage/land/far.webp',
  size: 1024,
  land: 3072,
  sun: { from: [210, 430], edge: [650, 740] },
  hills: { from: [170, 520] },
  form: { level: 4.4, apart: 16, lean: 1.15, calm: [0.66, 0.9], rock: 0.55, floor: 0.02 },
  mask: { growth: 0.78, rock: 0.7 },
  soft: 0.1,
  shaded: { tint: [0.86, 1, 0.9], share: 0.6 },
} as const;

const list = (values: readonly number[]): string => values.map(glsl).join(', ');
const triple = (values: readonly number[]): string => `vec3(${list(values)})`;
const step = (range: readonly [number, number], value: string): string => `smoothstep(${list(range)}, ${value})`;

export function blankFarLand(): THREE.DataTexture {
  const texture = new THREE.DataTexture(Uint8Array.of(255, 128, 0, 255), 1, 1);
  texture.needsUpdate = true;
  return texture;
}

export function evenly(texture: THREE.Texture): THREE.Texture {
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.anisotropy = 1;
  return texture;
}

const { sun, hills, form, mask, soft, shaded } = FAR_LAND;

export const FAR_SUN_PARS = `uniform sampler2D tFarLand;
vec3 farLand(vec3 place){ return textureLod(tFarLand, place.xz / ${glsl(FAR_LAND.land)} + 0.5, 0.0).rgb; }
float farSun(vec3 place, float near, float metres){
  return mix(near, farLand(place).r, max(${step(sun.from, 'metres')}, ${step(sun.edge, 'max(abs(place.x), abs(place.z))')}) * uDusk);
}`;

export const FAR_HILLS_GLSL = `
float farShare(float metres){ return ${step(hills.from, 'metres')} * (1.0 - uTurn); }
vec2 farLean(vec2 at){ return textureLod(tLandNormal, at, ${glsl(form.level)}).rg * 2.0 - 1.0; }
void farForm(inout vec3 up, inout vec3 cover, vec3 story, vec3 place, float far){
  vec2 at = place.xz / ${glsl(FAR_LAND.land)} + 0.5, apart = vec2(${glsl(form.apart / FAR_LAND.land)}, ${glsl(-form.apart / FAR_LAND.land)});
  vec2 wide = (farLean(at + apart.xx) + farLean(at + apart.xy) + farLean(at + apart.yx) + farLean(at + apart.yy)) * ${glsl(form.lean / 4)};
  vec2 lean = mix(up.xz, wide, far * mix(${list(form.calm)}, story.g) * (1.0 - story.b * ${glsl(form.rock)}));
  up = normalize(vec3(lean.x, sqrt(max(1.0 - dot(lean, lean), ${glsl(form.floor)})), lean.y));
  cover.b = mix(cover.b, story.g, far * ${glsl(mask.growth)});
  cover.r = mix(cover.r, story.b, far * ${glsl(mask.rock)});
}
void farDressed(inout vec3 colour, inout vec3 up, vec3 story, float far){
  colour *= mix(vec3(1.0), ${triple(shaded.tint)}, (1.0 - story.r) * far * ${glsl(shaded.share)});
  up = normalize(up + uDayWay * ${glsl(soft)} * far);
}`;
