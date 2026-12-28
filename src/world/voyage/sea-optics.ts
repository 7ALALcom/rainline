import type * as THREE from 'three';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { SEA_SUN } from './sea-light.ts';

export const NET = { one: 23, other: 17.6, turn: [0.81, 0.59], drift: [0.026, 0.017], against: [-0.019, 0.024], mean: 0.379, stored: 5, blurs: [34, 96], walls: 0.22, cap: 1.6 } as const;
const net = NET;
const HULL = { gain: 0.31, peak: 2.1, wrap: 0.25, hues: [0.57, 0.91, 1.0], cutoff: 500 } as const;

export const CAUSTIC_NET = `uniform sampler2D tCaustics;
const vec3 SEA_SUN = ${vector(SEA_SUN)};
vec2 seaEntry(vec3 place){ return place.xz + SEA_SUN.xz * ((${number(SEA_LEVEL)} - place.y) / SEA_SUN.y); }
vec3 causticNet(vec3 place, float metres){
  vec2 at = seaEntry(place), turned = vec2(at.x * ${number(net.turn[0])} - at.y * ${number(net.turn[1])}, at.x * ${number(net.turn[1])} + at.y * ${number(net.turn[0])});
  vec3 one = texture2D(tCaustics, at / ${number(net.one)} + ${vector(net.drift)} * uVoyageTime).rgb, other = texture2D(tCaustics, turned / ${number(net.other)} + ${vector(net.against)} * uVoyageTime).rgb;
  vec3 least = min(one, other);
  return mix(least * least * ${number(Number((net.stored / net.mean).toFixed(3)))}, vec3(1.0), smoothstep(${net.blurs.map(number).join(', ')}, metres));
}`;

const pattern = {
  tCaustics: { value: null as THREE.Texture | null },
  uVoyageTime: { value: 0 },
  uHullLight: { value: 0 },
};

export function projectOnHull(texture: THREE.Texture, seconds: number, strength: number): void {
  pattern.tCaustics.value = texture;
  pattern.uVoyageTime.value = seconds;
  pattern.uHullLight.value = strength;
}

export function clearHull(texture: THREE.Texture): void {
  if (texture !== pattern.tCaustics.value) return;
  pattern.tCaustics.value = null;
  pattern.uHullLight.value = 0;
}

const HULL_LIGHT = `
#if NUM_DIR_LIGHTS > 0
if (uFieldPath.z > 0.0 && uFieldPath.x < ${number(HULL.cutoff)} && uHullLight > 0.0) {
  vec3 hullAt = cameraPosition - vViewPosition * mat3(viewMatrix);
  vec3 hullNormal = geometryNormal * mat3(viewMatrix);
  float receiveSun = max(0.0, dot(hullNormal, SEA_SUN));
  float amount = uFieldPath.z * uHullLight * mix(${number(HULL.wrap)}, 1.0, max(0.0, hullNormal.y)) * receiveSun;
  vec3 caustics = min(causticNet(hullAt, length(vViewPosition)), vec3(${number(HULL.peak)})) - 1.0;
  vec3 focus = vec3(1.0) + ${vector(HULL.hues)} * caustics * (amount * ${number(HULL.gain)});
  reflectedLight.directDiffuse *= focus;
  reflectedLight.directSpecular *= focus;
}
#endif
`;

export function seaCausticsOnCraft(material: THREE.MeshStandardMaterial): void {
  const dress = material.onBeforeCompile, key = material.customProgramCacheKey(), hook = '#include <lights_fragment_end>';
  material.onBeforeCompile = (shader, renderer) => {
    dress.call(material, shader, renderer);
    Object.assign(shader.uniforms, pattern);
    shader.fragmentShader = `uniform float uVoyageTime, uHullLight;\n${CAUSTIC_NET}\n` + shader.fragmentShader.replace(hook, HULL_LIGHT + hook);
  };
  material.customProgramCacheKey = () => `${key}-caustics`;
}
