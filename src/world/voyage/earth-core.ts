import * as THREE from 'three';
import { MOLTEN } from '../../../sim/mirage/molten.ts';
import { clamp, lerp, smoothstep } from '../../../sim/math.ts';
import { voyageRoom, VOYAGE } from '../../../sim/mirage/voyage.ts';
import type { Half } from '../../../sim/mirage/voyage-path.ts';
import { HOLDS_VEIL } from '../../fx/craft-light.ts';
import { PROBE } from '../../render/vehicle-probe.ts';
import { glslNumber as n, glslVector as v } from '../mirage/glsl.ts';
import { COMMON_GLSL, THROUGH_AIR, type EarthUniforms } from './earth-glsl.ts';
import { MOODS, type Surround } from './earth-light.ts';
import { CORE, sowing, THROAT, throatRadius } from './earth-plan.ts';
import { cooledAt, nearerAt, sunGlsl, SUN_VERTEX } from './earth-sun.ts';
import { buildStreams } from './earth-streams.ts';
import { basisAt, freshBasis, type Basis, type RealmTools } from './realm.ts';
import { litByVoyage } from './voyage-light.ts';

export const CORE_LOOK = {
  around: 60,
  tall: 40,
  mouth: 0.6,
  plug: { inside: 4, over: 3, opens: [2098, 2158], soft: 0.3, broad: 0.0145, fine: 0.041, share: 0.42, drift: 0.02, singed: [1, 0.24, 0.03], brim: [0.52, 1, 1.35] },
  mirror: { reach: 60, dark: 0.02 },
} as const;

export const NEEDLES = {
  seed: 611,
  count: 72,
  span: [-150, 160],
  clear: 6,
  near: 12,
  far: 74,
  bias: 1.4,
  tall: [14, 60],
  thick: [0.0035, 0.0075],
  lean: 0.3,
  slides: 0.55,
  rows: [[0, 0.02], [0.24, 0.8], [0.55, 1], [1, 0.02]],
  sides: 5,
  colour: [0.9, 0.62, 0.32],
  rough: 0.35,
  heat: [0.84, 1.08],
  gain: 1.5,
} as const;

