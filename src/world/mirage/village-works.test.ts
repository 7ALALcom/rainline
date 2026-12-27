import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MIRAGE_COAST, WIDTH } from '../../../sim/mirage/course.ts';
import { DECK_HALF, SEA_LEVEL, SKY } from '../../../sim/mirage/sky-way.ts';
import { buildTrack, locate } from '../../../sim/track.ts';
import { seededRandom } from '../random.ts';
import { createFlight, planFlight } from './helicopter-flight.ts';
import { loadKit } from './kit.ts';
import { LAND_LOOK, type LandNote } from './land.ts';
import { openPack } from './pack.ts';
import { lineAway, seaLine } from './sea-line.ts';
import { Solid, type Triple } from './solid.ts';
import { along, edgeAt, KIT_FORMS, quayAt, spotAt, VILLAGE, villageHouses } from './village-plan.ts';
import { boulder, contactAt, layCoping, layVillage, mitres, moleLine, quayRings, sliceAt, STUFF, WORKS, type Post } from './village-works.ts';

const original = globalThis.fetch;
globalThis.fetch = async (url) => new Response(readFileSync(`public/${String(url)}`));
const kit = await loadKit('mirage/houses/houses.bin');
await MeshoptDecoder.ready;
globalThis.fetch = original;

const CHURCH = 8, ROTOR = 5.3, OVER = 2.4, track = buildTrack(MIRAGE_COAST), shape = (kind: number): THREE.BufferGeometry | undefined => kit.get(`house-${String(kind).padStart(2, '0')}-far`)?.[0]?.geometry, solid = new Solid(), pieces = piecesOf(layVillage(solid, track, shape)), { positions, normals, tags, colours, count } = solid;
const post = (x: number, z: number): Post => ({ station: 0, x, z, run: 0 });

function piecesOf(steps: Generator<void>): number[] {
  const laid: number[] = [];
  for (let before = 0, step = steps.next(); ; step = steps.next()) {
    laid.push(solid.count - before);
    before = solid.count;
    if (step.done) return laid;
  }
}

test('the stone is laid a piece at a time, and no piece is a third of the whole', () => {
  assert.equal(pieces.reduce((sum, corners) => sum + corners, 0), count);
  assert.ok(pieces.length > 6 && Math.max(...pieces) < count / 3, pieces.join(' '));
});

test('every stone has a sound face that knows which way it looks', () => {
  assert.ok(count % 3 === 0 && normals.length === positions.length && tags.length === count * 4 && colours.length === count * 3);
  assert.ok(positions.every(Number.isFinite) && normals.every(Number.isFinite) && colours.every((one) => one >= 0 && one <= 1));
  for (let i = 0; i < count; i++) assert.ok(Math.hypot(normals[i * 3] ?? 0, normals[i * 3 + 1] ?? 0, normals[i * 3 + 2] ?? 0) > 0.5, String(i));
  assert.ok(count / 3 < 16_000, `${count / 3} triangles`);
});

test('no stone lies on the road or in the way of the boat, and the walls reach down under the water', () => {
  const line = seaLine(track);
  let lowest = Infinity;
  for (let i = 0; i < count; i += 3) {
    const x = positions[i * 3] ?? 0, y = positions[i * 3 + 1] ?? 0, z = positions[i * 3 + 2] ?? 0;
    lowest = Math.min(lowest, y);
    assert.ok(lineAway(line, x, z, 1700, SKY.wheels) > 34 && lineAway(line, x, z, SKY.slipFrom, SKY.closes) > DECK_HALF * 2, `${x.toFixed(1)}, ${z.toFixed(1)}`);
    assert.ok(locate(track, x, z, null).lateral < -WIDTH.wall - 1, `${x.toFixed(1)}, ${z.toFixed(1)}`);
  }
  assert.ok(lowest < SEA_LEVEL - 2);
});

test('the walls close at their corners', () => {
  assert.deepEqual(mitres([post(0, 0), post(1, 0), post(2, 0)]).map(([x, z]) => [x + 0, z + 0]), [[0, 1], [0, 1], [0, 1]]);
  const [, corner] = mitres([post(0, 0), post(1, 0), post(1, 1)]);
  assert.ok(corner && Math.abs(corner[0] + 1) < 1e-9 && Math.abs(corner[1] - 1) < 1e-9, String(corner));
});

