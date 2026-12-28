import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { forkAt, MOLTEN, opening } from '../../../sim/mirage/molten.ts';
import { HORIZON, streamWidth } from '../../../sim/mirage/horizon.ts';
import { DRILL } from '../../../sim/mirage/auger.ts';
import { freshFrame, halfOf, type VoyagePath } from '../../../sim/mirage/voyage-path.ts';
import { MARK, VOYAGE, voyageRoom, type VoyageKit } from '../../../sim/mirage/voyage.ts';
import { fetchParcel } from '../../render/parcel.ts';
import { AFTERGLOW } from '../mirage/afterglow.ts';
import { glslNumber as n, glslVector as colour } from '../mirage/glsl.ts';
import { rocketBurn } from './kit-rockets.ts';
import { seaCausticsOnCraft } from './sea-optics.ts';
import type { VoyageUniforms } from './voyage-light.ts';

export const FIELD = {
  file: 'mirage/voyage-light.bin',
  mark: 0x56465931, signatureAt: 16, header: 48,
  columns: 9, rows: 5, pitch: 10, tall: 2.25, extra: 1.6, stride: 192,
  layers: 3, limit: 256,
  enter: [MARK.sinks, MARK.under], leave: [5128, VOYAGE.metres],
  share: { craft: 0.92, world: 0.65 },
  reflection: 0.41, roughSpread: 0.65, slope: 0.14, minimum: 0.0001,
  bounce: { glows: 0.065, lamps: [0.06, 0.048, 0.034], radius: 21, peak: 0.68, ceiling: 0.35 },
  tail: { offset: 2.55, reach: 2.45, drill: [0.55, 0.125, 0.02], engines: [0.28, 0.39, 0.65], plasma: [1.4, 0.42, 0.065], screws: [0.01, 0.12, 0.13] },
} as const;

const { columns, rows, stride, pitch, layers, tall, share, bounce, tail } = FIELD;
const pages = Math.ceil(VOYAGE.metres / (stride * pitch));
export const fieldSize = [columns * pages, rows * layers, stride + 1] as const;
export const fieldWidth = (v: number): number => voyageRoom(v) + FIELD.extra;

