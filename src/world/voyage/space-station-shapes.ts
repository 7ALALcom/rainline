import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { between, seededRandom, type Random } from '../random.ts';

export type Finish = 'cloth' | 'plates' | 'foil' | 'dark' | 'white';
type Spot = readonly [number, number, number];

export const STATION = {
  seed: 1998,
  tile: { cloth: 4.2, plates: 4.6, foil: 1.5, dark: 1.5, white: 3 },
  around: { desktop: 56, phone: 24 },
  truss: { across: 40, bay: 4, side: 3.8, high: 5.4, along: -1, strut: 0.075 },
  wings: { at: [21.4, 33.6], from: 3.4, to: 35.5, wide: 4.7, gap: 0.85, pleat: 2.14, fold: 0.05, mast: { bay: 1.3, side: 0.52, strut: 0.035 }, turn: 0.1 },
  radiators: { at: [-10.4, -6.6, 6.6, 10.4], from: 2.6, panels: 5, long: 2.7, wide: 3.1 },
  boxes: 230,
  rails: 190,
} as const;

export interface StationParts {
  readonly solid: ReadonlyMap<Finish, THREE.BufferGeometry>;
  readonly struts: readonly THREE.Matrix4[];
  readonly rails: readonly THREE.Matrix4[];
  readonly boxes: readonly THREE.Matrix4[];
  readonly wings: THREE.BufferGeometry;
  readonly panes: THREE.BufferGeometry;
  readonly lamps: readonly { readonly at: Spot; readonly kind: 'red' | 'green' | 'white'; readonly beat: number }[];
}

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

export function turnedShape(profile: readonly (readonly [along: number, radius: number])[], around: number, tile: number): THREE.BufferGeometry {
  const rows = profile.length, wide = around + 1, places: number[] = [], normals: number[] = [], uvs: number[] = [], index: number[] = [], widest = Math.max(...profile.map(([, radius]) => radius)), turns = Math.max(1, Math.round(widest * Math.PI * 2 / tile));
  let run = 0;
  for (let row = 0; row < rows; row++) {
    const [z, r] = profile[row] ?? [0, 0], [z0, r0] = profile[Math.max(0, row - 1)] ?? [z, r], [z1, r1] = profile[Math.min(rows - 1, row + 1)] ?? [z, r], slope = Math.hypot(z1 - z0, r1 - r0) || 1;
    run += Math.hypot(z - z0, r - r0);
    for (let i = 0; i <= around; i++) {
      const turn = i / around * Math.PI * 2, c = Math.cos(turn), s = Math.sin(turn);
      places.push(c * r, s * r, z);
      normals.push(c * (z1 - z0) / slope, s * (z1 - z0) / slope, -(r1 - r0) / slope);
      uvs.push(i / around * turns, run / tile);
      if (row + 1 < rows && i < around) {
        const a = row * wide + i, b = a + 1, d = a + wide, e = d + 1;
        index.push(a, b, d, b, e, d);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  return geometry;
}

const crisp = (profile: readonly (readonly [number, number])[], lip = 0.02): (readonly [number, number])[] => profile.flatMap(([z, r], i) => {
  const before = profile[i - 1], after = profile[i + 1];
  if (!before || !after) return [[z, r] as const];
  const into = Math.hypot(z - before[0], r - before[1]) || 1, out = Math.hypot(after[0] - z, after[1] - r) || 1;
  return [[z + (before[0] - z) / into * Math.min(lip, into / 3), r + (before[1] - r) / into * Math.min(lip, into / 3)] as const, [z + (after[0] - z) / out * Math.min(lip, out / 3), r + (after[1] - r) / out * Math.min(lip, out / 3)] as const];
});

export function boxShape(wide: number, high: number, deep: number, tile: number, bevel = 0.04): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(wide, high, deep, 1, 1, 1), uv = geometry.getAttribute('uv'), normal = geometry.getAttribute('normal');
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(normal.getX(i)), ny = Math.abs(normal.getY(i)), across = nx > 0.5 ? deep : wide, up = ny > 0.5 ? deep : high;
    uv.setXY(i, uv.getX(i) * across / tile + (wide + bevel) * 0.37, uv.getY(i) * up / tile + deep * 0.21);
  }
  return geometry;
}

export function strutBetween(from: THREE.Vector3, to: THREE.Vector3, thick: number, into = new THREE.Matrix4()): THREE.Matrix4 {
  const way = to.clone().sub(from), long = Math.max(way.length(), 1e-4), turn = new THREE.Quaternion().setFromUnitVectors(Z, way.divideScalar(long));
  return into.compose(from.clone().lerp(to, 0.5), turn, new THREE.Vector3(thick, thick, long));
}

function facing(at: Spot, way: THREE.Vector3): THREE.Matrix4 {
  return new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromUnitVectors(Z, way.clone().normalize()), new THREE.Vector3(1, 1, 1));
}

