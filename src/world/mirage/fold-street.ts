import * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import { FOLD, foldAngle, foldSection } from '../../../sim/mirage/fold.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { surfaceMaps } from '../surfaces.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { FOLD_LIGHT_LIT, FOLD_LIGHT_PARS } from './fold-light.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';

export const STREET = {
  tile: 4, depth: 2.2, run: 3, across: 1.6, join: -8.55,
  edge: 5.6, paint: 0.24, dash: 7.5, stop: 7.6, crossing: 4.5,
  kerb: 0.38, stripe: 1.18, gutter: 0.58, rain: 0.68,
  stone: [0.82, 0.8, 0.75], white: [0.76, 0.74, 0.67], yellow: [0.82, 0.52, 0.17],
} as const;

const { tile, depth, run, across, join, edge, paint, dash, stop, crossing, kerb, stripe, gutter, rain, stone, white, yellow } = STREET;
const { streets, lamp, from, to, width } = FOLD;
const VARYING = 'varying vec2 vFoldMetres;\nvarying float vFoldSkirt;';
const MARKS = `
float stripeMask(float x, float wide, float aa) {
  return (1.0 - smoothstep(wide - aa, wide + aa, abs(x))) * min(1.0, wide / aa);
}
float foldRepeat(float x, float span) {
  return abs(fract(x / span + 0.5) - 0.5) * span;
}`;
const PAVING = `
vec2 local = vFoldMetres, aa = max(fwidth(local), vec2(0.005)) * 0.6;
float street = 1.0 - vFoldSkirt;
vec3 streets = abs(vec3(local.x) - ${v(streets)});
float lane = min(streets.x, min(streets.y, streets.z)), block = foldRepeat(local.y, ${n(FOLD.crossing)});
float foldEdge = mix(${n(edge)}, ${n(FOLD.boulevard.edge)}, step(streets.z, lane));
float through = stripeMask(lane, foldEdge, aa.x), side = stripeMask(block, ${n(crossing)}, aa.y);
float asphalt = max(through, side) * street, offset = max(lane - foldEdge, 0.0);
float letter = stripeMask(lane - foldEdge + ${n(gutter)}, ${n(paint / 2)}, aa.x);
float tick = stripeMask(lane, ${n(paint / 2)}, aa.x) * stripeMask(foldRepeat(local.y, ${n(dash)}), 1.8, aa.y);
float stopLine = stripeMask(block - ${n(stop)}, 1.2, aa.y) * stripeMask(foldRepeat(local.x, ${n(stripe)}), 0.3, aa.x) * through;
float trim = stripeMask(offset - ${n(kerb / 2)}, ${n(kerb / 2)}, aa.x) * (1.0 - through) * street;
float branchLine = stripeMask(block, ${n(paint / 2)}, aa.y) * stripeMask(foldRepeat(local.x, ${n(dash)}), 1.8, aa.x) * (1.0 - through);
vec2 stoneUv = local / ${n(tile)};
vec3 stone = texture2D(tFoldStone, stoneUv).rgb * ${v(stone)};
vec3 relief = texture2D(tFoldRelief, stoneUv).xyz * 2.0 - 1.0;
normal = normalize(mix(tbn * relief, normal, asphalt));
roughnessFactor = mix(texture2D(tFoldRough, stoneUv).g, roughnessFactor, asphalt);
diffuseColor.rgb = mix(stone, diffuseColor.rgb, asphalt);
diffuseColor.rgb *= 1.0 - 0.35 * stripeMask(lane - foldEdge, ${n(gutter)}, aa.x) * (1.0 - side) * street;
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(white)}, max(max(tick, letter) * (1.0 - side), max(branchLine, stopLine)) * street);
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(yellow)}, trim * (1.0 - side));
float pool = foldRepeat(local.y - ${n(lamp.step / 2)}, ${n(lamp.step)});
float lampAcross = lane - foldEdge;
float warm = exp(-0.035 * (pool * pool + lampAcross * lampAcross)) * street;
roughnessFactor = max(0.38, roughnessFactor * mix(1.0, ${n(rain)}, asphalt));
totalEmissiveRadiance += diffuseColor.rgb * vec3(0.37, 0.27, 0.17) * warm * (1.0 - uFoldLight * (1.0 - smoothstep(43.0, 48.0, vMirage.y)));`;

