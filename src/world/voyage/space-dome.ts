import * as THREE from 'three';
import { clamp, smoothstep } from '../../../sim/math.ts';
import { linearAt, smoothAt, type Keys } from '../../../sim/mirage/voyage.ts';
import { curtainSteps } from '../../render/quality/aurora-steps.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { SKY_SHOT } from '../mirage/sky-shot.ts';
import { mirrored, type RealmTools, type RealmView } from './realm.ts';
import { AIR, AIR_GLSL, airTable } from './space-air.ts';
import { AURORA, AURORA_GLSL } from './space-aurora.ts';
import { DECK_GLSL, DECK_LOOK, decksShown } from './space-decks.ts';
import { EARTH, EARTH_GLSL, STORMS } from './space-earth.ts';
import { buildLens, LENS_GLSL } from './space-horizon.ts';
import { PLANET, type SpaceState } from './space-plan.ts';

export const DOME = {
  folder: 'voyage/space',
  power: [[2560, 5], [2760, 4.6], [2960, 3.2], [3400, 2.9], [3560, 2.15], [3640, 1.9], [3760, 1.42], [4040, 1.4], [4120, 0.78], [4330, 0.78], [4430, 2]],
  dusk: [[2735, 1], [2885, 0], [4290, 0], [4430, 0.82]],
  duskBright: 0.68,
  milky: [[2790, 0], [3010, 1], [3390, 1], [3520, 0.22], [3900, 0.12], [4040, 0]],
  milkyBright: 0.45,
  milkyFrame: [0.52, -1.1, 0.4],
  sun: { size: 0.52, soft: 0.06, bright: 42 },
  moon: { size: 5.35, bright: 0.97, at: [-0.51, 0.55, -0.665], shows: [[3180, 0], [3300, 1], [3960, 1], [4040, 0]] },
  storm: { every: 212, apart: 0.61, rise: 11, lasts: 62, again: 20 },
  airglow: { at: 88, wide: 17, colour: [0.2, 0.54, 0.38], bright: 0.038 },
  azure: 0.42,
  cream: { lifts: 0.5, until: [0.2, 0.62] },
  salmon: { from: [0.06, 0.34], keeps: 0.68 },
  dawn: { shows: [[3330, 0], [3388, 1], [3425, 1], [3500, 0]], tall: [7, 15, 26], red: [1.5, 0.27, 0.05], orange: [1.7, 0.68, 0.2], pale: [1.1, 0.92, 0.66], near: [0.86, 0.997], bright: 0.62 },
  grain: 0.0035,
} as const satisfies Record<string, unknown> & { power: Keys; dusk: Keys; milky: Keys };

const VERTEX = `varying vec3 vWay;
void main(){
  vec4 far = inverse(projectionMatrix) * vec4(position.xy, 0.0, 1.0);
  vWay = transpose(mat3(viewMatrix)) * (far.xyz / far.w);
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`;

const { sun, moon, airglow } = DOME, turned = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...DOME.milkyFrame)));

