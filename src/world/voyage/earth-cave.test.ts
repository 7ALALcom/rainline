import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BEAMS, CAVE, clearsPath, CRACK, crackNear, DRUSES, plantCave, type Garden } from './earth-cave.ts';
import { gemMesh, gemShape } from './earth-gems.ts';
import { BORE, ROOMS, roomWall, sowing } from './earth-plan.ts';

function planted(share: number): Garden {
  const steps = plantCave(share);
  for (let step = steps.next(); ; step = steps.next()) if (step.done) return step.value;
}

test('between twelve and eighteen great beams lean across the cave and none stands in the lane', () => {
  const { great, small, roots } = planted(1), beams = great.filter(({ shape }) => shape < 2);
  assert.ok(BEAMS.length >= 12 && BEAMS.length <= 18);
  assert.equal(beams.length, BEAMS.length);
  assert.equal(roots.length, BEAMS.length + DRUSES.count);
  assert.ok(great.length > BEAMS.length * 12);
  for (const gem of [...great, ...small]) assert.ok(clearsPath(gem));
  for (const { tall, thick } of beams) assert.ok(tall > 8 && tall < 27 && thick > 0.6 && thick < 1.2, `${tall} by ${thick}`);
  assert.ok(planted(0.4).small.length < small.length * 0.6);
});

test('the crack of lava lies in the wall, away from the line of the drill', () => {
  for (const [v, angle] of CRACK.points) {
    const wide = roomWall(ROOMS.crystals, v, angle);
    assert.ok(wide > BORE.wide + 5);
    assert.ok(crackNear(Math.cos(angle) * wide, Math.sin(angle) * wide, v) < 1e-6);
  }
  assert.ok(crackNear(0, 0, ROOMS.crystals.to) > CRACK.wide);
});

test('a crystal is a closed convex body that stands on its root', () => {
  const { planes, tall } = gemShape(sowing(CAVE.seed), { tall: 12, taper: 0.02 }), { places } = gemMesh(planes);
  let high = 0, volume = 0;
  for (let i = 0; i < places.length; i += 3) {
    const x = places[i] ?? 0, y = places[i + 1] ?? 0, z = places[i + 2] ?? 0;
    for (const [px, py, pz, reach] of planes) assert.ok(x * px + y * py + z * pz <= reach + 1e-3);
    high = Math.max(high, z);
  }
  for (let i = 0; i < places.length; i += 9) {
    const [ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0, cx = 0, cy = 0, cz = 0] = places.slice(i, i + 9);
    volume += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
  }
  assert.ok(high > tall * 0.9 && high < tall * 1.3);
  assert.ok(volume > tall);
});
