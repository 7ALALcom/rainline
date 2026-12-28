import * as THREE from 'three';
import { glslVector } from '../mirage/glsl.ts';

const LYRE = {
  image: [250, 188], nose: [200, 51], axis: [0.836, 0.549], eye: [171, 58.5],
  sides: 8, samples: 200, height: 0.84, girth: 0.94,
  sections: [[3, -4.5, 5, 2.9], [10, -14, 19, 7.9], [18, -20, 27, 10], [27, -25, 32, 13],
    [37, -29, 37, 15], [49, -32, 41, 17], [61, -33, 41, 18], [75, -33, 40, 17],
    [90, -29, 36, 15], [106, -22, 31, 12], [120, -14, 24, 8], [133, -9, 18, 5],
    [142, -7, 15, 4.6], [151, -4, 11, 2.6], [157, 1, 5, 0.34]],
  tail: [[138, 13, 159, 22], [143, 11, 177, 29], [146, 10, 201, 35], [150, 6, 180, 21],
    [149, 4, 168, 9], [149, 2, 166, 3], [149, 0, 169, -5], [143, -3, 180, -18], [142, -4, 199, -31], [140, -6, 175, -24], [137, -8, 157, -16]],
  dorsal: [[36, 32, 49, 42], [54, 36, 62, 48], [68, 36, 78, 51], [85, 31, 94, 49], [106, 23, 116, 45], [120, 18, 130, 40], [132, 13, 138, 29], [142, 10, 140, 19]],
  anal: [[90, -23, 110, -29], [106, -18, 127, -34], [116, -13, 134, -29], [127, -9, 140, -18], [137, -5, 143, -10]],
  pectoral: [[47, 6, 80, 10], [49, 4, 84, 4], [50, 1, 86, -3], [50, -2, 85, -8], [51, -5, 82, -13], [50, -7, 75, -15], [49, -10, 57, -12]],
  pelvic: [[56, -24, 74, -34], [62, -23, 86, -38], [66, -21, 77, -31]],
} as const;

type Fin = readonly (readonly [number, number, number, number])[];

export function lyretail(): THREE.BufferGeometry {
  const places: number[] = [], uv: number[] = [], notes: number[] = [], index: number[] = [];
  const { sections, sides, samples, image, nose, axis, height, girth } = LYRE;
  function vertex(x: number, y: number, s: number, ray: number, sourceS: number, sourceY: number): void {
    places.push(x * girth / samples, (y - 4) * height / samples, 0.5 - s / samples);
    notes.push(s / samples, ray);
    uv.push((nose[0] - axis[0] * sourceS - axis[1] * sourceY) / image[0], (nose[1] + axis[1] * sourceS - axis[0] * sourceY) / image[1]);
  }
  vertex(0, 0, 0, 0, 4, 0);
  for (const [row, [s, low, high, depth]] of sections.entries()) {
    const mid = (low + high) * 0.5;
    for (let k = 0; k < sides; k++) {
      const turn = 2 * Math.PI * k / sides, y = mid + (high - mid) * Math.cos(turn);
      vertex(depth * Math.sin(turn), y, s, 0, Math.min(s, 152), mid + (y - mid) * 0.964);
      const i = 1 + row * sides + k, next = 1 + row * sides + (k + 1) % sides;
      if (row === 0) index.push(0, next, i);
      else index.push(i - sides, next - sides, i, i, next - sides, next);
    }
  }
  const last = 1 + (sections.length - 1) * sides;
  for (let k = 1; k < sides - 1; k++) index.push(last, last + k, last + k + 1);
  function fin(rays: Fin, side = 0): void {
    const first = places.length / 3;
    for (const [k, [s, y, t, z]] of rays.entries()) {
      const i = first + 2 * k, width = side ? side * 30 : Math.sin(k * 0.85) * 1.3;
      vertex(side * 12, y, s, 2, s, y * 0.7);
      vertex(width, z, t, 3, Math.min(t, 154), THREE.MathUtils.clamp(z * 0.7, -16, 29));
      if (k) index.push(i - 2, i - 1, i, i, i - 1, i + 1);
    }
  }
  fin(LYRE.tail);
  fin(LYRE.dorsal);
  fin(LYRE.anal);
  for (const side of [-1, 1]) { fin(LYRE.pectoral, side); fin(LYRE.pelvic, side * 0.4); }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  shape.setAttribute('aFish', new THREE.Float32BufferAttribute(notes, 2));
  shape.setIndex(index);
  shape.computeVertexNormals();
  return shape;
}

export const LYRE_COLOUR = `
  vec2 photo = vMapUv * ${glslVector(LYRE.image)};
  vec2 disc = (photo - ${glslVector(LYRE.eye)}) / vec2(10.4, 10.0);
  float detail = 1.0 - smoothstep(0.8, 3.8, length(fwidth(photo)));
  vec2 lateral = mat2(0.836, 0.549, -0.549, 0.836) * photo;
  float rows = cos(lateral.y * 2.5 + 1.7 * sin(lateral.x * 0.21));
  float scales = cos(lateral.x * 2.24 + 1.32 * rows) * rows;
  float vane = max(vFish.y - 2.0, 0.0);
  float rim = smoothstep(0.68, 0.85, vFish.x);
  float iris = (1.0 - smoothstep(0.78, 1.05, length(disc))) * (1.0 - smoothstep(0.46, 1.6, length(fwidth(disc))));
  vec3 flesh = mix(vec3(1.06, 0.57, 0.95), vec3(1.2, 1.16, 0.46), vOwn.x);
  diffuseColor.rgb *= flesh * (1.0 + 0.25 * scales * detail) * mix(1.24, 0.8, smoothstep(0.0, 0.17, vOwn.y));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.25, 0.065) * (0.68 + 0.17 * detail * cos(vOwn.y * 422.0 + vFish.x * 36.0)), max(rim, vane));
  diffuseColor.rgb *= 1.0 - 0.82 * iris * (1.0 - smoothstep(0.44, 0.68, length(disc)));`;

export const LYRE_ROUGHNESS = 'roughnessFactor = mix(0.38 + 0.1 * vane - 0.09 * scales * detail, 0.12, iris);';
export const LYRE_THROUGH = `
  vec3 flankWorld = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  float throughFin = max(vane, rim) * (0.16 + 0.29 * max(0.0, -dot(flankWorld, SEA_SUN)));
  vec3 mirroredSun = reflect(-normalize(cameraPosition - vVoyage), flankWorld);
  float sheen = smoothstep(0.55, 0.98, mirroredSun.y) * (0.075 + 0.09 * iris);
  gl_FragColor.rgb += (vec3(1.0, 0.39, 0.06) * throughFin + diffuseColor.rgb * 0.16 + vec3(0.42, 0.76, 1.0) * sheen) * uCaustic;`;
