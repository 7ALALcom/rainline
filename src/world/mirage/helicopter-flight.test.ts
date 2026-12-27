import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { createCar, moveAlongTrack } from '../../../sim/car.ts';
import { clamp, mod, smoothstep, wrapAngle } from '../../../sim/math.ts';
import { deckHeight, MIRAGE_COAST, roadLift, STATION } from '../../../sim/mirage/course.ts';
import { FOLD, foldLift } from '../../../sim/mirage/fold.ts';
import { foldLamps, foldLots } from '../../../sim/mirage/fold-blocks.ts';
import { CROSSING, foldAt, foldStreetFrame } from '../../../sim/mirage/fold-ride.ts';
import { planRaceLine } from '../../../sim/mirage/race-line.ts';
import { nightPhase, worldAt } from '../../../sim/mirage/world.ts';
import { buildTrack, frameAlong, type TrackFrame } from '../../../sim/track.ts';
import { bareModel } from '../../../test/bare-model.ts';
import { CHASE, ChaseCamera } from '../../camera/chase-camera.ts';
import { BRIDGE } from './bridge-plan.ts';
import { planCity } from './city.ts';
import { DRESS, HOUSE_ROW, PLANT_ROW, POLE_ROW, ROCK_ROW, type DressNote } from './dress.ts';
import { streetlight } from './fold.ts';
import { DECK } from './fold-deck.ts';
import { foldHouse } from './fold-houses.ts';
import { foldMatrix, foldSideFrame } from './fold-layout.ts';
import { STREET } from './fold-street.ts';
import { coarseLocator, LAND, type Bearing } from './ground-plan.ts';
import { HELICOPTER } from './helicopter.ts';
import { createFlight, FLIGHT, loopCurve, planFlight, type FlightState } from './helicopter-flight.ts';
import { HELICOPTER_MODEL } from './helicopter-model.ts';
import { ROTOR_BLUR, ROTORS } from './helicopter-rotor.ts';
import type { KitNote } from './kit.ts';
import { LAND_LOOK, type LandNote } from './land.ts';
import { MONORAIL } from './monorail.ts';
import { planRail } from './night.ts';
import { openPack, type Pack } from './pack.ts';
import { createTileField } from './tiles.ts';

const MAP = { cell: 4, side: 480 }, HALF = MAP.cell * MAP.side / 2, ROTOR = 5.3, FRAME = 1 / 60;
const DECK_CLEARANCE = { metres: 1 };
const PICTURE = { wide: 16 / 9, across: 0.82, above: 0.85, below: -0.1 }, CAR = { gain: 12, brake: 26 };
const DISH = { x: 82, z: -113, clear: 40 }, ARCHES = { station: 2238, half: 14, right: -36, top: 26 }, BOATS = { from: 1700, to: 1900, masts: 5.3 };
const FLAT: readonly [tall: number, wide: number] = [0, 0];
const KITS = ['flora/agave', 'flora/bougain', 'flora/cypress', 'flora/olive', 'flora/scrub', 'flora/umbrella', 'flora/vine', 'houses/houses', 'poles/poles', 'rocks/rocks'];

await MeshoptDecoder.ready;
const track = buildTrack(MIRAGE_COAST), plan = planFlight(track), line = planRaceLine(track), locate = coarseLocator(track);

function open<Note>(path: string): Pack<Note> {
  const file = readFileSync(`public/${path}`);
  return openPack<Note>(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), MeshoptDecoder);
}

function groundMap(): Float32Array {
  const pack = open<LandNote>(LAND_LOOK.file), { half, cells, low, high } = pack.note, packed = pack.part('vertices'), corners = pack.part('triangles'), map = new Float32Array(MAP.side ** 2).fill(LAND.seaLevel), scale = half * 2 / cells;
  const corner = (i: number): readonly [number, number, number] => {
    const at = (corners[i] ?? 0) * 4, flat = (k: number): number => ((packed[at + k] ?? 0) * scale - half + HALF) / MAP.cell;
    return [flat(0), low + (packed[at + 1] ?? 0) / 65535 * (high - low), flat(2)];
  };
  const from = (...values: number[]): number => Math.max(0, Math.floor(Math.min(...values))), to = (...values: number[]): number => Math.min(MAP.side - 1, Math.ceil(Math.max(...values)));
  for (let i = 0; i < corners.length; i += 3) {
    const [ax, ay, az] = corner(i), [bx, by, bz] = corner(i + 1), [cx, cy, cz] = corner(i + 2), turn = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(turn) < 1e-6) continue;
    for (let z = from(az, bz, cz); z <= to(az, bz, cz); z++) for (let x = from(ax, bx, cx); x <= to(ax, bx, cx); x++) {
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / turn, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / turn, w = 1 - u - v;
      if (Math.min(u, v, w) > -0.02) map[z * MAP.side + x] = Math.max(map[z * MAP.side + x] ?? 0, u * ay + v * by + w * cy);
    }
  }
  return map;
}

