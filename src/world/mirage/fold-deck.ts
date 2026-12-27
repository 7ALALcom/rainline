import * as THREE from 'three';
import { WIDTH } from '../../../sim/mirage/course.ts';
import { FOLD } from '../../../sim/mirage/fold.ts';
import { CROSSING, foldAt, foldStreetFrame } from '../../../sim/mirage/fold-ride.ts';
import { lerp } from '../../../sim/math.ts';
import type { Track } from '../../../sim/track.ts';

export const DECK = {
  segment: 0.75, across: 1.55,
  curb: 0.28, height: 0.74, bevel: 0.055, depth: 0.32,
  tile: 4, lightSpacing: 12, seam: 0.015,
} as const;

type Corner = readonly [lateral: number, height: number, uv: number];

function strips(road: boolean) {
  const pieces: Corner[][] = [];
  if (road) {
    const columns = Math.ceil(2 * WIDTH.wall / DECK.across);
    pieces.push(Array.from({ length: columns + 1 }, (_, i) => {
      const lateral = lerp(-WIDTH.wall, WIDTH.wall, i / columns);
      return [lateral, 0, lateral];
    }));
  } else {
    const { height, curb, depth, bevel } = DECK;
    const profile = [[0, 0], [0, height - bevel], [bevel, height], [curb, height], [curb, -depth], [0, -depth]] as const;
    for (const side of [-1, 1]) {
      const corners = profile.map(([dx, dy]): Corner => [side * (WIDTH.wall + dx), dy, dy + dx]);
      if (side < 0) corners.reverse();
      for (let i = 1; i < corners.length; i++) pieces.push(corners.slice(i - 1, i + 1));
    }
    pieces.push([[WIDTH.wall, -depth, WIDTH.wall * 3], [-WIDTH.wall, -depth, WIDTH.wall]]);
  }
  return pieces;
}

export function buildFoldSurface(track: Track, road: boolean) {
  const profiles = strips(road), corners = profiles.flat(), stride = corners.length;
  const steps = Math.ceil(CROSSING.length / DECK.segment);
  const geometry = new THREE.BufferGeometry(), indices: number[] = [], uvs: number[] = [];
  const position = new THREE.BufferAttribute(new Float32Array((steps + 1) * stride * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const stations = Array.from({ length: steps + 1 }, (_, row) => {
    const length = row * CROSSING.length / steps;
    let k = stride * row;
    for (const profile of profiles) profile.forEach(([, , u], col) => {
      uvs.push(u, length);
      if (col > 0 && row < steps) indices.push(k - 1, k + stride - 1, k + stride, k - 1, k + stride, k);
      k++;
    });
    return foldAt(length);
  });
  geometry.setAttribute('position', position);
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  function update(progress: number): void {
    let index = 0;
    for (const station of stations) {
      const { point, right, normal } = foldStreetFrame(track, station, 0, progress);
      for (const [across, up] of corners) {
        position.setXYZ(index++, point.x + right.x * across + normal.x * up, point.y + normal.y * up, point.z + right.z * across + normal.z * up);
      }
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }
  update(FOLD.closed);
  const normals = geometry.getAttribute('normal');
  if (normals instanceof THREE.BufferAttribute) normals.setUsage(THREE.DynamicDrawUsage);
  return { geometry, update };
}

export const foldDeckGeometry = (track: Track) => buildFoldSurface(track, true).geometry;
export const foldBarriersGeometry = (track: Track) => buildFoldSurface(track, false).geometry;
