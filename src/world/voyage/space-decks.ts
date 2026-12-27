import * as THREE from 'three';
import { clamp, smoothstep } from '../../../sim/math.ts';
import { smoothAt, type Keys } from '../../../sim/mirage/voyage.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { PLANET, SPACE_KEYS } from './space-plan.ts';

type Rgb = readonly [number, number, number];

export interface Deck {
  readonly passes: number;
  readonly holds: number;
  readonly soft: number;
  readonly cover: number;
  readonly thick: number;
  readonly tile: number;
  readonly shift: readonly [number, number];
  readonly shows: Keys;
  readonly sun: Rgb;
  readonly sky: Rgb;
}

export const DECKS: { readonly list: readonly [Deck, Deck, Deck] } & Record<string, unknown> = {
  list: [
    { passes: 2738, holds: 5, soft: 15, cover: 1, thick: 0.045, tile: 2.5, shift: [0.31, 0.12], shows: [[2664, 0], [2706, 1], [2760, 1], [2800, 0]], sun: [0.95, 0.62, 0.32], sky: [0.055, 0.105, 0.16] },
    { passes: 2779, holds: 1, soft: 13, cover: 0.74, thick: 0.09, tile: 5.4, shift: [0.62, 0.47], shows: [[2734, 0], [2742, 1], [2830, 1], [2880, 0]], sun: [0.97, 0.65, 0.35], sky: [0.055, 0.105, 0.165] },
    { passes: 2817, holds: 0.5, soft: 10, cover: 0.3, thick: 0, tile: 9, shift: [0.18, 0.77], shows: [[2734, 0], [2742, 1], [2850, 1], [2900, 0]], sun: [0.52, 0.36, 0.2], sky: [0.04, 0.08, 0.12] },
  ],
};

export const DECK_LOOK = {
  layers: { desktop: 4, phone: 2 },
  cuts: [0.52, 0.24],
  soft: 0.3,
  cirrus: 0.06,
  fades: 26,
  flattest: 0.07,
  texels: 1024,
  glare: { power: 7, share: 0.8 },
  toSun: [-0.5736, 0, 0.8192],
} as const;

export const deckHeight = (deck: Pick<Deck, 'passes'>): number => 10 ** smoothAt(SPACE_KEYS.height, deck.passes);

export function deckCover(v: number): number {
  let most = 0;
  for (const { passes, holds, soft, cover } of DECKS.list) most = Math.max(most, cover * (1 - smoothstep(holds, holds + soft, Math.abs(v - passes))));
  return most;
}

export function decksShown(v: number, into: THREE.Vector3): THREE.Vector3 {
  const [low, middle, high] = DECKS.list;
  return into.set(clamp(smoothAt(low.shows, v), 0, 1), clamp(smoothAt(middle.shows, v), 0, 1), clamp(smoothAt(high.shows, v), 0, 1));
}

const { list } = DECKS, { cuts, glare } = DECK_LOOK, count = list.length, rows = (value: (deck: Deck) => readonly number[]): string => `vec3[${count}](${list.map((deck) => vector(value(deck))).join(', ')})`;

export const DECK_GLSL = `const vec3 DECK_AT[${count}] = ${rows((deck) => [Number((deckHeight(deck) - deck.thick * 0.5).toFixed(4)), deck.thick, deck.tile])}, DECK_SUN[${count}] = ${rows(({ sun }) => sun)}, DECK_SKY[${count}] = ${rows(({ sky }) => sky)};
const vec2 DECK_SHIFT[${count}] = vec2[${count}](${list.map(({ shift }) => vector(shift)).join(', ')});
uniform sampler2D tDeck, tCirrus;
uniform vec3 uDecks;
float deckReach(float high, float mu){
  float b = (${number(PLANET.radius)} + uHigh) * mu, c = (uHigh - high) * (${number(2 * PLANET.radius)} + uHigh + high), room = b * b - c;
  if (room <= 0.0) return -1.0;
  float root = sqrt(room);
  if (c > 0.0) return b < 0.0 ? c / (root - b) : -1.0;
  return b > 0.0 ? -c / (b + root) : root - b;
}
vec4 decksAt(vec3 way, float mu, float facing, float fan){
  vec3 gathered = vec3(0.0), toSun = ${vector(DECK_LOOK.toSun)};
  vec2 along = vec2(dot(way, toSun), dot(way, cross(uUp, toSun)));
  float left = 1.0, glow = pow(max(facing, 0.0), ${number(glare.power)}) * ${number(glare.share)};
  for (int j = 0; j < ${count}; j++) {
    int i = mu > 0.0 ? j : ${count - 1} - j;
    float shown = uDecks[i];
    if (shown <= 0.0) continue;
    bool fibrous = i == ${count - 1};
    int layers = fibrous ? 1 : DECK_LAYERS;
    for (int k = 0; k < layers; k++) {
      float level = fibrous ? 0.0 : float(k) / float(max(layers - 1, 1)), s = deckReach(DECK_AT[i].x + DECK_AT[i].y * (mu > 0.0 ? level : 1.0 - level), mu);
      if (s <= 0.0) continue;
      float size = DECK_AT[i].z, blur = log2(max(s * fan / max(abs(mu), ${number(DECK_LOOK.flattest)}) / size * ${number(DECK_LOOK.texels)}, 1.0)), far = exp(-s / ${number(DECK_LOOK.fades)});
      vec2 uv = along * s / size + DECK_SHIFT[i];
      vec3 seen = fibrous ? textureLod(tCirrus, uv, blur).rrr : textureLod(tDeck, uv, blur).rgb;
      float cut = mix(${number(cuts[0])}, ${number(cuts[1])}, level), body = (fibrous ? seen.r * ${number(DECK_LOOK.cirrus)} : smoothstep(cut, cut + ${number(DECK_LOOK.soft)}, seen.r)) * shown * far;
      vec3 light = fibrous ? DECK_SUN[i] * (0.75 + glow) + DECK_SKY[i] : DECK_SUN[i] * seen.g * (1.0 + glow) + DECK_SKY[i] * (0.35 + 0.65 * seen.b);
      gathered += left * body * light;
      left *= 1.0 - body;
    }
  }
  return vec4(gathered, 1.0 - left);
}`;
