import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { freshParts } from '../../../sim/mirage/craft.ts';
import { HORIZON } from '../../../sim/mirage/horizon.ts';
import { freshKit, VOYAGE, voyageParts } from '../../../sim/mirage/voyage.ts';
import { bareModel } from '../../../test/bare-model.ts';
import { BARE, createCoatUniforms } from '../car-coat.ts';
import { CRAFT_KIT, craftModel, ownCraft } from '../craft-kit.ts';
import { LID_PACK, type LidNote } from '../craft-lids.ts';
import { openPack } from '../mirage/pack.ts';
import { FLAME, flamePower } from './kit-flame.ts';
import { ROCKET_NODES } from './kit-rockets.ts';
import { buildVoyageKit, kitModel, VOYAGE_KIT_FILES } from './kit.ts';
import { tidalStretch } from './tidal.ts';

const MOST = { full: 90_000, light: 45_000 } as const, WEIGHT = 2.5e6;

test('both sizes hold every part and stay within their budget on every metre of the trip', async () => {
  let weight = 0;
  for (const size of ['full', 'light'] as const) {
    const path = `public/${VOYAGE_KIT_FILES[size]}`, model = kitModel(await bareModel(path)), parts = freshParts(), kit = freshKit();
    weight += statSync(path).size;
    assert.deepEqual([...model.keys()].sort(), [...new Set(ROCKET_NODES.map(({ part }) => part))].sort());
    let drawn = 0;
    for (const { part } of ROCKET_NODES) {
      const shapes = model.get(part);
      assert.ok(shapes, `${size} lacks ${part}`);
      for (const shape of [shapes.machine, shapes.paint]) drawn += (shape?.getIndex()?.count ?? 0) / 3;
    }
    assert.ok(drawn > 0);
    for (let v = 0; v <= VOYAGE.metres; v++) {
      voyageParts(v, parts, kit);
      const seen = kit.rockets > 0 ? drawn : 0;
      assert.ok(seen < MOST[size], `${size} draws ${seen} triangles at ${v} m`);
    }
  }
  assert.ok(weight < WEIGHT);
});

test('the kit is built one part at a time, stays out of sight until it is whole and shows only what the trip unfolds', async () => {
  await MeshoptDecoder.ready;
  const lids = openPack<LidNote>(Uint8Array.from(readFileSync(`public/${LID_PACK.file}`)).buffer, MeshoptDecoder), bare = craftModel(await bareModel(`public/${CRAFT_KIT.files.light}`), lids, CRAFT_KIT.own);
  const craft = ownCraft(bare, () => ({ from: new THREE.MeshPhysicalMaterial(), fitted: BARE }), createCoatUniforms(), { root: new THREE.Group(), view: 0 }), steps = buildVoyageKit(kitModel(await bareModel(`public/${VOYAGE_KIT_FILES.light}`)), { craft, coats: createCoatUniforms(), root: new THREE.Group(), view: 0 });
  let rests = 0, step = steps.next();
  for (; !step.done; rests++) step = steps.next();
  const { group, veils, update } = step.value, parts = freshParts(), kit = freshKit();
  assert.ok(rests > ROCKET_NODES.length);
  const shown = (): readonly string[] => {
    const names = new Set<string>();
    for (const root of [group, veils]) root.traverseVisible((part) => { if (part instanceof THREE.Mesh) names.add(part.name.replace(/^Voyage (rocket )?/, '').split(' ')[0] ?? ''); });
    return [...names].sort();
  };
  assert.deepEqual(shown(), []);
  group.traverse((part) => { if (part instanceof THREE.SkinnedMesh) assert.ok(part.geometry.getAttribute('skinIndex').array instanceof Float32Array, part.name); });
  const seen = new Set<string>(), hull = new THREE.Group();
  for (let v = 0; v <= VOYAGE.metres; v += 10) {
    voyageParts(v, parts, kit);
    update({ kit, v, steer: 0, pitch: 0, dt: 0.016 });
    tidalStretch(hull, v, kit.rockets);
    for (const rig of [group, veils]) {
      assert.ok(rig.position.equals(hull.position) && rig.scale.equals(hull.scale));
      if (v === HORIZON.crossing) assert.ok(rig.scale.z > 3);
    }
    const unfolds = { flame: flamePower(kit.rockets) > FLAME.least, heat: kit.heat > 0, rockets: kit.rockets > 0 }, names = Object.entries(unfolds).filter(([, out]) => out).map(([name]) => name);
    assert.deepEqual(shown(), names, `at ${v} m`);
    for (const name of names) seen.add(name);
  }
  assert.deepEqual([...seen].sort(), ['flame', 'heat', 'rockets']);
});
