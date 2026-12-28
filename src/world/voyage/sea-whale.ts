import * as THREE from 'three';
import { lerp, smoothstep } from '../../../sim/math.ts';
import { smoothAt, type Keys } from '../../../sim/mirage/voyage.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { basisAt, freshBasis, type RealmTools } from './realm.ts';
import { buildBreath } from './sea-drift.ts';
import { paced, type Pacer } from './sea-grid.ts';
import { underWater, type Sea } from './sea-water.ts';

const TOP: Keys = [[0, 0.004], [0.02, 0.014], [0.06, 0.024], [0.12, 0.037], [0.19, 0.056], [0.26, 0.074], [0.36, 0.088], [0.46, 0.087], [0.56, 0.077], [0.64, 0.068], [0.72, 0.051], [0.8, 0.037], [0.88, 0.027], [0.95, 0.019], [1, 0.007]];
const LOW: Keys = [[0, 0.008], [0.015, 0.03], [0.05, 0.056], [0.1, 0.078], [0.18, 0.1], [0.27, 0.113], [0.36, 0.111], [0.46, 0.098], [0.56, 0.078], [0.66, 0.057], [0.76, 0.041], [0.86, 0.029], [0.95, 0.018], [1, 0.006]];
const WIDE: Keys = [[0, 0.01], [0.012, 0.034], [0.04, 0.056], [0.09, 0.072], [0.17, 0.085], [0.26, 0.097], [0.35, 0.103], [0.45, 0.098], [0.55, 0.081], [0.65, 0.058], [0.75, 0.036], [0.85, 0.0205], [0.93, 0.0145], [1, 0.011]];
const FLIPPER: Keys = [[0, 0.046], [0.1, 0.06], [0.3, 0.063], [0.55, 0.056], [0.78, 0.043], [0.92, 0.027], [1, 0.005]];
const FLUKE_LEAD: Keys = [[0, 0.448], [0.12, 0.456], [0.4, 0.478], [0.72, 0.511], [0.92, 0.541], [1, 0.557]];
const FLUKE_TAIL: Keys = [[0, 0.503], [0.05, 0.512], [0.22, 0.53], [0.5, 0.545], [0.75, 0.549], [0.92, 0.554], [1, 0.56]];

export const WHALE = {
  long: 15.4,
  calf: 0.42,
  stations: 104, around: 50, lightStations: 70, lightAround: 36,
  section: 2.2,
  jaw: { ends: [0.17, 0.26], upper: 0.79, mouth: [1.56, 1.92], bends: [0.14, 0.235] },
  flipper: { at: [0.079, -0.052, 0.188], long: 0.315, way: [0.83, -0.41, -0.36], bend: 0.075, thick: 0.17, knobs: 10, knob: 0.0062, steps: 34, round: 16 },
  fluke: { half: 0.168, thick: 0.0125, steps: 26, round: 12, droop: 0.012, teeth: 0.0032 },
  fin: { at: 0.655, high: 0.026, long: 0.078, steps: 9, round: 10 },
  bumps: { rows: [[0.03, 0.2, 0, 11], [0.05, 0.185, 0.75, 8], [0.05, 0.185, -0.75, 8], [0.012, 0.13, 1.86, 9], [0.012, 0.13, -1.86, 9]], size: 0.0042 },
  beat: { period: 5.2, high: 0.068, from: 0.28, to: 1.05, lag: 2.5, wing: 0.05, bank: 0.2, bend: 1.3, drift: 0.8, hinge: 0.96, flex: 0.75 },
  way: {
    from: 268,
    along: [[268, 92], [300, 62], [325, 36], [342, 17.5], [355, 11.2], [370, 8.8], [406, 8.8], [420, 9.8], [434, 7.5], [448, -3], [462, -26]] as Keys,
    across: [[268, 34], [300, 24], [325, 16.5], [342, 11], [355, 7.4], [370, 3.9], [388, 0.6], [406, -3], [420, -7.6], [434, -14], [448, -21], [462, -28]] as Keys,
    high: [[268, 15], [300, 12], [325, 9], [342, 6.8], [355, 5.6], [370, 5.05], [390, 5.05], [406, 5.6], [420, 8], [434, 13], [448, 19.5], [462, 27]] as Keys,
    turn: [[268, 0.98], [345, 1.1], [378, 1.16], [406, 1.14], [434, 0.98], [462, 0.8]] as Keys,
    climb: [[268, -0.05], [345, -0.09], [380, -0.02], [406, 0.1], [434, 0.36], [462, 0.5]] as Keys,
    roll: [[268, 0.1], [345, 0.2], [380, 0.12], [406, -0.08], [434, -0.36], [462, -0.4]] as Keys,
    level: [[268, 1], [405, 1], [452, 0.4]] as Keys,
  },
  young: {
    across: [[268, 0.8], [333, 0.35], [373, -0.65], [406, -0.4], [462, 1.1]] as Keys,
    high: [[268, 6.1], [337, 5.35], [374, 5.55], [402, 4.95], [425, 5.45], [462, 6.5]] as Keys,
    along: [[268, -5.3], [330, -4.4], [353, -4.1], [391, -1.75], [415, -2.1], [462, -4.3]] as Keys,
    bank: [[268, -0.12], [336, 0.17], [369, -0.32], [398, -0.08], [427, 0.27], [462, -0.13]] as Keys,
    yaw: [[268, 0.02], [332, 0.14], [363, -0.15], [389, 0.1], [418, -0.06], [462, 0.2]] as Keys,
    pitch: [[268, -0.12], [333, -0.03], [361, 0.16], [392, -0.14], [416, -0.18], [444, 0.15], [462, 0.06]] as Keys,
    tempo: 1.64, beat: 3.3, glide: 0.26,
  },
  net: [0.06, 0.066, 0.064],
  shown: [268, 461], girth: 0.82,
  paint: { dark: [0.033, 0.039, 0.047], grey: [0.085, 0.095, 0.105], pale: [0.42, 0.425, 0.4], groove: [0.2, 0.2, 0.19], grooves: 11, end: 0.56, ripples: 0.26 },
} as const;