interface Yard {
  add(finish: Finish, geometry: THREE.BufferGeometry, place?: THREE.Matrix4): void;
  tube(finish: Finish, points: readonly Spot[], radius: number, sides?: number): void;
  readonly around: number;
}

function hull(yard: Yard, finish: Finish, profile: readonly (readonly [number, number])[], place?: THREE.Matrix4): void {
  yard.add(finish, turnedShape(crisp(profile), yard.around, STATION.tile[finish]), place);
}

function ring(yard: Yard, finish: Finish, z: number, radius: number, thick: number, long: number, place?: THREE.Matrix4): void {
  hull(yard, finish, [[z - long / 2, radius - 0.02], [z - long / 2, radius + thick], [z + long / 2, radius + thick], [z + long / 2, radius - 0.02]], place);
}

function modules(yard: Yard): void {
  const swells = (from: number, to: number, r: number, belts: number, puff: number): (readonly [number, number])[] => {
    const points: (readonly [number, number])[] = [];
    for (let i = 0; i <= belts * 6; i++) points.push([from + (to - from) * i / (belts * 6), r + puff * Math.abs(Math.sin(i / 6 * Math.PI))]);
    return points;
  };
  hull(yard, 'white', [[-31.6, 0.2], [-31.4, 0.75], [-28.6, 1.72], [-28.4, 1.78]]);
  hull(yard, 'dark', [[-28.4, 1.8], [-28.25, 1.86], [-28.1, 1.8]]);
  hull(yard, 'plates', [[-28.1, 1.7], [-25.4, 1.7], [-25.2, 1.1]]);
  hull(yard, 'foil', [[-25.2, 0.98], [-24.5, 0.98], [-24.2, 1.32], [-23.7, 1.32]]);
  hull(yard, 'plates', [[-23.7, 1.35], [-22.5, 2.16], [-22.2, 2.2]]);
  yard.add('cloth', turnedShape([[-22.2, 2.2], [-19.6, 2.24], [-17, 2.24], [-14.4, 2.2]], yard.around, STATION.tile.cloth));
  hull(yard, 'plates', [[-14.4, 2.2], [-14.1, 2.16], [-13.1, 1.36], [-12.7, 1.36]]);
  for (const z of [-22.2, -18.3, -14.4]) ring(yard, 'white', z, 2.23, 0.05, 0.16);
  hull(yard, 'plates', [[-12.7, 1.4], [-12.2, 2.32], [-7.4, 2.32], [-6.9, 1.4]]);
  for (const z of [-12.1, -9.8, -7.5]) ring(yard, 'dark', z, 2.31, 0.07, 0.1);
  hull(yard, 'cloth', [[-6.9, 1.42], [-6.3, 2.2], [-3.2, 2.26], [0.4, 2.26], [3.6, 2.2], [4.2, 1.42]]);
  for (const z of [-6.2, -1.6, 0.2, 3.5]) ring(yard, 'white', z, 2.24, 0.05, 0.12);
  hull(yard, 'plates', [[4.2, 1.4], [4.7, 2.32], [9.5, 2.32], [10, 1.4]]);
  for (const z of [4.8, 7.1, 9.4]) ring(yard, 'dark', z, 2.31, 0.07, 0.1);
  hull(yard, 'cloth', [[10, 1.42], [10.5, 2.06], [15.4, 2.06], [15.9, 1.62]]);
  hull(yard, 'foil', [[15.9, 1.6], [18.9, 1.6]]);
  hull(yard, 'plates', [[18.9, 1.62], [19.1, 2], [22.2, 2], [22.4, 1.5]]);
  hull(yard, 'dark', [[22.4, 1.46], [22.9, 1.2]]);
  for (const [x, y] of [[0.62, 0.62], [-0.62, 0.62], [0.62, -0.62], [-0.62, -0.62]] as const) {
    hull(yard, 'dark', [[0, 0.16], [0.25, 0.2], [0.55, 0.36], [1.05, 0.52], [1.3, 0.56], [1.28, 0.52], [0.7, 0.34], [0.3, 0.12]], new THREE.Matrix4().makeTranslation(x, y, 22.7));
  }
  const left = facing([-2.2, 0, -9.8], X.clone().negate()), right = facing([2.2, 0, 7.1], X), out = facing([0, 2.2, -9.8], Y), near = facing([0, -2.2, -9.8], Y.clone().negate()), dock = facing([0, -2.2, 7.1], Y.clone().negate()), lab = facing([2.2, 0, -9.8], X);
  hull(yard, 'foil', [[0, 1.3], [0.7, 1.3]], left);
  hull(yard, 'plates', [[0.7, 1.32], [1.5, 2.16], [1.8, 2.2]], left);
  yard.add('cloth', turnedShape([[1.8, 2.2], [5, 2.24], [8.6, 2.2]], yard.around, STATION.tile.cloth), left);
  hull(yard, 'plates', [[8.6, 2.2], [8.9, 2.14], [9.7, 1.1], [10, 1.1], [10.05, 0.1]], left);
  for (const z of [1.8, 5.2, 8.6]) ring(yard, 'white', z, 2.23, 0.05, 0.14, left);
  hull(yard, 'foil', [[0, 1.25], [0.9, 1.25]], right);
  yard.add('cloth', turnedShape([[0.9, 1.3], [1.25, 2.4], ...swells(1.5, 9.1, 3.05, 5, 0.34), [9.4, 2.4], [9.8, 1.2]], yard.around, STATION.tile.cloth), right);
  for (let i = 0; i <= 5; i++) ring(yard, 'white', 1.5 + i * 1.52, 3.06, 0.06, 0.18, right);
  hull(yard, 'dark', [[9.8, 1.2], [10.2, 1.15], [10.25, 0.1]], right);
  hull(yard, 'plates', [[0, 1.2], [0.8, 1.2], [1, 1.75]], out);
  yard.add('cloth', turnedShape([[1, 1.75], [2.6, 1.78], [4.6, 1.75], [5.1, 1.1], [5.15, 0.1]], yard.around, STATION.tile.cloth), out);
  hull(yard, 'plates', [[0, 1.45], [0.5, 1.45], [0.62, 1.62], [0.95, 1.62], [1.02, 1.5]], near);
  hull(yard, 'dark', [[1.02, 1.5], [1.7, 0.86], [1.72, 0.74]], near);
  hull(yard, 'foil', [[0, 1.2], [1.2, 1.2], [1.4, 0.95], [2.2, 0.95], [2.25, 0.6]], dock);
  hull(yard, 'dark', [[2.25, 0.72], [2.45, 0.76], [2.5, 0.5]], dock);
  hull(yard, 'plates', [[0, 1.2], [0.6, 1.2], [0.9, 1.6], [3.4, 1.6], [3.8, 0.9], [3.85, 0.1]], lab);
}

