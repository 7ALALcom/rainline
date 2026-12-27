import { mod } from '../../../sim/math.ts';
import { locate, type Track } from '../../../sim/track.ts';
import { HOUSE_ROW, PLANT_ROW, type Dress } from './dress.ts';
import { TOWN_PAINT } from './town-paint.ts';
import type { OwnPaint, PaintedDress } from './town.ts';
import { along, facingAt, KIT_FORMS, quayAt, spotAt, terraceAt, VILLAGE, villageHouses, type VillageHouse } from './village-plan.ts';

export const VILLAGE_DRESS = {
  seeds: { first: 0.137, step: 0.6180339887 },
  green: { sunk: 0.12, turn: 2.4, lean: 0.03, seed: 0.37, climber: { kind: 'bougain', variant: 'b', sunk: 0.1, off: 0.35 } },
  cleared: 0.2,
  site: [1755, 2070],
  room: { side: 0.6, front: 2.8 },
} as const;

const houseWide = Object.keys(HOUSE_ROW).length, plantWide = Object.keys(PLANT_ROW).length;

export const inBuilt = (station: number, lateral: number): boolean => station > VILLAGE.from && station < VILLAGE.terrace.until && lateral < along(VILLAGE.terrace.back, station) - VILLAGE_DRESS.cleared && lateral > VILLAGE.waters.outer;

export function underHouse(houses: readonly VillageHouse[]): (x: number, z: number) => boolean {
  const { side, front } = VILLAGE_DRESS.room, rooms = houses.filter(({ row }) => row === 'climb' || row === 'above');
  return (x, z) => rooms.some(({ kind, yaw, row, ...at }) => {
    const form = KIT_FORMS[kind], dx = x - at.x, dz = z - at.z, across = dx * Math.cos(yaw) - dz * Math.sin(yaw), deep = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    return form !== undefined && across > -form.left - side && across < form.right + side && deep > -form.back - side && deep < form.front + (row === 'climb' ? front : side);
  });
}

const seedAt = (i: number): number => (VILLAGE_DRESS.seeds.first + i * VILLAGE_DRESS.seeds.step) % 1;

export function villageRows(track: Track, paints: number): Float32Array {
  return Float32Array.from(villageHouses(track).flatMap(({ kind, x, y, z, yaw }, i) => {
    const row = new Array<number>(houseWide).fill(0);
    row[HOUSE_ROW.piece] = kind;
    row[HOUSE_ROW.x] = x;
    row[HOUSE_ROW.y] = y;
    row[HOUSE_ROW.z] = z;
    row[HOUSE_ROW.yaw] = yaw;
    row[HOUSE_ROW.paint] = i % Math.max(1, paints);
    row[HOUSE_ROW.seed] = seedAt(i);
    return row;
  }));
}

export const villagePaint = (track: Track): OwnPaint[] => villageHouses(track).map(({ wash, hue, ground, y }) => ({ wash: Math.max(0, TOWN_PAINT.washes.findIndex(({ name }) => name === wash)), hue, sunk: ground - y }));

export function villageGreen(track: Track, names: readonly string[]): Float32Array {
  const { sunk, turn, lean, seed, climber } = VILLAGE_DRESS.green, piecesOf = (kind: string, variant = ''): number[] => names.flatMap((name, piece) => (name.startsWith(`${kind}-${variant}`) ? [piece] : []));
  const grow = (pieces: readonly number[], i: number, station: number, lateral: number, y: number, yaw: number, scale: number): number[] => {
    const piece = pieces[i % Math.max(1, pieces.length)], [x, z] = spotAt(track, station, lateral), row = new Array<number>(plantWide).fill(0);
    if (piece === undefined) return [];
    row[PLANT_ROW.piece] = piece;
    row[PLANT_ROW.x] = x;
    row[PLANT_ROW.y] = y;
    row[PLANT_ROW.z] = z;
    row[PLANT_ROW.yaw] = yaw;
    row[PLANT_ROW.lean] = Math.sin(i * turn) * lean;
    row[PLANT_ROW.scale] = scale;
    row[PLANT_ROW.station] = station;
    row[PLANT_ROW.seed] = i * seed % 1;
    return row;
  };
  const ground = (station: number, lateral: number): number => (lateral < along(VILLAGE.terrace.front, station) ? quayAt(station) : terraceAt(station));
  return Float32Array.from([
    ...VILLAGE.trees.flatMap(([kind, station, lateral, scale], i) => grow(piecesOf(kind), i, station, lateral, ground(station, lateral) - sunk, i * turn, scale)),
    ...VILLAGE.climbers.flatMap(([station, lateral, scale], i) => {
      const [dx, dz] = facingAt(track, station, 0);
      return grow(piecesOf(climber.kind, climber.variant), i, station, lateral - climber.off, quayAt(station) - climber.sunk, Math.atan2(dx, dz), scale);
    }),
    ...VILLAGE.slope.flatMap(([kind, station, lateral, scale, y], i) => grow(piecesOf(kind), i, station, lateral, y - sunk, i * turn, scale)),
  ]);
}

function onSite({ spacing, length }: Track, station: number): number | null {
  const [from, until] = VILLAGE_DRESS.site, at = mod(station, length);
  return at > from && at < until ? Math.round(at / spacing) : null;
}

export function villageDress(track: Track, dress: Dress): PaintedDress {
  const kept: number[] = [], covered = underHouse(villageHouses(track));
  for (let row = 0; row < dress.plants.length; row += plantWide) {
    const hint = onSite(track, dress.plants[row + PLANT_ROW.station] ?? 0), x = dress.plants[row + PLANT_ROW.x] ?? 0, z = dress.plants[row + PLANT_ROW.z] ?? 0, spot = hint === null ? null : locate(track, x, z, hint);
    if (!spot || !(inBuilt(spot.progress, spot.lateral) || covered(x, z))) kept.push(row);
  }
  const green = villageGreen(track, dress.note.plants), rows = villageRows(track, dress.note.paints.length), plants = new Float32Array(kept.length * plantWide + green.length), houses = new Float32Array(dress.houses.length + rows.length);
  kept.forEach((row, i) => plants.set(dress.plants.subarray(row, row + plantWide), i * plantWide));
  plants.set(green, kept.length * plantWide);
  houses.set(dress.houses);
  houses.set(rows, dress.houses.length);
  return { ...dress, plants, houses, own: villagePaint(track) };
}