const ground = groundMap();
function groundUnder(x: number, z: number): number {
  let top = -Infinity;
  for (let j = Math.floor((z - ROTOR + HALF) / MAP.cell); j <= (z + ROTOR + HALF) / MAP.cell; j++) for (let i = Math.floor((x - ROTOR + HALF) / MAP.cell); i <= (x + ROTOR + HALF) / MAP.cell; i++) top = Math.max(top, ground[j * MAP.side + i] ?? 0);
  return top;
}

interface Standing {
  readonly x: number;
  readonly z: number;
  readonly top: number;
  readonly wide: number;
}

function standing(): Standing[] {
  const dress = open<DressNote>(DRESS.file), sizes = new Map<string, readonly [tall: number, wide: number]>();
  for (const kit of KITS) for (const { name, low, high } of open<KitNote>(`mirage/${kit}.bin`).note.pieces) {
    const known = sizes.get(name)?.[0] ?? 0, tall = high[1] ?? 0;
    if (tall > known) sizes.set(name, [tall, Math.max(high[0] ?? 0, high[2] ?? 0, -(low[0] ?? 0), -(low[2] ?? 0))]);
  }
  return ([['plants', PLANT_ROW], ['poles', POLE_ROW], ['houses', HOUSE_ROW], ['rocks', ROCK_ROW]] as const).flatMap(([part, row]) => {
    const values = dress.part(part), wide = Object.keys(row).length, names = dress.note[part];
    return Array.from({ length: values.length / wide }, (_, i): Standing => {
      const value = (k: number): number => values[i * wide + k] ?? 0, name = names[value(row.piece)] ?? '', scale = 'scale' in row ? value(row.scale) : 1, [tall, reach] = sizes.get(name) ?? sizes.get(`${name}-near`) ?? sizes.get(`${name}-mid`) ?? FLAT;
      return { x: value(row.x), z: value(row.z), top: value(row.y) + tall * scale, wide: Math.min(9, reach * scale) };
    });
  });
}

interface Moment extends FlightState {
  readonly station: number;
  readonly pace: number;
  readonly across: number;
  readonly above: number;
}

const frameAt = (station: number): TrackFrame => frameAlong(track, mod(station, track.length), { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });

function onPicture(station: number, pace: number, { x, y, z }: FlightState): { readonly across: number; readonly above: number } {
  const at = frameAt(station), next = frameAt(station + pace * CHASE.turnLookSeconds), heading = Math.atan2(at.tx, at.tz), look = heading + clamp(wrapAngle(Math.atan2(next.tx, next.tz) - heading), -CHASE.turnLookMax, CHASE.turnLookMax);
  const height = CHASE.height + pace * CHASE.heightPerSpeed, down = Math.atan2(height - CHASE.lookHeight, CHASE.distance + CHASE.lookAhead), half = Math.tan((CHASE.fov + CHASE.fovAtSpeed * smoothstep(CHASE.fovMinSpeed, CHASE.fovMaxSpeed, pace)) * Math.PI / 360);
  const dx = x - at.x + at.tx * CHASE.distance, dy = y - roadLift(station) - deckHeight(station) - height, dz = z - at.z + at.tz * CHASE.distance, ahead = dx * Math.sin(look) + dz * Math.cos(look), deep = Math.max(ahead * Math.cos(down) - dy * Math.sin(down), 0.01) * half;
  return { across: (dz * Math.sin(look) - dx * Math.cos(look)) / deep / PICTURE.wide, above: (dy * Math.cos(down) + ahead * Math.sin(down)) / deep };
}

function fly(speedAt: (station: number, clock: number) => number, laps: number, frame = FRAME): Moment[] {
  const flight = createFlight(plan), { state } = flight, moments: Moment[] = [];
  let along = 0, pace = 0;
  flight.place(0);
  for (let clock = 0; along < track.length * laps; clock += frame) {
    pace += clamp(speedAt(mod(along, track.length), clock) - pace, -CAR.brake * frame, CAR.gain * frame);
    along += pace * frame;
    const station = mod(along, track.length);
    flight.update(frame, station, pace, worldAt(station).shelter);
    moments.push({ ...state, station, pace, ...onPicture(station, pace, state) });
  }
  return moments;
}

