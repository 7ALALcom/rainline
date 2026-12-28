import { clamp, lerp, smoothstep } from '../../sim/math.ts';
import type { Craft } from '../../sim/mirage/craft.ts';
import { HORIZON } from '../../sim/mirage/horizon.ts';
import { MARK, VOYAGE, voyagePace, type VoyageKit } from '../../sim/mirage/voyage.ts';
import type { LoopSound, ShotSound } from './sounds.ts';

type Span = readonly [number, number];

export const VOYAGE_LOOPS = [
  'voyage-deep-loop', 'voyage-screw-loop', 'voyage-drill-loop', 'voyage-cave-loop', 'voyage-lava-loop', 'voyage-core-loop', 'voyage-rocket-loop', 'voyage-orbit-loop', 'voyage-fire-loop',
] as const satisfies readonly LoopSound[];

export type VoyageLoop = (typeof VOYAGE_LOOPS)[number];

const [cave, floor] = MARK.crystals, [lake, crust] = MARK.lava, [melt, solid] = MARK.core, WELL = [789, 813] as const, GALLERY = [846, 898] as const, SURFACE = crust - 8, STATION = 3570, FLASHES = [2609, 2670] as const;

export const VOYAGE_SOUND = {
  boat: [MARK.sinks - 4, MARK.under - 8],
  deep: { gain: 0.62, comes: [24, 66], goes: [606, 664] },
  screw: { gain: 0.5, idle: 0.62, rate: [0.86, 1.1], goes: [628, 664] },
  drill: { gain: 0.78, free: 0.3, freeRate: 1.16, rate: [0.9, 1.08], bites: [[MARK.bites - 3, MARK.bites + 6], [WELL[1] - 4, WELL[1] + 6], [GALLERY[1] - 6, GALLERY[1] + 6], [floor + 2, floor + 14], [SURFACE, crust + 10]], frees: [[WELL[0] - 2, WELL[0] + 8], [GALLERY[0] - 2, GALLERY[0] + 10], [cave - 2, cave + 10], [lake - 2, lake + 10], [melt - 60, melt + 20]], goes: [2470, 2550] },
  cave: { gain: 0.75, comes: [cave - 2, cave + 26], goes: [floor - 24, floor + 6] },
  lava: { gain: 0.85, comes: [lake - 30, lake + 16], goes: [crust - 16, crust + 90], chase: { gain: 0.8, comes: [solid + 20, solid + 180], goes: [MARK.bursts - 10, MARK.bursts + 70], rate: 1.24 } },
  core: { gain: 0.95, comes: [crust + 60, VOYAGE.centre - 40], goes: [VOYAGE.centre + 30, solid + 90], rate: [0.86, 1.12] },
  rocket: { gain: 0.95, idle: 0.66, rate: [0.94, 1.08], vacuum: 0.07 },
  horizon: { falls: [HORIZON.station, HORIZON.crossing], rises: [HORIZON.fold, HORIZON.clears], hush: 0.63, pitch: 0.61, surge: 0.24 },
  orbit: { gain: 0.8, comes: [2860, 3040], goes: [MARK.falls + 10, MARK.plasma[0] + 60] },
  fire: { gain: 0.95, rate: [0.86, 1.1] },
  thin: { up: [MARK.clouds + 30, MARK.space - 20], down: [MARK.plasma[0] - 40, MARK.plasma[0] + 130] },
  wet: { comes: [MARK.sinks - 2, MARK.under], goes: [MARK.bursts - 8, MARK.bursts + 24] },
  nitro: 0.3,
  radio: { sea: 0.42, earth: 0.24, space: 0, seaHz: 620, earthHz: 420, dives: [14, 60], digs: [MARK.shaft - 30, MARK.bites + 30], leaves: [MARK.bursts, MARK.clouds], returns: [MARK.wings + 10, MARK.wings + 170], clearHz: [MARK.wings + 40, MARK.glides + 180] },
  slowPitch: 0.3,
  longest: 24,
} as const;

interface TripShot {
  readonly at: number;
  readonly name: ShotSound;
  readonly gain: number;
  readonly rate?: number;
  readonly pan?: number;
  readonly paced?: true;
}

