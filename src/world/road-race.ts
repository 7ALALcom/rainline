import * as THREE from 'three';
import { InstancedBufferGeometry, Object3D } from 'three';
import type { CarState } from '../../sim/car.ts';
import type { Fixtures } from '../../sim/coastline/fixtures.ts';
import type { CircuitDrive } from '../../sim/coastline/race.ts';
import { clamp, mod } from '../../sim/math.ts';
import type { CourseDrive } from '../../sim/mirage/course-drive.ts';
import { guideFirstLap, voyageAsked } from '../road-route.ts';
import type { ForkWay } from '../../sim/mirage/sky-way.ts';
import { isAloft } from '../../sim/mirage/craft.ts';
import { onCrossing } from '../../sim/mirage/fold-ride.ts';
import { followHump, HUMP } from '../../sim/mirage/hump.ts';
import { lapDistance, RACE } from '../../sim/mirage/race-end.ts';
import { createRoadCalls, placeText } from '../../sim/mirage/road-calls.ts';
import { RoadContacts } from '../../sim/mirage/road-contacts.ts';
import { spotOf } from '../../sim/mirage/road-place.ts';
import { createRivals, RIVALS, type Rival, type Rivals } from '../../sim/mirage/rivals.ts';
import { createRoadTraffic, ROAD_TRAFFIC } from '../../sim/mirage/road-traffic.ts';
import { MARK, VOYAGE } from '../../sim/mirage/voyage.ts';
import { voyageAlong } from '../../sim/mirage/voyage-path.ts';
import { LEAD } from '../../sim/mirage/world.ts';
import { createPassByTracker } from '../../sim/passby.ts';
import { frameAlong, sampleAt } from '../../sim/track.ts';
import { vehicleBox, type Traffic } from '../../sim/traffic.ts';
import { roofUnder, type Roof } from '../camera/lens-room.ts';
import { captureLead, raceLaps, roadCast, stagedHit, startsOnGrid } from '../capture-mode.ts';
import { createCraftCrew } from '../fx/craft-crew.ts';
import { createCraftFx } from '../fx/craft-fx.ts';
import type { OfferExhaust } from '../fx/near-exhaust.ts';
import { createRoadHaze } from '../fx/road-haze.ts';
import type { Hud } from '../hud/hud.ts';
import type { RacePlace } from '../hud/race-readout.ts';
import type { Racer } from '../hud/results-panel.ts';
import { runOf, type Run } from '../hud/run-picker.ts';
import { readStorage, writeStorage } from '../page.ts';
import { arcadeRunOf, type ArcadeRun } from '../portal/arcade.ts';
import { holdsLess, ownDevice, type Device } from '../render/small-pictures.ts';
import type { Stage } from '../render/stage.ts';
import type { ActiveVenue } from '../venue-session.ts';
import { foldMotor } from './mirage/fold-motor.ts';
import { seededRandom } from './random.ts';
import { playerRacer, rivalRacer } from './racers.ts';
import { fleetCar } from './rival-fleet.ts';
import { createRivalFx, rivalPools, type FxFrame, type RivalFx, type RivalPools } from './rival-fx.ts';
import { loadRivalView, type RivalView } from './rival-view.ts';
import { createRoadOrder, ROAD_ORDER } from './road-order.ts';
import { createStagedHits, type StagedHits } from './staged-hits.ts';
import { loadTrafficView, roadModels, type TrafficView } from './traffic-view.ts';

export const ROAD_RACE = {
  awayLateral: 60,
  homecoming: 170,
  wakes: 60,
  venue: 'mirage',
  storageKey: 'rainline.mirage-run',
  captureSeed: 7,
  idleStep: 1 / 30,
  rivalHeight: 1.2,
  tripAttempts: 3,
  spray: { full: 1, touch: 0.5 },
} as const;

export const sprayOn = (on: Device): number => (holdsLess(on) ? ROAD_RACE.spray.touch : ROAD_RACE.spray.full);

type GridStage = Pick<Stage, 'scene' | 'awake' | 'settleIn'>;

export async function addToGrid(stage: GridStage, group: Parameters<Stage['settleIn']>[0]): Promise<void> {
  stage.scene.add(group);
  if (stage.awake) await stage.settleIn(group, 'grid');
}

