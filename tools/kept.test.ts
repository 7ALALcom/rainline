import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { allOf, forgetOld, keepIn, KEPT } from './kept.ts';

const folderOf = (name: string): string => mkdtempSync(join(tmpdir(), `rainline-kept-${name}-`));

test('a result is made once and read back until the file, its name, the step or the tools change', async () => {
  const folder = folderOf('once'), recipe = join(folderOf('recipe'), 'tool.ts'), made: string[] = [];
  const ask = async (step: string, name: string, text: string): Promise<string> => {
    const keep = await keepIn(folder, [recipe]);
    return Buffer.from(await keep(step, name, Buffer.from(text), async () => {
      made.push(`${step} ${name} ${text}`);
      return Buffer.from(text.toUpperCase());
    })).toString();
  };
  writeFileSync(recipe, 'one');
  assert.deepEqual([await ask('small', 'a.webp', 'sea'), await ask('small', 'a.webp', 'sea')], ['SEA', 'SEA']);
  assert.deepEqual(made, ['small a.webp sea']);
  await ask('small', 'a.webp', 'sky');
  await ask('small', 'b.webp', 'sea');
  await ask('parcel', 'a.webp', 'sea');
  assert.equal(made.length, 4);
  writeFileSync(recipe, 'two');
  assert.equal(await ask('small', 'a.webp', 'sea'), 'SEA');
  assert.equal(made.length, 5);
  assert.equal(readdirSync(folder).length, 5);
});

test('a file that stays as it is takes no room, and a failure is not kept', async () => {
  const folder = folderOf('same'), keep = await keepIn(folder, []), bytes = Buffer.from('small already');
  assert.equal(await keep('small', 'a.webp', bytes, async () => bytes), bytes);
  await assert.rejects(keep('small', 'b.webp', bytes, async () => { throw new Error('not a picture'); }), /not a picture/);
  assert.deepEqual(readdirSync(folder), []);
});

test('results no build has used for a month go', async () => {
  const folder = folderOf('old'), now = Date.now(), day = 86_400_000;
  for (const [name, days] of [['fresh', 1], ['old', KEPT.days + 1]] as const) {
    writeFileSync(join(folder, name), '');
    utimesSync(join(folder, name), new Date(now - days * day), new Date(now - days * day));
  }
  await forgetOld(folder, now);
  assert.deepEqual(readdirSync(folder), ['fresh']);
});

test('the work runs a few at a time and does every item once', async () => {
  const done: number[] = [];
  let running = 0, most = 0;
  await allOf([1, 2, 3, 4, 5, 6, 7], async (item) => {
    most = Math.max(most, ++running);
    await new Promise((resolve) => setTimeout(resolve, 2));
    running--;
    done.push(item);
  }, 3);
  assert.deepEqual([done.sort(), most], [[1, 2, 3, 4, 5, 6, 7], 3]);
});

test('a failure starts no further item and is told once the running ones have ended', async () => {
  const started: number[] = [], ended: number[] = [];
  await assert.rejects(allOf([1, 2, 3, 4, 5, 6], async (item) => {
    started.push(item);
    await new Promise((resolve) => setTimeout(resolve, item === 1 ? 2 : 20));
    if (item === 1) throw new Error('full disk');
    ended.push(item);
  }, 3), /full disk/);
  assert.deepEqual([started, ended], [[1, 2, 3], [2, 3]]);
});
