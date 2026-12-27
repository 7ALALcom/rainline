import * as THREE from 'three';
import { clamp, lerp } from '../../../sim/math.ts';
import { ease, settled, type Beat } from '../craft-pose.ts';
import { HEAD } from './kit-plan.ts';
import { pitch, put, radians, roll, slide, strut, swing, type KitNode } from './kit-rig.ts';

export const HEAD_BEATS = {
  open: [0, 0.1], path: [0.05, 0.36], dock: [0.34, 0.46], shut: [0.3, 0.42], legs: [[0.5, 0.66], [0.45, 0.61], [0.4, 0.56]], reach: [0.62, 0.86], wings: [0.66, 0.84], follows: 0.012, gauges: [0.74, 0.9], lower: [0.42, 0.6], spins: [0.8, 1],
  over: { lid: 0.03, dock: 0.02, leg: 0.02, reach: 0.012, wing: 0.035, gauge: 0.03 },
} as const satisfies Readonly<Record<string, number | Beat | readonly Beat[] | Readonly<Record<string, number>>>>;

const { cone, leg, wing, gauge, upper, lower, path, axis, docked } = HEAD, WINGS = Array.from({ length: wing.count }, (_, i) => i), SIDES = [1, -1] as const, CONES = [0, 1, 2] as const, LEG_PARTS = ['Leg', 'LegA', 'LegB', 'LegC', 'Yoke', 'Cone'] as const;

const plain = (name: string, part: string): KitNode => ({ name, part, mirrored: false });

export const HEAD_NODES: readonly KitNode[] = [
  plain('Drum', 'Drum'), plain('Rotor', 'Rotor'),
  ...CONES.flatMap((i) => [...LEG_PARTS.map((part) => plain(`${part}${i}`, part)), ...WINGS.map((k) => plain(`Wing${i}${k}`, 'Wing'))]),
  ...CONES.flatMap((i) => ['GaugeArm', 'Disc'].map((part) => plain(`${part}${i}`, part))),
  ...['Upper', 'Lower'].flatMap((name) => SIDES.flatMap((side) => ['Barrel', 'Middle', 'Rod'].map((stage) => ({ name: `${name}${stage}${side > 0 ? 'L' : 'R'}`, part: `${name}${stage}`, mirrored: side < 0 })))),
];

const LEG_SLOTS = LEG_PARTS.length + WINGS.length, GAUGES_AT = 2 + LEG_SLOTS * CONES.length;
const SLOT = { drum: 0, rotor: 1, legs: 2, gauges: GAUGES_AT, upper: GAUGES_AT + 6, lower: GAUGES_AT + 12 } as const;

const bud = new THREE.Matrix4(), rotor = new THREE.Matrix4(), spoke = new THREE.Matrix4(), part = new THREE.Matrix4(), shaft = new THREE.Matrix4(), from = new THREE.Vector3(), to = new THREE.Vector3(), rest = new THREE.Vector3();

export interface HeadSpin {
  ring: number;
  cone: number;
}

function between(track: number, at: number): number {
  const last = path.length - 1, run = clamp(at, 0, 1) * last, i = Math.min(Math.floor(run), last - 1), t = run - i;
  const read = (k: number): number => path[clamp(k, 0, last)]?.[track] ?? 0;
  const a = read(i), b = read(i + 1), before = i === 0 ? a : read(i - 1), after = i === last - 1 ? b : read(i + 2);
  const out = i === 0 ? b - a : (b - before) / 2, into = i === last - 1 ? b - a : (after - a) / 2;
  return ((2 * a - 2 * b + out + into) * t + (3 * b - 3 * a - 2 * out - into)) * t * t + out * t + a;
}

export function budAt(share: number, into: THREE.Matrix4): THREE.Matrix4 {
  const along = ease(share, HEAD_BEATS.path), dock = settled(share, HEAD_BEATS.dock, HEAD_BEATS.over.dock), ahead = path[path.length - 1]?.[1] ?? docked;
  into.makeTranslation(0, between(0, along), between(1, along) + (docked - ahead) * dock);
  return pitch(into, -radians(between(2, along)));
}

export const headLid = (share: number): number => settled(share, HEAD_BEATS.open, HEAD_BEATS.over.lid) * (1 - ease(share, HEAD_BEATS.shut));
export const headFlap = (share: number): number => settled(share, HEAD_BEATS.open, HEAD_BEATS.over.lid);
export const headSpin = (share: number): number => ease(share, HEAD_BEATS.spins);

