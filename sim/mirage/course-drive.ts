import { CAR, moveAlongTrack, type CarInput, type CarState } from '../car.ts';
import { finishCarStep } from '../coastline/drive.ts';
import type { Fixtures } from '../coastline/fixtures.ts';
import { STRADA, type Garage } from '../coastline/garage.ts';
import { createCircuitDrive } from '../coastline/race.ts';
import { clamp, damp, lerp, mod, wrapAngle } from '../math.ts';
import { frameAlong, locate, sampleAt, type Track } from '../track.ts';
import { clearParts, craftKindAt, craftParts, createCraft, FLOAT, FLY, glide, seaRide, SPECK, stepBoat, stepPlane, type CraftPlace } from './craft.ts';
import { settleHump } from './hump.ts';
import { foldPatch } from './fold-ride.ts';
import { flightHeight, GORE, overFork, SKY, createWays, type Way, type WayName, type Ways } from './sky-way.ts';
import { voyageAlong } from './voyage-path.ts';
import { stepVoyage, voyageLead, voyageYaw, type VoyageLead } from './voyage-ride.ts';
import { createVoyageWay, voyageFits, type VoyageWay } from './voyage-way.ts';
import { clearKit, MARK, VOYAGE, voyageKind, voyagePace, voyageParts } from './voyage.ts';

export const HAND_OVER = { leastSpeed: 34, yawRate: 5, leadRate: 7, steerRate: 11, crabRate: 3.5, tangled: 0.3, slack: 3 } as const;

export type CourseDrive = Awaited<ReturnType<typeof createCourseDrive>>;

const straightOn = (track: Track): Way => ({ name: 'bridge', track, toMain: (along) => along, fromMain: (station) => station });

