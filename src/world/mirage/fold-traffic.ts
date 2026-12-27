import * as THREE from 'three';
import { mod, smoothstep } from '../../../sim/math.ts';
import { FOLD, foldAngle, foldSection } from '../../../sim/mirage/fold.ts';
import { ROAD_TRAFFIC } from '../../../sim/mirage/road-traffic.ts';
import { frameAlong, type Track, type TrackFrame } from '../../../sim/track.ts';
import { loadModel } from '../../render/models.ts';
import { GROUND_SHADOW, groundShadowTexture } from '../ground-shadow.ts';
import { dressStreet, openStreetCar, streetMaterial, streetUniforms } from '../street-car.ts';
import { meltAt, spun, turnWith } from '../street-fleet.ts';
import { PARKED_CAR, TRAFFIC_LAMPS } from '../traffic-lamps.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';

type Trip = readonly [block: number, facing: 1 | -1, speed: number, phase: number, paint: number];
type ReadCar = (file: string) => Promise<{ readonly scene: THREE.Object3D }>;

export const FOLD_TRAFFIC = {
  lane: 2.2, end: 7.5, fade: 10, arrive: 0.7, probe: 1, lift: 0.014,
  bound: FOLD.radius * Math.PI + 5.5 - PARKED_CAR.length / 2,
  lower: {
    from: 931, to: 1147, fade: 26,
    runs: [
      [1, 19.4, 0.08, 0x90422f], [1, 19.4, 0.29, 0xcac9c1], [1, 19.4, 0.64, 0x416581], [1, 19.4, 0.87, 0xb4914d],
      [-1, 16.8, 0.19, 0xd4cdbb], [-1, 16.8, 0.47, 0x324d4e], [-1, 16.8, 0.79, 0x61758e],
    ],
  },
  pool: { ahead: 7, behind: 4, half: 2, slices: 12, lift: 0.05, anisotropy: 16, head: [0.16, 0.135, 0.095], tail: [0.11, 0.009, 0.003] },
  beam: { before: 0.24, reach: 0.46, inner: 0.15, outer: 0.65, spread: 0.09, fade: [0.05, 0.85] },
  trips: [
    [1, 1, 10.1, 0.12, 0xe3dfd6], [1, 1, 10.1, 0.57, 0x4e708a], [1, -1, 9.2, 0.36, 0xc36543],
    [2, -1, 11.3, 0.24, 0xd3d9da], [2, -1, 11.3, 0.81, 0x395d51], [2, 1, 9.8, 0.34, 0xc29865],
    [3, 1, 9.3, 0.47, 0xe2d6b1], [3, 1, 9.3, 0.94, 0x892d25], [3, -1, 10.7, 0.14, 0xb2c3ca],
  ],
} as const satisfies { readonly trips: readonly Trip[] } & Record<string, unknown>;

const { trips, lane, end, fade, probe, pool, beam, lower } = FOLD_TRAFFIC;
const length = FOLD_TRAFFIC.bound - end, { head, tail } = TRAFFIC_LAMPS.lido;
const count = trips.length + lower.runs.length, span = lower.to - lower.from - 2 * pool.ahead;
const { parked, rim } = GROUND_SHADOW;
const CROSSING = 'attribute vec3 aCrossing;';

