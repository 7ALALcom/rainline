import * as THREE from 'three';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../render/reflection.ts';
import { glslNumber as number, glslVector as vector } from '../world/mirage/glsl.ts';
import { BEHIND_GLSL, CLEAR_GLSL, drawFor, HOLDS_VEIL, HOLDS_WATER, type CraftUniforms } from './craft-light.ts';
import { TRAIL } from './craft-trail.ts';
import { SOURCE_COUNT, THROW, THROW_GLSL } from './spray-shape.ts';

export const SHEET = {
  run: { name: 'craft-sheets', grid: [34, 11], curve: 1.35, order: 2 },
  crown: { name: 'craft-crown', grid: [22, 44], layers: [[1, 1, 1], [0.66, 1.2, 0.55]], order: 2.05, step: [0.05, 0.03], across: 7.2, along: 1.35 },
  tile: [2.1, 4.6],
  second: { scale: [2.6, 1.8], shift: [0.37, 0.61], share: 0.36, spread: 1.6 },
  net: { scale: [0.86, 2.1], shift: [0.19, 0.43], finer: 2.7, share: [0.22, 0.6], spread: 1.44, slopes: 1.3, dark: 0.74 },
  strands: { spread: 1.5, order: 0.26, dark: 0.3 },
  wear: { from: -0.42, to: 1.16, curve: 0.72, rim: [0.4, 0.22, 0.6], root: 0.42, soft: [0.22, 0.12] },
  even: [0.012, 0.05],
  thick: { run: [1.3, 0.74], crown: [1.25, 0.34], curve: 0.62, streaks: { run: [0.86, 1.06], crown: [0.5, 1.1] } },
  folds: { lean: 0.7, shade: [0.2, 0.7], deep: 0.62, tint: [0.86, 0.96, 1.05], crown: 0.5 },
  tube: { round: 1.15, solid: 0.8, even: 0.3, edge: [0.42, 0.8], faces: [0.1, 0.5] },
  side: 0.16,
  leaves: 0.012,
  faces: [0.03, 0.2],
  lands: { high: [0.04, 0.3], crown: [0.02, 0.6], from: [0.1, 0.4] },
  tears: { high: [0.8, 2.1], more: 0.95 },
  haze: { run: 0.05, crown: 0.2, from: 0.14 },
  near: [0.55, 2.1],
  under: [0.02, 0.62, 0.42],
  crownWear: { from: -0.12, to: 1.38, curve: 0.95, rim: 0.42, ends: 0.55, faces: [0, 0.3], scale: [1.42, 1.1], soft: [0.2, 0.16] },
  crownBody: 0.78,
  crownSmear: { shutter: 0.012, most: 0.34, length: 0.3, share: 0.8 },
  light: { white: 0.66, even: 0.4, onto: 0.56, through: 0.3, dims: 0.72, ahead: [7, 0.95], under: 0.66 },
} as const;

const { run, crown, wear, thick, haze, second, net, folds, crownWear, crownSmear, tube, light } = SHEET, pair = (values: readonly number[]): string => values.map(number).join(', ');

