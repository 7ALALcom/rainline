import type { CarInput } from '../car.ts';
import { clamp, damp, lerp, smoothstep } from '../math.ts';
import { channelHalf, flightHeight, SEA_LEVEL, SKY } from './sky-way.ts';
import { freshKit, type VoyageKit } from './voyage.ts';

export type CraftKind = 'car' | 'plane' | 'boat' | 'sub' | 'drill' | 'ship';

export interface CraftParts {
  wheels: number;
  tail: number;
  wings: number;
  jet: number;
  hull: number;
  deck: number;
}

type Span = readonly [number, number];

export const CRAFT_PARTS: Readonly<Record<keyof CraftParts, { readonly out: Span; readonly back: Span }>> = {
  wheels: { out: [SKY.leaps + 2, SKY.leaps + 31], back: [SKY.wheels - 36, SKY.wheels - 8] },
  tail: { out: [SKY.leaps - 2, SKY.leaps + 64], back: [SKY.splashes - 92, SKY.splashes - 27] },
  wings: { out: [SKY.leaps - 1, SKY.leaps + 60], back: [SKY.splashes - 89, SKY.splashes - 32] },
  jet: { out: [SKY.leaps + 1, SKY.leaps + 43], back: [SKY.splashes - 70, SKY.splashes - 22] },
  hull: { out: [SKY.splashes - 70, SKY.splashes - 9], back: [SKY.wheels - 53, SKY.wheels - 3] },
  deck: { out: [SKY.splashes - 45, SKY.splashes - 2], back: [SKY.wheels - 14, SKY.wheels + 36] },
};

export const PART_NAMES = Object.keys(CRAFT_PARTS) as (keyof CraftParts)[];
export const powerOf = ({ jet, deck }: CraftParts): number => Math.max(jet, deck);

const BOW_ADVANCE = { ratio: 2.75, seat: [0.56, 0.9] } as const;

export function foredeckShare(hull: number, deck: number): number {
  return lerp(Math.min(1, hull * BOW_ADVANCE.ratio), hull, smoothstep(...BOW_ADVANCE.seat, deck));
}

export const CRAFT_EXTENT = {
  body: 1.109,
  wing: 4.45,
  float: 1.66,
  nose: 3.554,
  tailplane: { axle: [1.152, 0.834, -2.442], root: [1.02, -2.068, -2.648, 0.082], tip: [2.464, -2.844, -3.129, 0.035], fold: 119 },
  bow: 2.96,
  chines: [
    [0.828, 0.598, 1.071, 0.915, 0.732], [1.088, 0.602, 1.146, 0.946, 0.707],
    [1.444, 0.598, 1.168, 0.916, 0.678], [1.8, 0.587, 1.112, 0.85, 0.59],
    [2.137, 0.562, 0.991, 0.77, 0.504], [2.39, 0.504, 0.793, 0.695, 0.452],
    [2.649, 0.389, 0.507, 0.594, 0.41],
  ],
  stern: 2.69,
} as const;

const BEAM = {
  wing: [
    [0.17, CRAFT_EXTENT.body], [0.2, 1.39], [0.272, 2.49], [0.315, 2.73], [0.505, 2.8],
    [0.585, 4.1], [0.61, 4.28], [0.77, 4.3], [0.825, CRAFT_EXTENT.wing],
  ],
  float: [[0.315, CRAFT_EXTENT.body], [0.4, 1.34], [0.48, 1.45], [0.57, 1.45], [0.648, CRAFT_EXTENT.float]],
} as const;

export const FLY = {
  speed: 60,
  boost: 72,
  coast: 53,
  brake: 46,
  speedRate: 1.15,
  drift: 25,
  driftRate: 3,
  turnBack: 2.4,
  wingRoom: CRAFT_EXTENT.wing,
  bodyRoom: 1.2,
  spring: 20,
  damper: 8.6,
  climbMost: 34,
  bankPerPull: 0.052,
  bankMost: 0.72,
  bankSteer: 0.62,
  bankDrift: 0.2,
  bankRate: 5.2,
  pitchShare: 0.82,
  pitchRate: 9,
  crab: 0.62,
  tightest: 0.3,
  gravity: 9.81,
  driesRate: 8,
  thrust: { idle: 0.35, throttle: 0.35, rate: 6 },
  roll: { from: 0.3, seconds: 0.95, drift: 9 },
} as const;

