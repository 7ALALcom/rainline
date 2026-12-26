import * as THREE from 'three';
import { clamp, lerp, mod } from '../../sim/math.ts';
import { COURSE_METRES, STATION } from '../../sim/mirage/course.ts';
import { tunnelShelter, WAVES } from '../../sim/mirage/world.ts';
import { glslNumber as n, glslVector as v } from './mirage/glsl.ts';

export const ROOM = {
  wall: 12.9,
  band: 2.9,
  rise: 5.3,
  pools: { amber: 0.3, white: 0.16 },
  strips: { at: [4.33, 7.6], half: [0.15, 0.67], every: 5, colour: [0.9, 0.98, 1] },
  bulkheads: { at: [11.93, 4.53], half: [0.15, 0.33], every: 10, colour: [1, 0.66, 0.36] },
  sodium: { at: [7.01, 7.04], half: [0.21, 0.58], every: 10, colour: [1, 0.56, 0.17] },
  paint: {
    amber: [0.62, 0.3, 0.08], white: [0.62, 0.66, 0.66], crown: 7.4, farthest: 90, level: 0.12, late: 12,
    pool: { every: 10, floor: 0.4, reach: 9 }, lamp: { high: 7.3, gain: 9, soft: 1.1, pixel: 0.8, widest: 60, rise: [0.06, 0.2] },
  },
} as const;

export const tunnelRoom: THREE.IUniform<THREE.Vector3> = { value: new THREE.Vector3() };
const course = { tunnel: false };

export function lightRoom(station: number, front: number, share: number): void {
  tunnelRoom.value.set(station - STATION.tunnelFrom, front - STATION.tunnelFrom - ROOM.paint.late, share);
  course.tunnel = true;
}

export function leaveRoom(): void {
  tunnelRoom.value.set(0, 0, 0);
  course.tunnel = false;
}

const turnedAt = (along: number): number => clamp((tunnelRoom.value.y - along) / WAVES.tunnel.flipMetres, 0, 1);
const poolsAt = (along: number, shelter: number): number => lerp(1, lerp(ROOM.pools.amber, ROOM.pools.white, turnedAt(along)), shelter);

export const roomTurned = (): number => turnedAt(tunnelRoom.value.x);

export const roomPools = (): number => poolsAt(tunnelRoom.value.x, tunnelRoom.value.z);

export function roomPoolsFor(distance: number): number {
  if (!course.tunnel) return 1;
  const station = mod(distance, COURSE_METRES);
  return poolsAt(station - STATION.tunnelFrom, tunnelShelter(station));
}

const { paint, sodium, strips, wall } = ROOM, { lamp, pool } = paint;

export const ROOM_GLSL = `uniform vec3 uCarRoom;
float roomLamp(vec2 hit, vec2 soft, vec2 lens, float side, float every){
  vec2 wide = sqrt(lens * lens + soft * soft), off = vec2(abs(hit.x) - side, (fract(hit.y / every) - 0.5) * every) / wide;
  return exp(-dot(off, off)) * sqrt(lens.x * lens.y / (wide.x * wide.y));
}
vec3 roomSeen(vec3 p, vec3 way, float rough){
  float reach = min(1.0 / max(length(vec2(way.x / ${n(wall)}, max(way.y, 0.0) / ${n(paint.crown)})), 0.0001), ${n(paint.farthest)}), along = uCarRoom.x + p.z + way.z * reach;
  float gap = (fract(along / ${n(pool.every)}) - 0.5) * ${n(pool.every)};
  vec3 seen = mix(${v(paint.amber)}, ${v(paint.white)}, clamp((uCarRoom.y - along) / ${n(WAVES.tunnel.flipMetres)}, 0.0, 1.0)) * (${n(pool.floor)} + exp(-gap * gap / ${n(pool.reach)})) * smoothstep(-${n(paint.level)}, ${n(paint.level)}, way.y);
  float far = (${n(lamp.high)} - p.y) / max(way.y, ${n(lamp.rise[0])});
  vec2 hit = p.xz + way.xz * far, soft = vec2(rough * rough * far * ${n(lamp.soft)}) + min(fwidth(hit), vec2(${n(lamp.widest)})) * ${n(lamp.pixel)};
  hit.y += uCarRoom.x;
  float turned = clamp((uCarRoom.y - hit.y) / ${n(WAVES.tunnel.flipMetres)}, 0.0, 1.0);
  return seen + (${v(strips.colour)} * turned * roomLamp(hit, soft, ${v(strips.half)}, ${n(strips.at[0])}, ${n(strips.every)}) + ${v(sodium.colour)} * (1.0 - turned) * roomLamp(hit, soft, ${v(sodium.half)}, ${n(sodium.at[0])}, ${n(sodium.every)})) * ${n(lamp.gain)} * smoothstep(${n(lamp.rise[0])}, ${n(lamp.rise[1])}, way.y);
}`;