const VERTEX = `${THROW_GLSL}
${CLEAR_GLSL}
${BEHIND_GLSL}
attribute vec4 aLayer;
varying vec4 vSheet;
varying vec4 vWear;
varying vec3 vPlace;
varying vec3 vNormal;
varying vec3 vBeside;
#ifdef BURST
uniform vec3 uEyeSpeed;
uniform float uTall;
varying vec4 vSeen;
varying vec3 vDrift;
vec3 crownAt(float side, float v, float u, out vec3 now){
  Strike made = crowned(side, v, u, vec4(0.0));
  vec3 away = made.speed;
  away.y *= aLayer.z;
  return flown(made.from, away, made.drag, max(uClock - crownBorn(u), 0.0), now);
}
#endif
void main(){
  float u = position.x, v = position.y, side = aLayer.x;
#ifdef BURST
  float age = max(uClock - crownBorn(u), 0.0), share = age / ${number(THROW.crown.lasts)};
  vec3 now, unused;
  vPlace = crownAt(side, v, u, now);
  vSeen = vec4((viewMatrix * vec4(vPlace, 1.0)).xyz, 0.5 * uTall * projectionMatrix[1][1]);
  vDrift = (viewMatrix * vec4(now - uEyeSpeed, 0.0)).xyz * ${number(crownSmear.shutter)};
  float nextV = v < 0.5 ? v + ${number(crown.step[1])} : v - ${number(crown.step[1])}, nextU = u < 0.5 ? u + ${number(crown.step[0])} : u - ${number(crown.step[0])};
  vBeside = (crownAt(side, nextV, u, unused) - vPlace) * (v < 0.5 ? 1.0 : -1.0);
  vNormal = cross(crownAt(side, v, nextU, unused) - vPlace, vBeside);
  vSheet = vec4(vec2(v * ${number(crown.across / SHEET.tile[0])} + aLayer.y * 0.37 + side * 0.21, u * ${number(crown.along / SHEET.tile[1])} * 2.0 + aLayer.y * 0.61), u, clamp(share, 0.0, 1.0));
  vWear = vec4(1.0, aLayer.w * ${number(SHEET.crownBody)} * smoothstep(0.0, 0.05, uClock - uBurst[uBody].w), max(1.0 - smoothstep(0.0, 0.2, v), smoothstep(0.78, 1.0, v)), 0.0);
#else
  int source = int(aLayer.y + 0.5);
  vec4 look = SOURCE_LOOK[source];
  float age = min(look.x * pow(max(u, 0.0), ${number(run.curve)}), max(uClock - trailAt(1, trailLast()).y, 0.0)), back = trailSince(uClock - age);
  Strike made = struck(source, side, v, back);
  vec3 now;
  vPlace = flown(made.from, made.speed, made.drag, age, now);
  vBeside = made.beside + made.fans * (1.0 - exp(-made.drag * age)) / made.drag;
  vNormal = cross(now - made.ahead, vBeside);
  vSheet = vec4(v * look.y / ${number(SHEET.tile[0])} + aLayer.z, made.metre / ${number(SHEET.tile[1])} + aLayer.z * 3.7, v, clamp(age / look.x, 0.0, 1.0));
  vWear = vec4(min(made.keep, 1.3), look.z * smoothstep(0.0, 0.2, made.keep) * smoothstep(SOURCE_BEGINS[source].x, SOURCE_BEGINS[source].y, age), 0.0, look.w);
#endif
  vBeside = length(vBeside) > 0.00001 ? normalize(vBeside) : vec3(1.0, 0.0, 0.0);
  vWear.y *= clearView(vPlace);
  vNormal = length(vNormal) > 0.00001 ? normalize(vNormal) : vec3(0.0, 1.0, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
#ifndef BURST
  if (SOURCE_LINE[source] >= 0) gl_Position = behindHull(gl_Position, vPlace, 1.0);
#endif
}`;

