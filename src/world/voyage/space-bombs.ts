import * as THREE from 'three';
import { HOLDS_VEIL } from '../../fx/craft-light.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { between, seededRandom } from '../random.ts';
import { BURST, BURST_GLSL, type BurstUniforms } from './space-burst.ts';
import { ADDS_LIGHT } from './space-lights-on.ts';

export const BOMBS = {
  seed: 79,
  count: { desktop: 46, phone: 24 },
  tops: [-4, 74],
  topsAt: [2592, 2752],
  falls: [95, 230],
  out: { closed: [14.6, 16.4], open: [15, 52] },
  drifts: [1, 7],
  size: [0.32, 1.75],
  spin: [1.5, 6],
  detail: { desktop: 3, phone: 2 },
  rough: [[1.7, 0.24], [3.9, 0.11], [8.3, 0.045]],
  waves: { across: [1, 1.1, 0.9], starts: [1.3, 0.4, 2.1], gain: 2 },
  crust: [0.035, 0.03, 0.028],
  hot: { core: [6.4, 2.5, 0.44], skin: [2.1, 0.4, 0.04], cools: [0.5, 1] },
  cracks: { tile: 0.42, from: 0.62, to: 0.22 },
  gone: [2730, 2739],
} as const;

export const TRAILS = {
  steps: { desktop: 26, phone: 14 },
  long: 74,
  lags: 0.42,
  wide: [0.55, 3.4],
  sway: [0.35, 0.21, 0.5],
  tone: [0.115, 0.104, 0.097],
  thick: 0.86,
  fire: { over: 0.06, colour: [3.2, 0.82, 0.1] },
  noise: { along: 0.052, across: 0.21 },
  near: [3, 12],
  endOn: [0.9, 0.985],
} as const;

export const SPARKS = {
  seed: 536,
  count: { desktop: 900, phone: 340 },
  span: 92,
  middle: 0.36,
  out: [10.5, 46],
  paces: [-0.78, 0.36],
  size: [0.025, 0.075],
  blur: 0.017,
  bright: [1.2, 7],
  colour: [1, 0.34, 0.05],
  shows: [2566, 2584, 2676, 2752],
  near: [2.5, 9],
} as const;

export interface Bomb { readonly top: number; readonly at: number; readonly falls: number; readonly turn: number; readonly out: number; readonly drifts: number; readonly size: number; readonly spin: number }

export const bombOver = ({ top, at, falls }: Pick<Bomb, 'top' | 'at' | 'falls'>, v: number): number => top - 0.5 * falls * ((v - at) / BURST.pace) ** 2;

export function bombs(count: number): readonly Bomb[] {
  const random = seededRandom(BOMBS.seed), { tops, topsAt, falls, out, drifts, size, spin } = BOMBS;
  return Array.from({ length: count }, (_, i) => {
    const turn = random() * Math.PI * 2, open = Math.cos(turn - BURST.lip.turn) > 0.35, reach = open ? out.open : out.closed;
    return { turn, at: topsAt[0] + (topsAt[1] - topsAt[0]) * (i + random()) / count, top: between(random, tops[0], tops[1]), falls: between(random, falls[0], falls[1]), out: between(random, reach[0], reach[1]), drifts: open ? between(random, drifts[0], drifts[1]) : 0, size: size[0] + (size[1] - size[0]) * random() ** 2.2, spin: between(random, spin[0], spin[1]) };
  });
}

const FLIES = `attribute vec4 aFlight;
attribute vec4 aBody;
vec3 bombAt(float v){
  float late = (v - aFlight.y) / ${number(BURST.pace)};
  return outAt(aFlight.w) * (aBody.x + aBody.y * (late + 1.0)) + vec3(0.0, aFlight.x - 0.5 * aFlight.z * late * late + v, 0.0);
}
vec3 bombNow(float ago){
  vec3 at = AXIS + bombAt(uV - ago) + vec3(0.0, uCraftY - uV, 0.0);
  return at + TO_COURSE * bentAt(at.y);
}`;

