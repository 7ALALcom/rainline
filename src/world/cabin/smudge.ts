import { glsl, pair, vector } from './glsl.ts';

export const SMUDGE = {
  colour: [0.4, 0.375, 0.335],
  speck: { cell: 0.0047, share: 0.2, size: [0.00018, 0.0006], faint: 0.25, most: 0.36, strays: 0.7, sharpest: 0.0001, salts: { cell: 3.7, size: 17.3, strength: 57.9, at: [43.7, 91.1] } },
  film: { broad: 31, streaks: [11, 230], lean: 0.34, bow: 1.9, shares: [0.55, 0.45], from: [0.4, 0.86], most: 0.085 },
  rim: { dial: [0.7, 0.98], screen: 0.09, most: 0.12 },
  screen: [0.232, 0.076],
  print: { half: 0.0052, soft: 0.45, skin: 520, pressed: 0.45, most: 0.15 },
  prints: [[0.79, 0.86, 0.35, 1.5], [0.86, 0.74, -0.2, 1.4], [0.7, 0.66, 0.6, 1.5], [0.44, 0.4, 1.1, 3.6], [0.22, 0.7, 0.2, 1.4], [0.52, 0.84, -0.7, 2.6]],
  limit: 0.3,
  paper: { broad: 38, fine: 3.7, shares: [0.68, 0.32], from: [0.24, 0.72], old: [0.9, 0.82, 0.69], fresh: 1.04 },
} as const;

const { speck, film, rim, print, prints, paper } = SMUDGE;
const turned = [Math.cos(film.lean), Math.sin(film.lean)] as const;

export const SMUDGE_DECLARE = `
float smudgeHash(vec2 p){
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float smudgeNoise(vec2 p){
  vec2 cell = floor(p), inside = fract(p);
  inside = inside * inside * (3.0 - 2.0 * inside);
  return mix(mix(smudgeHash(cell), smudgeHash(cell + vec2(1.0, 0.0)), inside.x), mix(smudgeHash(cell + vec2(0.0, 1.0)), smudgeHash(cell + vec2(1.0, 1.0)), inside.x), inside.y);
}
float smudgeSpeck(vec2 at, float seen){
  vec2 cell = floor(at / ${glsl(speck.cell)}), inside = fract(at / ${glsl(speck.cell)}) - 0.5;
  float lot = smudgeHash(cell + ${glsl(speck.salts.cell)}), wide = mix(${pair(speck.size.map((size) => size / speck.cell))}, fract(lot * ${glsl(speck.salts.size)})), blur = max(seen / ${glsl(speck.cell)}, ${glsl(speck.sharpest)});
  vec2 off = (fract(lot * ${vector(speck.salts.at)}) - 0.5) * ${glsl(speck.strays)};
  return step(lot, ${glsl(speck.share)}) * mix(${glsl(speck.faint)}, 1.0, fract(lot * ${glsl(speck.salts.strength)})) * (1.0 - smoothstep(max(wide - blur, 0.0), wide + blur, length(inside - off))) * min(wide * wide / (blur * blur), 1.0);
}
float smudgePrint(vec2 off, vec2 way, float tall){
  vec2 laid = vec2(dot(off, way), dot(off, vec2(-way.y, way.x))) / (${glsl(print.half)} * vec2(1.0, tall));
  return 1.0 - smoothstep(${glsl(1 - print.soft)}, 1.0, length(laid));
}`;

export const SMUDGE_PAPER = `
  float smudgeAge = dot(vec2(smudgeNoise(smudgeAt * ${glsl(paper.broad)}), smudgeNoise(smudgeAt * ${glsl(paper.broad * paper.fine)})), ${vector(paper.shares)});
  diffuseColor.rgb *= mix(${vector(paper.old)}, vec3(${glsl(paper.fresh)}), smoothstep(${pair(paper.from)}, smudgeAge));`;

export const SMUDGE_LAID = `
float smudgeWide = smudgeNoise(smudgeAt * ${glsl(film.broad)}), smudgeAlong = dot(smudgeAt, ${vector(turned)}), smudgeAside = dot(smudgeAt, ${vector([-turned[1], turned[0]])}) + ${glsl(film.bow)} * smudgeAlong * smudgeAlong;
float smudged = ${glsl(film.most)} * smoothstep(${pair(film.from)}, dot(vec2(smudgeWide, smudgeNoise(vec2(smudgeAlong, smudgeAside) * ${vector(film.streaks)})), ${vector(film.shares)}));
if (onScreen) {
  vec2 smudgeRoom = (0.5 - abs(faceAt - 0.5)) * ${vector(SMUDGE.screen)};
  smudged += ${glsl(rim.most)} * smudgeWide * exp(-min(smudgeRoom.x, smudgeRoom.y) / ${glsl(rim.screen * SMUDGE.screen[1])});
  float smudgeTouched = ${prints.map(([x, y, turn, tall]) => `smudgePrint((faceAt - ${vector([x, y])}) * ${vector(SMUDGE.screen)}, ${vector([Math.cos(turn), Math.sin(turn)])}, ${glsl(tall)})`).join('\n    + ')};
  smudged += ${glsl(print.most)} * min(smudgeTouched, 1.0) * mix(${glsl(print.pressed)}, 1.0, smudgeNoise(smudgeAt * ${glsl(print.skin)}));
} else {
  vec2 smudgeRim = (onMain ? faceAt : fract(vMapUv * vec2(4.0, 2.0))) * 2.0 - 1.0;
  smudged += ${glsl(rim.most)} * smudgeWide * smoothstep(${pair(rim.dial)}, length(smudgeRim));
}
smudged = max(min(smudged, ${glsl(SMUDGE.limit)}), ${glsl(speck.most)} * smudgeSpeck(smudgeAt, smudgeSeen));
diffuseColor.rgb = mix(diffuseColor.rgb, ${vector(SMUDGE.colour)}, smudged);
totalEmissiveRadiance *= 1.0 - smudged;`;