export function showRivalParticles({ overlays }: Pick<RivalPools, 'overlays'>): void {
  for (const mesh of overlays) {
    if (mesh.geometry instanceof InstancedBufferGeometry) mesh.visible = mesh.geometry.instanceCount > 0;
  }
}

export interface RoadRaceOptions {
  readonly stage: GridStage & Pick<Stage, 'camera' | 'hideFromAo' | 'setMovers' | 'firstPicture' | 'arrange' | 'calm'>;
  readonly hud: Pick<Hud, 'toast' | 'setRun' | 'onRun' | 'behindVeil' | 'setLoading'>;
  readonly capture: boolean;
  readonly search: string;
  readonly drive: () => CourseDrive;
  readonly paint: () => string;
  readonly bank: (points: number) => void;
  readonly passed: (heavy: boolean, intensity: number) => void;
}

export interface RoadFrame {
  readonly racing: boolean;
  readonly counting: boolean;
  readonly alpha: number;
  readonly seconds: number;
  readonly dt: number;
  readonly daylight: number;
  readonly wet: number;
  readonly glint: number | null;
  readonly exhaust?: OfferExhaust | undefined;
  readonly tyres?: FxFrame['tyres'];
}

export const firstTraffic = (distance: number, staged: boolean): number => Math.max(staged ? ROAD_TRAFFIC.stagedSpawn : ROAD_TRAFFIC.firstSpawn, HUMP.to - distance);

export const firstRun = (venue: string, capture: boolean): Run | null => (venue === ROAD_RACE.venue && !capture ? runOf(readStorage(ROAD_RACE.storageKey)) : null);

export const seenLateral = (along: number | null, lateral: number): number => (along !== null && voyageAlong(along) < VOYAGE.metres - ROAD_RACE.homecoming ? ROAD_RACE.awayLateral : lateral);

export function sailsOn(along: number | null): boolean {
  if (along === null) return true;
  const v = voyageAlong(along);
  return v < MARK.under || v > MARK.wings + ROAD_RACE.wakes;
}

export function fitOnce(work: () => Promise<void> | undefined) {
  let fitted = false, fitting: Promise<void> | null = null;
  const run = async (): Promise<void> => {
    await work();
    fitted = true;
  };
  return {
    get fitted() { return fitted; },
    fit: (): Promise<void> => fitting ??= run().catch((error: unknown) => {
      fitting = null;
      console.error(error);
    }),
  };
}

export async function prepareVoyage(load: () => Promise<void>, ready: () => boolean): Promise<boolean> {
  for (let attempt = 0; attempt < ROAD_RACE.tripAttempts && !ready(); attempt++) await load();
  return ready();
}

