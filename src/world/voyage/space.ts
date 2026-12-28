import * as THREE from 'three';
import { disposeGroup, freshLight, type Realm, type RealmTools } from './realm.ts';
import { buildCurrents } from './space-currents.ts';
import { buildDome } from './space-dome.ts';
import { buildEruption } from './space-eruption.ts';
import { buildGlare } from './space-glare.ts';
import { buildSpaceLight } from './space-light.ts';
import { freshSpace, spaceAt } from './space-plan.ts';
import { buildPlasma, plasmaShake } from './space-plasma.ts';
import { buildRocket } from './space-rocket.ts';
import { buildStars } from './space-stars.ts';
import { buildStation } from './space-station.ts';
import { SPACE_LOOK } from './voyage-looks.ts';

export async function* buildSpace(tools: RealmTools): AsyncGenerator<void, Realm> {
  const group = new THREE.Group(), light = freshLight(SPACE_LOOK), state = freshSpace();
  const lights = yield* buildSpaceLight(tools, light), dome = yield* buildDome(tools), stars = buildStars(tools.light), glare = buildGlare();
  yield;
  const eruption = yield* buildEruption(tools, dome), station = yield* buildStation(tools), rocket = yield* buildRocket(tools);
  yield;
  const currents = buildCurrents(tools, dome.billow), plasma = buildPlasma(dome.billow, tools.light);
  let shake = 0;
  group.add(dome.mesh, currents.trails, currents.sparks, stars.points, eruption.group, station.group, plasma.group, glare.mesh);
  if (rocket) group.add(rocket.group);
  yield;
  return {
    group, light, overlays: [dome.mesh, currents.trails, currents.sparks, stars.points, ...eruption.overlays, station.lamps, ...(rocket?.overlays ?? []), ...plasma.overlays, glare.mesh],
    get shake() { return shake; },
    update(view) {
      const { v, seconds } = view;
      spaceAt(v, state);
      lights(state);
      currents.update(view, light);
      dome.update(state, view);
      stars.update(state);
      eruption.update(state, view);
      rocket?.update(v, seconds);
      station.update(v, seconds);
      plasma.update(view);
      glare.update(state, view);
      shake = plasmaShake(view.kit.heat, v);
    },
    dispose: () => { disposeGroup(group); },
  };
}