export function foldSheet(track: Track) {
  const rows = Math.ceil((to - from) / run), columns = Math.ceil((width - join) / across);
  const geometry = new THREE.BufferGeometry(), uvs: number[] = [], indices: number[] = [], skirt: number[] = [];
  const strip = columns + 1;
  const frames = Array.from({ length: rows + 1 }, (_, i) => {
    const station = lerp(from, to, i / rows);
    return { station, ...frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }) };
  });
  const steps = Array.from({ length: strip }, (_, i) => lerp(join, width, i / columns));
  const edges: number[] = [];
  const quad = (a: number, b: number, c: number, d: number): void => { indices.push(a, b, c, a, c, d); };
  frames.forEach(({ station }, i) => {
    steps.forEach((distance, j) => {
      const k = i * strip + j;
      uvs.push(distance, station - from);
      skirt.push(0);
      if (i < rows && j < columns) quad(k, k + 1, k + 1 + strip, k + strip);
    });
  });
  for (let j = 0; j <= columns; j++) edges.push(j);
  for (let i = 1; i <= rows; i++) edges.push(i * strip + columns);
  for (let j = columns - 1; j >= 0; j--) edges.push(rows * strip + j);
  const first = uvs.length / 2;
  edges.forEach((_, i) => {
    const k = first + i * 2;
    uvs.push(i * across, 0, i * across, -depth);
    skirt.push(1, 1);
    if (i + 1 < edges.length) quad(k, k + 1, k + 3, k + 2);
  });
  const positions = new THREE.BufferAttribute(new Float32Array(uvs.length / 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aSkirt', new THREE.Float32BufferAttribute(skirt, 1));
  geometry.setAttribute('position', positions);
  geometry.setIndex(indices);
  const update = (progress: number): void => {
    frames.forEach(({ x, z, nx, nz, station }, i) => {
      const angle = foldAngle(progress, station);
      steps.forEach((distance, j) => {
        const { lateral, y } = foldSection(distance, angle);
        positions.setXYZ(i * strip + j, x + nx * lateral, y, z + nz * lateral);
      });
    });
    edges.forEach((source, i) => {
      const k = first + i * 2, row = frames[Math.floor(source / strip)];
      if (!row) return;
      const { tilt } = foldSection(steps[source % strip] ?? 0, foldAngle(progress, row.station));
      const back = depth * Math.sin(tilt);
      positions.copyAt(k, positions, source);
      positions.setXYZ(k + 1, positions.getX(k) - row.nx * back, positions.getY(k) - depth * Math.cos(tilt), positions.getZ(k) - row.nz * back);
    });
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
  };
  return { geometry, update };
}

export function buildFoldStreet(track: Track, shared: MirageUniforms) {
  const { geometry, update } = foldSheet(track);
  const maps = surfaceMaps('asphalt', 1 / tile), paving = surfaceMaps('concrete');
  const surface = finish(new THREE.MeshStandardMaterial({ ...maps, roughness: 1 }), shared, 'fold-street', {
    vertex: { declare: `${VARYING}\nattribute float aSkirt;`, body: 'vFoldMetres = uv;\nvFoldSkirt = aSkirt;' },
    declare: `${VARYING}\nuniform sampler2D tFoldStone, tFoldRelief, tFoldRough;\n${MARKS}\n${FOLD_LIGHT_PARS}`,
    uniforms: { tFoldStone: { value: paving.map }, tFoldRelief: { value: paving.normalMap }, tFoldRough: { value: paving.roughnessMap } },
    fragment: PAVING, lit: FOLD_LIGHT_LIT,
  });
  surface.addEventListener('dispose', () => [...Object.values(maps), ...Object.values(paving)].forEach((texture) => texture.dispose()));
  const mesh = new THREE.Mesh(geometry, surface);
  mesh.name = 'fold-street';
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  return { mesh, update };
}
