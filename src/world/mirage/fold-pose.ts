import * as THREE from 'three';
import type { ParticleSpawn } from '../../fx/particles.ts';
import { SKID } from '../../fx/skid-marks.ts';
import type { BentRoad, RoadBend } from '../../fx/tyre-smoke.ts';
import type { PlacedBody } from '../../fx/water-spray.ts';
import { FOLD, foldLift } from '../../../sim/mirage/fold.ts';
import { CROSSING, foldContact, foldPatch, foldStreetFrame, onCrossing, onFold, travelOnRoad } from '../../../sim/mirage/fold-ride.ts';
import { smoothstep } from '../../../sim/math.ts';
import { frameAlong, type Track, type TrackFrame } from '../../../sim/track.ts';

export const FOLD_FOOT = { seeks: 3, chord: 0.5, drains: [0.8, 0.99] } as const;
const FOLD_EYE = { clearance: 0.62, ease: 0.2, reach: [4, 23] } as const;

type Thrown = Pick<ParticleSpawn, 'x' | 'y' | 'z' | 'vx' | 'vz'> & Partial<Pick<ParticleSpawn, 'vy'>>;

export interface Thrower {
  readonly spawn: (puff: ParticleSpawn) => void;
}

const start = new THREE.Vector3(), way = new THREE.Vector3();

function carried(thrown: Thrown, bend: THREE.Matrix4): Pick<ParticleSpawn, 'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz'> {
  const { x, y, z } = start.set(thrown.x, thrown.y, thrown.z).applyMatrix4(bend);
  const { x: vx, y: vy, z: vz } = way.set(thrown.x + thrown.vx, thrown.y + (thrown.vy ?? 0), thrown.z + thrown.vz).applyMatrix4(bend).sub(start);
  return { x, y, z, vx, vy, vz };
}

export const bentPuff = (puff: ParticleSpawn, bend: THREE.Matrix4): ParticleSpawn => ({ ...puff, ...carried(puff, bend) });

export const roadSoaks = ({ elements }: THREE.Matrix4): number => smoothstep(...FOLD_FOOT.drains, elements[5] ?? 1);

export function foldTransform(track: Track, station: number, lateral: number, into: THREE.Matrix4, progress: number = FOLD.closed): boolean {
  if (!onCrossing(station)) {
    into.identity();
    return false;
  }
  const contact = foldContact(track, station, lateral);
  const moving = onFold(station) && (progress < FOLD.close[1] || progress > FOLD.open[0]);
  const { point, right: across, normal, forward } = moving ? foldStreetFrame(track, station, lateral, progress) : contact;
  if (moving) point.y += foldLift(progress);
  layOver(contact.base, { point, across, normal, forward }, into);
  return true;
}

type Point = { readonly x: number; readonly y: number; readonly z: number };

function layOver({ x, z, nx, nz, tx, tz }: TrackFrame, { point, across, normal, forward }: Record<'point' | 'across' | 'normal' | 'forward', Point>, into: THREE.Matrix4): void {
  const side = x * nx + z * nz, along = x * tx + z * tz;
  into.set(
    nx * across.x + tx * forward.x, normal.x, nz * across.x + tz * forward.x, point.x - side * across.x - along * forward.x,
    nx * across.y + tx * forward.y, normal.y, nz * across.y + tz * forward.y, point.y - side * across.y - along * forward.y,
    nx * across.z + tx * forward.z, normal.z, nz * across.z + tz * forward.z, point.z - side * across.z - along * forward.z,
    0, 0, 0, 1,
  );
}

export function foldRoad(track: Track, station: number): RoadBend {
  const { seeks, chord } = FOLD_FOOT, road = (at: number): number => travelOnRoad(at, track.length);
  const { x, z, tx, tz, nx, nz } = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), start = road(station);
  return (px, pz, near, into) => {
    const dx = px - x, dz = pz - z, goal = start + dx * tx + dz * tz;
    let at = near;
    for (let seek = 0; seek < seeks; seek++) at += (goal - road(at)) * 2 * chord / (road(at + chord) - road(at - chord));
    const { point, right: across, normal, forward } = foldContact(track, at, dx * nx + dz * nz);
    layOver({ x: px, z: pz, tx, tz, nx, nz }, { point, across, normal, forward }, into);
    return at;
  };
}

export function createFoldRig() {
  const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), seat = new THREE.Object3D();
  const frame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  let heading = 0, active = false, raised = false, overhead = false, at = 0, course: Track | null = null;
  let patch: ReturnType<typeof foldPatch> = null;
  function clearDeck(camera: THREE.Camera): void {
    if (!patch || at > FOLD.to + FOLD_EYE.reach[1]) return;
    const { clearance, ease, reach } = FOLD_EYE;
    const dx = camera.position.x - seat.position.x, dz = camera.position.z - seat.position.z;
    const back = Math.hypot(dx, dz);
    if (back < reach[0] || back > reach[1]) return;
    const under = patch.ahead(dx, dz) + clearance - camera.position.y;
    if (under <= -ease) return;
    const lift = under >= ease ? under : (under + ease) ** 2 / (4 * ease);
    camera.position.y += lift;
    camera.rotateX(-Math.atan2(lift, back));
  }
  function align(object: THREE.Object3D): void {
    if (!active) return;
    if (object instanceof THREE.Camera) clearDeck(object);
    object.position.applyMatrix4(matrix);
    object.quaternion.premultiply(turn);
  }
  return {
    get raised() { return raised; },
    get heading() { return heading; },
    get canMark() { return !raised || overhead; },
    get soaks() { return active ? roadSoaks(matrix) : 1; },
    get road(): BentRoad | undefined { return active && course ? { under: foldRoad(course, at), station: at, soaks: roadSoaks(matrix) } : undefined; },
    get skidHeight() { return CROSSING.height - 2 * SKID.height; },
    prepare(track: Track | null, station: number, root: THREE.Object3D) {
      heading = 0;
      active = false;
      raised = track !== null && onFold(station);
      course = track;
      at = station;
      if (!track || !onCrossing(station)) return null;
      const { x, z, nx, nz } = frameAlong(track, station, frame);
      const lateral = (root.position.x - x) * nx + (root.position.z - z) * nz;
      active = foldTransform(track, station, lateral, matrix);
      turn.setFromRotationMatrix(matrix);
      overhead = station >= FOLD.entry[1] && station <= FOLD.exit[0];
      patch = foldPatch(track, station, lateral);
      heading = patch?.heading ?? 0;
      return patch;
    },
    place(root: THREE.Object3D): void {
      if (active) {
        root.updateMatrix();
        seat.matrixWorld.copy(root.matrix);
        seat.position.copy(root.position);
        align(root);
      }
      root.updateMatrixWorld(true);
    },
    cabin(root: THREE.Object3D): THREE.Object3D { return active ? seat : root; },
    seated<Body extends PlacedBody>(body: Body): Body {
      return active ? { ...body, localToWorld: (x: number, y: number, z: number, out: THREE.Vector3) => out.set(x, y, z).applyMatrix4(seat.matrixWorld) } : body;
    },
    onto: (pool: Thrower): Thrower => ({ spawn: (puff) => { pool.spawn(active ? bentPuff(puff, matrix) : puff); } }),
    align,
  };
}