const FRAGMENT = `varying vec3 vWay;
${AIR_GLSL}
${EARTH_GLSL}
${DECK_GLSL}
${AURORA_GLSL}
uniform sampler2D tDusk, tMilky, tMoon;
uniform float uDusk, uMilky, uMoonShown, uDawn;
uniform vec3 uMoon, uMoonSide, uDuskSun;
const mat3 GALAXY = mat3(${turned.elements.map(number).join(', ')});
vec3 beyond(vec3 way, float facing){
  vec3 g = GALAXY * way, dust = textureLod(tMilky, vec2(atan(g.z, g.x) / (2.0 * PI) + 0.5, asin(clamp(g.y, -1.0, 1.0)) / PI + 0.5), 0.0).rgb;
  vec3 colour = max(dust - 0.004, 0.0) * uMilky * ${number(DOME.milkyBright)};
  float wide = ${number(Math.sin(moon.size * Math.PI / 180))};
  vec2 on = vec2(dot(way, uMoonSide), dot(way, cross(uMoonSide, uMoon))) / wide;
  float inside = dot(way, uMoon) > 0.0 ? 1.0 - smoothstep(0.985, 1.0, length(on)) : 0.0;
  if (inside > 0.0) {
    float face = textureLod(tMoon, on * 0.5 + 0.5, 0.0).r;
    colour = mix(colour, vec3(1.0, 0.965, 0.9) * (face * face * ${number(moon.bright)} + 0.003), inside * uMoonShown);
  }
  float angle = acos(clamp(facing, -1.0, 1.0)) * 57.29578;
  colour += vec3(1.0, 0.97, 0.92) * ${number(sun.bright)} * (1.0 - smoothstep(${number(sun.size)}, ${number(sun.size + sun.soft)}, angle));
  return colour;
}
${LENS_GLSL}
void main(){
  vec2 plane;
  vec3 ray = normalize(vWay);
  vec3 way = deflected(ray, plane);
  float r0 = R + uHigh, mu = dot(way, uUp), b = r0 * mu, c = uHigh * (2.0 * R + uHigh), room = b * b - c, facing = dot(way, uSun);
  bool hits = room > 0.0 && b < 0.0;
  float reach = b < 0.0 ? c / max(-b + sqrt(max(room, 0.0)), 1e-4) : sqrt(c);
  vec3 n = normalize(uUp * r0 + way * reach), q = uGlobe * n;
  vec2 at = vec2(atan(-q.z, q.x), asin(clamp(q.y, -1.0, 1.0))) * 57.29578, dx = dFdx(at), dy = dFdy(at);
  float above = (uHigh - TOP) * (2.0 * R + uHigh + TOP), space = b * b - above;
  vec3 colour = hits ? earthAt(way, mu, n, q, at, dx, dy) : beyond(way, facing);
  if (space > 0.0 && (uHigh < TOP || b < 0.0)) {
    float from = max(0.0, -b - sqrt(space)), to = hits ? reach : -b + sqrt(space);
    vec3 through, glow = airGlow(way, from, to, facing, through);
    colour = colour * through + glow;
  }
  colour += polarLights(way, b, r0, sqrt(max(r0 * r0 - b * b, 0.0)) - R);
  if (!hits && b < 0.0) {
    float lowest = sqrt(max(r0 * r0 - b * b, 0.0)) - R, ring = (lowest - ${number(airglow.at)}) / ${number(airglow.wide)}, night = (1.0 - smoothstep(-0.12, 0.1, dot(n, uSun)));
    colour += ${vector(airglow.colour)} * (exp(-ring * ring) + 0.22 * exp(-max(lowest, 0.0) / 60.0) * step(0.0, lowest)) * ${number(airglow.bright)} * night;
  }
  if (uDawn > 0.0 && b < 0.0) {
    float lowest = sqrt(max(r0 * r0 - b * b, 0.0)) - R, near = smoothstep(${number(DOME.dawn.near[0])}, ${number(DOME.dawn.near[1])}, facing);
    vec3 bands = ${vector(DOME.dawn.red)} * exp(-pow(max(abs(lowest - 1.0) / ${number(DOME.dawn.tall[0])}, 0.0), 2.0)) + ${vector(DOME.dawn.orange)} * exp(-pow(max(abs(lowest - 9.0) / ${number(DOME.dawn.tall[1])}, 0.0), 2.0)) + ${vector(DOME.dawn.pale)} * 0.5 * exp(-pow(max(abs(lowest - 24.0) / ${number(DOME.dawn.tall[2])}, 0.0), 2.0));
    colour += bands * uDawn * near * near * (0.25 + 0.75 * near) * ${number(DOME.dawn.bright)} * smoothstep(-26.0, -2.0, lowest);
  }
  if (uDusk > 0.0 && way.y > 0.0) {
    vec2 flatWay = vec2(dot(way, uDuskSun), dot(way, cross(uDuskSun, vec3(0.0, 1.0, 0.0))));
    float u = atan(flatWay.y, flatWay.x) / (2.0 * PI) + ${number(SKY_SHOT.day.sunAt)};
    vec2 uv = vec2(u, asin(clamp(way.y, 0.0, 1.0)) / PI + 0.5);
    vec3 dusk = (exp2(textureLod(tDusk, uv, 0.0).rgb * ${number(SKY_SHOT.encodeStops)}) - 1.0) / ${number(SKY_SHOT.encodeGain)};
    colour = mix(colour, dusk * ${number(DOME.duskBright)}, uDusk * smoothstep(0.12, 0.5, way.y));
  }
  if (uDecks.x + uDecks.y + uDecks.z > 0.0) {
    vec4 deck = decksAt(way, mu, facing, max(length(dFdx(way)), length(dFdy(way))));
    colour = colour * (1.0 - deck.a) + deck.rgb;
  }
  float speck = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  float most = max(colour.r, max(colour.g, colour.b)), calm = 1.0 - smoothstep(${number(DOME.cream.until[0])}, ${number(DOME.cream.until[1])}, (most - min(colour.r, min(colour.g, colour.b))) / max(most, 1e-5));
  colour.g = max(colour.g, colour.r < colour.b ? mix(colour.r, colour.b, ${number(DOME.azure)}) : mix(colour.b, colour.r, ${number(DOME.cream.lifts)} * calm));
  colour.b = mix(colour.b, min(colour.b, colour.g * ${number(DOME.salmon.keeps)}), smoothstep(${number(DOME.salmon.from[0])}, ${number(DOME.salmon.from[1])}, (colour.r - colour.g) / max(colour.r, 1e-5)));
  colour = horizonSky(plane, ray, colour, hits, mu, r0);
  gl_FragColor = vec4(max(colour + speck * ${number(DOME.grain)}, 0.0), 1.0);
}`;

