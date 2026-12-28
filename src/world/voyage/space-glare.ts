import * as THREE from 'three';
import { clamp, smoothstep } from '../../../sim/math.ts';
import { smoothAt, type Keys } from '../../../sim/mirage/voyage.ts';
import { glslNumber as number } from '../mirage/glsl.ts';
import type { RealmView } from './realm.ts';
import type { SpaceState } from './space-plan.ts';
import { ADDS_LIGHT } from './space-lights-on.ts';

export const GLARE = {
  distance: 60,
  wide: 74,
  bright: [[2600, 0], [3370, 0], [3398, 0.86], [3450, 0.76], [3560, 0.57], [3900, 0.38], [4060, 0]],
  seen: [-0.75, 0.55],
  body: { ahead: -0.2, up: 0.75, radius: [0.55, 1.9] },
  core: { size: 0.0016, bright: 0.09 },
  veil: { tight: 7.5, bright: 0.2 },
  rays: { count: 7, thin: 260, long: 6.5, bright: 0.42, turn: 0.31 },
  streak: { thin: 480, long: 3.1, bright: 0.24 },
  gold: [1, 0.62, 0.27],
  white: [1, 0.95, 0.88],
  whitens: [0.4, 7],
} as const satisfies Record<string, unknown> & { bright: Keys };

const { core, veil, rays, streak } = GLARE;

const VERTEX = `varying vec2 vAt;
uniform vec3 uTo;
void main(){
  vec3 right = vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x), up = vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y);
  vAt = position.xy;
  gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + uTo * ${number(GLARE.distance)} + (right * position.x + up * position.y) * ${number(GLARE.wide)}, 1.0);
}`;

const FRAGMENT = `varying vec2 vAt;
uniform vec3 uTint;
uniform float uSeen;
void main(){
  float r = length(vAt), edge = (1.0 - smoothstep(0.55, 1.0, r));
  float glow = ${number(core.bright)} * ${number(core.size)} / (r * r + ${number(core.size)}) * 6.0 + ${number(veil.bright)} * exp(-r * ${number(veil.tight)});
  float beams = 0.0;
  for (int i = 0; i < ${rays.count}; i++) {
    float turn = float(i) * ${number(Math.PI / rays.count)} + ${number(rays.turn)} + 0.13 * sin(float(i) * 4.7), away = abs(dot(vAt, vec2(-sin(turn), cos(turn)))), along = abs(dot(vAt, vec2(cos(turn), sin(turn))));
    beams += exp(-away * ${number(rays.thin)} / (1.0 + along * 5.0)) * exp(-along * ${number(rays.long)} * (1.0 + 0.7 * sin(float(i) * 2.9))) * (0.55 + 0.45 * sin(float(i) * 7.3 + 1.0));
  }
  float line = exp(-abs(vAt.y) * ${number(streak.thin)} / (1.0 + abs(vAt.x) * 3.0)) * exp(-abs(vAt.x) * ${number(streak.long)});
  vec3 colour = uTint * (glow + beams * ${number(rays.bright)} * 0.3) + mix(uTint, vec3(0.75, 0.88, 1.0), 0.35) * line * ${number(streak.bright)};
  gl_FragColor = vec4(colour * edge * uSeen, 0.0);
}`;

const toBody = new THREE.Vector3(), side = new THREE.Vector3(), gold = new THREE.Color(...GLARE.gold), white = new THREE.Color(...GLARE.white);

export function sunSeen(eye: THREE.Vector3, sun: THREE.Vector3, craft: THREE.Matrix4, overLimb: number): number {
  const { body, seen } = GLARE;
  toBody.set(0, body.up, body.ahead).applyMatrix4(craft).sub(eye);
  const along = toBody.dot(sun), limb = smoothstep(seen[0], seen[1], overLimb);
  if (along <= 0) return limb;
  return limb * (0.25 + 0.75 * smoothstep(body.radius[0], body.radius[1], side.copy(toBody).addScaledVector(sun, -along).length()));
}

export function buildGlare(): { readonly mesh: THREE.Mesh; update(state: SpaceState, view: Pick<RealmView, 'eye' | 'craft'>): void } {
  const uniforms = { uTo: { value: new THREE.Vector3(0, 0, 1) }, uTint: { value: new THREE.Color() }, uSeen: { value: 0 } };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, ...ADDS_LIGHT, depthTest: false }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 40;
  mesh.name = 'Sun glare';
  return {
    mesh,
    update({ v, sun, overLimb }, { eye, craft }) {
      const bright = Math.max(0, smoothAt(GLARE.bright, v));
      mesh.visible = bright > 0.002;
      if (!mesh.visible) return;
      uniforms.uTo.value.copy(sun);
      uniforms.uSeen.value = bright * sunSeen(eye, sun, craft, overLimb);
      uniforms.uTint.value.copy(gold).lerp(white, clamp((overLimb - GLARE.whitens[0]) / (GLARE.whitens[1] - GLARE.whitens[0]), 0, 1));
    },
  };
}
