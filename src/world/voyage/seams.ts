import * as THREE from 'three';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import { clamp, lerp, smoothstep } from '../../../sim/math.ts';
import { MARK, VOYAGE } from '../../../sim/mirage/voyage.ts';
import { HOLDS_VEIL } from '../../fx/craft-light.ts';

export type SeamKind = 'wash' | 'silt' | 'glare' | 'ash' | 'cloud';

export interface Seam {
  readonly kind: SeamKind;
  readonly at: number;
  readonly holds: number;
  readonly before: number;
  readonly after: number;
}

export const SEAMS: readonly Seam[] = [
  { kind: 'silt', at: MARK.bites + 6, holds: 7, before: 26, after: 46 },
  { kind: 'glare', at: VOYAGE.centre, holds: 13, before: 74, after: 84 },
  { kind: 'ash', at: MARK.bursts + 4, holds: 10, before: 34, after: 46 },
  { kind: 'cloud', at: MARK.wings, holds: 20, before: 60, after: 52 },
];

export const WASH = { rises: 0.85, holds: 0.25, clears: 3.4, until: 118, edge: 1.3, near: 0.36, inside: 2.2 } as const;

export const SEAM_LOOK = {
  distance: 1.6,
  cells: 12,
  open: 4096,
  silt: { dark: [0.012, 0.0098, 0.0075], light: [0.15, 0.122, 0.088], spark: [5.2, 1.9, 0.5], glow: 1.7, soft: 0.75, thin: 22 },
  glare: { colour: [1, 0.93, 0.8], bright: 9 },
  ash: { dark: [0.03, 0.024, 0.023], lit: [0.34, 0.12, 0.04], hot: [6.2, 1.7, 0.32], thin: 9 },
  cloud: { shade: [0.62, 0.68, 0.77], light: [1.12, 1.05, 0.98] },
  wash: { deep: [0.006, 0.062, 0.1], shallow: [0.05, 0.31, 0.36], foam: [0.5, 0.68, 0.7], fizz: [0.62, 0.86, 0.86], skin: [0.6, 0.74, 0.76], wave: 0.16, band: 0.026, shade: 0.55, curl: 0.5, curls: 1.6 },
} as const;

export interface Cover {
  kind: SeamKind;
  share: number;
  line: number;
}

export function coverAt(v: number, eyeHeight: number, into: Cover): Cover {
  into.share = 0;
  for (const seam of SEAMS) {
    const away = v - seam.at, share = 1 - smoothstep(seam.holds, away < 0 ? seam.before : seam.after, Math.abs(away));
    if (share <= into.share) continue;
    into.kind = seam.kind;
    into.share = share;
  }
  into.line = WASH.edge;
  const above = eyeHeight - SEA_LEVEL;
  if (v >= WASH.until || above >= WASH.rises) return into;
  const drowned = above > 0 ? 1 : 1 - smoothstep(WASH.holds, WASH.clears, -above);
  if (drowned <= into.share) return into;
  into.kind = 'wash';
  into.share = drowned;
  into.line = lerp(WASH.edge, -WASH.edge, clamp(above / WASH.rises, 0, 1));
  return into;
}

const KINDS: readonly SeamKind[] = ['wash', 'silt', 'glare', 'ash', 'cloud'];
const vec = (value: readonly number[]): string => `vec3(${value.map((n) => (Number.isInteger(n) ? n.toFixed(1) : String(n))).join(', ')})`;

const CELLS_PER_RADIAN = (SEAM_LOOK.cells / (Math.PI * 2)).toFixed(6);
const cells = (scale: number): string => (SEAM_LOOK.cells * scale).toFixed(1);

const VERTEX = `uniform float uDistance;
varying vec2 vPlace;
void main(){
  vec4 clip = projectionMatrix * vec4(0.0, 0.0, -uDistance, 1.0);
  vPlace = position.xy;
  gl_Position = vec4(position.xy * clip.w, clip.z, clip.w);
}`;