const KIND = { body: 0, flipper: 1, fluke: 2, fin: 3 } as const;

interface Skin {
  readonly places: number[];
  readonly notes: number[];
  readonly index: number[];
}

type Put = (row: number, column: number) => { readonly at: readonly [number, number, number]; readonly note: readonly [number, number, number, number] };

function* sheet(skin: Skin, rows: number, columns: number, put: Put, turned = false): Generator<void, void> {
  const first = skin.places.length / 3, wide = columns + 1;
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      const { at, note } = put(row, column), slot = first + row * wide + column;
      skin.places.push(...at);
      skin.notes.push(...note);
      if (row === rows || column === columns) continue;
      if (turned) skin.index.push(slot, slot + wide, slot + 1, slot + 1, slot + wide, slot + wide + 1);
      else skin.index.push(slot, slot + 1, slot + wide, slot + 1, slot + wide + 1, slot + wide);
    }
    yield;
  }
}

const rounded = (value: number, power: number): number => Math.sign(value) * Math.abs(value) ** (2 / power);

export function hullAt(s: number, turn: number): readonly [number, number, number] {
  const c = Math.cos(turn), d = Math.sin(turn), { jaw, section } = WHALE, head = 1 - smoothstep(jaw.ends[0], jaw.ends[1], s), upper = smoothstep(-0.03, 0.1, c), narrow = lerp(1, jaw.upper, head * upper), power = section + head * upper * 1.2;
  const x = smoothAt(WIDE, s) * rounded(d, power) * narrow, high = (c > 0 ? smoothAt(TOP, s) : smoothAt(LOW, s)) * rounded(c, power), keel = Math.exp(-((x / 0.012) ** 2)) * upper;
  const ridge = keel * (0.006 * head * smoothstep(0.015, 0.06, s) + 0.011 * Math.exp(-(((s - 0.205) / 0.022) ** 2)) + 0.013 * Math.exp(-(((s - 0.63) / 0.05) ** 2)) + 0.004 * smoothstep(0.7, 0.76, s) * (1 - smoothstep(0.9, 0.98, s)));
  return [x, high + ridge, 0.5 - s];
}

const wing = new THREE.Vector3(), chord = new THREE.Vector3(), lift = new THREE.Vector3(), root = new THREE.Vector3();

