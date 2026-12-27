import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../sim/math.ts';

type Spot = readonly [x: number, y: number, z: number];
type Curve = readonly (readonly [at: number, value: number])[];

const seat = 0.36;

export const CAR_CABIN = {
  glass: { tint: 0.5 },
  seat,
  colour: { leather: 0x1b1d21, panel: 0x121316, cloth: 0x2a2d33, tan: 0x4b3323, trim: 0xe17f35, steel: 0x474b51, lining: 0x16171a },
  shade: { high: [0.34, 0.92], least: 0.3, lining: 0.7 },
  sill: {
    along: [-0.6, -0.45, -0.3, -0.1, 0.1, 0.3, 0.5, 0.7, 0.9, 1.05],
    wide: [0.7, 0.75, 0.77, 0.79, 0.81, 0.83, 0.86, 0.88, 0.88, 0.86],
    high: [0.92, 0.89, 0.86, 0.81, 0.78, 0.76, 0.75, 0.73, 0.78, 0.82],
  },
  header: {
    along: [-0.6, -0.45, -0.3, -0.1, 0.1, 0.3, 0.5],
    wide: [0.67, 0.64, 0.65, 0.66, 0.67, 0.69, 0.71],
    high: [0.98, 1.075, 1.105, 1.105, 1.105, 1.095, 1.065],
  },
  door: { shy: 0.008, lip: 0.045, drop: 0.02, foot: 0.32, taper: 0.07, rows: 4, rest: { size: [0.06, 0.04, 0.46], at: [0.735, 0.65, 0.12] }, strap: { size: [0.014, 0.024, 0.2], at: [0.755, 0.72, 0.06] } },
  roof: { from: -0.5, to: 0.58, half: 0.6, middle: 1.142, falls: 0.052, columns: 6, rows: 4 },
  back: { at: -0.575, half: 0.68, low: 0.32, top: 0.925 },
  floor: { half: 0.72, high: 0.34, from: -0.56, to: 1.1, tunnel: { size: [0.24, 0.24, 0.95], at: [0, 0.46, 0] } },
  dash: {
    face: [[0.36, 0.5], [0.33, 0.62], [0.3, 0.7], [0.3, 0.755]], top: [[0.33, 0.785], [0.42, 0.798], [0.7, 0.8], [1, 0.79], [1.3, 0.765]],
    half: [[0.3, 0.78], [0.7, 0.82], [1, 0.78], [1.3, 0.62]], columns: 12, tan: [0.6, 0.72],
    hood: { radius: 0.15, squash: 0.52, from: 0.2, to: 0.44, sides: 14 }, console: { size: [0.26, 0.34, 0.16], at: [0, 0.6, 0.36] },
    column: { from: [0.75, 0.05], to: [0.7, 0.36], radius: 0.024 }, mirror: { size: [0.21, 0.052, 0.022], at: [0, 1.05, 0.6] },
  },
  bucket: {
    low: 0.42, tall: 0.63, lean: [-0.37, -0.515], thick: 0.036, columns: 10, rows: 12, curve: 3,
    half: [[0, 0.225], [0.35, 0.245], [0.56, 0.255], [0.7, 0.2], [0.8, 0.135], [0.94, 0.125], [1, 0.09]], wing: [[0, 0.11], [0.5, 0.12], [0.68, 0.07], [0.82, 0.05], [1, 0.03]], bolster: 0.62, piping: 0.9,
    cushion: { size: [0.4, 0.13, 0.5], at: [seat, 0.425, -0.15] },
  },
  cage: {
    radius: 0.0205, sides: 8, step: 0.045,
    hoop: [[0.66, 0.34, -0.485], [0.655, 0.8, -0.485], [0.6, 1.02, -0.485], [0.5, 1.085, -0.485], [0.25, 1.1, -0.485]],
    rail: [[0.555, 1.062, -0.485], [0.585, 1.07, -0.2], [0.595, 1.066, 0.2], [0.62, 1.035, 0.5], [0.7, 0.935, 0.78], [0.765, 0.815, 1.02]],
    brace: [[0.6, 0.98, -0.545], [-0.65, 0.42, -0.545]], cross: [[0.65, 0.88, -0.545], [-0.65, 0.88, -0.545]], header: [[0.625, 1.03, 0.51], [0.3, 1.075, 0.55], [-0.3, 1.075, 0.55], [-0.625, 1.03, 0.51]],
  },
} as const;

