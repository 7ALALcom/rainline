import * as THREE from 'three';
import { lerp, smoothstep } from '../../../sim/math.ts';
import { gradientNoise } from '../mirage/field-noise.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { between, seededRandom } from '../random.ts';
import { freshSpot, type SeaBed } from './sea-bed.ts';
import { underWater, type Sea } from './sea-water.ts';

export const KELP = {
  seed: 5501,
  beds: [{ v: [262, 344], across: [-66, -15.5], count: 59 }, { v: [366, 446], across: [-68, -16], count: 54 }, { v: [292, 436], across: [23, 76], count: 69 }],
  light: 0.45,
  high: [17, 31],
  tufts: { near: { kinds: 2, strands: [4, 5], nodes: 33, steps: 8, leaf: 1.16 }, far: { kinds: 1, strands: [3, 4], nodes: 17, steps: 6, leaf: 1.7 } }, far: 31, chunk: 52,
  spread: 0.05,
  stipe: 0.0021,
  lean: 0.2,
  heading: 0.9,
  blade: { long: [0.042, 0.068], wide: 0.0052, up: [0.25, 0.7], droop: 0.55, fan: 1.25 },
  sway: { reach: 1.5, pace: 0.6, wave: 0.055, flutter: 0.24 },
  colour: { deep: [0.07, 0.06, 0.014], lit: [0.33, 0.235, 0.042], stem: [0.13, 0.1, 0.03] },
  through: 0.95,
} as const;

type Tuft = (typeof KELP)['tufts']['near'] | (typeof KELP)['tufts']['far'];

