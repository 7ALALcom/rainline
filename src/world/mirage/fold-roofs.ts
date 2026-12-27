import * as THREE from 'three';
import { seededRandom } from '../random.ts';
import { GARDENS, PIECE, type PieceKind } from './fold-garden-plan.ts';

type Triple = readonly [number, number, number];

export const ROOFS = {
  seed: 7741,
  lowest: 5,
  level: 0.985,
  leans: 0.55,
  step: 0.5,
  within: 0.12,
  apart: 0.35,
  lift: 0.03,
  sky: { size: [0.86, 0.12, 1.2], count: [1, 3], lit: 0.45 },
  sun: { sizes: [[2.05, 0.09, 1.66], [3.1, 0.09, 1.66], [2.05, 0.09, 3.3]], share: 0.42 },
  stack: { size: [0.56, 1.25, 0.56], cap: [0.78, 0.1, 0.78], sunk: 0.45, count: [1, 2], colours: [[0.4, 0.3, 0.22], [0.44, 0.39, 0.32], [0.3, 0.17, 0.11]] },
  pipe: { size: [0.16, 0.75, 0.16], count: [1, 2] },
  deck: { size: [3.3, 0.07, 3.3], posts: 2.25, post: 0.11, beam: [3.4, 0.09, 0.09], slats: 7 },
  cooler: { size: [0.95, 0.78, 0.42], count: [1, 3] },
  tank: [1.15, 1.05, 1.15],
  box: { size: [1.9, 0.5, 0.5], leaf: 0.62 },
  tries: 60,
} as const;

export interface RoofPiece {
  readonly at: THREE.Matrix4;
  readonly colour: Triple;
  readonly kind: PieceKind;
  readonly glow: number;
  readonly leaf: boolean;
}

interface Slope {
  readonly corners: readonly number[];
  readonly normal: THREE.Vector3;
  readonly height: number;
}

export interface RoofHit {
  readonly y: number;
  readonly normal: THREE.Vector3;
}

export function roofOf(geometry: THREE.BufferGeometry, scale: Triple): (x: number, z: number) => RoofHit | null {
  const position = geometry.getAttribute('position'), index = geometry.getIndex(), size = new THREE.Vector3(...scale), slopes: Slope[] = [];
  const corner = (k: number): THREE.Vector3 => new THREE.Vector3().fromBufferAttribute(position, index?.getX(k) ?? k).multiply(size);
  for (let k = 0; k < (index?.count ?? position.count); k += 3) {
    const a = corner(k), b = corner(k + 1), c = corner(k + 2), normal = b.clone().sub(a).cross(c.clone().sub(a)), long = normal.length();
    if (long === 0) continue;
    normal.divideScalar(long);
    if (Math.min(a.y, b.y, c.y) < ROOFS.lowest || normal.y < ROOFS.leans) continue;
    slopes.push({ corners: [a.x, a.z, b.x, b.z, c.x, c.z], normal, height: normal.dot(a) });
  }
  const side = (ax: number, az: number, bx: number, bz: number, x: number, z: number): number => (bx - ax) * (z - az) - (bz - az) * (x - ax);
  return (x, z) => {
    let best: RoofHit | null = null;
    for (const { corners: [ax = 0, az = 0, bx = 0, bz = 0, cx = 0, cz = 0], normal, height } of slopes) {
      const one = side(ax, az, bx, bz, x, z), two = side(bx, bz, cx, cz, x, z), three = side(cx, cz, ax, az, x, z);
      if (Math.min(one, two, three) < 0 && Math.max(one, two, three) > 0) continue;
      const y = (height - normal.x * x - normal.z * z) / normal.y;
      if (!best || y > best.y) best = { y, normal };
    }
    return best;
  };
}

export function lieOn(normal: THREE.Vector3): THREE.Matrix4 {
  const along = new THREE.Vector3(normal.z, 0, -normal.x);
  if (along.lengthSq() < 1e-6) along.set(1, 0, 0);
  along.normalize();
  return new THREE.Matrix4().makeBasis(along, normal, new THREE.Vector3().crossVectors(along, normal));
}

