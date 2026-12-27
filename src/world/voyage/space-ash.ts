import * as THREE from 'three';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { BURST, BURST_GLSL, type BurstUniforms } from './space-burst.ts';

export const ASH = {
  around: { desktop: 240, phone: 112 },
  rows: { inner: [72, 34], head: 36, outer: [44, 26] },
  round: 114,
  near: 70,
  tiles: [[38, 0.6, -1.4], [38 / 3, 0.28, -3.4], [114 / 26, 0.12, -5.2]],
  shifts: [[0, 0], [0.31, 0.17], [0.7, 0.43]],
  blur: [3.4, 4.4],
  swell: 6.4,
  middle: 0.46,
  bulge: 11,
  bulgeOver: 34,
  feet: { inner: 0.7, outer: 1.05, sinks: 26 },
  slope: { step: [0.09, 2.6], soft: 0.32 },
  tone: [0.165, 0.148, 0.135],
  mottled: [0.72, 1.24],
  cavity: { from: 0.14, to: 0.72, least: 0.2 },
  shade: { reach: [1.1, 3, 7.5], soft: 0.16 },
  wrap: 0.24,
  sunFrom: [-15, 9],
  sunRough: 26,
  lava: { over: 24, under: 0.5, outer: 0.16, share: 0.3 },
  ember: { over: 15, from: 0.42, hot: [5.6, 1.5, 0.2], cool: [0.95, 0.15, 0.016] },
  thin: { edge: 0.22, glow: 0.5 },
} as const;

const { rows, tiles, shifts, near, swell, cavity, shade, lava, ember, feet } = ASH, { inner, flare, crater } = BURST;

