import { clamp, lerp } from '../../../sim/math.ts';
import { roadLift } from '../../../sim/mirage/course.ts';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import { frameAlong, locate, type Track, type TrackFrame } from '../../../sim/track.ts';

export type Knot = readonly [station: number, value: number];
export type Mark = readonly [station: number, lateral: number];
export type Plot = readonly [kind: number, station: number, front: number, turn: number, floor: number, wash: string, hue: number];

export const ROWS = ['front', 'back', 'climb', 'above'] as const;
export type Row = (typeof ROWS)[number];

export interface KitForm {
  readonly left: number;
  readonly right: number;
  readonly back: number;
  readonly front: number;
  readonly tall: number;
}

const form = (left: number, right: number, back: number, front: number, tall: number): KitForm => ({ left, right, back, front, tall });

export const KIT_FORMS: readonly KitForm[] = [
  form(3.3, 3.3, 4.3, 4.3, 16.48), form(6.3, 6.3, 4.4, 4.4, 10.6), form(4, 4, 4.2, 4.2, 15.64), form(5.2, 5.4, 4.6, 4.2, 13.7),
  form(3.1, 3.1, 3.1, 3.1, 16.4), form(6.5, 6.5, 3.9, 3.9, 13.56), form(4.8, 4.8, 4, 4, 10.25), form(5.6, 5.2, 4.4, 4.5, 16.33),
  form(6.2, 5.8, 5.4, 5, 16.4), form(3.2, 3.2, 3.6, 3.6, 16.35), form(5.2, 5.2, 4.3, 4.3, 13.67), form(6, 6, 4.8, 4.8, 16.4),
  form(4.3, 4.2, 3.6, 4, 10.37), form(5, 5, 4.1, 4.1, 13.2), form(4.4, 4.4, 4.3, 4.3, 16.49), form(3.6, 3.6, 5, 5, 9.9),
];

