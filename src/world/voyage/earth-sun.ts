import { smoothstep } from '../../../sim/math.ts';
import { VOYAGE } from '../../../sim/mirage/voyage.ts';
import { glslNumber as n, glslVector as v } from '../mirage/glsl.ts';
import { GRAIN_GLSL } from './earth-glsl.ts';

const degrees = (value: number): number => value * Math.PI / 180;

export const SUN = {
  shells: [[15, 1, 96], [25, 2, 130], [42, 2, 190], [72, 3, 260], [120, 4, 380]],
  lighter: [0, 2, 4],
  tones: [[0.048, 0.004, 0.003], [0.31, 0.025, 0.004], [0.84, 0.115, 0.008], [1.18, 0.4, 0.038], [1.85, 1.12, 0.39]],
  steps: [[0, 0.3], [0.25, 0.55], [0.5, 0.8], [0.8, 1.12]],
  offset: [0.37, 0.21],
  bend: { tall: 0.8, lod: 4.1, flow: 0.022 },
  cell: { bend: [0.42, 0.36], flow: 0.02, lod: [0.5, 4.45], edge: [0.2, 0.46], share: 0.5 },
  silk: { bend: [0.6, 0.45], tall: 0.55, lod: [0.4, 2.8], edge: [0.3, 0.7] },
  cover: { edge: [0.12, 0.8], most: [0.7, 0.95], near: [18, 1.15], far: [60, 4.6] },
  heat: { shell: [0.06, 0.4], body: [0.84, 0.48], lane: 0.11, wide: [12, 64] },
  glow: { heat: [0.26, 0.56], wide: [24, 64], middle: 0.35, cone: [0.4, 19], power: 1.3, opens: 9 },
  nearer: { from: 66, to: 8, power: 2, heat: 0.14, gain: 0.16 },
  cools: { from: 2060, to: 2168, heat: 0.17 },
  picture: 512,
  farthest: 900,
} as const;

export const nearerAt = (at: number): number => (1 - smoothstep(SUN.nearer.to, SUN.nearer.from, Math.abs(at - VOYAGE.centre))) ** SUN.nearer.power;
export const cooledAt = (at: number): number => smoothstep(SUN.cools.from, SUN.cools.to, at);

const { tones, steps, bend, cell, silk, cover, heat, glow, nearer, cools, offset } = SUN;
const pair = (values: readonly number[]): string => values.map(n).join(', ');

export const SUN_VERTEX = `varying vec3 vCore, vEye;
void main(){
  vCore = position;
  vEye = transpose(mat3(modelMatrix)) * (cameraPosition - modelMatrix[3].xyz);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}`;

const through = (lighter: boolean): string => SUN.shells.map(([reach, around, tile], k) => (lighter && !SUN.lighter.some((kept) => kept === k) ? '' : `throughShell(eye, way, vec4(${n(reach)}, ${n(around)}, ${n(tile)}, ${n(k)}), ${n(k / (SUN.shells.length - 1))}, vec2(pixel, warm), light, clear);`)).filter(Boolean).join('\n  ');

export const sunGlsl = (lighter: boolean): string => `${GRAIN_GLSL}
uniform sampler2D tLava;
uniform float uVoyageTime;
uniform vec2 uSun;
varying vec3 vCore, vEye;
vec3 sunTone(float heated){
  vec3 tone = mix(${v(tones[0])}, ${v(tones[1])}, smoothstep(${pair(steps[0])}, heated));
  tone = mix(tone, ${v(tones[2])}, smoothstep(${pair(steps[1])}, heated));
  tone = mix(tone, ${v(tones[3])}, smoothstep(${pair(steps[2])}, heated));
  return mix(tone, ${v(tones[4])}, smoothstep(${pair(steps[3])}, heated));
}
void throughShell(vec3 eye, vec3 way, vec4 shell, float share, vec2 seen, inout vec3 light, inout float clear){
  float a = max(dot(way.xy, way.xy), 0.0000003), b = dot(way.xy, eye.xy), c = dot(eye.xy, eye.xy) - shell.x * shell.x;
  float far = min((sqrt(max(b * b - a * c, 0.0)) - b) / a, ${n(SUN.farthest)});
  vec3 at = eye + way * far;
  vec2 chart = vec2(atan(at.y, at.x) * ${n(0.5 / Math.PI)} + 0.5, at.z / shell.z);
  float level = log2(max(far * seen.x * inversesqrt(a) * ${n(SUN.picture)} / shell.z, 1.0));
  vec2 swirl = textureLod(tGrain, vec2(chart.x, chart.y * ${n(bend.tall)} + uVoyageTime * ${n(bend.flow)}) + vec2(${pair(offset)}) * shell.w, max(level, ${n(bend.lod)})).rg - 0.5;
  float cells = textureLod(tLava, vec2(chart.x * shell.y + shell.w * ${n(offset[0])}, chart.y + uVoyageTime * ${n(cell.flow)}) + swirl * vec2(${pair(cell.bend)}), max(level + ${n(cell.lod[0])}, ${n(cell.lod[1])})).g;
  float silks = textureLod(tGrain, vec2(chart.x * shell.y + shell.w * ${n(offset[1])}, chart.y * ${n(silk.tall)}) + swirl.yx * vec2(${pair(silk.bend)}), max(level + ${n(silk.lod[0])}, ${n(silk.lod[1])})).r;
  float body = mix(smoothstep(${pair(silk.edge)}, silks), smoothstep(${pair(cell.edge)}, cells), ${n(cell.share)});
  float filament = 1.0 - smoothstep(0.0, 0.085 + min(level, 4.0) * 0.012, abs(cells + 0.28 * silks - 0.51));
  body = mix(body * 0.84, 1.0, filament * 0.36);
  float held = smoothstep(${pair(cover.edge)}, body) * (1.0 - smoothstep(${n(cover.near[0])} + shell.x * ${n(cover.near[1])}, ${n(cover.far[0])} + shell.x * ${n(cover.far[1])}, far)) * mix(${pair(cover.most)}, share);
  light += clear * held * sunTone(mix(${pair(heat.shell)}, share) + (body - ${n(heat.body[1])}) * ${n(heat.body[0])} + seen.y);
  clear *= 1.0 - held;
}
vec3 sunAround(vec3 eye, vec3 way){
  float off = acos(clamp(way.z, -1.0, 1.0)), pixel = length(fwidth(way)) * 0.7, clear = 1.0, hotter = uSun.x * ${n(nearer.heat)} - uSun.y * ${n(cools.heat)};
  float warm = ${n(heat.lane)} * (1.0 - smoothstep(${pair(heat.wide.map(degrees))}, off)) + hotter;
  vec3 light = vec3(0.0);
  ${through(lighter)}
  float middle = pow(max(1.0 - smoothstep(${n(degrees(glow.cone[0]))}, ${n(degrees(glow.cone[1]))} + uSun.x * ${n(degrees(glow.opens))}, off), 0.0), ${n(glow.power)});
  light += clear * sunTone(mix(${n(glow.heat[1])}, ${n(glow.heat[0])}, smoothstep(${pair(glow.wide.map(degrees))}, off)) + middle * ${n(glow.middle)} + hotter);
  return light * (1.0 + uSun.x * ${n(nearer.gain)});
}`;
