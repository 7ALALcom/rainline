import { mod } from '../../../sim/math.ts';
import { roadLift } from '../../../sim/mirage/course.ts';
import { PLANT_ROW, type Dress } from './dress.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';
import { LAND } from './ground-plan.ts';

export type Plot = readonly [from: number, to: number, low: number, high: number];
export type Tree = readonly [station: number, row: number, scale: number];

export const VINE_PLOTS = {
  rise: 1.16,
  rows: 17,
  fallow: [[117, 138, 5, 7], [149, 174, 10, 13], [198, 227, 3, 6], [100, 124, 14, 17], [214, 256, 12, 17], [166, 188, 1, 2]] as readonly Plot[],
  young: [[130, 156, 1, 3], [176, 200, 8, 9]] as readonly Plot[],
  path: { from: 183, per: -3.1, half: 2.7 },
  olives: [[127, 6, 0.72], [160, 12, 0.66], [204, 5, 0.7], [220, 4, 0.6], [111, 16, 0.78], [226, 15, 0.7], [243, 13, 0.8]] as readonly Tree[],
  ragged: 3.4,
  shares: { turn: 61.7, tuft: 0.6, bush: 0.12, lost: 0.06, again: 0.1 },
  small: [0.34, 0.44],
  leaning: { share: 0.3, more: [0.05, 0.13] },
  tufts: { kinds: ['grass-a', 'grass-b', 'grass-c'], scale: [0.7, 1.35], stray: 0.7 },
  bushes: { kinds: ['scrub-b', 'scrub-a'], scale: [0.45, 0.75], stray: 0.4 },
  trees: { kinds: ['olive-a', 'olive-b'], sunk: 0.15 },
  ground: {
    luma: [0.2126, 0.7152, 0.0722],
    lip: 0.02,
    mask: { wall: 0.6, tread: 0.62 },
    stray: { metres: 2.6, shift: 19, along: 3.2, up: 0.5 },
    soft: [0.9, 0.2], up: [0.45, 0.5],
    path: [0.7, 1.2],
    bank: { metres: 9, apart: 5.3, shift: 2.7, stone: [0.36, 0.42], over: [0.58, 0.66] },
    lane: { metres: 21, apart: 3.1, shift: 40.3, from: [0.5, 0.62], share: 0.85 },
    stone: { wide: 0.5, high: 0.23, apart: 7, wave: [0.7, 1.3], sway: 0.5, turn: 3.7, tone: [0.7, 1.22], joint: 0.5, edge: [0.04, 0.2], gone: [0.3, 0.9], colour: [1.02, 0.98, 0.9], bare: 1.1 },
    grass: [0.98, 0.97, 0.87],
    grown: { metres: 1.7, along: 2.6, shift: 7.3, shares: [0.62, 0.38], from: [0.34, 0.6], bare: 0.3, share: 0.85 },
    dust: [1.95, 1.7, 1.4],
    steps: { count: 4, edge: [0.1, 0.4], tone: [0.7, 1.08] },
    tilled: 0.8,
  },
} as const;

export type Standing = 'vine' | 'young' | 'tuft' | 'bush' | 'gone';

const within = ([from, to, low, high]: Plot, station: number, row: number): boolean => station > from && station < to && row >= low && row <= high;
const between = ([low, high]: readonly [number, number], share: number): number => low + (high - low) * share;

export const vineRow = (station: number, y: number): number => Math.round((y - roadLift(station) - LAND.terraceTop) / VINE_PLOTS.rise);
export const onPath = (station: number, row: number): boolean => Math.abs(station - VINE_PLOTS.path.from - VINE_PLOTS.path.per * row) < VINE_PLOTS.path.half;

export function standing(station: number, row: number, seed: number): Standing {
  const { fallow, young, ragged, shares } = VINE_PLOTS, loose = station + (seed - 0.5) * ragged, chance = mod(seed * shares.turn, 1);
  if (onPath(station, row)) return 'gone';
  if (fallow.some((plot) => within(plot, loose, row))) return chance < shares.tuft ? 'tuft' : chance < shares.tuft + shares.bush ? 'bush' : 'gone';
  if (young.some((plot) => within(plot, loose, row))) return chance < shares.lost ? 'gone' : 'young';
  return chance < shares.lost ? 'gone' : chance < shares.lost + shares.again ? 'young' : 'vine';
}