export const VILLAGE = {
  from: 1797,
  until: 2015,
  quay: {
    top: [[1797, 1.4], [1860, 1.4], [1886, 1.55], [2015, 1.5]],
    edge: [
      [1797, -46.6], [1806, -47.1], [1822, -47.6], [1845, -47.3], [1864, -47], [1864, -37], [1881, -37], [1881, -49.4], [1892, -50.3], [1910, -50.9], [1930, -50.9],
      [1945, -50.3], [1960, -49], [1972, -47.2], [1985, -44.6], [1995, -41.8], [2003, -39], [2010, -35.6], [2015, -31.5],
    ],
    back: [[1797, -29], [2004, -27], [2015, -26]],
  },
  slip: { from: 1864, until: 1881, inner: -37, outer: -51.4, low: -1.5 },
  mole: { from: 1799, until: 1777.5, lateral: [-44.6, -46.4], half: 2.1, round: 3.1, top: 1.75, parapet: 0.85 },
  terrace: {
    top: [[1797, -3.7], [1850, -3.4], [1885, -2.4], [1915, -1.2], [1950, 0.6], [1985, 1.9], [2015, 2.2]],
    front: [[1797, -31.8], [1822, -31.4], [1845, -31.6], [1862, -31.2], [1864, -27.6], [1881, -27.6], [1883, -31.2], [1910, -31], [1934, -30.8], [1945, -30.8], [1985, -29.6], [2005, -28.6], [2012, -26]],
    back: [[1797, -17], [1850, -17], [1885, -17.5], [1915, -18.5], [1950, -19], [1985, -19.6], [2012, -21]],
    until: 2009,
    parapet: 0.92,
  },
  stairs: [{ station: 1938.2, foot: -41, head: -30.9, wide: 3.4, arc: 0.79 }, { station: 1833.4, foot: -35, head: -31.5, wide: 2.6, arc: 0.98 }],
  rocks: [
    [1796.4, -49.3, 1], [1794.2, -50, 1.2], [1792, -49.4, 0.9], [1789.8, -50.2, 1.3], [1787.3, -49.7, 1], [1785, -50.6, 1.1], [1782.6, -50, 1.3], [1780.2, -51, 1], [1777.8, -50.6, 1.4], [1775.2, -51, 1.1],
    [1773, -50, 1.3], [1771.8, -47.8, 1.2], [1771.6, -45.4, 1], [1773, -43.2, 1.2], [1791, -51.4, 0.7], [1783.8, -52, 0.8], [1776.4, -52.4, 0.8], [1770.4, -49.4, 0.8],
    [2009.2, -38.2, 0.9], [2011.4, -36.8, 1.2], [2013.2, -35, 1.1], [2015, -33.4, 1.4], [2015.4, -36.2, 1.1], [2017, -35.6, 0.8], [2014.2, -36.6, 0.8], [2013, -37.6, 0.9],
    [2030.8, -35.2, 1.2], [2032.2, -34.8, 0.8], [2033, -35.4, 0.7], [2041.4, -34, 1.3], [2043, -33.6, 0.9], [2044.6, -34.2, 0.8], [2050.2, -33.4, 0.9], [2051.4, -32.6, 1.4], [2053, -32, 1.1], [2054.6, -32.6, 1.2], [2056.6, -31.8, 0.9], [2058.8, -32.2, 1.3], [2061.2, -31.9, 0.8],
    [1795.8, -17.6, 1.2], [1795.4, -21.6, 0.9], [1795.3, -26.8, 0.6], [1795.6, -32.2, 1.3], [1794.6, -34.2, 1], [1795.4, -36.4, 1.2], [1795, -39, 0.9], [1794.2, -33, 0.7],
  ],
  berths: [[1804.8, 0.78, 4], [1816.6, 0.7, 1], [1821.4, 0.84, 7], [1841.4, 0.74, 6], [1846.2, 0.8, 2], [1889.4, 0.8, 0], [1899.4, 0.72, 3], [1905.6, 0.82, 1], [1924, 0.76, 5], [1930.4, 0.72, 4], [1950.2, 0.64, 6], [1972.6, 0.62, 2]],
  berth: { gap: 1.1, sway: 0.06, turn: 2.4, lamp: 3 },
  waters: { from: 1755, until: 2022, inner: -30, outer: -64 },
  trees: [
    ['umbrella', 1866.2, -24.8, 0.66], ['cypress', 1935, -26.2, 0.86], ['cypress', 1941.6, -25.2, 1], ['cypress', 1941.3, -28, 0.7], ['cypress', 1977.9, -33.6, 1.12], ['cypress', 1835.2, -27.8, 0.82], ['olive', 1836.4, -25, 0.9],
    ['olive', 1813.6, -26.6, 1.1], ['olive', 1818.2, -23.4, 0.94], ['olive', 1874.4, -23, 0.8], ['olive', 1982.6, -42, 0.72], ['olive', 1996.9, -39.2, 0.62],
    ['agave', 1870.6, -24.2, 1.4], ['agave', 1878.2, -25.2, 1.2], ['agave', 1939.6, -24.2, 1.4], ['lucida', 1868.6, -22.6, 1.6], ['lucida', 1877, -22, 1.8], ['lucida', 1937, -22.6, 1.8], ['lucida', 1819.8, -26.4, 1.6], ['lucida', 1811.8, -22.4, 1.7],
  ],
  slope: [
    ['umbrella', 2063.5, -20.2, 0.8, 5.23], ['cypress', 2060.2, -24.4, 1, 1.24], ['cypress', 2061.8, -27.2, 0.8, -1.65], ['cypress', 2041.5, -19.2, 0.86, 6.35], ['olive', 2049.6, -17.8, 0.8, 7.75], ['olive', 2067, -22.6, 0.9, 2.5],
    ['burchell', 2052.8, -29.4, 1.2, -3.99], ['burchell', 2065.5, -25.4, 1.2, -0.24], ['scrub', 2055.6, -29.2, 1.4, -3.44], ['lucida', 2058.4, -28.4, 1.7, -2.16], ['agave', 2054.2, -27.6, 1.4, -2.01], ['agave', 2062.6, -29.6, 1.5, -3.92],
  ],
  climbers: [[1808.9, -31.8, 1.3], [1820.2, -31.4, 1.2], [1851.2, -31.6, 1.35], [1865.4, -27.6, 1.4], [1879.6, -27.6, 1.45], [1933.4, -30.8, 1.35], [1944.4, -30.8, 1.3], [1978.6, -29.8, 1.3]],
  roofs: 5.3,
  front: [
    [15, 1803.5, -42.5, 16, -8.7, 'coral', 5], [12, 1814.5, -43.5, 8, -5.6, 'cream', 0], [6, 1825.5, -42, 14, -8.7, 'rosso', 1], [1, 1842.5, -43.5, 10, -5.6, 'ochre', 0], [13, 1857, -42.5, 12, -8.7, 'salmon', 6],
    [3, 1889, -45.8, 14, -8.55, 'rosso', 0], [9, 1899.5, -45.6, 10, -8.9, 'butter', 3], [10, 1911, -46.6, 8, -5.45, 'cream', 0], [5, 1925.5, -46.6, 8, -5.45, 'terracotta', 1], [2, 1947.5, -46.2, 6, -8.55, 'gold', 2],
    [0, 1957.5, -45.8, 3, -8.55, 'coral', 0], [7, 1969, -43.8, 4, -5.45, 'sage', 4], [8, 1987, -40, 0, -5.45, 'shell', 0], [14, 2001.5, -36.2, -4, -5.45, 'apricot', 6],
  ],
  back: [
    [12, 1804, -30, 10, -9.8, 'straw', 3], [3, 1828, -29.5, 8, -9.72, 'butter', 2], [15, 1843, -29.6, 12, -9.7, 'rose', 1], [4, 1856.5, -29.6, 8, -12.6, 'cream', 4], [12, 1887, -29.5, 12, -8.6, 'sage', 3],
    [5, 1900, -29.5, 8, -11, 'apricot', 0], [3, 1914, -29.5, 8, -7.45, 'rose', 6], [0, 1926, -29, 10, -9.95, 'straw', 1], [12, 1948, -29, 4, -2.6, 'rosso', 2], [14, 1960, -28.5, 4, -5.25, 'cream', 0],
    [11, 1974, -28.5, 4, -7.82, 'salmon', 1], [1, 1990, -27.5, 2, -4.25, 'terracotta', 0], [4, 2002.5, -26.6, 0, -4.12, 'gold', 3],
  ],
  climb: [[1, 2023.5, -33, -6, -3.4, 'rosso', 0], [12, 2036, -31.4, -2, -1.6, 'gold', 3], [15, 2046.5, -30.8, 4, -0.4, 'coral', 1]],
  above: [[3, 2012.6, -24.9, -2, -1.3, 'ochre', 4], [10, 2025, -24.4, -3, -1.6, 'rose', 2], [0, 2036.4, -24.2, 2, -4.3, 'terracotta', 6], [4, 2054.5, -25.5, 6, -4.2, 'apricot', 1]],
} as const satisfies Readonly<Record<Row, readonly Plot[]>> & Readonly<Record<string, unknown>>;

