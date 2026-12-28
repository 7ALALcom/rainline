import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import { VOYAGE } from '../../../sim/mirage/voyage.ts';
import { SEAMS } from './seam-plan.ts';
import { coverAt, createSeamVeil, SEAM_LOOK, WASH, type Cover } from './seams.ts';
import { realmShown } from './voyage-world.ts';

const fresh = (): Cover => ({ kind: 'wash', share: 0, line: 0 }), DIVING = 40, ASHORE = 60;

test('the light at the centre stays behind the drill in both chase views', () => {
  const veil = createSeamVeil();
  veil.update(VOYAGE.centre, ASHORE, 84, 1 / 60, 16 / 9, false);
  assert.equal(veil.share, 1);
  assert.equal(veil.mesh.material.uniforms['uDistance']?.value, SEAM_LOOK.glare.depth);
  assert.ok(veil.mesh.material.depthTest && SEAM_LOOK.glare.depth > 20 && SEAM_LOOK.glare.heart[0] < 2);
  veil.dispose();
});

test('the picture is covered whenever the voyage changes its world', () => {
  const cover = fresh();
  let last = realmShown(WASH.until, SEA_LEVEL - 20);
  for (let v = WASH.until; v < VOYAGE.metres; v += 0.5) {
    const shown = realmShown(v, SEA_LEVEL - 20);
    if (shown !== last) assert.equal(coverAt(v, ASHORE, cover).share, 1, `${last} to ${shown} at ${v} m`);
    last = shown;
  }
  for (const { at } of SEAMS) assert.equal(coverAt(at, ASHORE, cover).share, 1, `${at} m`);
});

test('the waterline climbs over the lens as the camera sinks and has closed it when the sea takes over', () => {
  const cover = fresh();
  assert.equal(coverAt(DIVING, SEA_LEVEL + WASH.rises + 0.01, cover).share, 0);
  let line = -WASH.edge;
  for (let above = WASH.rises - 0.01; above > 0; above -= 0.01) {
    coverAt(DIVING, SEA_LEVEL + above, cover);
    assert.ok(cover.kind === 'wash' && cover.share === 1 && cover.line >= line, `${above.toFixed(2)} m above the water`);
    line = cover.line;
  }
  coverAt(DIVING, SEA_LEVEL, cover);
  assert.ok(cover.share === 1 && cover.line === WASH.edge);
});

test('the bubbles clear step by step under water and leave nothing behind', () => {
  const cover = fresh();
  let share = 1;
  for (let deep = 0; deep < WASH.clears; deep += 0.05) {
    coverAt(DIVING, SEA_LEVEL - deep, cover);
    assert.ok(cover.share <= share && share - cover.share < 0.03, `${deep.toFixed(2)} m deep`);
    share = cover.share;
  }
  assert.equal(coverAt(DIVING, SEA_LEVEL - WASH.clears, cover).share, 0);
});