const { colour, shade, sill, header, door, roof, back, floor, dash, bucket, cage } = CAR_CABIN;

function along(curve: Curve, at: number): number {
  const next = curve.findIndex(([from]) => from >= at), [toAt, to] = curve[next < 0 ? curve.length - 1 : next] ?? [0, 0], [fromAt, from] = curve[Math.max(0, (next < 0 ? curve.length : next) - 1)] ?? [toAt, to];
  return toAt === fromAt ? to : lerp(from, to, clamp((at - fromAt) / (toAt - fromAt), 0, 1));
}

const line = ({ along: places, wide, high }: { readonly along: readonly number[]; readonly wide: readonly number[]; readonly high: readonly number[] }): readonly Spot[] =>
  places.map((z, i) => [wide[i] ?? 0, high[i] ?? 0, z]);

export const SILL = line(sill), HEADER = line(header);

const depthShade = (y: number): number => lerp(shade.least, 1, smoothstep(...shade.high, y));

function tinted(geometry: THREE.BufferGeometry, hue: number, gain = 1): THREE.BufferGeometry {
  const place = geometry.getAttribute('position'), { r, g, b } = new THREE.Color(hue), colours: number[] = [];
  for (let i = 0; i < place.count; i++) {
    const deep = depthShade(place.getY(i)) * gain;
    colours.push(r * deep, g * deep, b * deep);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  return geometry;
}

function sheet(rows: readonly (readonly Spot[])[], hue: (row: number, column: number) => number, gain = 1): THREE.BufferGeometry {
  const wide = rows[0]?.length ?? 0, places: number[] = [], uvs: number[] = [], faces: number[] = [], colours: number[] = [], tint = new THREE.Color();
  rows.forEach((row, i) => row.forEach(([x, y, z], k) => {
    const deep = depthShade(y) * gain;
    tint.set(hue(i, k));
    places.push(x, y, z);
    uvs.push(k / (wide - 1), i / (rows.length - 1));
    colours.push(tint.r * deep, tint.g * deep, tint.b * deep);
    if (i === 0 || k === 0) return;
    const at = i * wide + k;
    faces.push(at - wide - 1, at - 1, at, at - wide - 1, at, at - wide);
  }));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}

const box = ([w, h, d]: Spot, [x, y, z]: Spot, hue: number): THREE.BufferGeometry => tinted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hue);

function tube(spots: readonly Spot[], hue: number, radius: number = cage.radius): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(spots.map((spot) => new THREE.Vector3(...spot)), false, 'centripetal');
  return tinted(new THREE.TubeGeometry(curve, Math.max(2, Math.ceil(curve.getLength() / cage.step)), radius, cage.sides), hue);
}

const facing = (rows: readonly (readonly Spot[])[], side: number): readonly (readonly Spot[])[] => (side > 0 ? rows : rows.map((row) => [...row].reverse()));
const mirrored = (spots: readonly Spot[], side: number): readonly Spot[] => spots.map(([x, y, z]) => [x * side, y, z]);

function doorLining(side: number): THREE.BufferGeometry[] {
  const { shy, lip, drop, foot, taper, rows, rest, strap } = door;
  const shoulder = SILL.map(([x, y, z]): Spot => [side * (x - shy), y - shy, z]);
  const panel = Array.from({ length: rows + 1 }, (_, i) => SILL.map(([x, y, z]): Spot => [side * (x - lip - taper * (i / rows) ** 2), lerp(y - drop, foot, i / rows), z]));
  const placed = ([x, y, z]: Spot): Spot => [side * x, y, z];
  return [sheet(facing([shoulder, ...panel], side), (row) => (row < 2 ? colour.leather : colour.panel)), box(rest.size, placed(rest.at), colour.leather), box(strap.size, placed(strap.at), colour.trim)];
}

