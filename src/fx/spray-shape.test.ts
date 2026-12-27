import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FLOAT } from '../../sim/mirage/craft.ts';
import { SPRAY_SOURCES, THROW, THROW_GLSL, type SpraySource } from './spray-shape.ts';
import { HULLS } from './twin-hulls.ts';

const DT = 0.002;

function flight(up: number, drag: number): { readonly high: number; readonly lasts: number } {
  let y = 0.001, speed = up, high = 0, lasts = 0;
  while (y > 0) {
    speed -= (THROW.gravity + drag * speed) * DT;
    y += speed * DT;
    high = Math.max(high, y);
    lasts += DT;
  }
  return { high, lasts };
}

test('the spray starts at both sides of each hull, from its bow on where it cuts the water, and at the jets behind it, never in the gap between them', () => {
  const { tip, edge, skirt, stern } = SPRAY_SOURCES, { inner, outer, bow, stern: end, jet: { at: [x, y, z], radius } } = HULLS;
  assert.deepEqual([tip.from[0], tip.from[2], edge.from[0], edge.from[2]], [outer, bow[2], inner, bow[2]]);
  for (const source of [tip, edge, skirt]) assert.ok(source.line === 'hull' && source.to[2] >= end && (source.from[0] === inner || source.from[0] === outer));
  assert.match(THROW_GLSL, /first\.x = hullSide\(first\.x, first\.z\);/);
  assert.ok(stern.from[0] < x && stern.to[0] > x);
  for (const [px, py, pz] of [stern.from, stern.to]) {
    assert.ok(Math.hypot(px - x, py - y) < radius);
    assert.equal(pz, z);
  }
  for (const source of Object.values(SPRAY_SOURCES) as readonly SpraySource[]) assert.ok(source.from[2] >= source.to[2] && source.up[0] >= source.up[1]);
});

test('between the hulls the spray is low, is thrown inwards and falls before it crosses the middle', () => {
  const { from, to, out, up, drag } = SPRAY_SOURCES.edge, { high } = flight(up[0], drag);
  assert.ok(Math.max(...out) < 0 && high > 0.2 && high < 0.4, `${high}`);
  for (const [push, start] of [[out[0], from], [out[1], to]] as const) assert.ok(start[0] + push / drag > -0.001);
});

test('the sheets of a running boat stay under the eye behind it and leave it like a planing hull throws them, the crown of the splash stands well above them', () => {
  const { tip, skirt } = SPRAY_SOURCES, crown = flight(THROW.crown.up[1], THROW.crown.drag);
  for (const { up, drag, lasts } of [tip, skirt]) {
    const { high, lasts: falls } = flight(up[0], drag);
    assert.ok(high < 1.35, `${high}`);
    assert.ok(falls > lasts, `${falls}`);
    assert.ok(crown.high > flight(up[0] * THROW.pulse.range[1], drag).high * 1.3, `${crown.high}`);
  }
  for (const { out, carry } of [tip, skirt]) {
    const angle = Math.atan2(out[0], FLOAT.speed * (1 - carry[0])) * 180 / Math.PI;
    assert.ok(angle > 20 && angle < 36, `${angle}`);
  }
  assert.ok(crown.high > 2.4 && crown.high < 3.6, `${crown.high}`);
});

test('the rooster tail leaves the jets almost upright, stands higher than every sheet and begins some metres behind the boat, where the camera behind it looks past it', () => {
  const { tail, tip, edge, skirt } = SPRAY_SOURCES, { high } = flight(tail.up[0], tail.drag);
  for (const { up, drag } of [tip, edge, skirt]) assert.ok(high > flight(up[0], drag).high * 1.3, `${high}`);
  assert.ok(high < 3 && Math.max(...tail.out) < 2 && tail.from[2] < -2);
  assert.ok(tail.begins[0] * FLOAT.speed > 2 && tail.begins[1] < tail.lasts / 2);
  for (const { begins } of Object.values(SPRAY_SOURCES) as readonly SpraySource[]) assert.ok(begins[0] < begins[1]);
});

test('the splash is thrown to the sides and forward from the bow of each hull, low in front of the car and low behind it', () => {
  const { bow, side, aft, turn, front, back, carry } = THROW.crown;
  assert.deepEqual([bow[0], bow[2]], [HULLS.bow[0], HULLS.bow[2]]);
  assert.ok(side[0] > HULLS.outer && aft[0] >= HULLS.outer && aft[2] > HULLS.stern);
  assert.ok(turn[0] < 45 && turn[1] > 90 && carry[0] > carry[1]);
  assert.ok(front[0] > 0.4 && back[0] > 0.6);
  assert.doesNotMatch(THROW_GLSL, /undefined|NaN|\[object/);
});
