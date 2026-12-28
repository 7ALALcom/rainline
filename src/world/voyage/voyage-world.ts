import * as THREE from 'three';
import { freshParts, type CraftParts } from '../../../sim/mirage/craft.ts';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import { halfOf, type Half } from '../../../sim/mirage/voyage-path.ts';
import type { VoyageWay } from '../../../sim/mirage/voyage-way.ts';
import { freshKit, MARK, type Realm as RealmName, type VoyageKit } from '../../../sim/mirage/voyage.ts';
import { yieldWhileLoading } from '../../render/gpu-rest.ts';
import type { Stage } from '../../render/stage.ts';
import { holdsLess, ownDevice } from '../../render/small-pictures.ts';
import { ROAD_ORDER } from '../road-order.ts';
import { createTools, type OwnTools, type Realm, type RealmLight, type RealmMaker, type RealmView } from './realm.ts';
import { createSeamVeil, WASH } from './seams.ts';
import { createVoyageUniforms } from './voyage-light.ts';
import { loadVoyageField } from './field-light.ts';

export type RealmMakers = Readonly<Record<RealmName, () => Promise<RealmMaker>>>;

export interface VoyageStep {
  readonly v: number;
  readonly dt: number;
  readonly speed: number;
  readonly craft: THREE.Matrix4;
  readonly parts: CraftParts;
  readonly kit: VoyageKit;
}

export type VoyageStage = Pick<Stage, 'renderer' | 'camera' | 'settleIn' | 'forget' | 'hideFromAo' | 'resetShutter' | 'awake'>;

const LOADING = { tries: 3, breathMs: 12 } as const;
const ORDER: readonly RealmName[] = ['sea', 'earth', 'space', 'home'];

export function realmShown(v: number, eyeHeight: number): RealmName | null {
  if (v < MARK.reef && eyeHeight > SEA_LEVEL) return null;
  if (v < MARK.bites + 6) return 'sea';
  if (v < MARK.bursts + 4) return 'earth';
  return v < MARK.wings ? 'space' : 'home';
}

export function createVoyageWorld(stage: VoyageStage, makers: RealmMakers) {
  const group = new THREE.Group(), realms = new Map<RealmName, Realm>(), uniforms = createVoyageUniforms(), veil = createSeamVeil(), ahead = new THREE.Vector3(), eye = new THREE.Vector3();
  let field: Awaited<ReturnType<typeof loadVoyageField>> | null = null;
  let loading: Promise<void> | null = null, tools: OwnTools | null = null, tries = 0, ready = false, shown: RealmName | null = null, half: Half = 'down', disposed = false;
  group.name = 'Voyage';
  group.add(veil.mesh);

  async function build(trip: VoyageWay): Promise<void> {
    const making = createTools(stage.renderer, trip.path, uniforms, holdsLess(ownDevice()));
    tools = making;
    const settling = [stage.settleIn(veil.mesh, ROAD_ORDER.trip)];
    for (const name of ORDER) {
      const steps = (await makers[name]())(making);
      let step = await steps.next();
      while (!step.done) {
        await yieldWhileLoading(stage.awake ? LOADING.breathMs : 0);
        step = await steps.next();
      }
      const realm = step.value;
      if (disposed) {
        realm.dispose();
        making.dispose();
        return;
      }
      realm.group.name = `Voyage ${name}`;
      realm.group.visible = false;
      group.add(realm.group);
      for (const overlay of realm.overlays ?? []) stage.hideFromAo(overlay);
      realms.set(name, realm);
      settling.push(stage.settleIn(realm.group, ROAD_ORDER.trip));
    }
    const [lighting] = await Promise.all([loadVoyageField(trip.path, uniforms), ...settling]);
    if (disposed) return lighting.dispose();
    field = lighting;
    field.prime(stage.renderer);
    stage.hideFromAo(veil.mesh);
    ready = true;
  }

  function clear(): void {
    field?.dispose();
    field = null;
    for (const realm of realms.values()) {
      group.remove(realm.group);
      stage.forget(realm.group);
      realm.dispose();
    }
    realms.clear();
    tools?.dispose();
    tools = null;
  }

  const show = (name: RealmName | null): void => {
    if (name === shown) return;
    shown = name;
    for (const glow of uniforms.uGlowColour.value) glow.set(0, 0, 0);
    if (!shown) field?.hide();
    for (const [each, realm] of realms) realm.group.visible = each === name;
    stage.resetShutter();
  };

  return {
    group, uniforms,
    get ready() { return ready; },
    get shown() { return shown; },
    get away() { return shown !== null && shown !== 'home'; },
    get shake() { return shown ? realms.get(shown)?.shake ?? 0 : 0; },
    load(trip: VoyageWay): Promise<void> {
      loading ??= build(trip).catch((error: unknown) => {
        clear();
        if (++tries < LOADING.tries && !disposed) loading = null;
        console.error(error);
      });
      return loading;
    },
    update(step: VoyageStep | null): RealmLight | null {
      if (!step || !ready) {
        veil.hide();
        show(null);
        return null;
      }
      const { v, dt, speed, craft, parts, kit } = step, { camera } = stage, next = halfOf(v);
      camera.getWorldDirection(ahead);
      eye.setFromMatrixPosition(camera.matrixWorld);
      uniforms.uVoyageTime.value += dt;
      uniforms.uMetres.value = v;
      uniforms.uCraft.value.setFromMatrixPosition(craft);
      uniforms.uCraftAhead.value.setFromMatrixColumn(craft, 2).normalize();
      uniforms.uCraftSide.value.setFromMatrixColumn(craft, 0).normalize();
      show(realmShown(v, eye.y));
      if (next !== half) {
        half = next;
        stage.resetShutter();
      }
      veil.update(v, eye.y, speed, dt, camera.aspect, eye.distanceTo(uniforms.uCraft.value) < WASH.inside);
      const realm = shown && realms.get(shown);
      if (!realm) return null;
      const view: RealmView = { v, half, dt, seconds: uniforms.uVoyageTime.value, speed, eye, ahead, craft, parts, kit };
      realm.update(view);
      uniforms.uLamps.value = 1 - realm.light.lampDay;
      field?.update(v, kit);
      return shown === 'home' ? null : realm.light;
    },
    dispose(): void {
      disposed = true;
      clear();
      stage.forget(veil.mesh);
      veil.dispose();
    },
  };
}

export type VoyageWorld = ReturnType<typeof createVoyageWorld>;
export const NO_STEP = { parts: freshParts(), kit: freshKit() } as const;
