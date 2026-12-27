import * as THREE from 'three';
import { clamp } from '../../../sim/math.ts';
import { linearAt, smoothAt, type Keys } from '../../../sim/mirage/voyage.ts';
import { loadModel } from '../../render/models.ts';
import { fillTexture } from '../../render/pictures.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { basisAt, freshBasis, type RealmTools } from './realm.ts';
import { ADDS_LIGHT } from './space-lights-on.ts';
import { litByVoyage } from './voyage-light.ts';

export const ROCKET = {
  folder: 'mirage/launch/',
  v: 3236,
  across: -50,
  high: 7,
  ahead: [[2960, 980], [3060, 250], [3150, 74], [3236, 8], [3320, -52], [3420, -150], [3520, -400]],
  shows: [2960, 3520],
  burns: [[2960, 0], [3010, 1], [3470, 1], [3520, 0]],
  anisotropy: 8,
  rolls: 0.0045,
  leans: 0.07,
  foot: -2.5,
  tail: { reach: 26, colour: [5.2, 3.1, 1.7] },
  plume: { long: 210, wide: 78, throat: 2.2, opens: 0.31, fades: 13, core: [15, 10.5, 6.2], gas: [0.5, 0.62, 0.78], gasFades: 62, sheath: [1.6, 0.72, 0.28], knots: [3.6, 9], flicker: [41, 67, 0.06] },
  glow: { size: 26, colour: [1, 0.72, 0.42], bright: 1.7 },
} as const satisfies Record<string, unknown> & { ahead: Keys; burns: Keys };

const { plume, tail, glow } = ROCKET;

export interface Rocket {
  readonly group: THREE.Group;
  readonly overlays: readonly THREE.Object3D[];
  update(v: number, seconds: number): void;
}

export function rocketPlace(path: RealmTools['path']): THREE.Matrix4 {
  const basis = basisAt(path, ROCKET.v, 'home', freshBasis()), nose = basis.forward.clone().addScaledVector(basis.left, ROCKET.leans).normalize(), x = basis.left.clone().addScaledVector(nose, -basis.left.dot(nose)).normalize(), z = new THREE.Vector3().crossVectors(x, nose);
  return new THREE.Matrix4().makeBasis(x, nose, z).setPosition(basis.point.clone().addScaledVector(basis.left, ROCKET.across).addScaledVector(basis.up, ROCKET.high));
}

const PLUME_VERTEX = `varying vec2 vOn;
void main(){
  vec3 from = (modelMatrix * vec4(0.0, ${number(ROCKET.foot)}, 0.0, 1.0)).xyz, back = -normalize(modelMatrix[1].xyz), view = normalize(cameraPosition - from), across = cross(back, view);
  across /= max(length(across), 0.2);
  float down = (position.y * 0.5 + 0.5) * ${number(plume.long)};
  vOn = vec2(position.x * ${number(plume.wide)}, down);
  gl_Position = projectionMatrix * viewMatrix * vec4(from + back * down + across * vOn.x, 1.0);
}`;

const PLUME_FRAGMENT = `uniform float uClock, uBurn;
varying vec2 vOn;
void main(){
  float down = vOn.y, x = abs(vOn.x), wide = ${number(plume.throat)} + down * ${number(plume.opens)}, away = x / wide, near = ${number(plume.throat)} * (0.55 + 0.32 * exp(-down / 9.0)) + down * 0.045;
  float beat = 1.0 + ${number(plume.flicker[2])} * (sin(uClock * ${number(plume.flicker[0])}) + sin(uClock * ${number(plume.flicker[1])} + down * 0.4)), edge = 1.0 - smoothstep(0.72, 1.0, max(x / ${number(plume.wide)}, down / ${number(plume.long)}));
  float core = exp(-pow(max(x / near, 0.0), 2.0)) * exp(-down / ${number(plume.fades)}), knot = 0.72 + 0.28 * cos(down / ${number(plume.knots[0])} * 6.2831853) * exp(-down / ${number(plume.knots[1])});
  float gas = exp(-away * away * 2.2) * exp(-down / ${number(plume.gasFades)}) / (1.0 + down / 16.0), shell = exp(-pow(max(abs(away - 0.92) / 0.2, 0.0), 2.0)) * exp(-down / ${number(plume.gasFades * 0.8)}) / (1.0 + down / 12.0) * 0.45;
  vec3 colour = ${vector(plume.core)} * core * knot + ${vector(plume.sheath)} * exp(-pow(max(x / (near * 2.4), 0.0), 2.0)) * exp(-down / ${number(plume.fades * 1.9)}) + ${vector(plume.gas)} * (gas + shell);
  gl_FragColor = vec4(colour * beat * edge * uBurn * smoothstep(0.0, 0.8, down), 0.0);
}`;

