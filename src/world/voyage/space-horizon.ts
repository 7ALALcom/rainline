import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { HORIZON } from '../../../sim/mirage/horizon.ts';
import { starDensity } from '../../render/quality/stellar-detail.ts';
import { basisAt, freshBasis, type RealmTools, type RealmView } from './realm.ts';

export const OPTICS = {
  approach: [3480, 3600], transit: [3712, 3744], emerging: [3812, 3898],
  angle: -0.24, above: 0.023, size: 17, room: 5,
  moonAt: 3890, moonSide: 0.265, moonHeight: 0.14,
} as const;

export function buildLens({ path }: RealmTools) {
  const { approach, transit, emerging, angle, above, room, size, moonAt, moonSide, moonHeight } = OPTICS;
  const basis = freshBasis(), well = basisAt(path, HORIZON.crossing, 'home', freshBasis()), home = basisAt(path, moonAt, 'home', freshBasis());
  const axis = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), stage = new THREE.Vector4();
  const moons = home.forward.clone().addScaledVector(home.left, moonSide).addScaledVector(home.up, moonHeight).normalize();
  const uniforms = { uStellar: starDensity, uPole: { value: axis }, uWest: { value: side }, uNorth: { value: up }, uTwins: { value: moons }, uLens: { value: stage }, uFlow: { value: 0 } };
  return {
    uniforms,
    update({ v, eye, seconds }: RealmView) {
      const shown = smoothstep(...approach, v), through = smoothstep(...transit, v), open = smoothstep(...emerging, v);
      const radius = size / Math.max(room, HORIZON.crossing - v + room);
      stage.set(shown, radius, through, open);
      uniforms.uFlow.value = seconds;
      if (!shown) return;
      basisAt(path, v, 'home', basis);
      axis.copy(well.point).sub(eye).normalize().lerp(basis.forward, smoothstep(3620, 3710, v)).addScaledVector(basis.up, above * (1 - through)).normalize();
      side.crossVectors(basis.up, axis).normalize().applyAxisAngle(axis, angle);
      up.crossVectors(axis, side).normalize();
    },
  };
}

