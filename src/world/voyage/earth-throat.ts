import * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import { HOLDS_VEIL } from '../../fx/craft-light.ts';
import { glslNumber as n, glslVector as v } from '../mirage/glsl.ts';
import { COMMON_GLSL, EMBER_GLSL, GRAIN_GLSL, THROUGH_AIR, type EarthUniforms } from './earth-glsl.ts';
import { poolGeometry, type Lava } from './earth-lava.ts';
import { CHASE, chaseAt, ledgeAt, lumps, sowing, THROAT, throatRadius, type Ledge } from './earth-plan.ts';
import { createSleeve } from './earth-sleeve.ts';
import type { RockPictures } from './earth-strata.ts';
import { buildPipe, showPipe, type Skin } from './earth-tube.ts';
import { basisAt, freshBasis, mirrored, type RealmTools } from './realm.ts';
import { litByVoyage } from './voyage-light.ts';

export const FLUE = {
  step: 1.35,
  around: 92,
  rings: 24,
  lighter: { step: 2.4, around: 60 },
  lumps: { scale: 0.115, along: 0.075, deep: 3.4, fine: 3.3, share: 0.32 },
  drips: { count: 9, along: 0.035, deep: 1.1 },
  ledges: 1.7,
  chase: { wide: 22, rings: 12, around: 48 },
} as const;

const AROUND = THROAT.wide * Math.PI * 2;

export const GLASS = {
  tile: [AROUND / 9, 10.4],
  plates: [AROUND / 5, 23],
  finer: [AROUND / 13, 8.6],
  dark: [0.006, 0.0062, 0.0075],
  light: [0.062, 0.056, 0.054],
  rough: [0.13, 0.42],
  relief: 1.5,
  seam: { wide: [0.012, 0.085], finer: 0.55, from: 0.36, to: 0.68, heat: [0.5, 0.98], chased: [26, -14], lit: 2.1 },
  spots: 0.017,
} as const;

const { tile, plates, finer, dark, light, rough, relief, seam } = GLASS;

export function flueSkin(metres: number, angle: number, into: Skin): void {
  const { lumps: lumped, drips, ledges } = FLUE, wide = throatRadius(metres), c = Math.cos(angle), s = Math.sin(angle), x = c * THROAT.wide, y = s * THROAT.wide;
  const big = lumps(x * lumped.scale + 60, y * lumped.scale + 60, metres * lumped.along) - 0.5, small = lumps(x * lumped.scale * lumped.fine + 80, y * lumped.scale * lumped.fine + 80, metres * lumped.along * lumped.fine) - 0.5, drip = lumps(c * drips.count + 30, s * drips.count + 30, metres * drips.along) - 0.5;
  ledgeAt(angle * THROAT.wide, metres, AROUND, 29, ledge);
  into.broken = Math.min(1, ledge.deep);
  into.radius = wide + ((big + small * lumped.share) * lumped.deep + drip * drips.deep) * Math.min(1.6, wide / THROAT.wide) + ledge.deep * ledges;
}

const ledge: Ledge = { deep: 0, edge: 0 };

const SEAM_GLSL = `uniform sampler2D tLava, tBasalt, tBasaltRelief;
float seamOf(vec2 at, vec2 dx, vec2 dy, vec2 plate, float shift){
  return 1.0 - smoothstep(${seam.wide.map(n).join(', ')}, textureGrad(tLava, at / plate + shift, dx / plate, dy / plate).g);
}`;

const FLUE_COLOUR = `vec2 place = vec2(vPipe.x * ${n(AROUND)}, vPipe.y), placeX = dFdx(place), placeY = dFdy(place);
vec3 rock = textureGrad(tBasalt, place / ${v(tile)}, placeX / ${v(tile)}, placeY / ${v(tile)}).rgb, dents = textureGrad(tBasaltRelief, place / ${v(tile)}, placeX / ${v(tile)}, placeY / ${v(tile)}).rgb;
float patchy = textureLod(tGrain, vec2(vPipe.x * 2.0, vPipe.y * ${n(GLASS.spots)}), 0.0).r, seams = max(seamOf(place, placeX, placeY, ${v(plates)}, 0.0), seamOf(place, placeX, placeY, ${v(finer)}, 0.41) * ${n(seam.finer)});
seams *= smoothstep(${n(seam.from)}, ${n(seam.to)}, patchy);
diffuseColor.rgb = mix(${v(dark)}, ${v(light)}, smoothstep(0.12, 0.5, dot(rock, LUMA)) * dents.b) * (1.0 - seams * 0.8);`;

