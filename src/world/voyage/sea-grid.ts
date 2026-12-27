import * as THREE from 'three';
import { freshSpot, type Spot } from './sea-bed.ts';

const PACE = { budget: 3.5 } as const;

export interface Pacer {
  due(): boolean;
  rest(): void;
}

export function createPacer(budget: number = PACE.budget): Pacer {
  let from = performance.now();
  return { due: () => performance.now() - from > budget, rest: () => { from = performance.now(); } };
}

export function* paced<Result>(steps: Generator<void, Result>, pacer: Pacer): Generator<void, Result> {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
    if (!pacer.due()) continue;
    yield;
    pacer.rest();
  }
}

export interface GridPlan {
  readonly rows: number;
  readonly columns: number;
  readonly chunk: number;
  readonly closed?: boolean;
  readonly turned?: boolean;
  put(row: number, column: number, into: Spot): void;
  readonly notes?: Readonly<Record<string, { readonly size: number; put(row: number, column: number, into: Float32Array, at: number): void }>>;
  keeps?(row: number, column: number): boolean;
}

export function* layGrid({ rows, columns, chunk, closed = false, turned = false, put, notes = {}, keeps = () => true }: GridPlan, pacer = createPacer()): Generator<void, THREE.BufferGeometry[]> {
  const wide = columns + 1, count = (rows + 1) * wide, places = new Float32Array(count * 3), normals = new Float32Array(count * 3), spot = freshSpot(), extras = Object.entries(notes).map(([name, { size, put: write }]) => ({ name, size, write, values: new Float32Array(count * size) }));
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      const slot = row * wide + column;
      put(row, closed && column === columns ? 0 : column, spot);
      places[slot * 3] = spot.x;
      places[slot * 3 + 1] = spot.y;
      places[slot * 3 + 2] = spot.z;
      for (const { size, write, values } of extras) write(row, column, values, slot * size);
    }
    if (!pacer.due()) continue;
    yield;
    pacer.rest();
  }
  const at = (row: number, column: number, axis: number): number => places[(row * wide + column) * 3 + axis] ?? 0;
  for (let row = 0; row <= rows; row++) {
    const up = Math.min(rows, row + 1), down = Math.max(0, row - 1);
    for (let column = 0; column <= columns; column++) {
      const right = column < columns ? column + 1 : closed ? 1 : columns, left = column > 0 ? column - 1 : closed ? columns - 1 : 0;
      const ax = at(row, right, 0) - at(row, left, 0), ay = at(row, right, 1) - at(row, left, 1), az = at(row, right, 2) - at(row, left, 2);
      const bx = at(up, column, 0) - at(down, column, 0), by = at(up, column, 1) - at(down, column, 1), bz = at(up, column, 2) - at(down, column, 2);
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, size = (Math.hypot(nx, ny, nz) || 1) * (turned ? -1 : 1);
      normals.set([nx / size, ny / size, nz / size], (row * wide + column) * 3);
    }
    if (!pacer.due()) continue;
    yield;
    pacer.rest();
  }
  const position = new THREE.BufferAttribute(places, 3), normal = new THREE.BufferAttribute(normals, 3), shared = extras.map(({ name, size, values }) => [name, new THREE.BufferAttribute(values, size)] as const), parts: THREE.BufferGeometry[] = [];
  for (let from = 0; from < rows; from += chunk) {
    const index: number[] = [], box = new THREE.Box3(), corner = new THREE.Vector3(), to = Math.min(rows, from + chunk);
    for (let row = from; row < to; row++) for (let column = 0; column < columns; column++) {
      if (!keeps(row, column)) continue;
      const a = row * wide + column, b = a + 1, c = a + wide, d = c + 1;
      if (turned) index.push(a, c, b, b, c, d);
      else index.push(a, b, c, b, d, c);
      for (const slot of [a, b, c, d]) box.expandByPoint(corner.fromBufferAttribute(position, slot));
    }
    if (index.length === 0) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', normal);
    for (const [name, attribute] of shared) geometry.setAttribute(name, attribute);
    geometry.setIndex(new THREE.BufferAttribute(count > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1));
    geometry.boundingBox = box;
    geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    parts.push(geometry);
    if (!pacer.due()) continue;
    yield;
    pacer.rest();
  }
  return parts;
}
