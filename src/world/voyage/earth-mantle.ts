import { glslNumber as n, glslVector as v } from '../mirage/glsl.ts';
import { HEAT } from './earth-plan.ts';
import { STONE_GLSL, STRATA } from './earth-strata.ts';

export const MANTLE = {
  cells: 27,
  tall: 2.7,
  share: { amber: 0.44, garnet: 0.7 },
  amber: { colour: [0.19, 0.06, 0.009], rough: 0.16, through: [1.2, 0.62, 0.16] },
  garnet: { colour: [0.12, 0.004, 0.004], rough: 0.11, through: [0.55, 0.05, 0.012] },
  matrix: { colour: [0.026, 0.015, 0.012], rough: 0.6 },
  facet: { tilt: 1.35, cells: 100, share: 0.5 },
  seam: { wide: 0.16, lit: [1.5, 3.4] },
  heat: { from: 0.4, to: 1.12, most: 0.84, patch: 0.3, patchScale: [2, 0.019] },
  inner: { lit: [0.42, 1.25], matrix: 0.2 },
  calm: { from: 0.36, to: 0.86, least: 0.62 },
} as const;

const { share, amber, garnet, matrix, facet, seam, heat, inner, calm } = MANTLE, wide = STRATA.around / MANTLE.cells;

export const MANTLE_GLSL = `${STONE_GLSL}
uniform float uLean;
float bedAt(vec3 at){ return at.z * uLean; }
vec4 grainCell(vec2 at, float wrap, out vec2 inside){
  vec2 cell = floor(at), who = vec2(0.0);
  float first = 9.0, second = 9.0;
  inside = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 next = cell + vec2(float(i), float(j)), key = vec2(mod(next.x, wrap), next.y), away = next + 0.12 + speck2(key) * 0.76 - at;
    float far = length(away);
    if (far < first) { second = first; first = far; who = key; inside = -away; }
    else second = min(second, far);
  }
  return vec4(who, first, second - first);
}
Stone groundAt(vec2 place, vec2 dx, vec2 dy, float bed, float wander, float at){
  vec2 inside, chipped, bent = place / vec2(${n(wide)}, ${n(MANTLE.tall)}) + (textureLod(tGrain, place * vec2(${n(5 / STRATA.around)}, 0.11), 0.0).rg - 0.5) * 0.55;
  vec4 cell = grainCell(bent, ${n(MANTLE.cells)}, inside), fine = grainCell(bent * ${n(facet.cells / MANTLE.cells)} + 3.3, ${n(facet.cells)}, chipped);
  vec2 dice = speck2(cell.xy + 4.7), lean = speck2(cell.xy + 11.3) - 0.5, small = speck2(fine.xy + 2.9) - 0.5;
  float deep = clamp((at - ${n(HEAT.mantle[0])}) / ${n(HEAT.mantle[1] - HEAT.mantle[0])}, 0.0, 1.0), melt = min(mix(${n(heat.from)}, ${n(heat.to)}, deep), ${n(heat.most)}) + (textureLod(tGrain, vec2(place.x * ${n(heat.patchScale[0] / STRATA.around)}, at * ${n(heat.patchScale[1])}), 0.0).r - 0.5) * ${n(heat.patch)};
  float edge = 1.0 - smoothstep(0.0, ${n(seam.wide)}, cell.w), dome = 1.0 - smoothstep(0.0, 0.75, cell.z), bright = 0.45 + 0.9 * dice.y + small.x * 0.7;
  Stone stone;
  bool pale = dice.x < ${n(share.amber)}, red = !pale && dice.x < ${n(share.garnet)};
  vec3 body = pale ? ${v(amber.colour)} : red ? ${v(garnet.colour)} : ${v(matrix.colour)}, through = pale ? ${v(amber.through)} : red ? ${v(garnet.through)} : vec3(${n(inner.matrix)});
  stone.colour = body * (0.7 + 0.6 * dice.y) * mix(1.0, 0.25, edge);
  stone.tilt = lean * ${n(facet.tilt)} + small * ${n(facet.tilt * facet.share)} + inside * 0.5;
  stone.high = dome;
  stone.rough = pale ? ${n(amber.rough)} : red ? ${n(garnet.rough)} : ${n(matrix.rough)};
  stone.metal = 0.0;
  stone.crack = edge;
  stone.glow = ember(melt * mix(0.55, 1.0, edge)) * edge * mix(${seam.lit.map(n).join(', ')}, deep * deep) + ember(melt * 0.94) * through * bright * (1.0 - edge) * mix(${inner.lit.map(n).join(', ')}, deep * deep) * mix(1.0, 0.55, dome);
  stone.glow *= mix(1.0, ${n(calm.least)}, smoothstep(${n(calm.from)}, ${n(calm.to)}, deep));
  return stone;
}`;
