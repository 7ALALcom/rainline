import { clamp, lerp, smoothstep } from '../../sim/math.ts';
import { SKY } from '../../sim/mirage/sky-way.ts';
import { MARK, VOYAGE } from '../../sim/mirage/voyage.ts';
import type { CraftShot } from './craft-view.ts';

type Span = readonly [number, number];

export interface VoyageScene extends Readonly<CraftShot> {
  readonly from: Span;
  readonly until: Span;
}

const { dives, metres, lands } = VOYAGE, fromSky = (along: number): number => along - dives, toLanding = (along: number): number => metres + along - lands, [bore, cave] = MARK.crystals, [lake, crust] = MARK.lava, [melt, solid] = MARK.core;

export const VOYAGE_SCENES = {
  sea: { from: [fromSky(SKY.splashes - 30), fromSky(SKY.splashes + 24)], until: [30, 104], distance: 1.5, height: -0.28, side: 0, aim: 0, ahead: 3.4, look: -0.4, turn: 0, fov: 5 },
  duck: { from: [2, 26], until: [44, 84], distance: -0.4, height: -1.7, side: -0.6, aim: 0, ahead: 2, look: 0.2, turn: 0, fov: 2 },
  dive: { from: [42, 90], until: [92, 152], distance: 0.9, height: 1.1, side: -2.7, aim: -0.5, ahead: 1.2, look: -0.7, turn: 0, fov: 0 },
  reef: { from: [84, 170], until: [410, 500], distance: 3.4, height: 0.5, side: 0, aim: 0, ahead: 6, look: 0.5, turn: 0.12, fov: 7 },
  whale: { from: [292, 340], until: [392, 440], distance: 0.8, height: -1, side: -1.2, aim: -0.4, ahead: 5, look: 3.1, turn: 0, fov: 4 },
  brink: { from: [436, 500], until: [540, 600], distance: 2.3, height: 1.2, side: 0, aim: 0, ahead: 4, look: -1.6, turn: 0, fov: 6 },
  bit: { from: [532, 574], until: [636, MARK.bites + 14], distance: 0.6, height: 0.9, side: 3.4, aim: -0.7, ahead: 1.4, look: -0.5, turn: 0, fov: -2 },
  bore: { from: [MARK.bites, 726], until: [980, bore + 14], distance: 0.4, height: -0.35, side: 0, aim: 0, ahead: 4, look: -0.5, turn: 0, fov: 9 },
  crystals: { from: [bore - 14, bore + 44], until: [cave - 34, cave + 6], distance: 4.8, height: 0.9, side: 1.1, aim: -0.2, ahead: 6, look: 0, turn: 0, fov: 12 },
  heat: { from: [cave, cave + 40], until: [lake - 24, lake + 8], distance: 0.4, height: -0.35, side: 0, aim: 0, ahead: 4, look: -0.5, turn: 0, fov: 9 },
  chamber: { from: [lake - 8, lake + 46], until: [crust - 34, crust + 12], distance: 4.6, height: 0.7, side: -1.4, aim: -0.2, ahead: 6, look: 0, turn: 0, fov: 12 },
  melt: { from: [crust, crust + 60], until: [melt, melt + 60], distance: 0.6, height: -0.2, side: 0, aim: 0, ahead: 5, look: -0.3, turn: 0, fov: 11 },
  core: { from: [melt, VOYAGE.centre - 10], until: [VOYAGE.centre + 20, solid], distance: 1.6, height: -0.3, side: 0, aim: 0, ahead: 8, look: 0, turn: 0, fov: 19 },
  throat: { from: [solid - 60, solid + 30], until: [MARK.bursts - 60, MARK.bursts], distance: 1.4, height: -0.3, side: 0, aim: 0, ahead: 8, look: 0, turn: 0, fov: 13 },
  ignite: { from: [MARK.bursts - 6, MARK.bursts + 40], until: [2690, 2790], distance: 4.2, height: 0.4, side: 3.6, aim: -0.5, ahead: 2, look: -0.4, turn: 0, fov: 2 },
  climb: { from: [2700, 2800], until: [3020, 3140], distance: 4.6, height: 0.8, side: 0, aim: 0, ahead: 7, look: 0.4, turn: 0, fov: 10 },
  orbit: { from: [3020, 3160], until: [3900, 4040], distance: 4.8, height: 0.7, side: -1.2, aim: -0.4, ahead: 6, look: 0.5, turn: 0.1, fov: 3 },
  fire: { from: [3960, 4080], until: [4360, 4440], distance: 0.6, height: 0.1, side: 0, aim: 0, ahead: 5, look: -0.3, turn: 0, fov: 11 },
  spread: { from: [4420, 4470], until: [4530, 4640], distance: 3.6, height: 1, side: 2.8, aim: -0.3, ahead: 3, look: -0.7, turn: 0, fov: 4 },
  glide: { from: [4540, 4660], until: [4990, 5080], distance: 4.3, height: 0.9, side: 0, aim: 0, ahead: 6, look: -0.6, turn: 0.17, fov: 6 },
  touch: { from: [5030, 5104], until: [metres - 62, metres - 6], distance: 1.2, height: 0.1, side: -2.6, aim: -0.5, ahead: 1, look: -0.5, turn: 0, fov: 0 },
  crest: { from: [toLanding(SKY.closes - 58), toLanding(SKY.closes - 14)], until: [toLanding(SKY.closes + 12), toLanding(SKY.closes + 78)], distance: 0.6, height: 0.2, side: 0, aim: 0, ahead: 2, look: 0.25, turn: 0, fov: 3 },
} as const satisfies Record<string, VoyageScene>;

