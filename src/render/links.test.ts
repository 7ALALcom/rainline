import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLinks, LINKS } from './links.ts';

function program(polls: number) {
  const state = { asked: 0, read: 0 };
  return { state, isReady: () => ++state.asked > polls, getUniforms: () => { state.read++; return {}; } };
}

test('waiting covers every program there is, also those another batch asked for, and none that comes later', async () => {
  const all = [program(2), program(5)], waits: number[] = [], links = createLinks(() => all, (ms) => { waits.push(ms); return Promise.resolve(); }, () => 0);
  const ready = links.linked(), later = program(Number.POSITIVE_INFINITY);
  all.push(later);
  await ready;
  assert.ok(all.every((each) => each === later || each.isReady()));
  assert.deepEqual([later.state.asked, new Set(waits)], [0, new Set([LINKS.pollMs])]);
});

test('a program that never links does not hold the game back for ever', async () => {
  let clock = 0;
  await createLinks(() => [program(Number.POSITIVE_INFINITY)], (ms) => { clock += ms; return Promise.resolve(); }, () => clock).linked();
  assert.equal(clock, LINKS.longestMs);
});

test('linked programs move the opening bar in order without repeatedly polling completed programs', async () => {
  const all = [program(0), program(1), program(1), program(0)], shares: number[] = [];
  await createLinks(() => all, async () => undefined).linked((share) => shares.push(share));
  assert.deepEqual(shares, [0.25, 0.5, 1]);
  assert.deepEqual(all.map(({ state }) => state.asked), [1, 2, 2, 1]);
});

test('a linked program is read once, before it draws, and one still linking is left alone', () => {
  const quick = program(0), slow = program(1), links = createLinks(() => [quick, slow, {}]);
  links.read();
  assert.deepEqual([quick.state.read, slow.state.read], [1, 0]);
  links.read();
  assert.deepEqual([quick.state.read, slow.state.read], [1, 1]);
  assert.doesNotThrow(() => { createLinks(() => null).read(); });
});

test('a missed completion signal does not stall later batches and the shader can still be read', async () => {
  let clock = 0, ready = false;
  const late = { ...program(0), isReady: () => ready };
  const all = [late], links = createLinks(() => all, async (ms) => { clock += ms; }, () => clock);
  await links.linked();
  const next = program(1);
  all.push(next);
  await links.linked();
  links.read();
  assert.deepEqual([clock, next.state.read, late.state.read], [LINKS.longestMs + LINKS.pollMs, 1, 0]);
  ready = true;
  links.read();
  assert.equal(late.state.read, 1);
});
