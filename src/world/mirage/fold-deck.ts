import * as THREE from 'three';
import { WIDTH } from '../../../sim/mirage/course.ts';
import { FOLD } from '../../../sim/mirage/fold.ts';
import { foldContact, foldPoint } from '../../../sim/mirage/fold-ride.ts';
import { lerp } from '../../../sim/math.ts';
import type { Track } from '../../../sim/track.ts';

export const DECK = {
  segment: 0.75, across: 1.55,
  curb: 0.28, height: 0.74, bevel: 0.055, depth: 0.32,
  tile: 4, lightSpacing: 12, seam: 0.015,
} as const;

const from = FOLD.entry[0], to = FOLD.exit[1], steps = Math.ceil((to - from) / DECK.segment);
const at = (row: number): number => lerp(from, to, row / steps);

function strip() {
  const vertices: number[] = [], uvs: number[] = [], indices: number[] = [];
  return {
    add(cols: number, sample: (station: number, col: number) => [number, number, number, number]) {
      const start = vertices.length / 3;
      for (let row = 0; row <= steps; row++) {
        const station = at(row);
        for (let col = 0; col <= cols; col++) {
          const [x, y, z, u] = sample(station, col);
          vertices.push(x, y, z);
          uvs.push(u, station);
          if (col === cols || row === steps) continue;
          const k = start + row * (cols + 1) + col, next = k + cols + 1;
          indices.push(k, next, next + 1, k, next + 1, k + 1);
        }
      }
    },
    geometry() {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      return geometry;
    },
  };
}

export function foldDeckGeometry(track: Track): THREE.BufferGeometry {
  const sheet = strip(), columns = Math.ceil(2 * WIDTH.wall / DECK.across);
  sheet.add(columns, (station, col) => {
    const lateral = lerp(-WIDTH.wall, WIDTH.wall, col / columns);
    const { x, y, z } = foldPoint(track, station, lateral);
    return [x, y, z, lateral];
  });
  return sheet.geometry();
}

export function foldBarriersGeometry(track: Track): THREE.BufferGeometry {
  const sheet = strip(), { height, curb, depth, bevel } = DECK;
  const profile = [[0, 0], [0, height - bevel], [bevel, height], [curb, height], [curb, -depth], [0, -depth]] as const;
  for (const side of [-1, 1]) {
    for (let i = 1; i < profile.length; i++) {
      const a = profile[i - 1], b = profile[i];
      if (!a || !b) continue;
      sheet.add(1, (station, col) => {
        const [offset, up] = col === (side > 0 ? 0 : 1) ? a : b;
        const { point, across, normal } = foldContact(track, station, side * WIDTH.wall);
        const delta = side * offset;
        return [point.x + delta * across.x + up * normal.x, point.y + delta * across.y + up * normal.y, point.z + delta * across.z + up * normal.z, up + offset];
      });
    }
  }
  sheet.add(1, (station, col) => {
    const lateral = col ? -WIDTH.wall : WIDTH.wall;
    const { point, normal } = foldContact(track, station, lateral);
    return [point.x - depth * normal.x, point.y - depth * normal.y, point.z - depth * normal.z, lateral + 2 * WIDTH.wall];
  });
  return sheet.geometry();
}