function blade(skin: Skin, side: 1 | -1): Generator<void, void> {
  const { at, long, way, bend, thick, knobs, knob, steps, round } = WHALE.flipper;
  return sheet(skin, steps, round, (row, column) => {
    const t = (row / steps) ** 0.92, turn = column / round * Math.PI * 2, wide = smoothAt(FLIPPER, t), lead = Math.cos(turn), bump = lead > 0 ? knob * Math.abs(Math.sin(Math.PI * knobs * t)) ** 0.8 * smoothstep(0.1, 0.2, t) * (1 - t * 0.6) * lead : -0.0016 * Math.sin(t * 41) * lead;
    wing.set(way[0] * side, way[1], way[2]).normalize();
    chord.set(0, 0, 1).addScaledVector(wing, -wing.z).normalize();
    lift.crossVectors(chord, wing).multiplyScalar(side).normalize();
    root.set(at[0] * side, at[1], at[2]).addScaledVector(wing, long * t - 0.02).addScaledVector(chord, -bend * t * t + wide * 0.12 + lead * wide * 0.5 + bump).addScaledVector(lift, -0.03 * t * t + Math.sin(turn) * wide * thick * (0.72 + 0.32 * lead) * (1 - 0.35 * t));
    return { at: [root.x, root.y, root.z], note: [0.5 - at[2], t, KIND.flipper, Math.sin(turn)] };
  }, side < 0);
}

function lobe(skin: Skin, side: 1 | -1): Generator<void, void> {
  const { half, thick, steps, round, droop, teeth } = WHALE.fluke;
  return sheet(skin, steps, round, (row, column) => {
    const t = (row / steps) ** 0.95, turn = column / round * Math.PI * 2, lead = smoothAt(FLUKE_LEAD, t), tail = smoothAt(FLUKE_TAIL, t) + teeth * (0.6 * Math.sin(t * 47) + 0.5 * Math.sin(t * 83 + 1.3)) * smoothstep(0.06, 0.2, t) * (1 - t * 0.5), middle = (lead + tail) / 2, reach = (tail - lead) / 2;
    return { at: [side * half * t, -droop * t * t + Math.sin(turn) * thick * (1 - 0.82 * t) * (0.7 + 0.35 * Math.cos(turn)), -(middle - Math.cos(turn) * reach)], note: [middle + 0.5, t, KIND.fluke, Math.sin(turn)] };
  }, side < 0);
}

export function* whaleGeometry(light = false): Generator<void, THREE.BufferGeometry> {
  const skin: Skin = { places: [], notes: [], index: [] }, stations = light ? WHALE.lightStations : WHALE.stations, around = light ? WHALE.lightAround : WHALE.around, { fin, bumps } = WHALE;
  yield* sheet(skin, stations, around, (row, column) => {
    const s = (row / stations) ** 1.22, turn = column / around * Math.PI * 2;
    return { at: hullAt(s, turn), note: [s, turn, KIND.body, Math.cos(turn)] };
  });
  yield* blade(skin, 1);
  yield* blade(skin, -1);
  yield* lobe(skin, 1);
  yield* lobe(skin, -1);
  yield* sheet(skin, fin.steps, fin.round, (row, column) => {
    const t = row / fin.steps, turn = column / fin.round * Math.PI * 2, wide = fin.long * (0.08 + 0.92 * (1 - t) ** 0.85) / 2, z = 0.5 - fin.at - 0.036 * t ** 1.4 + Math.cos(turn) * wide;
    return { at: [Math.sin(turn) * wide * 0.17, smoothAt(TOP, fin.at) + 0.006 + fin.high * t, z], note: [0.5 - z, t, KIND.fin, 1] };
  });
  const bump = new THREE.IcosahedronGeometry(bumps.size, 0), at = bump.getAttribute('position');
  for (const [from, to, turn, count] of bumps.rows) for (let i = 0; i < count; i++) {
    const s = lerp(from, to, (i + 0.5) / count), [x, y, z] = hullAt(s, turn + 0.12 * Math.sin(i * 2.4)), first = skin.places.length / 3;
    for (let k = 0; k < at.count; k++) {
      skin.places.push(x + at.getX(k), y + at.getY(k) * 0.8, z + at.getZ(k));
      skin.notes.push(s, turn, KIND.body, Math.cos(turn));
      skin.index.push(first + k);
    }
  }
  bump.dispose();
  yield;
  const geometry = new THREE.BufferGeometry(), count = skin.places.length / 3;
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(skin.places), 3));
  geometry.setAttribute('aSkin', new THREE.BufferAttribute(new Float32Array(skin.notes), 4));
  yield;
  geometry.setIndex(new THREE.BufferAttribute(count > 65535 ? new Uint32Array(skin.index) : new Uint16Array(skin.index), 1));
  yield;
  geometry.computeVertexNormals();
  yield;
  sealSeams(geometry, stations, around);
  geometry.computeBoundingSphere();
  return geometry;
}

