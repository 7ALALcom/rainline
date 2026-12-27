import * as THREE from 'three';
import { SKID } from '../../fx/skid-marks.ts';
import { FOLD, foldLift } from '../../../sim/mirage/fold.ts';
import { CROSSING, foldContact, foldPatch, foldStreetFrame, onCrossing, onFold } from '../../../sim/mirage/fold-ride.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';

export function foldTransform(track: Track, station: number, lateral: number, into: THREE.Matrix4, progress: number = FOLD.closed): boolean {
  if (!onCrossing(station)) {
    into.identity();
    return false;
  }
  const contact = foldContact(track, station, lateral);
  const moving = onFold(station) && (progress < FOLD.close[1] || progress > FOLD.open[0]);
  const { point, right: across, normal, forward } = moving ? foldStreetFrame(track, station, lateral, progress) : contact;
  const { base } = contact;
  if (moving) point.y += foldLift(progress);
  const { x, z, nx, nz, tx, tz } = base;
  const side = x * nx + z * nz, along = x * tx + z * tz;
  into.set(
    nx * across.x + tx * forward.x, normal.x, nz * across.x + tz * forward.x, point.x - side * across.x - along * forward.x,
    nx * across.y + tx * forward.y, normal.y, nz * across.y + tz * forward.y, point.y - side * across.y - along * forward.y,
    nx * across.z + tx * forward.z, normal.z, nz * across.z + tz * forward.z, point.z - side * across.z - along * forward.z,
    0, 0, 0, 1,
  );
  return true;
}

export function createFoldRig() {
  const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), seat = new THREE.Object3D();
  const frame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  let heading = 0, active = false, raised = false, overhead = false;
  function align(object: THREE.Object3D): void {
    if (!active) return;
    object.position.applyMatrix4(matrix);
    object.quaternion.premultiply(turn);
  }
  return {
    get raised() { return raised; },
    get heading() { return heading; },
    get canMark() { return !raised || overhead; },
    get skidHeight() { return CROSSING.height - 2 * SKID.height; },
    prepare(track: Track | null, station: number, root: THREE.Object3D) {
      heading = 0;
      active = false;
      raised = track !== null && onFold(station);
      if (!track || !onCrossing(station)) return null;
      const { x, z, nx, nz } = frameAlong(track, station, frame);
      const lateral = (root.position.x - x) * nx + (root.position.z - z) * nz;
      active = foldTransform(track, station, lateral, matrix);
      turn.setFromRotationMatrix(matrix);
      overhead = station >= FOLD.entry[1] && station <= FOLD.exit[0];
      const patch = foldPatch(track, station, lateral);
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
    spark(point: THREE.Vector3): THREE.Vector3 { return active ? point.applyMatrix4(matrix) : point; },
    align,
  };
}
