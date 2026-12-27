import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../sim/math.ts';
import { glslNumber as n, glslVector as v } from '../mirage/glsl.ts';
import { COMMON_GLSL, THROUGH_AIR, type EarthUniforms } from './earth-glsl.ts';
import { LAKE, lumps, ROOMS } from './earth-plan.ts';
import { basisAt, besidePath, freshBasis, type RealmTools } from './realm.ts';
import { litByVoyage } from './voyage-light.ts';

export const MELT = {
  crust: { colour: [0.003, 0.0028, 0.0028], pale: [0.01, 0.0086, 0.008], rough: [0.42, 0.85], bend: 1.7 },
  gain: 2.5,
  most: 1.02,
  phase: 0.19,
} as const;

export const POOL = {
  rings: 26,
  around: 96,
  wide: ROOMS.magma.wide + 8,
  broad: { tile: 150, seam: [0.02, 0.13, 0.16], core: [0.05, 0.08, 0.17], halo: [0.02, 0.42, 0.2, 0.44], heat: [0.6, 0.76] },
  fine: { tile: 44, seam: [0.02, 0.09, 0.3], heat: [0.3, 0.86] },
  fresh: { scale: 0.0083, from: 0.46, to: 0.8 },
  plate: { least: 0.12, uneven: 0.3, stale: [0.75, 1.25] },
  flow: { scale: 0.0061, metres: 5.5, drift: 0.004 },
  foot: { reach: 15 },
} as const;

export const SHEET_LOOK = {
  broad: { tile: [19, 96], seam: [0.02, 0.14, 0.34], heat: 0.86, halo: [0.02, 0.6, 0.5] },
  fine: { tile: [8, 40], seam: [0.02, 0.1, 0.36], heat: [0.5, 0.8] },
  bend: { scale: [0.011, 0.03], metres: 3 },
  ragged: [0.2, 0.14],
  plate: [0.2, 0.24],
  rush: 0.75,
} as const;

export interface Fall {
  readonly angle: number;
  readonly from: number;
  readonly near: number;
  readonly wide: number;
  readonly deep: number;
  readonly speed: number;
  readonly heat: number;
  readonly seed: number;
}

export const FALLS: readonly Fall[] = [
  { angle: 2.62, from: 1428, near: 37, wide: 13, deep: 4.2, speed: 17, heat: 1.02, seed: 1 },
  { angle: 5.85, from: 1452, near: 45, wide: 16, deep: 5, speed: 15, heat: 0.98, seed: 2 },
  { angle: 4.36, from: 1488, near: 34, wide: 10, deep: 3.6, speed: 18, heat: 1.05, seed: 3 },
  { angle: 1.12, from: 1474, near: 52, wide: 19, deep: 5.4, speed: 14, heat: 0.94, seed: 4 },
  { angle: 3.52, from: 1530, near: 57, wide: 14, deep: 4.4, speed: 15, heat: 0.96, seed: 5 },
];

const SHEET = { step: 3.4, across: 14, arrives: 7.5, wall: 6, sway: 1.8, lump: 1.1 } as const;

export const fallRadius = ({ from, near }: Fall, at: number): number => lerp(near, ROOMS.magma.wide + SHEET.wall, Math.exp(-Math.max(0, at - from) / SHEET.arrives));