export function readField(buffer: ArrayBuffer): THREE.Data3DTexture {
  const { mark, header, file, limit } = FIELD, view = new DataView(buffer);
  const bytes = fieldSize[0] * fieldSize[1] * fieldSize[2] * 4 * Uint16Array.BYTES_PER_ELEMENT;
  if (buffer.byteLength !== header + bytes || [mark, ...fieldSize].some((value, i) => value !== view.getUint32(i * 4, true)) || Math.max(...fieldSize) > limit) throw new Error(`Bad probe volume in ${file}`);
  const texture = new THREE.Data3DTexture(new Uint16Array(buffer, header), ...fieldSize);
  texture.name = 'Voyage irradiance';
  texture.type = THREE.HalfFloatType;
  texture.format = THREE.RGBAFormat;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function fieldHeight(v: number): number {
  const fork = forkAt(v);
  return tall + (fork ? MOLTEN.rise * opening(v, fork) : HORIZON.rise * streamWidth(v));
}

const field = {
  uFieldHeight: { value: tall as number },
  tVoyageField: { value: null as THREE.Data3DTexture | null },
  uFieldBasis: { value: new THREE.Matrix3() },
  uFieldOrigin: { value: new THREE.Vector3() },
  uFieldPath: { value: new THREE.Vector3() },
  uFieldBounce: { value: new THREE.Vector3() },
  uFieldCraft: { value: new THREE.Vector3() },
  uFieldTail: { value: new THREE.Vector3() },
  uFieldWash: { value: new THREE.Vector3() },
};

export function reflectedLamps({ uGlowAt, uGlowColour, uCraft, uLamps }: VoyageUniforms, into: THREE.Vector3): THREE.Vector3 {
  into.set(...bounce.lamps).multiplyScalar(uLamps.value);
  const { x, y, z } = uCraft.value;
  for (let i = 0; i < uGlowAt.value.length; i++) {
    const at = uGlowAt.value[i], light = uGlowColour.value[i];
    if (!at || !light || at.w <= 0) continue;
    const distance = Math.hypot(at.x - x, at.y - y, at.z - z);
    if (distance < at.w) into.addScaledVector(light, bounce.glows * (1 - distance / at.w) ** 2);
  }
  return into.multiplyScalar(bounce.peak / (bounce.peak + Math.max(into.x, into.y, into.z)));
}

export async function loadVoyageField(path: VoyagePath, uniforms: VoyageUniforms) {
  return createVoyageField(path, uniforms, readField(await fetchParcel(FIELD.file)));
}

export function createVoyageField(path: VoyagePath, uniforms: VoyageUniforms, texture: THREE.Data3DTexture) {
  const frame = freshFrame(), wash = new THREE.Vector3();
  const hide = (): void => {
    if (field.tVoyageField.value !== texture) return;
    field.uFieldPath.value.z = 0;
    field.tVoyageField.value = null;
  };
  return {
    prime(renderer: Pick<THREE.WebGLRenderer, 'initTexture'>): void { renderer.initTexture(texture); },
    update(v: number, kit: VoyageKit): void {
      const { point, left, up, forward } = path.frame(v, halfOf(v), frame);
      field.tVoyageField.value = texture;
      field.uFieldOrigin.value.fromArray(point);
      const axes = field.uFieldBasis.value.elements;
      for (let i = 0; i < 3; i++) {
        axes[i] = left[i] ?? 0;
        axes[i + 3] = up[i] ?? 0;
        axes[i + 6] = forward[i] ?? 0;
      }
      field.uFieldHeight.value = fieldHeight(v);
      field.uFieldPath.value.set(v, fieldWidth(v), smoothstep(...FIELD.enter, v) * (1 - smoothstep(...FIELD.leave, v)));
      field.uFieldCraft.value.copy(uniforms.uCraft.value);
      wash.crossVectors(uniforms.uCraftAhead.value, uniforms.uCraftSide.value);
      field.uFieldTail.value.copy(uniforms.uCraft.value).addScaledVector(uniforms.uCraftAhead.value, -tail.offset).addScaledVector(wash, DRILL.axis);
      field.uFieldWash.value.set(...tail.drill).multiplyScalar(kit.head)
        .addScaledVector(wash.set(...tail.engines), rocketBurn(kit.rockets))
        .addScaledVector(wash.set(...tail.plasma), kit.heat)
        .addScaledVector(wash.set(...tail.screws), kit.screws);
      reflectedLamps(uniforms, field.uFieldBounce.value);
    },
    hide,
    dispose(): void { hide(); texture.dispose(); },
  };
}

const FIELD_PARS = `uniform highp sampler3D tVoyageField;
uniform mat3 uFieldBasis;
uniform float uFieldHeight;
uniform vec3 uFieldOrigin, uFieldPath, uFieldBounce, uFieldCraft, uFieldTail, uFieldWash;
vec3 voyageCell(vec3 place) {
  vec3 offset = (place - uFieldOrigin) * uFieldBasis;
  float along = clamp((uFieldPath.x + offset.z) / ${n(pitch)}, 0.0, ${n(VOYAGE.metres / pitch)});
  float page = floor(along / ${n(stride)});
  vec2 at = clamp(offset.xy / vec2(max(uFieldPath.y, 1.0), max(uFieldHeight, 1.0)) * 0.5 + 0.5, 0.0, 1.0);
  vec2 row = at * ${colour([columns - 1, rows - 1])} + vec2(page * ${n(columns)}, 0.0);
  return (vec3(row, along - page * ${n(stride)}) + 0.5) / ${colour(fieldSize)};
}`;

const lightRead = (weight: number): string => `
#if defined( RE_IndirectDiffuse ) && defined( RE_IndirectSpecular )
if (uFieldPath.z > 0.0) {
  vec3 worldAt = cameraPosition - vViewPosition * mat3(viewMatrix);
  vec3 uvw = voyageCell(worldAt);
  vec3 layer = vec3(0.0, ${n(1 / layers)}, 0.0);
  vec4 beam = texture(tVoyageField, uvw);
  vec3 tint = texture(tVoyageField, uvw + layer).rgb;
  vec3 ambient = texture(tVoyageField, uvw + 2.0 * layer).rgb;
  float returnLight = smoothstep(${n(MARK.wings)}, ${n(MARK.glides)}, uFieldPath.x);
  tint *= mix(vec3(1.0), ${colour(AFTERGLOW.dayTint)}, returnLight);
  ambient *= mix(vec3(1.0), ${colour(AFTERGLOW.probeTint)}, returnLight);
  vec3 dominant = uFieldBasis * beam.xyz / max(length(beam.xyz), ${n(FIELD.minimum)});
  vec3 fieldNormal = geometryNormal * mat3(viewMatrix);
  float receive = dot(dominant, fieldNormal);
  float amount = ${n(weight)} * uFieldPath.z;
  float strength = beam.w / max(dot(tint, vec3(0.2126, 0.7152, 0.0722)), ${n(FIELD.minimum)});
  vec3 fromHull = worldAt - uFieldCraft;
  vec3 fromTail = worldAt - uFieldTail;
  vec3 localBounce = uFieldBounce * (1.0 - smoothstep(0.0, ${n(bounce.radius)}, length(fromHull)));
  localBounce += uFieldWash * (1.0 - smoothstep(0.0, ${n(tail.reach)}, length(fromTail)));
  vec3 fill = ambient + localBounce * (1.0 - ${n(bounce.ceiling)} * dot(fieldNormal, uFieldBasis[1]));
  vec3 incoming = tint * min(strength, 1.0);
  float wrap = max(0.0, (receive + ${n(FIELD.slope)}) / ${n(1 + FIELD.slope)});
  irradiance = mix(irradiance, PI * (fill + wrap * incoming), amount);
  iblIrradiance *= 1.0 - amount;
  vec3 fieldRay = reflect(-geometryViewDir * mat3(viewMatrix), fieldNormal);
  float alignment = max(0.0, dot(fieldRay, dominant));
  float sheen = mix(alignment * alignment, wrap, material.roughness * ${n(FIELD.roughSpread)});
  radiance = mix(radiance, fill + incoming * sheen, amount * ${n(FIELD.reflection)});
}
#endif
`;

export function litVoyageField<Finish extends THREE.MeshStandardMaterial>(material: Finish, craft = false): Finish {
  const dress = material.onBeforeCompile, key = material.customProgramCacheKey(), hook = '#include <lights_fragment_end>';
  material.onBeforeCompile = (shader, renderer) => {
    dress.call(material, shader, renderer);
    Object.assign(shader.uniforms, field);
    if (!shader.fragmentShader.includes(hook)) throw new Error('Missing standard lighting stage');
    shader.fragmentShader = FIELD_PARS + '\n' + shader.fragmentShader.replace(hook, lightRead(craft ? share.craft : share.world) + hook);
  };
  material.customProgramCacheKey = () => `${key}-field-${craft ? 'craft' : 'world'}`;
  return material;
}

export function litVoyageCraft<Finish extends THREE.MeshStandardMaterial>(material: Finish): Finish {
  litVoyageField(material, true);
  seaCausticsOnCraft(material);
  return material;
}
