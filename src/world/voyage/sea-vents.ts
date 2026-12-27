import * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import { gradientNoise } from '../mirage/field-noise.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { between, seededRandom } from '../random.ts';
import { basisAt, freshBasis, type RealmTools } from './realm.ts';
import { TRENCH, VENTS as SITES, type SeaBed } from './sea-bed.ts';
import { paced, type Pacer } from './sea-grid.ts';
import { bentLine, drawBall, drawTube, freshPen, penGeometry, type Pen } from './sea-pen.ts';
import { rockFinish, type TrenchPictures } from './sea-trench.ts';
import { underWater, type Sea } from './sea-water.ts';
import type { Glow } from './voyage-light.ts';

export const VENT = {
  seed: 4507,
  mound: { wide: [3.3, 2.6], high: 1.15, sunk: 1.7, detail: 7, broad: 0.62, fine: 0.3 },
  spires: { count: [7, 3], tall: [4.2, 10.5], wide: [0.62, 0.2], spread: [0.7, 3.1], lean: 0.16, sides: 9, steps: 13, lumps: 0.34, slim: 0.78 },
  worms: { tubes: 26, tall: [0.55, 1.5], wide: 0.036, spread: 0.44, perSite: 7, light: 4, away: [2.2, 5.2], size: [0.8, 1.5], tube: [0.68, 0.66, 0.58], plume: [0.42, 0.018, 0.014], from: 0.8 },
  glow: { colour: [1.0, 0.36, 0.09], power: 3.3, reach: [28, 18], up: 1.5, out: 4.2 },
  crackGlow: { colour: [1.0, 0.3, 0.06], power: 1.5, reach: 30, up: 1.2 },
  ember: { core: [6.4, 1.7, 0.27], edge: [1.5, 0.19, 0.015], from: 0.6, to: 0.92, tile: 3.4, patches: [0.5, 0.72] },
  crust: { pale: [0.42, 0.37, 0.28], ochre: [0.36, 0.17, 0.045], dark: [0.055, 0.05, 0.048] },
} as const;

export interface Vent {
  readonly at: THREE.Vector3;
  readonly mouths: readonly THREE.Vector3[];
  readonly glow: Glow;
  readonly pen: Pen;
}

const { mound, spires, worms, glow, crust, ember } = VENT;
const UP = new THREE.Vector3(0, 1, 0);

export function* planVents({ path }: Pick<RealmTools, 'path'>, bed: SeaBed, light = false): Generator<void, Vent[]> {
  const random = seededRandom(VENT.seed), basis = freshBasis(), lumps = gradientNoise(VENT.seed), vents: Vent[] = [];
  for (const [i, { v, angle }] of SITES.sites.entries()) {
    basisAt(path, v, 'down', basis);
    const pen = freshPen(), slim = lerp(1, spires.slim, i / (SITES.sites.length - 1)), reach = bed.radius(v, angle), way = new THREE.Vector3().addScaledVector(basis.left, Math.cos(angle)).addScaledVector(basis.up, Math.sin(angle)), at = basis.point.clone().addScaledVector(way, reach + mound.sunk), level = new THREE.Vector3(way.x, 0, way.z).normalize(), beside = new THREE.Vector3().crossVectors(UP, level), mouths: THREE.Vector3[] = [];
    drawBall(pen, light ? 4 : mound.detail, ({ x, y, z }) => Math.max(0.4, 1 + mound.broad * lumps(x * 1.9 + i * 7, z * 1.9 + y * 1.3) + mound.fine * lumps(x * 4.9 - i, z * 4.9 + y * 3.7)), () => 0, new THREE.Matrix4().makeBasis(level.clone().multiplyScalar(mound.wide[0] * slim), UP.clone().multiplyScalar(mound.high * 1.7), beside.clone().multiplyScalar(mound.wide[1] * slim)).setPosition(at));
    yield;
    const count = light ? spires.count[1] : spires.count[0];
    for (let k = 0; k < count; k++) {
      const turn = k * 2.4 + random(), out = k === 0 ? 0.2 : between(random, spires.spread[0], spires.spread[1]) * slim, tall = (k === 0 ? 1 : between(random, 0.4, 0.8)) * lerp(spires.tall[1], spires.tall[0], i / (SITES.sites.length - 1)), from = at.clone().addScaledVector(level, Math.cos(turn) * out * 0.8 + 0.4).addScaledVector(beside, Math.sin(turn) * out).addScaledVector(UP, mound.high * 0.5), offset = random() * 40;
      const line = bentLine(from, new THREE.Vector3((random() - 0.5) * spires.lean, 1, (random() - 0.5) * spires.lean).addScaledVector(level, 0.05), tall, spires.steps, 0.16, random, 0.05), girth = lerp(0.55, 1, tall / spires.tall[1]);
      drawTube(pen, { points: line, radii: line.map((_, step) => girth * lerp(spires.wide[0], spires.wide[1], (step / spires.steps) ** 0.72) * (1 + 0.55 * Math.max(0, lumps(step * 0.9 + offset, 3.1)))), sides: light ? 6 : spires.sides, capped: false, tips: [0, 1], dents: (at, step) => 1 + spires.lumps * lumps(Math.cos(at) * 1.6 + offset, Math.sin(at) * 1.6 + step * 0.55) });
      const top = line[line.length - 1];
      if (top) mouths.push(top.clone());
      yield;
    }
    vents.push({ at, mouths, pen, glow: { at: at.clone().addScaledVector(level, -glow.out).addScaledVector(UP, mound.high + glow.up), colour: new THREE.Color(...glow.colour).multiplyScalar(glow.power), reach: lerp(glow.reach[0], glow.reach[1], i / (SITES.sites.length - 1)) } });
  }
  return vents;
}

