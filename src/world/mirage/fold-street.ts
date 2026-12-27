import * as THREE from 'three';
import { lerp, smoothstep } from '../../../sim/math.ts';
import { FOLD, foldLift } from '../../../sim/mirage/fold.ts';
import { BLOCKS, foldWidth } from '../../../sim/mirage/fold-blocks.ts';
import { foldAt, foldStreetFrame } from '../../../sim/mirage/fold-ride.ts';
import type { Track } from '../../../sim/track.ts';
import { surfaceMaps } from '../surfaces.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { FOLD_LIGHT_LIT, FOLD_LIGHT_PARS } from './fold-light.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';

export const STREET = {
  tile: 4, depth: 2.2, run: 0.9, join: 12.64,
  edge: 3.2, paint: 0.19, dash: 7.5, stop: 5.5, crossing: 3.2,
  kerb: 0.25, stripe: 1.18, gutter: 0.38, rain: 0.68,
  stone: [0.82, 0.8, 0.75], white: [0.76, 0.74, 0.67], yellow: [0.82, 0.52, 0.17],
} as const;

const { tile, depth, run, join, edge, paint, dash, stop, crossing, kerb, stripe, gutter, rain, stone, white, yellow } = STREET;
const { side, middle, lamp, crossings, width } = BLOCKS;
const VARYING = 'varying vec2 vFoldMetres;\nvarying float vFoldSkirt;';
const MARKS = `
float stripeMask(float x, float wide, float aa) {
  return (1.0 - smoothstep(wide - aa, wide + aa, abs(x))) * min(1.0, wide / aa);
}
float foldRepeat(float x, float span) {
  return abs(fract(x / span + 0.5) - 0.5) * span;
}`;
const along = `abs(local.y - ${n(middle)})`;
const PAVING = `
vec2 local = vFoldMetres, aa = max(fwidth(local), vec2(0.005)) * 0.6;
float street = 1.0 - vFoldSkirt, lateral = abs(local.x);
vec3 crossings = abs(vec3(local.y) - ${v(crossings)});
float lane = abs(lateral - ${n(side)}), block = min(crossings.x, min(crossings.y, crossings.z));
float through = stripeMask(lane, ${n(edge)}, aa.x), side = stripeMask(block, ${n(crossing)}, aa.y);
float asphalt = max(through, side) * street;
float letter = stripeMask(lane - ${n(edge - gutter)}, ${n(paint / 2)}, aa.x);
float tick = stripeMask(lane, ${n(paint / 2)}, aa.x) * stripeMask(foldRepeat(local.y, ${n(dash)}), 1.8, aa.y);
float stopLine = stripeMask(block - ${n(stop)}, 1.2, aa.y) * stripeMask(foldRepeat(local.x, ${n(stripe)}), 0.3, aa.x) * through;
float branchLine = stripeMask(block, ${n(paint / 2)}, aa.y) * stripeMask(foldRepeat(local.x, ${n(dash)}), 1.8, aa.x) * (1.0 - through);
float walk = stripeMask(lane - ${n(stop)}, 1.2, aa.x) * stripeMask(foldRepeat(local.y, ${n(stripe)}), 0.3, aa.y) * side;
float trim = stripeMask(lane - ${n(edge + kerb / 2)}, ${n(kerb / 2)}, aa.x) * (1.0 - side);
vec2 stoneUv = local / ${n(tile)};
vec3 stone = texture2D(tFoldStone, stoneUv).rgb * ${v(stone)};
vec3 relief = texture2D(tFoldRelief, stoneUv).xyz * 2.0 - 1.0;
normal = normalize(mix(tbn * relief, normal, asphalt));
roughnessFactor = mix(texture2D(tFoldRough, stoneUv).g, roughnessFactor, asphalt);
diffuseColor.rgb = mix(stone, diffuseColor.rgb, asphalt);
diffuseColor.rgb *= 1.0 - 0.35 * stripeMask(lane - ${n(edge)}, ${n(gutter)}, aa.x) * (1.0 - side);
float markings = max(max(tick, letter) * (1.0 - side), max(branchLine, max(stopLine, walk)));
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(white)}, markings * street);
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(yellow)}, trim * street);
float pool = ${lamp.stones.slice(1).reduce((nearest, at) => `min(${nearest}, abs(${along} - ${n(at)}))`, `abs(${along} - ${n(lamp.stones[0])})`)};
float lampAcross = min(abs(lateral - ${n(lamp.offset - lamp.reach)}), abs(lateral - ${n(lamp.outer + lamp.reach)}));
float warm = exp(-0.075 * (pool * pool + lampAcross * lampAcross)) * street;
roughnessFactor = max(0.38, roughnessFactor * mix(1.0, ${n(rain)}, asphalt));
totalEmissiveRadiance += diffuseColor.rgb * vec3(0.37, 0.27, 0.17) * warm * (1.0 - uFoldLight);`;

const line = [join, lamp.offset, side - edge - kerb, side - edge, side, side + edge, side + edge + kerb, width];
const steps = Math.ceil(2 * middle / run), span = line.length + 6;
const rows = Array.from({ length: steps + 1 }, (_, i) => {
  const length = i * 2 * middle / steps;
  const block = Math.min(...crossings.map((at) => Math.abs(at - length)));
  return { length, station: foldAt(length), high: BLOCKS.walk * smoothstep(crossing, crossing + kerb, block) };
});

export function foldSheet(track: Track) {
  const geometry = new THREE.BufferGeometry(), indices: number[] = [], count = rows.length * span * 2;
  const moving = (size: number) => new THREE.BufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage);
  const positions = moving(3), uvs = moving(2), skirt = new THREE.BufferAttribute(new Uint8Array(count), 1);
  for (let row = 0; row <= steps; row++) for (const sign of [-1, 1]) {
    const start = (row * 2 + (sign > 0 ? 1 : 0)) * span;
    for (let col = 0; col < span; col++) {
      const i = start + col;
      if (col >= line.length) skirt.setX(i, 1);
      if (row === steps || col === line.length - 1 || col >= line.length && (col - line.length) % 2 === 1) continue;
      const next = i + 2 * span;
      if (sign > 0) indices.push(i, next, next + 1, i, next + 1, i + 1);
      else indices.push(i, next + 1, next, i, i + 1, next + 1);
    }
  }
  geometry.setAttribute('uv', uvs).setAttribute('aSkirt', skirt).setAttribute('position', positions).setIndex(indices);
  const update = (progress: number): void => {
    const lift = foldLift(progress);
    rows.forEach(({ station, length, high }, row) => {
      const { point, right, normal } = foldStreetFrame(track, station, 0, progress);
      let k = row * 2 * span;
      const write = (x: number, up: number, u: number): void => {
        positions.setXYZ(k, point.x + x * right.x + up * normal.x, point.y + x * right.y + up * normal.y, point.z + x * right.z + up * normal.z);
        uvs.setXY(k++, u, length);
      };
      for (const sign of [-1, 1]) {
        const until = foldWidth(sign, point.y + lift), inside = sign * join, outside = sign * until;
        for (const distance of line) {
          const x = lerp(join, until, (distance - join) / (width - join));
          write(sign * x, high * smoothstep(edge, edge + kerb, Math.abs(x - side)), sign * x);
        }
        write(outside, high, 0);
        write(outside, -depth, depth + high);
        write(outside, -depth, until);
        write(inside, -depth, join);
        write(inside, -depth, 0);
        write(inside, high, depth + high);
      }
    });
    positions.needsUpdate = uvs.needsUpdate = true;
    geometry.computeVertexNormals();
  };
  update(FOLD.closed);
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
