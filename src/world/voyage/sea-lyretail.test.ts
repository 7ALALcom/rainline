import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lyretail } from './sea-lyretail.ts';

test('the mirrored anthias flanks and fins stay within the source photograph', () => {
  const shape = lyretail(), position = shape.getAttribute('position'), normals = shape.getAttribute('normal'), uv = shape.getAttribute('uv'), fins = shape.getAttribute('aFish');
  assert.equal(uv.count, position.count);
  assert.ok(shape.getIndex()?.count);
  let rays = 0;
  for (let i = 0; i < position.count; i++) {
    assert.ok(uv.getX(i) > 0 && uv.getX(i) < 1 && uv.getY(i) > 0 && uv.getY(i) < 1);
    assert.ok(Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i)) > 0.99);
    if (fins.getY(i) === 3) rays++;
  }
  assert.ok(rays > 30);
});
