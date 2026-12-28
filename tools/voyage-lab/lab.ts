import * as THREE from 'three';
import { createCar, IDLE_INPUT, moveAlongTrack } from '../../sim/car.ts';
import { createCourseDrive } from '../../sim/mirage/course-drive.ts';
import { MIRAGE_COAST } from '../../sim/mirage/course.ts';
import { voyageAlong } from '../../sim/mirage/voyage-path.ts';
import { VOYAGE } from '../../sim/mirage/voyage.ts';
import { buildTrack } from '../../sim/track.ts';
import { ChaseCamera, type ChaseView } from '../../src/camera/chase-camera.ts';
import { createShadowLight } from '../../src/render/sky.ts';
import { createStage } from '../../src/render/stage.ts';
import { tierAt } from '../../src/render/quality.ts';
import { loadCar } from '../../src/world/car-model.ts';
import { createRidePose } from '../../src/ride-pose.ts';
import { routeOf } from '../../src/road-route.ts';
import { createRoadRig } from '../../src/world/road-rig.ts';
import { createVoyageWorld, type RealmMakers } from '../../src/world/voyage/voyage-world.ts';
import { VOYAGE_REALMS } from '../../src/world/voyage/realms.ts';
import { watchStalls, weigh } from './load.ts';

const LAB = { step: 1 / 60, lead: 1.2, back: 7.2, high: 2.05, look: 1.1, fov: 68 } as const;

declare global {
  interface Window {
    lab?: { ready: boolean; shoot(v: number, options?: Shot): Promise<string>; told?: string; error?: string };
  }
}

interface Shot {
  readonly yaw?: number;
  readonly pitch?: number;
  readonly back?: number;
  readonly high?: number;
  readonly side?: number;
  readonly fov?: number;
  readonly lead?: number;
  readonly steer?: number;
  readonly ride?: ChaseView;
}