function flueMaterial(uniforms: EarthUniforms, rocks: RockPictures, lava: THREE.Texture): THREE.MeshStandardMaterial {
  return litByVoyage(new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0, fog: false }), uniforms, {
    key: 'earth-flue',
    uniforms: { ...uniforms, ...rocks, tLava: { value: lava }, uLamps: uniforms.uRockLamps },
    vertexPars: 'varying vec2 vPipe;',
    vertex: 'vPipe = uv;',
    fragmentPars: `varying vec2 vPipe;\n${COMMON_GLSL}\n${SEAM_GLSL}`,
    colour: FLUE_COLOUR,
    rough: `roughnessFactor = mix(${n(rough[0])}, ${n(rough[1])}, dents.b * patchy * 1.4);`,
    normal: `normal = normalize(surfaceFrame(-vViewPosition, normal, place) * vec3((dents.x * 2.0 - 1.0) * ${n(relief)}, (1.0 - dents.y * 2.0) * ${n(relief)}, 1.0));`,
    glow: `float chased = (1.0 - smoothstep(${n(seam.chased[1])}, ${n(seam.chased[0])}, vPipe.y - uMetres));
totalEmissiveRadiance += ember(mix(${n(seam.heat[0])}, ${n(seam.heat[1])}, chased) * (0.75 + 0.5 * patchy)) * seams * ${n(seam.lit)};`,
    last: THROUGH_AIR,
  });
}

export const BOMBS = {
  seed: 313,
  count: 26,
  along: [-13, 88],
  reach: [7.8, 12.4],
  size: [0.35, 1.7],
  sway: 15,
  slow: [0.006, 0.017],
  turn: 0.004,
  spin: [0.05, 0.16],
  gap: 1.5,
  detail: [3, 2],
  rough: 0.42,
  rock: 0.23,
  crust: 0.19,
  shown: [2196, 2562],
  tail: { long: [2.6, 6.5], wide: 1.25, gain: 2.4 },
} as const;

export interface Bomb {
  readonly angle: number;
  readonly along: number;
  readonly reach: number;
  readonly size: number;
  readonly slow: number;
  readonly phase: number;
  readonly spin: number;
  readonly ax: number;
  readonly ay: number;
  readonly az: number;
}

export function throwBombs(share: number): Bomb[] {
  const { seed, count, along, reach, size, slow, spin } = BOMBS, roll = sowing(seed), amount = Math.round(count * share);
  return Array.from({ length: amount }, (_, i) => {
    const ax = roll() - 0.5, ay = roll() - 0.5, az = roll() - 0.5, whole = Math.hypot(ax, ay, az) || 1;
    return { angle: i * 2.39996 + roll(), along: lerp(along[0], along[1], (i + roll()) / amount), reach: lerp(reach[0], reach[1], roll()), size: lerp(size[0], size[1], roll() ** 2.2), slow: lerp(slow[0], slow[1], roll()), phase: roll() * Math.PI * 2, spin: lerp(spin[0], spin[1], roll()), ax: ax / whole, ay: ay / whole, az: az / whole };
  });
}

export const bombAlong = ({ along, slow, phase }: Bomb, at: number): number => along + BOMBS.sway * Math.sin(at * slow + phase);
export const bombReach = ({ reach, size }: Bomb, there: number): number => Math.min(reach, throatRadius(there) - FLUE.lumps.deep * 0.6 - size - BOMBS.gap);

export function bombGeometry(detail: number): THREE.BufferGeometry {
  const shape = new THREE.IcosahedronGeometry(1, detail), place = shape.getAttribute('position'), at = new THREE.Vector3();
  for (let i = 0; i < place.count; i++) {
    at.fromBufferAttribute(place, i);
    const swell = 0.74 + (lumps(at.x * 1.3 + 9, at.y * 1.3 + 9, at.z * 1.3 + 9) - 0.5) * 0.85 + (lumps(at.x * 3.7 + 29, at.y * 3.7 + 9, at.z * 3.7 + 9) - 0.5) * 0.28;
    at.multiplyScalar(swell);
    place.setXYZ(i, at.x, at.y, at.z);
  }
  shape.computeVertexNormals();
  shape.computeBoundingSphere();
  return shape;
}

const BOMB_COLOUR = `vec3 bombFace = abs(normalize(vBomb.xyz));
vec2 bombAt = (bombFace.x > max(bombFace.y, bombFace.z) ? vBomb.yz : bombFace.y > bombFace.z ? vBomb.xz : vBomb.xy) + vBomb.w, bombX = vec2(length(dFdx(vBomb.xyz)), 0.0), bombY = vec2(0.0, length(dFdy(vBomb.xyz)));
vec3 bombRock = textureGrad(tBasalt, bombAt * ${n(BOMBS.rock)}, bombX * ${n(BOMBS.rock)}, bombY * ${n(BOMBS.rock)}).rgb, bombCrust = textureGrad(tLava, bombAt * ${n(BOMBS.crust)}, bombX * ${n(BOMBS.crust)}, bombY * ${n(BOMBS.crust)}).rgb;
float bombCrack = 1.0 - smoothstep(0.02, 0.24, bombCrust.g);
diffuseColor.rgb = mix(${v(dark)}, ${v(light)}, smoothstep(0.1, 0.4, dot(bombRock, LUMA))) * (0.5 + bombCrust.b);`;