export async function createCourseDrive(road: Track, branches: boolean, garage: Garage = STRADA) {
  const ways: Ways | null = branches ? createWays(road) : null, home = ways?.bridge ?? straightOn(road);
  const inner = await createCircuitDrive(home.track, garage, branches ? foldPatch : undefined), { ride } = inner, craft = createCraft();
  const place: CraftPlace = { along: 0, lateral: 0, speed: 0, drift: 0 }, frame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  const nose: VoyageLead = { turn: 0, rise: 0 };
  let way: Way = home, afloat = false, askew = 0, swum = 0, trip: VoyageWay | null = null, finish: number | null = null, open = false, landed = Number.NaN;

  const voyage = (): VoyageWay => (trip ??= createVoyageWay(road, (ways ?? { sky: home }).sky));
  const stationOf = (car: CarState): number => way.toMain(car.progress);

  function settle(car: CarState): void {
    const metres = way.raced?.(car.progress) ?? stationOf(car);
    car.distance = metres + road.length * Math.round((car.distance - metres) / road.length);
  }

  function turnInto(car: CarState, next: Way): void {
    if (next === way) return;
    const near = Math.round(next.fromMain(stationOf(car)) / next.track.spacing), spot = locate(next.track, car.x, car.z, near);
    car.trackIndex = spot.index;
    car.lateral = spot.lateral;
    car.progress = spot.progress;
    way = next;
  }

  function takeFork(car: CarState): void {
    if (!ways) return;
    const { sky, bridge } = ways;
    if (way === trip) {
      if (car.progress < VOYAGE.dives + VOYAGE.metres) return;
      turnInto(car, sky);
      landed = car.progress;
      return;
    }
    if (way === sky && open && craft.kind === 'boat' && car.progress >= VOYAGE.dives && car.progress < VOYAGE.dives + MARK.sinks && voyageFits(voyage(), car.distance, finish)) {
      turnInto(car, voyage());
      place.along = car.progress;
      place.lateral = car.lateral;
      return;
    }
    if (way === sky) {
      if (car.progress < SKY.parts - GORE.early - HAND_OVER.slack || car.progress >= SKY.merges || (overFork(car.progress) && car.lateral + ways.aside(car.progress) < ways.gore(car.progress).at)) turnInto(car, bridge);
      return;
    }
    const along = sky.fromMain(car.progress);
    if (overFork(along) && car.lateral > ways.gore(along).at) turnInto(car, sky);
  }

  const sailing = (): number => (craft.kind === 'boat' ? 1 : 0);
  const heading = (steer: number): number => (way === trip ? Math.atan2(frame.tx, frame.tz) + voyageYaw(place, nose) : seaHeading(steer));
  const seaHeading = (steer: number): number => Math.atan2(frame.tx, frame.tz) + Math.atan2(place.drift, Math.max(place.speed, 1)) * lerp(FLY.crab, FLOAT.crab, swum) + steer * FLOAT.lead * swum;

  function board(car: CarState): void {
    const { tx, tz, nx, nz } = sampleAt(way.track, car.trackIndex);
    place.along = car.progress;
    place.lateral = car.lateral;
    place.speed = Math.max(HAND_OVER.leastSpeed, car.vx * tx + car.vz * tz);
    place.drift = car.vx * nx + car.vz * nz;
    craft.kind = way === trip ? voyageKind(voyageAlong(place.along)) : craftKindAt(place.along);
    craft.y = ride.bodyY;
    craft.climb = ride.climb;
    craft.pitch = -Math.atan2(ride.climb, place.speed);
    craft.roll = craft.spin = craft.lead = 0;
    swum = sailing();
    frameAlong(way.track, place.along, frame);
    askew = wrapAngle(car.yaw - heading(car.steer));
    afloat = true;
  }

  function boosts(car: CarState, input: CarInput): boolean {
    const lit = car.boosting ? car.boost > 0 : car.boostCooldown <= 0 && car.boost >= CAR.boostMinToFire;
    return input.boost && input.throttle > 0 && lit;
  }

  function follow(car: CarState): void {
    const { track } = way, spot = locate(track, car.x, car.z, car.trackIndex), sample = sampleAt(track, spot.index);
    if (Math.abs(spot.lateral - place.lateral) + Math.abs(spot.progress - place.along) < SPECK) return;
    place.along = spot.progress;
    place.lateral = spot.lateral;
    place.speed = Math.max(place.speed * (1 - HAND_OVER.tangled), car.vx * sample.tx + car.vz * sample.tz);
    place.drift = car.vx * sample.nx + car.vz * sample.nz;
  }

  const slipHeight = (along: number): number => along < SKY.slipFrom ? Number.NEGATIVE_INFINITY : way.track.relief?.base(along) ?? 0;

  function sail(car: CarState, input: CarInput, dt: number, fixtures?: Fixtures): void {
    const { track } = way, { curvature } = sampleAt(track, Math.round(place.along / track.spacing)), boosting = boosts(car, input);
    car.steer = damp(car.steer, input.steer, HAND_OVER.steerRate, dt);
    const driven = { ...input, steer: car.steer };
    if (way !== trip) {
      craft.kind = craftKindAt(place.along);
      craftParts(place.along, craft.parts);
    }
    if (trip && way === trip) Object.assign(nose, stepVoyage(craft, place, voyageAlong(place.along), trip.path, driven, boosting, dt));
    else if (craft.kind === 'plane') stepPlane(craft, place, curvature, driven, boosting, dt);
    else {
      const floor = slipHeight(place.along);
      stepBoat(craft, place, curvature, floor, driven, boosting, dt);
      if (craft.y <= floor + SPECK) craft.climb = Math.max(craft.climb, ((track.relief?.base(place.along + 1) ?? 0) - floor) * place.speed);
    }
    glide(place, curvature, dt);
    craft.lead = damp(craft.lead, 1, HAND_OVER.leadRate, dt);
    swum = damp(swum, sailing(), HAND_OVER.crabRate, dt);
    askew = damp(askew, 0, HAND_OVER.yawRate, dt);
    frameAlong(track, place.along, frame);
    const x = frame.x + frame.nx * place.lateral, z = frame.z + frame.nz * place.lateral, yaw = heading(car.steer) + askew;
    car.vx = (x - car.x) / dt;
    car.vz = (z - car.z) / dt;
    car.yawRate = wrapAngle(yaw - car.yaw) / dt;
    car.x = x;
    car.z = z;
    car.yaw = car.yaw + wrapAngle(yaw - car.yaw);
    car.wallContact = false;
    car.impact = car.wallNx = car.wallNz = 0;
    Object.assign(ride, { bodyY: craft.y, climb: craft.climb, grounded: false, landingSpeed: 0, sunk: 0, rescued: false, guided: 0, flight: null });
    if (fixtures?.step(car, dt)) follow(car);
    car.trackIndex = mod(Math.round(place.along / track.spacing), track.samples.length);
    car.lateral = place.lateral;
    car.progress = place.along;
    car.drifting = false;
    finishCarStep(car, input, false, { boosting, steerCurve: car.steer, traction: 1, draft: 0 }, dt, false, garage.tune);
  }

  function land(car: CarState): void {
    afloat = false;
    inner.carry(car, way.track, craft.y, craft.climb, craft.pitch, craft.roll);
  }

  function step(car: CarState, input: CarInput, _circuit: Track, dt: number, wetness: number, fixtures?: Fixtures): void {
    takeFork(car);
    const away = way === trip && trip !== null, onSky = away || way === ways?.sky, aloft = away || (onSky && craftKindAt(car.progress) !== 'car');
    if (aloft && !afloat) board(car);
    if (!aloft && afloat) land(car);
    if (aloft) sail(car, input, dt, fixtures);
    else inner.step(car, input, way.track, dt, wetness, fixtures);
    if (!ways) return;
    if (!aloft) {
      craft.kind = 'car';
      craft.lead = damp(craft.lead, 0, HAND_OVER.leadRate, dt);
      craft.thrust = damp(craft.thrust, 0, HAND_OVER.leadRate, dt);
      craft.afloat = damp(craft.afloat, 0, HAND_OVER.leadRate, dt);
      craft.splash = damp(craft.splash, 0, FLOAT.splashFade, dt);
      clearKit(craft.kit);
      if (!onSky) landed = Number.NaN;
      if (onSky && car.progress >= landed) voyageParts(VOYAGE.metres + car.progress - landed, craft.parts, craft.kit);
      else if (onSky) craftParts(car.progress, craft.parts);
      else clearParts(craft.parts);
    }
    ride.craft = onSky ? craft : null;
    settle(car);
  }

  function reset(car: CarState): void {
    settleHump(car.distance);
    inner.reset(car, way.track);
    afloat = false;
    Object.assign(craft, createCraft(), { parts: craft.parts, kit: craft.kit });
    clearParts(craft.parts);
    clearKit(craft.kit);
    landed = Number.NaN;
    ride.craft = null;
    if (trip && way === trip) {
      const v = voyageAlong(car.progress);
      ride.craft = craft;
      ride.climb = 0;
      ride.grounded = false;
      voyageParts(v, craft.parts, craft.kit);
      Object.assign(nose, voyageLead(trip.path, v, nose));
      board(car);
      place.speed = Math.max(place.speed, voyagePace(v));
      ride.bodyY = craft.y = trip.path.floor(v);
      craft.lead = 1;
      return;
    }
    if (way !== ways?.sky) return;
    ride.craft = craft;
    craftParts(car.progress, craft.parts);
    const kind = craftKindAt(car.progress);
    if (kind === 'car') return;
    ride.climb = 0;
    ride.grounded = false;
    board(car);
    const water = seaRide(place.speed);
    ride.bodyY = craft.y = kind === 'plane' ? flightHeight(car.progress) : Math.max(slipHeight(car.progress), water);
    craft.afloat = kind === 'boat' && craft.y <= water + SPECK ? 1 : 0;
    craft.lead = 1;
  }

  function enter(car: CarState, name: WayName, inTrip: number = car.progress): void {
    const next = name === 'voyage' && ways ? voyage() : name === 'sky' && ways ? ways.sky : home, station = car.progress, { distance, vx, vz } = car;
    way = next;
    if (next === home) return;
    const along = next === trip ? VOYAGE.dives + clamp(inTrip, 0, VOYAGE.metres - 1) : next.fromMain(station), raced = next.raced?.(along);
    moveAlongTrack(car, next.track, along);
    Object.assign(car, { distance: raced ?? distance, vx, vz });
  }

  return {
    ways, home, ride, step, reset, enter, stationOf, dispose: inner.dispose,
    get trip(): VoyageWay | null { return trip; },
    get voyage(): VoyageWay | null { return way === trip ? trip : null; },
    plan(metres: number | null, opens = false): void { finish = metres; open = opens; },
    travels: (car: CarState): boolean => open && ways !== null && way !== trip && voyageFits(voyage(), car.distance + Math.max(0, ways.sky.toMain(VOYAGE.dives) - stationOf(car)), finish),
    prime: (): VoyageWay | null => (ways ? voyage() : null),
    sampleRide: (index: number, x: number, z: number, yaw: number) => inner.sampleRide(index, x, z, yaw, way.track),
    get way(): Way { return way; },
    get circuit(): Track { return way.track; },
  };
}
