import * as THREE from 'three';
import { FOLD, foldLift, foldPose } from '../../../sim/mirage/fold.ts';
import { BLOCKS, foldLamps, foldLots } from '../../../sim/mirage/fold-blocks.ts';
import { mirageAssets } from './assets.ts';
import { finish } from './finish.ts';
import { buildFoldHouses } from './fold-houses.ts';
import { foldMatrix } from './fold-layout.ts';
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

export const buildFold: LandmarkMaker = ({ track, shared }) => {
  const group = new THREE.Group(), street = buildFoldStreet(track, shared);
  const lots = foldLots(), sites = lots.map((site) => foldMatrix(track, site));
  const houses = buildFoldHouses(mirageAssets().town, shared, sites);
  const traffic = buildFoldTraffic(track, shared);
  const lights = foldLamps(), matrix = new THREE.Matrix4(), part = new THREE.Matrix4(), { frame, glass } = streetlight();
  const iron = finish(new THREE.MeshStandardMaterial({ color: LAMP.paint, roughness: LAMP.roughness, metalness: LAMP.metalness }), shared, 'fold-lamp', { slim: true });
  const warm = new THREE.Color().setRGB(...LAMP.warm);
  const bulbs = finish(new THREE.MeshStandardMaterial({ color: 0 }), shared, 'fold-bulb', { slim: true, fragment: 'totalEmissiveRadiance *= vSlim;' });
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
  group.add(street.mesh, houses.group, poles, lenses, traffic.group);
  let last = Number.NaN, lastLift = Number.NaN;
  return {
    group, overlays: [houses.group, lenses, traffic.group],
    update({ station, night }) {
      group.visible = station > FOLD.rise[0] && station < FOLD.sink[1];
      if (!group.visible) return;
      group.position.y = foldLift(station);
      bulbs.emissive.copy(warm).multiplyScalar(Math.max(LAMP.lit, night));
      traffic.update(station, night);
      const pose = foldPose(station);
      if (pose !== last || group.position.y !== lastLift) {
        last = pose;
        lastLift = group.position.y;
        street.update(station);
        lots.forEach((site, i) => foldMatrix(track, site, station, sites[i]));
        let count = 0;
        for (const site of lights) {
          foldMatrix(track, site, station, matrix);
          if (matrix.elements[8] === 0 && matrix.elements[10] === 0) continue;
          frame.forEach((piece, j) => poles.setMatrixAt(count * frame.length + j, part.multiplyMatrices(matrix, piece)));
          lenses.setMatrixAt(count++, part.multiplyMatrices(matrix, glass));
        }
        poles.count = count * frame.length;
        lenses.count = count;
        poles.instanceMatrix.needsUpdate = lenses.instanceMatrix.needsUpdate = true;
      }
      houses.update();
    },
  };
};
