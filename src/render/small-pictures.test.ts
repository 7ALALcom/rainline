import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { filesIn } from '../../tools/parcels.ts';
import { SHRINK } from '../../tools/small-pictures.ts';
import { surfaceUrl } from '../world/surfaces.ts';
import { hasSmall, holdsLess, NO_DEVICE, readDevice, rightSize, SMALL, type Device } from './small-pictures.ts';

const PHONE: Device = { touch: true };
const browser = (coarse: boolean): Parameters<typeof readDevice>[0] => ({ matchMedia: (query: string) => ({ matches: coarse && query === '(pointer: coarse)' }) as MediaQueryList });

test('a touch device takes smaller scenery, traffic and cabin textures', () => {
  assert.equal(holdsLess(readDevice(browser(true))), true);
  assert.equal(holdsLess(readDevice(browser(false))), false);
  assert.equal(rightSize('mirage/rocks/long-colour.webp', PHONE), 'small/mirage/rocks/long-colour.webp');
  assert.equal(rightSize('models/helicopter.glb', PHONE), 'small/models/helicopter.glb');
  assert.equal(rightSize('models/traffic/lido.glb', PHONE), 'small/models/traffic/lido.glb');
  assert.equal(rightSize('cabin/sheet-normal.webp', PHONE), 'small/cabin/sheet-normal.webp');
  assert.equal(rightSize('mirage/rocks/long-colour.webp', NO_DEVICE), 'mirage/rocks/long-colour.webp');
  assert.equal(rightSize('mirage/light.bin', PHONE), 'mirage/light.bin');
  assert.equal(rightSize('mirage/first/upright.webp', PHONE), 'mirage/first/upright.webp');
});

test('the driver sees the 4K skies and the full Strada on every device', async () => {
  const skies = ['mirage/sky/breaking.webp', 'mirage/sky/evening.webp', 'mirage/sky/sunset.webp', 'hdr/malibu-clear-sky.webp'];
  for (const file of ['models/strada.glb', ...skies]) {
    assert.equal(hasSmall(file), false);
    assert.equal(rightSize(file, PHONE), file);
    assert.equal(rightSize(file, NO_DEVICE), file);
  }
  for (const file of skies) {
    const { width, height } = await sharp(`public/${file}`).metadata();
    assert.deepEqual([width, height], [4096, 2048], file);
  }
});

test('every big picture of the coast outside the skies and opening stills has a small copy', async () => {
  const ground = ['field_soil', 'hill_grass', 'grass', 'sidewalk'] as const;
  for (const name of ground) assert.ok(hasSmall(surfaceUrl(name === 'field_soil' ? 'grass' : name, 'diff')) && hasSmall(`textures/${name}_diff.jpg`), name);
  const missing: string[] = [];
  for (const name of filesIn('public').filter((file) => /^mirage\/.+\.(webp|jpg|png)$/.test(file))) {
    const { width } = await sharp(`public/${name}`).metadata();
    if (width >= SHRINK.from.picture && !hasSmall(name) && !name.startsWith('mirage/first/') && !name.startsWith('mirage/sky/')) missing.push(name);
  }
  assert.deepEqual(missing, []);
  assert.ok(!hasSmall(SMALL.folder + 'mirage/rocks/long-colour.webp'));
});
