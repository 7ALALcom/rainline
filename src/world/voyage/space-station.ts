import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { smoothAt, type Keys } from '../../../sim/mirage/voyage.ts';
import { basisAt, freshBasis, type RealmTools } from './realm.ts';
import { ADDS_LIGHT } from './space-lights-on.ts';
import { stationParts, boxShape, type StationParts } from './space-station-shapes.ts';
import { stationSkins } from './space-station-finish.ts';

export const STATION_AT = {
  v: 3652,
  across: 23.6,
  high: 12.4,
  ahead: [[2950, 1290], [3140, 430], [3400, 140], [3560, 50], [3652, 0], [3760, -58], [3900, -150], [4050, -430]],
  shows: [2950, 4050],
  shades: 3664,
  lamps: { size: 1.5, least: 2.4, every: 0.62, red: [3.4, 0.22, 0.08], green: [0.3, 2.8, 0.7], white: [2.6, 2.7, 2.8] },
} as const satisfies Record<string, unknown> & { ahead: Keys };

export interface Station {
  readonly group: THREE.Group;
  readonly lamps: THREE.Points;
  readonly triangles: number;
  update(v: number, seconds: number): void;
}

export function stationPlace(path: RealmTools['path'], into = new THREE.Matrix4()): THREE.Matrix4 {
  const { v, across, high } = STATION_AT, basis = basisAt(path, v, 'home', freshBasis());
  const out = basis.left.clone().multiplyScalar(across).addScaledVector(basis.up, high), z = basis.forward.clone().normalize(), y = out.clone().addScaledVector(z, -out.dot(z)).normalize(), x = new THREE.Vector3().crossVectors(y, z);
  return into.makeBasis(x, y, z).setPosition(basis.point.clone().add(out));
}

const LAMP_VERTEX = `attribute vec3 aColour;
attribute float aBeat;
uniform float uClock, uTall;
varying vec3 vColour;
void main(){
  float turn = fract(uClock * ${STATION_AT.lamps.every} + aBeat), pulse = smoothstep(0.0, 0.07, turn) * (1.0 - smoothstep(0.1, 0.42, turn));
  vec4 seen = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * seen;
  float size = ${STATION_AT.lamps.size} * projectionMatrix[1][1] * uTall * 0.5 / max(-seen.z, 1.0);
  vColour = aColour * pulse * min(1.0, 0.25 + size / 12.0);
  gl_PointSize = max(size, ${STATION_AT.lamps.least});
}`;

const LAMP_FRAGMENT = `varying vec3 vColour;
void main(){
  vec2 off = gl_PointCoord * 2.0 - 1.0;
  float r = dot(off, off), soft = max(1.0 - r, 0.0);
  gl_FragColor = vec4(vColour * (soft * soft * soft * 0.35 + exp(-r * 42.0) * 2.0), 0.0);
}`;

function lampPoints(lamps: StationParts['lamps'], uniforms: { uClock: THREE.IUniform<number>; uTall: THREE.IUniform<number> }): THREE.Points {
  const geometry = new THREE.BufferGeometry(), screen = new THREE.Vector2();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(lamps.flatMap(({ at }) => [...at]), 3));
  geometry.setAttribute('aColour', new THREE.Float32BufferAttribute(lamps.flatMap(({ kind }) => [...STATION_AT.lamps[kind]]), 3));
  geometry.setAttribute('aBeat', new THREE.Float32BufferAttribute(lamps.map(({ beat }) => beat), 1));
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({ uniforms, vertexShader: LAMP_VERTEX, fragmentShader: LAMP_FRAGMENT, ...ADDS_LIGHT }));
  points.onBeforeRender = (renderer) => { uniforms.uTall.value = renderer.getDrawingBufferSize(screen).y; };
  points.renderOrder = 6;
  return points;
}

function railShape(): THREE.BufferGeometry {
  const bar = new THREE.CylinderGeometry(0.022, 0.022, 0.96, 6).rotateX(Math.PI / 2).translate(0.12, 0, 0), posts = [-0.42, 0.42].map((z) => new THREE.CylinderGeometry(0.017, 0.024, 0.13, 5).rotateZ(Math.PI / 2).translate(0.06, 0, z)), merged = mergeGeometries([bar, ...posts], false);
  if (!merged) throw new Error('a handrail does not fit together');
  return merged;
}

export async function* buildStation(tools: RealmTools): AsyncGenerator<void, Station> {
  const group = new THREE.Group(), skins = await stationSkins(tools), parts = yield* stationParts(tools.light), uniforms = { uClock: { value: 0 }, uTall: { value: 1080 } };
  const casts: THREE.Mesh[] = [];
  let triangles = 0;
  const put = (mesh: THREE.Mesh, count = 1): void => {
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    triangles += (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3 * count;
    casts.push(mesh);
    group.add(mesh);
  };
  const many = (geometry: THREE.BufferGeometry, material: THREE.Material, places: readonly THREE.Matrix4[]): void => {
    const mesh = new THREE.InstancedMesh(geometry, material, places.length);
    places.forEach((place, i) => { mesh.setMatrixAt(i, place); });
    mesh.computeBoundingSphere();
    put(mesh, places.length);
  };
  for (const [finish, geometry] of parts.solid) put(new THREE.Mesh(geometry, skins.solid[finish]));
  yield;
  many(new THREE.CylinderGeometry(1, 1, 1, tools.light ? 4 : 6, 1, true).rotateX(Math.PI / 2), skins.strut, parts.struts);
  yield;
  many(railShape(), skins.rail, parts.rails);
  many(boxShape(1, 1, 1, 2.4), skins.box, parts.boxes);
  put(new THREE.Mesh(parts.wings, skins.wing));
  put(new THREE.Mesh(parts.panes, skins.pane));
  const lamps = lampPoints(parts.lamps, uniforms);
  const place = stationPlace(tools.path), home = new THREE.Vector3().setFromMatrixPosition(place), way = new THREE.Vector3().setFromMatrixColumn(place, 2);
  group.matrix.copy(place);
  group.matrixAutoUpdate = false;
  group.add(lamps);
  group.name = 'Space station';
  group.updateMatrixWorld(true);
  yield;
  return {
    group, lamps, triangles,
    update(v, seconds) {
      group.visible = v > STATION_AT.shows[0] && v < STATION_AT.shows[1];
      if (!group.visible) return;
      uniforms.uClock.value = seconds;
      for (const mesh of casts) mesh.castShadow = v < STATION_AT.shades;
      group.matrix.setPosition(home.x + way.x * smoothAt(STATION_AT.ahead, v), home.y + way.y * smoothAt(STATION_AT.ahead, v), home.z + way.z * smoothAt(STATION_AT.ahead, v));
      group.updateMatrixWorld(true);
    },
  };
}
