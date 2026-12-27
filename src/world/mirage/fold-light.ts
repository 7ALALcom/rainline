import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { FOLD, foldEnclosure } from '../../../sim/mirage/fold.ts';
import { changeDirectLights } from '../../render/direct-lights.ts';
import { fetchParcel } from '../../render/parcel.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';

const ROWS = 51, FLOOR = 0.25;

export const FOLD_FIELD = {
  file: 'mirage/fold-light.bin',
  mark: 0x464c4431,
  header: 60,
  signatureAt: 28,
  pitch: [1.5, (FOLD.radius * 2 - FLOOR * 2) / (ROWS - 1), 1.5],
  height: ROWS,
  floor: FLOOR,
  maxSize: 256,
  channels: 8,
  ease: 0.6,
  incoming: 0.65,
  shoulder: { from: 0.55, reach: 0.55 },
  shares: { district: 0.84, deck: 1, car: 0.64, road: 0.27 },
  offset: 1.2,
} as const;

export interface FoldLightUniforms {
  readonly tFoldLight: THREE.IUniform<THREE.Data3DTexture | null>;
  readonly uFoldOrigin: THREE.IUniform<THREE.Vector3>;
  readonly uFoldLight: THREE.IUniform<number>;
}

export const blankFoldLight = (): FoldLightUniforms => ({
  tFoldLight: { value: null },
  uFoldOrigin: { value: new THREE.Vector3() },
  uFoldLight: { value: 0 },
});

export const carFoldLight = blankFoldLight();

export function readFoldLight(bytes: ArrayBuffer) {
  const { mark, header, channels, height, file } = FOLD_FIELD, view = new DataView(bytes);
  if (bytes.byteLength < header || view.getUint32(0, true) !== mark) throw new Error(`Bad header in ${file}`);
  const x = view.getUint32(4, true), y = view.getUint32(8, true), z = view.getUint32(12, true);
  const origin = new THREE.Vector3(view.getFloat32(16, true), view.getFloat32(20, true), view.getFloat32(24, true));
  if (x < 2 || y !== height || z < 2 || Math.max(x, y * 2, z) > FOLD_FIELD.maxSize || !origin.toArray().every(Number.isFinite) || bytes.byteLength !== header + x * y * z * channels * Uint16Array.BYTES_PER_ELEMENT) throw new Error(`Bad light volume in ${file}`);
  const texture = new THREE.Data3DTexture(new Uint16Array(bytes, header), x, y * 2, z);
  texture.type = THREE.HalfFloatType;
  texture.format = THREE.RGBAFormat;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return { origin, texture };
}

export const foldLightShare = foldEnclosure;

export function loadFoldLight(field: FoldLightUniforms, read = fetchParcel) {
  let loadedAt: number | undefined, disposed = false;
  const loaded = read(FOLD_FIELD.file).then((bytes) => {
    if (disposed) return;
    const { origin, texture } = readFoldLight(bytes);
    field.tFoldLight.value = texture;
    field.uFoldOrigin.value.copy(origin);
  }).catch(console.error);
  return {
    loaded,
    update(seconds: number, station: number, night: number): void {
      if (!field.tFoldLight.value || disposed) return;
      loadedAt ??= seconds;
      field.uFoldLight.value = smoothstep(0, FOLD_FIELD.ease, seconds - loadedAt) * night * foldLightShare(station);
      carFoldLight.uFoldLight.value = field.uFoldLight.value;
      carFoldLight.tFoldLight.value = field.tFoldLight.value;
      carFoldLight.uFoldOrigin.value.copy(field.uFoldOrigin.value);
    },
    dispose(): void {
      disposed = true;
      if (carFoldLight.tFoldLight.value === field.tFoldLight.value) {
        carFoldLight.tFoldLight.value = null;
        carFoldLight.uFoldLight.value = 0;
      }
      field.tFoldLight.value?.dispose();
      field.tFoldLight.value = null;
      field.uFoldLight.value = 0;
    },
  };
}

export const FOLD_LIGHT_PARS = `uniform highp sampler3D tFoldLight;
uniform vec3 uFoldOrigin;
uniform float uFoldLight;
vec4 foldBounce(vec3 p, vec3 way){
  vec3 size = vec3(textureSize(tFoldLight, 0)), grid = size * vec3(1.0, 0.5, 1.0);
  vec3 cell = (p - uFoldOrigin) / ${v(FOLD_FIELD.pitch)};
  vec3 at = (clamp(cell, vec3(0.0), grid - 1.0) + 0.5) / size;
  vec4 beam = textureLod(tFoldLight, at, 0.0), light = textureLod(tFoldLight, at + vec3(0.0, 0.5, 0.0), 0.0);
  float reach = max(dot(way, beam.rgb), 0.0) * beam.a / max(dot(light.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0001);
  float weight = 1.0 - smoothstep(0.0, 1.0, length(cell - clamp(cell, vec3(0.0), grid - 1.0)));
  vec3 bounce = max(light.a + ${n(FOLD_FIELD.incoming)} * reach * light.rgb, vec3(0.0));
  float peak = max(bounce.r, max(bounce.g, bounce.b));
  if (peak > ${n(FOLD_FIELD.shoulder.from)}) bounce *= (${n(FOLD_FIELD.shoulder.from)} + ${n(FOLD_FIELD.shoulder.reach)} * (1.0 - exp((${n(FOLD_FIELD.shoulder.from)} - peak) / ${n(FOLD_FIELD.shoulder.reach)}))) / peak;
  return vec4(bounce, weight * smoothstep(0.0, 0.005, beam.a + light.a));
}`;

const blend = (place: string, share: number): string => `#if defined( RE_IndirectDiffuse )
if (uFoldLight > 0.0) {
  vec3 foldNormal = normal * mat3(viewMatrix);
  vec4 foldGlow = foldBounce(${place}, foldNormal);
  float foldShare = uFoldLight * foldGlow.a * ${n(share)};
  irradiance = mix(irradiance, foldGlow.rgb * PI, foldShare);
  iblIrradiance *= 1.0 - foldShare;
}
#endif`;

export const FOLD_LIGHT_LIT = blend(`vMirage + foldNormal * ${n(FOLD_FIELD.offset)}`, FOLD_FIELD.shares.district);
export const FOLD_DECK_LIT = blend(`vMirage + foldNormal * ${n(FOLD_FIELD.offset)}`, FOLD_FIELD.shares.deck);
export const FOLD_ROAD_LIT = blend('vMirage', FOLD_FIELD.shares.road);
export const FOLD_CAR_LIT = blend('cameraPosition - vViewPosition * mat3(viewMatrix)', FOLD_FIELD.shares.car);

export const LOOP_SHADE = 'directLight.color *= 1.0 - uFoldLight;';

export function shadeByLoop(material: THREE.MeshStandardMaterial): void {
  const dress = material.onBeforeCompile, key = material.customProgramCacheKey;
  material.customProgramCacheKey = () => `${key.call(material)}-in-its-loop`;
  material.onBeforeCompile = (shader, renderer) => {
    dress.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', changeDirectLights(THREE.ShaderChunk.lights_fragment_begin, { sun: LOOP_SHADE }));
  };
}
