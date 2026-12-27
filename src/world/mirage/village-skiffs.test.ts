import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import { buildTrack, locate } from '../../../sim/track.ts';
import { KINDS, villageBoats } from './anchorages.ts';
import { clearOfLine, seaLine } from './sea-line.ts';
import { Solid } from './solid.ts';
import { beamAt, floats, laySkiffs, railAt, skiffParts, skiffPlaces, SKIFFS } from './village-skiffs.ts';
import { edgeAt, KIT_FORMS, VILLAGE, villageHouses } from './village-plan.ts';
import { headingAt, STUFF, WORKS } from './village-works.ts';

const track = buildTrack(MIRAGE_COAST), places = skiffPlaces(track);

test('a small boat is pointed at both ends, widest in the middle and higher at the bow', () => {
  assert.ok(beamAt(0) === 0 && beamAt(1) === 0 && beamAt(0.5) * 2 === SKIFFS.shape.wide);
  assert.ok(railAt(1) > railAt(0.5) + 0.2 && railAt(0) === railAt(1));
});

test('hull, inside, rim and benches have sound faces and normals', () => {
  for (const [name, part] of Object.entries(skiffParts())) {
    const position = part.getAttribute('position'), normal = part.getAttribute('normal');
    assert.ok(position.count > 12, name);
    for (let i = 0; i < position.count; i++) {
      assert.ok([position.getX(i), position.getY(i), position.getZ(i)].every(Number.isFinite), name);
      assert.ok(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) > 0.5, `${name} ${i}`);
    }
  }
});

test('the hull shows its outside to the water and its inside to the sky', () => {
  const { outside, inside } = skiffParts(), middle = (part: typeof outside, up: number): number => {
    const position = part.getAttribute('position'), normal = part.getAttribute('normal');
    let sum = 0;
    for (let i = 0; i < position.count; i++) if (Math.abs(position.getZ(i)) < 0.8) sum += normal.getX(i) * Math.sign(position.getX(i)) * up;
    return sum;
  };
  assert.ok(middle(outside, 1) > 0 && middle(inside, -1) > 0);
});

test('floating boats lie in the water, off the wall, clear of the way and of each other', () => {
  const line = seaLine(track), afloat = places.filter(floats), { long } = SKIFFS.shape;
  assert.ok(afloat.length > 12);
  for (const { skiff: [, station, , , size], x, y, z } of afloat) {
    const spot = locate(track, x, z, null), where = String(station);
    assert.ok(y < SEA_LEVEL && y + railAt(0.5) * size > SEA_LEVEL + 0.35, where);
    assert.ok(edgeAt(spot.progress) - spot.lateral > 0.8 * size, where);
    assert.ok(clearOfLine(line, x, z), where);
    for (const other of afloat) if (other.x !== x) assert.ok(Math.hypot(other.x - x, other.z - z) > 1.9 || Math.abs(other.skiff[1] - station) > 5, `${where} touches ${other.skiff[1]}`);
    for (const boat of villageBoats(track)) {
      const dx = x - boat.x, dz = z - boat.z, aside = Math.abs(dx * Math.cos(boat.yaw) - dz * Math.sin(boat.yaw)), ahead = Math.abs(dx * Math.sin(boat.yaw) + dz * Math.cos(boat.yaw));
      assert.ok(aside > KINDS.fisher.half * boat.size + 0.8 * size || ahead > KINDS.fisher.stern * boat.size + long / 2 * size, `${where} lies in a fishing boat`);
    }
  }
});

test('the skiff in the cove lies in front of the boat arches past the end of the quay', () => {
  const coves = places.filter(({ skiff: [lying] }) => lying === 'cove'), shed = villageHouses(track).find(({ row }) => row === 'climb');
  assert.ok(coves.length === 1 && shed);
  for (const { skiff: [, station, , , size], x, z } of coves) {
    const form = KIT_FORMS[shed.kind], dx = x - shed.x, dz = z - shed.z, across = dx * Math.cos(shed.yaw) - dz * Math.sin(shed.yaw), out = dx * Math.sin(shed.yaw) + dz * Math.cos(shed.yaw);
    assert.ok(form && station > VILLAGE.until && across > -form.left && across < form.right);
    const clear = out - form.front - WORKS.base.front;
    assert.ok(clear > SKIFFS.shape.wide / 2 * size && clear < SKIFFS.shape.long, clear.toFixed(2));
  }
});

test('only floating boats rock, each to its own beat', () => {
  const solid = new Solid(), beats = new Set<number>();
  laySkiffs(solid, track);
  for (let i = 0; i < solid.count; i++) {
    const beat = solid.tags[i * 4 + 3] ?? -1;
    assert.ok(solid.tags[i * 4] === STUFF.paint && beat >= 0 && beat < 1);
    beats.add(beat);
  }
  assert.equal(beats.size, places.filter(floats).length + 1);
  assert.ok(solid.count / 3 < 7000, String(solid.count / 3));
  assert.ok(Number.isFinite(headingAt(track, 1900)));
});
