import { glslNumber as n, glslVector as v } from '../mirage/glsl.ts';
import { HEAT } from './earth-plan.ts';

export const FROST = {
  colour: [0.18, 0.39, 0.5],
  crust: { from: 0.05, to: 0.75, high: [0.22, 0.66], most: 0.7, rough: 0.24 },
  lava: { core: 0.84, gain: 1.7, ragged: 0.5 },
} as const;

const { colour, crust, lava } = FROST;

export const FROST_GLSL = {
  colour: `float frosted = smoothstep(${n(crust.from)}, ${n(crust.to)}, vShine.x) * smoothstep(${n(crust.high[0])}, ${n(crust.high[1])}, stone.high) * ${n(crust.most)};
diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.31, 0.44, 0.55), ${v(colour)} * (0.4 + stone.high), frosted);
stone.rough = mix(stone.rough, ${n(crust.rough)}, frosted);`,
  glow: `float molten = clamp(vShine.z + (stone.crack - 0.5) * ${n(lava.ragged)} * smoothstep(0.0, 0.2, vShine.y), 0.0, 1.0);
totalEmissiveRadiance += crackGlow(stone.crack, mix(${n(HEAT.cracks[0])}, ${n(HEAT.cracks[1])}, vShine.y)) + ember(smoothstep(0.1, 0.8, molten) * ${n(lava.core)}) * ${n(lava.gain)};`,
} as const;
