import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const STEP = /smoothstep\(\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*,/g;
const backwards = (text: string): string[] => [...text.matchAll(STEP)].filter(([, from, to]) => Number(from) >= Number(to)).map(([step]) => step);

test('no shader steps from a higher edge to a lower one, which GLSL leaves undefined', () => {
  assert.deepEqual(backwards('smoothstep(0.2, 0.6, x) * smoothstep(0.9, 0.4, y)'), ['smoothstep(0.9, 0.4,']);
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'));
  assert.ok(files.length > 100);
  assert.deepEqual(files.flatMap((file) => {
    const text = readFileSync(`src/${file}`, 'utf8'), shaders = [...text.matchAll(/`[^`]*`/g)].map(([shader]) => shader).join('\n');
    return backwards(shaders).map((step) => `${file}: ${step}`);
  }), []);
});
