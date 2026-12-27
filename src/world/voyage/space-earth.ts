import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { PLANET } from './space-plan.ts';

export const EARTH = {
  crops: { near: [24, 29, 42, 42.5], coast: [29.7, 35.95, 31, 36.85], lights: [-2, 37.5, 27, 54.5] },
  soft: { near: 0.1, coast: 0.12, lights: 0.06 },
  land: 0.62,
  sky: [0.075, 0.115, 0.2],
  dusk: [-0.16, 0.35],
  moonlight: [0.03, 0.05, 0.082],
  sea: { still: 0.014, rough: 0.05, faces: 0.1, patch: 420, deep: 1.7 },
  clouds: {
    eye: [33, 33.4], eyeOnMap: [0.4, 0.23], wide: [2450, 1930], squeeze: 0.835,
    clears: [17, 25], thin: [0.42, 0.3], full: 0.72, white: 0.84, relief: 1.35, reach: [2.5, 11], shadow: 0.72, shadowHigh: [4, 34],
    fine: { tile: 64, share: 0.5, near: [0.28, 1.4] },
  },
  heaps: { base: 1, deep: 3, tiles: [44, 17], mix: 0.32, from: [40, 105], steps: 12, phoneSteps: 6, turn: [0.8, 0.6], cut: [0.5, 0.2], soft: 0.42, thick: 2.6, sunward: 0.55, dark: 3.4, sky: [0.5, 1.15], blurs: 5, floor: 0.34, shade: 0.7 },
  city: { warm: [1, 0.45, 0.14], white: [1, 0.8, 0.54], bright: 1.5, dusk: [0.03, -0.13], grain: 41, grains: [0.5, 1.25], under: 0.3, spread: 11, halo: 0.16 },
  storms: { at: [[-1.5, 47.2, 55], [6.2, 53.4, 70], [15.4, 49.6, 62], [9.6, 43.1, 46], [21.2, 45.2, 66], [24.5, 40.6, 58]], colour: [0.72, 0.85, 1], bright: 1.6 },
  detail: { tiles: [3.1, 0.52], share: 0.5, near: [0.02, 0.11] },
} as const;

export const STORMS = EARTH.storms.at.length;

const { crops, soft, sea, clouds, heaps, city, storms, detail } = EARTH, { degree } = PLANET;

