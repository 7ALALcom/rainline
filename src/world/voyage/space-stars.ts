import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { HORIZON } from '../../../sim/mirage/horizon.ts';
import { smoothAt, type Keys } from '../../../sim/mirage/voyage.ts';
import { glslNumber as number } from '../mirage/glsl.ts';
import { seededRandom, type Random } from '../random.ts';
import { DOME } from './space-dome.ts';
import { PLANET, type SpaceState } from './space-plan.ts';

export const STARS = {
  seed: 4851,
  count: { desktop: 7200, phone: 3200 },
  distance: 1500,
  faintest: 7.4,
  brightest: -1.2,
  growth: 0.47,
  band: { share: 0.42, wide: 0.17, faint: 1.4 },
  heat: { cool: 2900, usual: 5600, hot: 15000 },
  size: { least: 1.25, grows: 0.36, most: 4.4, tall: 1080 },
  bright: { base: 0.42, most: 7 },
  limb: [14, 85],
  shows: [[2770, 0], [2985, 1], [3400, 1], [3520, 0.4], [3900, 0.28], [4020, 0]],
} as const satisfies Record<string, unknown> & { shows: Keys };

export function starMagnitude(random: Random): number {
  const { faintest, brightest, growth } = STARS, least = 10 ** (growth * (brightest - faintest));
  return faintest + Math.log10(least + (1 - least) * random()) / growth;
}

export function starColour(kelvin: number, into: THREE.Color): THREE.Color {
  const t = kelvin / 100, r = t <= 66 ? 1 : Math.min(1, 1.2929 * Math.max(t - 60, 1) ** -0.1332), g = t <= 66 ? Math.min(1, Math.max(0, 0.39 * Math.log(t) - 0.6318)) : Math.min(1, 1.1299 * Math.max(t - 60, 1) ** -0.0755), b = t >= 66 ? 1 : t <= 19 ? 0 : Math.min(1, Math.max(0, 0.5432 * Math.log(Math.max(t - 10, 1)) - 1.1963));
  return into.setRGB(r ** 2.2, Math.max(g, Math.min(r, b)) ** 2.2, b ** 2.2);
}

export function starField(count: number): { readonly places: Float32Array; readonly colours: Float32Array; readonly sizes: Float32Array } {
  const random = seededRandom(STARS.seed), places = new Float32Array(count * 3), colours = new Float32Array(count * 3), sizes = new Float32Array(count), way = new THREE.Vector3(), colour = new THREE.Color();
  const { band, heat, size, bright } = STARS, galaxy = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...DOME.milkyFrame)).invert();
  for (let i = 0; i < count; i++) {
    const turn = random() * Math.PI * 2, inBand = random() < band.share, low = random() + random() - random() - random(), y = inBand ? low * band.wide * 2 : random() * 2 - 1;
    way.set(Math.sqrt(Math.max(1 - y * y, 0)) * Math.cos(turn), y, Math.sqrt(Math.max(1 - y * y, 0)) * Math.sin(turn)).applyMatrix4(galaxy).normalize().toArray(places, i * 3);
    const magnitude = Math.min(STARS.faintest, starMagnitude(random) + (inBand ? band.faint * random() : 0)), power = 10 ** (-0.4 * (magnitude - 4)), pick = random();
    starColour(pick < 0.34 ? THREE.MathUtils.lerp(heat.cool, heat.usual, random()) : THREE.MathUtils.lerp(heat.usual, heat.hot, random() ** 1.6), colour);
    const grown = Math.min(size.most, size.least + size.grows * Math.max(0, 6 - magnitude)), shine = Math.min(bright.most, bright.base * power * (6 / (grown * grown)) + 0.1);
    colours.set([colour.r * shine, colour.g * shine, colour.b * shine], i * 3);
    sizes[i] = grown;
  }
  return { places, colours, sizes };
}

const { limb, size, distance } = STARS, { moon } = DOME;

const VERTEX = `attribute vec3 aColour;
attribute float aSize;
uniform vec3 uUp, uMoon;
uniform float uHigh, uShown, uTall, uMoonShown;
varying vec3 vColour;
void main(){
  vec3 way = position;
  float r0 = ${number(PLANET.radius)} + uHigh, mu = dot(way, uUp), b = r0 * mu, lowest = mu < 0.0 ? sqrt(max(r0 * r0 - b * b, 0.0)) - ${number(PLANET.radius)} : 1000.0;
  float clear = smoothstep(${number(limb[0])}, ${number(limb[1])}, lowest) * (1.0 - uMoonShown * smoothstep(${number(Math.cos((moon.size + 0.06) * Math.PI / 180))}, ${number(Math.cos((moon.size - 0.04) * Math.PI / 180))}, dot(way, uMoon)));
  vColour = aColour * uShown * clear;
  gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + way * ${number(distance)}, 1.0);
  gl_Position.z = gl_Position.w * 0.9999999;
  gl_PointSize = clear * uShown > 0.004 ? aSize * uTall / ${number(size.tall)} + 1.0 : 0.0;
}`;

const FRAGMENT = `varying vec3 vColour;
void main(){
  vec2 off = gl_PointCoord * 2.0 - 1.0;
  float soft = max(1.0 - dot(off, off), 0.0);
  gl_FragColor = vec4(vColour * soft * soft, 0.0);
}`;

export function buildStars(light: boolean): { readonly points: THREE.Points; update(state: SpaceState): void } {
  const { places, colours, sizes } = starField(light ? STARS.count.phone : STARS.count.desktop), geometry = new THREE.BufferGeometry(), screen = new THREE.Vector2();
  geometry.setAttribute('position', new THREE.BufferAttribute(places, 3));
  geometry.setAttribute('aColour', new THREE.BufferAttribute(colours, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  const uniforms = { uUp: { value: new THREE.Vector3(0, 1, 0) }, uMoon: { value: new THREE.Vector3().fromArray(moon.at).normalize() }, uHigh: { value: 1 }, uShown: { value: 0 }, uTall: { value: 1080 }, uMoonShown: { value: 0 } };
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }));
  points.frustumCulled = false;
  points.renderOrder = 1;
  points.name = 'Stars';
  points.onBeforeRender = (renderer) => { uniforms.uTall.value = renderer.getDrawingBufferSize(screen).y; };
  return {
    points,
    update({ v, up, height }) {
      uniforms.uShown.value = smoothAt(STARS.shows, v) * (1 - smoothstep(HORIZON.arrives, HORIZON.station, v) + smoothstep(HORIZON.window, HORIZON.clears, v));
      uniforms.uMoonShown.value = smoothAt(moon.shows, v);
      uniforms.uUp.value.copy(up);
      uniforms.uHigh.value = height;
      points.visible = uniforms.uShown.value > 0.002;
    },
  };
}