const TAIL_VERTEX = `varying vec3 vTail;
void main(){
  vec4 head = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0), way = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 1.0, 0.0);
  float wide = length((modelMatrix * instanceMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
  vec3 at = head.xyz + way.xyz * position.y, side = normalize(cross(way.xyz, at - cameraPosition) + vec3(0.00001, 0.0, 0.0));
  vTail = vec3(position.x, position.y, instanceMatrix[3].x + instanceMatrix[3].z);
  gl_Position = projectionMatrix * viewMatrix * vec4(at + side * position.x * wide * mix(1.0, 0.25, position.y), 1.0);
}`;

const TAIL_FRAGMENT = `${GRAIN_GLSL}
${EMBER_GLSL}
uniform float uVoyageTime;
varying vec3 vTail;
void main(){
  float lick = texture2D(tGrain, vec2(vTail.x * 0.21 + vTail.z * 0.013, vTail.y * 0.42 - uVoyageTime * 1.7)).g, across = 1.0 - vTail.x * vTail.x;
  float body = smoothstep(0.12 + vTail.y * 0.62, 0.55 + vTail.y * 0.62, lick * across + 0.24 * across) * (1.0 - smoothstep(0.72, 1.0, vTail.y)) * smoothstep(0.0, 0.05, vTail.y);
  gl_FragColor = vec4(ember(mix(1.02, 0.4, vTail.y) * (0.75 + 0.4 * lick)) * body * ${n(BOMBS.tail.gain)}, body * 0.25);
}`;

export const SKY = {
  at: 2712,
  wide: 230,
  high: [0.022, 0.06, 0.125],
  low: [0.062, 0.138, 0.232],
  cloud: [0.37, 0.34, 0.3],
  ember: [0.33, 0.17, 0.075],
} as const;

const SKY_FRAGMENT = `${GRAIN_GLSL}
varying vec2 vSky;
void main(){
  float broad = texture2D(tGrain, vSky * 0.62 + 0.21).r, wisps = texture2D(tGrain, vSky * vec2(1.6, 1.1) + broad * 0.22).r;
  vec3 colour = mix(${v(SKY.high)}, ${v(SKY.low)}, smoothstep(-0.7, 0.9, vSky.y + vSky.x * 0.3));
  colour = mix(colour, ${v(SKY.cloud)}, smoothstep(0.5, 0.86, wisps * 0.65 + broad * 0.4) * 0.6) + ${v(SKY.ember)} * smoothstep(0.62, 0.95, broad) * 0.3;
  gl_FragColor = vec4(colour, 1.0);
}`;