export function dressRoof(roof: (x: number, z: number) => RoofHit | null, half: readonly [number, number], site: number): RoofPiece[] {
  const random = seededRandom(ROOFS.seed + site * 13), { sky, sun, stack, pipe, deck, cooler, tank, box } = ROOFS, pieces: RoofPiece[] = [], taken: (readonly [number, number, number])[] = [];
  const between = ([low, high]: readonly [number, number]): number => low + Math.floor(random() * (high - low + 1));
  const one = <T>(of: readonly T[]): T => of[Math.min(Math.floor(random() * of.length), of.length - 1)] as T;
  const add = (at: THREE.Matrix4, size: Triple, colour: Triple, kind: PieceKind, glow = 0, leaf = false): void => {
    pieces.push({ at: at.clone().scale(new THREE.Vector3(...size)), colour, kind, glow, leaf });
  };
  const find = (wide: number, deep: number, flat: boolean | null): THREE.Matrix4 | null => {
    const room = Math.hypot(wide, deep) / 2;
    for (let i = 0; i < ROOFS.tries; i++) {
      const x = (random() * 2 - 1) * half[0], z = (random() * 2 - 1) * half[1], hit = roof(x, z);
      if (!hit || (flat !== null && hit.normal.y > ROOFS.level !== flat) || taken.some(([ax, az, reach]) => Math.hypot(ax - x, az - z) < reach + room * 0.8 + ROOFS.apart)) continue;
      const lies = lieOn(hit.normal).setPosition(x, hit.y, z), spot = new THREE.Vector3();
      const sits = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1], [0, -1]].every(([u = 0, v = 0]) => {
        spot.set(u * wide / 2, 0, v * deep / 2).applyMatrix4(lies);
        const under = roof(spot.x, spot.z);
        return under !== null && Math.abs(under.y - spot.y) < ROOFS.within;
      });
      if (!sits) continue;
      taken.push([x, z, room * 0.8]);
      return lies;
    }
    return null;
  };
  const upright = (lies: THREE.Matrix4, up: number): THREE.Matrix4 => {
    const at = new THREE.Vector3().setFromMatrixPosition(lies);
    return new THREE.Matrix4().makeTranslation(at.x, at.y + up, at.z);
  };
  const on = (lies: THREE.Matrix4, x: number, up: number, z: number): THREE.Matrix4 => lies.clone().multiply(new THREE.Matrix4().makeTranslation(x, up, z));
  const floor = find(deck.size[0], deck.size[2], true);
  if (floor) {
    const wood: Triple = one([[0.3, 0.19, 0.11], [0.36, 0.3, 0.23], [0.22, 0.14, 0.09]]);
    add(on(floor, 0, deck.size[1] / 2, 0), deck.size, wood, PIECE.wood);
    const reach = deck.size[0] / 2 - 0.12;
    for (const u of [-1, 1]) {
      for (const w of [-1, 1]) add(on(floor, u * reach, deck.posts / 2, w * reach), [deck.post, deck.posts, deck.post], wood, PIECE.wood);
      add(on(floor, 0, deck.posts, u * reach), deck.beam, wood, PIECE.wood);
    }
    for (let i = 0; i < deck.slats; i++) add(on(floor, (i / (deck.slats - 1) * 2 - 1) * reach, deck.posts + 0.08, 0), [deck.beam[2], deck.beam[1], deck.beam[0]], wood, PIECE.wood);
    for (const u of [-1, 1]) {
      const planter = find(box.size[0], box.size[2], true);
      if (!planter) continue;
      add(on(planter, 0, box.size[1] / 2, 0), box.size, one(GARDENS.stone), PIECE.planted);
      add(on(planter, u * 0.02, box.size[1] + box.leaf / 2 - 0.08, 0), [box.size[0], box.leaf, box.size[2]], [1, 1, 1], PIECE.planted, 0, true);
    }
    for (let i = between(cooler.count); i > 0; i--) {
      const at = find(cooler.size[0], cooler.size[2], true);
      if (at) add(on(at, 0, cooler.size[1] / 2, 0), cooler.size, [0.5, 0.5, 0.48], PIECE.metal);
    }
    const water = random() < 0.6 ? find(tank[0], tank[2], true) : null;
    if (water) add(on(water, 0, tank[1] / 2 + 0.1, 0), tank, one([[0.55, 0.55, 0.53], [0.34, 0.36, 0.37]]), PIECE.metal);
  }
  if (random() < sun.share) {
    const size = one(sun.sizes), at = find(size[0], size[2], null);
    if (at) add(on(at, 0, size[1] / 2 + ROOFS.lift, 0), size, [0.012, 0.018, 0.034], PIECE.cells);
  }
  for (let i = between(sky.count); i > 0; i--) {
    const at = find(sky.size[0], sky.size[2], null);
    if (at) add(on(at, 0, sky.size[1] / 2 + ROOFS.lift - 0.04, 0), sky.size, [0.03, 0.032, 0.036], PIECE.glass, random() < sky.lit ? 0.35 + 0.65 * random() : 0);
  }
  for (let i = between(stack.count); i > 0; i--) {
    const at = find(stack.size[0], stack.size[2], null), colour = one(stack.colours);
    if (!at) continue;
    const high = stack.size[1] * (0.8 + 0.5 * random());
    add(upright(at, high / 2 - stack.sunk), [stack.size[0], high, stack.size[2]], colour, PIECE.stone);
    add(upright(at, high - stack.sunk + stack.cap[1] / 2), stack.cap, [colour[0] * 0.8, colour[1] * 0.78, colour[2] * 0.76], PIECE.stone);
  }
  for (let i = between(pipe.count); i > 0; i--) {
    const at = find(pipe.size[0], pipe.size[2], null);
    if (at) add(upright(at, pipe.size[1] / 2 - 0.1), pipe.size, [0.3, 0.3, 0.29], PIECE.metal);
  }
  return pieces;
}