const [hingeOut, hingeOn] = leg.hinge, [outward, onward] = leg.out;
const deployed = { angle: Math.atan2(onward - hingeOn, outward - hingeOut), long: Math.hypot(outward - hingeOut, onward - hingeOn) };
const stowed = CONES.map((i) => {
  const on = cone.stack + cone.pitch * i - cone.behind - hingeOn;
  return { angle: Math.atan2(on, -hingeOut), long: Math.hypot(hingeOut, on) };
});

const WING_BEATS: readonly Beat[] = WINGS.map((k) => [HEAD_BEATS.wings[0] + HEAD_BEATS.follows * (k % 4), HEAD_BEATS.wings[1] + HEAD_BEATS.follows * (k % 4)]);

function poseLeg(share: number, i: number, turned: number, into: Float32Array): void {
  const beat = HEAD_BEATS.legs[i] ?? HEAD_BEATS.legs[0], start = stowed[i] ?? deployed, even = ease(share, beat), slot = SLOT.legs + i * LEG_SLOTS;
  const angle = lerp(start.angle, deployed.angle, settled(share, beat, HEAD_BEATS.over.leg));
  const long = lerp(lerp(start.long, leg.clears, even), deployed.long, settled(share, HEAD_BEATS.reach, HEAD_BEATS.over.reach));
  roll(spoke.copy(rotor), -radians(120 * i));
  pitch(slide(part.copy(spoke), 0, hingeOut, hingeOn), angle);
  put(into, slot, part, false);
  for (let stage = 1; stage <= leg.stages; stage++) put(into, slot + stage, slide(shaft.copy(part), 0, lerp(leg.stage, long, stage / leg.stages), 0), false);
  slide(pitch(slide(part.copy(spoke), 0, hingeOut + Math.cos(angle) * long, hingeOn + Math.sin(angle) * long), radians(leg.tilt) * even), 0, 0, cone.behind);
  put(into, slot + leg.stages + 1, part, false);
  put(into, slot + leg.stages + 2, roll(part, turned), false);
  for (let k = 0; k < wing.count; k++) {
    const open = settled(share, WING_BEATS[k] ?? HEAD_BEATS.wings, HEAD_BEATS.over.wing);
    pitch(slide(roll(shaft.copy(part), Math.PI * 2 * k / wing.count), 0, wing.hinge[0], wing.hinge[1]), radians(lerp(wing.tucked, wing.open, open)));
    put(into, slot + LEG_PARTS.length + k, swing(shaft, radians(lerp(wing.lean[0], wing.lean[1], open))), false);
  }
}

function poseGauge(share: number, i: number, turned: number, into: Float32Array): void {
  const out = settled(share, HEAD_BEATS.gauges, HEAD_BEATS.over.gauge), slot = SLOT.gauges + i * 2;
  slide(roll(part.copy(rotor), -radians(120 * i + 60)), 0, lerp(gauge.from, gauge.out, out), gauge.z);
  put(into, slot, part, false);
  put(into, slot + 1, roll(pitch(slide(part, 0, 0, gauge.lift), radians(-90 + gauge.tilt)), turned), false);
}

export function poseHead(share: number, { ring, cone: rolled }: HeadSpin, into: Float32Array): void {
  if (share <= 0) {
    into.fill(0, 0, HEAD_NODES.length * 16);
    return;
  }
  budAt(share, bud);
  put(into, SLOT.drum, bud, false);
  roll(rotor.copy(bud), ring);
  put(into, SLOT.rotor, rotor, false);
  for (let i = 0; i < CONES.length; i++) {
    poseLeg(share, i, rolled, into);
    poseGauge(share, i, rolled, into);
  }
  for (let side = 0; side < SIDES.length; side++) {
    const mirrored = side > 0;
    from.set(...upper.foot);
    to.set(...upper.lug).applyMatrix4(bud);
    strut(from, to, upper, into, SLOT.upper + side * 3, mirrored, part);
    const reached = settled(share, HEAD_BEATS.lower, HEAD_BEATS.over.dock);
    from.set(...lower.foot);
    rest.set(...lower.lug).setY(axis + lower.lug[1]).setZ(docked + lower.lug[2]);
    to.copy(rest).sub(from).setLength(lower.tucked).add(from).lerp(rest, reached);
    from.z += lower.slides * reached;
    strut(from, to, lower, into, SLOT.lower + side * 3, mirrored, part);
  }
}
