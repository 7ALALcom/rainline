import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { VILLAGE_FRAGMENT, VILLAGE_LIT, VILLAGE_NORMAL, VILLAGE_OCCLUDED, VILLAGE_PARS, VILLAGE_SKIN, VILLAGE_VERTEX } from './village-skin.ts';
import { quayAt } from './village-plan.ts';
import { WORKS } from './village-works.ts';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import type { Triple } from './solid.ts';

const sources = [VILLAGE_FRAGMENT, VILLAGE_LIT, VILLAGE_NORMAL, VILLAGE_OCCLUDED, VILLAGE_PARS, VILLAGE_VERTEX.body, VILLAGE_VERTEX.declare];

test('the shader of the stone holds plain numbers only', () => {
  for (const source of sources) assert.doesNotMatch(source, /undefined|NaN|Infinity|\[object/);
});

test('every name the stone uses is made before it is used, once', () => {
  const made = new Map<string, number>();
  for (const [at, line] of VILLAGE_FRAGMENT.split('\n').entries()) for (const [, name = ''] of line.matchAll(/\b(work[A-Z]\w*)\b(?!\()/g)) if (!made.has(name)) {
    assert.match(line, new RegExp(`(?:float|vec[234]|,)\\s*${name} = `), `${name} in line ${at}`);
    made.set(name, at);
  }
  assert.ok(made.size > 20);
  for (const [, name = ''] of `${VILLAGE_LIT}\n${VILLAGE_OCCLUDED}`.matchAll(/\b(work[A-Z]\w*)\b/g)) assert.ok(made.has(name) || VILLAGE_LIT.includes(`float ${name} = `), name);
});

test('the stone is wet at the water, salted above it and dry before the edge of the quay', () => {
  const { wet, ragged, salt, damp } = VILLAGE_SKIN.tide, edge = quayAt(1900) - SEA_LEVEL;
  assert.ok(wet[0] > 0 && wet[0] < wet[1] && wet[1] < salt.to && salt.to < damp.to);
  assert.ok(wet[1] + ragged / 2 < edge, 'the wet band stays on the wall');
});

test('joints, scan and grain melt before they get thinner than a pixel', () => {
  const { joint, scan } = VILLAGE_SKIN;
  assert.ok(joint.melt[0] < joint.melt[1] && scan.melts[0] < scan.melts[1]);
  assert.match(VILLAGE_FRAGMENT, /fwidth\(vWorkUv\)/);
});

test('the scan has the size of the real wall and is divided by its own tone, never by zero', () => {
  assert.match(VILLAGE_FRAGMENT, /diffuseColor\.rgb \/ max\(/);
  assert.equal(VILLAGE_SKIN.scan.metres, 3);
  assert.ok(VILLAGE_SKIN.scan.least > 0 && VILLAGE_SKIN.scan.mean.every((one) => one > 0.1 && one < 0.4));
  for (const file of [VILLAGE_SKIN.scan.colour, VILLAGE_SKIN.scan.normal]) assert.ok(readFileSync(`public/${file}`).length > 1000);
});

test('the shade on the stone is warm by day and at dusk, when the boats pass, as bright as before and left alone at night', () => {
  const { colour: [r, g, b], share, dusk } = VILLAGE_SKIN.shade, shore: Triple = [0.143, 0.189, 0.264], bright = ([red, green, blue]: Triple): number => red * 0.2126 + green * 0.7152 + blue * 0.0722;
  assert.ok(r > 1 && g < r && b < g && Math.abs(bright([r, g, b]) - 1) < 0.02 && share > 0.7 && share < 1);
  assert.match(VILLAGE_LIT, new RegExp(`irradiance = mix\\(irradiance, .* \\* \\(1\\.0 - uTurn\\) \\* mix\\(1\\.0, ${dusk}, uDusk\\)\\);`));
  const warmed = (light: number, tint: number): number => light + (bright(shore) * tint - light) * share * dusk, now: Triple = [warmed(shore[0], r), warmed(shore[1], g), warmed(shore[2], b)], hue = now[2] / now[0];
  assert.ok(Math.abs(bright(now) / bright(shore) - 1) < 0.02);
  assert.ok(shore[2] / shore[0] > 1.8 && hue > 0.95 && hue < 1.2, `blue over red ${hue}`);
});

test('a stone too far away for its own pixel never gives less than no light', () => {
  const { least } = VILLAGE_SKIN.shade, { nook } = WORKS.arches;
  assert.ok(least > 0 && least < Math.min(1 - nook.soffit, 1 - nook.back));
  assert.match(VILLAGE_FRAGMENT, new RegExp(`workNook = clamp\\(1\\.0 \\+ vWork\\.w, ${least}, 1\\.0\\)`));
  assert.match(VILLAGE_FRAGMENT, /max\(vWork\.y, 0\.0\)/);
});

test('the sun and the mirror of the sky leave the depth of an arch, never the steps or the foot of a wall', () => {
  const { sunk, shine, fill } = VILLAGE_SKIN.shade, { nook } = WORKS.arches, foot = 1 - WORKS.contact.dark, held = (one: number): number => 1 - foot * (1 - one);
  assert.ok(nook.soffit > sunk[1] && nook.back > sunk[1] && held(WORKS.flight.nook) < sunk[0] && held(nook.lip) < sunk[0]);
  assert.ok(shine < 0.5 && fill.every((one) => one > 0.1 && one < 0.25) && fill[0] > fill[2]);
  assert.match(VILLAGE_OCCLUDED, /indirectSpecular \*= workNook/);
});

test('the floating boats rise and fall by a few centimetres only', () => {
  const { heave } = VILLAGE_SKIN.bob;
  assert.ok(heave[0] + heave[1] < 0.08 && heave[0] > 0.02);
  assert.match(VILLAGE_VERTEX.body, /step\(0\.0001, aTag\.w\)/);
});
