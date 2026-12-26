import { CRAFT_EXTENT } from '../../sim/mirage/craft.ts';
import type { CraftTools, Point, Rigid } from './craft-pose.ts';

export const SPINE = {
  version: 1,
  nose: {
    base: [0, 0.57, 1.42], slide: 0.91, rise: 0.21,
    tip: [0, 0.592, 2.71], reach: 0.875, end: CRAFT_EXTENT.nose,
    cowl: [
      [1.23, 0.673, 0.91, 0.275, 0.355],
      [1.82, 0.624, 0.905, 0.236, 0.302],
      [2.22, 0.605, 0.824, 0.188, 0.276],
      [2.57, 0.59, 0.622, 0.157, 0.26],
      [2.75, 0.58, 0.502, 0.139, 0.224],
    ],
    cone: [
      [2.63, 0.58, 0.491, 0.129, 0.214],
      [2.89, 0.572, 0.398, 0.113, 0.173],
      [3.17, 0.56, 0.255, 0.084, 0.123],
      [3.39, 0.548, 0.114, 0.046, 0.071],
      [3.52, 0.542, 0.016, 0.014, 0.021],
    ],
  },
  cheeks: { hinge: [1.062, 0.654, 1.33], slide: 0.437, back: 0.84, down: 0.172, roll: -62 },
  canopy: {
    pin: [0, 1.036, -0.45], back: 0.365, low: 0.51, swing: -0.082,
    glass: [
      [-0.547, 0.661, 1.022, 1.352], [-0.354, 0.763, 0.96, 1.459], [-0.107, 0.809, 0.903, 1.492],
      [0.197, 0.822, 0.887, 1.466], [0.581, 0.815, 0.878, 1.335], [0.919, 0.782, 0.851, 1.177],
      [1.243, 0.658, 0.814, 1.038], [1.53, 0.462, 0.808, 0.918],
    ],
  },
  foredeck: {
    pin: [0.642, 0.835, 1.186], low: 0.202, run: 1.185, fold: -61,
    spine: [
      [0.912, 0.688, 0.81, 1.047], [1.13, 0.674, 0.786, 1.02], [1.79, 0.67, 0.644, 0.903],
      [2.218, 0.653, 0.497, 0.797], [2.535, 0.546, 0.385, 0.7], [2.803, 0.299, 0.327, 0.605],
      [2.956, 0.087, 0.306, 0.524],
    ],
    blades: CRAFT_EXTENT.chines,
  },
  hood: {
    rail: [0, 1.025, -0.66], lift: 0.418, back: 0.416, pitch: 0.135,
    steps: [
      [[-0.953, 0.522, 1.076, 1.353], [-0.69, 0.55, 1.112, 1.425], [-0.415, 0.538, 1.166, 1.397], [-0.15, 0.45, 1.187, 1.296], [-0.045, 0.374, 1.17, 1.222]],
      [[-1.491, 0.489, 0.968, 1.196], [-1.265, 0.508, 1.005, 1.248], [-0.913, 0.512, 1.058, 1.334]],
      [[-2.221, 0.349, 0.74, 0.916], [-2.066, 0.397, 0.799, 1.005], [-1.798, 0.455, 0.842, 1.102], [-1.437, 0.476, 0.933, 1.176]],
    ],
  },
  deck: {
    rail: [0, 0.636, -1.775], axle: [0, 0.963, -1.121],
    slide: 0.975, sink: 0.104, tilt: 0.305, folded: -0.242,
    cap: [
      [-2.379, 0.86, 0.61, 0.792],
      [-2.282, 0.948, 0.64, 0.864],
      [-2.088, 0.984, 0.697, 0.988],
      [-1.79, 0.956, 0.74, 1.026],
      [-1.38, 0.841, 0.831, 1.095],
      [-1.04, 0.694, 0.94, 1.105],
    ],
    drive: [0.423, 0.412, -2.387], travel: 0.324, vector: 0.215, radius: 0.158, length: 0.287,
    bearing: { axis: 0.04, bore: 1.119, steps: [28, 20], sleeve: 0.936, band: 1.039, front: 0.05, lip: 0.083 },
    vane: { hinge: [0.464, 1.068, -1.315], pitch: 0.087, height: 0.112, rows: 5 },
  },
  beats: {
    nose: [0.185, 0.639], reach: [0.437, 0.955], cheek: [0.198, 0.484], close: [0.316, 0.59],
    lift: [0.083, 0.56], arc: [0.28, 0.54], seat: [0.54, 0.843], middle: [0.26, 0.67], aft: [0.378, 0.832],
    glass: [0.165, 0.636], latch: [0.483, 0.817], prow: [0.438, 0.872], blades: [0.579, 0.963],
    sled: [0.224, 0.747], unlock: [0.022, 0.389], lid: [0.485, 0.955], drive: [0.538, 0.908], trim: [0.85, 1], vent: [0.388, 0.981],
  },
  stop: { rail: 0.016, seat: 0.021, hinge: 0.034 },
} as const;