function trussAndWings(yard: Yard, struts: THREE.Matrix4[], light: boolean): THREE.BufferGeometry {
  const { across, bay, side, high, along, strut } = STATION.truss, { wings, radiators } = STATION, half = side / 2, bays = Math.round(across * 2 / bay), corner = (x: number, i: number): THREE.Vector3 => new THREE.Vector3(x, high + (i < 2 ? -half : half), along + (i % 3 === 0 ? -half : half));
  const link = (from: THREE.Vector3, to: THREE.Vector3, thick: number): void => { struts.push(strutBetween(from, to, thick)); };
  for (let i = 0; i <= bays; i++) {
    const x = -across + i * bay;
    for (let c = 0; c < 4; c++) {
      link(corner(x, c), corner(x, (c + 1) % 4), strut);
      if (i === bays) continue;
      link(corner(x, c), corner(x + bay, c), strut * 1.5);
      link(i % 2 === 0 ? corner(x, c) : corner(x + bay, c), i % 2 === 0 ? corner(x + bay, (c + 1) % 4) : corner(x, (c + 1) % 4), strut * 0.8);
    }
  }
  for (const [x, z] of [[-2.6, -2.6], [2.6, -2.6], [-2.6, 0.6], [2.6, 0.6]] as const) link(new THREE.Vector3(x * 0.6, 1.9, z * 0.9), new THREE.Vector3(x, high - half, along + Math.sign(z + 1) * half), strut * 1.7);
  const places: number[] = [], uvs: number[] = [], index: number[] = [], pleats = Math.round((wings.to - wings.from) / wings.pleat) * 2, turn = new THREE.Matrix4(), across3 = new THREE.Matrix4().makeBasis(X, Z.clone().negate(), Y), spot = new THREE.Vector3(), root = new THREE.Vector3();
  for (const x of wings.at.flatMap((at) => [at, -at])) {
    root.set(x, high, along);
    turn.makeRotationY(wings.turn).multiply(across3);
    const placed = (a: number, b: number, z: number): THREE.Vector3 => new THREE.Vector3(a, b, z).applyMatrix4(turn).add(root);
    yard.add('dark', turnedShape(crisp([[-1.3, 0.2], [-1.3, 0.72], [1.3, 0.72], [1.3, 0.2]]), 20, STATION.tile.dark), new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(x, high, along));
    for (const end of [1, -1]) {
      const { bay: step, side: wide, strut: thin } = wings.mast, count = Math.floor((wings.to - wings.from + 2) / (light ? step * 2 : step)), pitch = (wings.to - wings.from + 2) / count, post = (i: number, c: number): THREE.Vector3 => placed(Math.cos(c * Math.PI * 2 / 3) * wide * 0.6, Math.sin(c * Math.PI * 2 / 3) * wide * 0.6 - 0.12, end * (wings.from - 2 + i * pitch));
      for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) {
        link(post(i, c), post(i + 1, c), thin);
        link(post(i, c), post(i + 1, (c + 1) % 3), thin * 0.7);
        link(post(i, c), post(i, (c + 1) % 3), thin * 0.7);
      }
      for (const lies of [1, -1]) {
        const near = lies * wings.gap / 2, far = lies * (wings.gap / 2 + wings.wide), base = places.length / 3;
        for (let i = 0; i <= pleats; i++) {
          const z = end * (wings.from + (wings.to - wings.from) * i / pleats), dip = i % 2 === 0 ? wings.fold : -wings.fold;
          for (let c = 0; c <= 2; c++) {
            const a = near + (far - near) * c / 2;
            spot.set(a, dip - 0.06 * Math.sin(c / 2 * Math.PI), z).applyMatrix4(turn).add(root).toArray(places, places.length);
            uvs.push((a + 20) / 2.4, z / 2.4);
            if (i < pleats && c < 2) {
              const p = base + i * 3 + c, flip = lies * end > 0;
              index.push(p, flip ? p + 3 : p + 1, flip ? p + 1 : p + 3, p + 1, flip ? p + 3 : p + 4, flip ? p + 4 : p + 3);
            }
          }
        }
        for (const z of [wings.from - 0.12, wings.to + 0.12]) yard.add('white', boxShape(wings.wide + 0.1, 0.16, 0.26, STATION.tile.white), new THREE.Matrix4().makeTranslation(...root.toArray()).multiply(turn).multiply(new THREE.Matrix4().makeTranslation((near + far) / 2, 0, end * z)));
        for (const a of [near, far]) link(placed(a, 0, end * wings.from), placed(a, 0, end * wings.to), 0.018);
      }
    }
  }
  for (const x of radiators.at) {
    for (const end of [1, -1]) for (let i = 0; i < radiators.panels; i++) {
      const z = along + end * (radiators.from + (i + 0.5) * (radiators.long + 0.12)), lean = (i % 2 === 0 ? 1 : -1) * 0.07;
      yard.add('white', boxShape(radiators.wide, 0.09, radiators.long, STATION.tile.white), new THREE.Matrix4().makeRotationX(lean).setPosition(x, high - half - 0.35, z));
      for (const s of [-0.32, 0, 0.32]) yard.add('dark', boxShape(0.05, 0.05, radiators.long, STATION.tile.dark), new THREE.Matrix4().makeRotationX(lean).setPosition(x + s * radiators.wide, high - half - 0.42, z));
    }
    yard.add('foil', boxShape(1.6, 0.9, 2.9, STATION.tile.foil), new THREE.Matrix4().makeTranslation(x, high - half - 0.2, along));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function arm(yard: Yard): void {
  const joints: readonly Spot[] = [[6.5, 3.1, -3.4], [6.5, 1.2, -3.6], [5.2, -4.6, -8.2], [2.4, -7.6, -15.2], [2.2, -8.6, -15.9]];
  yard.tube('white', [joints[1] ?? [0, 0, 0], joints[2] ?? [0, 0, 0]], 0.2, 14);
  yard.tube('white', [joints[2] ?? [0, 0, 0], joints[3] ?? [0, 0, 0]], 0.18, 14);
  yard.tube('dark', [joints[0] ?? [0, 0, 0], joints[1] ?? [0, 0, 0]], 0.26, 14);
  yard.tube('dark', [joints[3] ?? [0, 0, 0], joints[4] ?? [0, 0, 0]], 0.17, 14);
  for (const at of joints.slice(1, 4)) {
    for (const way of [X, new THREE.Vector3(0.3, 0.5, 0.8)]) yard.add('dark', turnedShape(crisp([[-0.42, 0.1], [-0.42, 0.29], [0.42, 0.29], [0.42, 0.1]]), 18, STATION.tile.dark), facing(at, way));
  }
  yard.add('foil', boxShape(1.5, 1.1, 2.1, STATION.tile.foil), new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.3, 0.5, 0.1)).setPosition(2.2, -9.4, -16.4));
  yard.add('plates', boxShape(1.62, 0.2, 2.2, STATION.tile.plates), new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.3, 0.5, 0.1)).setPosition(2.3, -8.8, -16.2));
}

