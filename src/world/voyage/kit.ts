import * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import type { VoyageKit } from '../../../sim/mirage/voyage.ts';
import { castClose } from '../../render/close-shadow.ts';
import { loadModel } from '../../render/models.ts';
import type { CoatUniforms } from '../car-coat.ts';
import { CRAFT_KIND } from '../craft-coat.ts';
import type { CraftKit } from '../craft-kit.ts';
import { litVoyageCraft } from './field-light.ts';
import { createKitUniforms, machineCoat, type KitUniforms } from './kit-coat.ts';
import { createRocketFlame, flamePower } from './kit-flame.ts';
import { createHeatSkin } from './kit-heat.ts';
import { KitFrame, type KitNode } from './kit-rig.ts';
import { poseRockets, rocketBurn, ROCKET_NODES } from './kit-rockets.ts';
import { ASIDE, face, freshSlab, handBack, plainly, RECORD, shapeOf, vertex, type Skin, type Slab } from './kit-slab.ts';
import { createPacer, type Pacer } from './sea-grid.ts';
import { tidalStretch } from './tidal.ts';

export const VOYAGE_KIT_FILES = { full: 'voyage/kit/voyage-kit.glb', light: 'voyage/kit/voyage-kit-light.glb' } as const;

export const KIT_MOTION = {
  clock: 600,
  warmth: { at: [0, 1.3, -3], power: 7 },
  around: { middle: [0, 0.6, 0.6], radius: 6 },
  scatter: { by: [3.7, 1.9, 5.3], every: [7, 5, 3] },
  livery: { x: 1, y: 0.5, z: { Rocket: -0.45, RocketArm: -1.45 }, along: 0.6 },
  panel: { at: [0.3, 0, 0.21], along: 0.4 },
} as const;

export interface KitRide {
  readonly kit: VoyageKit;
  readonly v: number;
  readonly steer: number;
  readonly pitch: number;
  readonly dt: number;
}

export type KitModel = ReadonlyMap<string, Readonly<Partial<Record<'machine' | 'paint', THREE.BufferGeometry>>>>;

export async function loadVoyageKit(size: keyof typeof VOYAGE_KIT_FILES): Promise<KitModel> {
  const { scene } = await loadModel(VOYAGE_KIT_FILES[size]);
  return kitModel(scene);
}

export function kitModel(scene: THREE.Object3D): KitModel {
  const model = new Map<string, Partial<Record<'machine' | 'paint', THREE.BufferGeometry>>>();
  scene.traverse((part) => {
    if (!(part instanceof THREE.Mesh) || !(part.material instanceof THREE.Material)) return;
    const name = part.name.replace(/_\d+$/, ''), own = model.has(name) || !part.parent || part.parent.name === '' || part.parent.name === 'VoyageKit' ? name : part.parent.name, held = model.get(own) ?? {};
    held[part.material.name === 'Paint' ? 'paint' : 'machine'] = part.geometry as THREE.BufferGeometry;
    model.set(own, held);
  });
  return model;
}

interface Plain {
  readonly place: Float32Array;
  readonly way: Float32Array;
  readonly shade: Float32Array | null;
  readonly kind: Float32Array | null;
  readonly index: ArrayLike<number>;
}

function plainPart(shape: THREE.BufferGeometry): Plain {
  const index = shape.getIndex(), all = (name: string, size: number): Float32Array | null => (shape.hasAttribute(name) ? plainly(shape.getAttribute(name), size) : null), place = all('position', 3), way = all('normal', 3);
  if (!index || !place || !way) throw new Error('A part of the voyage kit has no triangles');
  return { place, way, shade: all('_ao', 1), kind: all('_kind', 1), index: index.array };
}

const record = new Float64Array(RECORD.wide);

function layPart({ place, way, shade, kind, index }: Plain, slot: number, mirrored: boolean, border: number | null, into: Slab): void {
  const { livery, panel, scatter } = KIT_MOTION, { rest, note } = RECORD, first = into.count, hand = mirrored ? -1 : 1;
  record.fill(0);
  if (border !== null) record.set([livery.x, livery.y, 0, CRAFT_KIND.part], note);
  for (let i = 0; i < place.length; i += 3) {
    const z = place[i + 2] ?? 0;
    for (let k = 0; k < 3; k++) {
      record[k] = (place[i + k] ?? 0) * (k === 0 ? hand : 1);
      record[RECORD.way + k] = (way[i + k] ?? 0) * (k === 0 ? hand : 1);
      record[rest + k] = border === null ? (record[k] ?? 0) + (scatter.by[k] ?? 0) * (slot % (scatter.every[k] ?? 1)) : (ASIDE[k] ?? 0) + (panel.at[k] ?? 0) + (k === 2 ? z * panel.along : 0);
    }
    if (border === null) record[note + 3] = kind ? kind[i / 3] ?? 0 : 0;
    else record[note + 2] = border + z * livery.along;
    record[RECORD.shade] = shade ? shade[i / 3] ?? 1 : 1;
    vertex(into, slot, record);
  }
  for (let i = 0; i < index.length; i += 3) face(into, (index[i] ?? 0) + first, (index[i + 1] ?? 0) + first, (index[i + 2] ?? 0) + first, mirrored);
}

const borders: Readonly<Record<string, number>> = KIT_MOTION.livery.z;

interface Family {
  readonly group: THREE.Group;
  readonly frame: KitFrame;
}