export const VOYAGE_SLOW = {
  dive: { most: 0.42, down: [0, 16], up: [58, 92] },
  bit: { most: 0.4, down: [556, 580], up: [640, 664] },
  cave: { most: 0.24, down: [bore, bore + 26], up: [cave - 50, cave - 10] },
  ignite: { most: 0.46, down: [MARK.bursts + 2, MARK.bursts + 24], up: [2668, 2730] },
  station: { most: 0.3, down: [3540, 3576], up: [3622, 3670] },
  spread: { most: 0.32, down: [4444, 4470], up: [4512, 4560] },
  touch: { most: 0.4, down: [5112, 5140], up: [metres + 2, metres + 40] },
} as const satisfies Record<string, { readonly most: number; readonly down: Span; readonly up: Span }>;

export const VOYAGE_JOLTS = { places: [[24, 2.2], [MARK.bites, 4.6], [bore, 3], [cave + 4, 3.2], [lake, 2.4], [crust - 8, 3.2], [crust + 10, 1.8], [MARK.bursts, 5], [MARK.bursts + 26, 3.4], [MARK.wings - 2, 2.6], [metres - 4, 1.6]], farthest: 24 } as const satisfies { readonly places: readonly Span[]; readonly farthest: number };

export const VOYAGE_ROOM = { beside: 1.7, high: 3.2, from: [2.6, 5.4] } as const;

export const VOYAGE_SHOTS: readonly VoyageScene[] = Object.values(VOYAGE_SCENES);
const SLOWS: readonly { readonly most: number; readonly down: Span; readonly up: Span }[] = Object.values(VOYAGE_SLOW);

export const voyagePaceAt = (v: number): number => 1 - Math.min(0.6, SLOWS.reduce((sum, { most, down, up }) => sum + most * smoothstep(...down, v) * (1 - smoothstep(...up, v)), 0));

export function tripJolt(before: number, now: number): number {
  if (!(now > before) || now - before > VOYAGE_JOLTS.farthest) return 0;
  return VOYAGE_JOLTS.places.reduce((sum, [at, strength]) => (before < at && now >= at ? sum + strength : sum), 0);
}

export const voyageAir = (v: number): number => smoothstep(MARK.reef, MARK.reef + 60, v) * (1 - smoothstep(metres - 90, metres - 20, v));

export function tightSide(side: number, room: number): number {
  const most = lerp(VOYAGE_ROOM.beside, Math.abs(side), smoothstep(...VOYAGE_ROOM.from, room));
  return clamp(side, -most, most);
}