function sealSeams(geometry: THREE.BufferGeometry, rows: number, columns: number): void {
  const normal = geometry.getAttribute('normal'), a = new THREE.Vector3(), b = new THREE.Vector3(), wide = columns + 1;
  for (let row = 0; row <= rows; row++) {
    const from = row * wide, to = from + columns;
    a.fromBufferAttribute(normal, from).add(b.fromBufferAttribute(normal, to)).normalize();
    normal.setXYZ(from, a.x, a.y, a.z);
    normal.setXYZ(to, a.x, a.y, a.z);
  }
}

const { beat, paint, jaw } = WHALE;
const PARS = `attribute vec4 aSkin; attribute vec2 aPhase; varying vec4 vSkin;`;
const VERTEX = `
  vSkin = aSkin;
  float stroke = uVoyageTime * ${number(Math.PI * 2 / beat.period)} * aPhase.y + aPhase.x;
  float swim = stroke + (aPhase.y - 1.0) * ${number(WHALE.young.glide)} * sin(stroke * 0.5), along = 0.5 - transformed.z, tail = smoothstep(${number(beat.from)}, ${number(beat.to)}, along), sway = swim - along * ${number(beat.lag)};
  float rise = ${number(beat.high)} * tail * tail * sin(sway), slope = -${number(beat.high)} * (tail * tail * cos(sway) * ${number(beat.lag)} - 2.0 * tail * sin(sway) * ${number(beat.bend)});
  transformed.y += rise + ${number(beat.wing)} * step(0.5, aSkin.z) * step(aSkin.z, 1.5) * aSkin.y * aSkin.y * sin(swim * 0.5 + 0.8);
  transformed.z += slope * position.y * ${number(beat.drift)};
  if (aSkin.z > 1.5 && aSkin.z < 2.5) transformed.y += (along - ${number(beat.hinge)}) * ${number(beat.flex)} * cos(sway - 0.6);
  vec3 bent = normalize(vec3(objectNormal.x, objectNormal.y, objectNormal.z + slope * objectNormal.y));
  #ifdef USE_INSTANCING
    bent = mat3(instanceMatrix) * bent;
  #endif
  vNormal = normalize(normalMatrix * bent);`;

