import type { Triple } from './earth-plan.ts';

export type Plane = readonly [x: number, y: number, z: number, reach: number];

export interface GemHabit {
  readonly tall: number;
  readonly taper: number;
}

export interface GemShape {
  readonly planes: readonly Plane[];
  readonly tall: number;
}

export const HABIT = { sides: 6, tips: 6, lean: 69, uneven: 0.16, twist: 5, tipUneven: 0.42 } as const;
export const PLANES = HABIT.sides + HABIT.tips + 1;
const EDGE = 1e-6, SAME = 1e-4, RADIANS = Math.PI / 180;

const unit = ([x, y, z]: Triple): Triple => {
  const size = Math.hypot(x, y, z) || 1;
  return [x / size, y / size, z / size];
};

export function gemShape(roll: () => number, { tall, taper }: GemHabit): GemShape {
  const { sides, tips, lean, uneven, twist, tipUneven } = HABIT, planes: Plane[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = (i * 360 / sides + (roll() - 0.5) * twist) * RADIANS, [x, y, z] = unit([Math.cos(angle), Math.sin(angle), taper]);
    planes.push([x, y, z, (1 - roll() * uneven) * Math.hypot(x, y)]);
  }
  for (let i = 0; i < tips; i++) {
    const angle = (i * 360 / sides + (roll() - 0.5) * twist) * RADIANS, tilt = (lean + (roll() - 0.5) * 6) * RADIANS, z = Math.cos(tilt);
    planes.push([Math.cos(angle) * Math.sin(tilt), Math.sin(angle) * Math.sin(tilt), z, (tall + (i % 2) * tipUneven * (0.4 + roll())) * z]);
  }
  planes.push([0, 0, -1, 0]);
  return { planes, tall };
}

export interface GemMesh {
  readonly places: number[];
  readonly normals: number[];
}

const dot = (a: readonly number[], b: readonly number[]): number => (a[0] ?? 0) * (b[0] ?? 0) + (a[1] ?? 0) * (b[1] ?? 0) + (a[2] ?? 0) * (b[2] ?? 0);
const cross = (a: Triple, b: Triple): Triple => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function meet(a: Plane, b: Plane, c: Plane): Triple | null {
  const na: Triple = [a[0], a[1], a[2]], nb: Triple = [b[0], b[1], b[2]], nc: Triple = [c[0], c[1], c[2]], bc = cross(nb, nc), whole = dot(na, bc);
  if (Math.abs(whole) < EDGE) return null;
  const ca = cross(nc, na), ab = cross(na, nb), at = (i: 0 | 1 | 2): number => (bc[i] * a[3] + ca[i] * b[3] + ab[i] * c[3]) / whole;
  return [at(0), at(1), at(2)];
}

export function gemMesh(planes: readonly Plane[]): GemMesh {
  const places: number[] = [], normals: number[] = [];
  planes.forEach((plane, i) => {
    const corners: Triple[] = [];
    planes.forEach((b, j) => {
      planes.forEach((c, k) => {
        if (j === i || k <= j || k === i) return;
        const at = meet(plane, b, c);
        if (!at || planes.some((other) => dot(at, other) > other[3] + SAME) || corners.some((corner) => Math.hypot(corner[0] - at[0], corner[1] - at[1], corner[2] - at[2]) < SAME * 10)) return;
        corners.push(at);
      });
    });
    if (corners.length < 3) return;
    const normal: Triple = [plane[0], plane[1], plane[2]], mean = (axis: 0 | 1 | 2): number => corners.reduce((sum, corner) => sum + corner[axis], 0) / corners.length, middle: Triple = [mean(0), mean(1), mean(2)];
    const right = unit(cross(Math.abs(normal[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], normal)), high = cross(normal, right);
    const turnOf = (corner: Triple): number => {
      const away: Triple = [corner[0] - middle[0], corner[1] - middle[1], corner[2] - middle[2]];
      return Math.atan2(dot(away, high), dot(away, right));
    };
    const [first, ...rest] = corners.sort((a, b) => turnOf(a) - turnOf(b));
    rest.forEach((corner, j) => {
      const next = rest[j + 1];
      if (!first || !next) return;
      places.push(...first, ...corner, ...next);
      normals.push(...normal, ...normal, ...normal);
    });
  });
  return { places, normals };
}

const STONE = { reach: [0.5, 0.98], jitter: 0.9, wobble: 0.5 } as const;

export function stonePlanes(roll: () => number, count: number): Plane[] {
  const made: Plane[] = [];
  for (let i = 0; i < count; i++) {
    const rise = 1 - 2 * (i + 0.5) / count, around = i * 2.39996 + roll() * STONE.jitter, wide = Math.sqrt(Math.max(0, 1 - rise * rise));
    const [x, y, z] = unit([Math.cos(around) * wide, Math.sin(around) * wide, rise + (roll() - 0.5) * STONE.wobble]);
    made.push([x, y, z, STONE.reach[0] + roll() * (STONE.reach[1] - STONE.reach[0])]);
  }
  return made;
}
