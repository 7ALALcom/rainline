import * as THREE from 'three';
import { clamp, smoothstep } from '../../../sim/math.ts';
import { smoothAt, type Keys } from '../../../sim/mirage/voyage.ts';
import { HOLDS_VEIL } from '../../fx/craft-light.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { between, seededRandom } from '../random.ts';
import type { RealmView } from './realm.ts';
import { ADDS_LIGHT } from './space-lights-on.ts';

export const PLASMA = {
  shell: {
    half: [[-64, 3.2], [-34, 6.6], [-15, 7.6], [-7, 6.7], [-2.6, 5.7], [0, 4.75], [2, 3.1], [3.6, 2.05], [4.8, 1.1], [5.4, 0.04]],
    over: [[-64, 2.4], [-34, 4.6], [-15, 4.6], [-7, 3.7], [-2.6, 2.5], [0, 1.85], [2, 1.5], [3.6, 1.05], [4.8, 0.6], [5.4, 0.03]],
    under: [[-64, 2.2], [-34, 4], [-15, 3.6], [-7, 2.9], [-2.6, 2.15], [0, 1.7], [2, 1.4], [3.6, 1.12], [4.8, 0.72], [5.4, 0.03]],
    middle: 0.32,
    nose: 5.4,
    tail: 64,
    around: { desktop: 72, phone: 40 },
    rows: { desktop: 60, phone: 34 },
    growth: 2.1,
    outer: 1.46,
  },
  flow: [0.5, 0.33],
  tiles: [[4, 33, 1], [9, 17, 1.32], [22, 8.5, 1.7]],
  weights: [0.42, 0.34, 0.24],
  cut: [0.9, 0.35],
  soft: 0.24,
  top: 0.62,
  fades: { along: 27, bow: 1.7 },
  rim: 0.24,
  hues: { ember: [0.17, 0.022, 0.002], orange: [0.62, 0.135, 0.012], amber: [1.05, 0.34, 0.05], white: [2.18, 1.32, 0.66] },
  steps: { dim: 0.12, body: 0.34, thread: 0.42, deep: 1.25 },
  cover: 0.94,
  close: [0.5, 1.6],
  wing: { lead: [0.99, 0.3], from: 1, to: 4.42, high: 0.5, long: 15, across: 26, rows: 26, lifts: [0.55, 0.2], wide: 1.13, tiles: [[2.2, 21, 1.15], [6.5, 9, 1.6]], cut: [0.8, 0.27], bright: 0.72 },
  bow: { at: [0, 0.18, 3.2], size: 8.4, colour: [1, 0.36, 0.06], bright: 0.36, tight: 3.3 },
  tips: { at: [4.36, 0.84, -0.8], long: 19, wide: [0.05, 0.42], bright: 2.6, steps: 22 },
  sparks: { seed: 417, count: { desktop: 200, phone: 90 }, span: 26, pace: 74, size: [0.008, 0.022], blur: 0.009, bright: [1.4, 6], near: [2.5, 7], colour: [1, 0.48, 0.13] },
  shake: { most: 0.4, from: 0.12, beats: [[0.19, 0.5], [0.31, 0.3], [0.094, 0.2]] },
} as const satisfies Record<string, unknown> & { shell: { half: Keys; over: Keys; under: Keys } & Record<string, unknown> };

const { shell, wing, bow, tips, sparks, hues } = PLASMA;

export function shellSpot(turn: number, z: number, into: THREE.Vector3): THREE.Vector3 {
  const c = Math.cos(turn), s = Math.sin(turn);
  return into.set(c * smoothAt(shell.half, z), shell.middle + s * smoothAt(s > 0 ? shell.over : shell.under, z), z);
}

export function plasmaShake(heat: number, v: number): number {
  const { most, from, beats } = PLASMA.shake;
  return most * smoothstep(from, 1, heat) * (0.8 + 0.2 * beats.reduce((sum, [pace, share]) => sum + Math.sin(v * pace) * share, 0));
}

