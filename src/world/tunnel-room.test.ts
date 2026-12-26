import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { COURSE_METRES, STATION } from '../../sim/mirage/course.ts';
import { tunnelShelter, WAVES } from '../../sim/mirage/world.ts';
import { BARE, coatFragment, createCoatUniforms } from './car-coat.ts';
import { TUNNEL, vaultPoint } from './mirage/tunnel.ts';
import { LAMPS } from './mirage/finish.ts';
import { lampNear } from './mirage/lamps.ts';
import { leaveRoom, lightRoom, ROOM, roomPools, roomPoolsFor, roomTurned, tunnelRoom } from './tunnel-room.ts';

test('the lamps that paint and panels mirror hang where the tunnel hangs its lamps', () => {
  const { strips, bulkheads, sodium } = ROOM, [strip = 0] = TUNNEL.stripAngles;
  for (const [lamp, angle, inset] of [[strips, strip, 0.3], [bulkheads, TUNNEL.bulkhead.angle, 0.27], [sodium, TUNNEL.lampAngle, 0.32]] as const) {
    const { lateral, y } = vaultPoint(angle, inset);
    assert.ok(Math.hypot(lamp.at[0] - lateral, lamp.at[1] - y) < 0.03, `${lamp.at} for ${lateral}, ${y}`);
  }
  assert.deepEqual([strips.half, strips.every], [[TUNNEL.strip.size[0] / 2, TUNNEL.strip.size[2] / 2], TUNNEL.strip.every]);
  assert.deepEqual(bulkheads.half, [TUNNEL.bulkhead.lens[0] / 2, TUNNEL.bulkhead.lens[2] / 2]);
  assert.deepEqual([ROOM.wall, ROOM.band, ROOM.rise], [TUNNEL.wall, TUNNEL.bandTop, TUNNEL.rise]);
});

test('the light on the walls and on the cars comes from where the lamps hang', () => {
  assert.deepEqual([LAMPS.spacing, LAMPS.strips.spacing], [ROOM.sodium.every, ROOM.strips.every]);
  for (const station of [420, 500, 580]) for (const which of [0, 1] as const) {
    const past = (lampNear(station, which).station - STATION.tunnelFrom) / LAMPS.spacing;
    assert.ok(Math.abs(past - Math.floor(past) - 0.5) < 1e-9, `${past}`);
  }
});

test('headlights show on the dark amber road, hardly on the bright white one, and as before everywhere else', () => {
  const inside = (front: number, share = 1): number => {
    lightRoom(500, front, share);
    return roomPools();
  };
  assert.ok(Math.abs(inside(400) - ROOM.pools.amber) < 1e-9 && Math.abs(inside(700) - ROOM.pools.white) < 1e-9 && ROOM.pools.white < ROOM.pools.amber && ROOM.pools.amber < 0.5);
  for (let front = 400; front < 700; front++) assert.ok(Math.abs(inside(front + 1) - inside(front)) < 0.01);
  assert.equal(inside(700, 0), 1);
  leaveRoom();
  assert.deepEqual([roomTurned(), roomPools()], [0, 1]);
});

test('the headlights of every car dim by where that car is, not by where the player is', () => {
  const { trigger, from, rate } = WAVES.tunnel, middle = (STATION.tunnelFrom + STATION.tunnelTo) / 2, before = STATION.tunnelFrom - 80, after = STATION.tunnelTo + 80;
  const enter = (station: number): void => lightRoom(station, from + (station - trigger) * rate, tunnelShelter(station));
  enter(middle);
  assert.ok(Math.abs(roomPoolsFor(middle) - roomPools()) < 1e-9 && roomPools() < 0.5, 'beside the player');
  for (const outside of [before, after, 1800]) assert.equal(roomPoolsFor(outside), 1, `${outside}`);
  assert.ok(Math.abs(roomPoolsFor(middle + COURSE_METRES * 2) - roomPoolsFor(middle)) < 1e-9, 'on every lap');
  for (let station = before; station < after; station++) assert.ok(Math.abs(roomPoolsFor(station + 1) - roomPoolsFor(station)) < 0.06, `${station}`);
  enter(before);
  assert.ok(roomPools() === 1 && Math.abs(roomPoolsFor(middle) - ROOM.pools.amber) < 1e-9, 'a rival ahead drives in the amber light already');
  leaveRoom();
  assert.equal(roomPoolsFor(middle), 1, 'the other courses have no tunnel there');
});

test('every car mirrors the one tunnel, and outside it nobody pays for the mirror', () => {
  const own = createCoatUniforms(), rival = createCoatUniforms(), { trigger, from, rate } = WAVES.tunnel;
  assert.equal(own.uCarRoom, rival.uCarRoom);
  assert.equal(own.uCarRoom, tunnelRoom);
  for (const station of [STATION.tunnelFrom - 60, STATION.tunnelTo + 60]) {
    lightRoom(station, from + (station - trigger) * rate, tunnelShelter(station));
    assert.equal(tunnelRoom.value.z, 0, `${station}`);
  }
  const middle = (STATION.tunnelFrom + STATION.tunnelTo) / 2;
  lightRoom(middle, from + (middle - trigger) * rate, tunnelShelter(middle));
  assert.ok(tunnelRoom.value.z === 1 && tunnelRoom.value.x === middle - STATION.tunnelFrom && tunnelRoom.value.y > tunnelRoom.value.x, 'the panels ahead of the car have turned by then');
  leaveRoom();
  const seen = coatFragment(THREE.ShaderLib.physical.fragmentShader, BARE), block = seen.indexOf('if (uCarRoom.z > 0.0) {');
  assert.ok(block > 0 && seen.indexOf('roomSeen(vRest') > block && seen.indexOf('bodyGlow = bodyLamps;') > block, 'the plain parts without a clear coat take the lamps too');
});