const CHIMNEY = `
  vec3 scale = mottled(vVoyage / 1.7), spots = mottled(vVoyage.zyx / 0.6);
  float mouth = smoothstep(0.55, 1.0, vTip);
  vec3 crusted = mix(${vector(crust.dark)}, ${vector(crust.ochre)}, smoothstep(0.4, 0.72, scale.g * 0.6 + spots.b * 0.4));
  diffuseColor.rgb = mix(diffuseColor.rgb * 0.6, mix(crusted, ${vector(crust.pale)}, smoothstep(0.5, 0.8, scale.r * 0.5 + spots.g * 0.3 + mouth * 0.34)), vTip > 0.0 ? 0.88 : 0.35) * (gl_FrontFacing ? 1.0 : 0.1);`;

const EMBERS = `
  float seams = texture2D(tCaustics, (vVoyage.xz + vVoyage.y * vec2(0.71, 0.43)) / ${number(ember.tile)}).g, hot = smoothstep(${number(ember.from)}, ${number(ember.to)}, seams) * smoothstep(${ember.patches.map(number).join(', ')}, mottled(vVoyage / 4.7).g) * (1.0 - smoothstep(0.02, 0.2, vTip));
  totalEmissiveRadiance += mix(${vector(ember.edge)}, ${vector(ember.core)}, hot * hot) * hot * (0.85 + 0.15 * sin(uVoyageTime * 1.3 + vVoyage.y));`;

export interface Smokers {
  readonly group: THREE.Group;
  readonly vents: readonly Vent[];
  readonly glows: readonly Glow[];
}

export function* buildVents(tools: Pick<RealmTools, 'path'>, sea: Sea, bed: SeaBed, pictures: TrenchPictures, pacer: Pacer): Generator<void, Smokers> {
  const group = new THREE.Group(), vents = yield* paced(planVents(tools, bed, sea.light), pacer), stone = rockFinish(sea, pictures, 'chimney', { vertexPars: 'attribute float aTip; varying float vTip;', vertex: 'vTip = aTip;', fragmentPars: 'varying float vTip;', colour: CHIMNEY, glow: EMBERS });
  stone.side = THREE.DoubleSide;
  group.name = 'Vents';
  for (const { pen } of vents) {
    yield;
    const chimneys = new THREE.Mesh(penGeometry(pen), stone);
    chimneys.name = 'Black smokers';
    group.add(chimneys);
  }
  yield;
  const cluster = wormCluster();
  yield;
  pacer.rest();
  group.add(...buildWorms(sea, vents, bed, cluster));
  const middle = basisAt(tools.path, TRENCH.shelf, 'down', freshBasis()).point, { colour, power, reach, up } = VENT.crackGlow, crack: Glow = { at: new THREE.Vector3(middle.x, bed.shelf + up, middle.z), colour: new THREE.Color(...colour).multiplyScalar(power), reach };
  return { group, vents, glows: [...vents.slice(0, 5).map(({ glow: own }) => own), crack] };
}