export function ashGrid(light: boolean): THREE.BufferGeometry {
  const around = light ? ASH.around.phone : ASH.around.desktop, step = light ? 2 : 1, spots: (readonly [number, number])[] = [];
  const far = (count: number): number[] => Array.from({ length: count / step }, (_, i) => near + (i + 1) / (count / step));
  for (const depth of far(rows.inner[1]).reverse()) spots.push([-1, depth]);
  for (let i = rows.inner[0]; i > 0; i -= step) spots.push([-1, i / rows.inner[0] * near]);
  for (let i = 0; i <= rows.head; i += step) spots.push([0, i / rows.head]);
  for (let i = step; i <= rows.outer[0]; i += step) spots.push([1, i / rows.outer[0] * near]);
  for (const depth of far(rows.outer[1])) spots.push([1, depth]);
  const wide = around + 1, grid = new Float32Array(spots.length * wide * 3), index: number[] = [];
  spots.forEach(([kind, amount], row) => {
    for (let i = 0; i <= around; i++) {
      grid.set([i / around, kind, amount], (row * wide + i) * 3);
      if (row + 1 === spots.length || i === around) continue;
      const a = row * wide + i, b = a + 1, c = a + wide, d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(grid, 3));
  geometry.setIndex(index);
  return geometry;
}

const heap = (read: (at: string, level: number) => string, layers: number): string => tiles.slice(0, layers).map(([tile, weight, pace], i) => `${number(weight)} * ${read(`(p + vec2(0.0, uClock * ${number(pace)})) / ${number(tile)} + ${vector(shifts[i] ?? [0, 0])}`, i)}.r`).join(' + ');

const VERTEX = `${BURST_GLSL}
uniform sampler2D tBillow;
varying vec3 vPlace, vOut, vAlong, vAround;
varying vec2 vOn;
varying vec3 vWhere;
float depthAt(float amount, float deepest){ return amount <= ${number(near)} ? amount : ${number(near)} * pow(max(deepest / ${number(near)}, 1.0), amount - ${number(near)}); }
float runAt(float depth){ return depth <= ${number(near)} ? depth : ${number(near)} * (1.0 + log(depth / ${number(near)})); }
float bodyAt(vec2 p){ return ${heap((at, i) => `textureLod(tBillow, ${at}, ${number(ASH.blur[i] ?? 0)})`, 2)}; }
void main(){
  float turn = position.x * 6.2831853, kind = position.y, amount = position.z, lip = lipAt(turn), crown = headAt(turn), deepest = lip - uCraterY + ${number(feet.sinks)};
  vec3 out3 = outAt(turn), up = vec3(0.0, 1.0, 0.0), facing, along;
  float run, grow = 1.0, radius, high;
  if (abs(kind) < 0.5) {
    float bow = amount * 3.14159265;
    radius = ${number(inner + flare[0])} + crown * (1.0 - cos(bow));
    high = lip + crown * 1.15 * sin(bow);
    facing = normalize(up * sin(bow) - out3 * cos(bow));
    along = out3 * sin(bow) + up * cos(bow);
    run = bow * crown;
  } else {
    float depth = depthAt(amount, deepest), deep = smoothstep(${number(near * 0.5)}, deepest, depth);
    grow = max(depth / ${number(near)}, 1.0);
    high = lip - depth;
    if (kind < 0.0) {
      radius = mix(${number(inner)} + ${number(flare[0])} * exp(-depth / ${number(flare[1])}), ${number(crater * feet.inner)}, deep);
      facing = -out3;
      along = up;
      run = -runAt(depth);
    } else {
      radius = mix(${number(inner + flare[0])} + 2.0 * crown + ${number(ASH.bulge)} * (1.0 - exp(-depth / ${number(ASH.bulgeOver)})), ${number(crater * feet.outer)}, deep);
      facing = out3;
      along = -up;
      run = 3.14159265 * crown + runAt(depth);
    }
  }
  vOn = vec2(position.x * ${number(ASH.round)}, run);
  vec3 place = AXIS + out3 * radius + up * high + facing * (bodyAt(vOn) - ${number(ASH.middle)}) * ${number(swell)} * min(grow, 4.0);
  place += TO_COURSE * bentAt(place.y);
  vPlace = place;
  vOut = facing;
  vAlong = along;
  vAround = TO_COURSE * cos(turn) - TO_LEFT * sin(turn);
  vWhere = vec3(kind, lipAt(3.14159265 - turn), grow);
  gl_Position = projectionMatrix * viewMatrix * vec4(nearer(place), 1.0);
}`;

const FRAGMENT = `${BURST_GLSL}
uniform sampler2D tBillow;
varying vec3 vPlace, vOut, vAlong, vAround;
varying vec2 vOn;
varying vec3 vWhere;
float ashAt(vec2 p){ return ${heap((at) => `texture2D(tBillow, ${at})`, 3)}; }
float bodyAt(vec2 p){ return ${heap((at, i) => `textureLod(tBillow, ${at}, ${number(5 - i)})`, 2)} + ${number(tiles[2][1] * 0.5)}; }
void main(){
  vec3 n = normalize(vOut), along = normalize(vAlong), around = normalize(vAround), toEye = cameraPosition - vPlace;
  float metres = max(length(toEye), 0.01), e = clamp(length(dFdx(vOn)) + length(dFdy(vOn)), ${number(ASH.slope.step[0])}, ${number(ASH.slope.step[1])});
  toEye /= metres;
  float h = ashAt(vOn), broad = bodyAt(vOn);
  vec2 slope = vec2(ashAt(vOn + vec2(e, 0.0)) - h, ashAt(vOn + vec2(0.0, e)) - h) * ${number(swell)} / e;
  slope /= 1.0 + length(slope) * ${number(ASH.slope.soft)};
  vec3 normal = normalize(n - around * slope.x - along * slope.y);
  float open = mix(${number(cavity.least)}, 1.0, smoothstep(${number(cavity.from)}, ${number(cavity.to)}, h)) * clamp(0.62 + (h - broad) * 2.6, 0.25, 1.15);
  float level = dot(uSunWay, n);
  vec2 sunward = vec2(dot(uSunWay, around), dot(uSunWay, along));
  float slant = max(length(sunward), 0.12), hidden = 0.0;
  sunward /= slant;
  ${shade.reach.map((reach) => `hidden = max(hidden, ashAt(vOn + sunward * ${number(reach)}) - h - ${number(reach / swell)} * level / slant);`).join('\n  ')}
  float seen = 1.0 - smoothstep(0.0, ${number(shade.soft)}, hidden);
  if (vWhere.x < 0.5) seen *= mix(smoothstep(${number(ASH.sunFrom[0])}, ${number(ASH.sunFrom[1])}, vPlace.y - vWhere.y + (broad - 0.5) * ${number(ASH.sunRough)}), 1.0, smoothstep(-0.5, 0.4, vWhere.x));
  float sunny = clamp((dot(normal, uSunWay) + ${number(ASH.wrap)}) / ${number(1 + ASH.wrap)}, 0.0, 1.0) * smoothstep(-0.32, 0.12, level) * seen;
  float above = vPlace.y - uGlowY, warm = exp(-max(above, 0.0) / ${number(lava.over)}) * (vWhere.x > 0.5 ? ${number(lava.outer)} : 1.0), under = 0.5 - 0.5 * normal.y;
  vec3 tone = ${vector(ASH.tone)} * mix(${number(ASH.mottled[0])}, ${number(ASH.mottled[1])}, broad);
  vec3 light = SUN_TONE * sunny * ${number(1 / Math.PI)} + mix(SKY_BELOW, SKY_ABOVE, normal.y * 0.5 + 0.5) * open + LAVA_TONE * warm * mix(${number(lava.share)}, 1.0, under) * open * ${number(lava.under)} + flashLight(vPlace, normal) * open;
  float edge = 1.0 - smoothstep(0.0, ${number(ASH.thin.edge)}, abs(dot(n, toEye))), through = pow(max(dot(-toEye, uSunWay), 0.0), 3.0);
  light += SUN_TONE * edge * through * ${number(ASH.thin.glow)} * seen;
  vec3 colour = tone * light;
  float embers = (1.0 - smoothstep(0.06, ${number(ember.from)}, h)) * exp(-max(above, 0.0) / ${number(ember.over)}) * (vWhere.x > 0.5 ? 0.0 : 1.0), molten = vWhere.x > 0.5 ? 0.0 : (1.0 - smoothstep(-90.0, 0.0, above));
  colour += mix(${vector(ember.cool)}, ${vector(ember.hot)}, embers * embers) * embers + ${vector(ember.cool)} * molten * (0.5 + 1.6 * (1.0 - h));
  gl_FragColor = vec4(hazed(colour, metres), 1.0);
}`;

export function buildAsh(uniforms: BurstUniforms, billow: THREE.Texture, light: boolean): THREE.Mesh {
  const material = new THREE.ShaderMaterial({ uniforms: { ...uniforms, tBillow: { value: billow } }, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(ashGrid(light), material);
  mesh.frustumCulled = false;
  mesh.name = 'Ash column';
  return mesh;
}
