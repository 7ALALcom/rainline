import { CRAFT_EXTENT, reachAt } from '../../sim/mirage/craft.ts';
import { HYDRO } from '../world/craft-hydro.ts';
import { CRAFT, CRAFT_PLACES } from '../world/craft-pose.ts';
import { SPINE } from '../world/craft-spine.ts';
import { glslNumber as number, glslVector as vector } from '../world/mirage/glsl.ts';

const { slide, sleeve, fore, aft } = HYDRO, { sponson } = CRAFT, tip = fore.sections[4], end = aft.sections[0];

export const HULLS = {
  middle: slide.spindle[0],
  inner: Math.min(...sleeve.map(([, inside]) => inside)),
  outer: CRAFT_EXTENT.float,
  deep: sponson.at[1] - sponson.half[1],
  narrows: sleeve[4][0],
  bow: [(tip[1] + tip[2]) / 2, tip[3], tip[0]],
  stern: end[0],
  jet: { at: CRAFT_PLACES.pump, radius: SPINE.deck.radius },
} as const;

export const FLOAT_BOXES = {
  soft: 0.09,
  least: 0.0001,
  low: -0.6,
  high: 0.5,
  drawn: [[0.42, 0.77], [0.46, 0.71], [0.5, 0.57], [0.55, 0.28], [0.6, 0.04], [0.65, 0]],
  gone: [0.3, 0.65],
  boxes: [
    { aside: [HULLS.inner, 1.6], along: [HULLS.stern, 1.5] },
    { aside: [0.98, 1.44], along: [1.4, 2.4] },
  ],
} as const;

export const drawnIn = (hull: number): number => reachAt(hull, FLOAT_BOXES.drawn);

export function hullSide(widest: number, along: number): number {
  const { narrows, bow } = HULLS, forward = Math.min(1, Math.max(0, (along - narrows) / (bow[2] - narrows)));
  return widest + (bow[0] - widest) * forward * Math.sqrt(forward);
}

export const HULLS_GLSL = `float hullSide(float widest, float along){
  float forward = clamp((along - ${number(HULLS.narrows)}) / ${number(HULLS.bow[2] - HULLS.narrows)}, 0.0, 1.0);
  return mix(widest, ${number(HULLS.bow[0])}, forward * sqrt(forward));
}`;

export const FLOAT_GLSL = `float throughFloat(vec3 from, vec3 turn, vec3 low, vec3 high){
  vec3 one = (low - from) * turn, two = (high - from) * turn, first = min(one, two), last = max(one, two);
  return min(min(last.x, last.y), last.z) - max(max(max(first.x, first.y), first.z), 0.0);
}
float besideFloat(vec3 from, vec3 ray, float drawn){
  ray /= max(length(ray), 0.01);
  ray.x *= from.x < 0.0 ? -1.0 : 1.0;
  from.x = abs(from.x) + drawn;
  ray = mix(ray, vec3(${number(FLOAT_BOXES.least)}), lessThan(abs(ray), vec3(${number(FLOAT_BOXES.least)})));
  vec3 turn = 1.0 / ray;
  return 1.0 - smoothstep(0.0, ${number(FLOAT_BOXES.soft)}, ${FLOAT_BOXES.boxes.map(({ aside: [near, far], along: [back, front] }) => `throughFloat(from, turn, ${vector([near, FLOAT_BOXES.low, back])}, ${vector([far, FLOAT_BOXES.high, front])})`).reduce((one, two) => `max(${one}, ${two})`)}) * (1.0 - smoothstep(${FLOAT_BOXES.gone.map(number).join(', ')}, drawn));
}`;
