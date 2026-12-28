import type { Craft } from './craft.ts';
import { HORIZON } from './horizon.ts';
import { SKY, type WayName } from './sky-way.ts';
import { MARK, VOYAGE } from './voyage.ts';

export interface CraftCall {
  readonly text: string;
  readonly tone: 'good' | 'best';
}

interface CallMark {
  readonly along: number;
  readonly call: CraftCall;
}

export type ForkSide = 'left' | 'right';
export type ForkHint = ForkSide | 'guided';

export const CRAFT_CALLS = {
  places: [
    { along: SKY.leaps + 24, call: { text: 'Wings out', tone: 'good' } },
    { along: SKY.crosses - 16, call: { text: 'Over the bridge', tone: 'best' } },
    { along: SKY.splashes + 6, call: { text: 'Splashdown', tone: 'best' } },
    { along: SKY.wheels + 4, call: { text: 'Wheels down', tone: 'good' } },
  ],
  trip: [
    { along: VOYAGE.dives + MARK.sinks + 10, call: { text: 'Dive', tone: 'good' } },
    { along: VOYAGE.dives + MARK.bites + 14, call: { text: 'Drill down', tone: 'good' } },
    { along: VOYAGE.dives + MARK.crystals[0] + 16, call: { text: 'Crystal cave', tone: 'best' } },
    { along: VOYAGE.dives + MARK.lava[0] + 14, call: { text: 'Magma chamber', tone: 'best' } },
    { along: VOYAGE.dives + VOYAGE.centre + 34, call: { text: 'Through the core', tone: 'best' } },
    { along: VOYAGE.dives + MARK.bursts + 22, call: { text: 'Eruption', tone: 'best' } },
    { along: VOYAGE.dives + MARK.space + 12, call: { text: 'In orbit', tone: 'best' } },
    { along: VOYAGE.dives + HORIZON.station, call: { text: 'Black hole', tone: 'best' } },
    { along: VOYAGE.dives + HORIZON.centered - 18, call: { text: 'Choose a current', tone: 'good' } },
    { along: VOYAGE.dives + HORIZON.clears, call: { text: 'Parallel Earth', tone: 'best' } },
    { along: VOYAGE.dives + MARK.plasma[0] + 24, call: { text: 'Re-entry', tone: 'good' } },
    { along: VOYAGE.dives + MARK.wings + 34, call: { text: 'Wings out', tone: 'good' } },
    { along: VOYAGE.dives + VOYAGE.metres - 14, call: { text: 'Round the world', tone: 'best' } },
  ],
  whole: MARK.sinks,
  roll: { text: 'Barrel roll', tone: 'best' },
  rolled: 0.5,
  farthest: 24,
  fork: { lane: -4.6, from: SKY.parts - 250, until: SKY.nose - 6, sign: [SKY.parts - 112, SKY.parts - 25] },
  tip: { from: SKY.leaps + 74, until: SKY.crosses - 60, flights: 1 },
  orbitTip: { from: VOYAGE.dives + MARK.space + 130, until: VOYAGE.dives + MARK.space + 470 },
  rollers: ['plane', 'ship', 'sub'],
} as const satisfies { readonly places: readonly CallMark[]; readonly trip: readonly CallMark[]; readonly roll: CraftCall; readonly [name: string]: unknown };

export interface CallPlace {
  readonly way: WayName;
  readonly along: number;
  readonly lateral: number;
  readonly guided?: boolean;
  readonly craft: Pick<Craft, 'kind' | 'spin'> | null;
}

export function headedFor({ way, along, lateral, guided }: Pick<CallPlace, 'way' | 'along' | 'lateral' | 'guided'>): ForkSide {
  if (guided) return 'left';
  return (along >= SKY.parts ? way !== 'bridge' : lateral > CRAFT_CALLS.fork.lane) ? 'left' : 'right';
}

export function forkHint(place: CallPlace): ForkHint | null {
  const { from, until, sign } = CRAFT_CALLS.fork;
  if (place.along < from || place.along >= until || (place.along >= sign[0] && place.along < sign[1])) return null;
  return place.guided ? 'guided' : headedFor(place);
}

export function passed(before: number, now: number, marks: readonly CallMark[] = CRAFT_CALLS.places): CraftCall | null {
  if (now <= before || now - before > CRAFT_CALLS.farthest) return null;
  return marks.find(({ along }) => before < along && now >= along)?.call ?? null;
}

export function createCraftCalls() {
  const { orbitTip, rollers } = CRAFT_CALLS, rolls: readonly Craft['kind'][] = rollers;
  const last = CRAFT_CALLS.trip[CRAFT_CALLS.trip.length - 1]?.call ?? null;
  let along = Number.NaN, spun = 0, flights = 0, orbits = 0, away = Number.NaN;
  return {
    tips(place: CallPlace): boolean {
      const { from, until, flights: most } = CRAFT_CALLS.tip;
      if (place.way === 'voyage') return orbits < most && place.along >= orbitTip.from && place.along < orbitTip.until;
      return place.way === 'sky' && flights < most && place.along >= from && place.along < until;
    },
    step(place: CallPlace, dt = 0): CraftCall | null {
      const { way, craft } = place, before = along, turned = Math.abs(craft?.spin ?? 0), rolled = craft !== null && rolls.includes(craft.kind) && turned === 0 && spun > CRAFT_CALLS.rolled;
      along = way === 'bridge' ? Number.NaN : place.along;
      spun = turned;
      if (way === 'sky' && before < SKY.splashes && along >= SKY.splashes) flights++;
      if (way === 'voyage' && (rolled || (before < orbitTip.until && along >= orbitTip.until))) orbits++;
      if (way !== 'voyage') away = 0;
      else if (!(before >= VOYAGE.dives) && along > VOYAGE.dives + CRAFT_CALLS.whole) away = Number.NaN;
      else away += dt;
      const call = passed(before, along, way === 'voyage' ? CRAFT_CALLS.trip : CRAFT_CALLS.places);
      if (call && call === last && away > 0) return { ...call, text: `${call.text} in ${Math.round(away)} seconds` };
      return call ?? (rolled ? CRAFT_CALLS.roll : null);
    },
  };
}