function lightPools(changes: THREE.InstancedBufferAttribute, night: THREE.IUniform<number>) {
  const shadow = groundShadowTexture(), geometry = new THREE.PlaneGeometry(pool.half * 2, pool.ahead + pool.behind, 1, pool.slices);
  shadow.anisotropy = pool.anisotropy;
  geometry.rotateX(-Math.PI / 2).translate(0, 0, (pool.ahead - pool.behind) / 2).setAttribute('aCrossing', changes);
  const material = new THREE.ShaderMaterial({
    transparent: true, premultipliedAlpha: true, depthWrite: false,
    uniforms: { tFoot: { value: shadow }, uNight: night },
    vertexShader: `${CROSSING}
varying vec3 vPool;
void main() {
  float run = aCrossing.x * position.z, left = aCrossing.y;
  float arc = (min(run, left) - min(0.0, left)) / ${n(FOLD.radius)}, flatRun = max(0.0, run - left);
  float along = ${n(FOLD.radius)} * sin(arc) + flatRun * cos(arc) - max(0.0, -left);
  float up = ${n(FOLD.radius)} * (1.0 - cos(arc)) + flatRun * sin(arc) + ${n(pool.lift)};
  vPool = vec3(position.xz, aCrossing.z);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position.x, up, along * aCrossing.x, 1.0);
}`,
    fragmentShader: `uniform sampler2D tFoot;
uniform float uNight;
varying vec3 vPool;
void main() {
  float x = abs(vPool.x), z = vPool.y;
  float shade = texture2D(tFoot, 0.5 + vPool.xy / ${v([2 * (parked.half[0] + rim), -2 * (parked.half[1] + rim)])}).a;
  float beam = smoothstep(${n(head[2] - beam.before)}, ${n(head[2])}, z) * (1.0 - smoothstep(${n(head[2] + beam.reach)}, ${n(pool.ahead)}, z));
  float glow = 1.0 - smoothstep(0.0, ${n(pool.behind + tail[2])}, abs(z + ${n(-tail[2])}));
  vec3 light = ${v(pool.head)} * beam * (1.0 - smoothstep(${n(beam.inner)}, ${n(beam.outer)} + ${n(beam.spread)} * max(z, 0.0), abs(x - ${n(head[0])})));
  light += ${v(pool.tail)} * glow * (1.0 - smoothstep(${beam.fade.map(n).join(', ')}, abs(x - ${n(tail[0])})));
  gl_FragColor = vec4(light * uNight, shade * ${n(GROUND_SHADOW.opacity)}) * vPool.z;
}`,
  });
  material.addEventListener('dispose', () => shadow.dispose());
  return new THREE.InstancedMesh(geometry, material, count);
}

function roadPose(track: Track) {
  const frame: TrackFrame = { x: 0, z: 0, tx: 1, tz: 0, nx: 0, nz: -1 };
  const centre = new THREE.Vector3(), before = new THREE.Vector3(), after = new THREE.Vector3();
  const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
  const pose = { body: new THREE.Matrix4(), road: new THREE.Matrix4() };
  const point = (progress: number, at: number, across: number, into: THREE.Vector3): number => {
    frameAlong(track, at, frame);
    const { lateral, y, tilt } = foldSection(across, foldAngle(progress, at));
    into.set(frame.x + frame.nx * lateral, y, frame.z + frame.nz * lateral);
    return tilt;
  };
  return (station: number, at: number, across: number, facing: number, axles: THREE.Vector3) => {
    point(station, at - probe, across, before);
    point(station, at + probe, across, after);
    const tilt = point(station, at, across, centre);
    x.subVectors(after, before).multiplyScalar(facing);
    z.set(-frame.nx * Math.cos(tilt), Math.sin(tilt), -frame.nz * Math.cos(tilt)).multiplyScalar(facing);
    y.crossVectors(z, x).normalize();
    x.crossVectors(y, z);
    pose.road.makeBasis(x, y, z).setPosition(centre);
    point(station, at, across + facing * axles.z, before);
    point(station, at, across + facing * axles.y, after);
    z.subVectors(after, before).normalize();
    y.crossVectors(z, x).normalize();
    x.crossVectors(y, z);
    centre.lerpVectors(before, after, -axles.z / (axles.y - axles.z)).addScaledVector(y, FOLD_TRAFFIC.lift);
    pose.body.makeBasis(x, y, z).setPosition(centre);
    return pose;
  };
}

