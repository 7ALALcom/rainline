import * as THREE from 'three';
import { mod, smoothstep } from '../../../sim/math.ts';
import { FOLD } from '../../../sim/mirage/fold.ts';
import { BLOCKS } from '../../../sim/mirage/fold-blocks.ts';
import { CROSSING, foldAt, foldLength, foldStreetFrame, lowerStation } from '../../../sim/mirage/fold-ride.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { blankFrame } from '../../../sim/mirage/road-place.ts';
import { loadModel } from '../../render/models.ts';
import { GROUND_SHADOW, groundShadowTexture } from '../ground-shadow.ts';
import { dressStreet, openStreetCar, streetMaterial, streetUniforms } from '../street-car.ts';
import { meltAt, spun, turnWith } from '../street-fleet.ts';
import { PARKED_CAR, TRAFFIC_LAMPS } from '../traffic-lamps.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { foldPresence, foldSideFrame } from './fold-layout.ts';
import { clearanceUnderFold } from './fold-motor.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';

type Trip = readonly [side: 1 | -1, facing: 1 | -1, speed: number, phase: number, paint: number];
type ReadCar = (file: string) => Promise<{ readonly scene: THREE.Object3D }>;

export const FOLD_TRAFFIC = {
  lane: 1.45, sea: 124, fade: 18, arrive: 0.7, lift: 0.014,
  lower: {
    lane: 1.3, fade: 32, clearance: 36, reveal: 18, rise: 18,
    runs: [
      [1, 19.4, 0.08, 0x90422f], [1, 19.4, 0.29, 0xcac9c1], [1, 19.4, 0.46, 0x416581], [1, 19.4, 0.64, 0x587279], [1, 19.4, 0.87, 0xb4914d],
      [-1, 16.8, 0.05, 0xa6aaab], [-1, 16.8, 0.19, 0xd4cdbb], [-1, 16.8, 0.47, 0x324d4e], [-1, 16.8, 0.66, 0x98513a], [-1, 16.8, 0.79, 0x61758e],
    ],
  },
  pool: { ahead: 7, behind: 4, half: 2, slices: 12, lift: 0.05, anisotropy: 16, head: [0.16, 0.135, 0.095], tail: [0.11, 0.009, 0.003] },
  beam: { before: 0.24, reach: 0.46, inner: 0.15, outer: 0.65, spread: 0.09, fade: [0.05, 0.85] },
  trips: [
    [1, 1, 14.1, 0.12, 0xe3dfd6], [1, 1, 14.1, 0.57, 0x4e708a],
    [1, -1, 13.2, 0.36, 0xc36543], [1, -1, 13.2, 0.89, 0xd3d9da],
    [-1, -1, 15.3, 0.24, 0x395d51], [-1, -1, 15.3, 0.81, 0xc29865],
    [-1, 1, 16.3, 0.47, 0xe2d6b1], [-1, 1, 16.3, 0.94, 0x892d25],
  ],
} as const satisfies { readonly trips: readonly Trip[] } & Record<string, unknown>;

const { trips, lane, fade, pool, beam, lower } = FOLD_TRAFFIC;
const { head, tail } = TRAFFIC_LAMPS.lido;
const count = trips.length + lower.runs.length, climb = CROSSING.arc - pool.ahead, span = CROSSING.roof + 2 * climb;
const { parked, rim } = GROUND_SHADOW;
const ATTRIBUTE = 'attribute vec3 aCrossing;';