const { nose, cheeks, canopy, foredeck, hood, deck, beats, stop } = SPINE;
const PUMP: Point = [deck.drive[0], deck.drive[1], deck.drive[2] - deck.bearing.axis];
const X: Point = [1, 0, 0], Y: Point = [0, 1, 0], Z: Point = [0, 0, 1];

export const SPINE_PAIRS = { Cheek: 'wings', Pump: 'deck', Scoop: 'deck', Chine: 'hull' } as const;
export const SPINE_PIVOTS = { Cheek: cheeks.hinge, Pump: PUMP, Scoop: deck.vane.hinge, Chine: foredeck.pin } as const;

export const SPINE_CENTRE = [
  { name: 'Cowling', part: 'wings', pivot: nose.base },
  { name: 'Radome', part: 'wings', pivot: nose.tip },
  { name: 'Canopy', part: 'wings', pivot: canopy.pin },
  { name: 'Foredeck', part: 'hull', pivot: [0, foredeck.pin[1], foredeck.pin[2]] },
  { name: 'Spine', part: 'wings', pivot: hood.rail },
  { name: 'SpineMid', part: 'wings', pivot: hood.rail },
  { name: 'SpineAft', part: 'wings', pivot: hood.rail },
  { name: 'SternFrame', part: 'deck', pivot: deck.rail },
  { name: 'SunDeck', part: 'deck', pivot: deck.axle },
] as const;

export type Centre = (typeof SPINE_CENTRE)[number]['name'];
type Pair = keyof typeof SPINE_PAIRS;

export function poseFuselage(nodes: Record<Centre, Rigid>, share: number, tools: CraftTools): void {
  const { still, shift, turn, carry, settled, ease } = tools;
  const short = 1 - settled(share, beats.nose, stop.rail);
  const cowl = shift(still(nodes.Cowling), 0, -nose.rise * short, -nose.slide * short);
  carry(shift(still(nodes.Radome), 0, 0, nose.reach * (settled(share, beats.reach, stop.rail) - 1)), cowl);
  const low = 1 - settled(share, beats.lift, stop.seat), arc = ease(share, beats.arc) * (1 - ease(share, beats.seat));
  const down = 1 - settled(share, beats.glass, stop.seat), close = 1 - settled(share, beats.latch, stop.hinge);
  shift(turn(still(nodes.Canopy), canopy.pin, X, canopy.swing * close * (1 - down)), 0, -canopy.low * down, -canopy.back * down);
  const crown = shift(turn(still(nodes.Spine), hood.rail, X, hood.pitch * arc), 0, -hood.lift * low, hood.back * low);
  const mid = carry(shift(still(nodes.SpineMid), 0, 0, hood.back * (1 - settled(share, beats.middle, stop.seat))), crown);
  carry(shift(still(nodes.SpineAft), 0, 0, hood.back * (1 - settled(share, beats.aft, stop.seat))), mid);
}

export function poseDeck(nodes: Record<Centre, Rigid>, share: number, tools: CraftTools): void {
  const { still, shift, turn, carry, settled, ease } = tools;
  const forward = 1 - settled(share, beats.sled, stop.rail);
  const slide = shift(still(nodes.SternFrame), 0, -deck.sink * forward, deck.slide * forward);
  const free = ease(share, beats.unlock);
  const angle = deck.folded * (1 - free) + deck.tilt * (free - settled(share, beats.lid, stop.hinge));
  carry(turn(still(nodes.SunDeck), deck.axle, X, angle), slide);
}

export function poseProw(centre: Record<Centre, Rigid>, share: number, { still, shift, settled }: CraftTools): void {
  const short = 1 - settled(share, beats.prow, stop.rail);
  shift(still(centre.Foredeck), 0, -foredeck.low * short, -foredeck.run * short);
}

export function poseChine(left: Record<Pair, Rigid>, centre: Record<Centre, Rigid>, share: number, { still, turn, radians, settled, carry }: CraftTools): void {
  const angle = radians(foredeck.fold) * (1 - settled(share, beats.blades, stop.hinge));
  carry(turn(still(left.Chine), foredeck.pin, Z, angle), centre.Foredeck);
}

export function poseFlank(left: Record<Pair, Rigid>, centre: Record<Centre, Rigid>, air: number, sea: number, steer: number, tools: CraftTools): void {
  const { still, shift, turn, carry, settled, ease, radians } = tools;
  const angle = radians(cheeks.roll) * (1 - settled(air, beats.close, stop.hinge));
  const retracted = 1 - settled(air, beats.cheek, stop.rail);
  shift(turn(still(left.Cheek), cheeks.hinge, Z, angle), -cheeks.slide * retracted, -cheeks.down * retracted, -cheeks.back * retracted);
  const aim = -deck.vector * steer * ease(sea, beats.trim), short = 1 - settled(sea, beats.drive, stop.rail);
  carry(shift(turn(still(left.Pump), PUMP, Y, aim), 0, 0, deck.travel * short), centre.SternFrame);
  carry(shift(still(left.Scoop), 0, deck.vane.height * (settled(sea, beats.vent, stop.hinge) - 1), 0), centre.SunDeck);
}
