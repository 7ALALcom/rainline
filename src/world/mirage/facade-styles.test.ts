import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LIFE } from './facade-life.ts';
import { glassShare, lampLevel, meanLevel, STYLE_NAMES, STYLES } from './facade-styles.ts';

test('the mean brightness of the rooms is the one a melted tower takes', () => {
  for (const levels of [LIFE.office.floor, LIFE.office.desk, LIFE.home.levels]) {
    let sum = 0;
    for (let i = 0; i < 5000; i++) sum += lampLevel(levels, (i + 0.5) / 5000);
    assert.ok(Math.abs(sum / 5000 - meanLevel(levels)) < 0.002);
  }
});

test('a curtain wall is nearly all glass and a stone house mostly wall', () => {
  assert.ok(glassShare(STYLES.curtain) > 0.75 && glassShare(STYLES.stone) < 0.3);
  for (const name of STYLE_NAMES) assert.ok(glassShare(STYLES[name]) > 0 && glassShare(STYLES[name]) < 1, name);
});