const VERTEX = `${BURST_GLSL}
${FLIES}
varying vec3 vOn, vNormal3, vPlace;
varying float vHeat;
void main(){
  float late = (uV - aFlight.y) / ${number(BURST.pace)}, spin = aBody.w * late + aFlight.w * 9.0, c = cos(spin), s = sin(spin);
  vec3 axis = normalize(vec3(sin(aFlight.w * 5.0), cos(aFlight.w * 3.0), sin(aFlight.w * 7.0 + 1.0)));
  vec3 own = position * vec3(1.0, 0.82, 1.24), n = normal;
  own = own * c + cross(axis, own) * s + axis * dot(axis, own) * (1.0 - c);
  n = n * c + cross(axis, n) * s + axis * dot(axis, n) * (1.0 - c);
  vOn = position + aFlight.w;
  vNormal3 = n;
  vHeat = mix(${number(BOMBS.hot.cools[1])}, ${number(BOMBS.hot.cools[0])}, smoothstep(-0.6, 0.9, late));
  vPlace = bombNow(0.0) + own * aBody.z * (1.0 - smoothstep(${number(BOMBS.gone[0])}, ${number(BOMBS.gone[1])}, uV));
  gl_Position = projectionMatrix * viewMatrix * vec4(nearer(vPlace), 1.0);
}`;

const { cracks, hot } = BOMBS;

const FRAGMENT = `${BURST_GLSL}
uniform sampler2D tBillow;
varying vec3 vOn, vNormal3, vPlace;
varying float vHeat;
void main(){
  vec3 n = normalize(vNormal3);
  float crust = texture2D(tBillow, vOn.xy * ${number(cracks.tile)}).r * 0.5 + texture2D(tBillow, vOn.yz * ${number(cracks.tile)} + 0.37).r * 0.5, crack = 1.0 - smoothstep(${number(cracks.to)}, ${number(cracks.from)}, crust);
  vec3 light = SUN_TONE * max(dot(n, uSunWay), 0.0) * ${number(1 / Math.PI)} + mix(SKY_BELOW, SKY_ABOVE, n.y * 0.5 + 0.5);
  vec3 colour = ${vector(BOMBS.crust)} * light + mix(${vector(hot.skin)} * (0.35 + 0.65 * crack), ${vector(hot.core)}, crack * crack) * vHeat * vHeat;
  gl_FragColor = vec4(colour, 1.0);
}`;

const TRAIL_VERTEX = `${BURST_GLSL}
${FLIES}
varying vec3 vSide, vPlace;
varying vec4 vOn;
vec3 smokeAt(float share){
  float ago = share * ${number(TRAILS.long)};
  vec3 at = bombNow(ago);
  at.y += ago * ${number(BURST.rises * (1 - TRAILS.lags))};
  float loose = share * share;
  return at + vec3(sin(aFlight.w * 13.0 + ago * ${number(TRAILS.sway[1])}), 0.0, cos(aFlight.w * 17.0 + ago * ${number(TRAILS.sway[0])})) * loose * ${number(TRAILS.sway[2])} * aBody.z * 2.0;
}
void main(){
  float share = position.y;
  vec3 here = smokeAt(share), next = smokeAt(share + 0.02), along = normalize(here - next + vec3(0.0, 0.0001, 0.0)), view = cameraPosition - here;
  float metres = max(length(view), 0.01);
  vec3 across = cross(along, view / metres);
  across /= max(length(across), 0.08);
  float wide = aBody.z * mix(${number(TRAILS.wide[0])}, ${number(TRAILS.wide[1])}, sqrt(share));
  vSide = across;
  vPlace = here + across * position.x * wide;
  vOn = vec4(position.x, share, aFlight.w, smoothstep(${number(TRAILS.near[0])}, ${number(TRAILS.near[1])}, metres) * (1.0 - smoothstep(${number(BOMBS.gone[0])}, ${number(BOMBS.gone[1])}, uV)) * (1.0 - smoothstep(${number(TRAILS.endOn[0])}, ${number(TRAILS.endOn[1])}, abs(dot(along, view / metres)))));
  gl_Position = projectionMatrix * viewMatrix * vec4(nearer(vPlace), 1.0);
}`;