const FRAGMENT = `uniform float uShare, uTime, uWide, uFlow, uLine;
uniform int uKind;
varying vec2 vPlace;
float grain(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float mist(vec2 p, float cells){
  vec2 i = floor(p), f = fract(p);
  float here = mod(i.x, cells), next = mod(i.x + 1.0, cells);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(grain(vec2(here, i.y)), grain(vec2(next, i.y)), f.x), mix(grain(vec2(here, i.y + 1.0)), grain(vec2(next, i.y + 1.0)), f.x), f.y);
}
float layers(vec2 p, float cells){
  float sum = 0.0, part = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += part * mist(p, cells);
    p = p * 2.0 + vec2(17.0, 9.1);
    cells *= 2.0;
    part *= 0.5;
  }
  return sum;
}
float fizz(vec2 p, float cells){
  vec2 cell = floor(p), inside = fract(p) - 0.5;
  cell.x = mod(cell.x, cells);
  float size = grain(cell), wide = mix(0.07, 0.34, size * size);
  vec2 off = inside - (vec2(grain(cell + 3.1), grain(cell + 7.7)) - 0.5) * (0.9 - 2.0 * wide);
  float away = length(off) / wide, rim = (1.0 - smoothstep(0.86, 1.0, away)) * (0.22 + 0.78 * smoothstep(0.45, 0.95, away));
  return (rim + 0.9 * (1.0 - smoothstep(0.0, 0.34, length(off / wide - vec2(-0.32, 0.36))))) * step(0.38, grain(cell + 11.0));
}
void main(){
  vec2 place = vec2(vPlace.x * uWide, vPlace.y);
  vec2 from = place;
  if (uKind == 0) from += ${SEAM_LOOK.wash.curl} * (vec2(layers(place * ${SEAM_LOOK.wash.curls} + vec2(9.0, uFlow * 0.5), ${SEAM_LOOK.open.toFixed(1)}), layers(place * ${SEAM_LOOK.wash.curls} + vec2(47.0, 5.0 - uFlow * 0.5), ${SEAM_LOOK.open.toFixed(1)})) - 0.5);
  float far = length(from), rush = log(max(far, 0.02)), turn = atan(from.y, from.x);
  vec2 stream = vec2(turn * ${CELLS_PER_RADIAN}, rush * 1.6 - uFlow);
  float broad = layers(stream * 2.0 + 3.0, ${cells(2)}), fine = layers(stream * 7.0 + 11.0, ${cells(7)}), body = mix(broad, fine, 0.4);
  float cover = smoothstep(1.0 - uShare * 1.35, 1.0 - uShare * 1.35 + 0.42, body + 0.18 * smoothstep(0.0, 1.4, far)) ;
  cover = max(cover, smoothstep(0.86, 1.0, uShare));
  vec3 colour = vec3(0.0);
  if (uKind == 0) {
    vec2 rushing = vec2(stream.x, rush * 1.9 - uFlow * 1.5);
    float streak = layers(vec2(rushing.x * 9.0, rushing.y * 1.3), ${cells(9)}), churn = layers(rushing * 4.0 + 5.0, ${cells(4)});
    float white = 0.55 * streak + 0.45 * churn, small = fizz(rushing * 9.0, ${cells(9)}), large = fizz(rushing * 4.0 + vec2(0.0, 31.0), ${cells(4)});
    float swell = 0.05 * sin(place.x * 2.3 + uFlow * 0.9) + ${SEAM_LOOK.wash.wave} * (layers(vec2(place.x * 1.7 + 5.0, uFlow * 0.8), ${SEAM_LOOK.open.toFixed(1)}) - 0.5), under = uLine + swell - place.y;
    float shut = 1.0 - uShare, field = 0.62 * white + 0.2 * fine + 0.34 * smoothstep(0.1, 1.7, far);
    vec3 water = mix(${vec(SEAM_LOOK.wash.deep)}, ${vec(SEAM_LOOK.wash.shallow)}, smoothstep(-1.1, 1.0, place.y));
    float foam = smoothstep(0.36, 0.72, mix(broad, white, smoothstep(0.06, 0.5, far))) * (0.2 + 0.8 * smoothstep(0.05, 0.85, far));
    colour = mix(water, ${vec(SEAM_LOOK.wash.foam)} * (0.5 + 0.8 * churn), foam * 0.86) + ${vec(SEAM_LOOK.wash.fizz)} * (0.55 * large + 0.4 * small * smoothstep(0.05, 0.3, far)) * (0.35 + 0.65 * smoothstep(-0.9, 0.9, place.y));
    colour *= 1.0 - ${SEAM_LOOK.wash.shade} * (1.0 - smoothstep(${SEAM_LOOK.wash.band}, ${SEAM_LOOK.wash.band * 6}, under));
    colour += ${vec(SEAM_LOOK.wash.skin)} * (0.3 + 0.9 * fine) * (1.0 - smoothstep(0.0, ${SEAM_LOOK.wash.band}, abs(under - ${SEAM_LOOK.wash.band} * 0.5)));
    cover = max(smoothstep(shut * 1.5 - 0.12, shut * 1.5 + 0.2, field), smoothstep(0.9, 1.0, uShare)) * smoothstep(-0.012, 0.012, under);
  } else if (uKind == 1) {
    float spark = smoothstep(0.76, 0.92, layers(vec2(stream.x * ${SEAM_LOOK.silt.thin.toFixed(1)}, stream.y * 1.4 - uFlow), ${cells(SEAM_LOOK.silt.thin)})) * smoothstep(0.12, 0.5, far);
    colour = mix(${vec(SEAM_LOOK.silt.dark)}, ${vec(SEAM_LOOK.silt.light)} * (0.25 + 1.5 * exp(-${SEAM_LOOK.silt.glow} * far)), smoothstep(0.2, 0.85, body)) + ${vec(SEAM_LOOK.silt.spark)} * spark;
    cover = max(smoothstep(1.0 - uShare * 1.6, 1.0 - uShare * 1.6 + ${SEAM_LOOK.silt.soft}, body + 0.12 * smoothstep(0.0, 1.4, far)), smoothstep(0.8, 1.0, uShare));
  } else if (uKind == 2) {
    colour = ${vec(SEAM_LOOK.glare.colour)} * ${SEAM_LOOK.glare.bright.toFixed(1)};
    cover = smoothstep(0.0, 1.0, uShare * uShare * (1.5 - 0.5 * min(far, 1.0)));
  } else if (uKind == 3) {
    float hot = smoothstep(0.68, 0.86, layers(vec2(stream.x * ${SEAM_LOOK.ash.thin.toFixed(1)}, stream.y * 3.0) + 31.0, ${cells(SEAM_LOOK.ash.thin)})), deep = smoothstep(0.3, 0.75, broad);
    colour = mix(${vec(SEAM_LOOK.ash.dark)}, ${vec(SEAM_LOOK.ash.lit)}, deep * smoothstep(0.25, 0.8, fine)) + ${vec(SEAM_LOOK.ash.hot)} * hot * (0.25 + 0.75 * smoothstep(0.1, 0.9, far));
  } else {
    colour = mix(${vec(SEAM_LOOK.cloud.shade)}, ${vec(SEAM_LOOK.cloud.light)}, smoothstep(0.3, 0.72, body));
  }
  gl_FragColor = vec4(colour * cover, cover);
}`;