export function buildFoldTraffic(track: Track, shared: MirageUniforms, read?: ReadCar) {
  const group = new THREE.Group(), night = { value: 0 }, pose = roadPose(track);
  const frame: TrackFrame = { x: 0, z: 0, tx: 1, tz: 0, nx: 0, nz: -1 }, flat = new THREE.Matrix4();
  const moving = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage);
  const states = moving(4), changes = moving(3), pools = lightPools(changes, night);
  const show = (mesh: THREE.InstancedMesh, name: string): void => {
    mesh.name = name;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.geometry.addEventListener('dispose', () => mesh.dispose());
    group.add(mesh);
  };
  group.name = 'fold-traffic';
  group.visible = false;
  show(pools, 'fold-traffic-pools');
  let disposed = false, drive: ((station: number, seconds: number) => void) | undefined;
  pools.geometry.addEventListener('dispose', () => { disposed = true; });
  const load = async (): Promise<void> => {
    if (!read && typeof window === 'undefined') return;
    const { scene } = await (read ?? loadModel)(PARKED_CAR.url);
    if (disposed) return;
    const car = openStreetCar(scene), geometry = car?.parts.get('Far');
    if (!car || !geometry) throw new Error('Missing Lido traffic mesh');
    const { axles } = car, uniforms = streetUniforms(axles, true), material = finish(streetMaterial('Far'), shared, 'fold-lido', {
      vertex: { declare: `${CROSSING}\nvarying float vShown;`, body: 'vShown = aCrossing.z;' },
      declare: 'varying float vShown;',
      cutout: 'if (vShown < 1.0 && shardHash(floor(gl_FragCoord.xy)) >= vShown) discard;',
    });
    geometry.setAttribute('aCar', states).setAttribute('aCrossing', changes);
    const cars = new THREE.InstancedMesh(geometry, dressStreet(material, 'Far', uniforms), count);
    cars.receiveShadow = true;
    trips.forEach((trip, i) => cars.setColorAt(i, new THREE.Color(trip[4])));
    lower.runs.forEach((run, i) => cars.setColorAt(i + trips.length, new THREE.Color(run[3])));
    show(cars, 'fold-traffic-lido');
    const arrived = shared.uTime.value;
    drive = (station, seconds) => {
      const ready = smoothstep(0, FOLD_TRAFFIC.arrive, seconds - arrived);
      uniforms.uStreet.value.x = night.value;
      trips.forEach(([block, facing, speed, phase], i) => {
        const at = FOLD.from + FOLD.crossing * block - facing * lane;
        const run = mod(seconds * speed + length * phase, length), across = end + (facing > 0 ? run : length - run);
        const { road, body } = pose(station, at, across, facing, axles);
        changes.setXYZ(i, facing, FOLD.radius * foldAngle(station, at) - across, ready * smoothstep(0, fade, Math.min(run, length - run)));
        states.setXYZW(i, i, 0, 0, turnWith(spun(0, speed, axles.x, seconds), meltAt(speed, axles.x)));
        cars.setMatrixAt(i, body);
        pools.setMatrixAt(i, road);
      });
      const below = ready * smoothstep(FOLD.rise[1], FOLD.from, station) * (1 - smoothstep(FOLD.to, FOLD.sink[0], station));
      lower.runs.forEach(([facing, speed, phase], j) => {
        const i = j + trips.length, run = mod(seconds * speed + span * phase, span);
        const at = lower.from + pool.ahead + (facing > 0 ? run : span - run), lateral = -facing * ROAD_TRAFFIC.lane;
        const { x, z, tx, tz, nx, nz } = frameAlong(track, at, frame);
        flat.makeRotationY(Math.atan2(tx * facing, tz * facing)).setPosition(x + nx * lateral, 0, z + nz * lateral);
        changes.setXYZ(i, facing, -pool.ahead, below * smoothstep(0, lower.fade, Math.min(run, span - run)));
        states.setXYZW(i, i, 0, 0, turnWith(spun(0, speed, axles.x, seconds), meltAt(speed, axles.x)));
        cars.setMatrixAt(i, flat);
        pools.setMatrixAt(i, flat);
      });
      cars.instanceMatrix.needsUpdate = pools.instanceMatrix.needsUpdate = changes.needsUpdate = states.needsUpdate = true;
      group.visible = ready > 0;
    };
  };
  const loaded = load().catch((error: unknown) => { if (!disposed) console.error(error); });
  return {
    group, loaded,
    update(station: number, light: number): void {
      night.value = light;
      if (!disposed) drive?.(station, shared.uTime.value);
    },
  };
}
