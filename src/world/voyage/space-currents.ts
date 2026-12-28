import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { HORIZON, streamLift, streamWidth } from '../../../sim/mirage/horizon.ts';
import { starDensity } from '../../render/quality/stellar-detail.ts';
import { seededRandom } from '../random.ts';
import { basisAt, besidePath, freshBasis, mirrored, type RealmLight, type RealmTools, type RealmView } from './realm.ts';

export const CURRENT = {
  from: 3720, to: 3890, under: 2.7, width: 4.8, seed: 86211, specks: { phone: 410, desktop: 880 },
  fadeIn: [3720, 3744], fadeOut: [3850, 3884],
  hot: [1, 0.49, 0.16], cool: [0.12, 0.54, 1], copper: [1.1, 0.76, 0.65],
} as const;

const VERTEX = `
attribute vec3 lane;
varying vec3 along;
void main(){
  along = lane;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = `
uniform sampler2D tBillow;
uniform float uVoyageTime, uMetres, uGain;
varying vec3 along;
void main(){
  float x = along.x, z = along.y, side = along.z;
  float ahead = z - uMetres;
  float s = z * 0.053 + uVoyageTime * 0.53;
  float g = texture2D(tBillow, vec2(0.26 * x, s * 0.06)).g;
  float a = x + 0.093 * (g - 0.5) + 0.034 * sin(s + 4.0 * x);
  float n = texture2D(tBillow, vec2(1.2 * a, s * 0.063)).g;
  float silk = exp2((n + g - 1.0) * 4.2);
  float aa = max(0.004, fwidth(a));
  float vein = abs(abs(a) - 0.38);
  float beam = exp(-vein / max(aa, 0.009)) * min(1.0, 0.012 / aa);
  float wave = sin(1.7 * s + x * 5.0) * 0.35 + 0.65;
  float glow = exp(-vein * 9.0) * (0.18 + silk * 0.22) + (1.0 + silk) * beam * wave;
  float trail = (1.0 - smoothstep(0.46, 1.0, abs(x))) * (0.04 + silk * wave * 0.14);
  vec3 dye = side > 0.0 ? vec3(0.038,0.54,1.0) : vec3(1.0,0.28,0.045);
  float fade = smoothstep(3720.0, 3740.0, z) * (1.0 - smoothstep(3868.0,3890.0,z)) * (1.0 - smoothstep(44.0, 94.0, ahead));
  vec3 shine = dye * (glow + trail) + vec3(0.55,0.8,1.0) * beam;
  gl_FragColor = vec4(shine * fade * uGain, 0.0);
}`;

function ribbons({ path }: RealmTools): THREE.BufferGeometry {
  const { from, to, width, under } = CURRENT, basis = freshBasis(), spot = new THREE.Vector3();
  const points: number[] = [], lanes: number[] = [], order: number[] = [];
  for (const side of [-1, 1]) {
    for (let v: number = from; v <= to; v++) {
      basisAt(path, v, 'home', basis);
      const x = side * streamWidth(v), y = streamLift(v, x) - under, i = points.length / 3;
      for (const edge of [-1, 1]) {
        besidePath(basis, x + edge * width, y, 0, spot);
        points.push(spot.x, spot.y, spot.z);
        lanes.push(edge, v, side);
      }
      if (v > from) order.push(i - 2, i - 1, i, i, i - 1, i + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('lane', new THREE.Float32BufferAttribute(lanes, 3));
  geometry.setIndex(order);
  return geometry;
}

const DUST = `
uniform float uGain, uVoyageTime;
uniform mat3 uPath;
attribute vec4 orbit;
varying vec3 energy;
varying vec2 here;
void main(){
  float a = orbit.x + uVoyageTime * 0.38;
  float z = mod(orbit.y - uVoyageTime * 27.0, 70.0);
  float lengthwise = z + position.y * (0.58 + orbit.w);
  float twist = a + position.y * 0.009;
  float across = orbit.z + position.x * 0.054;
  vec3 p = mat3(viewMatrix) * uPath * vec3(across * vec2(sin(twist),cos(twist)), lengthwise);
  gl_Position = projectionMatrix * vec4(p, 1.0);
  vec3 dye = mix(vec3(0.27,0.77,1.0),vec3(1.0,0.54,0.24),orbit.w);
  energy = dye * (1.0 - smoothstep(22.0,70.0,z)) * smoothstep(2.0,7.0,z) * uGain;
  here = position.xy;
}`;

const SPARK = `
varying vec3 energy;
varying vec2 here;
void main(){
  float r = dot(here,here);
  gl_FragColor = vec4(energy * (exp(-r * 2.6) + 2.4 * exp(-r * 13.0)),0.0);
}`;

function dust(light: boolean): THREE.InstancedBufferGeometry {
  const { seed, specks } = CURRENT, random = seededRandom(seed), count = light ? specks.phone : specks.desktop;
  const geometry = new THREE.InstancedBufferGeometry(), orbit = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) orbit.set([random() * Math.PI * 2, random() * 70, 4 + random() * 25, random()], 4 * i);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0], 3));
  geometry.setAttribute('orbit', new THREE.InstancedBufferAttribute(orbit, 4));
  geometry.setIndex([0,1,2,2,3,0]);
  geometry.instanceCount = count;
  return geometry;
}

export function buildCurrents(tools: RealmTools, billow: THREE.Texture) {
  const { path, uniforms } = tools, { uVoyageTime, uMetres, uGlowAt, uGlowColour } = uniforms, gain = { value: 0 };
  const glow = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, side: THREE.DoubleSide, forceSinglePass: true };
  const trails = mirrored(new THREE.Mesh(ribbons(tools), new THREE.ShaderMaterial({
    ...glow, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { uVoyageTime, uMetres, uGain: gain, tBillow: { value: billow } },
  })));
  const direction = new THREE.Matrix3();
  const sparks = new THREE.Mesh(dust(tools.light), new THREE.ShaderMaterial({
    ...glow, vertexShader: DUST, fragmentShader: SPARK, uniforms: { uVoyageTime, uGain: gain, uPath: { value: direction } },
  }));
  trails.name = 'Tidal currents';
  sparks.name = 'Stretched starlight';
  sparks.frustumCulled = false;
  const blueSide = new THREE.Vector3().set(...CURRENT.cool);
  const basis = freshBasis(), spot = new THREE.Vector3(), tint = new THREE.Color();
  return {
    trails, sparks,
    update({ v, seconds }: RealmView, light: RealmLight) {
      const { station, crossing, window, clears } = HORIZON;
      const amber = smoothstep(station - 90, crossing, v), blue = smoothstep(crossing - 15, crossing + 30, v);
      const daylight = smoothstep(window, clears, v);
      gain.value = smoothstep(...CURRENT.fadeIn, v) * (1 - smoothstep(...CURRENT.fadeOut, v));
      sparks.geometry.instanceCount = Math.round(starDensity.value * (tools.light ? CURRENT.specks.phone : CURRENT.specks.desktop));
      sparks.visible = trails.visible = gain.value > 0.001;
      uGlowColour.value[0]?.setScalar(0);
      uGlowColour.value[1]?.setScalar(0);
      if (!amber) return;
      light.sunColour.lerp(tint.setRGB(...CURRENT.hot), amber * 0.75);
      light.sunColour.lerp(tint.setRGB(...CURRENT.cool), blue * 0.9);
      light.sunColour.lerp(tint.setRGB(...CURRENT.copper), daylight);
      if (daylight >= 1) return;
      basisAt(path, v, 'home', basis);
      const { left, up, forward } = basis;
      direction.set(left.x, up.x, forward.x, left.y, up.y, forward.y, left.z, up.z, forward.z);
      for (let i = 0; i < 2; i++) {
        const sign = i === 0 ? 1 : -1, at = uGlowAt.value[i], colour = uGlowColour.value[i];
        if (!at || !colour) continue;
        const lift = 3 * Math.sin(seconds * 2.9);
        besidePath(basis, 8 * sign, sign * (lift + 2), 4, spot);
        at.set(spot.x, spot.y, spot.z, 25);
        colour.set(...CURRENT.hot).lerp(blueSide, i === 0 ? blue : 0).multiplyScalar(5.2 * amber * (1 - daylight));
      }
    },
  };
}