export const EARTH_GLSL = `const vec4 NEAR_BOX = ${vector(crops.near)}, COAST_BOX = ${vector(crops.coast)}, LIGHTS_BOX = ${vector(crops.lights)};
const float PI = 3.14159265;
const vec3 STORM_AT[${STORMS}] = vec3[${STORMS}](${storms.at.map(vector).join(', ')});
uniform sampler2D tGlobe, tNear, tCoast, tLights, tFarLights, tSwirl, tHeaps, tBillow;
uniform mat3 uGlobe;
uniform vec2 uHere;
uniform float uStorm[${STORMS}];
vec2 onCrop(vec2 at, vec4 box){ return (at - box.xy) / (box.zw - box.xy); }
float inCrop(vec2 uv, float edge){
  vec2 near = min(uv, 1.0 - uv);
  return smoothstep(0.0, edge, min(near.x, near.y));
}
vec4 cropAt(sampler2D map, vec2 uv, vec4 box, vec2 dx, vec2 dy){ return textureGrad(map, uv, dx / (box.zw - box.xy), dy / (box.zw - box.xy)); }
vec2 folded(vec2 uv){ return 1.0 - abs(1.0 - mod(uv, 2.0)); }
vec2 swirlUv(vec2 at){ return ${vector(clouds.eyeOnMap)} + (at - ${vector(clouds.eye)}) * vec2(${number(clouds.squeeze)}, 1.0) * ${number(degree)} / ${vector(clouds.wide)}; }
float swirlAt(vec2 at, vec2 dx, vec2 dy, float blur){
  vec2 scale = vec2(${number(clouds.squeeze)}, 1.0) * ${number(degree)} / ${vector(clouds.wide)};
  return textureGrad(tSwirl, folded(swirlUv(at)), dx * scale * blur, dy * scale * blur).r;
}
float cloudAt(vec2 at, vec2 km, vec2 dx, vec2 dy, float fine){
  float raw = swirlAt(at, dx, dy, 1.0), cut = mix(${number(clouds.thin[0])}, ${number(clouds.thin[1])}, smoothstep(${number(clouds.clears[0])}, ${number(clouds.clears[1])}, at.x));
  raw += (textureGrad(tHeaps, km / ${number(clouds.fine.tile)}, dx * ${number(degree)} / ${number(clouds.fine.tile)}, dy * ${number(degree)} / ${number(clouds.fine.tile)}).r - 0.3) * fine * smoothstep(0.06, 0.3, raw) * (1.0 - raw);
  return clamp((raw - cut) / (${number(clouds.full)} - cut * 0.4), 0.0, 1.0);
}
float heapAt(vec2 km, float cover, vec2 dx, vec2 dy){
  vec2 turned = mat2(${number(heaps.turn[0])}, ${number(-heaps.turn[1])}, ${number(heaps.turn[1])}, ${number(heaps.turn[0])}) * km;
  float tall = mix(textureGrad(tHeaps, km / ${number(heaps.tiles[0])}, dx / ${number(heaps.tiles[0])}, dy / ${number(heaps.tiles[0])}).r, textureGrad(tHeaps, turned / ${number(heaps.tiles[1])}, dx / ${number(heaps.tiles[1])}, dy / ${number(heaps.tiles[1])}).r, ${number(heaps.mix)}), cut = mix(${number(heaps.cut[0])}, ${number(heaps.cut[1])}, cover);
  return clamp((tall - cut) / (1.0 - cut), 0.0, 1.0);
}
float shellFrom(float high, float mu){
  float b = (R + uHigh) * mu, c = (uHigh - high) * (2.0 * R + uHigh + high), room = b * b - c;
  return room > 0.0 ? c / max(-b + sqrt(room), 1e-4) : 0.0;
}
vec4 heapsAlong(vec3 way, float mu, vec3 sunFlat, vec3 sunlight, vec3 skylight, vec2 dx, vec2 dy, float cover){
  float top = ${number(heaps.base + heaps.deep)}, start = uHigh > top ? shellFrom(top, mu) : 0.0, stop = shellFrom(${number(heaps.base)}, mu), gap = (stop - start) / float(HEAP_STEPS);
  vec3 q = uGlobe * uUp, w = uGlobe * way;
  vec3 east = normalize(vec3(q.z, 0.0, -q.x)), north = cross(q, east);
  vec2 along = vec2(dot(w, east), dot(w, north));
  vec3 gathered = vec3(0.0);
  float left = 1.0;
  for (int i = 0; i < HEAP_STEPS; i++) {
    float at = start + gap * (float(i) + 0.5), level = (uHigh + mu * at + at * at / (2.0 * R) - ${number(heaps.base)}) / ${number(heaps.deep)};
    vec2 km = uHere + along * at;
    float body = clamp((heapAt(km, cover, dx, dy) - level * 0.92) / ${number(heaps.soft)}, 0.0, 1.0);
    if (body <= 0.0 || level < 0.0) continue;
    body *= body * (3.0 - 2.0 * body);
    float sunward = clamp((heapAt(km + sunFlat.xy * ${number(heaps.sunward)} * 2.0, cover, dx, dy) - (level + sunFlat.z * ${number(heaps.sunward)}) * 0.92) / ${number(heaps.soft)}, 0.0, 1.0);
    vec3 lit = sunlight * (0.12 + 0.88 * exp(-sunward * ${number(heaps.dark)})) + skylight * PI * mix(${number(heaps.sky[0])}, ${number(heaps.sky[1])}, clamp(level, 0.0, 1.0));
    float kept = exp(-body * ${number(heaps.thick)} * gap);
    gathered += left * (1.0 - kept) * lit;
    left *= kept;
    if (left < 0.02) break;
  }
  return vec4(gathered * ${number(clouds.white)} / PI, 1.0 - left);
}
vec3 earthAt(vec3 way, float mu, vec3 n, vec3 q, vec2 at, vec2 dx, vec2 dy){
  vec3 s = uGlobe * uSun, east = normalize(vec3(q.z, 0.0, -q.x)), north = cross(q, east);
  vec3 sunFlat = vec3(dot(s, east), dot(s, north), dot(s, q));
  float squeeze = max(sqrt(max(1.0 - q.y * q.y, 0.0)), 0.2), sunUp = sunFlat.z;
  vec2 perKm = vec2(1.0 / squeeze, 1.0) / ${number(degree)}, km = (at - ${vector(clouds.eye)}) * vec2(${number(clouds.squeeze)}, 1.0) * ${number(degree)}, kmX = dx * ${number(degree)}, kmY = dy * ${number(degree)};
  float metre = max(length(kmX), length(kmY)), fine = ${number(clouds.fine.share)} * (1.0 - smoothstep(${number(clouds.fine.near[0])}, ${number(clouds.fine.near[1])}, metre)), low = 1.0 - smoothstep(${number(heaps.from[0])}, ${number(heaps.from[1])}, uHigh);
  vec4 ground = textureGrad(tGlobe, vec2(at.x / 360.0 + 0.5, at.y / 180.0 + 0.5), dx / vec2(360.0, 180.0), dy / vec2(360.0, 180.0));
  vec2 nearUv = onCrop(at, NEAR_BOX), coastUv = onCrop(at, COAST_BOX);
  float nearIn = inCrop(nearUv, ${number(soft.near)}), coastIn = inCrop(coastUv, ${number(soft.coast)});
  if (nearIn > 0.0) ground = mix(ground, cropAt(tNear, nearUv, NEAR_BOX, dx, dy), nearIn);
  if (coastIn > 0.0) ground = mix(ground, cropAt(tCoast, coastUv, COAST_BOX, dx, dy), coastIn);
  float wet = clamp(ground.a * 2.0 - 1.0, 0.0, 1.0);
  ground.rgb *= 1.0 + wet * ${number(sea.deep - 1)};
  float close = 1.0 - smoothstep(${number(detail.near[0])}, ${number(detail.near[1])}, metre);
  if (close > 0.0) {
    float broken = textureGrad(tBillow, km / ${number(detail.tiles[0])}, kmX / ${number(detail.tiles[0])}, kmY / ${number(detail.tiles[0])}).r * 0.6 + textureGrad(tBillow, km / ${number(detail.tiles[1])}, kmX / ${number(detail.tiles[1])}, kmY / ${number(detail.tiles[1])}).r * 0.4;
    ground.rgb *= 1.0 + (broken - 0.5) * ${number(detail.share)} * 2.0 * close * (1.0 - wet * 0.8);
  }
  vec3 sunlight = sunThrough(0.4, sunUp) * uPower * max(sunUp, 0.0), skylight = ${vector(EARTH.sky)} * uPower * smoothstep(${number(EARTH.dusk[0])}, ${number(EARTH.dusk[1])}, sunUp) + ${vector(EARTH.moonlight)};
  float cover = cloudAt(at, km, dx, dy, fine), slant = 1.0 / max(sunUp, 0.1);
  vec2 sunWay = sunFlat.xy / max(length(sunFlat.xy), 1e-3);
  float shadowKm = clamp(${number(clouds.shadowHigh[0])} * length(sunFlat.xy) * slant, 0.0, ${number(clouds.shadowHigh[1])}), reachKm = clamp(${number(clouds.reach[0])} * slant, ${number(clouds.reach[0])}, ${number(clouds.reach[1])});
  float shade = cloudAt(at + sunWay * perKm * shadowKm, km + sunWay * shadowKm, dx, dy, 0.0) * ${number(clouds.shadow)};
  vec3 colour = ground.rgb * ${number(EARTH.land)} / PI * (sunlight * (1.0 - shade) + skylight * PI);
  if (wet > 0.0) {
    vec3 h = normalize(uSun - way);
    float nh = max(dot(n, h), 0.05), gust = textureGrad(tBillow, km / ${number(sea.patch)}, kmX / ${number(sea.patch)}, kmY / ${number(sea.patch)}).r, slopes = mix(${number(sea.still)}, ${number(sea.rough)}, gust);
    float spread = exp(-(1.0 - nh * nh) / (nh * nh * slopes)) / (PI * slopes * nh * nh * nh * nh), fresnel = 0.02 + 0.98 * pow(max(1.0 - max(dot(h, uSun), 0.0), 0.0), 5.0);
    colour += wet * sunThrough(0.4, sunUp) * uPower * smoothstep(-0.01, 0.06, sunUp) * (1.0 - shade) * min(spread * fresnel / (4.0 * max(dot(n, -way), ${number(sea.faces)})), 1.6);
  }
  float dark = 1.0 - smoothstep(${number(city.dusk[1])}, ${number(city.dusk[0])}, sunUp), glowing = 0.0, haloes = 0.0;
  if (dark > 0.0) {
    vec2 lightsUv = onCrop(at, LIGHTS_BOX);
    float inside = inCrop(lightsUv, ${number(soft.lights)}), farther = textureGrad(tFarLights, vec2(at.x / 360.0 + 0.5, at.y / 180.0 + 0.5), dx / vec2(360.0, 180.0), dy / vec2(360.0, 180.0)).r;
    float nearer = cropAt(tLights, lightsUv, LIGHTS_BOX, dx, dy).r, wide = cropAt(tLights, lightsUv, LIGHTS_BOX, dx * ${number(city.spread)}, dy * ${number(city.spread)}).r;
    float grain = textureGrad(tBillow, km / ${number(city.grain)}, kmX / ${number(city.grain)}, kmY / ${number(city.grain)}).r;
    glowing = mix(farther * farther * 0.6, nearer * nearer * mix(${number(city.grains[0])}, ${number(city.grains[1])}, smoothstep(0.3, 0.75, grain)), inside);
    haloes = mix(farther * farther, wide * wide, inside);
    colour += mix(${vector(city.warm)}, ${vector(city.white)}, smoothstep(0.06, 0.7, glowing)) * (glowing + haloes * ${number(city.halo)}) * ${number(city.bright)} * dark;
  }
  float flash = 0.0, tower = 0.0;
  if (dark > 0.0) for (int i = 0; i < ${STORMS}; i++) {
    vec2 away = (at - STORM_AT[i].xy) / perKm / STORM_AT[i].z;
    float near = exp(-dot(away, away) * 2.6);
    flash += near * near * uStorm[i];
    tower = max(tower, near);
  }
  float raw = swirlAt(at, dx, dy, 1.0);
  cover = max(cover, smoothstep(0.32, 0.75, tower + raw * 0.4 - 0.12) * dark);
  float relief = cover - cloudAt(at + sunWay * perKm * reachKm, km + sunWay * reachKm, dx, dy, fine);
  float lit = clamp(max(sunUp, 0.0) * 0.9 + 0.1 * smoothstep(-0.05, 0.1, sunUp) + relief * ${number(clouds.relief)} * smoothstep(-0.05, 0.2, sunUp) * (1.0 - max(sunUp, 0.0) * 0.6), 0.02, 1.0);
  vec3 above = ${number(clouds.white)} / PI * (sunThrough(6.0, sunUp + 0.03) * uPower * lit + skylight * 2.4 * (0.6 + 0.4 * raw)) + ${vector(city.warm)} * haloes * ${number(city.bright * city.under)} * dark + ${vector(storms.colour)} * flash * ${number(storms.bright)} * (0.25 + raw);
  colour = mix(colour, above, smoothstep(0.0, 1.0, cover) * (0.35 + 0.65 * cover) * mix(1.0, 0.12, low));
  if (low > 0.0) {
    float thick = clamp(smoothstep(0.1, 0.5, swirlAt(at, dx, dy, ${number(heaps.blurs)})) + ${number(heaps.floor)}, 0.0, 1.0), overhead = heapAt(km + sunFlat.xy * slant * ${number(heaps.base + heaps.deep * 0.3)}, thick, kmX, kmY);
    colour *= 1.0 - ${number(clouds.shadow)} * low * smoothstep(0.02, 0.4, overhead) * smoothstep(0.0, 0.15, sunUp);
    vec4 heap = heapsAlong(way, mu, sunFlat, sunThrough(3.0, sunUp + 0.02) * uPower, skylight, kmX, kmY, thick);
    colour = mix(colour, colour * (1.0 - heap.a) + heap.rgb, low);
  }
  return colour;
}`;
