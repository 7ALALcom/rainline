import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { createWayHints, WAY_WORDS } from './way-hints.ts';

test('a guided approach shows one destination and gives the choice back on the next approach', () => {
  withFakeDom(() => {
    for (const touch of [false, true]) {
      const hints = createWayHints(touch), rows = fake(hints.element).byClass('way-hint');
      const visible = (): string[] => rows.filter((row) => row.classes.has('on')).map((row) => row.textContent);
      hints.write('guided', false, true);
      assert.deepEqual(visible(), [WAY_WORDS.world + WAY_WORDS.assist]);
      hints.write(null, false);
      assert.deepEqual(visible(), []);
      hints.write('right', false);
      assert.deepEqual(visible(), [WAY_WORDS.left + WAY_WORDS.right]);
      hints.write(null, true);
      assert.deepEqual(visible(), [WAY_WORDS.tip[touch ? 1 : 0] + WAY_WORDS.rolls]);
    }
  });
});

test('the fork hint names both ways, marks the side the car is on and keeps it while it fades', () => {
  withFakeDom(() => {
    const hints = createWayHints(false), fork = fake(hints.element).byClass('fork')[0];
    assert.equal(fork?.classes.has('on'), false);
    hints.write('left', false);
    assert.equal(fork?.classes.has('on'), true);
    assert.equal(fork?.dataset['side'], 'left');
    assert.deepEqual(fork?.byClass('fork-side').map((side) => side.textContent), [WAY_WORDS.left, WAY_WORDS.right]);
    hints.write('right', false);
    assert.equal(fork?.dataset['side'], 'right');
    hints.write(null, false);
    assert.equal(fork?.classes.has('on'), false);
    assert.equal(fork?.dataset['side'], 'right');
  });
});

test('the left way is named after the trip round the world while that is open, and never changes its name in view', () => {
  withFakeDom(() => {
    const hints = createWayHints(false), left = (): string | undefined => fake(hints.element).byClass('fork-side')[0]?.textContent;
    hints.write('left', false, false);
    assert.equal(left(), WAY_WORDS.left);
    hints.write('right', false, true);
    assert.equal(left(), WAY_WORDS.left);
    hints.write(null, false, true);
    hints.write('left', false, true);
    assert.equal(left(), WAY_WORDS.world);
  });
});

test('the route prompt can fade and return in the same position on the other side of the sign', () => {
  withFakeDom(() => {
    const hints = createWayHints(false), fork = fake(hints.element).byClass('fork')[0];
    assert.ok(fork);
    hints.write('left', false);
    assert.ok(fork.classes.has('on'));
    hints.write(null, false);
    assert.ok(!fork.classes.has('on'));
    hints.write('right', false);
    assert.ok(fork.classes.has('on') && fork.dataset['side'] === 'right');
  });
});

test('the tip names the control the player has', () => {
  withFakeDom(() => {
    for (const touch of [false, true]) {
      const hints = createWayHints(touch), tip = fake(hints.element).byClass('tip')[0];
      hints.write(null, true);
      assert.equal(tip?.classes.has('on'), true);
      assert.match(tip?.textContent ?? '', touch ? /Drift/ : /Space/);
    }
  });
});
