import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { COURSE_METRES, roadLift } from '../../../sim/mirage/course.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { captureModeOf } from '../../capture-mode.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { lineWall } from './aqueduct-lining.ts';
import { fillSheet, rubbleBed, SCARS, type Bed } from './aqueduct-losses.ts';
import { fillShader, RUIN_SKIN, ruinShader } from './aqueduct-skin.ts';
import { breath, dressKit, type Rest } from './aqueduct-stones.ts';
import { wearKit } from './aqueduct-wear.ts';
import { mirageAssets } from './assets.ts';
import { follow } from './crossfade.ts';
import { DAY_FILL_GLSL } from './day-fill.ts';
import { PLANT_ROW, type Dress } from './dress.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { buildFlora, type FloraAssets, type FloraView } from './flora.ts';
import { glslNumber } from './glsl.ts';
import { loadKit, type Kit } from './kit.ts';
import type { LandmarkMaker } from './landmarks.ts';
import { plainTexture } from './land.ts';

export const AQUEDUCT = {
  station: 2238,
  folder: 'mirage/aqueduct',
  waitFrames: 30,
  arrives: [[0, 1080], [2300, COURSE_METRES]],
  fadeSeconds: 1.6,
  fadeFrames: 60,
  changes: [266, 294],
  coreOrder: 1,
  scatter: [0.618, 3.1],
  plants: { seed: 2238, lean: [0, 0.22], reach: 460 },
  clear: { wide: 12.9, tall: 8, low: -1, over: 8.5 },
} as const;

export type RuinPlant = readonly [x: number, y: number, z: number, name: string, scale: number];

export interface RuinNote {
  readonly grain: number;
  readonly plants: readonly RuinPlant[];
  readonly core: readonly (readonly number[])[];
}

interface RuinAssets {
  readonly kit: Kit;
  readonly core: THREE.BufferGeometry;
  readonly note: RuinNote;
  readonly stone: { readonly map: THREE.Texture; readonly normalMap: THREE.Texture; readonly aoMap: THREE.Texture };
  readonly grain: THREE.Texture;
  readonly grainLean: THREE.Texture;
}

async function loadNote(): Promise<RuinNote> {
  const answer = await fetch(`${AQUEDUCT.folder}/aqueduct.json`);
  if (!answer.ok) throw new Error(`Could not load the plants of the aqueduct: ${answer.status}`);
  return await answer.json() as RuinNote;
}

export async function fillCore(panels: RuinNote['core'], kit: Kit, rest: Rest = breath): Promise<THREE.BufferGeometry> {
  const beds: Bed[] = [];
  for (const [turn, scar] of SCARS.entries()) {
    beds.push(rubbleBed(scar, turn));
    await rest();
  }
  for (const { geometry } of kit.get('near') ?? []) {
    beds.push(await lineWall(geometry, rest));
    await rest();
  }
  return fillSheet(coreSheet(panels), beds);
}

export const restFor = (filmed: boolean): Rest => (filmed ? () => Promise.resolve() : breath);

async function loadRuin(rest: Rest): Promise<RuinAssets> {
  const picture = (name: string, colour: boolean, repeat: boolean): Promise<THREE.Texture> => plainTexture(`${AQUEDUCT.folder}/${name}.webp`, colour, repeat);
  const [bare, note, map, normalMap, aoMap, grain, grainLean] = await Promise.all([
    loadKit(`${AQUEDUCT.folder}/aqueduct.bin`), loadNote(), picture('stone-colour', true, false), picture('stone-normal', false, false), picture('stone-surface', false, false), picture('detail-colour', false, true), picture('detail-normal', false, true),
  ]);
  const kit = await dressKit(bare, rest);
  await wearKit(kit, rest);
  return { kit, core: await fillCore(note.core, kit, rest), note, stone: { map, normalMap, aoMap }, grain, grainLean };
}

export const mayArrive = (station: number): boolean => AQUEDUCT.arrives.some(([from, to]) => station >= from && station <= to);

