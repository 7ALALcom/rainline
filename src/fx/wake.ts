import * as THREE from 'three';
import { FLOAT } from '../../sim/mirage/craft.ts';
import { SEA_LEVEL } from '../../sim/mirage/sky-way.ts';
import { UNREFLECTED_LAYER } from '../render/reflection.ts';
import { glslNumber as number, glslVector as vector } from '../world/mirage/glsl.ts';
import { CRAFT_GLSL, drawFor, HASH_GLSL, LIES_ON_WATER, type CraftUniforms } from './craft-light.ts';
import { TRAIL } from './craft-trail.ts';
import { SEA_TEXTURES } from './sea-textures.ts';
import { HULLS } from './twin-hulls.ts';
import { lineIndex, WATERLINE_GLSL } from './waterline.ts';

const { inner, middle, outer, stern, jet } = HULLS, INWARDS = { pace: 3.5, curve: 0.86 } as const;

export const MEETS = FLOAT.speed * (inner / INWARDS.pace) ** (1 / INWARDS.curve) + stern;

export const WAKE = {
  name: 'craft-wake',
  columns: 56,
  near: [[12, 6], [42, 3]],
  order: -0.9,
  lift: 0.03,
  apart: 0.008,
  runs: [9, 34],
  stern: -stern,
  opens: { core: 0.7, arms: 0.7 },
  arms: { rises: [0.03, 0.12], from: outer, pace: 2.7, curve: 0.86, speed: FLOAT.planes, slow: 0.6, high: 0.3, lasts: 0.95, wide: [0.27, 0.34], inner: 1.5, outer: 2.1, outside: 0.55, foam: 1, foamLasts: 2.5, float: [-0.08, 0.1], leaves: [-0.3, 0.5] },
  inwards: { ...INWARDS, from: inner, wide: [0.2, 0.42], high: 0.2, rises: [0.02, 0.09], lasts: 0.42, foam: 0.94, foamLasts: 0.62, sways: 0.34, lumps: [0.45, 1.3] },
  room: [1.3, 2.5],
  wander: { metres: [7.9, 2.3, 0.74], share: [0.95, 0.5], lumps: [0.42, 1.16], from: 0.3, opens: 1.9, more: 0.5 },
  breaks: { after: [0.035, 0.13], patch: [0.34, 0.6], falls: 0.42, spreads: 2.5, foam: 0.62 },
  core: { half: [outer - 0.06, 1.3], curve: 0.75, ragged: [0.4, 0.85], metres: 1.7, foam: [1.02, 0.62], opens: [0.12, 0.7], stays: 0.4, lasts: 2.1 },
  jets: { at: jet.at[0], wide: [jet.radius * 1.2, 0.06], high: 0.15, rises: [0.6, 1.9], falls: 3 },
  gap: { at: (jet.at[0] + inner) / 2, wide: (inner - jet.at[0]) / 2, sways: [0.5, 1.9], bare: 0.66, shade: 0.5, settles: [2, MEETS] },
  track: { at: middle, wide: (outer - inner) * 0.34, share: 0.62, from: [-0.3, 0.1], closes: [0.5, 4.2] },
  mound: { high: 0.24, wide: [0.42, 0.95], rises: [MEETS * 0.35, MEETS * 1.15], lasts: 0.8, metres: 1.5 },
  between: { foam: 0.62, lasts: 1.7, from: [-0.5, 0.7] },
  landing: { foam: 0.62, from: [0, 0.1], lasts: 1.2, reach: [0.45, 1] },
  slam: { full: 8, foam: 1.02, lasts: 2.4, tears: [0.35, 0.9], hole: [0.02, 0.2], deep: 0.62, soft: 0.3, milky: 0.92, half: middle, ragged: 0.9 },
  rim: [0.82, 1],
  tail: [0.8, 0.99],
  churn: { long: [3.1, 25], shift: [0.31, 0.17], share: [0.62, 0.3], until: [1, 9], spread: 1.34, soft: 0.3, thin: 0.55, level: [4.4, 5.4], coarse: [2, 17], floor: 0.2, high: 0.4, near: 0.12, rises: [0.4, 5.5], lasts: 1.15, mean: 0.24, contrast: 1.7, detail: 0.3 },
  threads: { tile: [0.5, 5], sweeps: 1.9, shift: [0.47, 0.23], order: 0.7, dense: [0.6, 1], most: 0.97, light: 0.3, folds: [0.03, 0.4], deep: 0.42, gain: 1.1, soft: { folds: [0, 1], deep: 0.6, until: [1.2, 3.6] } },
  thin: { opens: [0.25, 0.75], drawn: 0.4, most: 0.6, airy: 0.8, from: [-0.6, 0.1], until: [1.5, 6] },
  uneven: { near: 0.24, far: 0.55, ages: [0.03, 0.4] },
  lace: { fine: [2.1, 3.3], coarse: [4.7, 8.3], old: [0.4, 1.35], share: 0.62, spread: 1.28, soft: 0.34, even: [0.012, 0.06], thin: 0.45, slopes: [0.9, 1.1] },
  reach: [0.1, 0.24],
  light: { white: 0.62, macro: 0.9, under: 0.72, shade: 0.3, folds: [0.06, 0.8], most: 0.96, rough: 0.6, dull: 0.66 },
  aerated: { day: [0.034, 0.066, 0.074], night: [0.004, 0.009, 0.013] },
  hollow: { day: [0.009, 0.022, 0.03], night: [0.002, 0.005, 0.008] },
  wet: { from: [0.05, 0.6], most: 0.86 },
  full: 0.5,
} as const;

