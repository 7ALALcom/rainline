import * as THREE from 'three';
import { DRILL } from '../../../sim/mirage/auger.ts';
import { smoothstep } from '../../../sim/math.ts';
import { buildBores, buildMantle, createFaces, faceMaterial } from './earth-bore.ts';
import { createBurst } from './earth-burst.ts';
import { buildChamber, CHAMBER } from './earth-chamber.ts';
import { buildCores } from './earth-core.ts';
import { buildCrystals } from './earth-crystals.ts';
import { createDebris } from './earth-debris.ts';
import { createEarthUniforms } from './earth-glsl.ts';
import { createGlows } from './earth-glows.ts';
import { lavaMaterials } from './earth-lava.ts';
import { freshMood, lightAt, paintMoods } from './earth-light.ts';
import { createMotes } from './earth-motes.ts';
import { biteAt, cutAt, LAKE, ROOMS, RUNS } from './earth-plan.ts';
import { loadRocks } from './earth-strata.ts';
import { buildThroat } from './earth-throat.ts';
import { basisAt, disposeGroup, freshBasis, freshLight, type Realm, type RealmTools } from './realm.ts';
import { EARTH_LOOK } from './voyage-looks.ts';

export const SHOWN = {
  bores: ROOMS.magma.from + 14,
  crystals: [ROOMS.crystals.from - 14, ROOMS.crystals.to + 14],
  mantle: [LAKE, 1876],
  core: [1846, 2222],
  gas: [2196, 2240],
} as const;

const within = (v: number, [from, to]: readonly [number, number]): boolean => v > from && v < to;

export async function* buildEarth(tools: RealmTools): AsyncGenerator<void, Realm> {
  const group = new THREE.Group(), down = new THREE.Group(), home = new THREE.Group(), light = freshLight(EARTH_LOOK), here = freshBasis(), faceFrame = freshBasis(), offset = new THREE.Vector3(), state = freshMood();
  const [rocks, grain, plate] = await Promise.all([loadRocks(tools), tools.picture('voyage/earth/grain.webp', { anisotropy: 2 }), tools.picture('voyage/earth/lava.webp', { anisotropy: 8 })]);
  const uniforms = createEarthUniforms(tools.uniforms, grain), moods = yield* paintMoods(tools), glows = createGlows(tools.path, uniforms), lava = lavaMaterials(uniforms, plate);
  down.name = 'Earth, falling';
  home.name = 'Earth, rising';
  group.add(down, home);
  const bores = yield* buildBores(tools, uniforms, rocks), { group: walls, faces } = createFaces(tools, (told, run) => faceMaterial(uniforms, rocks, told, run.from === LAKE ? 'mantle' : 'strata'), RUNS);
  yield;
  const crystals = yield* buildCrystals(tools, uniforms, rocks), chamber = yield* buildChamber(tools, uniforms, rocks, lava), mantle = yield* buildMantle(tools, uniforms, rocks);
  const cores = yield* buildCores(tools, uniforms, plate), throat = yield* buildThroat(tools, uniforms, rocks, lava, plate);
  const debris = createDebris(uniforms, tools.light), burst = createBurst(uniforms), motes = createMotes(uniforms, tools.light);
  down.add(bores, walls, crystals, chamber.group, mantle, cores.down.group, debris.group, burst.mesh);
  home.add(cores.home.group, throat.group);
  group.add(motes.mesh);
  return {
    group, light, overlays: [...debris.overlays, ...chamber.overlays, ...cores.down.overlays, ...cores.home.overlays, ...throat.overlays, burst.mesh, motes.mesh],
    update({ v, half, seconds, craft }) {
      const falling = half === 'down';
      basisAt(tools.path, v, half, here);
      offset.set(0, DRILL.axis, DRILL.tip).applyMatrix4(craft).sub(here.point);
      uniforms.uHere.value.copy(here.point);
      uniforms.uLeft.value.copy(here.left);
      uniforms.uUp.value.copy(here.up);
      uniforms.uForward.value.copy(here.forward);
      uniforms.uDrill.value.set(offset.dot(here.left), offset.dot(here.up), offset.dot(here.forward));
      if (falling) {
        basisAt(tools.path, v + DRILL.tip, half, faceFrame);
        offset.add(here.point).sub(faceFrame.point);
        uniforms.uStrike.value.set(offset.dot(faceFrame.left), offset.dot(faceFrame.up), offset.dot(faceFrame.forward));
      }
      uniforms.uCut.value = cutAt(v);
      lightAt(v, seconds, here, moods, light, uniforms, state);
      glows.update(v, half, seconds, here, state);
      motes.update(state.mix);
      down.visible = falling;
      home.visible = !falling;
      cores.down.group.visible = cores.home.group.visible = within(v, SHOWN.core);
      if (falling) {
        cores.down.update(v);
        debris.update(v, state.drilling, biteAt(v));
        burst.update(v);
        bores.visible = v < SHOWN.bores;
        crystals.visible = within(v, SHOWN.crystals);
        chamber.group.visible = within(v, CHAMBER.shown);
        mantle.visible = within(v, SHOWN.mantle);
        for (const face of faces) face.update(v);
      } else {
        cores.home.update(v);
        throat.update(v, smoothstep(SHOWN.gas[0], SHOWN.gas[1], v));
      }
    },
    dispose() {
      disposeGroup(group, [grain, plate, ...Object.values(rocks).map(({ value }) => value)]);
    },
  };
}