const blank = (): TrackFrame => ({ x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });

export function along(knots: readonly Knot[], station: number): number {
  const after = knots.findIndex(([at]) => at >= station), to = knots[after === -1 ? knots.length - 1 : after], from = knots[after === -1 ? knots.length - 1 : Math.max(0, after - 1)];
  if (!from || !to) return 0;
  return to[0] === from[0] ? to[1] : lerp(from[1], to[1], clamp((station - from[0]) / (to[0] - from[0]), 0, 1));
}

export interface Span {
  readonly from: Mark;
  readonly to: Mark;
}

export const edgeSpans = (marks: readonly Mark[]): Span[] => marks.slice(1).flatMap((to, i) => {
  const from = marks[i];
  return from && to[0] > from[0] ? [{ from, to }] : [];
});

export const edgeAt = (station: number): number => {
  const span = edgeSpans(VILLAGE.quay.edge).find(({ from, to }) => station >= from[0] && station <= to[0]);
  return span ? lerp(span.from[1], span.to[1], (station - span.from[0]) / (span.to[0] - span.from[0])) : 0;
};

export const quayAt = (station: number): number => SEA_LEVEL + along(VILLAGE.quay.top, station);
export const terraceAt = (station: number): number => along(VILLAGE.terrace.top, station);
export const roofLimit = (station: number): number => roadLift(station) + VILLAGE.roofs;

export function spotAt(track: Track, station: number, lateral: number): readonly [x: number, z: number] {
  const at = frameAlong(track, station, blank());
  return [at.x + at.nx * lateral, at.z + at.nz * lateral];
}

export function villageWaters(track: Track): (x: number, z: number) => boolean {
  const { from, until, inner, outer } = VILLAGE.waters;
  return (x, z) => {
    const { progress, lateral } = locate(track, x, z, null);
    return progress > from && progress < until && lateral < inner && lateral > outer;
  };
}

export function facingAt(track: Track, station: number, turn: number): readonly [x: number, z: number] {
  const at = frameAlong(track, station, blank()), angle = turn * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  return [-at.nx * cos - at.tx * sin, -at.nz * cos - at.tz * sin];
}

export interface VillageHouse {
  readonly kind: number;
  readonly station: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly wash: string;
  readonly hue: number;
  readonly ground: number;
  readonly row: Row;
}

export function villageHouses(track: Track): VillageHouse[] {
  return ROWS.flatMap((row) => VILLAGE[row].map(([kind, station, front, turn, floor, wash, hue]): VillageHouse => {
    const [x, z] = spotAt(track, station, front), [dx, dz] = facingAt(track, station, turn), deep = KIT_FORMS[kind]?.front ?? 0;
    return { kind, station, x: x - dx * deep, y: floor, z: z - dz * deep, yaw: Math.atan2(dx, dz), wash, hue, ground: row === 'front' ? quayAt(station) : row === 'back' ? terraceAt(station) : floor, row };
  }));
}
