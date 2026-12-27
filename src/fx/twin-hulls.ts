import { CRAFT_EXTENT } from '../../sim/mirage/craft.ts';
import { HYDRO } from '../world/craft-hydro.ts';
import { CRAFT, CRAFT_PLACES } from '../world/craft-pose.ts';
import { SPINE } from '../world/craft-spine.ts';
import { glslNumber as number } from '../world/mirage/glsl.ts';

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

export function hullSide(widest: number, along: number): number {
  const { narrows, bow } = HULLS, forward = Math.min(1, Math.max(0, (along - narrows) / (bow[2] - narrows)));
  return widest + (bow[0] - widest) * forward * Math.sqrt(forward);
}

export const HULLS_GLSL = `float hullSide(float widest, float along){
  float forward = clamp((along - ${number(HULLS.narrows)}) / ${number(HULLS.bow[2] - HULLS.narrows)}, 0.0, 1.0);
  return mix(widest, ${number(HULLS.bow[0])}, forward * sqrt(forward));
}`;
