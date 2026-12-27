import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { FOLD, foldLift } from '../../../sim/mirage/fold.ts';
import { BLOCKS, foldLamps, type FoldSite } from '../../../sim/mirage/fold-blocks.ts';
import type { Track } from '../../../sim/track.ts';
import { foldMatrix } from './fold-layout.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';
import { NIGHT } from './night.ts';
import { ROAD_WEAR } from './road-wear.ts';

export const LAMPLIGHT = {
  candela: 230,
  inside: 0.23,
  window: 4,
  fades: { behind: [-1, -0.55], ahead: [2.2, 3] },
  rough: 0.72,
  grit: { gain: 0.6, range: [-0.7, 1.1] },
  gain: 0.5,
  soft: 1.15,
} as const;

const { candela, inside, window, fades, rough, grit, gain, soft } = LAMPLIGHT, { lamp, middle } = BLOCKS;
const rows = [-1, 1].map((side) => foldLamps().filter(({ across }) => across === side * lamp.offset).sort((a, b) => a.station - b.station));

export const LAMP_HEADS: readonly FoldSite[] = rows.flat();
export const LAMP_ROW = LAMP_HEADS.length / rows.length;
const last = Math.max(...lamp.stones), first = middle - last, apart = 2 * last / (LAMP_ROW - 1);

export const lampRow = (metres: number): number => (metres - first) / apart;
export const lampShare = (away: number): number => smoothstep(...fades.behind, away) * (1 - smoothstep(...fades.ahead, away));

export const LAMPLIGHT_PARS = `uniform vec4 uFoldLamps[${LAMP_HEADS.length}];
float lampGloss(float alpha, float faces, float low, float seen){
  float square = alpha * alpha, spread = max(faces * faces * (square - 1.0) + 1.0, EPSILON);
  float hidden = low * sqrt(square + (1.0 - square) * seen * seen) + seen * sqrt(square + (1.0 - square) * low * low);
  return 0.5 * RECIPROCAL_PI * square / (spread * spread * max(hidden, EPSILON));
}
float lampStreaks(vec3 place, vec3 up, vec3 eye, float metres, float alpha){
  float row = (metres - ${n(first)}) / ${n(apart)}, seen = max(dot(up, eye), 0.0), light = 0.0;
  for (int k = 0; k < ${window}; k++) {
    int at = int(floor(row)) + k;
    if (at < 0 || at >= ${LAMP_ROW}) continue;
    float away = float(at) - row, share = smoothstep(${fades.behind.map(n).join(', ')}, away) * (1.0 - smoothstep(${fades.ahead.map(n).join(', ')}, away));
    for (int side = 0; side < ${rows.length}; side++) {
      vec4 head = uFoldLamps[side * ${LAMP_ROW} + at];
      vec3 way = head.xyz - place;
      float square = max(dot(way, way), 1.0);
      way *= inversesqrt(square);
      float low = max(dot(up, way), 0.0);
      vec3 between = normalize(way + eye);
      light += head.w * share * low / square * lampGloss(alpha, max(dot(up, between), 0.0), low, seen) * F_Schlick(0.04, 1.0, max(dot(eye, between), 0.0));
    }
  }
  return light * ${n(candela)};
}`;

export const lampStreaks = (metres: string, mirrored: string): string => `if (uTurn > 0.0) {
  float lampRough = roughnessFactor * ${n(rough)}, lampGrit = clamp(sampledDiffuseColor.g / ${n(ROAD_WEAR.grain.middle)} - 1.0, ${grit.range.map(n).join(', ')}) * (1.0 - wearFar);
  float lampLit = lampStreaks(vMirage, inverseTransformDirection(normal, viewMatrix), normalize(cameraPosition - vMirage), ${metres}, max(lampRough * lampRough, 0.001)) * ${n(gain)} * (1.0 + lampGrit * ${n(grit.gain)});
  totalEmissiveRadiance += ${v(NIGHT.streetLight)} * (lampLit / (1.0 + lampLit * ${n(soft)})) * uTurn * (1.0 - ${mirrored});
}`;

export function createLampHeads(track: Track) {
  const heads = LAMP_HEADS.map(() => new THREE.Vector4()), matrix = new THREE.Matrix4(), head = new THREE.Vector3(), away = new THREE.Vector3();
  const place = (station: number): void => {
    const lift = foldLift(station);
    LAMP_HEADS.forEach((site, i) => {
      foldMatrix(track, site, station, matrix);
      head.set(0, lamp.height - inside, lamp.reach).applyMatrix4(matrix);
      heads[i]?.set(head.x, head.y + lift, head.z, away.setFromMatrixColumn(matrix, 2).length());
    });
  };
  place(FOLD.closed);
  return { heads, place };
}