export function kelpTuft(seed: number, { nodes, steps, strands, leaf }: Tuft): THREE.BufferGeometry {
  const random = seededRandom(seed), places: number[] = [], notes: number[] = [], index: number[] = [], { stipe, blade, spread, lean } = KELP, count = Math.round(between(random, strands[0], strands[1]));
  for (let strand = 0; strand < count; strand++) {
    const tall = strand === 0 ? 1 : between(random, 0.55, 0.96), rootX = (random() - 0.5) * spread * 2, rootZ = (random() - 0.5) * spread * 2, phase = random() * 6, pull = lean * between(random, 0.6, 1.3);
    const bow = (t: number): readonly [number, number] => [rootX * (1 + t) + pull * t * t * tall + 0.012 * Math.sin(t * 8 + phase), rootZ * (1 + t * 2) + 0.02 * Math.sin(t * 5.3 + phase * 1.7)];
    const base = places.length / 3;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, [x, z] = bow(t);
      for (let k = 0; k < 3; k++) {
        const turn = k / 3 * Math.PI * 2, reach = stipe * (1.3 - 0.75 * t);
        places.push(x + Math.cos(turn) * reach, t * tall, z + Math.sin(turn) * reach);
        notes.push(0, 0, 0);
        if (i === steps) continue;
        const a = base + i * 3 + k, b = base + i * 3 + (k + 1) % 3;
        index.push(a, a + 3, b, b, a + 3, b + 3);
      }
    }
    const leaves = Math.round(nodes * tall);
    for (let i = 0; i < leaves; i++) {
      const t = lerp(0.06, 1, ((i + random() * 0.7) / leaves) ** 0.8), [x, z] = bow(t), turn = (random() + random() - 1) * blade.fan * (t > 0.97 ? 0.5 : 1) + (i % 2) * 0.5 - 0.25, long = leaf * between(random, blade.long[0], blade.long[1]) * (0.7 + 0.5 * smoothstep(0.05, 0.7, t)), wide = leaf * blade.wide * between(random, 0.75, 1.3), up = between(random, blade.up[0], blade.up[1]), dx = Math.cos(turn), dz = Math.sin(turn), roll = (random() - 0.5) * 1.6, first = places.length / 3;
      const spine = [[0.04, 0], [0.45, 0.42 * up], [1, up * 0.5 - blade.droop * 0.5]] as const, half = [0.25, 1, 0.06] as const;
      spine.forEach(([s, rise], k) => {
        const reach = s * long, w = wide * (half[k] ?? 0);
        for (const edge of [-1, 1]) {
          places.push(x + dx * reach - dz * w * edge * Math.cos(roll), t * tall + rise * long + w * edge * Math.sin(roll), z + dz * reach + dx * w * edge * Math.cos(roll));
          notes.push(Math.max(s, 0.01), edge, t);
        }
        if (k === spine.length - 1) return;
        const a = first + k * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      });
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(places), 3));
  geometry.setAttribute('aLeaf', new THREE.BufferAttribute(new Float32Array(notes), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

const { sway, colour } = KELP;
const PARS = 'attribute vec3 aLeaf; varying vec3 vLeaf; varying float vStrand;';
const VERTEX = `
  vec3 rootAt = instanceMatrix[3].xyz;
  float stands = length(instanceMatrix[1].xyz), high = position.y, ride = uVoyageTime * ${number(sway.pace)} + dot(rootAt.xz, vec2(${number(sway.wave)}, ${number(sway.wave * 0.7)}));
  vec2 pull = vec2(sin(ride - high * 1.6) + 0.35 * sin(ride * 2.3 + high * 3.0), 0.6 * cos(ride * 0.8 - high * 1.2)) * high * sqrt(max(high, 0.0)) * ${number(sway.reach)} / stands;
  transformed.xz += pull;
  transformed.y -= dot(pull, pull) * 0.35;
  transformed.y += ${number(sway.flutter)} / stands * aLeaf.x * aLeaf.x * sin(uVoyageTime * 1.9 + high * 23.0 + rootAt.x);
  vLeaf = aLeaf;
  vStrand = fract(rootAt.x * 0.37 + rootAt.z * 0.71);`;
const COLOUR = `
  float ribs = 0.8 + 0.2 * sin(vLeaf.x * 46.0 + abs(vLeaf.y) * 5.0), age = 0.65 + 0.6 * vStrand;
  diffuseColor.rgb = vLeaf.x > 0.0 ? mix(${vector(colour.deep)}, ${vector(colour.lit)}, smoothstep(0.0, 0.9, vLeaf.x * 0.3 + vLeaf.z * 0.7)) * ribs * age * mix(0.75, 1.15, abs(vLeaf.y)) : ${vector(colour.stem)};`;
const LAST = `
  gl_FragColor.rgb += diffuseColor.rgb * vec3(1.0, 0.84, 0.32) * directLight.color * (${number(KELP.through)} * RECIPROCAL_PI * max(0.0, -dot(normal, directLight.direction)) * step(0.001, vLeaf.x));`;

export function* buildKelp(sea: Sea, bed: SeaBed): Generator<void, THREE.Group> {
  const group = new THREE.Group(), random = seededRandom(KELP.seed), clumps = gradientNoise(KELP.seed), spot = freshSpot(), turn = new THREE.Quaternion(), place = new THREE.Matrix4(), { near, far } = KELP.tufts, shapes: THREE.BufferGeometry[] = [];
  group.name = 'Kelp forest';
  const material = underWater(new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0, side: THREE.DoubleSide }), sea, { key: 'kelp', vertexPars: PARS, vertex: VERTEX, fragmentPars: 'varying vec3 vLeaf; varying float vStrand;', colour: COLOUR, last: LAST });
  for (let kind = 0; kind < near.kinds + far.kinds; kind++) {
    shapes.push(kelpTuft(KELP.seed + kind * 13, kind < near.kinds ? near : far));
    yield;
  }
  const parts = new Map<number, THREE.Matrix4[]>();
  for (const { v: [from, to], across: [low, high], count } of KELP.beds) {
    const wanted = Math.round(count * (sea.light ? KELP.light : 1));
    for (let tries = 0, stands = 0; stands < wanted && tries < count * 20; tries++) {
      const v = between(random, from, to), nearer = random() ** 1.5, across = Math.abs(low) < Math.abs(high) ? lerp(low, high, nearer) : lerp(high, low, nearer);
      if (clumps(v / 13, across / 13) < -0.12 + 0.2 * random()) continue;
      const { x, y, z } = bed.floor(v, across, spot), tall = between(random, KELP.high[0], KELP.high[1]) * (0.78 + 0.22 * smoothstep(14, 30, Math.abs(across)));
      turn.setFromEuler(new THREE.Euler((random() - 0.5) * 0.12, KELP.heading + (random() - 0.5) * 0.9, (random() - 0.5) * 0.12));
      const kind = Math.abs(across) > KELP.far ? near.kinds : stands % near.kinds, part = Math.floor(v / KELP.chunk) * shapes.length + kind, poses = parts.get(part) ?? [];
      parts.set(part, poses);
      stands++;
      poses.push(place.clone().compose(new THREE.Vector3(x, y - 0.3, z), turn, new THREE.Vector3(tall, tall, tall)));
    }
    yield;
  }
  for (const [part, poses] of parts) {
    const mesh = new THREE.InstancedMesh(shapes[part % shapes.length] ?? new THREE.BufferGeometry(), material, poses.length);
    poses.forEach((pose, k) => { mesh.setMatrixAt(k, pose); });
    mesh.computeBoundingSphere();
    mesh.name = 'Kelp';
    group.add(mesh);
  }
  yield;
  return group;
}