export function withVinePlots(dress: Dress): Dress {
  const { plants, note } = dress, wide = Object.keys(PLANT_ROW).length, { olives, small, leaning, tufts, bushes, trees, shares } = VINE_PLOTS, made = new Float32Array(plants.length), spots: { readonly at: number; readonly station: number; readonly row: number }[] = [];
  for (let at = 0; at < plants.length; at += wide) if (note.plants[plants[at + PLANT_ROW.piece] ?? -1]?.startsWith('vine-')) {
    const station = plants[at + PLANT_ROW.station] ?? 0;
    spots.push({ at, station, row: vineRow(station, plants[at + PLANT_ROW.y] ?? 0) });
  }
  if (spots.length === 0) return dress;
  const wood = new Map(olives.flatMap((tree) => {
    const away = (spot: typeof spots[number]): number => (spot.row === tree[1] ? Math.abs(spot.station - tree[0]) : Infinity), found = spots.reduce((best, spot) => (away(spot) < away(best) ? spot : best));
    return Number.isFinite(away(found)) ? [[found.at, tree] as const] : [];
  })), rows = new Map(spots.map((spot) => [spot.at, spot]));
  let into = 0;
  for (let at = 0; at < plants.length; at += wide) {
    const spot = rows.get(at), next = plants.slice(at, at + wide), seed = next[PLANT_ROW.seed] ?? 0, tree = wood.get(at), set = (field: keyof typeof PLANT_ROW, value: number): void => { next[PLANT_ROW[field]] = value; }, own = mod(seed * shares.turn * shares.turn, 1);
    const grown = (kinds: readonly string[], scale: number, stray: number): boolean => {
      const piece = note.plants.indexOf(kinds[Math.floor(own * kinds.length)] ?? '');
      set('piece', piece);
      set('scale', scale);
      set('yaw', seed * Math.PI * 2);
      set('x', (next[PLANT_ROW.x] ?? 0) + (seed - 0.5) * stray);
      set('z', (next[PLANT_ROW.z] ?? 0) + (own - 0.5) * stray);
      return piece >= 0;
    };
    if (spot && tree) {
      set('y', (next[PLANT_ROW.y] ?? 0) - trees.sunk);
      if (!grown(trees.kinds, tree[2], 0)) continue;
    } else if (spot) {
      const kind = standing(spot.station, spot.row, seed);
      if (kind === 'gone' || kind === 'tuft' && !grown(tufts.kinds, between(tufts.scale, own), tufts.stray) || kind === 'bush' && !grown(bushes.kinds, between(bushes.scale, own), bushes.stray)) continue;
      if (kind === 'young') set('scale', between(small, own));
      if (kind === 'vine' && own < leaning.share) set('lean', (next[PLANT_ROW.lean] ?? 0) + between(leaning.more, own / leaning.share));
    }
    made.set(next, into);
    into += wide;
  }
  return { ...dress, plants: made.slice(0, into) };
}

const { ground, path } = VINE_PLOTS;
const area = ([from, to, low, high]: Plot): string => `smoothstep(${n(-ground.soft[0])}, ${n(ground.soft[0])}, min(plotAt.y - ${n(from)}, ${n(to)} - plotAt.y)) * smoothstep(${n(-ground.soft[1])}, ${n(ground.soft[1])}, min(plotAt.x - ${n(+(low - ground.up[0]).toFixed(2))}, ${n(+(high + ground.up[1]).toFixed(2))} - plotAt.x))`;
const all = (plots: readonly Plot[]): string => plots.map(area).reduce((sum, one) => `max(${sum}, ${one})`);