const { arms, inwards, wander, breaks, core, jets, gap, track, mound, between, landing, slam, churn, threads, thin, lace, light, aerated, hollow, wet } = WAKE, pair = (values: readonly number[]): string => values.map(number).join(', ');

const SHAPE = `struct Arm { float x; float wide; float high; float whole; };
float armReach(float age, float speed){
  return ${number(arms.from)} + ${number(arms.pace)} * pow(max(age, 0.0), ${number(arms.curve)}) * mix(${number(arms.slow)}, 1.0, smoothstep(${pair(arms.speed)}, speed));
}
float wakeWide(float age, float speed){ return armReach(age, speed) + ${number(WAKE.room[0])} + ${number(WAKE.room[1])} * pow(max(age, 0.0), 0.8); }
Arm armOf(float side, float metre, float age, float speed){
  float slow = wander(metre / ${number(wander.metres[0])} + side * 37.0 + 60.0), quick = wander(metre / ${number(wander.metres[1])} + side * 53.0 + 90.0), broken = smoothstep(${pair(breaks.after)}, age);
  Arm arm;
  arm.x = armReach(age, speed) + ((slow - 0.5) * ${number(wander.share[0])} + (quick - 0.5) * ${number(wander.share[1])}) * (${number(wander.from)} + (1.0 - exp(-age * ${number(wander.opens)})) * (1.0 + ${number(wander.more)} * age));
  arm.wide = (${number(arms.wide[0])} + ${number(arms.wide[1])} * age) * (0.62 + 0.8 * slow);
  arm.whole = mix(1.0, smoothstep(${pair(breaks.patch)}, quick * 0.7 + slow * 0.3), broken);
  arm.high = ${number(arms.high)} * (0.3 + 1.1 * quick) * mix(${pair(wander.lumps)}, wander(metre / ${number(wander.metres[2])} + side * 53.0 + 90.0)) * mix(1.0, ${number(breaks.falls)} * (0.35 + arm.whole), broken) * smoothstep(${pair(arms.rises)}, age) * exp(-age / ${number(arms.lasts)});
  return arm;
}
float crestOf(float aside, Arm arm){ return bell(aside, arm.x, arm.wide * mix(${number(arms.inner)}, ${number(arms.outer)}, step(arm.x, aside))); }
float innerReach(float side, float metre, float age, float speed){
  return ${number(inwards.from)} - ${number(inwards.pace)} * pow(max(age, 0.0), ${number(inwards.curve)}) * mix(${number(arms.slow)}, 1.0, smoothstep(${pair(arms.speed)}, speed)) + (wander(metre / ${number(wander.metres[1])} + side * 71.0 + 140.0) - 0.5) * ${number(inwards.sways)} * smoothstep(0.0, 0.2, age);
}
vec2 lumpsAt(float metre){ return vec2(wander(metre / ${number(wander.metres[2])} + 170.0), wander(metre / ${number(wander.metres[2])} + 210.0)) * ${number(inwards.lumps[1] - inwards.lumps[0])} + ${number(inwards.lumps[0])}; }
float pairOf(float x, float right, float left, float soft, vec2 lumps){ return bell(x, right, soft) * lumps.x + bell(x, -left, soft) * lumps.y; }
float crossing(float x, float metre, float age, float speed, vec2 lumps){
  return pairOf(x, innerReach(1.0, metre, age, speed), innerReach(-1.0, metre, age, speed), ${number(inwards.wide[0])} + ${number(inwards.wide[1])} * age, lumps);
}`;