const GLOW_VERTEX = `varying vec2 vAt;
void main(){
  vec3 middle = (modelMatrix * vec4(0.0, ${number(ROCKET.foot - 2)}, 0.0, 1.0)).xyz, right = vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x), up = vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y);
  vAt = position.xy;
  gl_Position = projectionMatrix * viewMatrix * vec4(middle + (right * position.x + up * position.y) * ${number(glow.size)}, 1.0);
}`;

const GLOW_FRAGMENT = `uniform float uBurn;
varying vec2 vAt;
void main(){
  float r = length(vAt), soft = max(1.0 - r, 0.0);
  gl_FragColor = vec4(${vector(glow.colour)} * (exp(-r * 9.0) + 0.12 * exp(-r * 3.0)) * soft * ${number(glow.bright)} * uBurn, 0.0);
}`;

export async function* buildRocket(tools: RealmTools): AsyncGenerator<void, Rocket | null> {
  if (tools.light) return null;
  const { folder } = ROCKET, picture = (file: string, space: string): { readonly texture: THREE.Texture; readonly loaded: Promise<void>; readonly sent: Promise<void> } => {
    const texture = new THREE.Texture();
    texture.flipY = false;
    texture.colorSpace = space;
    texture.anisotropy = ROCKET.anisotropy;
    return { texture, ...fillTexture(texture, folder + file) };
  };
  const colour = picture('stack-colour.webp', THREE.SRGBColorSpace), orm = picture('stack-orm.webp', THREE.NoColorSpace), [model] = await Promise.all([loadModel(`${folder}launch.glb`), colour.loaded, orm.loaded, colour.sent, orm.sent]);
  yield;
  const found = model.scene.getObjectByName('ship');
  if (!(found instanceof THREE.Mesh)) throw new Error('the launch model has no ship');
  const burn = { value: 0 }, clock = { value: 0 }, uniforms = { uBurn: burn, uClock: clock }, group = new THREE.Group(), geometry: THREE.BufferGeometry = found.geometry;
  geometry.computeBoundingSphere();
  const material = litByVoyage(new THREE.MeshStandardMaterial({ map: colour.texture, aoMap: orm.texture, roughnessMap: orm.texture, metalnessMap: orm.texture, roughness: 1, metalness: 1 }), tools.uniforms, {
    key: 'space-rocket', uniforms: { uBurn: burn }, vertexPars: 'varying float vHull;', vertex: 'vHull = position.y;', fragmentPars: 'uniform float uBurn; varying float vHull;',
    glow: `totalEmissiveRadiance += diffuseColor.rgb * ${vector(tail.colour)} * uBurn * exp(-max(vHull - (${number(ROCKET.foot)}), 0.0) / ${number(tail.reach)} * 4.0);`,
  });
  const ship = new THREE.Mesh(geometry, material), flame = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, 1, 12), new THREE.ShaderMaterial({ uniforms, vertexShader: PLUME_VERTEX, fragmentShader: PLUME_FRAGMENT, side: THREE.DoubleSide, ...ADDS_LIGHT })), shine = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms, vertexShader: GLOW_VERTEX, fragmentShader: GLOW_FRAGMENT, ...ADDS_LIGHT }));
  const place = rocketPlace(tools.path), home = new THREE.Vector3().setFromMatrixPosition(place), nose = new THREE.Vector3().setFromMatrixColumn(place, 1), roll = new THREE.Matrix4();
  ship.name = 'Rocket from the coast';
  flame.name = 'Flame of the rocket';
  shine.name = 'Glow of the rocket';
  flame.frustumCulled = shine.frustumCulled = false;
  flame.renderOrder = 14;
  shine.renderOrder = 15;
  group.matrixAutoUpdate = false;
  group.add(ship, flame, shine);
  yield;
  return {
    group, overlays: [flame, shine],
    update(v, seconds) {
      group.visible = v > ROCKET.shows[0] && v < ROCKET.shows[1];
      if (!group.visible) return;
      const ahead = smoothAt(ROCKET.ahead, v);
      burn.value = clamp(linearAt(ROCKET.burns, v), 0, 1);
      clock.value = seconds;
      group.matrix.copy(place).multiply(roll.makeRotationY(v * ROCKET.rolls)).setPosition(home.x + nose.x * ahead, home.y + nose.y * ahead, home.z + nose.z * ahead);
      group.updateMatrixWorld(true);
    },
  };
}