const DRIVES: Readonly<Record<string, readonly Moment[]>> = {
  slow: fly((station) => line.speedAt(station) * 0.6, 1.1),
  race: fly((station) => line.speedAt(station), 2.1),
  boost: fly((station) => line.speedAt(station) * 1.25, 2.1),
  stops: fly((station, clock) => (clock % 19 > 13 ? 0 : line.speedAt(station)), 1.6),
  phone: fly((station) => line.speedAt(station) * 1.1, 1.1, 1 / 24),
};
const each = (check: (moment: Moment, name: string) => void): void => {
  for (const [name, moments] of Object.entries(DRIVES)) for (const moment of moments) check(moment, `${name} at ${moment.station.toFixed(0)}`);
};

test('a loop curve meets every stop and goes on smoothly over the start line', () => {
  const stops = [0, 7, 15, 22], values = [1, 4, -2, 3], curve = loopCurve(stops, values, 30);
  stops.forEach((stop, i) => assert.ok(Math.abs(curve(stop).value - (values[i] ?? 0)) < 1e-9));
  for (const at of [...stops, 30]) for (const part of ['value', 'slope', 'bend'] as const) assert.ok(Math.abs(curve(at - 1e-7)[part] - curve(at + 1e-7)[part]) < 1e-5, `${part} at ${at}`);
});

test('the driver can always see the helicopter on the open road', () => {
  each(({ station, across, above }, where) => {
    if (station > STATION.tunnelFrom && station < STATION.tunnelTo) return;
    assert.ok(Math.abs(across) < PICTURE.across && above < PICTURE.above && above > PICTURE.below, `${where}: ${across.toFixed(2)} across, ${above.toFixed(2)} up`);
  });
});

test('far chase keeps the helicopter in frame from the tunnel exit through the rising street', () => {
  for (const [name, moments] of Object.entries(DRIVES)) {
    const chase = new ChaseCamera(), eye = new THREE.PerspectiveCamera(CHASE.fov, PICTURE.wide, 0.1, 2000);
    const car = createCar(track), pixel = new THREE.Vector3();
    chase.startView('far');
    chase.course = track;
    for (const { station, pace, x, y, z } of moments) {
      moveAlongTrack(car, track, station);
      car.speed = car.forwardSpeed = pace;
      car.vx = pace * Math.sin(car.yaw);
      car.vz = pace * Math.cos(car.yaw);
      chase.setMode('chase', car);
      chase.route = { way: 'bridge', along: station, station, index: car.trackIndex, lateral: 0, height: 0, craft: null, ahead: 0, split: 0 };
      chase.update(eye, car, car.x, car.z, car.yaw, name === 'phone' ? 1 / 24 : FRAME);
      if (station < STATION.tunnelTo || station > FOLD.sweep[1]) continue;
      eye.updateMatrixWorld();
      pixel.set(x, y, z).project(eye);
      assert.ok(Math.abs(pixel.x) < PICTURE.across && Math.abs(pixel.y) < PICTURE.above && Math.abs(pixel.z) <= 1, `${name} at ${station.toFixed(0)}: ${pixel.toArray()}`);
    }
  }
});

test('it stays clear of the ground, the trees, the houses and the poles', () => {
  const things = standing();
  assert.ok(things.length > 10000);
  each((at, where) => assert.ok(at.y - groundUnder(at.x, at.z) > 7, `${where}: ${(at.y - groundUnder(at.x, at.z)).toFixed(1)} m over the ground`));
  for (const [name, moments] of Object.entries(DRIVES)) for (let i = 0; i < moments.length; i += 6) {
    const at = moments[i];
    if (at) for (const { x, z, top, wide } of things) {
      if (at.y - top > 2.4 || Math.hypot(x - at.x, z - at.z) > ROTOR + wide) continue;
      assert.fail(`${name} at ${at.station.toFixed(0)}: ${(at.y - top).toFixed(1)} m over something`);
    }
  }
});