export function stormFlash(v: number, storm: number): number {
  const { every, apart, rise, lasts, again } = DOME.storm, clock = v / every + storm * apart, turn = Math.floor(clock), since = (clock - turn) * every, strength = 0.35 + 0.65 * Math.abs(Math.sin(turn * 12.9898 + storm * 78.233));
  const pulse = (late: number): number => smoothstep(0, rise, late) * (1 - smoothstep(rise, lasts, late));
  return strength * (pulse(since) + 0.7 * pulse(since - again));
}

export async function* buildDome(tools: RealmTools): AsyncGenerator<void, { readonly mesh: THREE.Mesh; readonly billow: THREE.Texture; readonly deck: THREE.Texture; update(state: SpaceState, view: RealmView): void }> {
  const { folder } = DOME, sharp = { tiles: false, anisotropy: 8 } as const, read = (name: string, colour: boolean, tiles = false): Promise<THREE.Texture> => tools.picture(`${folder}/${name}.webp`, { ...sharp, colour, tiles });
  const [globe, near, coast, lights, farLights, swirl, heaps, billow, dusk, milky, moonFace, deck, cirrus] = await Promise.all([
    read('globe-day', true), read('near-day', true), read('coast-day', true), read('lights', false), read('globe-lights', false), read('swirl', false), read('cumulus', false, true), read('billow', false, true), tools.picture(SKY_SHOT.day.file, { anisotropy: 16, tiles: false }), read('milky', true), read('moon', false), read('deck', false, true), read('cirrus', false, true),
  ]);
  dusk.wrapS = THREE.RepeatWrapping;
  yield;
  const table = yield* airTable(), toMoon = new THREE.Vector3().fromArray(moon.at).normalize(), storms = new Float32Array(STORMS);
  const lens = buildLens(tools);
  const uniforms = {
    ...lens.uniforms,
    uCurtainSteps: curtainSteps, uCurtainTime: tools.uniforms.uVoyageTime,
    tAir: { value: table }, tGlobe: { value: globe }, tNear: { value: near }, tCoast: { value: coast }, tLights: { value: lights }, tFarLights: { value: farLights }, tSwirl: { value: swirl }, tHeaps: { value: heaps }, tBillow: { value: billow }, tDusk: { value: dusk }, tMilky: { value: milky }, tMoon: { value: moonFace }, tDeck: { value: deck }, tCirrus: { value: cirrus },
    uUp: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3() }, uGlobe: { value: new THREE.Matrix3() }, uHigh: { value: 1 }, uPower: { value: 5 }, uHere: { value: new THREE.Vector2() }, uStorm: { value: storms }, uDusk: { value: 0 }, uMilky: { value: 0 },
    uMoon: { value: toMoon }, uMoonSide: { value: new THREE.Vector3(1, 0, 0) }, uMoonShown: { value: 0 }, uDawn: { value: 0 }, uDuskSun: { value: new THREE.Vector3(1, 0, 0) }, uDecks: { value: new THREE.Vector3() },
  };
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, depthWrite: false, defines: { CURTAIN_STEPS: tools.light ? AURORA.steps.light : AURORA.steps.full, STEPS: tools.light ? AIR.steps.phone : AIR.steps.desktop, HEAP_STEPS: tools.light ? EARTH.heaps.phoneSteps : EARTH.heaps.steps, DECK_LAYERS: tools.light ? DECK_LOOK.layers.phone : DECK_LOOK.layers.desktop } });
  const mesh = mirrored(new THREE.Mesh(geometry, material)), { eye, squeeze } = EARTH.clouds, side = uniforms.uMoonSide.value;
  mesh.frustumCulled = false;
  mesh.renderOrder = 8;
  mesh.name = 'Space dome';
  return {
    mesh, billow, deck,
    update({ v, height, up, sun: sunWay, globe: turn, latitude, longitude }, view) {
      lens.update(view);
      uniforms.uUp.value.copy(up);
      uniforms.uSun.value.copy(sunWay);
      uniforms.uGlobe.value.copy(turn);
      uniforms.uHigh.value = height;
      uniforms.uPower.value = smoothAt(DOME.power, v);
      uniforms.uHere.value.set((longitude - eye[0]) * squeeze * PLANET.degree, (latitude - eye[1]) * PLANET.degree);
      uniforms.uDusk.value = linearAt(DOME.dusk, v);
      uniforms.uMilky.value = smoothAt(DOME.milky, v);
      uniforms.uMoonShown.value = clamp(smoothAt(DOME.moon.shows, v), 0, 1);
      uniforms.uDawn.value = clamp(smoothAt(DOME.dawn.shows, v), 0, 1);
      side.copy(sunWay).addScaledVector(toMoon, -sunWay.dot(toMoon)).normalize();
      if (uniforms.uDusk.value > 0) uniforms.uDuskSun.value.set(sunWay.x, 0, sunWay.z).normalize();
      for (let i = 0; i < STORMS; i++) storms[i] = stormFlash(v, i);
      decksShown(v, uniforms.uDecks.value);
    },
  };
}
