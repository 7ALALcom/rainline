import { lerp } from '../../sim/math.ts';
import { CRAFT_EXTENT } from '../../sim/mirage/craft.ts';
import type { CraftTools, Point, Rigid } from './craft-pose.ts';

export const AIRFRAME = {
  shoulder: {
    rail: [0.894, 0.53, -1.078],
    stowed: [-0.535, -0.112, 0.304],
    pin: [1.202, 0.476, -1.344],
    roll: -77,
  },
  boom: {
    slide: 0.962,
    kick: 7.5,
    brake: [0.993, 0.726, -2.802],
    open: 90,
    ventDepth: 0.157,
  },
  tailplane: {
    ...CRAFT_EXTENT.tailplane,
    tilt: 0.095,
    elevator: { chord: 0.67, from: 1.408, to: 2.324, check: 29, climb: 18, bank: 12 },
  },
  ram: {
    base: [0.814, 0.955, -1.92],
    horn: [1.319, 0.955, -2.526],
    tube: 0.417,
    piston: 0.409,
    bore: 0.015,
    radius: 0.013,
    gland: 0.027,
    bearing: 0.052,
  },
  detail: { blade: 0.016, rail: 0.022, bolt: 0.014, rim: 0.018, lip: 0.014 },
  beats: {
    slide: [0.095, 0.425],
    shutter: [0.28, 0.585],
    boom: [0.259, 0.573],
    lift: [0.414, 0.628],
    seat: [0.676, 0.924],
    sweep: [0.452, 0.93],
    brake: [0.533, 0.812],
    down: [0.64, 0.783],
    trim: [0.8, 1],
  },
  overshoot: { slide: 0.017, shutter: 0.027, boom: 0.018, sweep: 0.021, brake: 0.033 },
} as const;

const { shoulder, boom, tailplane, ram, beats, overshoot } = AIRFRAME;
const { axle, root, tip, tilt, elevator } = tailplane;
const X: Point = [1, 0, 0], Y: Point = [0, 1, 0], Z: Point = [0, 0, 1];

function hinge(x: number): Point {
  const t = (x - root[0]) / (tip[0] - root[0]);
  return [x, axle[1] + (x - axle[0]) * tilt, lerp(lerp(root[1], tip[1], t), lerp(root[2], tip[2], t), elevator.chord)];
}

const near = hinge(elevator.from), far = hinge(elevator.to);
const dx = far[0] - near[0], dy = far[1] - near[1], dz = far[2] - near[2], length = Math.hypot(dx, dy, dz);
const elevatorAxis: Point = [dx / length, dy / length, dz / length];

export const AIRFRAME_PAIRS = {
  Shoulder: 'wings', Spat: 'wings', Boom: 'wings', AirBrake: 'wings',
  Tailplane: 'wings', Elevator: 'wings', SweepRam: 'wings', SweepRod: 'wings',
} as const;
type Name = keyof typeof AIRFRAME_PAIRS;

export const AIRFRAME_PIVOTS: Readonly<Record<Name, Point>> = {
  Shoulder: shoulder.rail, Spat: shoulder.pin, Boom: shoulder.rail, AirBrake: boom.brake,
  Tailplane: axle, Elevator: near, SweepRam: ram.base, SweepRod: ram.horn,
};

export function poseAirframe(nodes: Record<Name, Rigid>, share: number, steer: number, climb: number, tools: CraftTools): void {
  const { carry, aim, still, turn, shift, ease, settled, radians } = tools;
  const [x, y, z] = shoulder.stowed, tucked = 1 - settled(share, beats.slide, overshoot.slide);
  const rack = shift(still(nodes.Shoulder), x * tucked, y * tucked, z * tucked);
  const roll = shoulder.roll * (1 - settled(share, beats.shutter, overshoot.shutter));
  carry(turn(still(nodes.Spat), shoulder.pin, Z, radians(roll)), rack);

  const forward = boom.slide * (1 - settled(share, beats.boom, overshoot.boom));
  const rise = boom.kick * ease(share, beats.lift) * (1 - ease(share, beats.seat));
  const bed = carry(turn(shift(still(nodes.Boom), 0, 0, forward), shoulder.rail, X, radians(rise)), rack);
  const vent = boom.open * (settled(share, beats.brake, overshoot.brake) - 1);
  carry(turn(still(nodes.AirBrake), boom.brake, X, radians(vent)), bed);

  const sweep = tailplane.fold * (settled(share, beats.sweep, overshoot.sweep) - 1);
  const foil = carry(turn(still(nodes.Tailplane), axle, Y, radians(sweep)), bed);
  aim(nodes.SweepRam, ram.base, ram.horn, bed, foil, 'from');
  aim(nodes.SweepRod, ram.base, ram.horn, bed, foil, 'to');
  const check = -elevator.check * ease(share, beats.down), trim = elevator.climb * climb + elevator.bank * steer;
  carry(turn(still(nodes.Elevator), near, elevatorAxis, radians(lerp(check, trim, ease(share, beats.trim)))), foil);
}