function dishes(yard: Yard): void {
  for (const [at, way, size] of [[[-3.1, 8.6, -1.8], [-0.4, 0.7, -0.6], 1.15], [[13.4, 2.3, -3.4], [0.2, -0.85, -0.5], 0.8], [[0.9, 2.9, 13.2], [0.5, 0.8, 0.2], 0.62]] as const) {
    const bowl = Array.from({ length: 9 }, (_, i): readonly [number, number] => [(i / 8) ** 2 * size * 0.36, 0.03 + i / 8 * size]), place = facing(at, new THREE.Vector3(...way));
    yard.add('white', turnedShape([...[...bowl].reverse().map(([z, r]): readonly [number, number] => [z - 0.03, r]), ...bowl], 28, STATION.tile.white), place);
    yard.add('dark', turnedShape(crisp([[size * 0.1, 0.03], [size * 0.62, 0.03], [size * 0.62, 0.1], [size * 0.78, 0.07]]), 8, STATION.tile.dark), place);
    yard.add('dark', turnedShape(crisp([[-size * 0.9, 0.06], [-size * 0.2, 0.06], [-0.05, 0.2]]), 10, STATION.tile.dark), place);
  }
  for (const [x, y, z, w] of [[0, 2.2, -21, 2.6], [1.2, 1.9, 12, 3.2], [-1.3, 1.9, 12.8, 2.4], [0.4, -2.3, -1.2, 1.6], [-36, 5.4, -1, 2.6], [36, 5.4, -1, 2.6]] as const) yard.tube('dark', [[x, y, z], [x * 1.04, y + Math.sign(y) * w * 0.9, z - w * 0.35]], 0.022, 5);
}

