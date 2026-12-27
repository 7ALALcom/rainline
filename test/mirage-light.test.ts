import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { FOLD, foldLamps, type FoldSite } from '../sim/mirage/fold.ts';
import { foldContact } from '../sim/mirage/fold-ride.ts';
import { BAKED, readSignature } from '../src/world/mirage/baked.ts';
import { foldMatrix } from '../src/world/mirage/fold-layout.ts';
import { FOLD_FIELD, foldLightShare, readFoldLight } from '../src/world/mirage/fold-light.ts';
import { foldPlan } from '../tools/fold-plan.ts';
import { BAKE_PLAN, BAKE_WORLD } from '../tools/mirage-plan.ts';

const TOLERANCE = 1e-9;

test('the baked light of Mirage Coast belongs to the scene as it is now', () => {
  const file = readFileSync(`public/${BAKED.file}`), buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  assert.equal(buffer.byteLength, BAKED.header + BAKE_PLAN.slots.length * BAKED.channels);
  const baked = readSignature(buffer), now = BAKE_PLAN.plan.signature;
  assert.equal(now.length, BAKED.signature.values);
  now.forEach((value, i) => assert.ok(Math.abs(value - (baked[i] ?? 0)) <= Math.max(1, Math.abs(value)) * TOLERANCE, `part ${i} changed, bake again (see README): ${baked[i]} to ${value}`));
});

test('the folded district has a current Cycles field on both edges of the road and above the cars', () => {
  const file = readFileSync(`public/${FOLD_FIELD.file}`), bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  assert.equal(file.subarray(FOLD_FIELD.signatureAt, FOLD_FIELD.header).toString('hex'), foldPlan().plan.signature, 'rebuild the folded light field');
  const { texture, origin } = readFoldLight(bytes), { width, height, depth } = texture.image, values = new Uint16Array(bytes, FOLD_FIELD.header);
  assert.ok(Math.max(width, height, depth) <= 256);
  assert.ok(values.every((word) => (word & 0x7c00) !== 0x7c00));
  const read = (index: number): number => THREE.DataUtils.fromHalfFloat(values[index] ?? 0);
  const { pitch, floor } = FOLD_FIELD, track = BAKE_WORLD.track, strengths = new Set<number>();
  for (const sample of track.samples) {
    if (sample.s < FOLD.from || sample.s > FOLD.to) continue;
    for (const side of [-track.halfWidth, 0, track.halfWidth]) for (const above of [floor, 3, 12, 27]) {
      const x = Math.round((sample.x + side * sample.nx - origin.x) / pitch[0]);
      const y = Math.round((above - origin.y) / pitch[1]);
      const z = Math.round((sample.z + side * sample.nz - origin.z) / pitch[2]);
      assert.ok(x >= 0 && x < width && y >= 0 && y < height / 2 && z >= 0 && z < depth);
      const at = ((z * height + y) * width + x) * 4, tint = at + width * height * 2;
      const strength = read(at + 3), ambient = read(tint + 3);
      assert.ok(ambient >= 0 && strength >= 0 && ambient + strength > 0);
      assert.ok(Math.hypot(read(at), read(at + 1), read(at + 2)) <= 1.001);
      assert.ok(Math.abs(read(tint) * 0.2126 + read(tint + 1) * 0.7152 + read(tint + 2) * 0.0722 - strength) <= 0.001 * Math.max(1, strength));
      strengths.add(strength);
    }
  }
  assert.ok(strengths.size > 100);
});

