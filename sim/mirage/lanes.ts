import { lerp, smoothstep } from '../math.ts';

export const LANE_PLAN = {
  wide: { edge: 6.6, lane: 2.3 },
  narrow: { edge: 4.7, lane: 0.15 },
  narrows: [1812, 1892],
  widens: { land: [2216, 2292], sea: [2046, 2120] },
  whole: 0.999,
} as const;

export type RoadSide = 1 | -1;

const share = (station: number, [from, to]: readonly [number, number]): number => smoothstep(...LANE_PLAN.narrows, station) * (1 - smoothstep(from, to, station));

export const narrowBeside = (station: number, side: RoadSide): number => share(station, side > 0 ? LANE_PLAN.widens.land : LANE_PLAN.widens.sea);

export const narrowMiddle = (station: number): number => share(station, LANE_PLAN.widens.land);

export const edgeLineAt = (station: number, side: RoadSide): number => lerp(LANE_PLAN.wide.edge, LANE_PLAN.narrow.edge, narrowBeside(station, side));

export const laneLineAt = (station: number): number => lerp(LANE_PLAN.wide.lane, LANE_PLAN.narrow.lane, narrowMiddle(station));

export const laneCentreAt = (station: number): number => (laneLineAt(station) + lerp(LANE_PLAN.wide.edge, LANE_PLAN.narrow.edge, narrowMiddle(station))) / 2;

export const twoLanes = (station: number): boolean => narrowMiddle(station) > LANE_PLAN.whole;
