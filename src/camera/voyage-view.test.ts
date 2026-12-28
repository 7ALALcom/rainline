import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SKY } from '../../sim/mirage/sky-way.ts';
import { MARK, VOYAGE, voyageRoom } from '../../sim/mirage/voyage.ts';
import { craftPace, craftShot, type CraftShot } from './craft-view.ts';
import { tightSide, tripJolt, voyageAir, VOYAGE_JOLTS, VOYAGE_ROOM, voyagePaceAt } from './voyage-view.ts';

const WIDE = 16 / 9, TALL = 0.46;
const blank = (): CraftShot => ({ distance: 0, height: 0, side: 0, aim: 0, ahead: 0, look: 0, turn: 0, fov: 0 });
const shotAt = (v: number, aspect = WIDE, away = true): CraftShot => ({ ...craftShot(VOYAGE.dives + v, aspect, blank(), false, false, away) });

test('the camera takes the trip over from the boat and gives it back to the road without a cut', () => {
  const before = shotAt(-0.01, WIDE, false), after = shotAt(0), landing = shotAt(VOYAGE.metres), road = { ...craftShot(VOYAGE.lands, WIDE, blank()) };
  for (const key of Object.keys(before) as (keyof CraftShot)[]) {
    assert.ok(Math.abs(before[key] - after[key]) < 0.06, `dive ${key} ${before[key]} ${after[key]}`);
    assert.ok(Math.abs(landing[key] - road[key]) < 0.75, `landing ${key} ${landing[key]} ${road[key]}`);
  }
});

test('the camera glides through all the scenes of the trip', () => {
  for (const aspect of [WIDE, TALL]) {
    let last = shotAt(0, aspect);
    for (let v = 1; v <= VOYAGE.metres; v += 1) {
      const now = shotAt(v, aspect);
      assert.ok(Math.abs(now.distance - last.distance) < (aspect === TALL ? 0.45 : 0.25) && Math.abs(now.side - last.side) < 0.2 && Math.abs(now.height - last.height) < 0.12 && Math.abs(now.fov - last.fov) < 0.7, `v ${v} aspect ${aspect}`);
      last = now;
    }
  }
});

test('Far Chase settles back over the reef once the submarine overtakes the whales', () => {
  const approach = shotAt(300), clear = shotAt(387);
  assert.ok(approach.side > 2);
  assert.ok(clear.side < -1 && clear.look < 0.3);
});

test('the camera stays inside the bore', () => {
  for (let v = MARK.bites + 40; v < 990; v += 5) assert.ok(Math.abs(shotAt(v).side) <= VOYAGE_ROOM.beside, `v ${v}`);
  assert.equal(tightSide(-3, 9), -3);
  assert.equal(tightSide(-5, 2), -VOYAGE_ROOM.beside);
});

test('the drill turns into view, then the chase centres on the choices ahead', () => {
  for (const aspect of [WIDE, TALL]) for (const mobile of [false, true]) {
    const shot = (v: number) => craftShot(VOYAGE.dives + v, aspect, blank(), mobile, false, true);
    assert.ok(shot(630).side > 3.3);
    for (const v of [800, 1100, 1300, 1510, 1800, 2020, 2330]) {
      const view = shot(v);
      assert.ok(view.side < 2.4 && view.height > 0.8 && view.aim < 0, String(v));
      if (v === 1510 || v === 2020) assert.ok(view.side < 0.5 && view.ahead > 3);
      assert.equal(craftShot(VOYAGE.dives + v, aspect, blank(), mobile, true, true).side, 0);
    }
  }
});

test('time slows down for the changes of the craft and nowhere below half speed', () => {
  let least = 1;
  for (let v = 0; v <= VOYAGE.metres; v += 1) least = Math.min(least, voyagePaceAt(v));
  assert.ok(least >= 0.5 && least < 0.6, `${least}`);
  for (const v of [300, 900, 1500, 2300, 3300, 4200, 4800]) assert.equal(voyagePaceAt(v), 1);
  assert.equal(craftPace(VOYAGE.dives + 40, 50, true), voyagePaceAt(40));
  assert.equal(craftPace(SKY.leaps - 200, 50), 1);
});

test('every knock of the trip is felt once', () => {
  const total = VOYAGE_JOLTS.places.reduce((sum, [, strength]) => sum + strength, 0);
  let felt = 0;
  for (let v = 0; v < VOYAGE.metres; v += 1.7) felt += tripJolt(v, v + 1.7);
  assert.ok(Math.abs(felt - total) < 1e-9);
  assert.equal(tripJolt(Number.NaN, MARK.bites), 0);
  assert.equal(tripJolt(0, MARK.bites), 0);
});

test('the soft camera floats only while the craft is away from the ground', () => {
  assert.equal(voyageAir(0), 0);
  assert.equal(voyageAir(VOYAGE.metres), 0);
  assert.equal(voyageAir(3000), 1);
  assert.ok(voyageRoom(3000) > voyageRoom(800));
});