function cables(yard: Yard, random: Random): void {
  const { across, high, side, along } = STATION.truss;
  for (let i = 0; i < 6; i++) {
    const y = high - side / 2 + between(random, -0.05, 0.25), z = along + between(random, -1.6, 1.6), points: Spot[] = [];
    for (let k = 0; k <= 36; k++) points.push([-across + k / 36 * across * 2, y + Math.sin(k * 1.9 + i) * 0.07, z + Math.sin(k * 0.8 + i * 2) * 0.16]);
    yard.tube(i % 3 === 0 ? 'white' : i % 3 === 1 ? 'dark' : 'foil', points, 0.03 + random() * 0.03, 5);
  }
  for (let i = 0; i < 9; i++) {
    const turn = between(random, Math.PI * 0.95, Math.PI * 2.05), from = -22 + random() * 8, to = from + between(random, 9, 22), points: Spot[] = [];
    for (let k = 0; k <= 26; k++) {
      const z = from + (to - from) * k / 26, r = 2.42 + 0.05 * Math.sin(k * 2.1 + i);
      points.push([Math.cos(turn + 0.05 * Math.sin(k * 0.9 + i)) * r, Math.sin(turn + 0.05 * Math.sin(k * 0.9 + i)) * r, z]);
    }
    yard.tube(i % 2 === 0 ? 'white' : 'dark', points, 0.022 + random() * 0.022, 5);
  }
}