const RELIEF = `float wakeRelief(float x, float metre, float age, float aft, float wide, vec4 force){
  float side = x < 0.0 ? -1.0 : 1.0, aside = abs(x), after = max(aft, 0.0);
  Arm arm = armOf(side, metre, age, force.w);
  float high = arm.high * crestOf(aside, arm) * (1.0 - ${number(arms.outside)} * force.z * side);
  vec2 lumps = lumpsAt(metre);
  high += ${number(jets.high)} * pairOf(x, ${number(jets.at)}, ${number(jets.at)}, ${number(jets.wide[0])} + ${number(jets.wide[1])} * after, lumps.yx) * smoothstep(${pair(jets.rises)}, aft) * exp(-after / ${number(jets.falls)});
  high += ${number(inwards.high)} * crossing(x, metre, age, force.w, lumps) * smoothstep(${pair(inwards.rises)}, age) * exp(-age / ${number(inwards.lasts)});
  high += ${number(mound.high)} * (0.45 + wander(metre / ${number(mound.metres)} + 20.0)) * bell(x, (wander(metre / 3.7 + 7.0) - 0.5) * 0.5, ${number(mound.wide[0])} + ${number(mound.wide[1])} * age) * smoothstep(${pair(mound.rises)}, aft) * exp(-age / ${number(mound.lasts)});
  return high * force.x * smoothstep(${pair(WAKE.runs)}, force.w) * (1.0 - smoothstep(${pair(WAKE.rim)}, aside / wide));
}
float heapHigh(float aside, float age, float aft, float wide, vec4 force){
  return ${number(churn.high)} * mix(${number(churn.near)}, 1.0, smoothstep(${pair(churn.rises)}, aft)) * exp(-age / ${number(churn.lasts)}) * force.x * smoothstep(${pair(WAKE.runs)}, force.w) * (1.0 - smoothstep(0.5, 0.96, aside / wide));
}`;

