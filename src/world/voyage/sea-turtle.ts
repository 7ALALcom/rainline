import * as THREE from 'three';
import { smoothAt, type Keys } from '../../../sim/mirage/voyage.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { basisAt, freshBasis, type RealmTools } from './realm.ts';
import { paced, type Pacer } from './sea-grid.ts';
import { drawBall, freshPen, penGeometry } from './sea-pen.ts';
import { underWater, type Sea } from './sea-water.ts';

export const TURTLE = {
  long: 1.75,
  way: {
    along: [[212, 52], [226, 25], [238, 11.5], [246, 7.6], [254, 7], [262, 4], [272, -12]] as Keys,
    across: [[212, -9], [226, -6.6], [238, -5], [246, -5.4], [254, -7.4], [262, -11], [272, -17]] as Keys,
    high: [[212, 3], [226, 2.7], [238, 2.9], [246, 3.3], [254, 4.6], [262, 7.4], [272, 11]] as Keys,
    turn: [[212, -0.9], [238, -0.55], [254, 0.35], [272, 0.9]] as Keys,
    climb: [[212, 0], [238, 0.12], [254, 0.34], [272, 0.45]] as Keys,
    roll: [[212, -0.35], [238, -0.18], [254, 0.4], [272, 0.6]] as Keys,
  },
  shown: [213, 271],
  flap: { pace: 2.3, high: 0.34, rear: 0.1 },
  shell: { detail: 7, dark: [0.05, 0.034, 0.014], amber: [0.3, 0.17, 0.05], seam: [0.34, 0.29, 0.17], columns: 0.165, rows: 0.235 },
  skin: { dark: [0.085, 0.066, 0.036], seam: [0.44, 0.39, 0.26], belly: [0.55, 0.5, 0.34] },
} as const;

const PART = { shell: 0, limb: 1 } as const;

export function* turtleShape(): Generator<void, THREE.BufferGeometry> {
  const pen = freshPen(), place = (x: number, y: number, z: number, wide: number, high: number, long: number, yaw = 0, roll = 0): THREE.Matrix4 => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, roll)), new THREE.Vector3(wide, high, long));
  drawBall(pen, TURTLE.shell.detail, ({ y, z }) => (1 - 0.13 * Math.max(0, -z) ** 2) * (y < 0 ? 0.985 : 1 + 0.05 * Math.exp(-((z * 3) ** 2))), () => PART.shell, new THREE.Matrix4().makeScale(0.37, 0.17, 0.46));
  for (let i = 1; i < pen.places.length; i += 3) pen.places[i] = (pen.places[i] ?? 0) * ((pen.places[i] ?? 0) < 0 ? 0.45 : 1);
  yield;
  drawBall(pen, 5, ({ y, z }) => 1 - 0.18 * Math.max(0, z) - 0.1 * Math.max(0, -y), () => PART.limb, place(0, 0.025, 0.62, 0.082, 0.074, 0.13));
  drawBall(pen, 4, () => 1, () => PART.limb, place(0, 0, 0.47, 0.085, 0.066, 0.13));
  for (const side of [1, -1]) {
    const first = pen.places.length;
    drawBall(pen, 6, ({ x }) => 1 - 0.12 * Math.abs(x), () => PART.limb, place(side * 0.56, -0.01, 0.2, 0.33, 0.021, 0.095, side * 0.3));
    for (let i = first; i < pen.places.length; i += 3) pen.places[i + 2] = (pen.places[i + 2] ?? 0) - Math.max(0, Math.abs(pen.places[i] ?? 0) - 0.34) ** 2 * 1.25;
    drawBall(pen, 4, () => 1, () => PART.limb, place(side * 0.27, -0.025, -0.44, 0.17, 0.017, 0.07, side * 0.95));
    yield;
  }
  drawBall(pen, 2, () => 1, () => PART.limb, place(0, -0.01, -0.5, 0.02, 0.018, 0.07));
  return penGeometry(pen);
}

const { flap, shell, skin } = TURTLE;
const VERTEX = `
  vTip = aTip;
  vTurtle = position;
  float beat = uVoyageTime * ${number(flap.pace)}, reach = max(abs(position.x) - 0.3, 0.0) * step(0.5, aTip), front = smoothstep(-0.2, 0.05, position.z);
  transformed.y += reach * mix(${number(flap.rear)} * sin(beat * 0.7), ${number(flap.high)} * 2.4 * (sin(beat) + 0.25), front);
  transformed.x -= sign(position.x) * reach * reach * front * 0.9 * sin(beat) * sin(beat);`;
