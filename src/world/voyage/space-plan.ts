import * as THREE from 'three';
import { smoothAt, type Keys } from '../../../sim/mirage/voyage.ts';

export const PLANET = { radius: 6371, course: [-0.8192, 0, -0.5736], degree: 111.2 } as const;

export const SPACE_KEYS = {
  height: [[2560, -0.36], [2680, -0.05], [2760, 0.55], [2840, 1.25], [2920, 1.85], [3000, 2.2], [3100, 2.42], [3400, 2.58], [3700, 2.6], [3960, 2.52], [4100, 2.2], [4240, 1.72], [4360, 1.16], [4440, 0.86]],
  leansBack: [[2740, 0], [2800, 15], [2860, 34], [2930, 43], [3000, 44], [3150, 41], [3300, 32], [3400, 21], [3600, 15], [3800, 12], [3960, 6], [4120, -2], [4300, 0], [4440, 0]],
  sunTurn: [[2560, 88], [2760, 88], [2860, 66], [2940, 52], [3050, 30], [3200, 2], [3320, -14], [3400, -18], [3460, -26], [3520, -78], [3580, -126], [3640, -139], [3700, -149], [3760, -170], [3820, -200], [3880, -216], [3980, -219], [4120, -214], [4440, -180]],
  sunRise: [[2560, 2.2], [2760, 2.2], [2850, -1.2], [2925, -8.6], [2985, -20], [3060, -34], [3180, -39], [3300, -28], [3385, -20.4], [3420, -18.9], [3460, -15.4], [3520, -5], [3600, 17], [3680, 39], [3740, 52], [3800, 57], [3880, 55], [3980, 52], [4120, 42], [4300, 25], [4440, 17.1]],
  latitude: [[2560, 46], [2900, 49.6], [3000, 50.4], [3100, 50.2], [3200, 48.4], [3300, 45.6], [3400, 42.6], [3500, 40.2], [3600, 38.4], [3700, 37.3], [3800, 36.4], [3980, 35.72], [4120, 35.74], [4240, 35.9], [4440, 36.08]],
  longitude: [[2560, -22], [2900, -7], [3000, -2], [3100, 3], [3200, 8], [3300, 12.6], [3400, 16.6], [3500, 20], [3600, 23], [3700, 25.4], [3800, 27.3], [3980, 29.3], [4120, 30], [4240, 30.26], [4440, 30.4]],
  bearing: [[2560, 70], [2900, 82], [3000, 92], [3100, 102], [3200, 116], [3300, 126], [3400, 128], [3500, 126], [3600, 120], [3700, 110], [3800, 98], [3980, 74], [4120, 50], [4240, 34], [4440, 24]],
} as const satisfies Readonly<Record<string, Keys>>;

export interface SpaceState {
  v: number;
  height: number;
  latitude: number;
  longitude: number;
  readonly up: THREE.Vector3;
  readonly course: THREE.Vector3;
  readonly left: THREE.Vector3;
  readonly sun: THREE.Vector3;
  readonly globe: THREE.Matrix3;
  overLimb: number;
}

export const freshSpace = (): SpaceState => ({
  v: 0, height: 1, latitude: 0, longitude: 0, up: new THREE.Vector3(0, 1, 0), course: new THREE.Vector3(1, 0, 0), left: new THREE.Vector3(0, 0, 1), sun: new THREE.Vector3(0, 1, 0), globe: new THREE.Matrix3(), overLimb: 0,
});

const RIGHT_ANGLE = Math.PI / 180, SKYWARD = new THREE.Vector3(0, 1, 0), COURSE = new THREE.Vector3().fromArray(PLANET.course).normalize(), LEFT = new THREE.Vector3().crossVectors(SKYWARD, COURSE), LEANS = new THREE.Vector3().crossVectors(SKYWARD, COURSE).negate();
const groundUp = new THREE.Vector3(), north = new THREE.Vector3(), east = new THREE.Vector3(), groundCourse = new THREE.Vector3(), groundLeft = new THREE.Vector3();

export const limbDip = (height: number): number => Math.acos(PLANET.radius / (PLANET.radius + Math.max(height, 0))) / RIGHT_ANGLE;

export function spaceAt(v: number, into: SpaceState): SpaceState {
  const lean = smoothAt(SPACE_KEYS.leansBack, v) * RIGHT_ANGLE, turn = smoothAt(SPACE_KEYS.sunTurn, v) * RIGHT_ANGLE, rise = smoothAt(SPACE_KEYS.sunRise, v) * RIGHT_ANGLE;
  into.v = v;
  into.height = 10 ** smoothAt(SPACE_KEYS.height, v);
  into.latitude = smoothAt(SPACE_KEYS.latitude, v);
  into.longitude = smoothAt(SPACE_KEYS.longitude, v);
  into.up.copy(SKYWARD).applyAxisAngle(LEANS, lean);
  into.course.copy(COURSE).applyAxisAngle(LEANS, lean);
  into.left.copy(LEFT);
  into.sun.copy(into.up).multiplyScalar(Math.sin(rise)).addScaledVector(into.course, Math.cos(rise) * Math.cos(turn)).addScaledVector(into.left, Math.cos(rise) * Math.sin(turn)).normalize();
  into.overLimb = rise / RIGHT_ANGLE + limbDip(into.height);
  const latitude = into.latitude * RIGHT_ANGLE, longitude = into.longitude * RIGHT_ANGLE, bearing = smoothAt(SPACE_KEYS.bearing, v) * RIGHT_ANGLE;
  groundUp.set(Math.cos(latitude) * Math.cos(longitude), Math.sin(latitude), -Math.cos(latitude) * Math.sin(longitude));
  north.set(-Math.sin(latitude) * Math.cos(longitude), Math.cos(latitude), Math.sin(latitude) * Math.sin(longitude));
  east.set(-Math.sin(longitude), 0, -Math.cos(longitude));
  groundCourse.copy(north).multiplyScalar(Math.cos(bearing)).addScaledVector(east, Math.sin(bearing));
  groundLeft.crossVectors(groundUp, groundCourse);
  const { up: u, course: c, left: l } = into, { x: ux, y: uy, z: uz } = groundUp, { x: cx, y: cy, z: cz } = groundCourse, { x: lx, y: ly, z: lz } = groundLeft;
  into.globe.set(
    ux * u.x + cx * c.x + lx * l.x, ux * u.y + cx * c.y + lx * l.y, ux * u.z + cx * c.z + lx * l.z,
    uy * u.x + cy * c.x + ly * l.x, uy * u.y + cy * c.y + ly * l.y, uy * u.z + cy * c.z + ly * l.z,
    uz * u.x + cz * c.x + lz * l.x, uz * u.y + cz * c.y + lz * l.y, uz * u.z + cz * c.z + lz * l.z,
  );
  return into;
}
