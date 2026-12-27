import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import type { Half, VoyagePath } from '../../../sim/mirage/voyage-path.ts';
import { crackLight } from './earth-cave.ts';
import { BORE, LAKE, type Triple } from './earth-plan.ts';
import type { EarthUniforms } from './earth-glsl.ts';
import { flicker, type MoodState } from './earth-light.ts';
import { basisAt, besidePath, freshBasis, type Basis } from './realm.ts';

export interface Station {
  readonly slot: 3 | 4 | 5;
  readonly half: Half;
  readonly v: number;
  readonly follows?: boolean;
  readonly across: number;
  readonly high: number;
  readonly colour: Triple;
  readonly reach: number;
  readonly from: readonly [number, number];
  readonly until: readonly [number, number];
}

export const WORK_LIGHT = {
  drill: { colour: [5.2, 1.9, 0.5], reach: 13, back: 1.3 },
  flood: { colour: [4.6, 4.2, 3.6], across: 2.2, high: 1.5, along: 3.1 },
} as const;

export const STATIONS: readonly Station[] = [
  { slot: 3, half: 'down', ...crackLight(), colour: [15, 5.2, 1.15], reach: 66, from: [996, 1014], until: [1140, 1222] },
  { slot: 3, half: 'down', v: 9, follows: true, across: -27, high: 15.4, colour: [21, 5.7, 0.95], reach: 64, from: [1404, 1440], until: [1660, 1690] },
  { slot: 4, half: 'down', v: 22, follows: true, across: 34, high: -16, colour: [22, 6, 1], reach: 70, from: [1410, 1462], until: [1660, 1690] },
  { slot: 5, half: 'down', v: LAKE - 8, across: 0, high: 0, colour: [30, 8.2, 1.4], reach: 150, from: [1410, 1560], until: [1684, 1700] },
  { slot: 3, half: 'home', v: -21, follows: true, across: 0, high: 0, colour: [46, 14, 2.6], reach: 74, from: [2186, 2230], until: [2552, 2574] },
  { slot: 5, half: 'home', v: 2590, across: 0, high: 0, colour: [18.5, 22, 23.5], reach: 130, from: [2440, 2500], until: [2580, 2600] },
];

export const stationShare = ({ from, until }: Station, v: number): number => smoothstep(from[0], from[1], v) * (1 - smoothstep(until[0], until[1], v));

export interface GlowBoard {
  update(v: number, half: Half, seconds: number, here: Basis, state: MoodState): void;
}

export function createGlows(path: VoyagePath, { uGlowAt, uGlowColour, uDrill }: EarthUniforms): GlowBoard {
  const basis = freshBasis(), spot = new THREE.Vector3(), { drill, flood } = WORK_LIGHT;
  const fixed = STATIONS.map(({ v, half, across, high, follows }) => (follows ? new THREE.Vector3() : besidePath(basisAt(path, v, half, basis), across, high, 0, new THREE.Vector3())));
  const put = (slot: number, { x, y, z }: THREE.Vector3, reach: number, colour: Triple, share: number): void => {
    uGlowAt.value[slot]?.set(x, y, z, reach);
    uGlowColour.value[slot]?.set(colour[0] * share, colour[1] * share, colour[2] * share);
  };
  return {
    update(v, half, seconds, here, state) {
      const pulse = flicker(seconds), at = uDrill.value;
      put(0, besidePath(here, at.x, at.y, BORE.reach - drill.back, spot), drill.reach, drill.colour, state.drilling * pulse);
      for (let side = 0; side < 2; side++) put(1 + side, besidePath(here, at.x + flood.across * (side * 2 - 1), at.y + flood.high, flood.along, spot), state.floodReach, flood.colour, state.floods);
      for (let slot = 3; slot < 6; slot++) uGlowColour.value[slot]?.set(0, 0, 0);
      for (let i = 0; i < STATIONS.length; i++) {
        const station = STATIONS[i], place = fixed[i];
        if (!station || !place || station.half !== half) continue;
        const share = stationShare(station, v);
        if (share <= 0) continue;
        if (station.follows) besidePath(basisAt(path, v + station.v, half, basis), station.across, station.high, 0, place);
        put(station.slot, place, station.reach, station.colour, share);
      }
    },
  };
}