export interface KitHost {
  readonly craft: CraftKit;
  readonly coats: CoatUniforms;
  readonly root: THREE.Object3D;
  readonly view: number;
}

interface Bench {
  readonly model: KitModel;
  readonly host: KitHost;
  readonly machine: THREE.Material;
  readonly read: Map<THREE.BufferGeometry, Plain>;
  readonly pacer: Pacer;
}

function readOnce(shape: THREE.BufferGeometry, read: Map<THREE.BufferGeometry, Plain>): Plain {
  const known = read.get(shape) ?? plainPart(shape);
  read.set(shape, known);
  return known;
}

function slabFor(skin: Skin, nodes: readonly KitNode[], model: KitModel): Slab {
  let vertices = 0, corners = 0;
  for (const { part } of nodes) {
    const shape = model.get(part)?.[skin];
    vertices += shape?.getAttribute('position').count ?? 0;
    corners += shape?.getIndex()?.count ?? 0;
  }
  return freshSlab(vertices, corners);
}

function* raise(nodes: readonly KitNode[], { model, host: { craft, root, view }, machine, read, pacer }: Bench): Generator<void, Family> {
  const group = new THREE.Group(), frame = new KitFrame(nodes.length), { middle, radius } = KIT_MOTION.around;
  const slabs: Record<Skin, Slab> = { machine: slabFor('machine', nodes, model), paint: slabFor('paint', nodes, model) };
  for (const [slot, { part, mirrored }] of nodes.entries()) {
    const shapes = model.get(part);
    if (!shapes) throw new Error(`The voyage kit has no ${part}`);
    if (shapes.machine) layPart(readOnce(shapes.machine, read), slot, mirrored, null, slabs.machine);
    if (shapes.paint) layPart(readOnce(shapes.paint, read), slot, mirrored, borders[part] ?? 0, slabs.paint);
    yield* handBack(pacer);
  }
  const materials: readonly [Skin, THREE.Material | undefined][] = [['machine', machine], ['paint', craft.made.get('Paint')]];
  for (const [skin, material] of materials) {
    if (!material || slabs[skin].used === 0) continue;
    const around = new THREE.Sphere(new THREE.Vector3(...middle), radius), mesh = new THREE.SkinnedMesh(shapeOf(slabs[skin], around), material);
    mesh.name = `Voyage rockets ${skin}`;
    mesh.bindMode = THREE.DetachedBindMode;
    mesh.bind(frame, new THREE.Matrix4());
    mesh.boundingSphere = around;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    castClose(mesh, root, view);
    group.add(mesh);
    yield* handBack(pacer);
  }
  group.name = 'Voyage rockets';
  group.visible = false;
  return { group, frame };
}

export interface FittedKit {
  readonly group: THREE.Group;
  readonly veils: THREE.Group;
  readonly uniforms: KitUniforms;
  update(ride: KitRide): void;
  warm(light: THREE.PointLight, home: readonly [number, number, number]): void;
  dispose(): void;
}

export function* buildVoyageKit(model: KitModel, host: KitHost): Generator<void, FittedKit> {
  const group = new THREE.Group(), veils = new THREE.Group(), uniforms = createKitUniforms(), machine = litVoyageCraft(machineCoat(host.coats, uniforms)), bright = host.craft.made.get('Titanium'), pacer = createPacer();
  const bench: Bench = { model, host, machine, read: new Map(), pacer };
  const rockets = yield* raise(ROCKET_NODES, bench);
  const flame = createRocketFlame(), heat = createHeatSkin(host.craft), held = { rockets: 0, steer: 0, climb: 0 };
  group.visible = false;
  group.name = 'Voyage kit';
  group.add(rockets.group);
  veils.name = 'Voyage veils';
  veils.add(flame.mesh, heat.group);
  const holdRockets = (into: Float32Array): void => poseRockets(held.rockets, held, into, flame.mouths);
  return {
    group,
    veils,
    uniforms,
    update({ kit, v, steer, pitch, dt }) {
      held.rockets = kit.rockets;
      held.steer = steer;
      held.climb = pitch;
      rockets.group.visible = kit.rockets > 0;
      uniforms.uKitTime.value = (uniforms.uKitTime.value + dt) % KIT_MOTION.clock;
      heat.update(kit.heat, uniforms.uKitTime.value);
      flame.update(kit.rockets, v, dt);
      tidalStretch(group, v, kit.rockets);
      veils.scale.copy(group.scale);
      veils.position.copy(group.position);
      group.visible = rockets.group.visible;
      if (!group.visible) return;
      if (bright) {
        machine.envMap = bright.envMap;
        machine.envMapIntensity = bright.envMapIntensity;
      }
      uniforms.uKitBurn.value = rocketBurn(kit.rockets);
      rockets.frame.hold(holdRockets);
    },
    warm(light, home) {
      const { at, power } = KIT_MOTION.warmth, share = rocketBurn(held.rockets);
      light.position.set(lerp(home[0], at[0], share), lerp(home[1], at[1], share), lerp(home[2], at[2], share));
      light.position.multiply(group.scale).add(group.position);
      light.intensity += power * flamePower(held.rockets);
    },
    dispose() {
      machine.dispose();
      flame.dispose();
      heat.dispose();
      rockets.frame.dispose();
      rockets.group.traverse((mesh) => { if (mesh instanceof THREE.SkinnedMesh) mesh.geometry.dispose(); });
    },
  };
}