function onHulls(random: Random): THREE.Matrix4 {
  const pick = random(), place = new THREE.Matrix4(), turn = random() * Math.PI * 2;
  if (pick < 0.62) {
    const z = between(random, -22, 14.8), r = z > 9.9 ? 2.08 : z > -13 && z < -6.9 || z > 4.2 ? 2.34 : 2.26;
    return place.makeRotationZ(turn).multiply(new THREE.Matrix4().makeTranslation(r, 0, z));
  }
  if (pick < 0.82) return facing([-2.2, 0, -9.8], X.clone().negate()).multiply(place.makeRotationZ(turn)).multiply(new THREE.Matrix4().makeTranslation(2.24, 0, between(random, 1.6, 8.8)));
  return facing([0, 2.2, -9.8], Y).multiply(place.makeRotationZ(turn)).multiply(new THREE.Matrix4().makeTranslation(1.8, 0, between(random, 1.1, 4.5)));
}

export function* stationParts(light: boolean): Generator<void, StationParts> {
  const parts = new Map<Finish, THREE.BufferGeometry[]>(), struts: THREE.Matrix4[] = [], random = seededRandom(STATION.seed);
  const yard: Yard = {
    around: light ? STATION.around.phone : STATION.around.desktop,
    add(finish, geometry, place) {
      if (place) geometry.applyMatrix4(place);
      const list = parts.get(finish) ?? [];
      parts.set(finish, list);
      list.push(geometry);
    },
    tube(finish, points, radius, sides = 8) {
      const curve = points.length > 2 ? new THREE.CatmullRomCurve3(points.map((at) => new THREE.Vector3(...at))) : new THREE.LineCurve3(new THREE.Vector3(...(points[0] ?? [0, 0, 0])), new THREE.Vector3(...(points[1] ?? [0, 0, 1]))), geometry = new THREE.TubeGeometry(curve, points.length > 2 ? points.length * 2 : 1, radius, sides, false), uv = geometry.getAttribute('uv'), long = curve.getLength() / STATION.tile[finish];
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i) * long);
      this.add(finish, geometry);
    },
  };
  modules(yard);
  yield;
  const wings = trussAndWings(yard, struts, light);
  yield;
  arm(yard);
  dishes(yard);
  cables(yard, random);
  yield;
  const boxes: THREE.Matrix4[] = [], rails: THREE.Matrix4[] = [], { across, high, side, along } = STATION.truss, size = new THREE.Matrix4(), count = light ? 0.5 : 1;
  for (let i = 0; i < STATION.boxes * count; i++) {
    if (random() < 0.45) boxes.push(new THREE.Matrix4().makeTranslation(between(random, -across, across), high + (random() < 0.7 ? -side / 2 : side / 2) + between(random, -0.3, 0.5), along + between(random, -1.5, 1.5)).multiply(size.makeScale(between(random, 0.4, 1.9), between(random, 0.3, 1.1), between(random, 0.4, 1.6))));
    else boxes.push(onHulls(random).multiply(size.makeScale(between(random, 0.08, 0.32), between(random, 0.12, 0.7), between(random, 0.14, 0.9))));
  }
  for (let i = 0; i < STATION.rails * count; i++) rails.push(onHulls(random).multiply(new THREE.Matrix4().makeRotationX(random() < 0.6 ? 0 : Math.PI / 2)));
  const panes: THREE.BufferGeometry[] = [], cupola = facing([0, -2.2, -9.8], Y.clone().negate());
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3 + 0.08, b = (i + 1) * Math.PI / 3 - 0.08, wide = (z: number, r: number, turn: number): Spot => [Math.cos(turn) * r, Math.sin(turn) * r, z], quad = new THREE.BufferGeometry();
    quad.setAttribute('position', new THREE.Float32BufferAttribute([...wide(1.08, 1.47, a), ...wide(1.08, 1.47, b), ...wide(1.64, 0.95, a), ...wide(1.64, 0.95, b)], 3));
    quad.setIndex([0, 1, 2, 1, 3, 2]);
    quad.computeVertexNormals();
    quad.deleteAttribute('uv');
    panes.push(quad.applyMatrix4(cupola));
  }
  const disc = (radius: number, place: THREE.Matrix4): void => {
    const pane = new THREE.CircleGeometry(radius, 20);
    pane.deleteAttribute('uv');
    panes.push(pane.applyMatrix4(place));
    ring(yard, 'white', 0, radius, 0.09, 0.12, place);
  };
  disc(0.7, cupola.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 1.73)));
  for (const [z, turn] of [[-4.6, -1.25], [-4.6, -1.9], [-2.4, -1.4], [1.6, -1.1], [1.6, -1.75], [-19.8, -1.2], [-16.4, -1.8], [12.4, -1.5]] as const) {
    const r = z > 10 ? 2.075 : 2.275;
    disc(0.24, facing([Math.cos(turn) * r, Math.sin(turn) * r, z], new THREE.Vector3(Math.cos(turn), Math.sin(turn), 0)));
  }
  yield;
  const solid = new Map<Finish, THREE.BufferGeometry>();
  for (const [finish, list] of parts) {
    const merged = mergeGeometries(list.map((each) => (each.index ? each.toNonIndexed() : each)), false);
    if (!merged) throw new Error(`the station's ${finish} parts do not fit together`);
    merged.computeBoundingSphere();
    solid.set(finish, merged);
    for (const each of list) each.dispose();
    yield;
  }
  const glass = mergeGeometries(panes.map((each) => each.toNonIndexed()), false);
  if (!glass) throw new Error('the station has no windows');
  return {
    solid, struts, rails, boxes, wings, panes: glass,
    lamps: [
      { at: [-across - 0.4, high, along], kind: 'red', beat: 0 }, { at: [across + 0.4, high, along], kind: 'green', beat: 0.5 }, { at: [0, 0.4, -31.8], kind: 'white', beat: 0.2 }, { at: [0, high + side / 2 + 0.4, along], kind: 'white', beat: 0.7 },
      { at: [-21.4, high - 36.4, along], kind: 'red', beat: 0.35 }, { at: [21.4, high - 36.4, along], kind: 'green', beat: 0.85 }, { at: [-33.6, high - 36.4, along], kind: 'white', beat: 0.1 }, { at: [33.6, high - 36.4, along], kind: 'white', beat: 0.6 }, { at: [0, -4.9, 7.1], kind: 'red', beat: 0.55 }, { at: [0, 0, 24.4], kind: 'white', beat: 0.45 },
    ],
  };
}
