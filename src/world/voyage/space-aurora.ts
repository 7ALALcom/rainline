import { glslNumber as n, glslVector as colour } from '../mirage/glsl.ts';

export const AURORA = {
  bottom: 98, top: 185, fade: 60, steps: { full: 12, light: 7 },
  apex: 39, width: 1.1, folds: [3.5, 1.15, 0.42], high: [0.18, 0.04, 0.35], low: [0.026, 0.49, 0.29],
  dark: [-0.42, -0.04], drift: 0.18, glow: 0.45, edge: 0.16,
} as const;

const { bottom, top, fade, apex, width, folds, high, low, dark, drift, glow, edge } = AURORA;

export const AURORA_GLSL = `uniform float uCurtainTime;
uniform int uCurtainSteps;
vec3 polarLights(vec3 ray, float b, float radius, float tangent){
  float above = smoothstep(${n(top)}, ${n(top + fade)}, uHigh);
  if (above <= 0.0 || b >= 0.0 || tangent > ${n(top)}) return vec3(0.0);
  int samples = clamp(uCurtainSteps, 1, CURTAIN_STEPS);
  vec3 sky = vec3(0.0);
  float time = uCurtainTime * ${n(drift)};
  for(int i = 0; i < samples; i++){
    float h = (float(i) + 0.5) / float(samples);
    float layer = R + mix(${n(bottom)}, ${n(top)}, h);
    float chord = b * b - (radius - layer) * (radius + layer);
    if(chord <= 0.0) continue;
    vec3 world = (radius * uUp - ray * (b + sqrt(chord))) / layer;
    float night = 1.0 - smoothstep(${n(dark[0])}, ${n(dark[1])}, dot(world, uSun));
    vec3 globe = uGlobe * world;
    float az = atan(-globe.z, globe.x), lat = asin(clamp(globe.y, -1.0, 1.0)) * 57.29578;
    float curl = sin(az * 9.0 - time) * ${n(folds[0])} + sin(az * 25.0 + time) * ${n(folds[1])} + sin(az * 73.0 + time) * ${n(folds[2])};
    float arc = (lat - ${n(apex)} - curl) / ${n(width)};
    float echo = arc + 3.4 + sin(az * 19.0), lanes = exp(-arc * arc) + 0.37 * exp(-echo * echo);
    float fringe = textureLod(tBillow, vec2(az * 2.7 - 0.01 * time, 0.32 + az * 0.05), 1.2).g;
    float veil = sin(PI * pow(max(h, 0.0), 0.55)) * mix(0.42, 1.4, fringe);
    float limb = smoothstep(0.0, ${n(edge)}, sqrt(chord) / layer);
    sky += mix(${colour(low)}, ${colour(high)}, smoothstep(0.18, 0.92, h)) * lanes * night * veil * limb;
  }
  return sky * (above * ${n(glow)} / float(samples));
}`;