export function ruinPlace(track: Track): THREE.Matrix4 {
  const at = frameAlong(track, AQUEDUCT.station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
  return new THREE.Matrix4().makeBasis(new THREE.Vector3(-at.nx, 0, -at.nz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-at.tx, 0, -at.tz)).setPosition(at.x, roadLift(AQUEDUCT.station), at.z);
}

export function ruinPlants(plants: readonly RuinPlant[], place: THREE.Matrix4, dress: Dress): Dress {
  const names = [...new Set(plants.map(([, , , name]) => name))], wide = Object.keys(PLANT_ROW).length, rows = new Float32Array(plants.length * wide), spot = new THREE.Vector3(), random = seededRandom(AQUEDUCT.plants.seed);
  plants.forEach(([x, y, z, name, scale], row) => {
    spot.set(x, y, z).applyMatrix4(place);
    const at = row * wide;
    rows[at + PLANT_ROW.piece] = names.indexOf(name);
    rows[at + PLANT_ROW.x] = spot.x;
    rows[at + PLANT_ROW.y] = spot.y;
    rows[at + PLANT_ROW.z] = spot.z;
    rows[at + PLANT_ROW.yaw] = between(random, 0, Math.PI * 2);
    rows[at + PLANT_ROW.lean] = between(random, ...AQUEDUCT.plants.lean);
    rows[at + PLANT_ROW.scale] = scale;
    rows[at + PLANT_ROW.station] = AQUEDUCT.station;
    rows[at + PLANT_ROW.seed] = random();
  });
  return { ...dress, plants: rows, note: { ...dress.note, plants: names } };
}

const SHARED = ['position', 'normal', 'uv', 'color'] as const;

export function ownBeds({ kits, sheets }: FloraAssets): FloraAssets {
  const twin = (geometry: THREE.BufferGeometry): THREE.BufferGeometry => {
    const made = new THREE.BufferGeometry();
    made.setIndex(geometry.getIndex());
    for (const name of SHARED) if (geometry.hasAttribute(name)) made.setAttribute(name, geometry.getAttribute(name));
    made.boundingSphere = geometry.boundingSphere?.clone() ?? null;
    return made;
  };
  return { sheets, kits: new Map([...kits].map(([name, kit]) => [name, new Map([...kit].map(([piece, meshes]) => [piece, meshes.map(({ material, geometry }) => ({ material, geometry: twin(geometry) }))] as const))] as const)) };
}

export function coreSheet(panels: RuinNote['core']): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry(), places = new Float32Array(panels.flat());
  geometry.setAttribute('position', new THREE.BufferAttribute(places, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(places.length).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  geometry.setIndex(panels.flatMap((_, panel) => [0, 1, 2, 0, 2, 3].map((corner) => panel * 4 + corner)));
  return geometry;
}

interface Shares {
  readonly near: THREE.Vector2;
  readonly far: THREE.Vector2;
}

export function shareOut(shown: number, away: number, { near, far }: Shares): void {
  const detailed = shown * (1 - smoothstep(...AQUEDUCT.changes, away));
  near.set(0, detailed);
  far.set(detailed, shown);
}

const SHOWN_GLSL = `float ruinNoise = shardHash(floor(gl_FragCoord.xy) * ${glslNumber(AQUEDUCT.scatter[0])} + ${glslNumber(AQUEDUCT.scatter[1])});
if (ruinNoise < uShown.x || ruinNoise >= uShown.y) discard;`;

type Shown = THREE.IUniform<THREE.Vector2>;

function coreSkin({ grain }: RuinAssets, shared: MirageUniforms, shown: Shown): THREE.MeshStandardMaterial {
  const { vertex, declare, normal, fragment, lit } = fillShader();
  return finish(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), shared, 'aqueduct-core', {
    probes: true,
    open: 1,
    uniforms: { uShown: shown, tGrain: { value: grain } },
    vertex,
    declare: `uniform vec2 uShown;\n${declare}`,
    normal,
    fragment: `${SHOWN_GLSL}\n${fragment}\n${DAY_FILL_GLSL}`,
    lit,
  });
}

function stoneSkin({ stone, note, grain, grainLean }: RuinAssets, shared: MirageUniforms, shown: Shown, tone: number): THREE.MeshStandardMaterial {
  const { vertex, declare, normal, fragment, lit } = ruinShader(), material = new THREE.MeshStandardMaterial({ ...stone, color: new THREE.Color(tone, tone, tone), roughnessMap: stone.aoMap, aoMapIntensity: RUIN_SKIN.occlusion, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(1, -1) });
  return finish(material, shared, 'aqueduct', {
    probes: true,
    open: 1,
    uniforms: { uShown: shown, uGrain: { value: note.grain }, tGrain: { value: grain }, tGrainLean: { value: grainLean } },
    vertex,
    declare: `uniform vec2 uShown;\n${declare}`,
    normal,
    fragment: `${SHOWN_GLSL}\n${fragment}\n${DAY_FILL_GLSL}`,
    lit,
  });
}

interface Ruin {
  readonly root: THREE.Group;
  readonly near: THREE.Group;
  readonly far: THREE.Group;
  readonly plants: FloraView;
}

function buildRuin(assets: RuinAssets, track: Track, shared: MirageUniforms, shares: Shares): Ruin {
  const root = new THREE.Group(), near = new THREE.Group(), far = new THREE.Group(), stones = new THREE.Group(), shown = { near: { value: shares.near }, far: { value: shares.far } }, skins = { near: stoneSkin(assets, shared, shown.near, 1), far: stoneSkin(assets, shared, shown.far, RUIN_SKIN.distant) }, place = ruinPlace(track), { flora, dress } = mirageAssets();
  const put = (into: THREE.Group, name: string, geometry: THREE.BufferGeometry, material: THREE.Material, side: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `aqueduct-${name}`;
    mesh.scale.z = side;
    mesh.layers.set(UNREFLECTED_LAYER);
    into.add(mesh);
    return mesh;
  };
  const stand = (into: THREE.Group, name: string, mirrored: boolean): void => {
    for (const { geometry } of assets.kit.get(name) ?? []) for (const side of mirrored ? [1, -1] : [1]) {
      const mesh = put(into, name, geometry, into === far ? skins.far : skins.near, side);
      mesh.castShadow = mesh.receiveShadow = true;
      if (into === far) mesh.layers.enable(WATER_LAYER);
    }
  };
  stand(near, 'near', true);
  const fill = coreSkin(assets, shared, shown.near);
  for (const side of [1, -1]) {
    const sheet = put(near, 'core', assets.core, fill, side);
    sheet.receiveShadow = true;
    sheet.renderOrder = AQUEDUCT.coreOrder;
  }
  stand(near, 'rubble', false);
  stand(far, 'far', true);
  stones.add(near, far);
  stones.applyMatrix4(place);
  const plants = buildFlora(ownBeds(flora), ruinPlants(assets.note.plants, place, dress), shared);
  root.add(stones, plants.group);
  root.updateMatrixWorld(true);
  return { root, near, far, plants };
}

export const buildAqueduct: LandmarkMaker = ({ track, shared, stage }) => {
  const group = new THREE.Group(), shares: Shares = { near: new THREE.Vector2(), far: new THREE.Vector2() }, middle = new THREE.Vector3().setFromMatrixPosition(ruinPlace(track)), ahead = new THREE.Vector3();
  const filmed = captureModeOf(typeof window === 'undefined' ? '' : window.location.search) !== null;
  let frames = 0, shown = 0, ruin: Ruin | null = null;
  const start = async (): Promise<void> => {
    const built = buildRuin(await loadRuin(restFor(filmed)), track, shared, shares);
    group.add(built.root);
    await stage.settleIn(built.root);
    group.visible = filmed;
    if (filmed) shown = 1;
    ruin = built;
  }, begin = (): void => { start().catch((error: unknown) => console.error(error)); };
  group.name = 'aqueduct';
  if (filmed) begin();
  return {
    group,
    overlays: [group],
    update({ dt, eye, station }) {
      if (++frames === AQUEDUCT.waitFrames && !filmed) begin();
      if (!ruin) return;
      group.visible ||= mayArrive(station);
      if (!group.visible) return;
      const away = Math.hypot(eye.x - middle.x, eye.z - middle.z);
      shown = Math.min(1, shown + Math.max(dt / AQUEDUCT.fadeSeconds, 1 / AQUEDUCT.fadeFrames));
      shareOut(shown, away, shares);
      ruin.near.visible = shares.near.y > shares.near.x;
      ruin.far.visible = shares.far.y > shares.far.x;
      ruin.plants.group.visible = away < AQUEDUCT.plants.reach;
      if (!ruin.plants.group.visible) return;
      stage.camera.getWorldDirection(ahead);
      ruin.plants.update(follow(shared, Math.atan2(ahead.x, ahead.z)));
    },
  };
};
