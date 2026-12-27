import * as THREE from 'three';
import { seededRandom, type Random } from '../world/random.ts';

export const SMOKE_WISPS = {
  seed: 5127,
  size: 128,
  cells: { swell: [3, 4], sway: [4, 5], strand: [4, 10], thread: [9, 23] },
  warp: { strand: 15, thread: 10 },
  shares: { swell: 0.4, strand: 0.38, thread: 0.22 },
  range: [0.24, 0.84],
  slope: 1.5,
} as const;

export interface Wisps {
  readonly heights: Float32Array;
  readonly swells: Float32Array;
}

interface Knots {
  readonly from: Int32Array;
  readonly to: Int32Array;
  readonly share: Float32Array;
}

function knotted(cells: number): Knots {
  const { size } = SMOKE_WISPS, from = new Int32Array(size), to = new Int32Array(size), share = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const at = i / size * cells, cell = Math.floor(at), part = at - cell;
    from[i] = cell;
    to[i] = (cell + 1) % cells;
    share[i] = part * part * (3 - 2 * part);
  }
  return { from, to, share };
}

export function waves(random: Random, [across, down]: readonly [number, number]): Float32Array {
  const { size } = SMOKE_WISPS, field = new Float32Array(size * size), knots = Float32Array.from({ length: across * down }, random), columns = knotted(across), rows = knotted(down);
  for (let j = 0; j < size; j++) {
    const upper = (rows.from[j] ?? 0) * across, lower = (rows.to[j] ?? 0) * across, under = rows.share[j] ?? 0, line = j * size;
    for (let i = 0; i < size; i++) {
      const left = columns.from[i] ?? 0, right = columns.to[i] ?? 0, beside = columns.share[i] ?? 0, a = knots[upper + left] ?? 0, b = knots[upper + right] ?? 0, c = knots[lower + left] ?? 0, d = knots[lower + right] ?? 0, top = a + (b - a) * beside;
      field[line + i] = top + (c + (d - c) * beside - top) * under;
    }
  }
  return field;
}

export function wispFields(): Wisps {
  const { seed, size, cells, warp, shares, range: [low, high] } = SMOKE_WISPS, random = seededRandom(seed), wrap = size - 1, scale = 1 / (high - low);
  const swells = waves(random, cells.swell), aside = waves(random, cells.sway), down = waves(random, cells.sway), strands = waves(random, cells.strand), threads = waves(random, cells.thread), heights = new Float32Array(size * size);
  const ridge = (field: Float32Array, at: number): number => {
    const off = 2 * (field[at] ?? 0) - 1, crest = 1 - off * off;
    return crest * crest;
  };
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const at = j * size + i, x = (aside[at] ?? 0) - 0.5, y = (down[at] ?? 0) - 0.5, strand = ((j + Math.round(y * 2 * warp.strand)) & wrap) * size + ((i + Math.round(x * 2 * warp.strand)) & wrap), thread = ((j - Math.round(x * 2 * warp.thread)) & wrap) * size + ((i + Math.round(y * 2 * warp.thread)) & wrap);
    heights[at] = Math.min(Math.max(((swells[at] ?? 0) * shares.swell + ridge(strands, strand) * shares.strand + ridge(threads, thread) * shares.thread - low) * scale, 0), 1);
  }
  return { heights, swells };
}

export function wispPixels({ heights, swells }: Wisps): Uint8ClampedArray {
  const { size, slope } = SMOKE_WISPS, wrap = size - 1, pixels = new Uint8ClampedArray(size * size * 4);
  for (let j = 0; j < size; j++) {
    const line = j * size, over = ((j - 1) & wrap) * size, under = ((j + 1) & wrap) * size;
    for (let i = 0; i < size; i++) {
      const at = line + i, into = at * 4;
      pixels[into] = (heights[at] ?? 0) * 255;
      pixels[into + 1] = (0.5 - ((heights[line + ((i + 1) & wrap)] ?? 0) - (heights[line + ((i - 1) & wrap)] ?? 0)) * slope) * 255;
      pixels[into + 2] = (0.5 + ((heights[under + i] ?? 0) - (heights[over + i] ?? 0)) * slope) * 255;
      pixels[into + 3] = (swells[at] ?? 0) * 255;
    }
  }
  return pixels;
}

let wisps: THREE.DataTexture | null = null;

export function smokeWisps(): THREE.DataTexture {
  if (wisps) return wisps;
  const { size } = SMOKE_WISPS;
  wisps = new THREE.DataTexture(new Uint8Array(wispPixels(wispFields()).buffer), size, size, THREE.RGBAFormat);
  wisps.name = 'smoke wisps';
  wisps.wrapS = wisps.wrapT = THREE.RepeatWrapping;
  wisps.magFilter = THREE.LinearFilter;
  wisps.minFilter = THREE.LinearMipmapLinearFilter;
  wisps.generateMipmaps = true;
  wisps.needsUpdate = true;
  return wisps;
}
