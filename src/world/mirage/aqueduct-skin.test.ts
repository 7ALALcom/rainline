import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OPEN } from './aqueduct-losses.ts';
import { fillShader, RUIN_SKIN, ruinShader } from './aqueduct-skin.ts';
import { SIZED, STONES } from './aqueduct-stones.ts';
import { glslNumber as n } from './glsl.ts';

const stone = ruinShader(), fill = fillShader(), parts = [stone, fill].flatMap(({ vertex, declare, normal, fragment, lit }) => [vertex.declare, vertex.body, declare, normal, fragment, lit]), text = parts.join('\n');
const count = (part: string, letter: string): number => part.split(letter).length - 1;
const light = ([r, g, b]: readonly [number, number, number]): number => r * 0.2126 + g * 0.7152 + b * 0.0722;

test('the stone shader is whole and every number in it is a float', () => {
  assert.doesNotMatch(text, /undefined|NaN|Infinity|\[object/);
  for (const part of parts) for (const [open, close] of [['(', ')'], ['{', '}'], ['[', ']']] as const) assert.equal(count(part, open), count(part, close), part.slice(0, 40));
  assert.doesNotMatch(text.replace(/tbn\[[01]\]/g, ''), /(?<![\w.])\d+(?![\w.])/);
});

test('every name the stone brings along is its own', () => {
  for (const [, name = ''] of `${stone.fragment}\n${fill.fragment}`.matchAll(/^(?:float|vec2|vec3) (\w+)/gm)) assert.match(name, /^ruin/);
});

test('one block differs little from the next, and less with distance', () => {
  const { sheet, block, stone: base } = RUIN_SKIN, steps = sheet.span[1] - sheet.span[0];
  assert.ok(2 ** (steps * sheet.share[1]) < 3 && 2 ** (block.tone * 2 + block.fresh + block.crusted) < 2.5);
  for (const far of [sheet.far, block.far]) assert.ok(far > 0.5 && far < 1 && stone.fragment.includes(`mix(${n(far)}, 1.0, ruinClose)`), String(far));
  assert.ok(RUIN_SKIN.distant > 0.85 && RUIN_SKIN.distant < 1, 'the distant model has fewer joints and less rubble, so it takes a little of their tone');
  assert.ok(light(base) > 0.09 && light(base) < 0.2, 'sunlit stone stays below the white of a car');
});

test('stains sit under the ledges and moss at the foot, all darker than the clean stone', () => {
  const { stone: base, streak, foot, moss, weather, fill: inside } = RUIN_SKIN;
  for (const colour of [streak.colour, foot.stain, moss.colour, weather.crust, inside.dark]) assert.ok(light(colour) < light(base) * 0.75);
  assert.ok(moss.colour[1] > moss.colour[0] && moss.colour[1] > moss.colour[2] * 2);
  streak.tops.forEach((top, i) => assert.ok(top > streak.ledges[i as 0 | 1] && top < streak.ledges[(i + 1) as 1 | 2]));
});

test('neither the rubble in a scar nor a joint is a black hole, both keep a third of the light of the stone beside them', () => {
  const { stone: base, fill: inside, cobble, gap } = RUIN_SKIN, [least, most] = inside.open, deepest = least + (most - least) * 0.4, third = light(base) / 3;
  assert.ok(light(inside.dark) * cobble.mortar * deepest > third && light(inside.dark) * inside.lining > third && gap.dark > 1 / 3);
  assert.ok(fill.lit.includes(`irradiance *= mix(${n(least)}, ${n(most)}, vRuinOpen);`) && stone.fragment.includes(`diffuseColor.rgb * mix(${n(gap.dark)}, ${n(gap.lime)}, ruinLimed)`));
});

test('the shader tells a split block from a whole one, and the lining from the rubble, as the builder marks them', () => {
  const smallest = STONES.split.from / STONES.reach, { signed } = RUIN_SKIN.slit, border = (OPEN.lining + OPEN.least) / 2;
  assert.ok(signed < SIZED.whole * smallest && signed > SIZED.split * smallest && signed < 0);
  assert.ok(stone.normal.includes(`ruinCut = step(vStone.zw, vec2(${n(signed)}))`) && stone.normal.includes(`abs(vStone.zw) * ${n(STONES.reach)}`));
  assert.ok(OPEN.lining < border && border < OPEN.least && OPEN.least < OPEN.panel);
  for (const text of [fill.normal, fill.fragment]) assert.ok(text.includes(`step(${n(border)}, vRuinOpen)`));
});

test('fine grain is gone before it can sparkle', () => {
  assert.ok(stone.normal.includes('* ruinClose') && stone.fragment.trimEnd().endsWith('* ruinClose;'));
  assert.ok(RUIN_SKIN.grain.close[0] < RUIN_SKIN.grain.close[1] && RUIN_SKIN.grain.close[1] < 0.1);
});
