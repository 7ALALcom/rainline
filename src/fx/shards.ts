import * as THREE from 'three';

export const SHARD = {
  rim: 9,
  reach: [0.46, 1.14],
  slide: 0.74,
  sag: 0.3,
  inner: [0.021, 0.022, 0.024],
  rough: { paint: 0.3, inner: 0.66, glass: 0.07 },
  metal: 0.08,
  salts: { seed: 37.1, turn: 5.7 },
} as const;

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));

export function shardGeometry(): THREE.BufferGeometry {
  const { rim, reach } = SHARD, radius = (reach[0] + reach[1]) / 4, places: number[] = [], corners: number[] = [], shells: number[] = [];
  const put = (corner: number, ring: number, side: number, shell: number): void => {
    const turn = corner / rim * Math.PI * 2;
    places.push(Math.cos(turn) * radius * ring, side * 0.5, Math.sin(turn) * radius * ring);
    corners.push(corner % rim, ring, side);
    shells.push(shell);
  };
  for (let k = 0; k < rim; k++) {
    put(0, 0, 1, 1); put(k + 1, 1, 1, 1); put(k, 1, 1, 1);
    put(0, 0, -1, 0); put(k, 1, -1, 0); put(k + 1, 1, -1, 0);
    put(k, 1, 1, 0); put(k + 1, 1, 1, 0); put(k + 1, 1, -1, 0);
    put(k, 1, 1, 0); put(k + 1, 1, -1, 0); put(k, 1, -1, 0);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  geometry.setAttribute('aCorner', new THREE.Float32BufferAttribute(corners, 3));
  geometry.setAttribute('aShell', new THREE.Float32BufferAttribute(shells, 1));
  geometry.computeVertexNormals();
  return geometry;
}

const { rim, reach, slide, sag, inner, rough, salts } = SHARD;

export interface ShardPose {
  readonly rx: number;
  readonly ry: number;
  readonly rz: number;
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
  readonly bow: number;
}

export function shardUnderside({ rx, ry, rz, sx, sy, sz, bow }: ShardPose): number {
  const across = Math.cos(rx) * Math.sin(rz) + Math.sin(rx) * Math.cos(rz) * Math.sin(ry), up = Math.cos(rx) * Math.cos(rz) - Math.sin(rx) * Math.sin(rz) * Math.sin(ry), along = Math.sin(rx) * Math.cos(ry), curve = up * bow;
  return Math.hypot(across * sx, along * sz) * reach[1] / 2 + Math.abs(up) * sy / 2 + Math.max(curve * sag, curve * (sag - reach[1] ** 2));
}

export const SHARD_VERTEX = {
  declare: `attribute vec4 aShard;
attribute vec3 aCorner;
attribute float aShell;
varying float vShell;
varying float vGlass;
float shardHash(float at){ return fract(sin(at * 12.9898) * 43758.5453); }`,
  body: `float shardSeed = abs(aShard.x), shardWho = aCorner.x + shardSeed * ${glsl(salts.seed)};
float shardTurn = (aCorner.x + (shardHash(shardWho + ${glsl(salts.turn)}) - 0.5) * ${glsl(slide)}) * ${glsl(Number((Math.PI * 2 / rim).toFixed(6)))};
float shardFar = aCorner.y * mix(${glsl(reach[0])}, ${glsl(reach[1])}, shardHash(shardWho)) * 0.5;
transformed = vec3(cos(shardTurn) * shardFar, aCorner.z * 0.5, sin(shardTurn) * shardFar);
float shardAlong = dot(transformed.xz, aShard.zw) * 2.0;
transformed.y += (shardAlong * shardAlong - ${glsl(sag)}) * aShard.y;
vShell = aShell;
vGlass = step(aShard.x, 0.0);`,
} as const;

export const SHARD_FRAGMENT = {
  declare: 'varying float vShell;\nvarying float vGlass;',
  colour: `diffuseColor.rgb = mix(vec3(${inner.map(glsl).join(', ')}), diffuseColor.rgb, max(vShell, vGlass));`,
  rough: `roughnessFactor = mix(mix(${glsl(rough.inner)}, ${glsl(rough.paint)}, vShell), ${glsl(rough.glass)}, vGlass);`,
} as const;

export function shardMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: rough.paint, metalness: SHARD.metal, flatShading: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SHARD_VERTEX.declare}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${SHARD_VERTEX.body}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${SHARD_FRAGMENT.declare}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${SHARD_FRAGMENT.colour}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${SHARD_FRAGMENT.rough}`);
  };
  material.customProgramCacheKey = () => 'torn-panel';
  return material;
}
