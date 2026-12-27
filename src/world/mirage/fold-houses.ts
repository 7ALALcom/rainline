import * as THREE from 'three';
import { seededRandom } from '../random.ts';
import { fadedDepth, fadeHolds } from './crossfade.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { FOLD_LOT, FOLD_VIEW } from './fold-layout.ts';
import { FOLD_LIGHT_LIT, FOLD_LIGHT_PARS } from './fold-light.ts';
import { glslNumber, glslVectors } from './glsl.ts';
import { HERD, shellOf } from './herd.ts';
import { baySheet } from './town-bays.ts';
import { TOWN_PAINT, washAt } from './town-paint.ts';
import { TOWN_NORMAL, TOWN_OCCLUDED, TOWN_PARS, TOWN_SKIN, TOWN_VERTEX, townFragment, townLevel } from './town-skin.ts';
import { TOWN, type TownAssets } from './town.ts';

const HOUSES = {
  seed: 4621,
  churches: [0.74, 0.91],
  spill: { reach: 0.56, gain: 0.32 },
  tiles: { lots: 61.7, looks: [[2.5, 0.9, 0.42], [1.3, 0.72, 0.46], [2.1, 1.44, 0.94], [0.72, 0.75, 0.8]] },
  plans: [
    { name: 'house-00', scale: [1.14, 0.97, 0.96] },
    { name: 'house-06', scale: [1.06, 1, 1] },
    { name: 'house-14', scale: [1.09, 1, 0.91] },
    { name: 'house-03', scale: [0.92, 1, 0.92] },
    { name: 'house-12', scale: [1.12, 1, 1] },
    { name: 'house-07', scale: [0.87, 0.98, 1] },
    { name: 'house-13', scale: [1, 1, 0.94] },
  ],
  church: { name: 'house-08', scale: [0.79, 0.86, 0.87] },
} as const;

const FORMS = [...HOUSES.plans, HOUSES.church] as const;
type Triple = readonly [number, number, number];
type Level = typeof TOWN.levels[number];

interface FoldHouse {
  readonly name: string;
  readonly piece: number;
  readonly scale: Triple;
  readonly colour: Triple;
  readonly shutter: number;
  readonly seed: number;
}

export function foldHouse(site: number, count: number): FoldHouse {
  const { plans, churches } = HOUSES, church = churches.some((at) => Math.floor(count * at) === site);
  const piece = church ? plans.length : Math.floor((site * HERD.spread % 1) * plans.length);
  const { name, scale } = FORMS[piece] ?? FORMS[0];
  const random = seededRandom(HOUSES.seed + site), { colours, steps } = TOWN_SKIN.shutters;
  const wash = TOWN_PAINT.washes[church ? 0 : washAt(random(), 'street')] ?? TOWN_PAINT.washes[0];
  return { name, piece, scale, colour: wash.colour, shutter: Math.floor(random() * colours.length) / steps, seed: random() };
}

const { spill: { reach, gain }, tiles } = HOUSES;
const SPILL = `
  float foldSill = (1.0 - smoothstep(0.0, ${glslNumber(reach)} + townFine, townRing)) * townOpening * (1.0 - townTone.b);
  totalEmissiveRadiance += townGlow * diffuseColor.rgb * foldSill * townLate * ${glslNumber(gain)};
  diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) * FOLD_TILES[int(fract(townSeed * ${glslNumber(tiles.lots)}) * ${glslNumber(tiles.looks.length)})], townTiled * townLate);`;

export function foldFoundation(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const geometry = shellOf(source), position = source.getAttribute('position').clone();
  for (let i = 0; i < position.count; i++) position.setY(i, Math.max(position.getY(i), FOLD_LOT.foundation));
  geometry.setAttribute('position', position);
  return geometry;
}

