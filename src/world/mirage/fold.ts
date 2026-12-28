import * as THREE from 'three';
import { foldLift, foldPose } from '../../../sim/mirage/fold.ts';
import { BLOCKS, foldLamps, foldLots } from '../../../sim/mirage/fold-blocks.ts';
import { mirageAssets } from './assets.ts';
import { finish } from './finish.ts';
import { buildFoldGardens } from './fold-gardens.ts';
import { buildFoldHouses } from './fold-houses.ts';
import { FOLD_VIEW, foldMatrix, foldPresence } from './fold-layout.ts';
import { paveBeforeGrid } from './fold-paving.ts';
import { buildFoldStreet } from './fold-street.ts';
import { buildFoldTraffic } from './fold-traffic.ts';
import type { LandmarkMaker } from './landmarks.ts';

const LAMP = {
  base: [0.27, 0.95, 0.27],
  stem: 0.15, shade: [0.68, 0.22, 0.55], lens: [0.58, 0.12, 0.45],
  paint: 0x364047, warm: [3.8, 2.85, 1.98], lit: 0.14, roughness: 0.48, metalness: 0.48,
} as const;

export function streetlight() {
  const { height, reach } = BLOCKS.lamp, { stem, shade, base, lens } = LAMP;
  const frame = [
    new THREE.Matrix4().makeScale(...base).setPosition(0, base[1] / 2, 0),
    new THREE.Matrix4().makeScale(stem, height, stem).setPosition(0, height / 2, 0),
    new THREE.Matrix4().makeScale(stem, stem, reach).setPosition(0, height, reach / 2),
    new THREE.Matrix4().makeScale(...shade).setPosition(0, height, reach),
  ];
  const glass = new THREE.Matrix4().makeScale(...lens).setPosition(0, height - (shade[1] + lens[1]) / 2, reach);
  return { frame, glass };
}

export const buildFold: LandmarkMaker = ({ track, shared, stage }) => {
  const { town, flora } = mirageAssets();
  const uFoldPresence = { value: 0 }, group = new THREE.Group(), street = buildFoldStreet(track, shared, town.far.map, uFoldPresence);
  const lots = foldLots(), sites = lots.map((site) => foldMatrix(track, site));
  const houses = buildFoldHouses(town, shared, sites, uFoldPresence), gardens = buildFoldGardens(track, { flora, town }, shared, sites, uFoldPresence);
  const traffic = buildFoldTraffic(track, shared), pave = paveBeforeGrid(stage, street.mesh);
  const lights = foldLamps(), matrix = new THREE.Matrix4(), part = new THREE.Matrix4(), { frame, glass } = streetlight();
  const lit = { ...FOLD_VIEW, uniforms: { uFoldPresence }, slim: true };
  const iron = finish(new THREE.MeshStandardMaterial({ color: LAMP.paint, roughness: LAMP.roughness, metalness: LAMP.metalness }), shared, 'fold-lamp', lit);
  const warm = new THREE.Color().setRGB(...LAMP.warm);
  const bulbs = finish(new THREE.MeshStandardMaterial({ color: 0 }), shared, 'fold-bulb', { ...lit, fragment: 'totalEmissiveRadiance *= vSlim;' });
  const poles = new THREE.InstancedMesh(new THREE.BoxGeometry(), iron, lights.length * frame.length);
  const lenses = new THREE.InstancedMesh(new THREE.BoxGeometry(), bulbs, lights.length);
  for (const mesh of [poles, lenses]) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.geometry.addEventListener('dispose', () => mesh.dispose());
  }
  poles.name = 'fold-lamps';
  lenses.name = 'fold-bulbs';
  group.name = 'folded-waterfront';
  group.visible = false;
  group.add(street.mesh, houses.group, gardens.group, poles, lenses, traffic.group);
  let last = Number.NaN, seconds = 0;
  return {
    group, overlays: [houses.group, gardens.group, lenses, traffic.group],
    update({ dt, station, night }) {
      seconds += dt;
      uFoldPresence.value = foldPresence(station);
      group.visible = uFoldPresence.value > 0;
      pave();
      traffic.update(station, night, seconds);
      if (!group.visible) return;
      group.position.y = foldLift(station);
      bulbs.emissive.copy(warm).multiplyScalar(Math.max(LAMP.lit, night));
      const pose = foldPose(station);
      if (pose !== last) {
        last = pose;
        street.update(station);
        lots.forEach((site, i) => foldMatrix(track, site, station, sites[i]));
        gardens.place(station);
        lights.forEach((site, i) => {
          foldMatrix(track, site, station, matrix);
          frame.forEach((piece, j) => poles.setMatrixAt(i * frame.length + j, part.multiplyMatrices(matrix, piece)));
          lenses.setMatrixAt(i, part.multiplyMatrices(matrix, glass));
        });
        poles.instanceMatrix.needsUpdate = lenses.instanceMatrix.needsUpdate = true;
      }
      houses.update();
      gardens.update(station);
    },
  };
};