export function wormCluster(): THREE.BufferGeometry {
  const pen = freshPen(), random = seededRandom(VENT.seed + 5);
  for (let i = 0; i < worms.tubes; i++) {
    const turn = i * 2.4, out = Math.sqrt((i + 0.5) / worms.tubes) * worms.spread, tall = between(random, worms.tall[0], worms.tall[1]) * (1.15 - out), from = new THREE.Vector3(Math.cos(turn) * out, -0.1, Math.sin(turn) * out);
    drawTube(pen, { points: bentLine(from, new THREE.Vector3(Math.cos(turn) * out * 0.9, 1, Math.sin(turn) * out * 0.9), tall, 6, 0.36, random, 0.05), radii: [0.8, 0.95, 1, 1, 1.05, 1.7, 0.9].map((share) => share * worms.wide), sides: 5 });
  }
  return penGeometry(pen);
}

function buildWorms(sea: Sea, vents: readonly Vent[], bed: SeaBed, cluster: THREE.BufferGeometry): THREE.InstancedMesh[] {
  const random = seededRandom(VENT.seed + 6), poses: THREE.Matrix4[] = [], per = sea.light ? worms.light : worms.perSite, turned = new THREE.Quaternion(), leant = new THREE.Quaternion(), stands = new THREE.Vector3();
  for (const [i, { at }] of vents.entries()) for (let k = 0; k < per; k++) {
    const { v, angle } = SITES.sites[i] ?? SITES.sites[0], spot = { x: 0, y: 0, z: 0 }, away = between(random, worms.away[0], worms.away[1]), turn = random() * Math.PI * 2, big = between(random, worms.size[0], worms.size[1]);
    bed.wall(v + Math.sin(turn) * away * 0.55 - 1.6, angle + Math.cos(turn) * away / 17, spot);
    stands.set(spot.x, spot.y, spot.z).sub(at).setY(0).normalize().multiplyScalar(0.55).add(UP).normalize();
    leant.setFromUnitVectors(UP, stands);
    turned.setFromAxisAngle(UP, random() * 7);
    poses.push(new THREE.Matrix4().compose(new THREE.Vector3(spot.x, spot.y - 0.15, spot.z), leant.clone().multiply(turned), new THREE.Vector3(big, big, big)));
  }
  const skin = underWater(new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0 }), sea, {
    key: 'worms', vertexPars: 'attribute float aTip; varying float vTip;', fragmentPars: 'varying float vTip;',
    vertex: 'vTip = aTip;\n  transformed.xz += vec2(sin(uVoyageTime * 1.4 + instanceMatrix[3].x + position.x * 9.0), cos(uVoyageTime * 1.1 + instanceMatrix[3].z + position.z * 9.0)) * 0.05 * aTip * aTip;',
    colour: `diffuseColor.rgb = mix(${vector(worms.tube)} * mix(0.5, 1.05, vTip) * (0.8 + 0.2 * sin(vTip * 70.0)), ${vector(worms.plume)}, smoothstep(${number(worms.from)}, ${number(worms.from + 0.05)}, vTip));`,
  });
  return vents.map((_, i) => {
    const mesh = new THREE.InstancedMesh(cluster, skin, per);
    for (let k = 0; k < per; k++) mesh.setMatrixAt(k, poses[i * per + k] ?? new THREE.Matrix4());
    mesh.computeBoundingSphere();
    mesh.name = 'Giant tube worms';
    return mesh;
  });
}