function foldedProbe() {
  const file = readFileSync(`public/${FOLD_FIELD.file}`), bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  const { texture, origin } = readFoldLight(bytes), { width, height, depth } = texture.image;
  const values = new Uint16Array(bytes, FOLD_FIELD.header), pitch = new THREE.Vector3(...FOLD_FIELD.pitch);
  return (point: THREE.Vector3, normal: THREE.Vector3) => {
    const cell = point.clone().sub(origin).divide(pitch);
    const { x, y, z } = cell.clone().floor(), { x: a, y: b, z: c } = cell.sub(new THREE.Vector3(x, y, z));
    assert.ok(x >= 0 && x + 1 < width && y >= 0 && y + 1 < height / 2 && z >= 0 && z + 1 < depth);
    const beam = new THREE.Vector4(0, 0, 0, 0);
    let ambient = 0;
    for (const i of [0, 1]) for (const j of [0, 1]) for (const k of [0, 1]) {
      const at = (((z + k) * height + y + j) * width + x + i) * 4;
      const ray = new THREE.Vector4().fromArray(Array.from(values.subarray(at, at + 4), THREE.DataUtils.fromHalfFloat));
      const weight = (i ? a : 1 - a) * (j ? b : 1 - b) * (k ? c : 1 - c);
      beam.addScaledVector(ray, weight);
      ambient += weight * THREE.DataUtils.fromHalfFloat(values[at + width * height * 2 + 3] ?? 0);
    }
    return { ambient, strength: beam.w, incoming: beam.w * normal.dot(new THREE.Vector3(beam.x, beam.y, beam.z)) };
  };
}

test('the original street stays lit between base probes below the high-density overhead route', () => {
  const sample = foldedProbe(), normal = new THREE.Vector3(0, 1, 0);
  for (let station: number = FOLD.entry[1]; station <= FOLD.exit[0]; station += 4) {
    const { x, z } = foldContact(BAKE_WORLD.track, station, 0).base;
    const light = (row: number) => sample(new THREE.Vector3(x, FOLD_FIELD.floor + row * FOLD_FIELD.pitch[1], z), normal);
    const low = light(0), middle = light(1), high = light(2);
    const average = (low.ambient + low.strength + high.ambient + high.strength) / 2;
    assert.ok(average > 0 && Math.abs(middle.ambient + middle.strength - average) < 0.002 * average, String(station));
  }
});

test('light points back at the lamps on both curved streets and the inverted ceiling', () => {
  const sample = foldedProbe();
  const incoming = (site: FoldSite): number => {
    const placement = foldMatrix(BAKE_WORLD.track, { ...site, across: site.across + site.facing * FOLD.lamp.reach });
    const normal = new THREE.Vector3(0, 1, 0).transformDirection(placement);
    return sample(new THREE.Vector3(0, FOLD_FIELD.offset, 0).applyMatrix4(placement), normal).incoming;
  };
  for (const site of foldLamps()) {
    const under = incoming(site), between = site.station + FOLD.lamp.step / 2;
    assert.ok(under > 0);
    if (between < FOLD.to) assert.ok(under > incoming({ ...site, station: between }));
  }
});

test('the chassis and roof remain inside the lit volume from the lower road onto the ceiling and down again', () => {
  const { track } = BAKE_WORLD, sample = foldedProbe();
  for (let station: number = FOLD.entry[0]; station <= FOLD.exit[1]; station++) {
    assert.ok(foldLightShare(station) > 0.95);
    for (const side of [-track.halfWidth, -track.halfWidth / 2, 0, track.halfWidth / 2, track.halfWidth]) {
      const { point, normal } = foldContact(track, station, side);
      const up = new THREE.Vector3(normal.x, normal.y, normal.z);
      for (const above of [0.4, FOLD_FIELD.offset, 2.3]) {
        const world = new THREE.Vector3(point.x, point.y, point.z).addScaledVector(up, above);
        const { ambient, incoming, strength } = sample(world, up);
        assert.ok(ambient + strength > 0 && ambient + FOLD_FIELD.incoming * Math.max(incoming, 0) > 0, `dark at ${station} m, ${side} m across, ${above} m high`);
        if (station >= FOLD.entry[1] && station <= FOLD.exit[0] && above === FOLD_FIELD.offset) {
          assert.ok(up.y < 0 && incoming > 0, `inverted street light faces away at ${station} m, ${side} m across`);
        }
      }
    }
  }
});
