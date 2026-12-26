import type { CraftTools, Point, Rigid } from './craft-pose.ts';

export const HYDRO = {
  slide: { spindle: [1.245, 0.41, 0], stroke: 0.786, lift: 0.064, cam: 0.092, stowed: 9, roll: 19 },
  sleeve: [
    [-1.34, 0.885, 1.604, 0.237, 0.574, 0.708],
    [-0.78, 0.882, 1.616, 0.226, 0.566, 0.717],
    [-0.19, 0.88, 1.613, 0.222, 0.551, 0.704],
    [0.48, 0.88, 1.606, 0.228, 0.53, 0.657],
    [1.42, 0.89, 1.584, 0.245, 0.489, 0.59],
  ],
  fore: {
    stroke: 1.476,
    sections: [
      [1.302, 0.92, 1.545, 0.27, 0.461, 0.566],
      [1.76, 0.937, 1.524, 0.275, 0.448, 0.542],
      [2.21, 0.982, 1.453, 0.302, 0.437, 0.504],
      [2.6, 1.072, 1.336, 0.34, 0.427, 0.463],
      [2.84, 1.171, 1.216, 0.379, 0.423, 0.441],
    ],
  },
  aft: {
    stroke: 1.007,
    sections: [
      [-2.31, 0.947, 1.507, 0.196, 0.463, 0.546],
      [-2.11, 0.923, 1.535, 0.216, 0.492, 0.591],
      [-1.66, 0.911, 1.558, 0.241, 0.53, 0.649],
      [-1.222, 0.91, 1.568, 0.253, 0.547, 0.669],
    ],
  },
  vent: { hinge: [1.267, 0.697, -0.36], rise: 13, length: 0.869, width: 0.346, vane: 0.016 },
  trim: {
    hinge: [1.245, 0.107, -2.36], half: 0.216, length: 0.332, stowed: 36, steer: 8,
    cylinder: [1.245, 0.485, -2.38], clevis: [1.245, 0.155, -2.594], barrel: 0.222, rod: 0.218,
  },
  rail: { reach: 0.02, depth: 0.044, bead: 0.014 },
  beats: {
    out: [0.415, 0.772], roll: [0.417, 0.603], seat: [0.574, 0.849],
    aft: [0.535, 0.914], fore: [0.611, 0.976], open: [0.674, 0.961], tabs: [0.747, 1],
  },
  rebound: { out: 0.014, seat: 0.049, aft: 0.013, fore: 0.014, vent: 0.079, trim: 0.046 },
} as const;

const { slide, sleeve, fore, aft, vent, trim, beats, rebound } = HYDRO;
const AXLE: Point = [1, 0, 0], KEEL: Point = [0, 0, 1];

export const HYDRO_PAIRS = {
  HydroSleeve: 'hull', HydroFore: 'hull', HydroAft: 'hull', HydroVent: 'hull',
  HydroTab: 'hull', HydroRam: 'hull', HydroRod: 'hull',
} as const;

type HydroPart = keyof typeof HYDRO_PAIRS;

export const HYDRO_PIVOTS: Readonly<Record<HydroPart, Point>> = {
  HydroSleeve: slide.spindle,
  HydroFore: [slide.spindle[0], slide.spindle[1], sleeve[4][0]],
  HydroAft: [slide.spindle[0], slide.spindle[1], sleeve[0][0]],
  HydroVent: vent.hinge,
  HydroTab: trim.hinge,
  HydroRam: trim.cylinder,
  HydroRod: trim.clevis,
};

export function poseHydro(share: number, steer: number, left: Record<HydroPart, Rigid>, tools: CraftTools): void {
  const { still, turn, shift, carry, aim, ease, settled, radians } = tools;
  const swept = ease(share, beats.roll), seated = settled(share, beats.seat, rebound.seat);
  const roll = slide.stowed * (1 - swept) - slide.roll * swept * (1 - seated);
  const across = slide.stroke * (settled(share, beats.out, rebound.out) - 1);
  const lift = (slide.lift + slide.cam * swept) * (1 - seated);
  const deck = shift(turn(still(left.HydroSleeve), slide.spindle, KEEL, radians(roll)), across, lift, 0);
  const tail = carry(shift(still(left.HydroAft), 0, 0, aft.stroke * (1 - settled(share, beats.aft, rebound.aft))), deck);
  carry(shift(still(left.HydroFore), 0, 0, fore.stroke * (settled(share, beats.fore, rebound.fore) - 1)), deck);
  const angle = vent.rise * (settled(share, beats.open, rebound.vent) - 1);
  carry(turn(still(left.HydroVent), vent.hinge, AXLE, radians(angle)), deck);
  const tilt = trim.stowed * (1 - settled(share, beats.tabs, rebound.trim)) + trim.steer * steer * ease(share, beats.tabs);
  const tab = carry(turn(still(left.HydroTab), trim.hinge, AXLE, radians(tilt)), tail);
  aim(left.HydroRam, trim.cylinder, trim.clevis, tail, tab, 'from');
  aim(left.HydroRod, trim.cylinder, trim.clevis, tail, tab, 'to');
}
