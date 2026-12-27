import type { CarState } from '../../sim/car.ts';
import { lerp, smoothstep } from '../../sim/math.ts';
import { sampleAt, type Track } from '../../sim/track.ts';
import { wheelSurface } from '../../sim/track-surface.ts';
import type { TyreSmoke } from './tyre-smoke.ts';

export const ROAD_HAZE = {
  wheels: [[-0.9, -1.6], [0.9, -1.6], [-0.88, 1], [0.88, 1]],
  rate: 12.5,
  speed: [24, 56],
  dry: [0.04, 0.3],
  thick: 0.285,
  edgeThick: 0.5,
  lift: 0.05,
  verge: [7.9, 8.7],
  soil: { rate: 34, speed: [6, 24], thick: 0.8 },
} as const;

export interface HazeFrame {
  readonly dt: number;
  readonly daylight: number;
  readonly wet: number;
  readonly grounded: boolean;
}

export const hazeShare = (speed: number, daylight: number, wet: number, range: readonly [number, number] = ROAD_HAZE.speed): number => smoothstep(...range, speed) * daylight * (1 - smoothstep(...ROAD_HAZE.dry, wet));

export const vergeShare = (lateral: number): number => smoothstep(...ROAD_HAZE.verge, Math.abs(lateral));

export function createRoadHaze() {
  const debts = ROAD_HAZE.wheels.map(() => 0);
  return {
    emit(car: Pick<CarState, 'x' | 'z' | 'yaw' | 'vx' | 'vz' | 'speed' | 'lateral' | 'trackIndex' | 'onRoad'>, track: Track, { dt, daylight, wet, grounded }: HazeFrame, tyres: Pick<TyreSmoke, 'puff'>): void {
      const { rate, thick, edgeThick, lift, soil } = ROAD_HAZE, dry = grounded && car.onRoad ? daylight : 0, air = hazeShare(car.speed, dry, wet), earth = hazeShare(car.speed, dry, wet, soil.speed), { relief } = track;
      if (earth <= 0) return;
      const sin = Math.sin(car.yaw), cos = Math.cos(car.yaw), { s, nx, nz } = sampleAt(track, car.trackIndex);
      ROAD_HAZE.wheels.forEach(([side, ahead], i) => {
        const x = side * cos + ahead * sin, z = ahead * cos - side * sin, lateral = car.lateral + x * nx + z * nz, paved = relief?.paved?.(s, lateral) ?? false, edge = paved ? 0 : vergeShare(lateral), loose = paved ? 0 : relief?.loose?.(s, lateral) ?? 0;
        const blown = rate * air * edge, dug = soil.rate * earth * loose, deep = dug > blown;
        let debt = (debts[i] ?? 0) + Math.max(blown, dug) * dt;
        for (; debt >= 1; debt--) {
          const late = Math.random() * dt, ground = wheelSurface(track, car.trackIndex, car.x + x, car.z + z);
          tyres.puff({ x: car.x + x - car.vx * late, y: ground + lift, z: car.z + z - car.vz * late, vx: car.vx, vz: car.vz, ground, late, car: 0, ...(deep ? { thick: soil.thick * lerp(edgeThick, 1, loose), soil: true } : { thick: thick * lerp(edgeThick, 1, edge), haze: true }) });
        }
        debts[i] = debt;
      });
    },
  };
}
