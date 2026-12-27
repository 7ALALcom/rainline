import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { FOLD } from '../../../sim/mirage/fold.ts';
import { CROSSING, foldAt, foldContact } from '../../../sim/mirage/fold-ride.ts';
import { buildTrack } from '../../../sim/track.ts';
import { BAKE_WORLD } from '../../../tools/mirage-plan.ts';
import { PlanarReflection } from '../../render/reflection.ts';
import type { RoadRush } from '../road-material.ts';
import { DECK } from './fold-deck.ts';
import { FOLD_DECK_LIT, FOLD_FIELD, FOLD_LIGHT_LIT, LOOP_SHADE } from './fold-light.ts';
import { buildFoldDeck } from './fold-paving.ts';
import { CLEAR_OF_MIRROR, FOLD_WATER, mirrorSeesThrough, waterLies, waterMirrors } from './fold-water.ts';
import type { LandmarkSite } from './landmarks.ts';

const track = buildTrack(MIRAGE_COAST), [starts, up] = FOLD.entry, [down, ends] = FOLD.exit;
const at = (station: number) => foldContact(track, station, 0), soaked = (station: number): number => waterLies(at(station).normal.y);

interface Source { uniforms: Record<string, THREE.IUniform>; readonly vertexShader: string; readonly fragmentShader: string }

function sourceOf(material: THREE.Material): Source {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard, source: Source = { uniforms: {}, vertexShader, fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [source, null]);
  return source;
}

const reflection = new PlanarReflection();
const rush: RoadRush = { uGrain: { value: 0 }, uSmear: { value: 0 }, uStreaks: { value: 1 }, uTail: { value: new THREE.Vector4() }, uTailGain: { value: 0 } };
const site = { track, rush, shared: BAKE_WORLD.shared, stage: { reflection, renderer: { capabilities: { getMaxAnisotropy: () => 16 } } } } as unknown as LandmarkSite;
const [road, barrier] = buildFoldDeck(site).group.children.map((mesh) => {
  assert.ok(mesh instanceof THREE.Mesh && mesh.material instanceof THREE.Material);
  return { mesh, source: sourceOf(mesh.material) };
});
assert.ok(road && barrier);

test('water lies where the road lies on the street and runs off where it tilts', () => {
  for (const station of [starts, starts + 4, ends - 4, ends]) assert.ok(soaked(station) > 0.97, String(station));
  for (let station = up; station <= down; station += 4) assert.equal(soaked(station), 0, 'nothing stays on a road that hangs');
  for (const from of [(length: number) => foldAt(length), (length: number) => foldAt(CROSSING.length - length)]) {
    for (let length = DECK.segment; length < CROSSING.arc / 2; length += DECK.segment) {
      const before = soaked(from(length - DECK.segment)), now = soaked(from(length));
      assert.ok(now <= before && before - now < 0.08, `it dries over many metres, without an edge: ${before} to ${now} at ${length}`);
    }
  }
});

test('the city is mirrored only where the road is still at the height of the street', () => {
  for (const station of [starts, starts + 1, ends - 1, ends]) assert.ok(waterMirrors(at(station).point.y) > 0.99);
  for (const station of [starts + 8, ends - 9]) assert.equal(waterMirrors(at(station).point.y), 0);
});

test('the flat mirror of the street fades on the rising road before its picture slips past the road, whatever the distance', () => {
  const { point: start, forward, normal: level } = at(starts), eyeOf = (away: number, high: number) => ({ x: start.x - forward.x * away, y: start.y + high, z: start.z - forward.z * away });
  for (const away of [5, 9, 14, 20, 32]) for (const high of [1.2, 1.8, 2.6]) {
    const eye = eyeOf(away, high), shares: number[] = [];
    let slips = 0;
    for (let length = 0; length < 13; length += 0.1) {
      const { point, normal } = at(foldAt(length)), under = { x: point.x - eye.x, y: point.y + eye.y, z: point.z - eye.z };
      shares.push(mirrorSeesThrough(normal, point, eye));
      if (!slips && normal.x * under.x + normal.y * under.y + normal.z * under.z <= 0) slips = shares.length;
    }
    assert.ok(slips > 8, 'the mirrored view passes over the road at some point');
    assert.ok((shares[0] ?? 0) > 0.99 && shares.slice(slips - 1).every((share) => share === 0), `${away} ${high}`);
    shares.forEach((share, i) => assert.ok(i === 0 || share <= (shares[i - 1] ?? 0) + 1e-6 && (shares[i - 1] ?? 0) - share < 2.6 / slips, `an edge ${(i * 0.1).toFixed(1)} m up the road, seen from ${away} m`));
  }
  for (const share of [4, 2, 0.5].map((left) => mirrorSeesThrough(at(ends - left).normal, at(ends - left).point, at(ends - 14).point))) assert.equal(share, 1, 'the road that comes down keeps its mirror');
  assert.equal(mirrorSeesThrough(level, start, eyeOf(12, -1.8)), 0, 'and in the picture of the mirror itself there is none');
});

test('the lifted road is a little darker than the dry street and darkest where water stands on it', () => {
  const { damp, soaked: dark } = FOLD_WATER.tone;
  damp.forEach((share, k) => assert.ok(share < 1 && (dark[k] ?? 1) < share * 0.45));
  assert.ok(damp[2] > damp[0] && dark[2] > dark[0], 'wet asphalt under warm lamps keeps a cool tone');
});

test('the road reads the mirror of the street and the slab below it stays out of that picture', () => {
  const { uniforms, fragmentShader } = road.source;
  assert.equal(uniforms.tReflection?.value, reflection.target.texture);
  assert.equal(uniforms.uReflectionMatrix?.value, reflection.textureMatrix);
  assert.equal(uniforms.uMirror, reflection.strength);
  assert.equal(uniforms.uMirrorStretch?.value, FOLD_WATER.mirror.probes);
  assert.ok(!/NaN|undefined|Infinity/.test(fragmentShader));
  const [soaks, shows, sky] = ['float deckSoaked', 'float deckShown', 'float townGrey'].map((text) => fragmentShader.indexOf(text));
  assert.ok(soaks !== undefined && shows !== undefined && sky !== undefined && soaks > 0 && soaks < shows && shows < sky);
  assert.ok(barrier.source.fragmentShader.includes(CLEAR_OF_MIRROR) && !fragmentShader.includes(CLEAR_OF_MIRROR));
  assert.ok(fragmentShader.includes(FOLD_DECK_LIT) && !fragmentShader.includes(FOLD_LIGHT_LIT) && FOLD_FIELD.shares.deck === 1, 'its light is the light of the lamps around it, without a rest of blue sky');
});

test('the closed loop keeps the moon off its own road, so no edge of its shadow is cut across the lanes, and by day the town still shades it', () => {
  const { fragmentShader } = road.source, [set, shaded, shadowed] = ['getDirectionalLightInfo( directionalLight, directLight );', LOOP_SHADE, 'directLight.color *= sunOpen;'].map((text) => fragmentShader.indexOf(text));
  assert.ok(set !== undefined && shaded !== undefined && shadowed !== undefined && set > 0 && set < shaded && shaded < shadowed);
  assert.ok(!barrier.source.fragmentShader.includes(LOOP_SHADE) && [road, barrier].every(({ mesh }) => mesh.receiveShadow && mesh.castShadow));
});