const FRAGMENT_PARS = `varying vec4 vSkin;
uniform sampler2D tCups;
float whaleHigh = 0.0, whaleRough = 0.62;
vec3 swollen(vec3 facing, vec3 place, float high){
  vec3 across = dFdx(place), upward = dFdy(place), one = cross(upward, facing), other = cross(facing, across);
  float area = dot(across, one);
  vec3 lean = sign(area) * (dFdx(high) * one + dFdy(high) * other);
  return normalize(abs(area) * facing - lean + facing * 0.0000001);
}
vec3 whaleSkin(){
  seaCap = ${number(paint.ripples)};
  float s = vSkin.x, turn = vSkin.y > 3.14159265 ? 6.2831853 - vSkin.y : vSkin.y, side = sign(3.14159265 - vSkin.y);
  bool isBody = vSkin.z < 0.5, isFlipper = vSkin.z > 0.5 && vSkin.z < 1.5, isFluke = vSkin.z > 1.5 && vSkin.z < 2.5;
  vec2 at = isBody ? vec2(s * 2.3, side * turn * 0.34 + 0.5) : vec2(vSkin.y * 0.9 + vSkin.z * 0.31, vSkin.w * 0.12 + s * 2.0 + vSkin.z * 0.17);
  vec3 broad = mottle(at), fine = mottle(at * 4.7 + 0.31), dust = mottle(at * 13.0);
  vec3 dark = mix(${vector(paint.dark)}, ${vector(paint.grey)}, smoothstep(0.45, 0.95, broad.g * 0.55 + fine.g * 0.45)) * mix(0.75, 1.25, dust.b), pale = ${vector(paint.pale)} * mix(0.72, 1.1, fine.b) * mix(0.85, 1.05, dust.b), colour = dark;
  float scratch = smoothstep(0.72, 0.92, texture2D(tCaustics, at * vec2(1.7, 3.4)).g) * smoothstep(0.35, 0.75, fine.r);
  if (isBody) {
    float belly = smoothstep(-0.16, 0.2, turn - 2.02 + (broad.g - 0.5) * 1.1 + (fine.g - 0.5) * 0.35 - 0.42 * smoothstep(0.5, 0.72, s) + 0.1 * (1.0 - smoothstep(0.02, 0.2, s)));
    colour = mix(dark, pale, belly * 0.86);
    float pleats = smoothstep(1.78, 1.94, turn) * (1.0 - smoothstep(${number(paint.end - 0.1)}, ${number(paint.end)}, s + 0.13 * (1.0 - smoothstep(2.0, 2.9, turn)) + (fine.r - 0.5) * 0.05)), lane = (3.14159265 - turn) * ${number(Number((paint.grooves / 1.25).toFixed(3)))} + 0.5, away = abs(fract(lane) - 0.5) * 2.0, wideLane = clamp(fwidth(lane) * 1.6, 0.0, 1.0);
    float cut = smoothstep(0.62, 0.96, away) * pleats * (1.0 - wideLane);
    colour = mix(colour, colour * ${vector(paint.groove)}, cut * 0.9);
    whaleHigh = -0.055 * cut + 0.03 * (1.0 - away * away) * pleats * (1.0 - wideLane);
    float mouth = mix(${jaw.mouth.map(number).join(', ')}, smoothstep(${jaw.bends.map(number).join(', ')}, s)), lip = (1.0 - smoothstep(0.012, 0.05, abs(turn - mouth))) * (1.0 - smoothstep(0.225, 0.25, s)) * smoothstep(0.0, 0.02, s);
    colour *= 1.0 - 0.85 * lip;
    float eye = length(vec2((s - 0.243) * 3.6, (turn - 2.08) * 0.34));
    colour = mix(colour, vec3(0.012, 0.011, 0.012), 1.0 - smoothstep(0.012, 0.017, eye));
    whaleHigh += 0.03 * (1.0 - smoothstep(0.014, 0.034, eye));
    whaleRough = mix(whaleRough, 0.12, 1.0 - smoothstep(0.012, 0.016, eye));
  } else if (isFlipper) {
    colour = mix(pale * 1.08, dark, smoothstep(0.5, 0.78, broad.g * 0.6 + fine.g * 0.4 + 0.2 * smoothstep(-0.2, 0.7, vSkin.w) - 0.24 * smoothstep(0.1, 0.5, vSkin.y)));
  } else if (isFluke) {
    float rim = smoothstep(0.72, 0.95, vSkin.y) + 0.5 * smoothstep(0.5, 0.9, fine.g);
    colour = mix(dark, pale, (1.0 - smoothstep(-0.25, 0.05, vSkin.w)) * (1.0 - min(rim, 1.0)) * 0.9);
  }
  colour = mix(colour, ${vector(paint.pale)} * 0.62, scratch * 0.4);
  float crusty = smoothstep(0.62, 0.74, fine.g) * max(isBody ? (1.0 - smoothstep(0.03, 0.09, s)) * smoothstep(1.5, 2.2, turn) : 0.0, isBody ? 0.0 : smoothstep(0.55, 0.95, vSkin.y) * 0.8);
  vec4 shell = texture2D(tCups, at * vec2(9.0, 7.0));
  colour = mix(colour, vec3(0.46, 0.43, 0.36) * (0.4 + shell.b), crusty * 0.85);
  whaleHigh += 0.02 * shell.b * crusty;
  return colour;
}`;

const LAST = `
  gl_FragColor.rgb += directLight.color * (diffuseColor.rgb * 0.05 * max(0.0, dot(-normal, directLight.direction)) + ${vector(WHALE.net)} * max(0.0, dot(normal, directLight.direction)) * max(0.0, dot(normal, viewMatrix[1].xyz)) * max(causticNet(vVoyage, distance(vVoyage, cameraPosition)) - 0.75, 0.0));
  gl_FragColor.a = 0.04;`;

export interface Whales {
  readonly mesh: THREE.InstancedMesh;
  readonly breath: THREE.Mesh;
  update(v: number): void;
}