export const FLOAT = {
  speed: 46,
  boost: 57,
  coast: 30,
  speedRate: 0.95,
  coastRate: 0.42,
  brakeRate: 1.5,
  driftShare: 0.34,
  driftRate: 2.6,
  crab: 1.3,
  lead: 0.09,
  rides: [-0.42, 0.12],
  planes: [12, 46],
  spring: 46,
  damper: 7.4,
  chop: [[0.05, 27, 0.7], [0.07, 63, 0.31]],
  slap: 1.2,
  bow: 0.0925,
  bowFrom: [6, 30],
  pitchShare: 0.9,
  pitchRate: 7,
  pitchSpeed: 12,
  thrust: { throttle: 0.6, rate: 6 },
  leanPerPull: 0.011,
  leanMost: 0.24,
  leanSteer: 0.17,
  leanRate: 5,
  splashFade: 1.7,
  splashLeast: 1.6,
  splashDrag: 2.4,
  dragFrom: 0.7,
  dry: 0.4,
  wetRate: 14,
  slam: 0.34,
  clear: 0.5,
  forward: 3,
} as const;

export const SPECK = 1e-6;

export interface Craft {
  kind: CraftKind;
  lead: number;
  y: number;
  climb: number;
  pitch: number;
  roll: number;
  spin: number;
  thrust: number;
  afloat: number;
  splash: number;
  readonly parts: CraftParts;
  readonly kit: VoyageKit;
}

export interface CraftPlace {
  along: number;
  lateral: number;
  speed: number;
  drift: number;
}

export const freshParts = (): CraftParts => ({ wheels: 0, tail: 0, wings: 0, jet: 0, hull: 0, deck: 0 });
export const createCraft = (): Craft => ({ kind: 'car', lead: 0, y: 0, climb: 0, pitch: 0, roll: 0, spin: 0, thrust: 0, afloat: 0, splash: 0, parts: freshParts(), kit: freshKit() });
export const isAloft = (craft: Pick<Craft, 'kind'> | null | undefined): boolean => craft != null && craft.kind !== 'car';
export const craftKindAt = (along: number): CraftKind => (along < SKY.leaps || along >= SKY.wheels ? 'car' : along < SKY.splashes ? 'plane' : 'boat');

const across = (along: number, [from, to]: Span): number => clamp((along - from) / (to - from), 0, 1);
const shareAt = (along: number, { out, back }: (typeof CRAFT_PARTS)[keyof CraftParts]): number => across(along, out) * (1 - across(along, back));

export function craftParts(along: number, into: CraftParts): CraftParts {
  for (const part of PART_NAMES) into[part] = shareAt(along, CRAFT_PARTS[part]);
  return into;
}

export function clearParts(into: CraftParts): CraftParts {
  into.wheels = into.tail = into.wings = into.jet = into.hull = into.deck = 0;
  return into;
}

export function reachAt(share: number, keys: readonly [Span, ...Span[]]): number {
  let previous = keys[0];
  if (share <= previous[0]) return previous[1];
  for (let i = 1; i < keys.length; i++) {
    const next = keys[i];
    if (!next) break;
    if (share <= next[0]) return lerp(previous[1], next[1], (share - previous[0]) / (next[0] - previous[0]));
    previous = next;
  }
  return previous[1];
}

export const wingWidth = (wings: number): number => reachAt(wings, BEAM.wing);
export const floatWidth = (hull: number): number => reachAt(hull, BEAM.float);
export const craftRoom = (along: number, wings: number): number =>
  channelHalf(along) - Math.max(FLY.bodyRoom, wingWidth(wings), floatWidth(shareAt(along, CRAFT_PARTS.hull)));

export function heldDrift(drift: number, lateral: number, room: number, turnBack: number): number {
  return clamp(drift, (-room - lateral) * turnBack, (room - lateral) * turnBack);
}

export const chopAt = (along: number, lateral: number): number => FLOAT.chop.reduce((sum, [height, metres, slant]) => sum + height * Math.sin((along + lateral * slant) * Math.PI * 2 / metres), 0);

export const chopSlope = (along: number, lateral: number): number => (chopAt(along + 1, lateral) - chopAt(along - 1, lateral)) / 2;

export const seaRide = (speed: number): number => SEA_LEVEL + lerp(FLOAT.rides[0], FLOAT.rides[1], smoothstep(FLOAT.planes[0], FLOAT.planes[1], speed));

const pulled = (speed: number, curvature: number): number => speed * speed * curvature / FLY.gravity;

export function glide(place: CraftPlace, curvature: number, dt: number): void {
  place.along += place.speed / Math.max(FLY.tightest, 1 - place.lateral * curvature) * dt;
  place.lateral += place.drift * dt;
}