async function sweptAircraft(): Promise<THREE.Sphere[]> {
  const model = await bareModel(`public/${HELICOPTER_MODEL.url}`), rotor = model.getObjectByName('Rotor'), tail = model.getObjectByName('TailRotor');
  assert.ok(rotor && tail);
  for (const name of HELICOPTER_MODEL.drawnByBlur) model.getObjectByName(name)?.removeFromParent();
  return [
    new THREE.Box3().setFromObject(model, true).getBoundingSphere(new THREE.Sphere()),
    new THREE.Sphere(rotor.position, (ROTORS.main.radius[1] + ROTOR_BLUR.rim[1]) * Math.hypot(1, ROTORS.main.cone)),
    new THREE.Sphere(tail.position, ROTORS.tail.radius[1] + ROTOR_BLUR.rim[1]),
  ];
}

test('the monorail assembles clear of the helicopter, rotors and tail on the low approach', async () => {
  const swept = await sweptAircraft(), { structure, holders, bulbs } = planRail(track);
  const pieces = [...structure, ...holders, ...bulbs], field = createTileField(pieces, new THREE.MeshBasicMaterial(), 'rise');
  const place = new THREE.Matrix4(), local = new THREE.Matrix4(), point = new THREE.Vector3();
  const box = new THREE.Box3(), size = new THREE.Vector3(), centre = new THREE.Vector3();
  let nearest = Infinity, at = '';
  each(({ station, x, y, z, pitch, yaw, roll }, where) => {
    if (station < STATION.tunnelTo || station > FOLD.closed) return;
    const origin = new THREE.Vector3(x, y, z), rotation = new THREE.Euler(pitch, yaw, roll, 'YXZ');
    field.update((tile) => nightPhase(station, tile.station, tile.delay));
    pieces.forEach((tile, i) => {
      const phase = nightPhase(station, tile.station, tile.delay);
      if (phase === 0) return;
      field.mesh.getMatrixAt(i, place);
      box.setFromCenterAndSize(centre, size.setFromMatrixScale(place));
      local.extractRotation(place).copyPosition(place).invert();
      for (const sphere of swept) {
        point.copy(sphere.center).applyEuler(rotation).add(origin).applyMatrix4(local);
        const gap = box.distanceToPoint(point) - sphere.radius;
        if (gap < nearest) { nearest = gap; at = `${where}, rail piece ${tile.station}`; }
      }
    });
  });
  assert.ok(Number.isFinite(nearest) && nearest >= DECK_CLEARANCE.metres, `${at}: ${nearest.toFixed(2)} m to the rail`);
});

test('the helicopter and both swept rotors keep a metre clear of the curling road, rails and pavements', async () => {
  const swept = await sweptAircraft();
  const steps = Math.ceil(CROSSING.length / DECK.segment);
  const rows = Array.from({ length: steps + 1 }, (_, i) => foldAt(i * CROSSING.length / steps));
  const poses = swept.map((sphere) => sphere.clone()), offset = new THREE.Vector3();
  let nearest = Infinity, at = '';
  each(({ station, x, y, z, pitch, yaw, roll }, where) => {
    if (station < FOLD.rise[0] || station > FOLD.sink[1]) return;
    const lift = foldLift(station), rotation = new THREE.Euler(pitch, yaw, roll, 'YXZ'), origin = new THREE.Vector3(x, y - lift, z);
    swept.forEach((sphere, i) => poses[i]?.center.copy(sphere.center).applyEuler(rotation).add(origin));
    for (const row of rows) for (const side of [-1, 0, 1]) {
      const { point, right, forward, normal, width } = side
        ? foldSideFrame(track, row, 0, station, side)
        : { ...foldStreetFrame(track, row, 0, station), width: track.wallOffset + DECK.curb };
      for (const sphere of poses) {
        offset.subVectors(sphere.center, point);
        const along = Math.max(0, Math.abs(offset.dot(forward)) - DECK.segment);
        if (along >= nearest + sphere.radius) continue;
        const across = offset.dot(right), up = offset.dot(normal);
        const outside = side ? Math.max(0, across * side - width, STREET.join - across * side) : Math.max(0, Math.abs(across) - width);
        const gap = Math.hypot(along, outside, Math.max(0, up - DECK.height, -STREET.depth - up)) - sphere.radius;
        if (gap < nearest) { nearest = gap; at = where; }
      }
    }
  });
  assert.ok(Number.isFinite(nearest) && nearest >= DECK_CLEARANCE.metres, `${at}: ${nearest.toFixed(2)} m to the road`);
});

