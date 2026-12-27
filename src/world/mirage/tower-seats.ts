import type { Part } from './parts.ts';
import type { Quad, Solid } from './solid.ts';
import { STYLE_NAMES, STYLES } from './facade-styles.ts';
import type { Raised } from './tower.ts';

export const TOWER_SEATS = {
  storey: { want: [0.9, 0.26], picks: 97.3 },
  upright: 0.5,
  same: 0.01,
  lit: { above: 14, share: 0.4, picks: 21.7 },
} as const;

interface Shell {
  readonly first: number;
  readonly last: number;
  readonly low: number;
  readonly tall: number;
  readonly seed: number;
  readonly style: number;
}

const part = (value: number): number => value - Math.floor(value);

export function shellsOf({ positions, normals, uvs, tags }: Solid, { from, until }: Raised): Shell[] {
  const shells: Shell[] = [], { upright, same } = TOWER_SEATS;
  for (let i = from.walls; i < until.walls; i++) {
    if (Math.abs(normals[i * 3 + 1] ?? 0) > upright) continue;
    const up = uvs[i * 2 + 1] ?? 0, low = (positions[i * 3 + 1] ?? 0) - up, seed = tags[i * 4] ?? 0, before = shells.at(-1);
    if (before && before.seed === seed && Math.abs(before.low - low) < same) shells[shells.length - 1] = { ...before, last: i, tall: Math.max(before.tall, up) };
    else shells.push({ first: i, last: i, low, tall: up, seed, style: tags[i * 4 + 1] ?? 0 });
  }
  return shells;
}

export const freeStoreys = ({ kind, site }: Raised): boolean => kind === 'glass' || kind === 'slant' || kind === 'deco' || kind === 'block' || kind === 'grid' && !site.close;

export function storeyOf({ tall, seed, style }: Pick<Shell, 'tall' | 'seed' | 'style'>): number {
  const { storey } = STYLES[STYLE_NAMES[Math.round(style)] ?? 'stone'], { want, picks } = TOWER_SEATS.storey;
  return tall / Math.max(1, Math.round(tall / (storey * (want[0] + want[1] * part(seed * picks)))));
}

export const litFromLedge = ({ kind, site }: Raised, seed: number): boolean => site.storeys > TOWER_SEATS.lit.above && (kind === 'deco' || kind === 'block' && part(seed * TOWER_SEATS.lit.picks) < TOWER_SEATS.lit.share);

export function seatTowers(raised: readonly Raised[], walls: Solid, seats: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
  for (const tower of raised) {
    const { from, until, site, top } = tower, ground = site.base + site.buried, free = freeStoreys(tower);
    for (let i = from.walls; i < until.walls; i++) seats.set([0, ground, top], i * 3);
    shellsOf(walls, tower).forEach((shell, tier) => {
      const high = free ? storeyOf(shell) : 0, sign = tier > 0 && litFromLedge(tower, shell.seed) ? -1 : 1;
      for (let i = shell.first; i <= shell.last; i++) seats[i * 3] = high * sign;
    });
  }
  return seats;
}

export function seatTrim(raised: readonly Raised[], count: number): Float32Array<ArrayBuffer> {
  const seats = new Float32Array(count * 3);
  for (const { from, until, site, top } of raised) for (let i = from.trim; i < until.trim; i++) seats.set([0, site.base + site.buried, top], i * 3);
  return seats;
}

export function seatParts(raised: readonly Raised[], { stone, metal, round }: { readonly stone: readonly Part[]; readonly metal: readonly Part[]; readonly round: readonly Part[] }): ReadonlyMap<Part, Quad> {
  const seats = new Map<Part, Quad>();
  for (const { from, until, site, top } of raised) for (const parts of [stone.slice(from.stone, until.stone), metal.slice(from.metal, until.metal), round.slice(from.round, until.round)]) {
    for (const one of parts) seats.set(one, [one.glow ? one.y - one.size[1] / 2 : 0, 0, site.base + site.buried, top]);
  }
  return seats;
}

export const seatsOf = (from: readonly number[], seats: Float32Array): Float32Array<ArrayBuffer> => Float32Array.from(from.flatMap((at) => [0, 1, 2].map((k) => seats[at * 3 + k] ?? 0)));