const VERTEX = `uniform sampler2D tChurn;
${CRAFT_GLSL}
${HASH_GLSL}
${WATERLINE_GLSL}
${SHAPE}
${RELIEF}
vec2 headed(int back, int last){ return trailAt(0, max(back - 1, 0)).xz - trailAt(0, min(back + 1, last)).xz; }
varying vec4 vRun;
varying vec4 vForce;
varying vec3 vPlace;
varying vec2 vLeft;
varying vec2 vSlope;
varying float vTail;
varying vec3 vStart;
void main(){
  int last = trailLast();
  vec4 car = trailAt(0, 0);
  mat3 pose = poseOf(car.w, trailAt(1, 0).w, trailAt(2, 0).x);
  float high = car.y - ${number(SEA_LEVEL)};
  vStart = max(-vec3(cutsAt(${lineIndex('keel')}, pose, high, 0.0), cutsAt(${lineIndex('hull')}, pose, high, -1.0), cutsAt(${lineIndex('hull')}, pose, high, 1.0)), vec3(0.0));
  float back = min(position.y, float(last));
  int near = int(floor(back));
  vec4 at = trailMix(0, back), run = trailMix(1, back), force = trailMix(2, back), more = trailMix(3, back);
  vec2 way = mix(headed(near, last), headed(min(near + 1, last), last), fract(back));
  float metres = length(way);
  way = metres > 0.05 ? way / metres : vec2(sin(at.w), cos(at.w));
  vLeft = vec2(way.y, -way.x);
  float age = max(uClock - run.y, 0.0), wide = wakeWide(age, run.z), x = position.x * wide, aft = uTrail[uBody].z - run.x - ${number(WAKE.stern)};
  vForce = vec4(force.y, force.z, more.w, run.z);
  vRun = vec4(run.x, x, age, wide);
  vTail = 1.0 - smoothstep(${pair(WAKE.tail)}, position.y / ${number(TRAIL.samples - 1)});
  float rises = wakeRelief(x, run.x, age, aft, wide, vForce);
  vSlope = vec2(wakeRelief(x + ${number(WAKE.reach[0])}, run.x, age, aft, wide, vForce) - rises, wakeRelief(x, run.x + ${number(WAKE.reach[1])}, max(age - ${number(WAKE.reach[1])} / max(run.z, 5.0), 0.0), aft - ${number(WAKE.reach[1])}, wide, vForce) - rises) / ${vector(WAKE.reach)};
  float heap = textureLod(tChurn, vec2(x, run.x) / ${vector(SEA_TEXTURES.churn)}, mix(${pair(churn.level)}, smoothstep(${pair(churn.coarse)}, aft))).b;
  vPlace = vec3(at.x + vLeft.x * x, ${number(SEA_LEVEL + WAKE.lift)} + float(uBody) * ${number(WAKE.apart)} + rises + max(heap - ${number(churn.floor)}, 0.0) * heapHigh(abs(x), age, aft, wide, vForce), at.z + vLeft.y * x);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
}`;