function headliner(): THREE.BufferGeometry[] {
  const { from, to, half, middle, falls, columns, rows } = roof, highAt = (x: number): number => middle - falls * (x / half) ** 2;
  const ceiling = Array.from({ length: rows + 1 }, (_, i) => Array.from({ length: columns + 1 }, (_, k): Spot => {
    const x = lerp(half, -half, k / columns);
    return [x, highAt(x), lerp(from, to, i / rows)];
  }));
  const rails = [-1, 1].map((side) => sheet(facing([HEADER.map(([x, y, z]): Spot => [side * (x - door.shy), y - door.shy, z]), HEADER.map(([, y, z]): Spot => [side * half, Math.min(highAt(half), y - door.shy), z])], -side), () => colour.lining, shade.lining));
  return [sheet(ceiling, () => colour.lining, shade.lining), ...rails];
}

function dashboard(): THREE.BufferGeometry[] {
  const { face, top, half, columns, tan, hood, console: stack, column, mirror } = dash;
  const rows = [...face, ...top].map(([z, y]) => Array.from({ length: columns + 1 }, (_, k): Spot => [lerp(-1, 1, k / columns) * along(half, z), y, z]));
  const board = sheet(rows, (row) => {
    const [, y = 0] = [...face, ...top][row] ?? [];
    return row < face.length && y > tan[0] && y < tan[1] ? colour.tan : colour.leather;
  });
  const cover = Array.from({ length: hood.sides + 1 }, (_, i): Spot => {
    const turn = Math.PI * i / hood.sides;
    return [seat + Math.cos(turn) * hood.radius, along(top, hood.to) + Math.sin(turn) * hood.radius * hood.squash, 0];
  });
  const brow = sheet([hood.to, hood.from].map((z) => cover.map(([x, y]): Spot => [x, y, z])), () => colour.leather);
  const under = sheet([hood.from, hood.to].map((z) => cover.map(([x, y]): Spot => [x, y - door.shy, z])), () => colour.panel);
  return [board, brow, under, box(stack.size, stack.at, colour.panel), box(mirror.size, mirror.at, colour.panel), tube([[seat, ...column.from], [seat, ...column.to]], colour.panel, column.radius)];
}

function bucketSeat(): THREE.BufferGeometry[] {
  const { low, tall, lean, thick, columns, rows, curve, half, wing, bolster, piping, cushion } = bucket;
  const shell = (behind: number): readonly (readonly Spot[])[] => Array.from({ length: rows + 1 }, (_, i) => Array.from({ length: columns + 1 }, (_, k): Spot => {
    const v = i / rows, u = lerp(-1, 1, k / columns);
    return [seat + u * along(half, v), low + tall * v, lerp(...lean, v) + Math.abs(u) ** curve * along(wing, v) - behind];
  }));
  const acrossOf = (column: number): number => Math.abs(lerp(-1, 1, column / columns));
  const front = shell(0), rear = shell(thick), rim = [rear, front].map((sides) => [...sides.map((row) => row[0]), ...(sides.at(-1) ?? []).slice(1, -1), ...sides.map((row) => row.at(-1)).reverse()].flatMap((spot) => (spot ? [spot] : [])));
  return [
    sheet(front.map((row) => [...row].reverse()), (_, column) => (acrossOf(column) > piping ? colour.trim : acrossOf(column) > bolster ? colour.leather : colour.cloth)),
    sheet(rear, () => colour.panel),
    sheet(rim, () => colour.leather),
    box(cushion.size, cushion.at, colour.cloth),
  ];
}

function rollCage(): THREE.BufferGeometry[] {
  const { hoop, rail, brace, cross, header: bow } = cage, arch = [...hoop, ...mirrored(hoop, -1).toReversed()];
  return [arch, rail, mirrored(rail, -1), brace, cross, bow].map((spots) => tube(spots, colour.steel));
}

function shell(): THREE.BufferGeometry[] {
  const { half, high, from, to, tunnel } = floor;
  const wall = [[back.top, back.at], [back.low, back.at]].map(([y = 0, z = 0]) => [-back.half, 0, back.half].map((x): Spot => [x, y, z]));
  const ground = [from, to].map((z) => [-half, 0, half].map((x): Spot => [x, high, z]));
  return [sheet(wall, () => colour.panel), sheet(ground, () => colour.panel), box(tunnel.size, tunnel.at, colour.leather)];
}

export const carCabin = () => ({
  doors: [-1, 1].flatMap(doorLining), seat: bucketSeat(), roof: headliner(), dash: dashboard(), cage: rollCage(), shell: shell(),
});