const FRAGMENT = `uniform sampler2D tSpray;
uniform sampler2D tFoam;
${THROW_GLSL}
varying vec4 vSheet;
varying vec4 vWear;
varying vec3 vPlace;
varying vec3 vNormal;
varying vec3 vBeside;
#ifdef BURST
varying vec4 vSeen;
varying vec3 vDrift;
#endif
vec3 curtainLit(vec3 normal, vec3 view, float thick, float open){
  float lit = dot(normal, SUN_WAY), ahead = pow(max(dot(-view, SUN_WAY), 0.0), ${number(light.ahead[0])});
  float sunny = ${number(light.even)} + max(lit, 0.0) * ${number(light.onto)} + max(-lit, 0.0) * ${number(light.through)} * (1.0 - ${number(light.dims)} * thick) + ahead * ${number(light.ahead[1])} * (1.0 - 0.7 * thick);
  return ${number(light.white)} * open * (skyTone() * mix(${number(light.under)}, 1.0, normal.y * 0.5 + 0.5) + sunTone() * sunny);
}
void main(){
  vec3 toEye = cameraPosition - vPlace;
  float away = length(toEye), grown = vSheet.w, shown = vWear.y * smoothstep(${pair(SHEET.near)}, away);
  if (shown < 0.004) discard;
  vec3 view = toEye / max(away, 0.001);
  float faces = abs(dot(normalize(vNormal), view));
#ifdef BURST
  vec2 cloth = vSheet.xy * ${vector(crownWear.scale)}, softs = ${vector(crownWear.soft)};
  shown *= smoothstep(${pair(crownWear.faces)}, faces);
  shown *= smoothstep(${pair(SHEET.lands.crown)}, vPlace.y - SEA);
  float deepness = max(-vSeen.z, 0.5);
  vec2 right = dFdx(cloth), down = dFdy(cloth), passes = (vDrift.xy + vSeen.xy * vDrift.z / deepness) * vSeen.w / deepness, smear = right * passes.x + down * passes.y;
  smear *= min(1.0, ${number(crownSmear.most)} / max(length(smear), 0.0001));
  vec2 half2 = smear * 0.5, wide = right + (dot(right, smear) < 0.0 ? -half2 : half2), tall = down + (dot(down, smear) < 0.0 ? -half2 : half2);
  vec3 one = textureGrad(tSpray, cloth, wide, tall).rgb, two = textureGrad(tSpray, cloth * ${vector(second.scale)} + ${vector(second.shift)}, wide * ${vector(second.scale)}, tall * ${vector(second.scale)}).rgb;
  float blurred = length(smear * vec2(1.0, ${number(crownSmear.length)})) * ${number(crownSmear.share)}, dark = ${number(SHEET.strands.dark)}, strands = clamp((mix(one.g, two.g, 0.5) - 0.5) * ${number(SHEET.strands.spread)} + 0.5, 0.0, 1.0);
  float order = clamp((mix(mix(one.r, two.r, ${number(second.share)}), strands, ${number(SHEET.strands.order)}) - 0.5) * ${number(second.spread)} + 0.5, 0.0, 1.0);
  vec2 bumps = vec2(0.0), dense = ${vector(thick.crown)}, streaks = ${vector(thick.streaks.crown)};
  float haze = ${number(haze.crown)};
#else
  vec2 cloth = vSheet.xy, softs = ${vector(wear.soft)};
  shown *= mix(smoothstep(${pair(SHEET.faces)}, faces), smoothstep(${pair(tube.faces)}, faces), step(0.01, vWear.w));
  vec2 torn2 = cloth * ${vector(net.scale)};
  vec3 one = texture2D(tFoam, torn2 + ${vector(net.shift)}).rgb, two = texture2D(tFoam, torn2 * ${number(net.finer)} + ${vector(second.shift)}).rgb;
  vec2 bumps = (one.gb + two.gb - 1.0) * ${number(net.slopes)}, dense = ${vector(thick.run)}, streaks = ${vector(thick.streaks.run)};
  float haze = ${number(haze.run)}, blurred = 0.0, dark = ${number(net.dark)}, strands = two.r, order = clamp((mix(one.r, two.r, mix(${pair(net.share)}, grown)) - 0.5) * ${number(net.spread)} + 0.5, 0.0, 1.0);
  one.b = one.r;
#endif
  float footprint = max(sqrt(length(dFdx(cloth)) * length(dFdy(cloth))), blurred);
#ifdef BURST
  float rim = 1.0 - smoothstep(0.0, 0.3, vSheet.z), cut = mix(${number(crownWear.from)}, ${number(crownWear.to)}, pow(max(grown, 0.0), ${number(crownWear.curve)})) + rim * ${number(crownWear.rim)} + vWear.z * ${number(crownWear.ends)};
#else
  float rim = 1.0 - smoothstep(0.0, ${number(wear.rim[0])}, vSheet.z), root = smoothstep(0.62, 1.0, vSheet.z) * smoothstep(0.0, ${number(SHEET.leaves)}, grown), around = vWear.w * smoothstep(0.35, 1.0, abs(vSheet.z * 2.0 - 1.0));
  shown *= mix(smoothstep(0.0, ${number(SHEET.side)}, vSheet.z) * (1.0 - smoothstep(${number(1 - SHEET.side * 2)}, 1.0, vSheet.z) * smoothstep(0.0, ${number(SHEET.leaves)}, grown)), 1.0, vWear.w);
  shown *= mix(1.0, smoothstep(${pair(SHEET.lands.high)}, vPlace.y - SEA), smoothstep(${pair(SHEET.lands.from)}, grown));
  float cut = mix(${number(wear.from)}, ${number(wear.to)}, pow(max(grown, 0.0), ${number(wear.curve)})) + (rim * (${number(wear.rim[1])} + ${number(wear.rim[2])} * grown) + root * ${number(wear.root)}) * (1.0 - vWear.w) + around * mix(${pair(tube.edge)}, grown) + (1.0 - min(vWear.x, 1.0)) * 0.5 + smoothstep(${pair(SHEET.tears.high)}, vPlace.y - SEA) * ${number(SHEET.tears.more)};
#endif
  float soft = mix(softs.x, softs.y, grown), film = mix(smoothstep(cut - soft, cut + soft, order), clamp(1.0 - cut, 0.0, 1.0), smoothstep(${pair(SHEET.even)}, footprint));
  float body = clamp(mix(dense.x, dense.y, pow(max(grown, 0.0), ${number(thick.curve)})) * mix(streaks.x, streaks.y, strands), 0.0, 1.0);
  body = max(body, vWear.w * ${number(tube.solid)} * (1.0 - grown * 0.6));
  float mist = haze * (1.0 - smoothstep(0.5, 1.0, grown)) * smoothstep(0.0, ${number(haze.from)}, grown) * mix(1.0 - rim, 1.0, vWear.w) * (1.0 - vWear.z) * mix(0.5, 1.0, one.b), alpha = max(film * body, mist) * shown;
  if (alpha < 0.004) discard;
  vec3 normal = normalize(vNormal);
  normal = dot(normal, view) < 0.0 ? -normal : normal;
  normal = normalize(normal + vBeside * ((strands - 0.5) * ${number(folds.lean)} + bumps.x + vWear.w * (vSheet.z * 2.0 - 1.0) * ${number(tube.round)}) + vec3(0.0, bumps.y, 0.0));
  float deep = mix(${number(SHEET.under[2])}, 1.0, smoothstep(${number(SHEET.under[0])}, ${number(SHEET.under[1])}, vPlace.y - SEA)), shade = smoothstep(${pair(folds.shade)}, one.b);
#ifdef BURST
  shade = mix(1.0, shade, ${number(folds.crown)});
#endif
  shade = mix(shade, 1.0, vWear.w * ${number(tube.even)});
  vec3 colour = curtainLit(normal, view, body * film, mix(dark, 1.0, strands)) * deep * mix(${number(folds.deep)} * ${vector(folds.tint)}, vec3(1.0), shade);
  gl_FragColor = vec4(throughAir(colour, away) * alpha, alpha);
}`;