export const VOYAGE_SHOTS: readonly TripShot[] = [
  { at: 20, name: 'voyage-plunge', gain: 1.25 },
  { at: 58, name: 'craft-latch', gain: 0.6, rate: 0.9 },
  { at: 150, name: 'voyage-ping', gain: 0.34 },
  { at: 304, name: 'voyage-whale-1', gain: 0.8, pan: -0.3 },
  { at: 392, name: 'voyage-whale-2', gain: 0.42, pan: 0.35 },
  { at: 520, name: 'voyage-ping', gain: 0.22, rate: 0.84 },
  { at: 556, name: 'voyage-unfold', gain: 1 },
  { at: 604, name: 'voyage-spin', gain: 0.62 },
  { at: MARK.bites, name: 'voyage-bite', gain: 1.4 },
  { at: WELL[0], name: 'voyage-break', gain: 0.7, rate: 1.16 },
  { at: WELL[1], name: 'voyage-bite', gain: 0.62, rate: 1.12 },
  { at: GALLERY[0], name: 'voyage-break', gain: 0.85, rate: 1.06 },
  { at: GALLERY[1], name: 'voyage-bite', gain: 0.75, rate: 1.04 },
  { at: cave, name: 'voyage-break', gain: 1.2 },
  { at: cave + 44, name: 'voyage-crystal', gain: 0.5, rate: 0.92, pan: -0.6 },
  { at: cave + 74, name: 'voyage-crystal', gain: 0.42, rate: 1.1, pan: 0.6 },
  { at: cave + 112, name: 'voyage-crystal', gain: 0.52, rate: 0.82, pan: -0.4 },
  { at: cave + 146, name: 'voyage-crystal', gain: 0.45, rate: 1.02, pan: 0.5 },
  { at: floor + 4, name: 'voyage-bite', gain: 1.1, rate: 0.92 },
  { at: lake, name: 'voyage-break', gain: 1.2, rate: 0.84 },
  { at: SURFACE, name: 'voyage-lava-splash', gain: 1.25 },
  { at: crust + 10, name: 'voyage-bite', gain: 0.8, rate: 0.84 },
  { at: 1784, name: 'voyage-heart', gain: 1.25, paced: true },
  { at: MARK.bursts - 6, name: 'voyage-erupt', gain: 1.5 },
  { at: MARK.bursts + 24, name: 'voyage-ignite', gain: 1.15 },
  { at: FLASHES[0], name: 'thunder-1', gain: 0.75, rate: 1.1, pan: -0.45 },
  { at: FLASHES[1], name: 'thunder-2', gain: 0.8, rate: 1.04, pan: 0.4 },
  { at: 3330, name: 'voyage-dawn', gain: 0.85, paced: true },
  { at: STATION, name: 'voyage-station', gain: 0.7, pan: -0.45 },
  { at: MARK.wings - 4, name: 'voyage-boom', gain: 1.2 },
  { at: MARK.wings + 30, name: 'voyage-home', gain: 0.75 },
];

export interface TripVoice {
  volume: number;
  rate: number;
}

export interface TripMix {
  air: number;
  dry: number;
  boat: number;
  nitro: number;
  radio: number;
  radioHz: number;
  readonly voices: Readonly<Record<VoyageLoop, TripVoice>>;
}

const voice = (): TripVoice => ({ volume: 0, rate: 1 });

export const createTripMix = (): TripMix => ({
  air: 1, dry: 1, boat: 1, nitro: 1, radio: 1, radioHz: Number.POSITIVE_INFINITY,
  voices: {
    'voyage-deep-loop': voice(), 'voyage-screw-loop': voice(), 'voyage-drill-loop': voice(), 'voyage-cave-loop': voice(), 'voyage-lava-loop': voice(), 'voyage-core-loop': voice(),
    'voyage-rocket-loop': voice(), 'voyage-orbit-loop': voice(), 'voyage-fire-loop': voice(),
  },
});

const during = (v: number, comes: Span, goes: Span): number => smoothstep(...comes, v) * (1 - smoothstep(...goes, v));

export const tripAir = (v: number): number => 1 - during(v, VOYAGE_SOUND.thin.up, VOYAGE_SOUND.thin.down);
const soaked = (v: number): number => during(v, VOYAGE_SOUND.wet.comes, VOYAGE_SOUND.wet.goes);

export function drillBite(v: number): number {
  const { bites, frees } = VOYAGE_SOUND.drill;
  return bites.reduce<number>((share, bite, i) => {
    const free = frees[i];
    return share + (free ? during(v, bite, free) : 0);
  }, 0);
}

function set(into: TripVoice, volume: number, rate: number): void {
  into.volume = volume;
  into.rate = rate;
}

const NO_KIT: VoyageKit = { screws: 0, head: 0, rockets: 0, heat: 0 };