const FRAGMENT = `uniform sampler2D tFoam;
uniform sampler2D tChurn;
${CRAFT_GLSL}
${HASH_GLSL}
${SHAPE}
varying vec4 vRun;
varying vec4 vForce;
varying vec3 vPlace;
varying vec2 vLeft;
varying vec2 vSlope;
varying float vTail;
varying vec3 vStart;
void main(){
  float held = smoothstep(0.0, ${number(WAKE.full)}, vForce.x) * vTail;
  if (held < 0.004) discard;
  float metre = vRun.x, x = vRun.y, age = vRun.z, wide = max(vRun.w, 0.1), side = x < 0.0 ? -1.0 : 1.0, aside = abs(x), outside = 1.0 - ${number(arms.outside)} * vForce.z * side;
  vec3 toEye = cameraPosition - vPlace;
  float away = length(toEye), pixel = max(length(dFdx(vPlace.xz)), length(dFdy(vPlace.xz))), gone = uTrail[uBody].z - metre, aft = gone - ${number(WAKE.stern)}, begun = side < 0.0 ? vStart.y : vStart.z, beside = smoothstep(begun, begun + ${number(WAKE.opens.arms)}, gone), behind = mix(smoothstep(vStart.x, vStart.x + ${number(WAKE.opens.core)}, gone), beside, smoothstep(${pair([inner - 0.12, inner + 0.08])}, aside));
  vec3 view = toEye / max(away, 0.001);
  Arm arm = armOf(side, metre, age, vForce.w);
  vec2 on = vec2(x, metre), way = vec2(-vLeft.y, vLeft.x);
  float old = smoothstep(${pair(lace.old)}, age), sways = (wander(metre / ${number(gap.sways[1])} + side * 23.0 + 110.0) - 0.5) * ${number(gap.sways[0])} * smoothstep(0.0, 3.0, aft), drawn = mix(${pair(churn.share)}, smoothstep(${pair(churn.until)}, aft));
  vec3 close = texture2D(tChurn, on / ${vector(SEA_TEXTURES.churn)}).rgb, longer = texture2D(tChurn, on / ${vector(churn.long)} + ${vector(churn.shift)}).rgb, fine = texture2D(tFoam, on / ${vector(lace.fine)}).rgb, coarse = texture2D(tFoam, on / ${vector(lace.coarse)} + 0.31).rgb, thread = texture2D(tChurn, vec2(x, metre + aside * ${number(threads.sweeps)}) / ${vector(threads.tile)} + ${vector(threads.shift)}).rgb;
  vec2 young = clamp((mix(close.gb, longer.gb, drawn) - 0.5) * ${number(churn.spread)} + 0.5 + vec2((fine.r - 0.5) * ${number(churn.detail)}, 0.0), 0.0, 1.0);
  float order = mix(young.x, clamp((mix(fine.r, coarse.r, ${number(lace.share)}) - 0.5) * ${number(lace.spread)} + 0.5, 0.0, 1.0), old), uneven = (longer.b - 0.5) * 2.0;
  float ragged = (wander(metre / ${number(core.metres)} + side * 19.0 + 30.0) - 0.5) * (${number(core.ragged[0])} + ${number(core.ragged[1])} * min(age, 1.4)), half2 = ${number(core.half[0])} + ${number(core.half[1])} * pow(max(age, 0.0), ${number(core.curve)}) + ragged;
  float inside = 1.0 - smoothstep(half2 - 0.3 - 0.5 * min(age, 1.2), half2 + 0.2 + 0.4 * min(age, 1.2), aside), sunk = max(bell(aside + sways, ${number(gap.at)}, ${number(gap.wide)}) * (1.0 - smoothstep(${pair(gap.settles)}, aft)), bell(aside + sways * 0.5, ${number(track.at)}, ${number(track.wide)}) * ${number(track.share)} * smoothstep(${pair(track.from)}, aft) * (1.0 - smoothstep(${pair(track.closes)}, aft)));
  float middle = inside * mix(${pair(core.foam)}, smoothstep(${pair(core.opens)}, age)) * (1.0 - ${number(gap.bare)} * sunk) * exp(-max(age - ${number(core.stays)}, 0.0) / ${number(core.lasts)});
  float crest = crestOf(aside, arm), fallen = bell(aside, arm.x - arm.wide * 0.8, arm.wide * ${number(breaks.spreads)}) * arm.whole * ${number(breaks.foam)} * smoothstep(${pair(breaks.after)}, age);
  float met = min(crossing(x, metre, age, vForce.w, lumpsAt(metre)), 1.0) * ${number(inwards.foam)} * smoothstep(${pair(inwards.rises)}, age) * exp(-age / ${number(inwards.foamLasts)});
  float line = max(crest * arm.whole * ${number(arms.foam)}, fallen) * outside * exp(-age / ${number(arms.foamLasts)});
  float room = 1.0 - smoothstep(-0.4, 0.3, aside - arm.x), spread = room * ${number(between.foam)} * exp(-age / ${number(between.lasts)});
  float flecks = smoothstep(half2 - 0.2, half2 + 0.5, aside) * (1.0 - smoothstep(${pair(landing.reach)}, aside / wide)) * ${number(landing.foam)} * smoothstep(${pair(landing.from)}, age) * exp(-age / ${number(landing.lasts)}) * outside;
  float hit = min(vForce.y / ${number(slam.full)}, 1.0), struck = hit * (1.0 - smoothstep(0.6, 0.95, aside / wide)) * ${number(slam.foam)} * exp(-age / ${number(slam.lasts)}), hole = smoothstep(${pair(slam.tears)}, hit) * (1.0 - smoothstep(${pair(slam.hole)}, age)) * (1.0 - smoothstep(${number(slam.half * 0.55)}, ${number(slam.half * 1.45)}, aside + (order - 0.5) * ${number(slam.ragged)}));
  middle = max(middle, met) * behind;
  line *= beside * mix(smoothstep(${pair(arms.float.map((aside) => arms.from + aside))}, aside), 1.0, smoothstep(${pair(arms.leaves)}, aft));
  spread *= smoothstep(${pair(between.from)}, aft) * (1.0 - ${number(gap.bare)} * sunk);
  flecks *= beside;
  float whole = 1.0 - (1.0 - middle) * (1.0 - line) * (1.0 - spread) * (1.0 - flecks), amount = clamp(whole * (1.0 + uneven * mix(${number(WAKE.uneven.near)}, ${number(WAKE.uneven.far)}, smoothstep(${pair(WAKE.uneven.ages)}, age))), 0.0, 1.1) * smoothstep(0.0, 0.05, whole);
  amount = min(max(amount, struck * behind), mix(${number(threads.most)}, 1.1, old)) * (1.0 - ${number(slam.deep)} * hole) * held;
  order += (thread.g - 0.5) * ${number(threads.order)} * (1.0 - old);
  float calm = smoothstep(${pair(threads.soft.until)}, aft), clefts = smoothstep(mix(${number(threads.soft.folds[0])}, ${number(threads.folds[0])}, calm), mix(${number(threads.soft.folds[1])}, ${number(threads.folds[1])}, calm), thread.b);
  float dense = smoothstep(${pair(threads.dense)}, amount) * (1.0 - old), groove = mix(1.0, mix(mix(${number(threads.soft.deep)}, ${number(threads.deep)}, calm), 1.0, clefts) * ${number(threads.gain)}, dense), veil = sqrt(sunk) * smoothstep(${pair(thin.from)}, aft) * (1.0 - smoothstep(${pair(thin.until)}, aft)) * behind * held, bubbles = smoothstep(${pair(thin.opens)}, mix(fine.r, thread.g, ${number(thin.drawn)})) * ${number(thin.most)} * veil;
  float soft = mix(${number(churn.soft)}, ${number(lace.soft)}, old) + ${number(slam.soft)} * hole, cut = 1.0 - amount, foam = smoothstep(cut - soft * 0.5, cut + soft * 0.5, order) * smoothstep(0.0, 0.05, amount);
  foam = mix(foam, clamp(amount, 0.0, 1.0), smoothstep(${pair(lace.even)}, pixel / ${number(lace.coarse[0])}));
  float thick = smoothstep(0.0, 0.42, order - cut + soft * 0.25), cover = foam * mix(mix(${number(churn.thin)}, ${number(lace.thin)}, old), 1.0, thick);
  vec2 bumps = ((fine.gb - 0.5) * ${number(lace.slopes[0])} + (coarse.gb - 0.5) * ${number(lace.slopes[1])}) * (1.0 - smoothstep(${pair(lace.even)}, pixel / ${number(lace.fine[0])} * 0.4)), lean = vLeft * (vSlope.x + bumps.x * old) + way * (vSlope.y + bumps.y * old);
  vec3 smooth2 = normalize(vec3(-dot(vSlope, vec2(vLeft.x, way.x)), 1.0, -dot(vSlope, vec2(vLeft.y, way.y)))), normal = normalize(vec3(-lean.x, 1.0, -lean.y));
  float low = length(SUN_WAY.xz), astern = clamp(-dot(SUN_WAY.xz, way) / max(low, 0.01), 0.0, 1.0), facing = max(dot(view.xz, SUN_WAY.xz) / max(low * length(view.xz), 0.01), 0.0), rough = 1.0 + ${number(light.rough)} * facing * (1.0 - clamp(view.y, 0.0, 1.0));
  float baked = (mix(mix(close.r, longer.r, drawn), thread.r, ${number(threads.light)} * dense) - ${number(churn.mean)}) * ${number(churn.contrast)} * astern + ${number(churn.mean)}, lit = mix(baked + (max(dot(smooth2, SUN_WAY), 0.0) - SUN_WAY.y) * ${number(light.macro)}, max(dot(normal, SUN_WAY), 0.0), old);
  lit = clamp(lit * rough * mix(${number(light.dull)}, 1.0, thick), 0.0, ${number(light.most)});
  float open = mix(${number(light.shade)}, 1.0, mix(smoothstep(${pair(light.folds)}, young.y), 0.45 + 0.55 * thick, old)) * (1.0 - ${number(gap.shade)} * sunk);
  vec3 froth = ${number(light.white)} * groove * (skyTone() * open * mix(${number(light.under)}, 1.0, normal.y) + sunTone() * lit);
  float mirror = 0.02 + 0.98 * pow(max(1.0 - clamp(dot(normal, view), 0.0, 1.0), 0.0), 5.0);
  vec3 deep = mix(mix(${vector(hollow.night)}, ${vector(hollow.day)}, uDaylight), mix(${vector(aerated.night)}, ${vector(aerated.day)}, uDaylight), max(smoothstep(cut - 0.5, cut + 0.1, order) * mix(smoothstep(0.1, 0.9, amount), ${number(slam.milky)}, hole), veil * ${number(thin.airy)})), water = mix(deep * (0.6 + 0.4 * max(dot(normal, SUN_WAY), 0.0) / SUN_WAY.y), skyTone(), mirror * 0.6);
  float alpha = max(cover, held * smoothstep(${pair(wet.from)}, amount) * ${number(wet.most)});
  if (max(alpha, bubbles) < 0.003) discard;
  vec4 laid = mix(vec4(mix(water, froth, cover / max(alpha, 0.001)) * alpha, alpha), vec4(${number(light.white)} * (skyTone() * ${number(light.under)} + sunTone() * SUN_WAY.y), 1.0), bubbles);
  gl_FragColor = vec4(throughAir(laid.rgb / max(laid.a, 0.001), away) * laid.a, laid.a);
}`;

