import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { PLATE_WAVE } from '../../../sim/mirage/world.ts';
import { buildTrack } from '../../../sim/track.ts';
import { planPlates } from './ground.ts';
import { breaksAt, PLATE_DUST, PLATE_FLIP, PLATE_TAKES, planPlateDust, platesGone } from './plate-dust.ts';
import { platePhase, waveFront } from './road-plates.ts';

const track = buildTrack(MIRAGE_COAST), plates = planPlates(track), plan = planPlateDust(track, plates), { pace } = PLATE_DUST;

test('dust leaves a plate while it breaks, not before', () => {
  assert.ok(plan.puffs.length > 150 && plan.puffs.length < 220 && plan.clods.length === 0, `${plan.puffs.length} ${plan.clods.length}`);
  for (const plate of plates) {
    const late = plate.station + plate.delay, station = PLATE_WAVE.trigger + breaksAt(late) * pace;
    assert.ok(platePhase(waveFront(station - 0.2), plate) === 0 && platePhase(waveFront(station + 1), plate) > 0, `${late}`);
  }
  const dusty = plates.filter((_, at) => at % PLATE_DUST.every === PLATE_DUST.seed % PLATE_DUST.every);
  assert.equal(plan.puffs.length, dusty.length);
  plan.puffs.forEach(({ born, life, from: [x, , z] }, i) => {
    const plate = dusty[i];
    assert.ok(plate);
    const after = born - breaksAt(plate.station + plate.delay);
    assert.ok(after > 0 && after < PLATE_FLIP && born + life < PLATE_TAKES + 2.5 && life < 2.5, `${i} ${after}`);
    assert.ok(Math.hypot(x - plate.x, z - plate.z) <= plate.size[0] / 2 + 1e-6, 'it rises from its own plate');
  });
  assert.ok(PLATE_FLIP > 0.4 && PLATE_FLIP < 0.6, 'a plate takes half a second to turn over, long enough to be seen');
});

test('the wave runs from zero to one while the car drives, and rests on the other laps', () => {
  assert.deepEqual([platesGone(0), platesGone(PLATE_WAVE.trigger), platesGone(PLATE_WAVE.trigger + 200), platesGone(PLATE_WAVE.until)], [0, 0, 1, 0]);
  assert.ok(Math.abs(platesGone(PLATE_WAVE.trigger + PLATE_TAKES * pace / 2) - 0.5) < 1e-6);
});

test('dust is thin and stays low', () => {
  for (const { density, size, from, way } of plan.puffs) assert.ok(density < 0.7 && size[1] <= 5 && way[1] < 2 && from.every(Number.isFinite));
});
