import { clamp, lerp } from '../math.ts';
import { orbitRate } from './horizon.ts';
import type { CraftParts } from './craft.ts';

export type Key = readonly [at: number, value: number];
export type Keys = readonly [Key, ...Key[]];
export type VoyageKind = 'boat' | 'sub' | 'drill' | 'ship' | 'plane';
export type Realm = 'sea' | 'earth' | 'space' | 'home';

export interface VoyageKit {
  screws: number;
  head: number;
  rockets: number;
  heat: number;
}

export const VOYAGE = { open: true, dives: 1890, lands: 2112, metres: 5200, centre: 2020, past: 80 } as const;

export const MARK = {
  sinks: 22,
  under: 46,
  reef: 130,
  edge: 440,
  shaft: 640,
  bites: 660,
  crystals: [1010, 1230],
  lava: [1400, 1700],
  core: [1860, 2180],
  bursts: 2560,
  clouds: 2760,
  space: 3000,
  falls: 3980,
  plasma: [4060, 4400],
  wings: 4440,
  glides: 4500,
} as const;

export const PACE: Keys = [
  [0, 48], [130, 54], [440, 55], [640, 58], [1010, 62], [1230, 68], [1700, 72], [1860, 80], [2180, 92], [2560, 112], [2640, 126],
  [3000, 132], [3980, 132], [4400, 112], [4700, 88], [5000, 70], [VOYAGE.metres, 57],
];

export const ROOM: Keys = [
  [0, 9], [130, 7.5], [440, 7.5], [620, 3], [1000, 3], [1060, 8], [1190, 8], [1240, 3], [1390, 3], [1430, 7], [1690, 7], [1840, 4], [1860, 4], [1920, 7], [2090, 7], [2180, 4], [2240, 3], [2540, 3],
  [2620, 9], [4440, 9], [5040, 5], [VOYAGE.metres, 4.2],
];

export const VOYAGE_PARTS: Readonly<Record<keyof CraftParts, Keys>> = {
  wheels: [[0, 1], [5096, 1], [5150, 0]],
  tail: [[24, 0], [70, 1], [600, 1], [648, 0], [2600, 0], [2690, 1], [5170, 1], [5262, 0]],
  wings: [[2590, 0], [2680, 1], [5196, 1], [5276, 0]],
  jet: [[2585, 0], [2660, 1], [5180, 1], [5240, 0]],
  hull: [[0, 1], [2575, 1], [2650, 0]],
  deck: [[6, 1], [52, 0]],
};

export const VOYAGE_KIT: Readonly<Record<keyof VoyageKit, Keys>> = {
  screws: [[14, 0], [60, 1], [590, 1], [640, 0]],
  head: [[540, 0], [648, 1], [2566, 1], [2640, 0]],
  rockets: [[2570, 0], [2650, 1], [3950, 1], [4045, 0]],
  heat: [[3990, 0], [4120, 1], [4330, 1], [4450, 0]],
};

export const folds = (keys: Keys): readonly [number, number] => [keys[0][0], (keys[keys.length - 1] ?? keys[0])[0]];

const spanAt = (keys: Keys, at: number): number => {
  let i = 0;
  while (i < keys.length - 2 && at > (keys[i + 1]?.[0] ?? at)) i++;
  return i;
};

export function linearAt(keys: Keys, at: number): number {
  const i = spanAt(keys, at), a = keys[i] ?? keys[0], b = keys[i + 1] ?? a;
  return b[0] > a[0] ? lerp(a[1], b[1], clamp((at - a[0]) / (b[0] - a[0]), 0, 1)) : a[1];
}

const slopeOver = (a: Key, b: Key): number => (b[1] - a[1]) / (b[0] - a[0]);

function slopeAt(keys: Keys, i: number): number {
  const before = keys[i - 1], here = keys[i], after = keys[i + 1];
  if (!before || !here || !after) return 0;
  const into = slopeOver(before, here), out = slopeOver(here, after);
  return into * out <= 0 ? 0 : 2 * into * out / (into + out);
}

export function smoothAt(keys: Keys, at: number): number {
  const i = spanAt(keys, at), a = keys[i] ?? keys[0], b = keys[i + 1];
  if (!b || at <= a[0]) return a[1];
  if (at >= b[0]) return b[1];
  const span = b[0] - a[0], t = (at - a[0]) / span, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a[1] + (t3 - 2 * t2 + t) * span * slopeAt(keys, i) + (3 * t2 - 2 * t3) * b[1] + (t3 - t2) * span * slopeAt(keys, i + 1);
}

export const voyagePace = (v: number): number => smoothAt(PACE, v);
export const voyageRoom = (v: number): number => smoothAt(ROOM, v);

export function voyageKind(v: number): VoyageKind {
  if (v < MARK.sinks) return 'boat';
  if (v < MARK.bites) return 'sub';
  if (v < MARK.bursts) return 'drill';
  return v < MARK.wings ? 'ship' : 'plane';
}

export function realmAt(v: number): Realm {
  if (v < MARK.shaft) return 'sea';
  if (v < MARK.bursts) return 'earth';
  return v < MARK.wings ? 'space' : 'home';
}

export const freshKit = (): VoyageKit => ({ screws: 0, head: 0, rockets: 0, heat: 0 });

const PART_LIST = Object.keys(VOYAGE_PARTS) as (keyof CraftParts)[], KIT_LIST = Object.keys(VOYAGE_KIT) as (keyof VoyageKit)[];

export function voyageParts(v: number, parts: CraftParts, kit: VoyageKit): void {
  for (const part of PART_LIST) parts[part] = clamp(linearAt(VOYAGE_PARTS[part], v), 0, 1);
  for (const part of KIT_LIST) kit[part] = clamp(linearAt(VOYAGE_KIT[part], v), 0, 1);
}

export function clearKit(kit: VoyageKit): void {
  for (const part of KIT_LIST) kit[part] = 0;
}

const HOURS = { step: 10 } as const;
let hours: readonly number[] | null = null;

function hoursTable(): readonly number[] {
  if (hours) return hours;
  const made = [0];
  for (let at = 0; at < VOYAGE.metres; at += HOURS.step) made.push((made[made.length - 1] ?? 0) + HOURS.step / (voyagePace(at + HOURS.step / 2) * orbitRate(at + HOURS.step / 2)));
  return hours = made;
}

export const voyageSeconds = (): number => hoursTable()[hoursTable().length - 1] ?? 0;

export function voyageShare(v: number): number {
  const table = hoursTable(), at = clamp(v / HOURS.step, 0, table.length - 1), i = Math.min(Math.floor(at), table.length - 2);
  return lerp(table[i] ?? 0, table[i + 1] ?? 0, at - i) / voyageSeconds();
}