test('the footprint of every house in the plan is the one of its model', () => {
  KIT_FORMS.forEach((form, kind) => {
    const box = new THREE.Box3().setFromBufferAttribute(shape(kind)?.getAttribute('position') as THREE.BufferAttribute), where = `house ${kind}`;
    const over = [box.max.x - form.right, -box.min.x - form.left, box.max.z - form.front, -box.min.z - form.back], above = box.max.y - form.tall;
    assert.ok(over.every((metres) => metres > -0.01 && metres < 1.2), `${where} ${over.map((metres) => metres.toFixed(2)).join(' ')}`);
    assert.ok(above > 0 && above < (kind === CHURCH ? 3.4 : 2.05) && box.min.y < -6.9, `${where} ${above.toFixed(2)} ${box.min.y.toFixed(2)}`);
  });
});

test('a cut through a house gives its outline, looking outwards', () => {
  const cut = sliceAt(new THREE.BoxGeometry(4, 6, 2), 0.1);
  let round = 0;
  for (const [from, to, out] of cut) {
    round += Math.hypot(to[0] - from[0], to[1] - from[1]);
    assert.ok((from[0] + to[0]) * out[0] + (from[1] + to[1]) * out[1] > 0);
  }
  assert.ok(Math.abs(round - 12) < 1e-6, String(round));
});

test('the ground darkens where a wall meets it and nowhere else', () => {
  const houses = villageHouses(track), light = contactAt(houses), [house] = houses, form = house && KIT_FORMS[house.kind];
  assert.ok(house && form);
  const at = (off: number): number => light(house.x + Math.sin(house.yaw) * (form.front - WORKS.contact.eaves + off), house.ground, house.z + Math.cos(house.yaw) * (form.front - WORKS.contact.eaves + off));
  assert.ok(at(0.02) < 0.6 && at(0.6) > at(0.02) && at(4) === 1);
  assert.equal(light(house.x, house.ground + 9, house.z), 1);
  const [x, z] = spotAt(track, 1870, -45);
  assert.equal(light(x, quayAt(1870), z), 1);
});

test('the rocks are angular, closed and rest in the water around the mole and the ends of the quay', () => {
  const rock = boulder(seededRandom(3)), position = rock.getAttribute('position');
  assert.equal(position.count, 240);
  let least = Infinity, most = 0;
  for (let i = 0; i < position.count; i++) {
    const away = Math.hypot(position.getX(i), position.getY(i), position.getZ(i));
    least = Math.min(least, away);
    most = Math.max(most, away);
  }
  assert.ok(least > 0.45 && most < 1.25 && most / least > 1.15, `${least} ${most}`);
  const { from, to } = moleLine(track);
  for (const [station, lateral] of VILLAGE.rocks) {
    const [x, z] = spotAt(track, station, lateral), mole = Math.min(Math.hypot(x - from[0], z - from[1]), Math.hypot(x - to[0], z - to[1]));
    assert.ok(mole < 14 || station > VILLAGE.until - 6 || Math.abs(station - VILLAGE.from) < 4, `${station}`);
  }
});

test('the stones are tagged by what they are and the mole ends before the sea lane', () => {
  const kinds = new Set<number>();
  for (let i = 0; i < count; i++) kinds.add(tags[i * 4] ?? -1);
  assert.deepEqual([...kinds].sort(), [STUFF.rubble, STUFF.block, STUFF.slab]);
  const { to, long } = moleLine(track), { mole } = VILLAGE;
  assert.ok(long > 15 && long < 25 && edgeAt(1801) - mole.lateral[0] < mole.half);
  assert.ok(lineAway(seaLine(track), to[0], to[1], 1700, 2136) > 34 + mole.round);
});

test('the water meets the walls of quay and mole where the stones stand', () => {
  const { to } = moleLine(track), marks = quayRings(track).flat(), nearest = (x: number, z: number): number => {
    let least = Infinity;
    for (const ring of quayRings(track)) ring.forEach(([bx, bz], i) => {
      const [ax, az] = ring[(i + ring.length - 1) % ring.length] ?? [bx, bz], along = bx - ax, across = bz - az, share = Math.min(1, Math.max(0, ((x - ax) * along + (z - az) * across) / Math.max(along * along + across * across, 1e-6)));
      least = Math.min(least, Math.hypot(x - ax - along * share, z - az - across * share));
    });
    return least;
  };
  assert.ok(marks.length < 100, String(marks.length));
  for (let station: number = VILLAGE.from; station <= VILLAGE.until; station += 3) if (station < VILLAGE.slip.from - 1 || station > VILLAGE.slip.until + 1) {
    const off = nearest(...spotAt(track, station, edgeAt(station)));
    assert.ok(off < 0.12, `${station}: ${off.toFixed(2)}`);
  }
  assert.ok(Math.abs(nearest(...to) - VILLAGE.mole.half) < 0.05 || nearest(...to) < VILLAGE.mole.round);
});