test('the banking rotor and tail fan clear the houses and lamps as the streets rise, close and open again', async () => {
  const model = await bareModel(`public/${HELICOPTER_MODEL.url}`), rotor = model.getObjectByName('Rotor'), tail = model.getObjectByName('TailRotor');
  assert.ok(rotor && tail);
  const kit = open<KitNote>('mirage/houses/houses.bin'), sites = foldLots();
  const lots = sites.map((site, i) => {
    const { name, scale } = foldHouse(i, sites.length), bounds = new THREE.Box3();
    for (const piece of kit.note.pieces) if (piece.name.startsWith(`${name}-`)) {
      bounds.expandByPoint(new THREE.Vector3().fromArray(piece.low));
      bounds.expandByPoint(new THREE.Vector3().fromArray(piece.high));
    }
    assert.ok(!bounds.isEmpty(), name);
    return { site, bounds: bounds.applyMatrix4(new THREE.Matrix4().makeScale(...scale)) };
  });
  const lamp = streetlight(), bounds = new THREE.Box3();
  const unit = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(1, 1, 1));
  for (const part of [...lamp.frame, lamp.glass]) bounds.union(unit.clone().applyMatrix4(part));
  for (const site of foldLamps()) lots.push({ site, bounds });
  const { lag, most } = HELICOPTER.flap, flap = (rate: number): number => clamp(rate * lag, -most, most);
  const tip = ROTORS.main.radius[1] + ROTOR_BLUR.rim[1], fan = ROTORS.tail.radius[1] + ROTOR_BLUR.rim[1];
  const reach = (n: number): number => tip * (Math.sqrt(Math.max(0, 1 - n * n)) + Math.abs(n) * ROTORS.main.cone);
  const pose = new THREE.Matrix4(), local = new THREE.Matrix4(), point = new THREE.Vector3(), normal = new THREE.Vector3(), radius = new THREE.Vector3(), swept = new THREE.Box3();
  each(({ station, x, y, z, pitch, yaw, roll, pitchRate, rollRate }, where) => {
    if (station < FOLD.rise[0] || station > FOLD.sink[1]) return;
    const rotation = new THREE.Euler(pitch, yaw, roll, 'YXZ'), origin = new THREE.Vector3(x, y - foldLift(station), z);
    const hub = rotor.position.clone().applyEuler(rotation).add(origin), rear = tail.position.clone().applyEuler(rotation).add(origin);
    const axis = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(flap(pitchRate), 0, flap(rollRate))).applyEuler(rotation);
    for (const { site, bounds } of lots) {
      foldMatrix(track, site, station, pose);
      if (pose.determinant() === 0) continue;
      local.extractRotation(pose).copyPosition(pose).invert();
      normal.copy(axis).transformDirection(local);
      point.copy(hub).applyMatrix4(local);
      swept.set(point, point).expandByVector(radius.set(reach(normal.x), reach(normal.y), reach(normal.z)));
      assert.ok(!swept.intersectsBox(bounds) && bounds.distanceToPoint(point.copy(rear).applyMatrix4(local)) > fan, `${where}: ${site.plot ? 'house' : 'lamp'} at ${site.station} on ${site.across}`);
    }
  });
});

test('it stays clear of the city, the monorail, the bridge, the boats and the great things beside the road', () => {
  const { positions } = planCity(track).walls;
  const near = (at: Bearing, from: number, to: number): boolean => at.station > from && at.station < to;
  each(({ x, y, z }, where) => {
    const at = locate(x, z), over = y - roadLift(at.station);
    if (near(at, MONORAIL.start - 60, MONORAIL.last + 10) && Math.abs(at.lateral - MONORAIL.lateral) < ROTOR + 3) assert.ok(over - MONORAIL.rest - MONORAIL.body.tall > 5, `${where}: the monorail`);
    if (near(at, ...BRIDGE.anchors)) assert.ok(-at.lateral - BRIDGE.tower.spread[0] > ROTOR - 0.5, `${where}: the bridge`);
    if (near(at, BOATS.from, BOATS.to)) assert.ok(y - BOATS.masts > 3.5, `${where}: the masts`);
    if (near(at, ARCHES.station - ARCHES.half, ARCHES.station + ARCHES.half)) assert.ok(at.lateral < ARCHES.right || over > ARCHES.top + 5, `${where}: the arches`);
    assert.ok(Math.hypot(x - DISH.x, z - DISH.z) > DISH.clear, `${where}: the dish`);
  });
  for (const moments of Object.values(DRIVES)) for (let i = 0; i < moments.length; i += 40) {
    const at = moments[i];
    if (at) for (let k = 0; k < positions.length; k += 9) assert.ok((positions[k + 1] ?? 0) < at.y - 12 || Math.hypot((positions[k] ?? 0) - at.x, (positions[k + 2] ?? 0) - at.z) > 14, `the city at ${at.station.toFixed(0)}`);
  }
});

