import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRest, yieldWhileLoading, REST, type Fences } from './gpu-rest.ts';

function card(polls: number) {
  const steps: string[] = [], state = { asked: 0, lost: false, clock: 0 };
  const gl: Fences = {
    SYNC_GPU_COMMANDS_COMPLETE: 0x9117, SYNC_STATUS: 0x9114, SIGNALED: 0x9119,
    finish: () => { steps.push('finish'); },
    fenceSync: () => { steps.push('fence'); return {} as WebGLSync; },
    flush: () => { steps.push('flush'); },
    getSyncParameter: () => (++state.asked >= polls ? 0x9119 : 0x9118),
    deleteSync: () => { steps.push('delete'); },
    isContextLost: () => state.lost,
  };
  const waits: number[] = [], rest = createRest(gl, (ms) => { waits.push(ms); state.clock += ms; return Promise.resolve(); }, () => state.clock);
  return { gl, steps, state, waits, rest };
}

test('a rest ends once the graphics card has finished everything it was given, and asks without blocking', async () => {
  const { steps, waits, rest } = card(5);
  await rest();
  assert.deepEqual(steps, ['fence', 'flush', 'delete']);
  assert.deepEqual(waits, Array.from({ length: 4 }, () => REST.pollMs));
});

test('a rest gives up after its longest wait, and at once when the graphics are lost', async () => {
  const stuck = card(Number.POSITIVE_INFINITY);
  await stuck.rest();
  assert.equal(stuck.state.clock, REST.longestMs);
  const lost = card(Number.POSITIVE_INFINITY);
  lost.state.lost = true;
  await lost.rest();
  assert.equal(lost.waits.length, 0);
  assert.deepEqual(lost.steps, []);
});

test('without a fence there is nothing to wait for', async () => {
  const { gl, waits } = card(1);
  await createRest({ ...gl, fenceSync: () => null }, () => { waits.push(0); return Promise.resolve(); })();
  assert.equal(waits.length, 0);
});

test('in a hidden tab, where timers crawl, the card is simply waited for', async () => {
  const { gl, steps, waits } = card(Number.POSITIVE_INFINITY);
  let yields = 0;
  await createRest(gl, (ms) => { waits.push(ms); return Promise.resolve(); }, () => 0, { hidden: () => true, yield: () => { yields++; return Promise.resolve(); } })();
  assert.deepEqual([steps, waits, yields], [['finish'], [], 1]);
});

test('building a voyage keeps its visible pacing and yields without chained timers when hidden', async () => {
  const seen: number[] = [];
  let hidden = false;
  const tab = { hidden: () => hidden, async yield() { seen.push(0); } };
  const wait = async (ms: number) => { seen.push(ms); };
  for (hidden of [false, true, true, false]) await yieldWhileLoading(12, tab, wait);
  assert.deepEqual(seen, [12, 0, 0, 12]);
});

test('a voyage behind the loading screen yields to the browser without delaying each chunk for a timer', async () => {
  const visits: string[] = [];
  const tab = { hidden: () => false, async yield() { visits.push('browser'); } };
  await yieldWhileLoading(0, tab, async () => { visits.push('timer'); });
  assert.deepEqual(visits, ['browser']);
});

test('a stalled fence drains once and later uploads yield without repeating the timeout', async () => {
  const { state, rest, steps } = card(Infinity);
  await rest();
  await rest();
  assert.deepEqual(steps, ['fence', 'flush', 'finish', 'delete', 'finish']);
  assert.equal(state.clock, REST.longestMs);
  state.clock += REST.retryMs;
  await rest();
  assert.deepEqual(steps.slice(-4), ['fence', 'flush', 'finish', 'delete']);
});

test('a quick upload yields to the browser without waiting on a throttled timer', async () => {
  const { waits, rest, steps } = card(1);
  await rest();
  assert.deepEqual(steps, ['fence', 'flush', 'delete']);
  assert.deepEqual(waits, []);
});
