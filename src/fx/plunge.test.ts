import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../sim/mirage/course.ts';
import { LAND } from '../world/mirage/ground-plan.ts';
import { createPlunge, PLUNGE } from './plunge.ts';

function sea() {
  const told: string[] = [], smoke = { ground: 0 };
  const plunge = createPlunge({ smoke, splash: () => void told.push('splash'), veil: (on) => void told.push(on ? 'dark' : 'light'), back: () => void told.push('back') });
  const sink = (seconds: number, inside = false): void => { for (let i = 1; i <= seconds * 120; i++) plunge.step({ sunk: i / 120, rescued: false }, inside); };
  return { told, smoke, plunge, sink };
}

test('a car that falls in is heard once, goes dark and is back with one message', () => {
  const { told, smoke, plunge, sink } = sea();
  plunge.step({ sunk: 0, rescued: false }, false);
  assert.deepEqual([told.length, smoke.ground], [0, 0]);
  sink(0.9);
  assert.equal(smoke.ground, PLUNGE.sea);
  assert.ok(Math.abs(PLUNGE.sea - LAND.seaLevel) < 0.1);
  plunge.step({ sunk: 0, rescued: true }, false);
  assert.deepEqual(told, ['splash', 'dark', 'light', 'back']);
  assert.equal(smoke.ground, 0);
});

test('the splash is seen before the screen goes dark, but nobody in the driver seat goes under water with open eyes', () => {
  const { told, sink } = sea(), driver = sea(), { dark } = PLUNGE;
  sink(dark.outside - 0.05);
  assert.deepEqual(told, ['splash']);
  driver.sink(0.05, true);
  assert.deepEqual(driver.told, ['splash', 'dark']);
  for (const { seconds } of MIRAGE_COAST.relief?.rescues ?? []) assert.ok(dark.outside > 0.35 && seconds - dark.outside >= 0.55, `${seconds} s leave no time to go dark`);
});

test('a car that is put back by hand while it sinks sees again at once, and can fall in once more', () => {
  const { told, smoke, plunge, sink } = sea();
  sink(0.6);
  for (let i = 0; i < 3; i++) plunge.step({ sunk: 0, rescued: false }, false);
  assert.deepEqual(told, ['splash', 'dark', 'light']);
  assert.equal(smoke.ground, 0);
  sink(0.2);
  plunge.step({ sunk: 0, rescued: false }, false);
  assert.deepEqual(told, ['splash', 'dark', 'light', 'splash'], 'it was not dark yet');
  sink(0.6);
  assert.deepEqual(told, ['splash', 'dark', 'light', 'splash', 'splash', 'dark']);
  assert.equal(smoke.ground, PLUNGE.sea);
});
