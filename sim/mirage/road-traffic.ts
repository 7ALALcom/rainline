import type { Terrain } from '../body.ts';
import { clamp, mod } from '../math.ts';
import { railOffset } from '../relief.ts';
import { sampleAt, type Track } from '../track.ts';
import { createTraffic, stepTraffic, VEHICLE_MODELS, type Launch, type Traffic, type TrafficCourse, type TrafficRandom, type Vehicle, type VehicleKind } from '../traffic.ts';
import { COURSE_METRES, COURSE_RELIEF } from './course.ts';
import { foldPatch } from './fold-ride.ts';
import { laneCentreAt } from './lanes.ts';

export const ROAD_TRAFFIC = {
  count: 17,
  lane: 4.45,
  shoulder: 8.1,
  sameWayShare: 0.53,
  sameWayGap: [55, 125],
  oncomingGap: [70, 190],
  sameWaySpawn: 380,
  oncomingSpawn: 440,
  firstSpawn: 95,
  stagedSpawn: 26,
  farthest: 900,
  beyondBridge: 500,
  forgetBeyond: 1150,
  dropBehind: 70,
  dropFar: 420,
  chaserBehind: 330,
  chaserSpawn: 240,
  slowRider: 12,
  outOfPlay: 1400,
  closed: { bridge: [1190, 1868], bend: [2236, 2590] },
  pullOver: { street: 150, coast: 80 },
  coast: { clear: 12, leaves: 2090, idles: 260, idlePace: 5 },
  wreckGone: 75,
  queueBrake: 4.2,
  queueStop: 2.5,
  riderWidth: 2.3,
  followRider: [9, 48],
  oncomingAlarm: 85,
  oncomingCrawl: 7,
  oncomingDodge: 2.4,
  hazard: { sight: 110, room: 0.7, brake: 6.5, behind: 3 },
  cars: [0, 0, 1, 1, 2, 2, 6, 6, 6, 2],
  paints: 12,
  railDepth: 1.1,
  railTop: 0.95,
} as const;

const stationOf = (distance: number): number => mod(distance, COURSE_METRES);
const past = (station: number, mark: number): number => mod(station - mark + COURSE_METRES / 2, COURSE_METRES) - COURSE_METRES / 2;

const { closed: { bridge, bend }, pullOver, coast } = ROAD_TRAFFIC;

const STOPS = {
  onward: [{ at: bridge[0], metres: pullOver.street }, { at: coast.leaves, metres: pullOver.coast }],
  back: [{ at: bend[1], metres: pullOver.street }, { at: bridge[1], metres: pullOver.coast }],
} as const;

const TAKEN = {
  onward: [[bridge[0] - pullOver.street, bridge[1] + coast.clear], [coast.leaves - pullOver.coast, bend[1] + pullOver.street]],
  back: [[bridge[0] - pullOver.street, bridge[1] + pullOver.coast], [bend[0], bend[1] + pullOver.street]],
} as const;

const heading = (direction: number): 'onward' | 'back' => (direction > 0 ? 'onward' : 'back');

const deepIn = (distance: number, metres: number): boolean => {
  const station = stationOf(distance);
  return [bridge, bend].some(([from, to]) => station > from + metres && station < to);
};

export const isClosed = (distance: number): boolean => deepIn(distance, 0);

export function onCoast(distance: number): boolean {
  const station = stationOf(distance);
  return station >= bridge[1] && station <= bend[0];
}

export function skipClosed(distance: number, extra: number, direction = 1): number {
  const station = stationOf(distance), taken = TAKEN[heading(direction)].find(([from, to]) => station > from && station < to);
  return taken ? distance - station + taken[1] + extra : distance;
}

export function pullOverRoom(distance: number, direction: number): number | null {
  const station = stationOf(distance);
  for (const { at, metres } of STOPS[heading(direction)]) {
    const left = direction > 0 ? past(at, station) : past(station, at);
    if (left < metres && left > -metres) return left;
  }
  return null;
}

const between = (random: TrafficRandom, [from, to]: readonly [number, number]): number => from + (to - from) * random();

function dress(kind: VehicleKind, random: TrafficRandom): number {
  const paint = Math.floor(random() * ROAD_TRAFFIC.paints);
  if (kind === 'car') return (ROAD_TRAFFIC.cars[Math.floor(random() * ROAD_TRAFFIC.cars.length)] ?? 0) + paint * VEHICLE_MODELS.car.length;
  return kind === 'van' ? paint * VEHICLE_MODELS.van.length : paint;
}