export const wakeRows = (samples: number = TRAIL.samples): number[] => [...Array.from({ length: samples - 1 }, (_, span) => {
  const parts = WAKE.near.find(([until]) => span < until)?.[1] ?? 1;
  return Array.from({ length: parts }, (_place, part) => span + part / parts);
}).flat(), samples - 1];

export function wakeGeometry(columns: number = WAKE.columns, rows: readonly number[] = wakeRows()): THREE.BufferGeometry {
  const places = new Float32Array((columns + 1) * rows.length * 3), faces: number[] = [];
  rows.forEach((back, row) => {
    for (let column = 0; column <= columns; column++) {
      const at = (row * (columns + 1) + column) * 3;
      places[at] = column / columns * 2 - 1;
      places[at + 1] = back;
      if (row === rows.length - 1 || column === columns) continue;
      const a = at / 3, b = a + columns + 1;
      faces.push(a, a + 1, b, a + 1, b + 1, b);
    }
  });
  return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(places, 3)).setIndex(faces);
}

export function buildWakes(uniforms: CraftUniforms): THREE.Mesh[] {
  const geometry = wakeGeometry(), material = new THREE.ShaderMaterial({ name: WAKE.name, uniforms: { ...uniforms }, vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: true, side: THREE.DoubleSide, ...LIES_ON_WATER, depthWrite: true });
  return Array.from({ length: TRAIL.bodies }, (_, body) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `${WAKE.name}-${body}`;
    mesh.renderOrder = WAKE.order;
    mesh.layers.set(UNREFLECTED_LAYER);
    drawFor(mesh, material, uniforms, body);
    return mesh;
  });
}

export const WAKE_SHADERS = { vertex: VERTEX, fragment: FRAGMENT } as const;