const SKY_VERTEX = `varying vec2 vSky;
void main(){
  vSky = position.xy / ${n(SKY.wide)};
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const GAS = {
  from: -9, to: 60, wide: [6.5, 11.5], rings: 20, around: 44, broad: [2, 0.012], fine: [5, 0.031], drift: 0.12, thin: [0.42, 0.92], most: 0.34, ends: [6, 26], lit: 15, litAhead: false, eye: [1.5, 7],
} as const;
const GAS_TONE = { tone: [0.17, 0.075, 0.045], hot: [0.5, 0.15, 0.03] } as const;

export interface Throat {
  readonly group: THREE.Group;
  readonly overlays: readonly THREE.Object3D[];
  update(at: number, amount: number): void;
}

export async function* buildThroat(tools: RealmTools, uniforms: EarthUniforms, rocks: RockPictures, lava: Lava, plate: THREE.Texture): AsyncGenerator<void, Throat> {
  const group = new THREE.Group(), { step, around } = tools.light ? FLUE.lighter : FLUE, basis = freshBasis(), spot = new THREE.Matrix4(), flip = new THREE.Vector3(), back = new THREE.Vector3();
  group.name = 'Throat of the volcano';
  const wall = yield* buildPipe(tools.path, { half: 'home', from: THROAT.from - 4, to: THROAT.to, step, around, rings: FLUE.rings, skin: flueSkin });
  group.add(mirrored(showPipe(wall, flueMaterial(uniforms, rocks, plate), 'Throat wall')));
  const { chase, chase: { wide } } = FLUE, magma = new THREE.Mesh(poolGeometry(wide, chase.rings, chase.around), lava.pool);
  magma.name = 'Chasing magma';
  magma.matrixAutoUpdate = false;
  magma.frustumCulled = false;
  yield;
  const sky = new THREE.Mesh(new THREE.CircleGeometry(SKY.wide, 48), new THREE.ShaderMaterial({ uniforms: { tGrain: uniforms.tGrain }, vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT, fog: false, side: THREE.DoubleSide }));
  basisAt(tools.path, SKY.at, 'home', basis);
  sky.name = 'Dusk above the crater';
  sky.matrixAutoUpdate = false;
  sky.matrix.makeBasis(basis.left, basis.up, basis.forward).setPosition(basis.point);
  const bombs = throwBombs(tools.light ? 0.6 : 1), stone = litByVoyage(new THREE.MeshStandardMaterial({ roughness: BOMBS.rough, metalness: 0, fog: false }), uniforms, {
    key: 'earth-bomb',
    uniforms: { ...uniforms, ...rocks, tLava: { value: plate }, uLamps: uniforms.uRockLamps },
    vertexPars: 'varying vec4 vBomb;',
    vertex: 'vBomb = vec4(position * length(instanceMatrix[0].xyz), float(gl_InstanceID) * 3.7);',
    fragmentPars: `varying vec4 vBomb;\n${COMMON_GLSL}\nuniform sampler2D tLava, tBasalt;`,
    colour: BOMB_COLOUR,
    glow: 'totalEmissiveRadiance += ember(bombCrack * 0.92 + 0.12) * 1.7;',
    last: THROUGH_AIR,
  });
  const flying = new THREE.InstancedMesh(bombGeometry(BOMBS.detail[tools.light ? 1 : 0]), stone, bombs.length), strip = new THREE.PlaneGeometry(2, 1, 1, 6);
  strip.translate(0, 0.5, 0);
  const tails = new THREE.InstancedMesh(strip, new THREE.ShaderMaterial({ uniforms: { ...uniforms }, vertexShader: TAIL_VERTEX, fragmentShader: TAIL_FRAGMENT, fog: false, side: THREE.DoubleSide, ...HOLDS_VEIL }), bombs.length);
  flying.name = 'Burning rocks';
  tails.name = 'Tails of fire';
  flying.frustumCulled = tails.frustumCulled = false;
  tails.renderOrder = 5;
  yield;
  const thick = { value: 0 }, gas = createSleeve(uniforms, GAS, thick, 'Gas');
  gas.tone.setRGB(...GAS_TONE.tone);
  gas.hot.setRGB(...GAS_TONE.hot);
  group.add(mirrored(magma), sky, flying, tails, gas.mesh);
  const axis = new THREE.Vector3(), turned = new THREE.Quaternion(), size = new THREE.Vector3(), at3 = new THREE.Vector3();
  return {
    group, overlays: [tails, gas.mesh],
    update(at, amount) {
      thick.value = amount;
      gas.mesh.visible = amount > 0.001;
      magma.visible = at > CHASE.shown;
      if (magma.visible) {
        basisAt(tools.path, chaseAt(at), 'home', basis);
        magma.matrix.makeBasis(basis.left, flip.copy(basis.up).negate(), back.copy(basis.forward).negate()).setPosition(basis.point);
        magma.matrixWorldNeedsUpdate = true;
      }
      flying.visible = tails.visible = at > BOMBS.shown[0] && at < BOMBS.shown[1];
      if (!flying.visible) return;
      for (let i = 0; i < bombs.length; i++) {
        const bomb = bombs[i];
        if (!bomb) continue;
        const there = Math.min(at + bombAlong(bomb, at), THROAT.to + 60), reach = bombReach(bomb, there), angle = bomb.angle + at * BOMBS.turn;
        basisAt(tools.path, there, 'home', basis);
        at3.copy(basis.point).addScaledVector(basis.left, Math.cos(angle) * reach).addScaledVector(basis.up, Math.sin(angle) * reach);
        const grown = bomb.size * Math.min(1, Math.max(0.001, (at - BOMBS.shown[0]) / 26));
        spot.compose(at3, turned.setFromAxisAngle(axis.set(bomb.ax, bomb.ay, bomb.az), at * bomb.spin), size.setScalar(grown));
        flying.setMatrixAt(i, spot);
        const long = lerp(BOMBS.tail.long[0], BOMBS.tail.long[1], bomb.size / BOMBS.size[1]);
        spot.makeBasis(size.copy(basis.left).multiplyScalar(grown * BOMBS.tail.wide), flip.copy(basis.up).multiplyScalar(grown), back.copy(basis.forward).multiplyScalar(-long)).setPosition(at3);
        tails.setMatrixAt(i, spot);
      }
      flying.instanceMatrix.needsUpdate = tails.instanceMatrix.needsUpdate = true;
    },
  };
}
