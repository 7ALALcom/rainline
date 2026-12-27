import { glslNumber as n, glslVector as v } from './glsl.ts';

export const FOLD_SLABS = {
  photo: 3.2,
  size: [1.6, 1.6],
  joint: { half: 0.008, dark: 0.5 },
  tone: { spread: 0.1, fades: [0.3, 0.9] },
  tint: { dry: [0.98, 1.04, 1.08], damp: [0.72, 0.71, 0.68] },
  rough: 0.7,
} as const;

const { photo, size, joint, tone, tint, rough } = FOLD_SLABS;

export const slabChance = (x: string, y: string): string => `fract(sin(${x} * 127.1 + ${y} * 311.7) * 43758.5453)`;

export const FOLD_SLABS_LAID = `vec2 slabAt = local / ${v(size)}, slabCell = floor(slabAt), slabEdge = (0.5 - abs(fract(slabAt) - 0.5)) * ${v(size)};
vec2 slabOwn = vec2(${slabChance('slabCell.x', 'slabCell.y')}, ${slabChance('slabCell.y', 'slabCell.x')}), slabUv = local / ${n(photo)} + slabOwn;
vec2 slabDx = dFdx(local) / ${n(photo)}, slabDy = dFdy(local) / ${n(photo)}, slabStep = fwidth(slabAt);
float slabJoint = max(stripeMask(slabEdge.x, ${n(joint.half)}, aa.x), stripeMask(slabEdge.y, ${n(joint.half)}, aa.y)) * street;
float slabTone = 1.0 + (slabOwn.x * 2.0 - 1.0) * ${n(tone.spread)} * (1.0 - smoothstep(${tone.fades.map(n).join(', ')}, max(slabStep.x, slabStep.y)));
vec3 stone = textureGrad(tFoldStone, slabUv, slabDx, slabDy).rgb * ${v(tint.dry)} * mix(vec3(1.0), ${v(tint.damp)}, uTurn) * slabTone * (1.0 - ${n(joint.dark)} * slabJoint);
vec3 relief = textureGrad(tFoldRelief, slabUv, slabDx, slabDy).xyz * 2.0 - 1.0;
float slabRough = textureGrad(tFoldRough, slabUv, slabDx, slabDy).g * mix(1.0, ${n(rough)}, uTurn);`;