function houseSkin(assets: TownAssets, level: Level, shared: MirageUniforms, bays: THREE.Texture, uFoldPresence: THREE.IUniform<number>): THREE.MeshStandardMaterial {
  const near = level.name === 'near', { map, normalMap } = assets[level.name];
  const material = new THREE.MeshStandardMaterial({ map, normalMap, roughness: near ? 1 : TOWN.farRough, metalness: near ? 1 : 0 });
  return finish(material, shared, `fold-houses-${level.name}`, {
    fade: 'detail',
    uniforms: {
      uFoldPresence,
      tTownMask: { value: assets.mask }, tTownSurface: { value: assets.near.surface },
      tTownBays: { value: bays }, uTownLevel: { value: new THREE.Vector3(...townLevel(near)) },
    },
    vertex: TOWN_VERTEX,
    declare: `${FOLD_VIEW.declare}\n${glslVectors('FOLD_TILES', HOUSES.tiles.looks)}\nuniform float uDusk;\n${TOWN_PARS}\n${FOLD_LIGHT_PARS}`,
    cutout: FOLD_VIEW.cutout,
    normal: TOWN_NORMAL,
    fragment: townFragment('', SPILL),
    lit: FOLD_LIGHT_LIT,
    occluded: TOWN_OCCLUDED,
  });
}

interface Lot {
  readonly site: THREE.Matrix4;
  readonly house: FoldHouse;
}

interface FoldHouses {
  readonly group: THREE.Group;
  update(): void;
}

export function buildFoldHouses(assets: TownAssets, shared: MirageUniforms, sites: readonly THREE.Matrix4[], uFoldPresence = { value: 1 }): FoldHouses {
  const group = new THREE.Group(), batches: (() => void)[] = [];
  group.name = 'fold-houses';
  const lots = sites.map((site, i): Lot => ({ site, house: foldHouse(i, sites.length) }));
  const shapes = (level: Level): THREE.BufferGeometry[] => FORMS.map(({ name }) => {
    const piece = assets.kit.get(`${name}-${level.name}`)?.[0];
    if (!piece) throw new Error(`Missing ${level.name} model for ${name}`);
    return piece.geometry;
  });
  const [near, far] = TOWN.levels, models = { near: shapes(near), far: shapes(far) };
  const bays = baySheet(models.near, models.far), pose = new THREE.Matrix4();
  for (const level of TOWN.levels) {
    const material = houseSkin(assets, level, shared, bays, uFoldPresence);
    if (level === near) material.addEventListener('dispose', () => bays.dispose());
    const depth = fadedDepth(material, shared, { fade: 'detail', pars: FOLD_VIEW.declare, uniforms: { uFoldPresence }, cutout: 'if (shadeNoise >= uFoldPresence) discard;' });
    models[level.name].forEach((source, piece) => {
      const rows = lots.filter(({ house }) => house.piece === piece), first = rows[0];
      if (!first) return;
      const scale = new THREE.Vector3(...first.house.scale), geometry = foldFoundation(source);
      if (!geometry.hasAttribute('color')) geometry.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(geometry.getAttribute('position').count * 4).fill(255), 4, true));
      const mesh = new THREE.InstancedMesh(geometry, material, rows.length);
      geometry.addEventListener('dispose', () => mesh.dispose());
      mesh.name = `fold-${first.house.name}-${level.name}`;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.customDepthMaterial = depth;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const paints = new THREE.InstancedBufferAttribute(new Float32Array(rows.length * 4), 4).setUsage(THREE.DynamicDrawUsage);
      const kinds = new THREE.InstancedBufferAttribute(new Float32Array(rows.length), 1).setUsage(THREE.DynamicDrawUsage);
      const fades = new THREE.InstancedBufferAttribute(new Float32Array(rows.length * 4), 4);
      for (let i = 0; i < rows.length; i++) fades.setXYZW(i, level.from, level.until, 0, 0);
      geometry.setAttribute('aPaint', paints).setAttribute('aHouse', kinds).setAttribute('aFade', fades);
      group.add(mesh);
      batches.push(() => {
        const watch = shared.uWatch.value;
        let count = 0;
        for (const { site, house } of rows) {
          const e = site.elements, away = Math.hypot(e[12] - watch.x, e[14] - watch.y);
          if (!fadeHolds(level.from, level.until, away, watch.z, 0)) continue;
          mesh.setMatrixAt(count, pose.copy(site).scale(scale));
          paints.setXYZW(count, ...house.colour, house.seed);
          kinds.setX(count, house.piece + house.shutter);
          count++;
        }
        mesh.count = count;
        mesh.visible = count > 0;
        if (mesh.visible) mesh.instanceMatrix.needsUpdate = paints.needsUpdate = kinds.needsUpdate = true;
      });
    });
  }
  const update = (): void => { for (const fill of batches) fill(); };
  update();
  return { group, update };
}
