import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { FIELD } from '../src/world/voyage/field-light.ts';
import { voyagePlan } from './voyage-fields.ts';

test('the shipped irradiance still matches the route, geology, reef, planet and sky', async () => {
  const bytes = readFileSync(`public/${FIELD.file}`), { signature } = await voyagePlan();
  assert.equal(bytes.toString('hex', FIELD.signatureAt, FIELD.header), signature, 'Rebuild the field with the recipe in credits/voyage-light.md');
});
