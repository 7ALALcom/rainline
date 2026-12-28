import * as THREE from 'three';
import { litVoyageField } from './field-light.ts';

export const CRAFT_LAMP = {
  ahead: 2.4,
  apart: 0.74,
  colour: [1, 0.95, 0.86],
  power: 520,
  cone: [0.8, 0.965],
  spill: 0.05,
  near: 2.5,
} as const;

export const GLOWS = 6;

export interface Glow {
  readonly at: THREE.Vector3;
  readonly colour: THREE.Color;
  reach: number;
}

export interface VoyageUniforms {
  readonly uVoyageTime: THREE.IUniform<number>;
  readonly uMetres: THREE.IUniform<number>;
  readonly uCraft: THREE.IUniform<THREE.Vector3>;
  readonly uCraftAhead: THREE.IUniform<THREE.Vector3>;
  readonly uCraftSide: THREE.IUniform<THREE.Vector3>;
  readonly uLamps: THREE.IUniform<number>;
  readonly uGlowAt: THREE.IUniform<THREE.Vector4[]>;
  readonly uGlowColour: THREE.IUniform<THREE.Vector3[]>;
}

export const createVoyageUniforms = (): VoyageUniforms => ({
  uVoyageTime: { value: 0 },
  uMetres: { value: 0 },
  uCraft: { value: new THREE.Vector3() },
  uCraftAhead: { value: new THREE.Vector3(0, 0, 1) },
  uCraftSide: { value: new THREE.Vector3(1, 0, 0) },
  uLamps: { value: 0 },
  uGlowAt: { value: Array.from({ length: GLOWS }, () => new THREE.Vector4(0, 0, 0, 1)) },
  uGlowColour: { value: Array.from({ length: GLOWS }, () => new THREE.Vector3()) },
});

const decimal = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const { ahead, apart, colour, power, cone, spill, near } = CRAFT_LAMP;

export const VOYAGE_LIGHT_PARS = `uniform float uVoyageTime, uMetres, uLamps;
uniform vec3 uCraft, uCraftAhead, uCraftSide;
uniform vec4 uGlowAt[${GLOWS}];
uniform vec3 uGlowColour[${GLOWS}];
varying vec3 vVoyage;
vec3 craftLamp(vec3 place, float side, out vec3 way){
  vec3 lamp = uCraft + uCraftAhead * ${decimal(ahead)} + uCraftSide * side * ${decimal(apart)}, away = place - lamp;
  float metres = max(length(away), 0.01), facing = dot(away / metres, uCraftAhead);
  way = -away / metres;
  float beam = smoothstep(${decimal(cone[0])}, ${decimal(cone[1])}, facing) + ${decimal(spill)} * smoothstep(0.0, 1.0, facing);
  return vec3(${colour.map(decimal).join(', ')}) * (${decimal(power)} * uLamps * beam / (metres * metres + ${decimal(near)}));
}
vec3 glowLight(int i, vec3 place, out vec3 way){
  vec3 to = uGlowAt[i].xyz - place;
  float metres = max(length(to), 0.01), reach = max(uGlowAt[i].w, 0.01), left = clamp(1.0 - metres / reach, 0.0, 1.0);
  way = to / metres;
  return uGlowColour[i] * (left * left / (metres * metres / (reach * reach) * 24.0 + 0.4));
}`;

export const VOYAGE_LIGHT_READ = `
  #if defined( RE_Direct )
  {
    IncidentLight voyageLight;
    vec3 voyageWay;
    voyageLight.visible = true;
    for (int side = 0; side < 2; side++) {
      voyageLight.color = craftLamp(vVoyage, float(side) * 2.0 - 1.0, voyageWay);
      voyageLight.direction = normalize((viewMatrix * vec4(voyageWay, 0.0)).xyz);
      RE_Direct( voyageLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    }
    for (int i = 0; i < ${GLOWS}; i++) {
      voyageLight.color = glowLight(i, vVoyage, voyageWay);
      voyageLight.direction = normalize((viewMatrix * vec4(voyageWay, 0.0)).xyz);
      RE_Direct( voyageLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    }
  }
  #endif
`;

const VERTEX_PLACE = `
  #ifdef USE_INSTANCING
    vVoyage = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  #else
    vVoyage = (modelMatrix * vec4(transformed, 1.0)).xyz;
  #endif
`;

export interface VoyageShader {
  readonly key: string;
  readonly uniforms?: Readonly<Record<string, THREE.IUniform>>;
  readonly vertexPars?: string;
  readonly vertex?: string;
  readonly fragmentPars?: string;
  readonly colour?: string;
  readonly normal?: string;
  readonly rough?: string;
  readonly glow?: string;
  readonly last?: string;
}

const after = (source: string, chunk: string, added: string): string => {
  const line = `#include <${chunk}>`;
  if (!source.includes(line)) throw new Error(`the standard shader lacks ${chunk}`);
  return source.replace(line, `${line}\n${added}`);
};

export function litByVoyage<Finish extends THREE.MeshStandardMaterial>(material: Finish, uniforms: VoyageUniforms, own: VoyageShader): Finish {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, own.uniforms ?? {});
    shader.vertexShader = after(`varying vec3 vVoyage;\nuniform float uVoyageTime, uMetres;\n${own.vertexPars ?? ''}\n${shader.vertexShader}`, 'begin_vertex', own.vertex ?? '');
    shader.vertexShader = after(shader.vertexShader, 'project_vertex', VERTEX_PLACE);
    let fragment = `${VOYAGE_LIGHT_PARS}\n${shader.fragmentShader}`;
    if (own.fragmentPars) fragment = after(fragment, 'common', own.fragmentPars);
    if (own.colour) fragment = after(fragment, 'color_fragment', own.colour);
    if (own.normal) fragment = after(fragment, 'normal_fragment_maps', own.normal);
    if (own.rough) fragment = after(fragment, 'metalnessmap_fragment', own.rough);
    if (own.glow) fragment = after(fragment, 'emissivemap_fragment', own.glow);
    fragment = after(fragment, 'lights_fragment_begin', VOYAGE_LIGHT_READ);
    if (own.last) fragment = after(fragment, 'opaque_fragment', own.last);
    shader.fragmentShader = fragment;
  };
  material.customProgramCacheKey = () => `voyage-${own.key}`;
  return litVoyageField(material);
}