const TRAIL_FRAGMENT = `${BURST_GLSL}
uniform sampler2D tBillow;
varying vec3 vSide, vPlace;
varying vec4 vOn;
void main(){
  float metres = vOn.y * ${number(TRAILS.long)}, x = vOn.x;
  float lump = texture2D(tBillow, vec2(metres * ${number(TRAILS.noise.along)} + vOn.z, x * ${number(TRAILS.noise.across)} + vOn.z * 3.0)).r, broad = texture2D(tBillow, vec2(metres * ${number(TRAILS.noise.along * 0.4)} + vOn.z * 2.0, x * 0.1)).r;
  float edge = 1.0 - smoothstep(0.35, 1.0, abs(x) + (0.5 - lump) * 0.7), thick = edge * (1.0 - smoothstep(0.45, 1.0, vOn.y + (0.5 - broad) * 0.5)) * smoothstep(0.0, 0.02, vOn.y) * (0.45 + 0.9 * lump) * ${number(TRAILS.thick)} * vOn.w;
  if (thick < 0.003) discard;
  vec3 eye = normalize(cameraPosition - vPlace), n = normalize(normalize(vSide) * x * 1.2 + eye * sqrt(max(1.0 - x * x, 0.0)) + vec3(0.0, (lump - 0.45) * 1.4, 0.0));
  vec3 light = SUN_TONE * clamp(dot(n, uSunWay) * 0.75 + 0.3, 0.0, 1.0) * ${number(1 / Math.PI)} + mix(SKY_BELOW, SKY_ABOVE, n.y * 0.5 + 0.5);
  float fire = exp(-vOn.y / ${number(TRAILS.fire.over)});
  thick = min(thick, 1.0);
  gl_FragColor = vec4((hazed(${vector(TRAILS.tone)} * light, distance(cameraPosition, vPlace)) + ${vector(TRAILS.fire.colour)} * fire * lump * lump * 2.0) * thick, thick);
}`;

const SPARK_VERTEX = `attribute vec4 aSpark;
attribute vec2 aShine;
${BURST_GLSL}
varying vec2 vAt;
varying float vBright;
void main(){
  float turn = fract(aSpark.z + aSpark.w * (uV - ${number(BURST.shows[0])}) / ${number(SPARKS.span)}), over = (turn - ${number(SPARKS.middle)}) * ${number(SPARKS.span)}, streak = aShine.x * 1.5 + abs(aSpark.w) * ${number(BURST.pace * SPARKS.blur)};
  vec3 middle = AXIS + outAt(aSpark.x + sin(uV * 0.03 + aSpark.z * 40.0) * 0.04) * (aSpark.y + sin(uV * 0.05 + aSpark.z * 70.0) * 0.7);
  middle.y = uCraftY + over;
  middle += TO_COURSE * bentAt(middle.y);
  vec3 view = cameraPosition - middle;
  float metres = max(length(view), 0.01);
  vec3 across = cross(vec3(0.0, 1.0, 0.0), view / metres);
  across /= max(length(across), 0.05);
  float wide = max(aShine.x, metres * 0.0011);
  vec3 place = middle + across * position.x * wide + vec3(0.0, position.y * streak, 0.0);
  vAt = position.xy;
  vBright = aShine.y * (aShine.x / wide) * smoothstep(0.0, 0.14, turn) * (1.0 - smoothstep(0.84, 1.0, turn)) * smoothstep(${number(SPARKS.near[0])}, ${number(SPARKS.near[1])}, metres) * smoothstep(${number(SPARKS.shows[0])}, ${number(SPARKS.shows[1])}, uV) * (1.0 - smoothstep(${number(SPARKS.shows[2])}, ${number(SPARKS.shows[3])}, uV));
  gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
}`;

const SPARK_FRAGMENT = `varying vec2 vAt;
varying float vBright;
void main(){
  float soft = max(1.0 - vAt.x * vAt.x, 0.0) * max(1.0 - vAt.y * vAt.y, 0.0);
  gl_FragColor = vec4(${vector(SPARKS.colour)} * vBright * soft * soft, 0.0);
}`;