export function coreGeometry(around: number, tall: number): THREE.BufferGeometry {
  const places: number[] = [], index: number[] = [];
  for (let row = 0; row <= tall; row++) {
    const down = row / tall * Math.PI, z = -Math.cos(down) * CORE.wide, wide = Math.sin(down) * CORE.wide;
    for (let i = 0; i <= around; i++) {
      const angle = i / around * Math.PI * 2;
      places.push(Math.cos(angle) * wide, Math.sin(angle) * wide, z);
      if (row === tall || i === around) continue;
      const a = row * (around + 1) + i, b = a + 1, c = a + around + 1, d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export interface Needle {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly dx: number;
  readonly dy: number;
  readonly dz: number;
  readonly tall: number;
  readonly thick: number;
  readonly tone: number;
}

const CRAFT = 4;

export function plantNeedles(share: number): Needle[] {
  const { seed, count, span, clear, near, far, bias, tall, thick, lean } = NEEDLES, roll = sowing(seed), made: Needle[] = [], amount = Math.round(count * share);
  for (let i = 0; i < amount; i++) {
    const angle = i * 2.39996 + roll() * 0.8, reach = lerp(near, far, roll() ** bias), z = lerp(span[0], span[1], (i + roll()) / amount), long = lerp(tall[0], tall[1], roll() ** 1.6) * clamp(reach / 30, 0.45, 1), tilt = (roll() - 0.3) * lean, turn = angle + (roll() - 0.5) * 1.2;
    const dx = Math.cos(turn) * Math.max(0, tilt) + Math.cos(angle) * 0.04, dy = Math.sin(turn) * Math.max(0, tilt) + Math.sin(angle) * 0.04, size = Math.hypot(dx, dy, 1), x = Math.cos(angle) * reach, y = Math.sin(angle) * reach;
    if (Math.hypot(x + dx / size * long, y + dy / size * long) < voyageRoom(VOYAGE.centre) + CRAFT + 1 || Math.hypot(x, y, z) > CORE.wide - clear) continue;
    const way = i % 3 === 0 ? 1 : -1, inside = Math.hypot(x + dx / size * long, y + dy / size * long, z + way / size * long) < CORE.wide - clear;
    made.push({ x, y, z, dx: dx / size, dy: dy / size, dz: (inside ? way : -way) / size, tall: long, thick: long * lerp(thick[0], thick[1], roll()) + 0.05, tone: roll() });
  }
  return made;
}

export function needleGeometry(): THREE.BufferGeometry {
  const { rows, sides } = NEEDLES, places: number[] = [], normals: number[] = [], index: number[] = [];
  rows.forEach(([along, wide], row) => {
    for (let i = 0; i < sides; i++) {
      const angle = i / sides * Math.PI * 2, x = Math.cos(angle), y = Math.sin(angle), next = (i + 1) % sides;
      places.push(x * wide, y * wide, along);
      normals.push(x, y, 0);
      if (row === rows.length - 1) continue;
      const a = row * sides + i, b = row * sides + next, c = a + sides, d = b + sides;
      index.push(a, b, c, b, d, c);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

function needleMaterial(uniforms: EarthUniforms): THREE.MeshStandardMaterial {
  return litByVoyage(new THREE.MeshStandardMaterial({ roughness: NEEDLES.rough, metalness: 0.9, fog: false }), uniforms, {
    key: 'earth-needle',
    uniforms: { ...uniforms },
    vertexPars: 'attribute float aTone;\nvarying vec2 vNeedle;',
    vertex: 'vNeedle = vec2(position.z, aTone);',
    fragmentPars: `varying vec2 vNeedle;\n${COMMON_GLSL}`,
    colour: `diffuseColor.rgb = ${v(NEEDLES.colour)} * mix(0.6, 1.1, vNeedle.y);`,
    glow: `totalEmissiveRadiance += ember(mix(${NEEDLES.heat.map(n).join(', ')}, 0.5 * vNeedle.y + 0.5 * smoothstep(0.0, 0.5, vNeedle.x))) * ${n(NEEDLES.gain)};`,
    last: THROUGH_AIR,
  });
}

export const mouthRadius = throatRadius(THROAT.from + CORE_LOOK.mouth);
export const plugOpen = (at: number): number => smoothstep(...CORE_LOOK.plug.opens, at);

const wallFragment = (lighter: boolean): string => `uniform float uMouth;
${sunGlsl(lighter)}
void main(){
  vec3 colour = sunAround(vEye, normalize(vCore - vEye));
  if (vCore.z > 0.0 && length(vCore.xy) < uMouth) discard;
  gl_FragColor = vec4(colour, 1.0);
}`;

const { plug, mirror } = CORE_LOOK;

const plugFragment = (lighter: boolean): string => `uniform float uMouth, uOpen;
${sunGlsl(lighter)}
void main(){
  vec3 colour = sunAround(vEye, normalize(vCore - vEye));
  float hold = mix(textureLod(tGrain, vCore.xy * ${n(plug.broad)} + vec2(0.0, uVoyageTime * ${n(plug.drift)}), 1.0).r, textureLod(tGrain, vCore.yx * ${n(plug.fine)} + 0.3, 0.0).g, ${n(plug.share)}) + smoothstep(${n(plug.brim[0])}, ${n(plug.brim[1])}, length(vCore.xy) / max(uMouth, 0.01)) * ${n(plug.brim[2])}, gone = uOpen * ${n(1 + plug.soft)};
  float cover = smoothstep(gone - ${n(plug.soft)}, gone, hold);
  gl_FragColor = vec4(colour * mix(${v(plug.singed)}, vec3(1.0), cover) * cover, cover) * (1.0 - smoothstep(uMouth + ${n(plug.over * 0.35)}, uMouth + ${n(plug.over)}, length(vCore.xy)));
}`;

const MIRROR_VERTEX = `uniform vec3 uHere;
varying vec3 vWay;
void main(){
  vWay = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(uHere + position * ${n(mirror.reach)}, 1.0);
}`;

const mirrorFragment = ({ ahead, beside, behind, narrow }: Surround): string => `uniform vec3 uForward;
varying vec3 vWay;
void main(){
  float along = dot(normalize(vWay), uForward), front = pow(max(along, 0.0), ${n(narrow[0])}), back = pow(max(-along, 0.0), ${n(narrow[1])});
  gl_FragColor = vec4(${v(beside)} * (1.0 - max(front, back)) + ${v(ahead)} * front + ${v(behind)} * back, 1.0);
}`;

export interface Core {
  readonly group: THREE.Group;
  readonly overlays: readonly THREE.Object3D[];
  update(at: number): void;
}

const HALVES: readonly Half[] = ['down', 'home'];
const frameOf = ({ left, up, forward, point }: Basis): THREE.Matrix4 => new THREE.Matrix4().makeBasis(left, up, forward).setPosition(point);

export function* buildCores(tools: RealmTools, uniforms: EarthUniforms, lava: THREE.Texture): Generator<void, Readonly<Record<Half, Core>>> {
  const { light } = tools, { around, tall } = CORE_LOOK, wall = coreGeometry(around, tall), needles = plantNeedles(light ? 0.6 : 1), shape = needleGeometry(), iron = needleMaterial(uniforms), ball = new THREE.SphereGeometry(1, 24, 16), made: Partial<Record<Half, Core>> = {};
  const turn = new THREE.Matrix4(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
  shape.setAttribute('aTone', new THREE.InstancedBufferAttribute(new Float32Array(needles.map(({ tone }) => tone)), 1));
  yield;
  for (const half of HALVES) {
    const home = half === 'home', basis = basisAt(tools.path, VOYAGE.centre, half, freshBasis()), group = new THREE.Group(), slides = new THREE.Group(), sun = { value: new THREE.Vector2() }, open = { value: 0 };
    const own = { ...uniforms, tLava: { value: lava }, uSun: sun, uMouth: { value: home ? mouthRadius : 0 }, uOpen: open };
    const cells = new THREE.Mesh(wall, new THREE.ShaderMaterial({ uniforms: own, vertexShader: SUN_VERTEX, fragmentShader: wallFragment(light), fog: false })), spikes = new THREE.InstancedMesh(shape, iron, needles.length);
    const shine = new THREE.Mesh(ball, new THREE.ShaderMaterial({ uniforms: own, vertexShader: MIRROR_VERTEX, fragmentShader: mirrorFragment(MOODS[home ? 'cooling' : 'core'].around), side: THREE.BackSide, fog: false }));
    cells.name = `Sea of the core, ${half}`;
    spikes.name = `Needles of iron, ${half}`;
    shine.name = `Light of the core on the craft, ${half}`;
    shine.layers.set(PROBE.layer);
    shine.frustumCulled = false;
    group.name = `Core, ${half}`;
    group.matrixAutoUpdate = false;
    group.matrix.copy(frameOf(basis));
    for (const [i, needle] of needles.entries()) {
      z.set(needle.dx, needle.dy, needle.dz).normalize();
      x.set(1, 0, 0).cross(z).normalize();
      y.crossVectors(z, x).normalize();
      turn.makeBasis(x.multiplyScalar(needle.thick), y.multiplyScalar(needle.thick), z.multiplyScalar(needle.tall)).setPosition(needle.x, needle.y, needle.z);
      spikes.setMatrixAt(i, turn);
    }
    spikes.computeBoundingSphere();
    slides.add(spikes);
    const streams = buildStreams(uniforms, MOLTEN.iron);
    group.add(cells, slides, shine, streams);
    const overlays: THREE.Object3D[] = [cells, spikes, streams];
    if (home) {
      const disc = new THREE.CircleGeometry(mouthRadius + plug.over, 64);
      disc.translate(0, 0, Math.sqrt(CORE.wide ** 2 - mouthRadius ** 2) - plug.inside);
      const glare = new THREE.Mesh(disc, new THREE.ShaderMaterial({ uniforms: own, vertexShader: SUN_VERTEX, fragmentShader: plugFragment(light), side: THREE.DoubleSide, fog: false, ...HOLDS_VEIL }));
      glare.name = 'Glare before the throat';
      glare.renderOrder = 3;
      group.add(glare);
      overlays.push(glare);
    }
    made[half] = {
      group, overlays,
      update(at) {
        slides.position.z = (VOYAGE.centre - at) * NEEDLES.slides;
        sun.value.set(nearerAt(at), home ? cooledAt(at) : 0);
        open.value = plugOpen(at);
      },
    };
    yield;
  }
  const { down, home } = made;
  if (!down || !home) throw new Error('the core lacks a half');
  return { down, home };
}