const placing = (closest: number, closed: () => boolean): TrafficCourse['place'] => (traffic, vehicle, riderDistance, random, first) => {
  const rules = ROAD_TRAFFIC;
  const others = traffic.vehicles.filter((other) => other !== vehicle && !other.flying && !other.hidden);
  const spotFor = (sameWay: boolean): number | null => {
    const direction = sameWay ? 1 : -1, ahead = others.filter((other) => other.direction === direction).map((other) => other.distance);
    const gap = between(random, sameWay ? rules.sameWayGap : rules.oncomingGap);
    const chasing = sameWay && !first && traffic.riderSpeed < rules.slowRider;
    const near = riderDistance + (first ? closest : sameWay ? rules.sameWaySpawn : rules.oncomingSpawn);
    const frontier = Math.max(near, ...ahead.map((at) => at + gap)), open = skipClosed(frontier, gap * random(), direction);
    const wanted = chasing ? Math.min(riderDistance - rules.chaserSpawn, ...ahead.map((at) => at - gap)) : open;
    const spare = closed() || (!sameWay && isClosed(riderDistance) && !onCoast(wanted)) || (chasing ? riderDistance < 0 || wanted < riderDistance - rules.chaserBehind || isClosed(wanted) : wanted > riderDistance + (open === frontier ? rules.farthest : rules.beyondBridge));
    return spare ? null : wanted;
  };
  const sameWay = others.filter((other) => other.direction > 0).length < Math.round(rules.sameWayShare * rules.count);
  const chosen = spotFor(sameWay), facing = sameWay && chosen === null ? spotFor(false) : null, turned = facing !== null && onCoast(facing);
  const spot = turned ? facing : chosen, direction = sameWay && !turned ? 1 : -1;
  vehicle.hidden = spot === null;
  vehicle.distance = spot ?? riderDistance - rules.outOfPlay;
  vehicle.direction = direction;
  vehicle.lateral = vehicle.targetLane = -direction * laneCentreAt(stationOf(vehicle.distance));
  vehicle.palette = dress(vehicle.kind, random);
};

const leaving = (closed: () => boolean): TrafficCourse['gone'] => (traffic, vehicle, riderDistance) => {
  const rules = ROAD_TRAFFIC, behind = riderDistance - vehicle.distance, dropBehind = closed() ? rules.dropFar : rules.dropBehind;
  if (vehicle.hidden) return true;
  if (vehicle.flying) return behind > dropBehind || deepIn(vehicle.distance, rules.wreckGone);
  const chasing = vehicle.direction > 0 && vehicle.pace > traffic.riderSpeed;
  return behind > (chasing ? Math.max(rules.chaserBehind, dropBehind) : dropBehind) || -behind > rules.forgetBeyond;
};

const order: TrafficCourse['order'] = (traffic, vehicle) => {
  const rules = ROAD_TRAFFIC, { direction } = vehicle, room = pullOverRoom(vehicle.distance, direction);
  let lane = -direction * laneCentreAt(stationOf(vehicle.distance)), pace = Number.POSITIVE_INFINITY;
  if (room !== null) {
    lane = -direction * rules.shoulder;
    pace = room < rules.queueStop ? 0 : Math.sqrt(2 * rules.queueBrake * (room - rules.queueStop));
  }
  if (direction > 0 && onCoast(vehicle.distance) && vehicle.distance - traffic.riderDistance > rules.coast.idles) pace = Math.min(pace, rules.coast.idlePace);
  for (const { distance, lateral, halfWidth, halfLength } of traffic.hazards ?? []) {
    const { sight, room, brake, behind } = rules.hazard, left = (distance - vehicle.distance) * direction - vehicle.body.half.z - halfLength - rules.queueStop;
    if (left > sight || left < -behind || Math.abs(lateral - vehicle.lateral) > halfWidth + vehicle.body.half.x + room) continue;
    pace = Math.min(pace, Math.sqrt(2 * brake * Math.max(0, left)));
  }
  const across = Math.abs((traffic.riderLateral ?? Number.POSITIVE_INFINITY) - vehicle.lateral);
  if (across > rules.riderWidth) return { lane, pace };
  const gap = (traffic.riderDistance - vehicle.distance) * direction - vehicle.body.half.z - rules.queueStop;
  if (gap <= -rules.queueStop) return { lane, pace };
  if (direction > 0 && gap < rules.followRider[1]) {
    const share = clamp((gap - rules.followRider[0]) / (rules.followRider[1] - rules.followRider[0]), 0, 1);
    pace = Math.min(pace, traffic.riderSpeed + (vehicle.speed - Math.min(vehicle.speed, traffic.riderSpeed)) * share);
  } else if (direction < 0 && gap < rules.oncomingAlarm) {
    pace = Math.min(pace, rules.oncomingCrawl);
    lane += rules.oncomingDodge;
  }
  return { lane, pace };
};

function roadTerrain(track: Track): Terrain {
  return {
    height: () => 0,
    barrier: (along) => ({ at: railOffset(track, COURSE_RELIEF, stationOf(along)), top: ROAD_TRAFFIC.railTop, depth: ROAD_TRAFFIC.railDepth }),
  };
}

export function createRoadTraffic(track: Track, random: TrafficRandom) {
  const terrain = roadTerrain(track), curvatureAt = (distance: number): number => sampleAt(track, Math.round(distance / track.spacing)).curvature;
  const rate = (vehicle: Vehicle) => foldPatch(track, mod(vehicle.distance, track.length), vehicle.lateral)?.rate ?? 1;
  let shut = false;
  const closed = (): boolean => shut;
  return {
    fill(riderDistance: number, closest: number = ROAD_TRAFFIC.firstSpawn): Traffic {
      shut = false;
      return createTraffic(riderDistance, random, ROAD_TRAFFIC.count, { twoWay: true, lanes: [-ROAD_TRAFFIC.lane, ROAD_TRAFFIC.lane], course: { place: placing(closest, closed), gone: leaving(closed), order, rate } });
    },
    close(): void { shut = true; },
    step(traffic: Traffic, riderDistance: number, riderLateral: number, dt: number): Launch[] {
      traffic.riderLateral = riderLateral;
      return stepTraffic(traffic, riderDistance, dt, random, terrain, curvatureAt);
    },
  };
}
