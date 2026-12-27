import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { cacheStart } from './start-cache.ts';

test('the page requests the exact physics and road dependencies without competing with the entry script for large models', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rainline-start-'));
  const files = ['models/helicopter.glb', 'small/models/helicopter.glb', 'textures/asphalt_diff.ktx2'];
  for (const file of files) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), file);
  }
  const index = join(dir, 'index.html');
  writeFileSync(index, '<head></head>');
  cacheStart(dir, files, ['assets/rapier-ab_c.js', 'assets/KTX2Loader-z-0.js', 'assets/basis_transcoder-123.wasm', 'assets/basis_transcoder-a.js', 'assets/unrelated.js']);
  const html = readFileSync(index, 'utf8'), text = /id="start-files">([^<]+)/.exec(html)?.[1];
  assert.ok(text);
  const paths: Record<string, string> = JSON.parse(text);
  assert.ok(html.includes('rel="modulepreload" crossorigin href="assets/rapier-ab_c.js"'));
  assert.ok(html.includes('rel="modulepreload" crossorigin href="assets/KTX2Loader-z-0.js"'));
  assert.ok(html.includes('rel="modulepreload" crossorigin href="assets/basis_transcoder-a.js"'));
  for (const url of ['assets/basis_transcoder-123.wasm', paths['textures/asphalt_diff.ktx2']]) {
    assert.ok(html.includes(`as="fetch" crossorigin href="${url}"`));
  }
  assert.doesNotMatch(html, /<link[^>]*\.glb/);
  assert.equal(html.match(/fetchpriority="low"/g)?.length, 5);
  assert.ok(!html.includes('unrelated'));
});

test('only the packed bytes determine each startup URL, and the page stays revalidatable', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rainline-cache-'));
  const full = 'models/helicopter.glb', phone = 'small/models/helicopter.glb', still = 'mirage/first/wide.webp';
  const read = (file: string): string => readFileSync(join(dir, file), 'utf8');
  function build(body: string): Map<string, string> {
    const files = new Map([[full, body], [phone, 'phone'], [still, 'picture']]);
    for (const [file, data] of files) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      writeFileSync(join(dir, file), data);
    }
    writeFileSync(join(dir, 'index.html'), `<head></head><img src="${still}">`);
    cacheStart(dir, [...files.keys()]);
    const page = read('index.html'), text = /id="start-files">([^<]+)/.exec(page)?.[1];
    assert.ok(text);
    const paths = new Map<string, string>(Object.entries(JSON.parse(text)));
    for (const [file, path] of paths) {
      assert.match(path, /^assets\/helicopter-[a-f0-9]+\.glb$/);
      assert.equal(read(path), files.get(file));
      assert.equal(read(file), files.get(file));
    }
    assert.equal(paths.size, 2);
    assert.doesNotMatch(page, /mirage\/first/);
    const src = /src="([^"]+)"/.exec(page)?.[1];
    assert.ok(src);
    assert.equal(read(src), 'picture');
    return paths;
  }
  const before = build('packed'), after = build('changed');
  assert.notEqual(before.get(full), after.get(full));
  assert.equal(before.get(phone), after.get(phone));
  assert.match(read('_headers'), /^\/assets\/\*\n  Cache-Control: public, max-age=\d+, immutable\n$/);
});