const COLOUR = `
  vec2 at = vec2(abs(vTurtle.x), vTurtle.z + 0.5);
  float column = at.x / ${number(shell.columns)}, row = at.y / ${number(shell.rows)} + (column > 0.62 ? 0.5 : 0.0), seam = min(abs(column - 0.62) * ${number(shell.columns)}, min(fract(row), 1.0 - fract(row)) * ${number(shell.rows)}), rim = smoothstep(0.84, 0.95, length(vTurtle.xz / vec2(0.37, 0.46)));
  vec3 spots = mottle(vTurtle.xz * 1.9), streaks = mottle(vec2(atan(fract(row) - 0.2, column - 0.62) * 0.9, 0.3));
  vec3 plates = mix(mix(${vector(shell.dark)}, ${vector(shell.amber)}, smoothstep(0.35, 0.8, streaks.g * 0.7 + spots.b * 0.3)), ${vector(shell.seam)}, (1.0 - smoothstep(0.004, 0.013, seam)) * 0.7);
  plates = mix(plates, ${vector(shell.amber)} * 0.8, rim * 0.6);
  vec3 scales = mix(${vector(skin.seam)}, ${vector(skin.dark)}, smoothstep(0.2, 0.42, mottle(vTurtle.xz * 5.3 + vTurtle.y).b));
  diffuseColor.rgb = mix(vTip > 0.5 ? scales : plates, ${vector(skin.belly)}, (1.0 - smoothstep(-0.35, 0.1, normalize(vFlat).y)) * (vTip > 0.5 ? 0.55 : 1.0));`;

export interface Swimmer {
  readonly mesh: THREE.Mesh;
  update(v: number): void;
}

export function turtlePose(path: RealmTools['path'], v: number, into: THREE.Matrix4): THREE.Matrix4 {
  const { way, long } = TURTLE, { point, left, up, forward } = basisAt(path, v, 'down', pose.basis), turn = smoothAt(way.turn, v), climb = smoothAt(way.climb, v);
  pose.ahead.copy(forward).multiplyScalar(Math.cos(turn)).addScaledVector(left, Math.sin(turn)).multiplyScalar(Math.cos(climb)).addScaledVector(up, Math.sin(climb)).normalize();
  pose.side.crossVectors(up, pose.ahead).normalize().applyAxisAngle(pose.ahead, smoothAt(way.roll, v));
  pose.up.crossVectors(pose.ahead, pose.side);
  pose.at.copy(point).addScaledVector(forward, smoothAt(way.along, v)).addScaledVector(left, smoothAt(way.across, v)).addScaledVector(up, smoothAt(way.high, v));
  return into.makeBasis(pose.side, pose.up, pose.ahead).scale(pose.scale.set(long, long, long)).setPosition(pose.at);
}

const pose = { basis: freshBasis(), ahead: new THREE.Vector3(), side: new THREE.Vector3(), up: new THREE.Vector3(), at: new THREE.Vector3(), scale: new THREE.Vector3() };

export function* buildTurtle({ path }: Pick<RealmTools, 'path'>, sea: Sea, pacer: Pacer): Generator<void, Swimmer> {
  const mesh = new THREE.Mesh(yield* paced(turtleShape(), pacer), underWater(new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0 }), sea, {
    key: 'turtle', vertexPars: 'attribute float aTip; varying float vTip; varying vec3 vTurtle, vFlat;', vertex: `${VERTEX}\n  vFlat = normal;`, fragmentPars: 'varying float vTip; varying vec3 vTurtle, vFlat;', colour: `seaCap = 0.5;\n${COLOUR}`, last: 'gl_FragColor.a = 0.04;',
  }));
  mesh.name = 'Sea turtle';
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;
  return {
    mesh,
    update(v) {
      mesh.visible = v > TURTLE.shown[0] && v < TURTLE.shown[1];
      if (!mesh.visible) return;
      turtlePose(path, v, mesh.matrix);
      mesh.matrixWorldNeedsUpdate = true;
    },
  };
}
