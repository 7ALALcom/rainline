import type * as THREE from 'three';
import type { CarState } from '../sim/car.ts';
import { mod } from '../sim/math.ts';
import type { CourseDrive } from '../sim/mirage/course-drive.ts';
import type { Craft } from '../sim/mirage/craft.ts';
import { atSea, inFlight, SEA_LEVEL, SKY, type ForkWay, type WayName } from '../sim/mirage/sky-way.ts';
import { VOYAGE } from '../sim/mirage/voyage.ts';
import { voyageAlong } from '../sim/mirage/voyage-path.ts';
import { locate, sampleAt } from '../sim/track.ts';
import { debrisFloor } from './fx/debris-floor.ts';
import { crashedLately } from './render/graphics-recovery.ts';
import { captureModeOf, startsOnGrid } from './capture-mode.ts';

export const ROAD_ROUTE = { cameraRoom: 1, slipMetres: 40 } as const;

export interface Route {
  readonly way: WayName;
  readonly along: number;
  readonly station: number;
  readonly index: number;
  readonly lateral: number;
  readonly height: number;
  readonly craft: Craft | null;
  readonly ahead: number;
  readonly split: number;
  readonly world?: boolean;
  readonly guided?: boolean;
  readonly touchdown?: number | undefined;
}

export interface Fronts {
  readonly lead: number;
  readonly split: number;
}

const ALONE: Fronts = { lead: 0, split: 0 };

export function wayAsked(search: string): WayName {
  const asked = new URLSearchParams(search).get('route');
  return asked === 'voyage' || asked === 'sky' ? asked : 'bridge';
}

export const forkAsked = (search: string): ForkWay => (wayAsked(search) === 'bridge' ? 'bridge' : 'sky');

export function voyageAsked(search: string, crashed = crashedLately()): boolean {
  const asked = new URLSearchParams(search).get('voyage');
  if (wayAsked(search) === 'voyage') return true;
  return asked === null ? VOYAGE.open && !crashed : asked !== '0';
}

export function guideFirstLap(search: string, opens: boolean): boolean {
  if (!opens || new URLSearchParams(search).get('route') === 'bridge') return false;
  const mode = captureModeOf(search);
  return mode === null || (mode === 'lap' && startsOnGrid(search));
}

export const tripOf = ({ way, along }: Pick<Route, 'way' | 'along'>): number | null => (way === 'voyage' ? voyageAlong(along) : null);

const overWater = ({ way }: CourseDrive, along: number): boolean => way.name === 'sky' && (inFlight(along) || atSea(along));

export function routeOf(drive: CourseDrive, car: CarState, x: number, z: number, { lead, split }: Fronts = ALONE): Route {
  const { way, circuit, home } = drive, sample = sampleAt(circuit, car.trackIndex);
  const along = mod(sample.s + (x - sample.x) * sample.tx + (z - sample.z) * sample.tz, circuit.length), station = way.toMain(along);
  return { way: way.name, along, station, index: way === home ? car.trackIndex : Math.round(station / home.track.spacing), lateral: car.lateral, height: drive.ride.bodyY, craft: drive.ride.craft, ahead: lead, split, world: drive.travels(car), guided: drive.guiding(car), touchdown: drive.touchdown };
}

export function confineToRoad(position: THREE.Vector3, drive: CourseDrive, car: CarState): number {
  if (drive.voyage || overWater(drive, car.progress)) return 0;
  const { circuit } = drive, location = locate(circuit, position.x, position.z, car.trackIndex), over = Math.abs(location.lateral) - (circuit.wallOffset - ROAD_ROUTE.cameraRoom);
  if (over <= 0) return 0;
  const sample = sampleAt(circuit, location.index), side = Math.sign(location.lateral);
  position.x -= sample.nx * side * over;
  position.z -= sample.nz * side * over;
  return over;
}

export function floorUnder(x: number, z: number, drive: CourseDrive, car: CarState): number {
  if (drive.voyage) return Number.NEGATIVE_INFINITY;
  if (drive.ride.sunk > 0) return SEA_LEVEL;
  const floor = debrisFloor(drive.circuit, car.trackIndex)(x, z), slipping = drive.way.name === 'sky' && car.progress >= SKY.wheels && car.progress < SKY.wheels + ROAD_ROUTE.slipMetres;
  return overWater(drive, car.progress) || slipping ? Math.max(floor, SEA_LEVEL) : floor;
}
