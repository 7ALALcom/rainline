import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createCar } from '../../sim/car.ts';
import { buildTrack, MIDNIGHT_LOOP } from '../../sim/track.ts';
import { ChaseCamera } from './chase-camera.ts';
import { createSlideSwing, SLIDE_SWING, slideAngle } from './slide-swing.ts';

const DT = 1 / 60, FAST = 45, DEGREE = Math.PI / 180;
const track = buildTrack(MIDNIGHT_LOOP);

function sliding(slip: number): ReturnType<typeof createCar> {
  return Object.assign(createCar(track), { x: 0, z: 0, yaw: 0, speed: FAST, forwardSpeed: FAST * Math.cos(slip), vx: FAST * Math.sin(slip), vz: FAST * Math.cos(slip), slip, drifting: slip !== 0 });
}

function watch(car: ReturnType<typeof createCar>, frames: number, prepare?: (rig: ChaseCamera) => void): { readonly flank: number; readonly looks: number; readonly across: number } {
  const rig = new ChaseCamera(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000), way = new THREE.Vector3();
  rig.setMode('chase', car);
  prepare?.(rig);
  for (let i = 0; i < frames; i++) rig.update(camera, car, 0, 0, 0, DT);
  camera.updateMatrixWorld();
  camera.getWorldDirection(way);
  return { flank: Math.atan2(-camera.position.x, -camera.position.z), looks: Math.atan2(way.x, way.z), across: new THREE.Vector3(0, 0.6, 0).project(camera).x };
}

test('only a fast slide swings the camera out, on the side the car slides to and never further than its limit', () => {
  assert.equal(slideAngle({ drifting: false, slip: 0.4, speed: FAST }), 0);
  assert.equal(slideAngle({ drifting: true, slip: SLIDE_SWING.slip[0] / 2, speed: FAST }), 0);
  assert.equal(slideAngle({ drifting: true, slip: 0.4, speed: SLIDE_SWING.speed[0] }), 0);
  assert.equal(slideAngle({ drifting: true, slip: Math.PI / 2, speed: FAST }), 0);
  for (let slip = 0.02; slip < 1.5; slip += 0.02) {
    const angle = slideAngle({ drifting: true, slip, speed: FAST });
    assert.ok(angle >= 0 && angle <= SLIDE_SWING.most, `${angle} at ${slip}`);
    assert.equal(slideAngle({ drifting: true, slip: -slip, speed: FAST }), -angle);
  }
  assert.ok(slideAngle({ drifting: true, slip: 0.35, speed: FAST }) > 0.4);
});

test('the swing starts and ends softly and comes back slower than it goes out', () => {
  const swing = createSlideSwing(), slide = { drifting: true, slip: 0.36, speed: FAST }, grip = { drifting: false, slip: 0, speed: FAST };
  const run = (car: typeof slide, until: (angle: number) => boolean): { readonly seconds: number; readonly first: number; readonly fastest: number } => {
    let seconds = 0, first = 0, fastest = 0;
    while (seconds < 4 && !until(swing.angle)) {
      const before = swing.angle;
      swing.step(car, 1, DT);
      const moved = Math.abs(swing.angle - before);
      if (seconds === 0) first = moved;
      fastest = Math.max(fastest, moved);
      seconds += DT;
    }
    return { seconds, first, fastest };
  };
  const wanted = slideAngle(slide), out = run(slide, (angle) => angle > wanted * 0.9), back = run(grip, (angle) => angle < wanted * 0.1);
  assert.ok(out.seconds > 0.25 && out.seconds < 0.55, `${out.seconds} s out`);
  assert.ok(back.seconds > out.seconds * 1.2 && back.seconds < 0.9, `${back.seconds} s back`);
  for (const { first, fastest } of [out, back]) assert.ok(first < fastest * 0.5 && fastest < 1.8 * DEGREE, `${first / DEGREE} then ${fastest / DEGREE} degrees in a frame`);
  swing.reset();
  assert.equal(swing.angle, 0);
});

test('a knock that lasts a tenth of a second turns the view far less than a slide', () => {
  const swing = createSlideSwing(), farthest = (sideways: number): number => {
    let most = 0;
    swing.reset();
    for (let seconds = 0; seconds < 1.5; seconds += DT) {
      swing.step({ drifting: seconds < sideways, slip: 0.3, speed: FAST }, 1, DT);
      most = Math.max(most, Math.abs(swing.angle));
    }
    return most;
  };
  const knock = farthest(0.1), slide = farthest(1);
  assert.ok(knock < slide * 0.4 && slide > slideAngle({ drifting: true, slip: 0.3, speed: FAST }) * 0.95, `${knock / DEGREE} against ${slide / DEGREE} degrees`);
});

test('a slide shows the flank of the car, keeps the road in view and moves the car out of its way', () => {
  for (const slip of [0.36, -0.36]) {
    const side = Math.sign(slip), { flank, looks, across } = watch(sliding(slip), 150);
    assert.ok(flank * side > 34 * DEGREE && flank * side < 50 * DEGREE, `${flank / DEGREE} degrees of flank`);
    assert.ok(Math.abs(looks - slip) < 12 * DEGREE, `looks ${(looks - slip) / DEGREE} degrees past the way the car goes`);
    assert.ok(across * side < -0.1 && across * side > -0.45, `${across} across`);
  }
  const { flank, across } = watch(sliding(0), 150);
  assert.ok(Math.abs(flank) < 0.01 && Math.abs(across) < 0.01);
});

test('the camera stays behind the car when the player looks around or asked for less motion', () => {
  const plain = watch(sliding(0.36), 150).flank, calm = watch(sliding(0.36), 150, (rig) => rig.film('', false, true)).flank;
  assert.ok(calm > 0.05 && calm < plain * 0.65, `${calm} against ${plain}`);
  const back = watch(sliding(0.36), 150, (rig) => rig.lookBack(true)).flank;
  assert.ok(Math.abs(back) > 2, `${back}`);
});