function shellGrid(light: boolean): THREE.BufferGeometry {
  const around = light ? shell.around.phone : shell.around.desktop, rows = light ? shell.rows.phone : shell.rows.desktop, wide = around + 1, places = new Float32Array((rows + 1) * wide * 3), ons = new Float32Array((rows + 1) * wide * 2), index: number[] = [], spot = new THREE.Vector3();
  for (let row = 0; row <= rows; row++) {
    const run = (row / rows) ** shell.growth * (shell.nose + shell.tail);
    for (let i = 0; i <= around; i++) {
      const slot = row * wide + i;
      shellSpot(i % around / around * Math.PI * 2, shell.nose - run, spot).toArray(places, slot * 3);
      ons.set([i / around, run], slot * 2);
      if (row < rows && i < around) index.push(slot, slot + 1, slot + wide, slot + 1, slot + wide + 1, slot + wide);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(places, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(ons, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function wingSheets(): THREE.BufferGeometry {
  const { across, rows, from, to, lead, high, long, lifts, wide } = wing, places: number[] = [], ons: number[] = [], index: number[] = [];
  for (const side of [1, -1]) for (const layer of [1, -1]) {
    const base = places.length / 3;
    for (let row = 0; row <= rows; row++) for (let i = 0; i <= across; i++) {
      const share = i / across, x = from + (to - from) * share, run = (row / rows) ** 1.6 * long, z = lead[0] - lead[1] * x + 0.16 - run, spread = 1 + (wide - 1) * run / long * 2;
      places.push(side * x * spread, high + layer * (0.05 + lifts[layer > 0 ? 0 : 1] * (1 - Math.exp(-run / 5)) + run * (layer > 0 ? 0.075 : 0.02)), z);
      ons.push(x + (side > 0 ? 0 : 7.3) + (layer > 0 ? 0 : 3.1), run);
      if (row < rows && i < across) {
        const a = base + row * (across + 1) + i, c = a + across + 1;
        index.push(a, a + 1, c, a + 1, c + 1, c);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(ons, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

const HOT_GLSL = `uniform sampler2D tBillow;
uniform float uHeat, uFlow;
vec3 hotTone(float t){
  vec3 low = mix(${vector(hues.ember)}, ${vector(hues.orange)}, smoothstep(0.0, 0.42, t));
  return mix(mix(low, ${vector(hues.amber)}, smoothstep(0.36, 0.72, t)), ${vector(hues.white)}, smoothstep(0.68, 1.0, t));
}`;

const VERTEX = `uniform float uFlow, uWide, uHeat;
varying vec2 vOn;
varying vec3 vPlace, vFacing;
varying float vLow;
void main(){
  vec3 own = position, away = normalize(normal);
  own.xy = vec2(0.0, ${number(shell.middle)}) + (own.xy - vec2(0.0, ${number(shell.middle)})) * uWide;
  own += away * sin(uv.y * 0.62 - uFlow * 0.31 + uv.x * 25.1327) * 0.16 * smoothstep(2.0, 12.0, uv.y);
  vOn = uv;
  vLow = 0.5 - 0.5 * sin(uv.x * 6.2831853);
  vFacing = normalize(mat3(modelMatrix) * away);
  vec4 world = modelMatrix * vec4(own, 1.0);
  vPlace = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const streaks = PLASMA.tiles.map(([turns, long, pace], i) => `texture2D(tBillow, vec2(on.x * ${number(turns)} + uShift + ${number(i * 0.31)}, (on.y - flow * ${number(pace)}) / ${number(long)} + uShift * 1.7)).r * ${number(PLASMA.weights[i] ?? 0)}`).join(' + ');

const SHELL_FRAGMENT = `${HOT_GLSL}
uniform float uShift, uDense;
varying vec2 vOn;
varying vec3 vPlace, vFacing;
varying float vLow;
float streaksAt(vec2 on, float flow){ return ${streaks}; }
void main(){
  vec3 view = cameraPosition - vPlace;
  float metres = max(length(view), 0.01), s = streaksAt(vOn, uFlow), slant = abs(dot(normalize(vFacing), view / metres)), rim = ${number(PLASMA.rim)} * (1.0 - smoothstep(0.05, 0.6, slant));
  float low = mix(${number(PLASMA.top)}, 1.0, smoothstep(0.1, 0.85, vLow)), lasts = exp(-vOn.y / ${number(PLASMA.fades.along)}), bowed = exp(-vOn.y / ${number(PLASMA.fades.bow)});
  float gas = uHeat * uDense * (0.45 + 0.55 * low) * (0.35 + 0.65 * lasts) + bowed * 0.3 * uHeat + rim * uHeat, cut = mix(${number(PLASMA.cut[0])}, ${number(PLASMA.cut[1])}, clamp(gas, 0.0, 1.0));
  float body = smoothstep(cut, cut + ${number(PLASMA.soft)}, s), thread = smoothstep(cut + 0.14, cut + 0.4, s);
  float hot = pow(max(clamp((${number(PLASMA.steps.dim)} + ${number(PLASMA.steps.body)} * body + ${number(PLASMA.steps.thread)} * thread) * (0.5 + 0.55 * lasts) * (0.72 + 0.42 * low) + bowed * 0.5 + rim * 0.4, 0.0, 1.0), 0.0), ${number(PLASMA.steps.deep)}) * smoothstep(0.0, 0.5, uHeat);
  float cover = clamp(body * (0.55 + 0.6 * low) * (0.4 + 0.6 * lasts) + bowed * 0.4, 0.0, 1.0) * smoothstep(0.02, 0.3, uHeat) * smoothstep(${number(PLASMA.close[0])}, ${number(PLASMA.close[1])}, metres) * (1.0 - smoothstep(${number(shell.tail * 0.6)}, ${number(shell.nose + shell.tail)}, vOn.y));
  gl_FragColor = vec4(hotTone(hot) * cover, cover * ${number(PLASMA.cover)});
}`;

const wingStreaks = wing.tiles.map(([turns, long, pace], i) => `texture2D(tBillow, vec2(vOn.x / ${number(turns)} + ${number(i * 0.37)}, (vOn.y - uFlow * ${number(pace)}) / ${number(long)})).r`).join(' * 0.55 + 0.45 * ');

const WING_FRAGMENT = `${HOT_GLSL}
varying vec2 vOn;
varying vec3 vPlace, vFacing;
varying float vLow;
void main(){
  float metres = distance(cameraPosition, vPlace), s = ${wingStreaks}, share = vOn.y / ${number(wing.long)}, lead = exp(-vOn.y * 1.9);
  float cut = mix(${number(wing.cut[0])}, ${number(wing.cut[1])}, uHeat * (1.0 - share * 0.75)), body = smoothstep(cut, cut + 0.3, s) * (1.0 - smoothstep(0.35, 1.0, share));
  float hot = clamp(0.25 + 0.5 * body * (1.0 - share) + lead * 0.75, 0.0, 1.0) * smoothstep(0.0, 0.6, uHeat), cover = clamp(body * 0.7 + lead * 0.8, 0.0, 1.0) * smoothstep(0.08, 0.5, uHeat) * smoothstep(0.0, 0.12, vOn.y) * smoothstep(${number(PLASMA.close[0])}, ${number(PLASMA.close[1])}, metres);
  gl_FragColor = vec4(hotTone(hot) * cover * ${number(wing.bright)}, cover * 0.6);
}`;

const BOW_VERTEX = `varying vec2 vAt;
void main(){
  vec3 middle = (modelMatrix * vec4(${bow.at.map(number).join(', ')}, 1.0)).xyz, right = vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x), up = vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y);
  vAt = position.xy;
  gl_Position = projectionMatrix * viewMatrix * vec4(middle + (right * position.x + up * position.y) * ${number(bow.size)}, 1.0);
}`;

const BOW_FRAGMENT = `uniform float uHeat;
varying vec2 vAt;
void main(){
  float r = length(vAt), soft = max(1.0 - r, 0.0);
  gl_FragColor = vec4(${vector(bow.colour)} * (exp(-r * ${number(bow.tight)}) * soft + 0.0) * uHeat * uHeat * ${number(bow.bright)}, 0.0);
}`;

const TIP_VERTEX = `attribute float aSide;
uniform float uFlow;
varying vec2 vOn;
void main(){
  float run = position.y * ${number(tips.long)}, wave = smoothstep(0.0, 6.0, run);
  vec3 own = vec3(aSide * ${number(tips.at[0])}, ${number(tips.at[1])}, ${number(tips.at[2])} - run) + vec3(sin(run * 0.9 - uFlow * 0.5), cos(run * 1.1 - uFlow * 0.6), 0.0) * 0.07 * wave + vec3(aSide * 0.012, 0.03, 0.0) * run;
  vec3 here = (modelMatrix * vec4(own, 1.0)).xyz, back = -normalize(modelMatrix[2].xyz), view = normalize(cameraPosition - here), across = cross(back, view);
  across /= max(length(across), 0.1);
  vOn = position.xy;
  gl_Position = projectionMatrix * viewMatrix * vec4(here + across * position.x * mix(${number(tips.wide[0])}, ${number(tips.wide[1])}, sqrt(position.y)), 1.0);
}`;

const TIP_FRAGMENT = `${HOT_GLSL}
varying vec2 vOn;
void main(){
  float soft = max(1.0 - vOn.x * vOn.x, 0.0), broken = texture2D(tBillow, vec2(0.21, vOn.y * 1.3 - uFlow * 0.05)).r;
  gl_FragColor = vec4(hotTone(0.95 - vOn.y * 0.8) * soft * soft * pow(max(1.0 - vOn.y, 0.0), 1.6) * (0.4 + broken) * uHeat * smoothstep(0.0, 0.05, vOn.y) * ${number(tips.bright / 4)}, 0.0);
}`;

const SPARK_VERTEX = `attribute vec4 aSpark;
attribute vec2 aShine;
uniform float uFlow, uHeat;
varying vec2 vAt;
varying float vBright;
void main(){
  float turn = fract(aSpark.w + uFlow * aSpark.z / ${number(sparks.span)}), run = turn * ${number(sparks.span)};
  vec3 own = vec3(aSpark.x * (1.0 + run * 0.05), ${number(shell.middle)} + aSpark.y * (1.0 + run * 0.05), 4.0 - run);
  own.xy += vec2(sin(run * 0.7 + aSpark.w * 30.0), cos(run * 0.8 + aSpark.w * 50.0)) * 0.12;
  vec3 middle = (modelMatrix * vec4(own, 1.0)).xyz, back = -normalize(modelMatrix[2].xyz), view = cameraPosition - middle;
  float metres = max(length(view), 0.01), wide = max(aShine.x, metres * 0.0012);
  vec3 across = cross(back, view / metres);
  across /= max(length(across), 0.06);
  vAt = position.xy;
  vBright = aShine.y * uHeat * uHeat * aShine.x / wide * smoothstep(0.0, 0.12, turn) * (1.0 - smoothstep(0.7, 1.0, turn)) * smoothstep(${number(sparks.near[0])}, ${number(sparks.near[1])}, metres);
  gl_Position = projectionMatrix * viewMatrix * vec4(middle + across * position.x * wide + back * position.y * ${number(sparks.pace * sparks.blur)} * aSpark.z, 1.0);
}`;

const SPARK_FRAGMENT = `varying vec2 vAt;
varying float vBright;
void main(){
  float soft = max(1.0 - vAt.x * vAt.x, 0.0) * max(1.0 - vAt.y * vAt.y, 0.0);
  gl_FragColor = vec4(${vector(sparks.colour)} * vBright * soft, 0.0);
}`;

export function buildPlasma(billow: THREE.Texture, light: boolean): { readonly group: THREE.Group; readonly overlays: readonly THREE.Object3D[]; update(view: Pick<RealmView, 'craft' | 'kit' | 'v'>): void } {
  const heat = { value: 0 }, flow = { value: 0 }, slow = { value: 0 }, picture = { value: billow }, group = new THREE.Group(), grid = shellGrid(light);
  const shellOf = (wide: number, shift: number, dense: number, pace: THREE.IUniform<number>): THREE.Mesh => new THREE.Mesh(grid, new THREE.ShaderMaterial({ uniforms: { uHeat: heat, uFlow: pace, tBillow: picture, uWide: { value: wide }, uShift: { value: shift }, uDense: { value: dense } }, vertexShader: VERTEX, fragmentShader: SHELL_FRAGMENT, side: THREE.DoubleSide, ...HOLDS_VEIL }));
  const outer = shellOf(shell.outer, 0.43, 0.82, slow), inner = shellOf(1, 0, 1, flow), sheets = new THREE.Mesh(wingSheets(), new THREE.ShaderMaterial({ uniforms: { uHeat: heat, uFlow: flow, tBillow: picture, uWide: { value: 1 } }, vertexShader: VERTEX.replace('own.xy = vec2', 'if (uWide > 1.0) own.xy = vec2'), fragmentShader: WING_FRAGMENT, side: THREE.DoubleSide, ...HOLDS_VEIL }));
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { uHeat: heat }, vertexShader: BOW_VERTEX, fragmentShader: BOW_FRAGMENT, ...ADDS_LIGHT }));
  const strip: number[] = [], sides: number[] = [], index: number[] = [];
  for (const side of [1, -1]) {
    const base = sides.length;
    for (let i = 0; i <= tips.steps; i++) {
      strip.push(-1, i / tips.steps, 0, 1, i / tips.steps, 0);
      sides.push(side, side);
      if (i < tips.steps) index.push(base + i * 2, base + i * 2 + 1, base + i * 2 + 2, base + i * 2 + 1, base + i * 2 + 3, base + i * 2 + 2);
    }
  }
  const lines = new THREE.BufferGeometry();
  lines.setAttribute('position', new THREE.Float32BufferAttribute(strip, 3));
  lines.setAttribute('aSide', new THREE.Float32BufferAttribute(sides, 1));
  lines.setIndex(index);
  const threads = new THREE.Mesh(lines, new THREE.ShaderMaterial({ uniforms: { uHeat: heat, uFlow: flow, tBillow: picture }, vertexShader: TIP_VERTEX, fragmentShader: TIP_FRAGMENT, side: THREE.DoubleSide, ...ADDS_LIGHT }));
  const random = seededRandom(sparks.seed), count = light ? sparks.count.phone : sparks.count.desktop, at = new Float32Array(count * 4), shine = new Float32Array(count * 2), quads = new THREE.InstancedBufferGeometry();
  for (let i = 0; i < count; i++) {
    const turn = random() * Math.PI * 2, reach = 0.75 + 0.75 * random();
    at.set([Math.cos(turn) * 3.6 * reach, Math.sin(turn) * 1.7 * reach, between(random, 0.7, 1.35), random()], i * 4);
    shine.set([between(random, sparks.size[0], sparks.size[1]), sparks.bright[0] + (sparks.bright[1] - sparks.bright[0]) * random() ** 3], i * 2);
  }
  quads.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  quads.setIndex([0, 1, 2, 0, 2, 3]);
  quads.setAttribute('aSpark', new THREE.InstancedBufferAttribute(at, 4));
  quads.setAttribute('aShine', new THREE.InstancedBufferAttribute(shine, 2));
  quads.instanceCount = count;
  const embers = new THREE.Mesh(quads, new THREE.ShaderMaterial({ uniforms: { uHeat: heat, uFlow: flow }, vertexShader: SPARK_VERTEX, fragmentShader: SPARK_FRAGMENT, side: THREE.DoubleSide, ...ADDS_LIGHT }));
  const parts: readonly (readonly [THREE.Mesh, string, number])[] = [[glow, 'Bow glow', 28], [outer, 'Outer plasma', 30], [inner, 'Plasma', 32], [sheets, 'Plasma over the wings', 34], [threads, 'Plasma off the wing tips', 36], [embers, 'Sparks of the heat shield', 38]];
  for (const [mesh, name, order] of parts) {
    mesh.name = name;
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  group.name = 'Plasma of the fall';
  return {
    group, overlays: parts.map(([mesh]) => mesh),
    update({ craft, kit, v }) {
      heat.value = clamp(kit.heat, 0, 1);
      group.visible = heat.value > 0.004;
      if (!group.visible) return;
      flow.value = v * PLASMA.flow[0];
      slow.value = v * PLASMA.flow[1];
      for (const [mesh] of parts) {
        mesh.matrix.copy(craft);
        mesh.matrixWorldNeedsUpdate = true;
      }
    },
  };
}