test('it flies like a machine with weight', () => {
  const { most, lean } = FLIGHT;
  for (const [name, moments] of Object.entries(DRIVES)) {
    const frame = name === 'phone' ? 1 / 24 : FRAME;
    moments.forEach((at, i) => {
      const before = moments[i - 1], where = `${name} at ${at.station.toFixed(0)}`;
      if (!before) return;
      assert.ok(Math.hypot(at.x - before.x, at.y - before.y, at.z - before.z) < (Math.hypot(before.vx, before.vy, before.vz) + most.hiddenPush * frame) * frame * 1.05 + 0.01, `${where}: a jump`);
      assert.ok(Math.hypot(at.vx - before.vx, at.vz - before.vz) < most.hiddenPush * frame * 1.01, `${where}: a push`);
      assert.ok(Math.abs(wrapAngle(at.yaw - before.yaw)) < most.turn * frame * 1.01 && Math.abs(at.roll - before.roll) < most.tilt * frame * 1.01 && Math.abs(at.pitch - before.pitch) < most.tilt * frame * 1.01, `${where}: a snap`);
      assert.ok(Math.abs(at.pitch) < lean.pitch * 1.1 && Math.abs(at.roll) < lean.roll * 1.1, `${where}: too far over`);
    });
  }
});

test('its nose drops when it speeds up and it leans into the bend', () => {
  const start = (DRIVES.race ?? []).slice(20, 90), bend = (DRIVES.race ?? []).filter(({ station }) => station > 1985 && station < 2085);
  assert.ok(Math.max(...start.map(({ pitch }) => pitch)) > FLIGHT.lean.pitch * 0.6);
  assert.ok(bend.length > 100 && bend.every(({ roll }) => roll > 0.33));
});

test('from the road it is seen from the side, so perspective never makes it look like a dive', () => {
  const frame: TrackFrame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }, steep = (DRIVES.race ?? []).map(({ station, x, y, z, yaw, pitch }) => {
    const car = frameAlong(track, station, frame), eye = roadLift(station) + 2.4;
    const seen = (along: number): readonly [number, number] => {
      const dx = x + Math.sin(yaw) * Math.cos(pitch) * along - car.x, dz = z + Math.cos(yaw) * Math.cos(pitch) * along - car.z;
      return [Math.atan2(dx, dz), Math.atan2(y - Math.sin(pitch) * along - eye, Math.hypot(dx, dz))];
    };
    const [noseWay, noseUp] = seen(5), [tailWay, tailUp] = seen(-7);
    return Math.atan2(tailUp - noseUp, Math.abs(wrapAngle(tailWay - noseWay)));
  });
  assert.ok(steep.length > 1000 && Math.max(...steep) < 0.4, `${Math.max(...steep).toFixed(2)}`);
});

test('it hovers almost still over a car that stands, and never quite', () => {
  const flight = createFlight(plan), xs: number[] = [];
  flight.place(1500);
  for (let i = 0; i < 1200; i++) {
    flight.update(FRAME, 1500, 0);
    xs.push(flight.state.x);
  }
  const range = Math.max(...xs) - Math.min(...xs);
  assert.ok(range > 0.2 && range < 2.5, `${range.toFixed(2)} m`);
  assert.ok(Math.abs(flight.state.pitch) < 0.05 && Math.abs(flight.state.roll) < 0.08);
});

test('a car that is put somewhere else finds it in its place there', () => {
  const flight = createFlight(plan);
  flight.place(300, 60);
  flight.update(FRAME, 1900, 0);
  const { x, y, z } = plan.at(1900);
  assert.deepEqual([flight.state.x, flight.state.y, flight.state.z], [x.value, y.value, z.value]);
  flight.place(2590, 60);
  flight.update(FRAME, 2591, 60);
  for (let along = 2592; along < 2620; along++) flight.update(FRAME, mod(along, track.length), 60);
  const at = plan.at(mod(2619, track.length));
  assert.ok(Math.hypot(at.x.value - flight.state.x, at.z.value - flight.state.z) < 6);
});