export function sheetGeometry([columns, rows]: readonly [number, number], layers: readonly (readonly number[])[]): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry(), places = new Float32Array((columns + 1) * (rows + 1) * 3), faces: number[] = [];
  for (let row = 0; row <= rows; row++) for (let column = 0; column <= columns; column++) {
    const corner = row * (columns + 1) + column;
    places[corner * 3] = column / columns;
    places[corner * 3 + 1] = row / rows;
    if (row === rows || column === columns) continue;
    const over = corner + columns + 1;
    faces.push(corner, corner + 1, over, corner + 1, over + 1, over);
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(places, 3));
  geometry.setAttribute('aLayer', new THREE.InstancedBufferAttribute(Float32Array.from(layers.flat()), 4));
  geometry.setIndex(faces);
  geometry.instanceCount = layers.length;
  return geometry;
}

const SIDES = [-1, 1] as const;

export const runLayers = (): number[][] => Array.from({ length: SOURCE_COUNT }, (_, source) => SIDES.map((side) => [side, source, source * 0.271 + (side > 0 ? 0.13 : 0.58), 0])).flat();
export const crownLayers = (): number[][] => crown.layers.flatMap(([tall, , opacity], layer) => SIDES.map((side) => [side, layer * 2 + (side > 0 ? 1 : 0), tall, opacity]));

export interface Sheets {
  readonly running: readonly THREE.Mesh[];
  readonly crowns: readonly THREE.Mesh[];
}

export function buildSheets(uniforms: CraftUniforms): Sheets {
  const make = (name: string, geometry: THREE.InstancedBufferGeometry, order: number, defines: Readonly<Record<string, number>>, holds: typeof HOLDS_VEIL | typeof HOLDS_WATER): THREE.Mesh[] => {
    const own = { value: 0 }, material = new THREE.ShaderMaterial({ name, uniforms: { ...uniforms, uOwn: own }, vertexShader: VERTEX, fragmentShader: FRAGMENT, defines: { ...defines }, fog: true, side: THREE.DoubleSide, ...holds });
    return Array.from({ length: TRAIL.bodies }, (_, body) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = `${name}-${body}`;
      mesh.renderOrder = order;
      mesh.layers.set(UNREFLECTED_LAYER);
      mesh.layers.enable(WATER_LAYER);
      drawFor(mesh, material, uniforms, body, own);
      return mesh;
    });
  };
  return { running: make(run.name, sheetGeometry(run.grid, runLayers()), run.order, {}, HOLDS_WATER), crowns: make(crown.name, sheetGeometry(crown.grid, crownLayers()), crown.order, { BURST: 1 }, HOLDS_VEIL) };
}

export const SHEET_SHADERS = { vertex: VERTEX, fragment: FRAGMENT } as const;