export function stepPlane(craft: Craft, place: CraftPlace, curvature: number, input: CarInput, boosting: boolean, dt: number): void {
  const { roll, thrust } = FLY, wish = boosting ? FLY.boost : input.brake > 0 ? lerp(FLY.speed, FLY.brake, input.brake) : lerp(FLY.coast, FLY.speed, input.throttle);
  place.speed = damp(place.speed, wish, FLY.speedRate, dt);
  if (craft.spin === 0 && input.handbrake && Math.abs(input.steer) > roll.from && craft.parts.wings === 1) craft.spin = Math.sign(input.steer) * Number.EPSILON;
  if (craft.spin !== 0) {
    craft.spin += Math.sign(craft.spin) * dt / roll.seconds;
    if (Math.abs(craft.spin) >= 1) craft.spin = 0;
  }
  const rolling = Math.sign(craft.spin) * Math.sin(Math.min(1, Math.abs(craft.spin)) * Math.PI) * roll.drift;
  const wanted = heldDrift(input.steer * FLY.drift + rolling, place.lateral, craftRoom(place.along, craft.parts.wings), FLY.turnBack);
  const before = place.drift;
  place.drift = damp(place.drift, wanted, FLY.driftRate, dt);
  const height = flightHeight(place.along), rise = (flightHeight(place.along + 1) - height) * place.speed;
  craft.climb = clamp(craft.climb + ((height - craft.y) * FLY.spring + (rise - craft.climb) * FLY.damper) * dt, -FLY.climbMost, FLY.climbMost);
  craft.y += craft.climb * dt;
  const turning = clamp(pulled(place.speed, curvature) * FLY.bankPerPull * FLY.gravity, -FLY.bankMost, FLY.bankMost), pulling = clamp((place.drift - before) / Math.max(dt, SPECK) / FLY.drift, -1, 1) * FLY.bankDrift;
  craft.roll = damp(craft.roll, -(turning + input.steer * FLY.bankSteer + pulling) * craft.parts.wings, FLY.bankRate, dt);
  craft.pitch = damp(craft.pitch, -Math.atan2(craft.climb, place.speed) * FLY.pitchShare, FLY.pitchRate, dt);
  craft.thrust = damp(craft.thrust, (boosting ? 1 : thrust.idle + input.throttle * thrust.throttle) * craft.parts.jet, thrust.rate, dt);
  craft.afloat = damp(craft.afloat, 0, FLY.driesRate, dt);
  craft.splash = damp(craft.splash, 0, FLOAT.splashFade, dt);
}

export function stepBoat(craft: Craft, place: CraftPlace, curvature: number, floor: number, input: CarInput, boosting: boolean, dt: number): void {
  const wish = input.brake > 0 ? 0 : boosting ? FLOAT.boost : lerp(FLOAT.coast, FLOAT.speed, input.throttle);
  place.speed = Math.max(FLOAT.forward, damp(place.speed, wish, input.brake > 0 ? FLOAT.brakeRate * input.brake : input.throttle > 0 || boosting ? FLOAT.speedRate : FLOAT.coastRate, dt));
  place.speed = Math.max(FLOAT.forward, place.speed - craft.splash * FLOAT.splashDrag * smoothstep(FLOAT.speed * FLOAT.dragFrom, FLOAT.speed, place.speed) * dt);
  const wanted = heldDrift(input.steer * place.speed * FLOAT.driftShare, place.lateral, craftRoom(place.along, craft.parts.wings), FLY.turnBack);
  place.drift = damp(place.drift, wanted, FLOAT.driftRate, dt);
  const planing = smoothstep(FLOAT.planes[0], FLOAT.planes[1], place.speed), level = Math.max(floor, seaRide(place.speed) + chopAt(place.along, place.lateral) * planing), under = level - craft.y, wet = smoothstep(-FLOAT.clear, 0, under);
  const falling = -craft.climb;
  craft.climb += (under > 0 ? under * FLOAT.spring - craft.climb * FLOAT.damper : -FLY.gravity * (1 - wet) + under * FLOAT.spring * wet - craft.climb * FLOAT.damper * wet) * dt;
  if (under > 0 && craft.afloat < FLOAT.dry && falling > FLOAT.splashLeast) {
    craft.splash = Math.max(craft.splash, falling);
    craft.climb *= FLOAT.slam;
  }
  craft.y = Math.max(floor, craft.y + craft.climb * dt);
  craft.afloat = damp(craft.afloat, wet, FLOAT.wetRate, dt);
  craft.splash = damp(craft.splash, 0, FLOAT.splashFade, dt);
  const bow = FLOAT.bow * smoothstep(FLOAT.bowFrom[0], FLOAT.bowFrom[1], place.speed) + chopSlope(place.along, place.lateral) * FLOAT.slap * planing * wet, pull = clamp(pulled(place.speed, curvature) * FLOAT.leanPerPull * FLY.gravity, -FLOAT.leanMost, FLOAT.leanMost);
  craft.pitch = damp(craft.pitch, -Math.atan2(craft.climb, Math.max(place.speed, FLOAT.pitchSpeed)) * FLOAT.pitchShare - bow, FLOAT.pitchRate, dt);
  craft.roll = damp(craft.roll, -(pull + input.steer * FLOAT.leanSteer), FLOAT.leanRate, dt);
  craft.thrust = damp(craft.thrust, (boosting ? 1 : input.throttle * FLOAT.thrust.throttle) * craft.parts.deck, FLOAT.thrust.rate, dt);
  craft.spin = 0;
}