export const LENS_GLSL = `
uniform vec3 uPole, uWest, uNorth, uTwins;
uniform vec4 uLens;
uniform float uFlow, uStellar;

vec3 deflected(vec3 ray, out vec2 plane){
  float z = dot(ray, uPole);
  plane = vec2(dot(ray, uWest), dot(ray, uNorth)) / max(0.04, z);
  if (uLens.x < 0.001 || uLens.z >= 1.0 || z <= 0.04) return ray;
  float radius = uLens.y;
  float r = length(plane) / radius;
  float kick = atan(radius) * (1.12 / max(1.0, r) + 0.63 * log(1.0 + 0.43 / max(0.006, r - 1.0)));
  float turn = atan(length(plane)) - kick * (1.0 - smoothstep(4.0, 7.0, r)) * uLens.x;
  vec3 radial = uWest * plane.x + uNorth * plane.y;
  vec3 bent = uPole * cos(turn) + radial * (sin(turn) / max(0.0001, length(plane)));
  return r < 0.91 ? uPole : normalize(bent);
}

float hNoise(vec2 p, float level){
  return textureLod(tBillow, p, level).g;
}

float orbitDust(float r, float theta, float lod){
  float t = uFlow * 0.12;
  vec2 uv = vec2(theta / (2.0 * PI) - t - 0.44 * log(max(0.4, r)), r * 0.51);
  float grain = hNoise(uv, lod) * 0.52 + hNoise(uv * vec2(2.0, 3.5) + vec2(t * 0.34, 0.01), lod + 0.7) * 0.32
    + (uStellar > 0.55 ? hNoise(uv * vec2(3.0, 8.0) - vec2(t * 0.48, 0.2), lod + 1.5) : 0.5) * 0.16;
  float threads = sin(r * 94.0 + 5.0 * grain + sin(theta * 3.0 - 2.0 * t));
  return exp2(6.0 * (grain - 0.5)) * (1.0 + 0.22 * threads * (1.0 - smoothstep(0.0, 2.5, lod)));
}

vec3 corona(vec2 p, vec3 sky, float aa){
  float r = length(p);
  if (r > 7.0) return sky;
  float safe = max(0.0001, r), x = p.x / safe, y = p.y / safe;
  float edge = abs(r - 1.0);
  float theta = atan(p.y, p.x + 0.00001);
  float lod = clamp(log2(aa * 110.0), 0.0, 3.0);
  float lean = 0.16 + 0.025 * sin(uFlow * 0.56);
  float belt = length(vec2(p.x, p.y / lean));
  float front = smoothstep(1.42, 2.25, belt) * exp(-max(0.0, belt - 2.3) * 1.1) * (1.0 - smoothstep(5.1, 6.9, belt));
  float dust = orbitDust(belt, atan(p.y, p.x * lean + 0.00001), lod + 0.5);
  float close = 1.0 - smoothstep(-0.065, 0.065, p.y);
  float ringWidth = mix(0.065, 0.27, smoothstep(-0.07, 0.3, y)) * (1.08 - 0.47 * abs(x));
  float back = max(0.0, r - 1.0) / ringWidth;
  float farDust = orbitDust(1.9 + 0.73 * back, -theta, lod + 0.6);
  float veil = exp(-back * 1.08) * smoothstep(0.02, 0.33, back);
  float pillar = smoothstep(1.0-aa, 1.0+aa, r);
  float glare = (1.0 + 0.52 * x) * (0.88 + 0.12 * sin(2.0 * theta - uFlow));
  float gas = (front * (close + 0.21 * (1.0 - close) * pillar) * dust + 1.2 * veil * farDust) * glare;
  float photon = exp(-edge / max(0.012, aa)) * min(1.0, 0.016 / aa);
  vec3 fire = mix(vec3(1.0, 0.16, 0.036), vec3(1.0, 0.58, 0.23), clamp(0.5 + 0.25 * x - 0.12 * (belt - 2.0), 0.0, 1.0));
  float haze = 0.08 * exp(-edge * 2.1) * pillar + 0.025 * pillar * exp(-abs(p.y) * 2.1 - abs(p.x) * 0.37);
  vec3 disk = (fire * (0.92 + 0.41 * gas) + vec3(0.085,0.048,0.04) * gas) * gas;
  disk += vec3(1.0, 0.68, 0.36) * (photon * 2.65 + exp(-edge * 17.0) * 0.43) * (0.68 + glare * 0.5);
  return sky * pillar * exp(-gas * 3.3 - 0.65 * exp(-edge * 2.1)) + disk + vec3(1.0,0.305,0.09) * haze * glare;
}

vec3 passage(vec2 plane, vec3 sky){
  float radius = length(plane);
  float angle = atan(plane.y, plane.x + 0.00001) / (2.0 * PI);
  float z = log(max(0.014, radius)), t = uFlow * 0.29;
  float wrap = angle + z * 0.18 + 0.084 * sin(3.0 * z - t * 1.5) + t * 0.13;
  vec2 uv = vec2(wrap, z * 0.23 - t);
  float cloud = hNoise(uv, 1.4);
  uv.x += 0.024 * cloud;
  float line = hNoise(uv * vec2(4.0, 0.64) + 0.05, 1.3);
  float thread = uStellar > 0.4 ? hNoise(uv * vec2(8.0, 0.74) - t * 0.04, 1.45) : mix(cloud, line, 0.5);
  float flares = 0.53 + 0.47 * cos(4.0 * PI * wrap + cloud * 3.4 + z * 0.52);
  float blue = smoothstep(-0.6, 0.6, sin(2.0 * PI * wrap + 0.35 * z + cloud * 1.9));
  vec3 ink = mix(vec3(1.0, 0.235, 0.064), vec3(0.022, 0.57, 1.0), blue);
  float fog = exp2(7.0 * (cloud * 0.44 + line * 0.38 + thread * 0.18 - 0.57));
  float stream = exp2(9.0 * (thread * 0.6 + line * 0.4 - 0.68));
  float light = (0.17 * fog + 0.32 * stream * flares) * (0.12 + flares * flares);
  vec3 dust = ink * light + vec3(0.36, 0.6, 1.0) * fog * 0.026 + light * light * 0.24;
  float mouth = 0.02 + uLens.w * uLens.w * 2.55;
  float delta = radius - mouth;
  float rim = exp(-abs(delta) * 19.0) * (0.42 + fog);
  float glow = exp(-abs(delta) * 4.4) * (0.2 + 0.58 * uLens.w);
  vec3 water = vec3(0.14,0.5,0.72);
  float opened = 1.0 - smoothstep(-0.04, 0.12, delta);
  return mix(dust, sky, opened * smoothstep(0.0, 0.2, uLens.w)) + water * (rim + glow);
}

vec3 twin(vec3 ray, vec3 axis, float radius, vec3 hue){
  vec3 left = normalize(cross(vec3(0.0, 1.0, 0.0), axis));
  vec2 at = vec2(dot(ray, left), dot(ray, cross(axis, left))) / radius;
  if (dot(ray, axis) <= 0.0 || dot(at,at) >= 1.0) return vec3(0.0);
  vec2 uv = vec2(-at.x, at.y) * 0.5 + 0.5;
  float texel = textureLod(tMoon, uv, 0.0).r;
  return hue * (texel * texel + 0.006) * (1.0 - smoothstep(0.96, 1.0, length(at)));
}

vec3 beyondWell(vec3 sky, vec3 ray, bool hits, float mu, float r0){
  float sea = smoothstep(0.01, 0.36, (sky.b - sky.r) / (0.15 + sky.b));
  vec3 ocean = vec3(sky.r * 0.52, sky.g * 1.2 + sky.b * 0.4, sky.b * 0.90);
  vec3 land = vec3(sky.r * 1.22 + sky.b * 0.23, sky.g * 0.82, sky.b * 0.86);
  vec3 world = mix(land, ocean, sea);
  float rim = abs(mu + sqrt(max(0.0, 1.0 - R * R / (r0 * r0))));
  world += vec3(0.055, 0.48, 0.41) * exp(-rim * 20.0) * smoothstep(65.0, 260.0, uHigh);
  if (!hits) {
    vec3 east = normalize(cross(uTwins, vec3(0.0, 1.0, 0.0)));
    vec3 companion = normalize(uTwins + 0.173 * east - vec3(0.0, 0.051, 0.0));
    vec3 pair = twin(ray, uTwins, 0.093, vec3(0.71,1.0,0.91)) + twin(ray, companion, 0.042, vec3(1.32,0.56,0.26));
    world += pair * smoothstep(95.0, 240.0, uHigh);
  }
  return world;
}

vec3 horizonSky(vec2 plane, vec3 ray, vec3 sky, bool hits, float mu, float r0){
  float pixel = max(0.0001, fwidth(length(plane)) * 0.65);
  if (uLens.x <= 0.0 || dot(ray, uPole) <= 0.04) return sky;
  if (uLens.z < 1.0) sky = mix(sky, corona(plane / uLens.y, sky, pixel / uLens.y), uLens.x);
  if (uLens.z <= 0.0) return sky;
  if (uLens.w > 0.0) sky = beyondWell(sky, ray, hits, mu, r0);
  if (uLens.w >= 1.0) return sky;
  float aperture = smoothstep(0.0, 0.67, uLens.z) * (1.0 - smoothstep(0.3, 2.4, length(plane) / max(0.001, uLens.z)));
  return mix(sky, passage(plane, sky), max(aperture, smoothstep(0.65, 1.0, uLens.z)));
}
`;
