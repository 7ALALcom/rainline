import * as THREE from 'three';
import { glslVector as vector } from '../mirage/glsl.ts';
import { gradientNoise } from '../mirage/field-noise.ts';
import { between, seededRandom } from '../random.ts';
import { ARCH } from './sea-arch.ts';
import { BED, freshSpot, roomAt, type SeaBed } from './sea-bed.ts';
import { drawBall, drawTube, freshPen, penGeometry, type Pen } from './sea-pen.ts';
import { grownFinish, type SkinPictures } from './sea-skin.ts';
import { planHouses, standOn } from './sea-town.ts';
import type { Sea } from './sea-water.ts';

export const STREET = {
  seed: 9013,
  posts: { from: 104, to: 440, every: 15.5, chunk: 84, beside: 2.1, high: 7.1, arm: 1.12, lean: [0.12, 0.52], falls: 0.1, sunk: 0.8, sway: 0.5, apart: 9 },
  lantern: { low: 0.2, wide: 0.35, tall: 0.74, cap: 0.36, glass: [0.33, 0.4, 0.34] },
  rails: [[96, 156, 1], [150, 199, -1], [214, 250, 1], [281, 338, -1], [318, 362, 1], [374, 440, -1], [382, 436, 1]],
  rail: { beside: 0.55, high: 0.72, step: 2, sag: 0.34, tilt: 0.85, zinc: [0.3, 0.31, 0.285], metres: 17, profile: [[0, 0.21], [0.075, 0.135], [0.075, 0.075], [0, 0], [0.075, -0.075], [0.075, -0.135], [0, -0.21]], post: 0.08 },
  rust: { colour: [0.2, 0.082, 0.035], dark: [0.07, 0.05, 0.04] },
  boulders: { kinds: 3, chunk: 56, great: 0.95, detail: { great: 3, small: 2 }, near: 236, light: 110, size: [0.35, 1.9], flat: 0.62, spread: [0.7, 4.6] },
} as const;

const rusty = (sea: Sea, pictures: SkinPictures, key: string, much: number, options: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial => grownFinish(sea, pictures, {
  key, colour: `
  vec3 share = threeShares(skinFacing, 5.0), worn = mottled(vVoyage / 1.3);
  diffuseColor.rgb = overgrown(mix(${vector(STREET.rail.zinc)} * mix(0.6, 1.1, worn.g), mix(${vector(STREET.rust.dark)}, ${vector(STREET.rust.colour)}, worn.b), smoothstep(0.36, 0.6, worn.r * 0.6 + worn.b * 0.4)), vVoyage, share, ${much});`,
}, options);

export function lampPost(): THREE.BufferGeometry {
  const { posts: { high, arm, sunk }, lantern } = STREET, pen = freshPen(), line = (...points: (readonly [number, number, number])[]): THREE.Vector3[] => points.map((point) => new THREE.Vector3(...point)), neck = high - lantern.tall - 0.72;
  drawTube(pen, { points: line([0, -sunk, 0], [0, 0.5, 0], [0, 0.56, 0], [0, 0.95, 0], [0, 1.02, 0], [0, 1.9, 0], [0, 1.98, 0], [0, 2.08, 0], [0, neck - 0.5, 0], [0, neck - 0.42, 0], [0, neck - 0.3, 0], [0, high - 0.35, 0], [0, high - 0.24, 0], [0, high - 0.1, 0], [0, high + 0.22, 0]), radii: [0.4, 0.39, 0.29, 0.25, 0.19, 0.16, 0.2, 0.13, 0.095, 0.14, 0.09, 0.07, 0.13, 0.1, 0.012], sides: 7, tips: [0, 0] });
  for (const side of [1, -1]) {
    drawTube(pen, { points: Array.from({ length: 7 }, (_, i) => new THREE.Vector3(side * arm * Math.sin(i / 6 * Math.PI / 2), neck - 0.34 + 0.52 * (1 - Math.cos(i / 6 * Math.PI / 2)), 0)), radii: Array.from({ length: 7 }, () => 0.052), sides: 4, tips: [0, 0] });
    drawTube(pen, { points: Array.from({ length: 10 }, (_, i) => new THREE.Vector3(side * (arm * 0.48 + Math.cos(i * 0.72) * (0.26 - i * 0.021)), neck + 0.02 + Math.sin(i * 0.72) * (0.26 - i * 0.021), 0)), radii: Array.from({ length: 10 }, () => 0.028), sides: 3, tips: [0, 0] });
    drawLantern(pen, side * arm, neck + 0.2);
  }
  return penGeometry(pen);
}

function drawLantern(pen: Pen, x: number, y: number): void {
  const { low, wide, tall, cap } = STREET.lantern, at = (high: number): THREE.Vector3 => new THREE.Vector3(x, y + high, 0);
  drawTube(pen, { points: [at(0), at(0.05), at(0.09)], radii: [0.05, 0.2, low + 0.03], sides: 6, tips: [0, 0] });
  drawTube(pen, { points: [at(0.09), at(tall - 0.05)], radii: [low, wide], sides: 6, tips: [1, 1], capped: false });
  drawTube(pen, { points: [at(tall - 0.05), at(tall), at(tall + cap * 0.4), at(tall + cap * 0.86), at(tall + cap), at(tall + cap + 0.16)], radii: [wide + 0.05, wide + 0.07, wide * 0.62, wide * 0.24, 0.09, 0.012], sides: 6, tips: [0, 0] });
  for (let i = 0; i < 6; i++) {
    const turn = i / 6 * Math.PI * 2, c = Math.cos(turn), s = Math.sin(turn);
    drawTube(pen, { points: [new THREE.Vector3(x + c * low, y + 0.07, s * low), new THREE.Vector3(x + c * wide, y + tall - 0.03, s * wide)], radii: [0.024, 0.024], sides: 3, tips: [0, 0], capped: false });
  }
}

export function planPosts(bed: SeaBed): THREE.Matrix4[] {
  const { from, to, every, beside, lean, falls, sway } = STREET.posts, random = seededRandom(STREET.seed), poses: THREE.Matrix4[] = [], tip = new THREE.Matrix4();
  for (let v = from, side = 1; v < to; v += every * between(random, 0.86, 1.16), side = -side) {
    const down = random() < falls, tilt = down ? between(random, 1.32, 1.5) : between(random, lean[0], lean[1]), swing = (random() - 0.5) * sway;
    const across = side * (roomAt(v) + beside) + bed.roadAt(v);
    if (Math.abs(v - ARCH.v) < STREET.posts.apart) continue;
    poses.push(standOn(bed, v, across, 0, new THREE.Matrix4()).multiply(tip.makeRotationAxis(new THREE.Vector3(Math.cos(swing), 0, Math.sin(swing)), -side * tilt)).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2 + swing * 1.6)));
  }
  return poses;
}