export function whalePose(path: RealmTools['path'], v: number, young: boolean, into: THREE.Matrix4): THREE.Matrix4 {
  const { way, young: child, long, calf } = WHALE, basis = basisAt(path, v, 'down', pose.basis), turn = smoothAt(way.turn, v), climb = smoothAt(way.climb, v), share = smoothAt(way.level, v);
  pose.up.copy(basis.up).lerp(UPRIGHT, share).normalize();
  pose.flat.copy(basis.forward).addScaledVector(pose.up, -basis.forward.dot(pose.up)).normalize();
  pose.side.crossVectors(pose.up, pose.flat).normalize();
  pose.at.copy(basis.point).addScaledVector(basis.forward, smoothAt(way.along, v)).addScaledVector(basis.left, smoothAt(way.across, v)).addScaledVector(basis.up, smoothAt(way.high, v));
  pose.ahead.copy(pose.flat).multiplyScalar(Math.cos(turn)).addScaledVector(pose.side, -Math.sin(turn)).multiplyScalar(Math.cos(climb)).addScaledVector(pose.up, Math.sin(climb));
  if (young) {
    pose.side.crossVectors(pose.up, pose.ahead).normalize();
    pose.lift.crossVectors(pose.ahead, pose.side);
    pose.at.addScaledVector(pose.side, smoothAt(child.across, v)).addScaledVector(pose.lift, smoothAt(child.high, v)).addScaledVector(pose.ahead, smoothAt(child.along, v));
    pose.ahead.applyAxisAngle(pose.side, -smoothAt(child.pitch, v)).applyAxisAngle(pose.up, smoothAt(child.yaw, v));
  }
  pose.side.crossVectors(pose.up, pose.ahead).normalize();
  pose.up.crossVectors(pose.ahead, pose.side).applyAxisAngle(pose.ahead, smoothAt(way.roll, v) + (young ? smoothAt(child.bank, v) : 0));
  pose.side.crossVectors(pose.up, pose.ahead);
  const size = long * (young ? calf : 1);
  return into.makeBasis(pose.side, pose.up, pose.ahead).scale(pose.scale.set(size, size, size)).setPosition(pose.at);
}

const UPRIGHT = new THREE.Vector3(0, 1, 0);
const pose = { basis: freshBasis(), up: new THREE.Vector3(), flat: new THREE.Vector3(), ahead: new THREE.Vector3(), side: new THREE.Vector3(), lift: new THREE.Vector3(), at: new THREE.Vector3(), scale: new THREE.Vector3() };

export function* buildWhales({ path }: Pick<RealmTools, 'path'>, sea: Sea, cups: THREE.Texture, pacer: Pacer): Generator<void, Whales> {
  const geometry = yield* paced(whaleGeometry(sea.light), pacer), matrix = new THREE.Matrix4(), mother = new THREE.Matrix4(), breath = buildBreath(sea, mother);
  geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(new Float32Array([0.6, 1, WHALE.young.beat, WHALE.young.tempo]), 2));
  const mesh = new THREE.InstancedMesh(geometry, underWater(new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0 }), sea, {
    key: 'whale', vertexPars: PARS, vertex: VERTEX, fragmentPars: FRAGMENT_PARS, uniforms: { tCups: { value: cups } }, colour: 'diffuseColor.rgb = whaleSkin();',
    normal: 'normal = normalize((viewMatrix * vec4(swollen(normalize((vec4(normal, 0.0) * viewMatrix).xyz), vVoyage, whaleHigh), 0.0)).xyz);',
    rough: 'roughnessFactor = whaleRough;', last: LAST,
  }), 2);
  const room = mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), WHALE.long * WHALE.girth);
  mesh.name = 'Humpback whale and her calf';
  const update = (v: number): void => {
    mesh.visible = breath.visible = v > WHALE.shown[0] && v < WHALE.shown[1];
    if (!mesh.visible) return;
    mesh.setMatrixAt(0, whalePose(path, v, false, mother));
    room.center.setFromMatrixPosition(mother);
    mesh.setMatrixAt(1, whalePose(path, v, true, matrix));
    mesh.instanceMatrix.needsUpdate = true;
  };
  update(WHALE.shown[0] + 1);
  return { mesh, breath, update };
}
