import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LAMPS } from './finish.ts';
import { FLORA } from './flora.ts';
import { LAMP_LIGHT, lampBeside, STREET_TREES, treeStations } from './street-trees.ts';

test('every street tree is lit by the lamp that stands nearest to it', () => {
  const { from, to, every } = STREET_TREES.promenade, promenade = Array.from({ length: Math.ceil((to - from) / every) }, (_, i) => from + i * every);
  for (const station of [...treeStations(), ...promenade]) {
    const lamp = lampBeside(station);
    assert.equal((lamp - LAMPS.streetFrom) % LAMPS.streetSpacing, 0);
    assert.ok(Math.abs(lamp - station) <= LAMPS.streetSpacing / 2, `${station} ${lamp}`);
  }
});

test('at night a crown gets little light from the sky and warm light from the street', () => {
  const { dark, lamp } = STREET_TREES, [red, green, blue] = lamp.colour;
  assert.ok(dark.sky < 0.35);
  assert.ok(red > green && green > blue);
  assert.ok(lamp.gain > 1);
});

test('under a street lamp the leaves are a warm olive green and never white, however pale the leaf in the picture', () => {
  const { lamp, leaf, pale } = STREET_TREES, { tint } = FLORA.species.olive, [red = 0, green = 0, blue = 0] = lamp.colour.map((part, i) => part * (leaf[i] ?? 0) * (tint[i] ?? 0));
  assert.ok(lamp.most > 0.2 && lamp.most < 0.4, 'the lit side of a crown is as bright as the pavement below it');
  assert.ok(green > red * 0.85 && red > green * 0.8 && blue > green * 0.25 && blue < green * 0.6, 'neither lime nor brown');
  const lit = [red, green, blue], luma = red * 0.2126 + green * 0.7152 + blue * 0.0722, calmed = lit.map((part) => part + (luma - part) * lamp.calm);
  assert.ok((Math.max(...calmed) - Math.min(...calmed)) / Math.max(...calmed) < 0.45, 'warm lamps leave little colour in a leaf');
  const seen = (luma: number): number => luma / (1 + luma / pale);
  assert.ok(seen(0.6) / seen(0.1) < 2.6 && seen(0.6) < pale);
});

test('the crowns of the street are ragged and speckled like the pines of the coast', () => {
  const { tuft, calm } = STREET_TREES;
  assert.ok(tuft.metres > 0.2 && tuft.metres < 0.5 && tuft.fine[0] < tuft.fine[1] && tuft.fine[1] < 1);
  assert.equal((tuft.tone[0] + tuft.tone[1]) / 2, 1);
  assert.ok(calm[0] < calm[1] && calm[1] < STREET_TREES.levels[2].until);
});

test('a crown darkens together with the evening around it, not in the moment the tree comes out of the ground', () => {
  const [from, to] = STREET_TREES.dark.falls;
  assert.ok(from > 0.25 && to === 1);
});

test('a street tree has dark hollows and light tufts, and at night no crown is one smooth green', () => {
  const { depth, lump, leafCalm } = STREET_TREES;
  assert.ok(depth.open[0] < depth.open[1] && depth.shade[0] < 0.2 && depth.shade[1] > 1);
  assert.ok(lump.waves.every((wave) => Math.PI / wave > 0.9), 'a patch is wider than a leaf');
  assert.ok(lump.shade[0] > 0.5 && lump.shade[1] / lump.shade[0] < 2.2 && leafCalm < 0.7);
});

test('the crown keeps a lit side and a dark one, and the leaves pass less light than they throw back', () => {
  const { lamp } = STREET_TREES, facing = (turned: number, away: number): number => ((Math.cos(turned) * 0.5 + 0.5) ** 2) / (1 + (away / lamp.reach) ** 2);
  assert.ok(facing(0, 6) > facing(Math.PI / 2, 8) * 4 && facing(Math.PI * 0.8, 10) < facing(0, 6) * 0.02);
  assert.ok(lamp.through.every((part) => part < 0.7) && lamp.through[1] > lamp.through[2] * 1.8, 'light through a leaf is yellow green');
  assert.deepEqual(LAMP_LIGHT.match(/(?:[(,]|[-+*/<>?:])\s*-?\d+(?![\d.eE])\b/g), null);
});