export const PLOT_GLSL = {
  vertex: { declare: 'varying vec2 vTerrace;', body: 'vTerrace = uv;' },
  declare: 'varying vec2 vTerrace;',
  found: `float plotStray = wildNoise(vMirage.xz / ${n(ground.stray.metres)} + ${n(ground.stray.shift)}) - 0.5;
vec2 plotAt = vTerrace + vec2(plotStray * ${n(ground.stray.up)}, plotStray * ${n(ground.stray.along)});
float plotPath = 1.0 - smoothstep(${ground.path.map(n).join(', ')}, abs(vTerrace.y - ${n(path.from)} - ${n(path.per)} * vTerrace.x + plotStray) / ${n(path.half)});
float plotFallow = ${all(VINE_PLOTS.fallow)}, plotYoung = ${all(VINE_PLOTS.young)};
float plotBank = wildNoise(vec2(vTerrace.y / ${n(ground.bank.metres)}, floor(vTerrace.x + ${n(ground.lip)}) * ${n(ground.bank.apart)} + ${n(ground.bank.shift)})), plotLane = wildNoise(vec2(vTerrace.y / ${n(ground.lane.metres)}, floor(vTerrace.x + 0.5) * ${n(ground.lane.apart)} + ${n(ground.lane.shift)}));
float plotStone = (1.0 - smoothstep(${ground.bank.stone.map(n).join(', ')}, plotBank)) * terraceWall * (1.0 - plotPath), plotOver = mix(max(plotFallow, smoothstep(${ground.lane.from.map(n).join(', ')}, plotLane) * ${n(ground.lane.share)}), max(smoothstep(${ground.bank.over.map(n).join(', ')}, plotBank), plotFallow) * (1.0 - plotStone), terraceWall) * (1.0 - plotPath);
vec3 plotMask = vec3(terraceWall * mix(${n(ground.mask.wall)}, ${n(ground.stone.bare)}, plotStone) * (1.0 - plotOver), ${n(ground.mask.tread)} * (1.0 - plotOver), plotOver);`,
  worn: `vec2 plotBlock = vec2(vTerrace.y / ${n(ground.stone.wide)}, fract(vTerrace.x + ${n(ground.lip)}) * ${n(+(VINE_PLOTS.rise / ground.stone.high).toFixed(3))});
plotBlock.x += wildHash(vec2(floor(plotBlock.y), floor(vTerrace.x + ${n(ground.lip)}))) * ${n(ground.stone.apart)} + (wildNoise(plotBlock * ${v(ground.stone.wave)}) - 0.5) * ${n(ground.stone.sway)};
vec2 plotCell = floor(plotBlock), plotIn = fract(plotBlock), plotEdge = min(plotIn, 1.0 - plotIn);
float plotSeen = 1.0 - smoothstep(${ground.stone.gone.map(n).join(', ')}, max(fwidth(vTerrace.y) / ${n(ground.stone.wide)}, fwidth(vTerrace.x) * ${n(+(VINE_PLOTS.rise / ground.stone.high).toFixed(3))}));
float plotTone = mix(1.0, mix(${ground.stone.tone.map(n).join(', ')}, wildHash(plotCell + ${n(ground.stone.turn)})) * mix(${n(ground.stone.joint)}, 1.0, smoothstep(${ground.stone.edge.map(n).join(', ')}, min(plotEdge.x * ${n(+(ground.stone.wide / ground.stone.high).toFixed(3))}, plotEdge.y))), plotSeen);
float plotLight = dot(terrace.colour, ${v(ground.luma)}), plotRiser = fract(vTerrace.x * ${n(ground.steps.count)});
float plotGrown = mix(${n(ground.grown.bare)}, 1.0, smoothstep(${ground.grown.from.map(n).join(', ')}, ${n(ground.grown.shares[0])} * wildNoise(vec2(vTerrace.y / ${n(ground.grown.along)}, vTerrace.x * ${n(ground.grown.metres)} + ${n(ground.grown.shift)})) + ${n(ground.grown.shares[1])} * earthTuft));
earthColour = mix(earthColour, terrace.colour * ${v(ground.grass)}, plotOver * plotGrown * ${n(ground.grown.share)});
earthColour = mix(earthColour, plotLight * ${v(ground.stone.colour)} * plotTone, plotStone);
earthColour *= mix(1.0, ${n(ground.tilled)}, plotYoung * (1.0 - terraceWall));
earthColour = mix(earthColour, plotLight * ${v(ground.dust)} * mix(1.0, mix(${ground.steps.tone.map(n).join(', ')}, smoothstep(${ground.steps.edge.map(n).join(', ')}, plotRiser)), terraceWall * plotSeen), plotPath);`,
} as const;