export function lavaLump(detail: number): THREE.BufferGeometry {
  const { across, starts, gain } = BOMBS.waves, geometry = new THREE.IcosahedronGeometry(1, detail), places = geometry.getAttribute('position'), at = new THREE.Vector3();
  for (let i = 0; i < places.count; i++) {
    at.fromBufferAttribute(places, i);
    let reach = 1;
    for (const [pace, size] of BOMBS.rough) reach += size * Math.sin(at.x * pace * across[0] + starts[0]) * Math.sin(at.y * pace * across[1] + starts[1]) * Math.cos(at.z * pace * across[2] + starts[2]) * gain;
    places.setXYZ(i, at.x * reach, at.y * reach, at.z * reach);
  }
  const normals = geometry.getAttribute('normal'), sum = new Map<string, THREE.Vector3>(), key = (i: number): string => `${places.getX(i).toFixed(3)},${places.getY(i).toFixed(3)},${places.getZ(i).toFixed(3)}`;
  geometry.computeVertexNormals();
  for (let i = 0; i < places.count; i++) sum.set(key(i), (sum.get(key(i)) ?? new THREE.Vector3()).add(at.fromBufferAttribute(geometry.getAttribute('normal'), i)));
  for (let i = 0; i < normals.count; i++) {
    const n = sum.get(key(i));
    if (n) normals.setXYZ(i, ...at.copy(n).normalize().toArray());
  }
  geometry.deleteAttribute('uv');
  return geometry;
}

function flying(shape: THREE.BufferGeometry, list: readonly Bomb[]): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', shape.getAttribute('position'));
  if (shape.getAttribute('normal')) geometry.setAttribute('normal', shape.getAttribute('normal'));
  if (shape.index) geometry.setIndex(shape.index);
  geometry.setAttribute('aFlight', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(({ top, at, falls, turn }) => [top, at, falls, turn])), 4));
  geometry.setAttribute('aBody', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(({ out, drifts, size, spin }) => [out, drifts, size, spin])), 4));
  geometry.instanceCount = list.length;
  return geometry;
}

export function buildBombs(uniforms: BurstUniforms, billow: THREE.Texture, light: boolean): { readonly solid: THREE.Mesh; readonly trails: THREE.Mesh; readonly sparks: THREE.Mesh } {
  const list = bombs(light ? BOMBS.count.phone : BOMBS.count.desktop), own = { ...uniforms, tBillow: { value: billow } };
  const solid = new THREE.Mesh(flying(lavaLump(light ? BOMBS.detail.phone : BOMBS.detail.desktop), list), new THREE.ShaderMaterial({ uniforms: own, vertexShader: VERTEX, fragmentShader: FRAGMENT }));
  const steps = light ? TRAILS.steps.phone : TRAILS.steps.desktop, strip = new THREE.BufferGeometry(), places: number[] = [], index: number[] = [];
  for (let i = 0; i <= steps; i++) {
    places.push(-1, (i / steps) ** 1.4, 0, 1, (i / steps) ** 1.4, 0);
    if (i < steps) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  strip.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  strip.setIndex(index);
  const trails = new THREE.Mesh(flying(strip, list), new THREE.ShaderMaterial({ uniforms: own, vertexShader: TRAIL_VERTEX, fragmentShader: TRAIL_FRAGMENT, side: THREE.DoubleSide, ...HOLDS_VEIL }));
  const random = seededRandom(SPARKS.seed), count = light ? SPARKS.count.phone : SPARKS.count.desktop, quads = new THREE.InstancedBufferGeometry(), at = new Float32Array(count * 4), shine = new Float32Array(count * 2), { out, paces, size, bright } = SPARKS;
  for (let i = 0; i < count; i++) {
    at.set([random() * Math.PI * 2, out[0] + (out[1] - out[0]) * random() ** 1.7, random(), between(random, paces[0], paces[1])], i * 4);
    shine.set([between(random, size[0], size[1]), bright[0] + (bright[1] - bright[0]) * random() ** 3], i * 2);
  }
  quads.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  quads.setIndex([0, 1, 2, 0, 2, 3]);
  quads.setAttribute('aSpark', new THREE.InstancedBufferAttribute(at, 4));
  quads.setAttribute('aShine', new THREE.InstancedBufferAttribute(shine, 2));
  quads.instanceCount = count;
  const sparks = new THREE.Mesh(quads, new THREE.ShaderMaterial({ uniforms: { ...uniforms }, vertexShader: SPARK_VERTEX, fragmentShader: SPARK_FRAGMENT, side: THREE.DoubleSide, ...ADDS_LIGHT }));
  solid.name = 'Lava bombs';
  trails.name = 'Smoke of the lava bombs';
  sparks.name = 'Lava sparks';
  for (const mesh of [solid, trails, sparks]) mesh.frustumCulled = false;
  trails.renderOrder = 22;
  sparks.renderOrder = 26;
  return { solid, trails, sparks };
}
