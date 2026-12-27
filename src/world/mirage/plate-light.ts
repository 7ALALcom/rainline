import * as THREE from 'three';
import { clamp, lerp } from '../../../sim/math.ts';
import { ROAD } from '../road-material.ts';
import { BAKE } from './finish.ts';
import { glslNumber as n } from './glsl.ts';

export const PLATE_LIGHT = { names: ['aBakeDay', 'aBakeNight'], channels: 4, full: 255 } as const;

export interface PlateGrid {
  readonly from: readonly [lateral: number, station: number];
  readonly size: readonly [wide: number, long: number];
  readonly count: readonly [columns: number, rows: number];
}

export interface LaidRoad {
  readonly surface: THREE.BufferGeometry;
  readonly wide: number;
  readonly lap: number;
}

const texelsOf = ({ count: [columns, rows] }: PlateGrid): readonly [number, number] => [columns + 1, rows + 1];

export function plateLight(grid: PlateGrid): THREE.DataTexture {
  const [across, along] = texelsOf(grid), { names, channels, full } = PLATE_LIGHT, high = along * names.length;
  const texture = new THREE.DataTexture(new Uint8Array(across * high * channels).fill(full), across, high);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function lendPlateLight(texture: THREE.DataTexture, { surface, wide, lap }: LaidRoad, grid: PlateGrid): void {
  const { names, channels, full } = PLATE_LIGHT, { from, size } = grid, [across, along] = texelsOf(grid), { data } = texture.image, uv = surface.getAttribute('uv');
  if (!(data instanceof Uint8Array)) return;
  const lateralOf = (k: number): number => uv.getX(k) * ROAD.tileMetres, stationOf = (row: number): number => uv.getY(row * wide) * ROAD.tileMetres - lap;
  names.forEach((name, half) => {
    const light = surface.getAttribute(name);
    let row = 0;
    for (let j = 0; j < along; j++) {
      const station = from[1] + j * size[1];
      while (stationOf(row + 1) <= station) row++;
      const on = clamp((station - stationOf(row)) / (stationOf(row + 1) - stationOf(row)), 0, 1);
      let k = 0;
      for (let i = 0; i < across; i++) {
        const lateral = from[0] + i * size[0];
        while (k < wide - 2 && lateralOf(k + 1) <= lateral) k++;
        const over = clamp((lateral - lateralOf(k)) / (lateralOf(k + 1) - lateralOf(k)), 0, 1), corner = row * wide + k, into = ((half * along + j) * across + i) * channels;
        for (let channel = 0; channel < channels; channel++) {
          const read = (at: number): number => light.getComponent(at, channel);
          data[into + channel] = Math.round(full * lerp(lerp(read(corner), read(corner + 1), over), lerp(read(corner + wide), read(corner + wide + 1), over), on));
        }
      }
    }
  });
  texture.needsUpdate = true;
}

export const PLATE_LIGHT_PARS = 'uniform sampler2D tPlateLight; uniform float uBaked; uniform vec3 uDayTint;';

export function plateLit(grid: PlateGrid, held: string, lamps: string): string {
  const [across, along] = texelsOf(grid), { from, size } = grid;
  return `vec2 plateSpot = ((vMapUv * ${n(ROAD.tileMetres)} - vec2(${n(from[0])}, ${n(from[1])})) / vec2(${n(size[0])}, ${n(size[1])}) + 0.5) / vec2(${n(across)}, ${n(along * PLATE_LIGHT.names.length)});
vec4 vBakeDay = texture2D(tPlateLight, plateSpot), vBakeNight = texture2D(tPlateLight, plateSpot + vec2(0.0, ${n(1 / PLATE_LIGHT.names.length)}));
${BAKE.lights('uTurn', `uBaked * ${held}`, lamps)}`;
}
