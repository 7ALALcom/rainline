import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { FACADE_LIT, facadeMaterial } from './facade.ts';
import { FACADE_LIGHT, lampSplit } from './facade-light.ts';
import { createMirageUniforms } from './finish.ts';
import { RETAINING } from './retaining.ts';

const WHOLE = /(?:[(,]|[-+*/<>?:])\s*-?\d+(?![\d.eE])\b/g, INDEX = /int\([^;]*;|textureSize\([^)]*\)/g, OPENING = 'float facadeGlass', CLOSING = '#include <lights_physical_fragment>';

function shaderOf(baked: boolean): string {
  const material = facadeMaterial(createMirageUniforms(), 'facade', { world: 'night', baked }), shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  return shader.fragmentShader;
}

test('no whole number slips into the tower shader, because one alone turns the picture black', () => {
  const shader = shaderOf(true), body = shader.slice(shader.indexOf(OPENING), shader.indexOf(CLOSING));
  assert.ok(body.length > 5000);
  assert.deepEqual([body, FACADE_LIT, lampSplit(RETAINING.split)].flatMap((text) => text.replace(INDEX, '').match(WHOLE) ?? []).filter((found) => !/^\? ?0$/.test(found)), []);
});

test('the evening light on the walls is only asked for where a baked light exists', () => {
  assert.ok(shaderOf(true).includes(FACADE_LIT));
  assert.ok(!shaderOf(false).includes('eveningShare'));
});

test('the glass gives up the evening sky and takes the night city without a jump, and the lamps come on along with it', () => {
  const { nightfall: [from, until], lamps } = FACADE_LIGHT, steps = 1000;
  let before = [0, lamps.evening];
  for (let i = 0; i <= steps; i++) {
    const turned = i / steps, now = [smoothstep(from, until, turned), lamps.evening + (1 - lamps.evening) * smoothstep(lamps.from, lamps.until, turned)];
    now.forEach((value, k) => {
      const last = before[k] ?? 0;
      assert.ok(value >= last && value - last < 4 / steps, `at ${turned}`);
    });
    before = now;
  }
  assert.deepEqual(before, [1, 1]);
});

test('windows come on floor by floor from the street up, each over many frames, and all of them before the night is full', () => {
  const { from, until, takes, climb } = FACADE_LIGHT.lamps, FRAME = 1 / 60 / 3.1, begins = (own: number, high: number): number => from + (until - takes - from) * (own + (high - own) * climb);
  assert.ok(takes / FRAME > 24, `${takes / FRAME} frames`);
  for (const own of [0, 0.5, 1]) {
    assert.ok(begins(own, 1) - begins(own, 0) > takes * 2, 'the light climbs');
    for (const high of [0, 0.5, 1]) assert.ok(begins(own, high) >= from - 1e-9 && begins(own, high) + takes <= until + 1e-9);
  }
  assert.ok(begins(1, 0) - begins(0, 0) > takes, 'and not like a curtain');
});

test('walls at night stand in a cool light from the sky and a warm one from the street that ends after three floors', () => {
  const { sky, up, street, fall, level } = FACADE_LIGHT.city;
  assert.ok(sky[0] < sky[1] && sky[1] < sky[2] && up[0] > up[2] && street[0] > street[1] && street[1] > street[2]);
  assert.ok(Math.exp(-(10 - level) / fall) > 0.4 && Math.exp(-(40 - level) / fall) < 0.05);
});

test('lamp light is full at the foot of a near house and fades towards its roof, and far towers keep theirs', () => {
  const { level, fall, left } = FACADE_LIGHT.climb, light = (high: number): number => left + (1 - left) * Math.exp(-Math.max(high - level, 0) / fall);
  assert.ok(light(4) === 1 && light(9) > 0.7 && light(16) < 0.5 && light(26) < 0.3 && light(60) > 0.15);
  assert.match(FACADE_LIT, /darkShare \* step\(0\.2, vTag\.z\)/);
});

test('stone away from the lamps is darker and cooler than stone under them, and never violet', () => {
  const light = ([red, green, blue]: readonly [number, number, number]): number => red * 0.2126 + green * 0.7152 + blue * 0.0722;
  for (const { plain, lamp, glow, low, high } of [FACADE_LIGHT.split, RETAINING.split]) {
    assert.ok(lamp[0] < lamp[1] && plain > 0.5 && plain < 1 && glow[0] > glow[1] && glow[1] > glow[2], 'a pool of light is cream');
    for (const dark of [low, high]) assert.ok(dark[0] < dark[1] && dark[1] < dark[2] && light(dark) < light(glow) * 0.9, dark.join(' '));
  }
});

test('the evening glass runs from warm above the roofs to blue overhead', () => {
  const { low, high, rise, top, away, toward, cloud } = FACADE_LIGHT.run;
  assert.ok(low[0] > low[1] && low[1] > low[2] && high[0] < high[1] && high[1] < high[2]);
  assert.ok(rise[0] < rise[1] && top[0] < top[1] && rise[1] < top[1] && away < 1 && toward > 1);
  assert.ok(cloud.share[0] < cloud.share[1] && cloud.lit[0] > cloud.lit[2] && cloud.clear[0] < cloud.clear[2], 'clouds catch the sun, the clear sky between them is blue');
});

test('street light climbs a tower and fades, the side that looks to the middle of the city takes more of it, and the top sinks into a thin warm haze', () => {
  const { tower: { sides, turns, rise }, street, veil } = FACADE_LIGHT, washed = (high: number): number => Math.exp(-Math.max(high - street.level, 0) / street.fade), veiled = (high: number, away: number): number => veil.most * smoothstep(veil.rise[0], veil.rise[1], high) * (1 - Math.exp(-Math.max(away - veil.clear, 0) / veil.metres));
  assert.ok(washed(10) > 0.7 && washed(30) > 0.2 && washed(80) < 0.05);
  assert.ok(sides[1] / sides[0] > 2 && sides[1] / sides[0] < 4 && turns[0] < 0 && turns[1] < 1 && rise[0] < rise[1]);
  for (const [red, green, blue] of [street.colour, veil.colour]) assert.ok(red > green && green > blue);
  assert.ok(veiled(4, 900) === 0 && veiled(90, 100) < 0.08 && veiled(90, 400) > 0.2 && veiled(200, 3000) < 0.5, 'near walls stay clear and no tower drowns');
});

test('a floodlit crown is brightest at its ledge, shows its single lamps there and only an even light higher up', () => {
  const { fall, begins, scallop } = FACADE_LIGHT.flood, light = (across: number, above: number): number => smoothstep(begins[0], begins[1], above) * Math.exp(-above / fall) * (1 - scallop.deep * Math.exp(-above / scallop.fall) * Math.cos(across * Math.PI));
  assert.ok(light(1, 1) > light(0, 1) * 2 && light(1, 14) < light(0, 14) * 1.05);
  assert.ok(light(1, 1.5) > light(1, 9) * 2 && light(1, 9) > light(1, 20) * 2);
  for (const across of [0, 0.5, 1]) assert.ok(light(across, 0) === 0 && light(across, 2) > 0);
});