export function buildPosts(sea: Sea, bed: SeaBed, pictures: SkinPictures): THREE.Group {
  const group = new THREE.Group(), poses = planPosts(bed), shape = lampPost(), per = Math.round(STREET.posts.chunk / STREET.posts.every), iron = grownFinish(sea, pictures, {
    key: 'post', vertexPars: 'attribute float aTip; varying float vGlass;', vertex: 'vGlass = aTip;', pars: 'varying float vGlass;', colour: `
  vec3 share = threeShares(skinFacing, 5.0), worn = mottled(vVoyage / 1.3);
  vec3 metal = mix(${vector(STREET.rust.dark)}, ${vector(STREET.rust.colour)}, smoothstep(0.3, 0.85, worn.b));
  diffuseColor.rgb = overgrown(mix(metal, ${vector(STREET.lantern.glass)} * mix(0.5, 1.2, worn.g), vGlass), vVoyage, share, mix(0.36, 0.16, vGlass));
  skinRough = mix(0.9, 0.24, vGlass);`,
  });
  for (let first = 0; first < poses.length; first += per) {
    const own = poses.slice(first, first + per), mesh = new THREE.InstancedMesh(shape, iron, own.length);
    own.forEach((pose, i) => { mesh.setMatrixAt(i, pose); });
    mesh.name = 'Leaning promenade lamps';
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  return group;
}

export function buildRails(sea: Sea, bed: SeaBed, pictures: SkinPictures): THREE.Mesh {
  const { rails, rail } = STREET, noise = gradientNoise(STREET.seed), places: number[] = [], index: number[] = [], spot = freshSpot(), next = freshSpot(), post = freshPen(), random = seededRandom(STREET.seed + 1);
  for (const [from, to, side] of rails) {
    const steps = Math.round((to - from) / rail.step), wide = rail.profile.length, first = places.length / 3;
    for (let i = 0; i <= steps; i++) {
      const v = from + i / steps * (to - from), ends = Math.max(0, 1 - Math.min(i, steps - i) / 2), bent = noise(v / rail.metres, side * 3.3), across = bed.roadAt(v) + side * (BED.road.half + rail.beside + bent * 0.9 + ends * 0.7);
      bed.floor(v, across, spot);
      bed.flat(v + 0.5, across, next);
      const dx = next.x - spot.x, dz = next.z - spot.z, size = Math.hypot(dx, dz) || 1, nx = dz / size * -side, nz = -dx / size * -side, high = spot.y + rail.high - rail.sag * Math.max(0, bent) * 1.7 - ends * 0.75, tilt = rail.tilt + bent * 0.9 + ends * 0.5;
      for (const [out, up] of rail.profile) {
        const a = out * Math.cos(tilt) - up * Math.sin(tilt), b = out * Math.sin(tilt) + up * Math.cos(tilt);
        places.push(spot.x + nx * a, high + b, spot.z + nz * a);
      }
      if (i % 2 === 0 && random() > 0.14) drawTube(post, { points: [new THREE.Vector3(spot.x - nx * 0.1, spot.y - 0.6, spot.z - nz * 0.1), new THREE.Vector3(spot.x - nx * 0.1 + tilt * nx * 0.2, high + 0.12, spot.z - nz * 0.1 + tilt * nz * 0.2)], radii: [rail.post, rail.post], sides: 5 });
      if (i === steps) continue;
      for (let k = 0; k < wide - 1; k++) {
        const a = first + i * wide + k, b = a + 1, c = a + wide, d = c + 1;
        index.push(a, b, c, b, d, c);
      }
    }
  }
  const base = places.length / 3;
  for (const value of post.places) places.push(value);
  for (const corner of post.index) index.push(base + corner);
  const geometry = penGeometry({ places, index, tips: new Array<number>(places.length / 3).fill(0) }), mesh = new THREE.Mesh(geometry, rusty(sea, pictures, 'rail', 0.3, { side: THREE.DoubleSide }));
  mesh.name = 'Broken guard rail';
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

export function boulder(kind: number, detail: number): THREE.BufferGeometry {
  const pen = freshPen(), broad = gradientNoise(STREET.seed + kind * 7), fine = gradientNoise(STREET.seed + kind * 7 + 3);
  drawBall(pen, detail, ({ x, y, z }) => 1 + 0.42 * broad(x * 1.1 + 3.1 + y, z * 1.1 - y * 0.8) + 0.16 * fine(x * 2.9 + y * 2.1, z * 2.9 + y * 1.3) - 0.24 * Math.abs(broad(x * 2 - z, y * 2 + 7.7)), () => 0, new THREE.Matrix4());
  return penGeometry(pen);
}

export function* buildBoulders(sea: Sea, bed: SeaBed, pictures: SkinPictures): Generator<void, THREE.Group> {
  const { kinds, chunk, great, detail, near, light, size, flat, spread } = STREET.boulders, random = seededRandom(STREET.seed + 5), group = new THREE.Group(), count = sea.light ? light : near, houses = planHouses(sea.light), spot = freshSpot(), turn = new THREE.Quaternion(), heaps = new Map<number, { readonly kind: number; readonly fine: number; readonly poses: THREE.Matrix4[] }>();
  const stone = grownFinish(sea, pictures, { key: 'boulder', colour: `
  vec3 share = threeShares(skinFacing, 4.0);
  vec3 stone = rubbleWall(vVoyage * 0.61 + 3.7, share) * vec3(0.86, 0.84, 0.76);
  diffuseColor.rgb = overgrown(stone, vVoyage, share, 0.6);` });
  const put = (v: number, across: number, big: number): void => {
    const { x, y, z } = bed.floor(v, across, spot), room = roomAt(v), wide = big * between(random, 0.7, 1.3), tall = big * flat * between(random, 0.6, 1.25);
    if (Math.abs(across) < room + 1 && y + tall > spot.y + 2.2) return;
    turn.setFromEuler(new THREE.Euler((random() - 0.5) * 0.7, random() * 7, (random() - 0.5) * 0.7));
    const part = Math.floor(v / chunk), large = big > great ? 1 : 0, heap = heaps.get(part * 2 + large) ?? { kind: (part + large) % kinds, fine: large ? detail.great : detail.small, poses: [] };
    heaps.set(part * 2 + large, heap);
    heap.poses.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y - tall * between(random, 0.05, 0.5), z), turn, new THREE.Vector3(wide, tall, big * between(random, 0.7, 1.3))));
  };
  for (let i = 0; i < count; i++) {
    const house = houses[Math.floor(random() * houses.length)];
    if (house && random() < 0.72) {
      const { v, across, plan } = house, way = random() * Math.PI * 2, out = between(random, spread[0], spread[1]) - 1.2;
      put(v + Math.cos(way) * (plan.wide / 2 + out), across + Math.sin(way) * (plan.deep / 2 + out), between(random, size[0], size[1] * 0.72));
    } else {
      const side = random() < 0.5 ? -1 : 1;
      put(between(random, 60, 442), side * between(random, 7, 62), between(random, size[0], size[1]) * (random() < 0.12 ? 1.8 : 1));
    }
  }
  yield;
  const shapes = new Map<number, THREE.BufferGeometry>();
  for (const { kind, fine, poses } of heaps.values()) {
    const shape = shapes.get(kind * 8 + fine) ?? boulder(kind, fine), mesh = new THREE.InstancedMesh(shape, stone, poses.length);
    shapes.set(kind * 8 + fine, shape);
    poses.forEach((pose, i) => { mesh.setMatrixAt(i, pose); });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    mesh.name = 'Boulders';
    group.add(mesh);
    yield;
  }
  return group;
}