export function* fallGeometry(path: RealmTools['path'], falls: readonly Fall[]): Generator<void, THREE.BufferGeometry> {
  const places: number[] = [], normals: number[] = [], uvs: number[] = [], kinds: number[] = [], index: number[] = [], basis = freshBasis(), spot = new THREE.Vector3(), { step, across, sway, lump } = SHEET;
  for (const fall of falls) {
    const rows = Math.ceil((LAKE - fall.from) / step), first = places.length / 3, wide = fall.wide, c = Math.cos(fall.angle), s = Math.sin(fall.angle);
    for (let row = 0; row <= rows; row++) {
      const at = lerp(fall.from - 2, LAKE + 1, row / rows), radius = fallRadius(fall, at), slope = (fallRadius(fall, at + 0.5) - fallRadius(fall, at - 0.5)), spread = 1 + 0.35 * smoothstep(LAKE - 26, LAKE, at), narrow = lerp(0.55, 1, smoothstep(fall.from, fall.from + 16, at));
      basisAt(path, at, 'down', basis);
      for (let i = 0; i <= across; i++) {
        const share = i / across * 2 - 1, arch = Math.sqrt(Math.max(0, 1 - share * share)), lumped = (lumps(share * 2.2 + fall.seed * 9, at * 0.09, fall.seed) - 0.5) * lump * Math.min(1, wide / 6);
        const side = share * wide * 0.5 * spread * narrow + (lumps(at * 0.045, fall.seed, 3) - 0.5) * sway * Math.min(1, wide / 5), depth = radius - arch * fall.deep - lumped, x = c * depth - s * side, y = s * depth + c * side;
        besidePath(basis, x, y, 0, spot);
        places.push(spot.x, spot.y, spot.z);
        const lean = share * 0.95, inX = -c * Math.cos(lean) - s * Math.sin(lean), inY = -s * Math.cos(lean) + c * Math.sin(lean), rise = clamp(-slope, -1.6, 1.6), size = Math.hypot(1, rise);
        spot.set(0, 0, 0).addScaledVector(basis.left, inX / size).addScaledVector(basis.up, inY / size).addScaledVector(basis.forward, -rise / size);
        normals.push(spot.x, spot.y, spot.z);
        uvs.push(share, at);
        kinds.push(wide * 0.5, fall.speed, fall.seed, fall.heat);
        if (row === rows || i === across) continue;
        const a = first + row * (across + 1) + i, b = a + 1, d = a + across + 1, e = d + 1;
        index.push(a, d, b, b, d, e);
      }
    }
    yield;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aFall', new THREE.Float32BufferAttribute(kinds, 4));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

export function poolGeometry(wide: number, rings: number, around: number): THREE.BufferGeometry {
  const places: number[] = [], normals: number[] = [], uvs: number[] = [], index: number[] = [];
  for (let ring = 0; ring <= rings; ring++) {
    const reach = wide * (ring / rings) ** 1.3;
    for (let i = 0; i <= around; i++) {
      const angle = i / around * Math.PI * 2, x = Math.cos(angle) * reach, y = Math.sin(angle) * reach;
      places.push(x, y, 0);
      normals.push(0, 0, -1);
      uvs.push(x, y);
      if (ring === rings || i === around) continue;
      const a = ring * (around + 1) + i, b = a + 1, c = a + around + 1, d = c + 1;
      index.push(a, b, c, b, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

const { crust } = MELT;

export const MELT_GLSL = `uniform sampler2D tLava;
vec3 meltRead(vec2 at, vec2 dx, vec2 dy, vec2 flow, float seed){
  float run = uVoyageTime * ${n(MELT.phase)} + seed, a = fract(run), b = fract(run + 0.5);
  vec3 first = textureGrad(tLava, at - flow * (a - 0.5) + floor(run) * vec2(0.37, 0.71), dx, dy).rgb;
  vec3 second = textureGrad(tLava, at - flow * (b - 0.5) + floor(run + 0.5) * vec2(0.53, 0.19) + 0.5, dx, dy).rgb;
  return mix(first, second, abs(a * 2.0 - 1.0));
}
vec3 crustTone(vec3 seen){ return mix(${v(crust.colour)}, ${v(crust.pale)}, seen.r * seen.b); }`;

const poolRead = (tile: number): string => `poolX / ${n(tile)}, poolY / ${n(tile)}`;
const { broad, fine, fresh, plate, flow, foot } = POOL;

const POOL_COLOUR = `vec3 swirl = texture2D(tGrain, vMelt * ${n(flow.scale)} + uVoyageTime * ${n(flow.drift)}).rgb - 0.5;
vec2 drift = swirl.rg * ${n(flow.metres)}, poolAt = vMelt + drift, poolX = dFdx(poolAt), poolY = dFdy(poolAt);
vec3 broad = meltRead(poolAt / ${n(broad.tile)}, ${poolRead(broad.tile)}, drift / ${n(broad.tile)}, 0.0);
vec3 fine = meltRead(poolAt.yx / ${n(fine.tile)} + 0.31, ${poolRead(fine.tile).replaceAll(' /', '.yx /')}, drift.yx / ${n(fine.tile)}, 0.37);
float fresh = smoothstep(${n(fresh.from)}, ${n(fresh.to)}, texture2D(tGrain, vMelt * ${n(fresh.scale)} + 0.2 - uVoyageTime * 0.003).r);
for (int i = 0; i < ${FALLS.length}; i++) fresh = max(fresh, 1.0 - smoothstep(0.0, ${n(foot.reach)}, length(vMelt - uFoot[i].xy) - uFoot[i].z));
float seam = 1.0 - smoothstep(${n(broad.seam[0])}, ${n(broad.seam[1])} + fresh * ${n(broad.seam[2])}, broad.g), inner = 1.0 - smoothstep(0.0, ${n(broad.core[0])} + fresh * ${n(broad.core[1])}, broad.g);
float thin = 1.0 - smoothstep(${n(fine.seam[0])}, ${n(fine.seam[1])} + fresh * ${n(fine.seam[2])}, fine.g), halo = 1.0 - smoothstep(${n(broad.halo[0])}, ${n(broad.halo[1])} + fresh * ${n(broad.halo[2])}, broad.g);
float melted = max(seam * mix(${broad.heat.map(n).join(', ')}, fresh) + inner * ${n(broad.core[2])}, thin * mix(${fine.heat.map(n).join(', ')}, fresh));
melted = max(max(melted, halo * ${n(broad.halo[3])}), (${n(plate.least)} + ${n(plate.uneven)} * broad.b * fine.r) * mix(${plate.stale.map(n).join(', ')}, fresh));
diffuseColor.rgb = crustTone(fine);`;

const { broad: wideSheet, fine: thinSheet, bend, ragged } = SHEET_LOOK, tileOf = (tile: readonly [number, number]): string => `vec2(${tile.map((metres) => n(1 / metres)).join(', ')})`;

const FALL_COLOUR = `float middle = 1.0 - vMelt.x * vMelt.x, rush = mix(${n(SHEET_LOOK.rush)}, 1.0, middle) * vFall.y / ${n(MELT.phase)};
vec2 sheetAt = vec2(vMelt.x * vFall.x, vMelt.y);
sheetAt.x += (texture2D(tGrain, vec2((vMelt.y - uVoyageTime * vFall.y) * ${n(bend.scale[0])} + vFall.z * 0.3, sheetAt.x * ${n(bend.scale[1])})).r - 0.5) * ${n(bend.metres)};
vec2 sheetX = dFdx(sheetAt), sheetY = dFdy(sheetAt), tall = ${tileOf(wideSheet.tile)}, small = ${tileOf(thinSheet.tile)};
vec3 broad = meltRead(sheetAt * tall + vFall.z * 0.37, sheetX * tall, sheetY * tall, vec2(0.0, rush) * tall, vFall.z * 0.31);
vec3 fine = meltRead(sheetAt * small + vFall.z * 0.61, sheetX * small, sheetY * small, vec2(0.0, rush) * small, vFall.z * 0.31 + 0.23);
if (1.0 - abs(vMelt.x) - (1.0 - broad.g) * ${n(ragged[0])} - fine.r * ${n(ragged[1])} < 0.0) discard;
float seam = 1.0 - smoothstep(${n(wideSheet.seam[0])}, mix(${n(wideSheet.seam[1])}, ${n(wideSheet.seam[2])}, middle), broad.g), thin = 1.0 - smoothstep(${n(thinSheet.seam[0])}, mix(${n(thinSheet.seam[1])}, ${n(thinSheet.seam[2])}, middle), fine.g), halo = 1.0 - smoothstep(${n(wideSheet.halo[0])}, ${n(wideSheet.halo[1])}, broad.g);
float melted = max(max(max(seam * ${n(wideSheet.heat)}, thin * mix(${thinSheet.heat.map(n).join(', ')}, middle)), halo * ${n(wideSheet.halo[2])}), ${n(SHEET_LOOK.plate[0])} + ${n(SHEET_LOOK.plate[1])} * broad.b * fine.r) * vFall.w;
diffuseColor.rgb = crustTone(fine);`;

const MELT_GLOW = `totalEmissiveRadiance += ember(min(melted, ${n(MELT.most)})) * ${n(MELT.gain)};`;

export interface Lava {
  readonly pool: THREE.MeshStandardMaterial;
  readonly fall: THREE.MeshStandardMaterial;
}

export function lavaMaterials(uniforms: EarthUniforms, lava: THREE.Texture): Lava {
  const make = (key: string, vertexPars: string, vertex: string, extra: string, colour: string, more: Readonly<Record<string, THREE.IUniform>>): THREE.MeshStandardMaterial => litByVoyage(new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, fog: false }), uniforms, {
    key,
    uniforms: { ...uniforms, tLava: { value: lava }, uLamps: uniforms.uRockLamps, ...more },
    vertexPars, vertex,
    fragmentPars: `${extra}\n${COMMON_GLSL}\n${MELT_GLSL}`,
    colour,
    rough: `roughnessFactor = mix(${n(crust.rough[0])}, ${n(crust.rough[1])}, fine.r);`,
    normal: `normal = normalize(normal + (viewMatrix * vec4((fine.r - 0.5) * ${n(crust.bend)} * vec3(0.4, 0.0, 0.6), 0.0)).xyz * (1.0 - melted));`,
    glow: MELT_GLOW,
    last: THROUGH_AIR,
  });
  const feet = FALLS.map((fall) => new THREE.Vector4(Math.cos(fall.angle) * fall.near, Math.sin(fall.angle) * fall.near, fall.wide * 0.3, fall.heat));
  return {
    pool: make('earth-pool', 'varying vec2 vMelt;', 'vMelt = uv;', `varying vec2 vMelt;\nuniform vec4 uFoot[${FALLS.length}];`, POOL_COLOUR, { uFoot: { value: feet } }),
    fall: make('earth-fall', 'attribute vec4 aFall;\nvarying vec2 vMelt;\nvarying vec4 vFall;', 'vMelt = uv;\nvFall = aFall;', 'varying vec2 vMelt;\nvarying vec4 vFall;', FALL_COLOUR, {}),
  };
}
