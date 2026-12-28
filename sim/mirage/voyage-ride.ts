import type { CarInput } from '../car.ts';
import { clamp, damp, lerp, smoothstep } from '../math.ts';
import { FLY, heldDrift, SPECK, type Craft, type CraftPlace } from './craft.ts';
import { HORIZON, orbitRate, streamDrift, streamLift } from './horizon.ts';
import { forkAt, forkWeight, moltenDrift, moltenLift, MOLTEN } from './molten.ts';
import { freshFrame, halfOf, type VoyagePath } from './voyage-path.ts';
import { MARK, voyageKind, voyagePace, voyageParts, voyageRoom, type VoyageKind } from './voyage.ts';

export const VOYAGE_RIDE = {
  pace: { rate: 1.3, coast: 0.84, boost: 1.17, brake: 0.66 },
  drift: { boat: 15, sub: 14, drill: 9, ship: 24, plane: 24 },
  driftRate: 5,
  turnBack: 1.6,
  bob: { boat: 0.05, sub: 0.28, drill: 0.05, ship: 0.16, plane: 0.2 },
  bobs: [0.9, 1.37],
  spring: 9,
  damper: 5,
  lead: 9,
  bank: { steer: 0.46, turn: 1.5, most: 0.75, rate: 4.2 },
  pitch: { share: 0.8, climb: 0.7, rate: 6 },
  thrust: { idle: 0.45, throttle: 0.35, rate: 5 },
  roll: { from: 0.3, seconds: 1.05, kinds: ['sub', 'ship', 'plane'] },
  plunge: { at: [MARK.under - 14, MARK.under], splash: 11 },
  driesRate: 6,
  splashFade: 1.7,
  nose: 0.7,
} as const;

const rolls: readonly VoyageKind[] = VOYAGE_RIDE.roll.kinds;
const here = freshFrame(), ahead = freshFrame();
const across = (a: Float64Array, b: Float64Array): number => (a[0] ?? 0) * (b[0] ?? 0) + (a[1] ?? 0) * (b[1] ?? 0) + (a[2] ?? 0) * (b[2] ?? 0);

export interface VoyageLead {
  turn: number;
  rise: number;
}

export function voyageLead(path: VoyagePath, v: number, into: VoyageLead): VoyageLead {
  const half = halfOf(v);
  path.frame(v, half, here);
  path.frame(v + VOYAGE_RIDE.lead, half, ahead);
  into.turn = Math.asin(clamp(across(ahead.forward, here.left), -1, 1));
  into.rise = Math.asin(clamp(across(ahead.forward, here.up), -1, 1));
  return into;
}

const lead: VoyageLead = { turn: 0, rise: 0 };

export function stepVoyage(craft: Craft, place: CraftPlace, v: number, path: VoyagePath, input: CarInput, boosting: boolean, dt: number): VoyageLead {
  const { pace, bob, bobs, bank, pitch, thrust, roll, plunge } = VOYAGE_RIDE, kind = voyageKind(v), wish = voyagePace(v) * (boosting ? pace.boost : input.brake > 0 ? lerp(1, pace.brake, input.brake) : lerp(pace.coast, 1, input.throttle));
  craft.kind = kind;
  voyageParts(v, craft.parts, craft.kit);
  voyageLead(path, v, lead);
  place.speed = damp(place.speed, wish, pace.rate, dt);
  if (craft.spin === 0 && input.handbrake && Math.abs(input.steer) > roll.from && rolls.includes(kind)) craft.spin = Math.sign(input.steer) * Number.EPSILON;
  if (craft.spin !== 0) {
    craft.spin += Math.sign(craft.spin) * dt / roll.seconds;
    if (Math.abs(craft.spin) >= 1) craft.spin = 0;
  }
  const room = Math.max(0, voyageRoom(v)), free = input.steer * VOYAGE_RIDE.drift[kind];
  const fork = forkAt(v), strength = fork ? forkWeight(v, fork) : 0;
  const drift = fork ? moltenDrift(v, place.lateral, input.steer, place.speed, free, fork) : streamDrift(v, place.lateral, input.steer, place.speed, free);
  const wanted = heldDrift(drift, place.lateral, room, lerp(VOYAGE_RIDE.turnBack, MOLTEN.ease, strength));
  place.drift = damp(place.drift, wanted, VOYAGE_RIDE.driftRate, dt);
  const speed = place.speed * orbitRate(v), ahead = place.lateral + place.drift / Math.max(1, speed);
  const base = path.floor(v) + (fork ? moltenLift(v, place.lateral, fork) : streamLift(v, place.lateral));
  const next = path.floor(v + 1) + (fork ? moltenLift(v + 1, ahead, fork) : streamLift(v + 1, ahead));
  const rise = (next - base) * speed, height = base + bob[kind] * (Math.sin(v / place.speed * bobs[0] * Math.PI) + Math.sin(v / place.speed * bobs[1] * Math.PI)) * 0.5;
  craft.climb += ((height - craft.y) * VOYAGE_RIDE.spring + (rise - craft.climb) * VOYAGE_RIDE.damper) * dt;
  craft.y += craft.climb * dt;
  const pull = HORIZON.turn * place.drift * (fork ? strength : smoothstep(HORIZON.approach, HORIZON.centered, v) * (1 - smoothstep(HORIZON.join, HORIZON.release, v)));
  craft.roll = damp(craft.roll, -clamp(lead.turn * bank.turn + pull + input.steer * bank.steer, -bank.most, bank.most), bank.rate, dt);
  craft.pitch = damp(craft.pitch, -lead.rise * pitch.share - Math.atan2(craft.climb, Math.max(speed, 1)) * pitch.climb, pitch.rate, dt);
  craft.thrust = damp(craft.thrust, boosting ? 1 : thrust.idle + input.throttle * thrust.throttle, thrust.rate, dt);
  craft.afloat = damp(craft.afloat, 1 - smoothstep(MARK.sinks, MARK.under, v), VOYAGE_RIDE.driesRate, dt);
  craft.splash = v >= plunge.at[0] && v < plunge.at[1] ? Math.max(craft.splash, plunge.splash) : damp(craft.splash, 0, VOYAGE_RIDE.splashFade, dt);
  return lead;
}

export const voyageYaw = (place: CraftPlace, { turn }: VoyageLead): number => Math.atan2(place.drift, Math.max(place.speed, SPECK)) * FLY.crab + turn * VOYAGE_RIDE.nose;