function lightPools(changes: THREE.InstancedBufferAttribute, night: THREE.IUniform<number>) {
  const shadow = groundShadowTexture(), geometry = new THREE.PlaneGeometry(pool.half * 2, pool.ahead + pool.behind, 1, pool.slices);
  shadow.anisotropy = pool.anisotropy;
  geometry.rotateX(-Math.PI / 2).translate(0, 0, (pool.ahead - pool.behind) / 2).setAttribute('aCrossing', changes);
  const material = new THREE.ShaderMaterial({
    transparent: true, premultipliedAlpha: true, depthWrite: false,
    uniforms: { tFoot: { value: shadow }, uNight: night },
    vertexShader: `${ATTRIBUTE}
varying vec3 vPool;
void main() {
  float bend = position.z > 0.0 ? aCrossing.y : aCrossing.x;
  float up = position.z * position.z * bend + ${n(pool.lift)};
  vPool = vec3(position.xz, aCrossing.z);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position.x, up, position.z, 1.0);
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

export const localReach = (side: number): number => (side > 0 ? BLOCKS.land : FOLD_TRAFFIC.sea) - pool.ahead;

function roadPose(track: Track) {
  const centre = new THREE.Vector3(), before = new THREE.Vector3(), after = new THREE.Vector3();
  const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), offset = new THREE.Vector3();
  const pose = { body: new THREE.Matrix4(), road: new THREE.Matrix4(), back: 0, front: 0 }, frame = blankFrame();
  return (route: 'side' | 'lower', station: number, at: number, across: number, facing: number, axles: THREE.Vector3) => {
    const surface = (metres: number) => {
      if (route === 'side') return foldSideFrame(track, foldAt(metres), across, station);
      if (metres < 0) return foldStreetFrame(track, foldAt(CROSSING.length + metres), across, station);
      if (metres > CROSSING.roof && station < FOLD.open[0]) return foldStreetFrame(track, foldAt(metres - CROSSING.roof), across, station);
      const { x, z, nx, nz } = frameAlong(track, FOLD.lower + metres, frame);
      return { point: { x: x + nx * across, y: 0, z: z + nz * across }, right: { x: nx, y: 0, z: nz } };
    };
    const sample = (distance: number) => surface(at + facing * distance).point;
    const { point, right } = surface(at);
    x.copy(right).multiplyScalar(facing);
    centre.copy(point);
    before.copy(sample(axles.z));
    after.copy(sample(axles.y));
    const scale = (axles.y - axles.z) / after.distanceTo(before);
    before.copy(sample(axles.z * scale));
    after.copy(sample(axles.y * scale));
    z.subVectors(after, before).normalize();
    y.crossVectors(z, x).normalize();
    x.crossVectors(y, z);
    pose.road.makeBasis(x, y, z).setPosition(centre);
    const bend = (distance: number): number => {
      offset.copy(sample(distance)).sub(centre);
      return offset.dot(y) / Math.max(1, offset.dot(z) ** 2);
    };
    pose.back = bend(-pool.behind);
    pose.front = bend(pool.ahead);
    centre.lerpVectors(before, after, -axles.z / (axles.y - axles.z)).addScaledVector(y, FOLD_TRAFFIC.lift);
    pose.body.makeBasis(x, y, z).setPosition(centre);
    return pose;
  };
}

export function buildFoldTraffic(track: Track, shared: MirageUniforms, read?: ReadCar) {
  const group = new THREE.Group(), night = { value: 0 }, pose = roadPose(track);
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
  let disposed = false, clock = 0, drive: ((station: number, seconds: number) => void) | undefined;
  pools.geometry.addEventListener('dispose', () => { disposed = true; });
  const load = async (): Promise<void> => {
    if (!read && typeof window === 'undefined') return;
    const { scene } = await (read ?? loadModel)(PARKED_CAR.url);
    if (disposed) return;
    const car = openStreetCar(scene), geometry = car?.parts.get('Far');
    if (!car || !geometry) throw new Error('Missing Lido traffic mesh');
    const { axles } = car, uniforms = streetUniforms(axles, true), material = finish(streetMaterial('Far'), shared, 'fold-lido', {
      vertex: { declare: `${ATTRIBUTE}\nvarying float vShown;`, body: 'vShown = aCrossing.z;' },
      declare: 'varying float vShown;',
      cutout: 'if (vShown < 1.0 && shardHash(floor(gl_FragCoord.xy)) >= vShown) discard;',
    });
    geometry.setAttribute('aCar', states).setAttribute('aCrossing', changes);
    const cars = new THREE.InstancedMesh(geometry, dressStreet(material, 'Far', uniforms), count);
    cars.receiveShadow = true;
    trips.forEach((trip, i) => cars.setColorAt(i, new THREE.Color(trip[4])));
    lower.runs.forEach((run, i) => cars.setColorAt(i + trips.length, new THREE.Color(run[3])));
    show(cars, 'fold-traffic-lido');
    const arrived = clock;
    drive = (station, seconds) => {
      const ready = smoothstep(0, FOLD_TRAFFIC.arrive, seconds - arrived) * foldPresence(station);
      uniforms.uStreet.value.x = night.value;
      let visible = false;
      const place = (route: 'side' | 'lower', i: number, at: number, across: number, facing: number, speed: number, shown: number) => {
        const { road, body, back, front } = pose(route, station, at, across, facing, axles);
        changes.setXYZ(i, back, front, shown);
        visible ||= shown > 0;
        states.setXYZW(i, i, 0, 0, turnWith(spun(0, speed, axles.x, seconds), meltAt(speed, axles.x)));
        cars.setMatrixAt(i, body);
        pools.setMatrixAt(i, road);
      };
      trips.forEach(([side, facing, speed, phase], i) => {
        const reach = localReach(side), length = 2 * reach, run = mod(seconds * speed + length * phase, length);
        const at = BLOCKS.middle + facing * (run - reach), across = side * BLOCKS.side - facing * lane;
        const shown = ready * smoothstep(0, fade, Math.min(run, length - run));
        place('side', i, at, across, facing, speed, shown);
      });
      const below = ready * smoothstep(0, lower.reveal, station - FOLD.close[1]);
      const player = station < FOLD.to ? foldLength(station) : CROSSING.length + lowerStation(station) - FOLD.lower;
      const passage = station < FOLD.open[0] ? smoothstep(0, lower.reveal, FOLD.open[0] - station) : smoothstep(0, lower.rise, clearanceUnderFold(station));
      cars.count = pools.count = below > 0 ? count : trips.length;
      if (below > 0) lower.runs.forEach(([facing, speed, phase], j) => {
        const i = j + trips.length, run = mod(seconds * speed + span * phase, span);
        const at = (facing > 0 ? run : span - run) - climb;
        const gap = Math.min(player + CROSSING.roof - at, CROSSING.length - player + at);
        const approach = smoothstep(0, lower.fade, CROSSING.roof - pool.ahead - at);
        const shown = below * (approach + (1 - approach) * passage) * smoothstep(0, lower.fade, Math.min(run, span - run, gap - lower.clearance));
        place('lower', i, at, -facing * lower.lane, facing, speed, shown);
      });
      cars.instanceMatrix.needsUpdate = pools.instanceMatrix.needsUpdate = changes.needsUpdate = states.needsUpdate = true;
      group.visible = visible;
    };
  };
  const loaded = load().catch((error: unknown) => { if (!disposed) console.error(error); });
  return {
    group, loaded,
    update(station: number, light: number, seconds: number): void {
      night.value = light;
      clock = seconds;
      if (!disposed) drive?.(station, seconds);
    },
  };
}