export function mixTrip(v: number | null | undefined, craft: Pick<Craft, 'thrust' | 'kit'> | null | undefined, speed: number, pace: number, into: TripMix): TripMix {
  const { voices } = into, { deep, screw, drill, cave: crystals, lava, core, rocket, orbit, fire, radio, slowPitch, boat, nitro } = VOYAGE_SOUND;
  if (v === null || v === undefined) {
    into.air = into.dry = into.boat = into.nitro = into.radio = 1;
    into.radioHz = Number.POSITIVE_INFINITY;
    for (const name of VOYAGE_LOOPS) set(voices[name], 0, voices[name].rate);
    return into;
  }
  const kit = craft?.kit ?? NO_KIT, thrust = clamp(craft?.thrust ?? 0, 0, 1), fast = clamp(speed / Math.max(1, voyagePace(v)), 0, 1.2) / 1.2, slow = 1 - slowPitch * (1 - pace), air = tripAir(v), under = soaked(v), bite = drillBite(v);
  into.air = air * (1 - under);
  into.dry = 1 - under;
  into.boat = 1 - smoothstep(...boat, v);
  into.nitro = lerp(nitro, 1, into.air);
  set(voices['voyage-deep-loop'], deep.gain * during(v, deep.comes, deep.goes), slow);
  set(voices['voyage-screw-loop'], screw.gain * kit.screws * lerp(screw.idle, 1, thrust) * (1 - smoothstep(...screw.goes, v)), lerp(...screw.rate, fast) * slow);
  set(voices['voyage-drill-loop'], drill.gain * kit.head * lerp(drill.free, 1, bite) * (1 - smoothstep(...drill.goes, v)), lerp(drill.freeRate, lerp(...drill.rate, fast), bite) * slow);
  set(voices['voyage-cave-loop'], crystals.gain * during(v, crystals.comes, crystals.goes), 1);
  const chased = during(v, lava.chase.comes, lava.chase.goes);
  set(voices['voyage-lava-loop'], lava.gain * during(v, lava.comes, lava.goes) + lava.chase.gain * chased, lerp(1, lava.chase.rate, chased) * slow);
  set(voices['voyage-core-loop'], core.gain * during(v, core.comes, core.goes), lerp(...core.rate, during(v, core.comes, core.goes)));
  set(voices['voyage-rocket-loop'], rocket.gain * kit.rockets * lerp(rocket.idle, 1, thrust) * lerp(rocket.vacuum, 1, air), lerp(...rocket.rate, thrust) * slow);
  const { falls, rises, hush, pitch, surge } = VOYAGE_SOUND.horizon, draw = during(v, falls, rises);
  const exit = during(v, rises, [HORIZON.clears, MARK.plasma[0]]);
  set(voices['voyage-orbit-loop'], orbit.gain * during(v, orbit.comes, orbit.goes) * (1 - hush * draw), lerp(1, pitch, draw) + surge * exit);
  set(voices['voyage-fire-loop'], fire.gain * kit.heat, lerp(...fire.rate, kit.heat) * slow);
  const wet = smoothstep(...radio.dives, v), dug = smoothstep(...radio.digs, v), gone = smoothstep(...radio.leaves, v), back = smoothstep(...radio.returns, v);
  into.radio = lerp(lerp(lerp(lerp(1, radio.sea, wet), radio.earth, dug), radio.space, gone), 1, back);
  into.radioHz = smoothstep(...radio.clearHz, v) >= 1 || wet <= 0 ? Number.POSITIVE_INFINITY : lerp(radio.seaHz, radio.earthHz, dug) / Math.max(0.03, 1 - 0.97 * smoothstep(...radio.clearHz, v)) / Math.max(0.03, wet);
  return into;
}

export type TripPlay = (name: ShotSound, volume: number, rate: number, pan: number) => void;

export interface TripEvents {
  step(v: number | null | undefined, speed: number, play: TripPlay): void;
}

export function createTripEvents(): TripEvents {
  let last = Number.NaN;
  return {
    step(v, speed, play) {
      const before = last, now = v ?? Number.NaN;
      last = now;
      if (!(now > before) || now - before > VOYAGE_SOUND.longest) return;
      for (const { at, name, gain, rate = 1, pan = 0, paced } of VOYAGE_SHOTS) if (before < at && now >= at) play(name, gain, rate * (paced ? clamp(speed / voyagePace(at), 0.8, 1.25) : 1), pan);
    },
  };
}
