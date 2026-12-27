import { clamp, lerp } from '../math.ts';
import { buildTrack, type Track } from '../track.ts';
import { MIRAGE_COAST } from './course.ts';
import { SEA_LEVEL, type Way } from './sky-way.ts';
import { createVoyagePath, LOOP, loopPoints, type VoyagePath } from './voyage-path.ts';
import { MARK, VOYAGE, voyageShare } from './voyage.ts';

export interface VoyageWay extends Way {
  readonly path: VoyagePath;
  readonly metres: number;
  raced(along: number): number;
}

const GROUND_BELOW = -9000;
const shift = VOYAGE.metres - (VOYAGE.lands - VOYAGE.dives), ends = VOYAGE.dives + VOYAGE.metres;

export function createVoyageWay(main: Track, sky: Way): VoyageWay {
  const { dives, lands, metres } = VOYAGE, { samples } = sky.track, step = Math.round(LOOP.pointMetres / sky.track.spacing), before: (readonly [number, number])[] = [], after: (readonly [number, number])[] = [];
  for (let i = 0; i < samples.length; i += step) {
    const sample = samples[i];
    if (sample && sample.s < dives - LOOP.pointMetres / 2) before.push([sample.x, sample.z]);
    if (sample && sample.s > lands - LOOP.pointMetres / 2) after.push([sample.x, sample.z]);
  }
  const line: (readonly [number, number])[] = [];
  for (const { x, z, s } of samples) if (s > LOOP.lineFrom - LOOP.pointMetres / 2 && s < lands - LOOP.pointMetres / 2 && Math.round((s - LOOP.lineFrom) / sky.track.spacing) % step === 0) line.push([x, z]);
  const flat = buildTrack({ ...MIRAGE_COAST, points: [...before, ...loopPoints(sky.track).map(({ x, z }) => [x, z] as const), ...line, ...after] });
  const leaves = sky.toMain(dives), nears = sky.toMain(LOOP.lineFrom), returns = sky.toMain(lands), whole = main.length + returns - leaves, lineAt = ends - (lands - LOOP.lineFrom);
  const relief = sky.track.relief;
  return {
    name: 'voyage', metres: whole, path: createVoyagePath(flat, SEA_LEVEL),
    track: { ...flat, ...(relief ? { relief: { ...relief, rails: [], sides: { left: [], right: [] }, height: () => GROUND_BELOW, base: () => SEA_LEVEL, bank: () => 0, loose: () => 0, paved: () => true } } : {}), carried: [0, Number.POSITIVE_INFINITY] },
    toMain(along) {
      if (along <= dives) return sky.toMain(along);
      if (along >= ends) return sky.toMain(along - shift);
      if (along >= lineAt) return sky.toMain(along - shift);
      return lerp(leaves, nears, clamp((along - dives - MARK.bursts) / (MARK.falls - MARK.bursts), 0, 1));
    },
    fromMain: (station) => (station <= leaves ? sky.fromMain(station) : station >= nears ? sky.fromMain(station) + shift : dives),
    raced(along) {
      if (along <= dives) return sky.toMain(along);
      return along >= ends ? main.length + sky.toMain(along - shift) : leaves + voyageShare(along - dives) * whole;
    },
  };
}

export const voyageFits = ({ metres }: VoyageWay, distance: number, finish: number | null): boolean => finish === null || distance + metres < finish;