test('no look along the edge of the quay gets into a stone', () => {
  const random = seededRandom(5), { coping } = WORKS, corner = [post(0, 0), { ...post(24, 0), run: 24 }, { ...post(24, -9), run: 33 }], row = new Solid();
  layCoping(row, corner, random, { ...coping, top: () => 0, colour: [1, 1, 1] });
  const mesh = new THREE.Mesh(row.geometry(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), ray = new THREE.Raycaster(), from = new THREE.Vector3(), way = new THREE.Vector3();
  let met = 0, inside = 0;
  for (let i = 0; i < 1600; i++) {
    from.set(random() * 40 - 8, 0.4 + random() * 3, 2 + random() * 14);
    way.set(random() * 24, -random() * coping.tall, random() * 0.06).sub(from).normalize();
    ray.set(from, way);
    const [hit] = ray.intersectObject(mesh);
    if (!hit?.normal) continue;
    met++;
    if (hit.normal.dot(way) > 0) inside++;
  }
  assert.ok(met > 1400 && inside <= 1, `${inside} of ${met}`);
});

test('the houses on the slope stand on masonry that is closed from under the water to the floor and leans back', () => {
  const stepped = villageHouses(track).filter(({ row }) => row === 'climb'), { front, batter } = WORKS.base, { tall } = WORKS.coping, { under, far, proud } = WORKS.arches, stone = new THREE.Mesh(solid.geometry(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), ray = new THREE.Raycaster(), start = 8;
  assert.equal(stepped.length, VILLAGE.climb.length);
  for (const [which, { kind, x, y, z, yaw, station }] of stepped.entries()) {
    const { left, front: wall } = KIT_FORMS[kind] ?? { left: 0, front: 0 }, sin = Math.sin(yaw), cos = Math.cos(yaw), at = (across: number, deep: number, up: number): THREE.Vector3 => new THREE.Vector3(x + across * cos + deep * sin, up, z - across * sin + deep * cos);
    const reachAt = (across: number, up: number): number => {
      ray.set(at(across, wall + start, up), new THREE.Vector3(-sin, 0, -cos));
      return start - (ray.intersectObject(stone)[0]?.distance ?? Number.POSITIVE_INFINITY);
    };
    for (const share of [-0.8, -0.4, 0, 0.4, 0.8]) for (let up = SEA_LEVEL - 2.4; up < y - 0.5; up += 0.35) {
      const open = under.some(({ house, across, half }) => house === which && Math.abs(share * left - across) < half + 0.01), reach = reachAt(share * left, up);
      assert.ok(reach > front + (y - tall - up) * batter - 0.1 - (open ? far : 0), `${station} at ${up.toFixed(1)}: ${reach.toFixed(2)}`);
    }
    for (const { across, half, spring } of under.filter(({ house }) => house === which)) {
      const up = SEA_LEVEL + spring;
      for (const share of [-0.94, -0.5, 0, 0.5, 0.94]) for (const height of [SEA_LEVEL + 0.1, SEA_LEVEL + spring / 2, up]) {
        ray.set(at(across + share * half, wall + front + (y - height) * batter + proud, height), new THREE.Vector3(-sin, 0, -cos));
        const deep = ray.intersectObject(stone)[0]?.distance ?? Number.POSITIVE_INFINITY;
        assert.ok(Math.abs(deep - far) < 0.05, `something stands ${deep.toFixed(2)} m inside the arch at ${station}, ${across}, ${share}`);
      }
    }
    ray.set(at(0, wall + front / 2, y + start), new THREE.Vector3(0, -1, 0));
    const ledge = start - (ray.intersectObject(stone)[0]?.distance ?? Number.POSITIVE_INFINITY);
    assert.ok(Math.abs(ledge) < 0.06, `${station}: ${ledge.toFixed(2)}`);
  }
});

test('the hillside stays under the water in every arch by the sea', () => {
  const land = openPack<LandNote>(Uint8Array.from(readFileSync(`public/${LAND_LOOK.file}`)).buffer, MeshoptDecoder), { half: reach, cells, low, high } = land.note, packed = land.part('vertices'), order = land.part('triangles'), metres = reach * 2 / cells, [mx, mz] = spotAt(track, 1930, -30);
  const corner = (at: number): Triple => [(packed[at * 4] ?? 0) * metres - reach, low + (packed[at * 4 + 1] ?? 0) / 65535 * (high - low), (packed[at * 4 + 2] ?? 0) * metres - reach], near: (readonly [Triple, Triple, Triple])[] = [];
  for (let i = 0; i < order.length; i += 3) {
    const face = [corner(order[i] ?? 0), corner(order[i + 1] ?? 0), corner(order[i + 2] ?? 0)] as const;
    if (Math.hypot(face[0][0] - mx, face[0][2] - mz) < 180) near.push(face);
  }
  const hill = (x: number, z: number): number => near.reduce((top, [a, b, c]) => {
    const area = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(area) < 1e-9) return top;
    const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / area, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / area;
    return u < 0 || v < 0 || u + v > 1 ? top : Math.max(top, u * a[1] + v * b[1] + (1 - u - v) * c[1]);
  }, Number.NEGATIVE_INFINITY);
  const { under, far, proud, end } = WORKS.arches, { front, batter } = WORKS.base, stepped = villageHouses(track).filter(({ row }) => row === 'climb');
  const bare = new Map<string, number>();
  const check = (x: number, z: number, where: string): void => {
    const top = hill(x, z);
    if (!Number.isFinite(top)) bare.set(where, (bare.get(where) ?? 0) + 1);
    assert.ok(top < SEA_LEVEL + 0.02, `${where}: ${(top - SEA_LEVEL).toFixed(2)} m over the water`);
  };
  for (const { house: which, across: middle, half } of under) {
    const house = stepped[which], form = house && KIT_FORMS[house.kind];
    assert.ok(house && form);
    for (const share of [-1, -0.5, 0, 0.5, 1]) for (const back of [0, 0.5, 1]) {
      const across = middle + share * half, deep = form.front + front + (house.y - SEA_LEVEL) * batter + proud - far * back, sin = Math.sin(house.yaw), cos = Math.cos(house.yaw);
      check(house.x + across * cos + deep * sin, house.z - across * sin + deep * cos, `arch ${middle} of ${house.station}`);
    }
  }
  for (const lateral of end.laterals) for (const share of [-1, -0.5, 0, 0.5, 1]) for (const before of [0.3, 1, 2]) check(...spotAt(track, end.station - before, lateral + share * end.half), `end arch ${lateral}`);
  assert.deepEqual([...bare], [[`end arch ${Math.min(...end.laterals)}`, 15]], 'only the outermost arch stands past the edge of the modelled land');
});

test('the arches behind the slip are open, and the wall beside them is closed', () => {
  const stone = new THREE.Mesh(solid.geometry(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), ray = new THREE.Raycaster(), { slip, ring } = WORKS.arches, { terrace } = VILLAGE;
  const depth = (station: number, up: number): number => {
    const [x, z] = spotAt(track, station, -36), [ix, iz] = spotAt(track, station, -20), wall = along(terrace.front, station);
    ray.set(new THREE.Vector3(x, quayAt(station) + up, z), new THREE.Vector3(ix - x, 0, iz - z).normalize());
    return (ray.intersectObject(stone)[0]?.distance ?? Number.POSITIVE_INFINITY) - (wall + 36);
  };
  for (const station of slip.stations) {
    for (const off of [-0.6, 0, 0.6]) assert.ok(Math.abs(depth(station + off, 0.8) - slip.far) < 0.35, `${station + off}: ${depth(station + off, 0.8).toFixed(2)}`);
    for (const off of [-1, 1]) assert.ok(Math.abs(depth(station + off * (slip.half + ring + 0.4), 0.8)) < 0.35, `${station + off * 2.3}: ${depth(station + off * (slip.half + ring + 0.4), 0.8).toFixed(2)}`);
  }
});

test('the helicopter passes over every roof and chimney with room to spare', () => {
  const plan = planFlight(track), tops = villageHouses(track).map(({ kind, x, y, z, yaw, station }) => {
    const position = shape(kind)?.getAttribute('position'), roof: [number, number, number][] = [];
    for (let i = 0; position && i < position.count; i++) if (position.getY(i) > 7) roof.push([x + position.getX(i) * Math.cos(yaw) + position.getZ(i) * Math.sin(yaw), y + position.getY(i), z - position.getX(i) * Math.sin(yaw) + position.getZ(i) * Math.cos(yaw)]);
    return { x, z, station, roof };
  });
  for (const pace of [30, 55, 75, 90]) {
    const flight = createFlight(plan);
    flight.place(1560, pace);
    for (let car = 1560; car < 2130; car += pace / 60) {
      flight.update(1 / 60, car, pace);
      const { state } = flight;
      for (const { x, z, station, roof } of tops) if (Math.hypot(x - state.x, z - state.z) < 16) for (const [rx, ry, rz] of roof) assert.ok(state.y - ry > OVER || Math.hypot(rx - state.x, rz - state.z) > ROTOR, `${station} at ${pace} m/s: ${(state.y - ry).toFixed(2)} m`);
    }
  }
});