export function createRoadRace({ stage, hud, capture, search, drive, paint, bank, passed }: RoadRaceOptions) {
  const random = capture ? seededRandom(ROAD_RACE.captureSeed) : Math.random, passBys = createPassByTracker(), calls = createRoadCalls(), haze = createRoadHaze();
  let here: ActiveVenue | null = null, road: ReturnType<typeof createRoadTraffic> | null = null, field: Rivals | null = null;
  let traffic: Traffic | null = null, racing: Rivals | null = null, last: { readonly car: CarState; readonly ride: CircuitDrive['ride'] } | null = null;
  let cars: TrafficView | null = null, rivals: RivalView | null = null, carsLoading: Promise<void> | null = null, rivalsLoading: Promise<void> | null = null;
  let run: Run = runOf(readStorage(ROAD_RACE.storageKey)), sprayed = '';
  const hiddenFromAo = new Set<object>(), craftFx = createCraftFx(), crew = createCraftCrew(), share = sprayOn(ownDevice());
  const wantedHit = capture ? stagedHit(search) : null, laps = raceLaps(search, RACE.laps);
  const helm = new Object3D();
  helm.rotation.order = 'YXZ';
  let over = false, staged: StagedHits | null = null, pools: RivalPools | null = null, fx: RivalFx | null = null;
  let weaponAmmo = { gun: 48, missile: 6 }, mineAmmo = 3, selectedWeapon: 'gun' | 'missile' = 'gun', weaponCooldown = 0;

  interface WeaponProjectile { readonly mesh: THREE.Group; distance: number; readonly lateral: number; readonly speed: number; readonly damage: number; readonly missile: boolean; }
  const projectiles: WeaponProjectile[] = [];
  interface HostileProjectile { readonly mesh: THREE.Mesh; distance: number; readonly lateral: number; readonly direction: -1 | 1; readonly speed: number; readonly damage: number; }
  const hostileProjectiles: HostileProjectile[] = [];
  let hostileCooldown = 2.8;
  let hostileHits = 0;
  let weaponHits = 0;
  interface WeaponBlast { readonly mesh: THREE.Mesh; life: number; }
  const blasts: WeaponBlast[] = [];
  interface WeaponMine { readonly mesh: THREE.Group; readonly distance: number; readonly lateral: number; }
  const mines: WeaponMine[] = [];
  interface AmmoPickup { readonly mesh: THREE.Group; readonly distance: number; readonly lateral: number; }
  const ammoPickups: AmmoPickup[] = [];
  let pickupCount = 0;
  const projectileRoot = new THREE.Group();
  stage.scene.add(projectileRoot);
  const projectileFrame = { x: 0, z: 0, tx: 0, tz: 0, nx: 0, nz: 0 };
  const gunMaterial = new THREE.MeshBasicMaterial({ color: 0xffc36a, toneMapped: false });
  const missileMaterial = new THREE.MeshStandardMaterial({ color: 0x343b40, metalness: 0.82, roughness: 0.28, emissive: 0x7b260d, emissiveIntensity: 0.55 });
  const tipMaterial = new THREE.MeshBasicMaterial({ color: 0xff8b36, toneMapped: false });
  const hostileMaterial = new THREE.MeshBasicMaterial({ color: 0xe34b37, toneMapped: false });
  function removeProjectiles(): void {
    for (const p of projectiles) { projectileRoot.remove(p.mesh); p.mesh.traverse((part) => { if (part instanceof THREE.Mesh) part.geometry.dispose(); }); }
    projectiles.length = 0;
    for (const p of hostileProjectiles) { projectileRoot.remove(p.mesh); p.mesh.geometry.dispose(); }
    hostileProjectiles.length = 0;
    hostileCooldown = 2.8;
    for (const blast of blasts) { projectileRoot.remove(blast.mesh); blast.mesh.geometry.dispose(); }
    blasts.length = 0;
    for (const mine of mines) { projectileRoot.remove(mine.mesh); mine.mesh.traverse((part) => { if (part instanceof THREE.Mesh) { part.geometry.dispose(); (part.material as THREE.Material).dispose(); } }); }
    mines.length = 0;
    for (const pickup of ammoPickups) { projectileRoot.remove(pickup.mesh); pickup.mesh.traverse((part) => { if (part instanceof THREE.Mesh) { part.geometry.dispose(); (part.material as THREE.Material).dispose(); } }); }
    ammoPickups.length = 0;
  }
  function placeProjectile(p: WeaponProjectile): void {
    if (!here) return;
    frameAlong(here.track, p.distance, projectileFrame);
    const ground = here.track.relief?.height(mod(p.distance, here.track.length), p.lateral, 0) ?? 0;
    p.mesh.position.set(projectileFrame.x + projectileFrame.nx * p.lateral, ground + (p.missile ? 1.05 : 0.82), projectileFrame.z + projectileFrame.nz * p.lateral);
    p.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(projectileFrame.tx, 0, projectileFrame.tz).normalize());
  }
  function launchProjectile(distance: number, lateral: number, missile: boolean): void {
    const mesh = new THREE.Group();
    if (missile) {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.13, 1.18, 8), missileMaterial);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.34, 8), tipMaterial); nose.position.y = 0.76;
      const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.1, 0.16, 8), tipMaterial); tail.position.y = -0.62;
      mesh.add(body, nose, tail);
    } else mesh.add(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.52, 6), gunMaterial));
    const p: WeaponProjectile = { mesh, distance: distance + 4.2, lateral, speed: missile ? 155 : 310, damage: missile ? 15.5 : 6.2, missile };
    projectiles.push(p); projectileRoot.add(mesh); placeProjectile(p);
  }
  function impactBlast(distance: number, lateral: number): void {
    if (!here) return;
    frameAlong(here.track, distance, projectileFrame);
    const ground = here.track.relief?.height(mod(distance, here.track.length), lateral, 0) ?? 0;
    const material = new THREE.MeshBasicMaterial({ color: 0xff9a45, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), material);
    mesh.position.set(projectileFrame.x + projectileFrame.nx * lateral, ground + 1.05, projectileFrame.z + projectileFrame.nz * lateral);
    projectileRoot.add(mesh); blasts.push({ mesh, life: 0.42 });
  }
  function stepBlasts(dt: number): void {
    for (let i = blasts.length - 1; i >= 0; i--) {
      const blast = blasts[i]; if (!blast) continue;
      blast.life -= dt; const progress = 1 - Math.max(0, blast.life) / 0.42;
      blast.mesh.scale.setScalar(1 + progress * 5.5);
      (blast.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.95 * (1 - progress));
      if (blast.life <= 0) { projectileRoot.remove(blast.mesh); blast.mesh.geometry.dispose(); (blast.mesh.material as THREE.Material).dispose(); blasts.splice(i, 1); }
    }
  }
  function createAmmoPickups(start: number): void {
    if (!here) return;
    for (const [offset, lane] of [[150, 0], [340, -3], [530, 3]] as const) {
      const mesh = new THREE.Group();
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.72, 0.9), new THREE.MeshStandardMaterial({ color: 0x343b3d, metalness: 0.62, roughness: 0.42, emissive: 0x143c42, emissiveIntensity: 0.6 }));
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.12, 0.94), new THREE.MeshBasicMaterial({ color: 0x64c7c2 })); stripe.position.y = 0.12;
      mesh.add(crate, stripe);
      const distance = start + offset;
      frameAlong(here.track, distance, projectileFrame);
      const ground = here.track.relief?.height(mod(distance, here.track.length), lane, 0) ?? 0;
      mesh.position.set(projectileFrame.x + projectileFrame.nx * lane, ground + 0.62, projectileFrame.z + projectileFrame.nz * lane);
      projectileRoot.add(mesh); ammoPickups.push({ mesh, distance, lateral: lane });
    }
  }
  function collectAmmo(car: CarState): void {
    for (let i = ammoPickups.length - 1; i >= 0; i--) {
      const pickup = ammoPickups[i]; if (!pickup || Math.abs(car.distance - pickup.distance) > 5.5 || Math.abs(car.lateral - pickup.lateral) > 4.5) continue;
      weaponAmmo.gun = Math.min(96, weaponAmmo.gun + 24); weaponAmmo.missile = Math.min(12, weaponAmmo.missile + 3); mineAmmo = Math.min(6, mineAmmo + 1); pickupCount += 1;
      projectileRoot.remove(pickup.mesh); pickup.mesh.traverse((part) => { if (part instanceof THREE.Mesh) { part.geometry.dispose(); (part.material as THREE.Material).dispose(); } }); ammoPickups.splice(i, 1);
      hud.toast('Combat supplies collected · Ammo replenished', 'good');
    }
  }
  function plantMine(distance: number, lateral: number): boolean {
    if (!here || !racing || over || mineAmmo <= 0) return false;
    const mesh = new THREE.Group();
    const casing = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.22, 12), new THREE.MeshStandardMaterial({ color: 0x252a2c, metalness: 0.78, roughness: 0.48 }));
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.045, 10), new THREE.MeshBasicMaterial({ color: 0xb54b22 })); cap.position.y = 0.13;
    mesh.add(casing, cap);
    const mine: WeaponMine = { mesh, distance: distance - 7, lateral };
    frameAlong(here.track, mine.distance, projectileFrame);
    const ground = here.track.relief?.height(mod(mine.distance, here.track.length), lateral, 0) ?? 0;
    mesh.position.set(projectileFrame.x + projectileFrame.nx * lateral, ground + 0.22, projectileFrame.z + projectileFrame.nz * lateral);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(projectileFrame.tx, 0, projectileFrame.tz).normalize());
    projectileRoot.add(mesh); mines.push(mine); mineAmmo -= 1; return true;
  }
  function stepMines(): void {
    if (!here || !racing) return;
    for (let i = mines.length - 1; i >= 0; i--) {
      const mine = mines[i]; if (!mine) continue;
      const target = racing.rivals.find((r) => r.way !== 'sky' && Math.abs(r.distance - mine.distance) < 2.8 && Math.abs(r.lateral - mine.lateral) < 3.2);
      if (!target) continue;
      weaponHits += 1; impactBlast(mine.distance, mine.lateral); racing.weaponHit(target, 18);
      projectileRoot.remove(mine.mesh); mine.mesh.traverse((part) => { if (part instanceof THREE.Mesh) { part.geometry.dispose(); (part.material as THREE.Material).dispose(); } }); mines.splice(i, 1);
    }
  }
  function stepHostileFire(car: CarState, dt: number): void {
    if (!here || !racing || dt <= 0) return;
    hostileCooldown -= dt;
    if (hostileCooldown <= 0) {
      const candidates = racing.rivals.filter((r) => r.way !== 'sky' && Math.abs(r.distance - car.distance) < 115 && Math.abs(r.lateral - car.lateral) < 6.5 && r.harm.total < 0.96);
      if (candidates.length > 0) {
        const rival = candidates[Math.floor(random() * candidates.length)];
        if (rival) {
          const direction: -1 | 1 = rival.distance < car.distance ? 1 : -1;
          const lateral = clamp(car.lateral + clamp(rival.lateral - car.lateral, -1.5, 1.5), -ROAD_RACE.awayLateral, ROAD_RACE.awayLateral);
          const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.68, 6), hostileMaterial);
          hostileProjectiles.push({ mesh, distance: rival.distance + direction * 3, lateral, direction, speed: 185, damage: 0.075 });
          projectileRoot.add(mesh);
        }
      }
      hostileCooldown = 2.25 + random() * 2.1;
    }
    for (let i = hostileProjectiles.length - 1; i >= 0; i--) {
      const p = hostileProjectiles[i]; if (!p) continue;
      const previous = p.distance;
      p.distance += p.direction * p.speed * dt;
      if ((car.distance - previous) * p.direction >= -2 && (car.distance - p.distance) * p.direction <= 2 && Math.abs(car.lateral - p.lateral) < 2.7) {
        car.damage = Math.min(1, car.damage + p.damage);
        hostileHits += 1;
        impactBlast(car.distance, car.lateral);
        projectileRoot.remove(p.mesh); p.mesh.geometry.dispose(); hostileProjectiles.splice(i, 1);
      } else if (Math.abs(p.distance - car.distance) > 155) {
        projectileRoot.remove(p.mesh); p.mesh.geometry.dispose(); hostileProjectiles.splice(i, 1);
      } else {
        frameAlong(here.track, p.distance, projectileFrame);
        const ground = here.track.relief?.height(mod(p.distance, here.track.length), p.lateral, 0) ?? 0;
        p.mesh.position.set(projectileFrame.x + projectileFrame.nx * p.lateral, ground + 0.9, projectileFrame.z + projectileFrame.nz * p.lateral);
        p.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(projectileFrame.tx * p.direction, 0, projectileFrame.tz * p.direction).normalize());
      }
    }
  }
  function stepProjectiles(dt: number): void {
    if (!here || !racing || dt <= 0) return;
    stepBlasts(dt);
    stepMines();
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i]; if (!p) continue;
      const previous = p.distance; p.distance += p.speed * dt;
      const target = racing.rivals.filter((r) => r.way !== 'sky' && r.distance >= previous - 1 && r.distance <= p.distance + 1 && Math.abs(r.lateral - p.lateral) < (p.missile ? 3.8 : 2.1)).sort((a, b) => Math.abs(a.distance - p.distance) - Math.abs(b.distance - p.distance))[0];
      if (target) { weaponHits += 1; impactBlast(p.distance, p.lateral); racing.weaponHit(target, p.damage); projectileRoot.remove(p.mesh); p.mesh.traverse((part) => { if (part instanceof THREE.Mesh) part.geometry.dispose(); }); projectiles.splice(i, 1); }
      else if (p.distance > (last?.car.distance ?? p.distance) + 190) { projectileRoot.remove(p.mesh); p.mesh.traverse((part) => { if (part instanceof THREE.Mesh) part.geometry.dispose(); }); projectiles.splice(i, 1); }
      else placeProjectile(p);
    }
  }
  const opens = voyageAsked(search), guide = guideFirstLap(search, opens), waits = capture && !startsOnGrid(search);
  let extended = false, loadingTrip = false;
  const lapMetres = (length: number): number => lapDistance(length, racing && laps, extended);
  const finishAt = (): number | null => (here && racing && laps ? laps * lapDistance(here.track.length, laps, guide) : null);
  const kit = fitOnce(() => here?.carVisual.fitVoyage?.((part) => stage.settleIn(part, ROAD_ORDER.trip)));
  const prepared = (): boolean => kit.fitted && here?.venue.voyage?.ready === true;
  const loadVoyage = async (): Promise<void> => {
    if (!guide && !waits) await stage.calm;
    const trip = drive().prime();
    if (trip && here) await Promise.all([here.venue.voyage?.load(trip), kit.fit()]);
  };
  const away = (): boolean => drive().voyage !== null, forkWay = (): ForkWay => (drive().way.name === 'bridge' ? 'bridge' : 'sky');

  function advance(car: CarState, dt: number): void {
    if (racing) {
      rivals?.settle(racing.rivals);
      staged?.step(racing, car, dt);
      racing.step({ distance: car.distance, lateral: seenLateral(drive().voyage ? car.progress : null, car.lateral), speed: car.speed, way: forkWay() }, traffic, dt);
    }
    if (traffic && road) road.step(traffic, car.distance, car.lateral, dt);
  }

  const contacts = new RoadContacts(() => here && { track: here.track, circuit: drive().circuit, way: drive().way.name, craft: last?.ride.craft, traffic, rivals: racing, bodyY: last?.ride.bodyY ?? null, advance });

  const loadCars = (): void => {
    carsLoading ??= loadTrafficView(false, roadModels(ROAD_TRAFFIC.cars)).then(async (loaded) => {
      await addToGrid(stage, loaded.group);
      cars = loaded;
    }).catch((error: unknown) => {
      carsLoading = null;
      console.error(error);
    });
  };
  const loadRivals = (active: ActiveVenue): void => {
    rivalsLoading ??= loadRivalView(active.carVisual.root).then(async (loaded) => {
      await addToGrid(stage, loaded.group);
      rivals = loaded;
      if (capture && forkWay() === 'sky') await loaded.fitCraft((part) => stage.settleIn(part, 'grid')).catch((error: unknown) => console.error(error));
      else void stage.firstPicture.then(() => loaded.fitCraft((part) => stage.settleIn(part))).catch((error: unknown) => console.error(error));
    }).catch((error: unknown) => {
      rivalsLoading = null;
      console.error(error);
    });
  };
  const hide = (view: { readonly overlays: readonly Parameters<Stage['hideFromAo']>[0][] }): void => {
    if (hiddenFromAo.has(view)) return;
    hiddenFromAo.add(view);
    for (const overlay of view.overlays) stage.hideFromAo(overlay);
  };

  function reset(car: CarState, ride: CircuitDrive['ride']): void {
    const wanted = roadCast(search, !capture && run === 'race');
    last = { car, ride };
    extended = false;
    loadingTrip = false;
    over = false;
    weaponAmmo = { gun: 48, missile: 6 };
    mineAmmo = 3;
    pickupCount = 0;
    selectedWeapon = 'gun';
    weaponCooldown = 0;
    removeProjectiles();
    contacts.forget();
    fx?.clear();
    craftFx.clear();
    staged = wantedHit && createStagedHits(wantedHit);
    traffic = road && wanted.traffic ? road.fill(car.distance, firstTraffic(car.distance, capture)) : null;
    racing = here && wanted.rivals ? field : null;
    racing?.reset(car.distance - captureLead(search), car.speed, forkWay());
    calls.reset(car.distance, racing?.rivals ?? []);
    if (racing) rivals?.settle(racing.rivals);
    if (racing && !pools) {
      pools = rivalPools();
      fx = createRivalFx(pools);
      addToGrid(stage, pools.group).catch((error: unknown) => console.error(error));
    }
    if (traffic) loadCars();
    if (racing && here) { loadRivals(here); createAmmoPickups(car.distance); }
  }

  const ready = async (): Promise<void> => {
    if (here && opens && (guide || (waits && drive().way.name !== 'bridge'))) {
      const available = await prepareVoyage(loadVoyage, prepared);
      if (!available && guide) hud.toast('World trip unavailable. Short crossing open.', 'bad');
    }
    await Promise.all([traffic ? carsLoading : null, racing ? rivalsLoading : null]);
  };

  let changing = false, requested = 0;
  hud.onRun((next) => {
    const previous = run, change = ++requested;
    run = next;
    changing = true;
    hud.setLoading(true);
    hud.behindVeil(() => {
      if (last && here) reset(last.car, last.ride);
      void ready().then(async () => {
        if (change !== requested) return;
        if ((traffic && !cars) || (racing && !rivals)) {
          run = previous;
          hud.setRun(run);
          if (last && here) reset(last.car, last.ride);
          hud.toast('Could not load the cars. Reload to try again.', 'bad');
          await ready();
          if (change !== requested) return;
        } else writeStorage(ROAD_RACE.storageKey, run);
        changing = false;
        hud.setLoading(false);
      });
    });
  });

  const within = (metres: number): number => (last ? clamp(metres, 0, LEAD.reach) : 0);

  function others(): readonly Roof[] {
    const cars = (traffic?.vehicles ?? []).filter((vehicle) => !vehicle.hidden).map((vehicle): Roof => {
      const { width, length, height } = vehicleBox(vehicle);
      return { distance: vehicle.distance, lateral: vehicle.lateral, speed: vehicle.flying ? 0 : vehicle.pace * vehicle.direction, halfWidth: width / 2, halfLength: length / 2, height };
    });
    const beside = (racing?.rivals ?? []).flatMap(({ distance, lateral, shift, speed, halfWidth, halfLength }): Roof[] => (shift === null ? [] : [{ distance, lateral: lateral + shift, speed, halfWidth, halfLength, height: ROAD_RACE.rivalHeight }]));
    return [...cars, ...beside];
  }

  return {
    reset,
    get fixtures(): Fixtures | undefined { return traffic || racing ? contacts : undefined; },
    get others(): readonly Roof[] { return others(); },
    roofAt(x: number, z: number, { distance, speed }: Pick<CarState, 'distance' | 'speed'>): number {
      if (!here || !over) return 0;
      const { track, fromMain, toMain } = drive().way, spot = spotOf(track, x, z, fromMain(distance));
      return roofUnder({ distance: toMain(spot.distance), lateral: spot.lateral, speed }, others(), here.track.length);
    },
    get arcadeRun(): ArcadeRun | null { return startsOnGrid(search) ? arcadeRunOf(traffic !== null, racing !== null) : null; },
    get laps(): number | null { return racing && laps; },
    lapMetres,
    get field(): readonly Rival[] { return racing?.rivals ?? []; },
    get weapon(): 'gun' | 'missile' { return selectedWeapon; },
    get ammo(): number { return weaponAmmo[selectedWeapon]; },
    get weaponReady(): boolean { return Boolean(racing) && !over && weaponAmmo[selectedWeapon] > 0 && weaponCooldown <= 0; },
    get hits(): number { return weaponHits; },
    get hostileHits(): number { return hostileHits; },
    get mineAmmo(): number { return mineAmmo; },
    get pickups(): number { return pickupCount; },
    plantMine,
    switchWeapon(): 'gun' | 'missile' {
      selectedWeapon = selectedWeapon === 'gun' ? 'missile' : 'gun';
      weaponCooldown = 0;
      return selectedWeapon;
    },
    fire(distance: number, lateral: number): boolean {
      const missile = selectedWeapon === 'missile';
      if (!racing || over || weaponAmmo[selectedWeapon] <= 0 || weaponCooldown > 0) return false;
      weaponAmmo[selectedWeapon] -= 1;
      weaponCooldown = missile ? 0.72 : 0.14;
      launchProjectile(distance, lateral, missile);
      return true;
    },
    get lead(): number { return within(racing?.lead ?? 0); },
    get split(): number { return within(racing?.split ?? 0); },
    get racers(): readonly Racer[] { return [playerRacer(paint()), ...(racing?.rivals ?? []).map(({ seat }) => rivalRacer(seat))]; },
    get place(): RacePlace | null { return racing ? { now: calls.place, field: racing.rivals.length + 1 } : null; },
    get lapNote(): string { return racing ? `  ·  ${placeText(calls.place)}` : ''; },
    ready,
    get changing(): boolean { return changing; },
    mount(active: ActiveVenue): void {
      here = active.info.id === ROAD_RACE.venue ? active : null;
      if (!here) removeProjectiles();
      projectileRoot.visible = Boolean(here);
      road = here && createRoadTraffic(active.track, random);
      field = here && (field ?? createRivals(active.track, active.track.relief, RIVALS.grid.map((_, seat) => fleetCar(seat).id), () => drive().ways));
      hiddenFromAo.clear();
      stage.arrange(createRoadOrder(active.track));
      if (here) addToGrid(stage, craftFx.group).catch((error: unknown) => console.error(error));
      if (here && opens) void stage.firstPicture.then(() => { if (here === active) drive().prime(); });
      hud.setRun(here && !capture ? run : null);
    },
    finish(): void {
      over = true;
      removeProjectiles();
      road?.close();
      if (here && laps) racing?.retire(laps * lapMetres(here.track.length));
    },
    step(car: CarState, dt: number): void {
      weaponCooldown = Math.max(0, weaponCooldown - dt);
      if (!here) return;
      collectAmmo(car);
      stepProjectiles(dt);
      stepHostileFire(car, dt);
      if (guide && away()) extended = true;
      if (traffic) {
        const along = sampleAt(drive().circuit, car.trackIndex), pass = passBys.step(away() ? [] : traffic.vehicles, car.distance, car.lateral, car.vx * along.tx + car.vz * along.tz);
        if (pass) passed(pass.heavy, pass.intensity);
      }
      if (!traffic && !racing) return;
      const taken = contacts.take(), { call, points } = calls.step({ distance: car.distance, lateral: car.lateral, speed: car.speed, sunk: (last?.ride.sunk ?? 0) > 0 || away(), traffic, rivals: racing?.rivals ?? [], contacts: taken, way: drive().way.name, aloft: isAloft(last?.ride.craft) }, dt);
      staged?.seen(taken);
      for (const hit of taken.hits) fx?.hit(hit, here.track, car.distance);
      if (over) return;
      if (points > 0) bank(points);
      if (call) hud.toast(call.text, call.tone);
    },
    frame(car: CarState, { racing: running, counting, alpha, seconds, dt, daylight, wet, glint, exhaust, tyres }: RoadFrame): void {
      const gone = here?.venue.voyage?.away === true;
      if (cars) cars.group.visible = traffic !== null && !gone;
      if (rivals) rivals.group.visible = racing !== null && !gone;
      if (here && opens && running && !guide && !waits && !loadingTrip) {
        loadingTrip = true;
        void prepareVoyage(loadVoyage, prepared);
      }
      const available = opens && !over && prepared();
      drive().plan(finishAt(), available, guide && available);
      projectileRoot.visible = Boolean(here);
      if (!here) {
        stage.setMovers([]);
        return;
      }
      followHump(car.distance, running ? 'races' : counting ? 'counts' : 'waits', dt, (racing?.rivals ?? []).reduce((last, { distance }) => Math.min(last, distance), car.distance));
      if (running && tyres?.ready) {
        const at = mod(car.distance, here.track.length), flat = onCrossing(at) ? 0 : foldMotor.decal(at, 0);
        haze.emit(car, drive().circuit, { dt, daylight: daylight * flat, wet, grounded: last?.ride.grounded ?? true }, tyres);
      }
      if (traffic && road && !running && dt > 0) road.step(traffic, car.distance, car.lateral, Math.min(dt, ROAD_RACE.idleStep));
      if (traffic && cars) {
        hide(cars);
        cars.setDaylight?.(daylight);
        cars.update(traffic, here.track, alpha, seconds, exhaust, foldMotor);
      }
      if (racing && rivals) {
        hide(rivals);
        if (sprayed !== paint()) rivals.spray(sprayed = paint());
        rivals.update(racing.rivals, here.track, { alpha, dt: running ? dt : 0, daylight, wet, glint, ways: drive().ways, exhaust, progress: mod(car.distance, here.track.length) });
      }
      if (pools) pools.group.visible = !gone;
      if (racing && pools && fx) {
        hide(pools);
        fx.update(racing.rivals, { track: here.track, ways: drive().ways, skids: here.skids, dt: running ? dt : 0, wet, daylight, wheels: rivals?.wheels, bodies: rivals?.movers, tyres });
        showRivalParticles(pools);
      }
      hide(craftFx);
      const { root } = here.carVisual, sails = sailsOn(drive().voyage ? car.progress : null);
      if (gone) {
        helm.position.copy(root.position);
        helm.quaternion.copy(root.quaternion);
      }
      craftFx.update(crew(gone ? helm : root, sails ? drive().ride.craft : null, car.speed, racing?.rivals ?? [], !drive().ride.grounded), { dt: running ? dt : 0, seconds, daylight, eye: stage.camera.position, share });
      stage.setMovers([...(racing && rivals ? rivals.movers : []), ...(traffic && cars ? cars.movers : [])]);
    },
  };
}

export type RoadRace = ReturnType<typeof createRoadRace>;