export function createSeamVeil() {
  const line: THREE.IUniform<number> = { value: WASH.edge }, distance: THREE.IUniform<number> = { value: SEAM_LOOK.distance };
  const uniforms = { uShare: { value: 0 }, uTime: { value: 0 }, uWide: { value: 1.78 }, uFlow: { value: 0 }, uLine: line, uKind: { value: 0 }, uDistance: distance };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: false, toneMapped: false, ...HOLDS_VEIL });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material), cover: Cover = { kind: 'wash', share: 0, line: WASH.edge };
  mesh.name = 'Seam veil';
  mesh.frustumCulled = false;
  mesh.renderOrder = 900;
  mesh.visible = false;
  return {
    mesh,
    get share() { return cover.share; },
    update(v: number, eyeHeight: number, speed: number, dt: number, wide: number, inside: boolean): void {
      coverAt(v, eyeHeight, cover);
      mesh.visible = cover.share > 0;
      uniforms.uShare.value = cover.share;
      uniforms.uKind.value = KINDS.indexOf(cover.kind);
      uniforms.uWide.value = wide;
      line.value = cover.line;
      distance.value = cover.kind === 'wash' && !inside ? WASH.near : SEAM_LOOK.distance;
      uniforms.uFlow.value += dt * speed / 24;
    },
    hide(): void {
      cover.share = 0;
      mesh.visible = false;
    },
    dispose(): void {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
