import * as THREE from 'three';
import { FOLD } from '../../../sim/mirage/fold.ts';
import { ROAD } from '../road-material.ts';
import { LAMPS, roadGain } from './finish.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';
import { GROUND } from './ground.ts';
import { PLATE_SHINE, plateWearPars, ROAD_WEAR, ROAD_WEAR_BODY } from './road-wear.ts';

export const FOLD_ASPHALT = {
  side: { damp: [0.85, 0.87, 0.88], even: 0.72, least: 0.2 },
  town: { tint: [1.06, 0.99, 0.88], keep: 0.34 },
} as const;

const { side, town } = FOLD_ASPHALT, LUMA = 'vec3(0.2126, 0.7152, 0.0722)', laid = new THREE.Color(ROAD.tint);
const gain = roadGain(GROUND.dayGain.road, GROUND.lampGain.road);

export const DECK_ASPHALT_PARS = plateWearPars(FOLD.from);
export const DECK_ASPHALT = `diffuseColor.rgb *= ${gain};
${ROAD_WEAR_BODY}`;

export const SIDE_ASPHALT_PARS = 'uniform float uDusk;';
export const SIDE_ASPHALT = `float sideGrain = dot(diffuseColor.rgb, ${LUMA});
diffuseColor.rgb = ${v([laid.r * ROAD.hue[0], laid.g * ROAD.hue[1], laid.b * ROAD.hue[2]])} * sideGrain * max(1.0 - ${n(side.even)} * (sideGrain / ${n(ROAD_WEAR.grain.middle)} - 1.0), ${n(side.least)}) * ${gain} * mix(vec3(1.0), ${v(side.damp)}, uTurn);`;

export const townSky = (keep: string = n(town.keep)): string => `#if defined( RE_IndirectSpecular )
float townGrey = dot(radiance, ${LUMA});
radiance = mix(mix(vec3(townGrey), radiance, ${n(LAMPS.sheen.skyHue)}), townGrey * ${v(town.tint)} * ${keep}, uTurn * (2.0 - uTurn));
#endif`;

export const DECK_SHINE = `float deckPeak = max(reflectedLight.directSpecular.r, max(reflectedLight.directSpecular.g, reflectedLight.directSpecular.b));
reflectedLight.directSpecular /= 1.0 + max(deckPeak - mix(${LAMPS.sheen.from.map(n).join(', ')}, uTurn), 0.0) * mix(${LAMPS.sheen.soft.map(n).join(', ')}, uTurn);
${PLATE_SHINE}`;
