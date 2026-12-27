import { LANE_PLAN } from '../../../sim/mirage/lanes.ts';
import { glslNumber as n } from './glsl.ts';

const { narrows, widens, wide, narrow } = LANE_PLAN;

const metres = (length: number): string => n(Number(length.toFixed(4)));
const share = (at: string, [from, to]: readonly [number, number]): string => `smoothstep(${n(narrows[0])}, ${n(narrows[1])}, ${at}) * (1.0 - smoothstep(${n(from)}, ${n(to)}, ${at}))`;

export const middleShare = (at: string): string => share(at, widens.land);

export const laneWidth = (narrowed: string): string => `mix(${metres((wide.edge + wide.lane) / 2)}, ${metres(narrow.edge + narrow.lane)}, ${narrowed})`;

export const besideShare = (across: string, at: string): string => `(${across} > 0.0 ? ${share(at, widens.land)} : ${share(at, widens.sea)})`;