async function open(): Promise<void> {
  const canvas = document.querySelector('canvas');
  if (!canvas) throw new Error('the lab has no canvas');
  const only = new URLSearchParams(window.location.search).get('realm'), nothing = async () => (await import('./empty.ts')).buildNothing;
  const makers: RealmMakers = only ? { sea: only === 'sea' ? VOYAGE_REALMS.sea : nothing, earth: only === 'earth' ? VOYAGE_REALMS.earth : nothing, space: only === 'space' ? VOYAGE_REALMS.space : nothing, home: only === 'home' ? VOYAGE_REALMS.home : nothing } : VOYAGE_REALMS;
  const stage = createStage(canvas), { scene, camera } = stage, road = buildTrack(MIRAGE_COAST), drive = await createCourseDrive(road, true), car = createCar(road);
  stage.applyTier(tierAt(0));
  const sun = createShadowLight(scene, { direction: [0.4, 0.6, 0.5], colour: 0xffffff, intensity: 1, halfExtent: 74, wide: { mapSize: 2048, halfExtent: 150, distance: 520 }, distance: 240 });
  const fog = new THREE.FogExp2(0x000000, 0), background = new THREE.Color(0), rig = createRoadRig(), pose = createRidePose(), world = createVoyageWorld(stage, makers);
  scene.fog = fog;
  scene.background = background;
  const trip = drive.prime();
  if (!trip) throw new Error('the course has no voyage');
  const visual = await loadCar('faultline');
  for (const object of visual.overlays) stage.hideFromAo(object);
  scene.add(visual.root, world.group);
  stage.open();
  stage.wake();
  if (new URLSearchParams(window.location.search).get('craft') !== '0') {
    await visual.fitCraft?.((part) => stage.settleIn(part));
    await visual.fitVoyage?.((part) => stage.settleIn(part));
  }
  const stalls = watchStalls();
  await world.load(trip);
  const told = [stalls(), ...world.group.children.map((part) => weigh(stage.renderer, part))].join('\n');

  const place = (v: number): void => {
    moveAlongTrack(car, road, v);
    car.progress = v;
    drive.enter(car, 'voyage', v);
    drive.reset(car);
  };
  const eye = new ChaseCamera();
  eye.floats = true;
  const stand = (dt: number, steer: number): void => {
    visual.place(car.x, car.z, car.yaw);
    pose.pose(visual.root, drive.circuit, car.trackIndex, drive.ride, car.speed, 1, dt);
    rig.prepare(road, 0, visual.root, drive.voyage, car.progress);
    visual.update(car, { ...IDLE_INPUT, steer }, Number.POSITIVE_INFINITY, dt, pose.sample(drive.circuit, car.trackIndex, visual.root, visual.wheels, drive.ride, null));
  };
  const board = (view: ChaseView): void => {
    eye.film(`?view=${view}`, window.matchMedia('(pointer: coarse)').matches);
    eye.chooseView(view);
    eye.setMode('chase', car);
    eye.snapAfterRespawn(car);
  };
  const follow = (dt: number): void => {
    eye.ride = drive.ride;
    eye.course = drive.circuit;
    eye.route = routeOf(drive, car, car.x, car.z);
    eye.groundBank = pose.bank;
    eye.rumble = world.shake;
    eye.update(camera, car, car.x, car.z, car.yaw, dt, visual.root.position.y, pose.grade);
  };
  const draw = (dt: number, shot: Shot): void => {
    stand(dt, shot.steer ?? 0);
    const yaw = car.yaw + (shot.yaw ?? 0) * Math.PI / 180, pitch = (shot.pitch ?? 0) * Math.PI / 180, back = shot.back ?? LAB.back, high = shot.high ?? LAB.high, side = shot.side ?? 0;
    const at = new THREE.Vector3(car.x - Math.sin(yaw) * back * Math.cos(pitch) + Math.cos(yaw) * side, drive.ride.bodyY + high + Math.sin(pitch) * back, car.z - Math.cos(yaw) * back * Math.cos(pitch) - Math.sin(yaw) * side);
    if (shot.ride) follow(dt);
    else {
      camera.position.copy(at);
      camera.up.set(0, 1, 0);
      camera.fov = shot.fov ?? LAB.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(car.x, drive.ride.bodyY + LAB.look, car.z);
    }
    rig.place(visual.root);
    rig.align(camera);
    camera.updateMatrixWorld();
    const { craft } = drive.ride, light = craft ? world.update({ v: voyageAlong(car.progress), dt, speed: car.speed, craft: visual.root.matrixWorld, parts: craft.parts, kit: craft.kit }) : null;
    if (light) {
      sun.light.color.copy(light.sunColour);
      sun.light.intensity = light.sunIntensity;
      sun.direction.copy(light.sun).normalize();
      fog.color.copy(light.fog);
      fog.density = light.fogDensity;
      background.copy(light.background);
      scene.environment = light.share > 0.5 ? light.to : light.from;
      scene.environmentIntensity = light.environment;
      visual.setEnvironmentLight?.(light.environment);
      visual.setDaylight?.(light.lampDay);
      stage.setExposure(light.exposure, false);
      stage.setLook(light.look);
      stage.setBloomCeiling(light.bloomCeiling);
    }
    const { position } = visual.root;
    sun.follow(position.x, position.z, position.y);
    stage.setLens(0, false, car.speed, visual.root.matrixWorld, dt, visual.treads, 1, craft?.parts, craft?.kit);
    stage.render(dt);
  };
  window.lab = {
    ready: true,
    told,
    async shoot(v, shot = {}) {
      place(Math.max(0, Math.min(VOYAGE.metres - 1, v) - (shot.lead ?? LAB.lead) * 60));
      const steer = shot.steer ?? 0;
      if (shot.ride) board(shot.ride);
      for (let step = 0; step < 4000 && voyageAlong(car.progress) < v; step++) {
        drive.step(car, { ...IDLE_INPUT, throttle: 1, steer }, road, LAB.step / 2, 0);
        if (!shot.ride || step % 2 === 0) continue;
        stand(LAB.step, steer);
        follow(LAB.step);
      }
      for (let frame = 0; frame < 3; frame++) {
        drive.step(car, { ...IDLE_INPUT, throttle: 1, steer }, road, LAB.step / 2, 0);
        drive.step(car, { ...IDLE_INPUT, throttle: 1, steer }, road, LAB.step / 2, 0);
        draw(LAB.step, shot);
        await stage.rest();
      }
      return `${voyageAlong(car.progress).toFixed(0)} m, ${drive.ride.craft?.kind ?? 'car'}, ${car.speed.toFixed(0)} m/s, eye ${camera.position.toArray().map((n) => n.toFixed(0)).join(' ')}, ${stage.renderer.info.render.calls} draws`;
    },
  };
}

open().catch((error: unknown) => {
  console.error(error);
  window.lab = { ready: false, shoot: () => Promise.reject(new Error('the lab did not open')), error: error instanceof Error ? error.stack ?? error.message : String(error) };
});
