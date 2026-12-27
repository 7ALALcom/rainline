import * as THREE from 'three';
import type { Random } from '../random.ts';

export interface Pen {
  readonly places: number[];
  readonly tips: number[];
  readonly index: number[];
}

export const freshPen = (): Pen => ({ places: [], tips: [], index: [] });

const side = new THREE.Vector3(), other = new THREE.Vector3(), along = new THREE.Vector3(), spot = new THREE.Vector3();

export interface TubePlan {
  readonly points: readonly THREE.Vector3[];
  readonly radii: readonly number[];
  readonly sides: number;
  readonly tips?: readonly [from: number, to: number];
  readonly capped?: boolean;
  readonly dents?: (turn: number, step: number) => number;
}

export function drawTube({ places, tips, index }: Pen, { points, radii, sides, tips: [low, high] = [0, 1], capped = true, dents = () => 1 }: TubePlan): void {
  const first = places.length / 3, last = points.length - 1;
  side.set(1, 0, 0);
  points.forEach((point, step) => {
    const before = points[Math.max(0, step - 1)] ?? point, after = points[Math.min(last, step + 1)] ?? point;
    along.subVectors(after, before).normalize();
    if (Math.abs(along.dot(side)) > 0.95) side.set(0, 0, 1);
    other.crossVectors(along, side).normalize();
    side.crossVectors(other, along).normalize();
    for (let i = 0; i < sides; i++) {
      const turn = i / sides * Math.PI * 2, reach = (radii[step] ?? 0) * dents(turn, step);
      spot.copy(point).addScaledVector(side, Math.cos(turn) * reach).addScaledVector(other, Math.sin(turn) * reach);
      places.push(spot.x, spot.y, spot.z);
      tips.push(low + (high - low) * step / last);
      if (step === last) continue;
      const a = first + step * sides + i, b = first + step * sides + (i + 1) % sides;
      index.push(a, b, a + sides, b, b + sides, a + sides);
    }
  });
  if (!capped) return;
  const end = points[last], cap = places.length / 3;
  if (!end) return;
  places.push(end.x, end.y, end.z);
  tips.push(high);
  for (let i = 0; i < sides; i++) index.push(first + last * sides + i, first + last * sides + (i + 1) % sides, cap);
}

export function drawBall({ places, tips, index }: Pen, detail: number, shape: (way: THREE.Vector3) => number, tip: (way: THREE.Vector3) => number, move: THREE.Matrix4): void {
  const { ways, faces } = ballOf(detail), first = places.length / 3;
  for (let i = 0; i < ways.length; i += 3) {
    spot.set(ways[i] ?? 0, ways[i + 1] ?? 0, ways[i + 2] ?? 0);
    tips.push(tip(spot));
    spot.multiplyScalar(shape(spot)).applyMatrix4(move);
    places.push(spot.x, spot.y, spot.z);
  }
  for (const corner of faces) index.push(first + corner);
}

interface Ball {
  readonly ways: Float32Array;
  readonly faces: readonly number[];
}

const TALL = (1 + Math.sqrt(5)) / 2;
const CORNERS = [[-1, TALL, 0], [1, TALL, 0], [-1, -TALL, 0], [1, -TALL, 0], [0, -1, TALL], [0, 1, TALL], [0, -1, -TALL], [0, 1, -TALL], [TALL, 0, -1], [TALL, 0, 1], [-TALL, 0, -1], [-TALL, 0, 1]].map(([x, y, z]) => new THREE.Vector3(x, y, z));
const SIDES = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]] as const;
const balls = new Map<number, Ball>();

export function ballOf(detail: number): Ball {
  const held = balls.get(detail);
  if (held) return held;
  const steps = detail + 1, ways: number[] = [], faces: number[] = [], known = new Map<number, number>(), way = new THREE.Vector3();
  for (const side of SIDES) {
    const slotAt = (i: number, j: number): number => {
      const parts = [steps - i - j, i, j].flatMap((weight, k) => (weight > 0 ? [(side[k] ?? 0) * 32 + weight] : [])).sort((a, b) => a - b), key = parts.reduce((sum, part) => sum * 512 + part, 0), found = known.get(key);
      if (found !== undefined) return found;
      way.set(0, 0, 0);
      [steps - i - j, i, j].forEach((weight, k) => { way.addScaledVector(CORNERS[side[k] ?? 0] ?? way, weight); });
      ways.push(...way.normalize().toArray());
      known.set(key, known.size);
      return known.size - 1;
    };
    for (let i = 0; i < steps; i++) for (let j = 0; j < steps - i; j++) {
      faces.push(slotAt(i, j), slotAt(i + 1, j), slotAt(i, j + 1));
      if (i + j < steps - 1) faces.push(slotAt(i + 1, j), slotAt(i + 1, j + 1), slotAt(i, j + 1));
    }
  }
  const ball: Ball = { ways: new Float32Array(ways), faces };
  balls.set(detail, ball);
  return ball;
}

export function penGeometry({ places, tips, index }: Pen): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry(), count = places.length / 3;
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(places), 3));
  geometry.setAttribute('aTip', new THREE.BufferAttribute(new Float32Array(tips), 1));
  geometry.setIndex(new THREE.BufferAttribute(count > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export function bentLine(from: THREE.Vector3, way: THREE.Vector3, length: number, steps: number, bend: number, random: Random, rise = 0): THREE.Vector3[] {
  const points = [from.clone()], going = way.clone().normalize(), stride = length / steps;
  for (let i = 0; i < steps; i++) {
    going.x += (random() - 0.5) * bend;
    going.y += (random() - 0.5) * bend + rise;
    going.z += (random() - 0.5) * bend;
    going.normalize();
    points.push((points[points.length - 1] ?? from).clone().addScaledVector(going, stride));
  }
  return points;
}
