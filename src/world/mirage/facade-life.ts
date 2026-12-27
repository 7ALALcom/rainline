import { span } from './facade-light.ts';
import { heldGlow, RHYTHM } from './facade-rhythm.ts';
import { lampLevel, PANE, type LampLevels } from './facade-styles.ts';
import { glslNumber as glsl, glslVector as vec, glslVectors } from './glsl.ts';

export const LIFE = {
  late: { house: [0.4, 1.6], stack: [0.4, 1.6], storeys: [4, 5], most: 1.9 },
  near: { more: 1.45, gain: 2.3 },
  held: { near: 2.6, far: 0.62 },
  office: {
    gain: 3.1, room: 0.3, used: 0.95, own: [0.65, 0.7],
    floors: { whole: 0.08, part: 0.12, some: 0.26 },
    part: { ends: [0.2, 0.8], metres: 21, inside: 0.5 },
    teams: { cells: [2, 4], share: 0.36 },
    alone: 0.015,
    floor: { from: -2.8, span: 2.2, curve: 1 },
    desk: { from: -4, span: 3.7, curve: 2 },
    lamps: [[1, 0.78, 0.55], [1, 0.86, 0.69], [0.98, 0.92, 0.82], [0.9, 0.95, 0.92]],
    other: 0.24,
    evening: { share: 0.4, tint: [1, 0.62, 0.32] },
  },
  home: {
    gain: 3, room: 0.27, tower: 0.6, lamp: 0.5, spill: 0.24, door: 0.12,
    levels: { from: -3.3, span: 3.6, curve: 2 },
    kitchen: { share: 0.16, tint: [1, 0.86, 0.68], level: 0.42 },
    screen: { share: 0.09, tint: [0.56, 0.74, 1], level: 0.12, sways: [0.72, 0.28], pace: [1.7, 0.97] },
  },
} as const;

const { late: LATE, near: NEAR, held: HELD, office: OFFICE, home: HOME } = LIFE, { floors: FLOORS, part: PART, teams: TEAMS } = OFFICE, { kitchen: KITCHEN, screen: SCREEN } = HOME;

export const levelOf = ({ from, span: wide, curve }: LampLevels, effort: string): string => `exp2(${glsl(from)} + ${glsl(wide)} * ${Array.from({ length: curve }, () => effort).join(' * ')})`;

export interface Hold {
  readonly gain: number;
  readonly held: number;
}

const FAR_HOME: Hold = { gain: HOME.gain, held: HELD.far }, NEAR_HOME: Hold = { gain: HOME.gain * NEAR.gain, held: HELD.near }, FAR_OFFICE: Hold = { gain: OFFICE.gain, held: HELD.far }, NEAR_OFFICE: Hold = { gain: OFFICE.gain * NEAR.gain, held: HELD.near };

export const roomGlow = (level: number, room: number, { gain, held }: Hold): number => heldGlow(room, level * gain, held);

export function meanRoom(levels: LampLevels, room: number, hold: Hold, least = 0): number {
  let sum = 0;
  for (let i = 0; i < PANE.steps; i++) sum += roomGlow(Math.max(lampLevel(levels, (i + 0.5) / PANE.steps), least), room, hold);
  return sum / PANE.steps;
}

export interface Evenly {
  readonly idle: number;
  readonly slope: number;
}

export function officeMean(hold: Hold): Evenly {
  const lamped = FLOORS.whole + FLOORS.part * PART.inside, few = FLOORS.some * TEAMS.share, floor = meanRoom(OFFICE.floor, OFFICE.room, hold), desk = meanRoom(OFFICE.desk, OFFICE.room, hold), idle = OFFICE.alone * desk;
  return { idle, slope: lamped * (OFFICE.used * floor - idle) + few * (OFFICE.used * desk - idle) };
}

export function flatMean(hold: Hold): number {
  const lamp = (1 - KITCHEN.share) * meanRoom(HOME.levels, HOME.room, hold) + KITCHEN.share * meanRoom(HOME.levels, HOME.room, hold, KITCHEN.level), shines = (1 - SCREEN.share) * lamp + SCREEN.share * roomGlow(SCREEN.level * SCREEN.sways[0], HOME.room, hold);
  const spill = meanRoom({ ...HOME.levels, from: HOME.levels.from + Math.log2(HOME.door) }, HOME.room, hold);
  return HOME.lamp * shines + HOME.spill * spill;
}

const fixed = (value: number): string => glsl(Number(value.toFixed(5)));
const both = (far: number, near: number): string => `mix(${fixed(far)}, ${fixed(near)}, beside)`;
const [farOffice, nearOffice] = [officeMean(FAR_OFFICE), officeMean(NEAR_OFFICE)], [farDesk, nearDesk] = [FAR_OFFICE, NEAR_OFFICE].map((hold) => OFFICE.alone * meanRoom(OFFICE.desk, OFFICE.room, hold));

export const LIFE_GLSL = `${glslVectors('OFFICELAMPS', OFFICE.lamps)}
float runGlow(float strength, float room, float held){ float calmed = room * towerHold(strength, held); return calmed / (1.0 + ${glsl(RHYTHM.hold.peak)} * calmed); }`;

export const LIFE_LATE = `float stack = floor((cell.y + floor(seed * 23.0)) / (${glsl(LATE.storeys[0])} + floor(fract(seed * 43.1) * ${glsl(LATE.storeys[1])}))), late = min(mix(${span(LATE.house)}, fract(seed * 37.7)) * mix(${span(LATE.stack)}, facadeHash(vec2(stack, seed * 57.0))) * thins * mix(1.0, ${glsl(NEAR.more)}, beside), ${glsl(LATE.most)});
  float held = mix(${glsl(HELD.far)}, ${glsl(HELD.near)}, beside), gain = mix(1.0, ${glsl(NEAR.gain)}, beside), spread = 0.0, evenly = 0.0;`;

export const LIFE_OFFICE = `float floorWho = facadeHash(vec2(cell.y, seed * 31.0)), strength = facadeHash(vec2(cell.y, seed * 29.3 + 3.0)), sides = floor(facadeHash(vec2(cell.y, seed * 5.3 + 1.0)) * 2.0);
    float whole = step(floorWho, late * ${glsl(FLOORS.whole)}), part = step(floorWho, late * ${fixed(FLOORS.whole + FLOORS.part)}) - whole, some = step(floorWho, late * ${fixed(FLOORS.whole + FLOORS.part + FLOORS.some)}) - whole - part;
    float run = ${glsl(TEAMS.cells[0])} + floor(fract(floorWho * 57.0) * ${glsl(TEAMS.cells[1])}), team = floor((cell.x + floor(seed * 9.0)) / run), teamWho = facadeHash(vec2(team, cell.y) + seed * 91.0), effort = facadeHash(vec2(team, cell.y) * 3.1 + 7.0);
    float gathers = tower ? towerHeap(((team + 0.5) * run - floor(seed * 9.0)) * size.x, cell.y + 0.5, seed) : 1.0, ends = mix(${span(PART.ends)}, facadeHash(vec2(cell.y, seed * 17.0))) * ${glsl(PART.metres)};
    float lamped = whole + part * abs(mod(faceAt + sides, 2.0) - step(ends, column * size.x)), few = some * step(teamWho, ${glsl(TEAMS.share)} * gathers), idle = 1.0 - lamped - few, floorLevel = ${levelOf(OFFICE.floor, 'strength')}, deskLevel = ${levelOf(OFFICE.desk, 'effort')};
    gain *= ${glsl(OFFICE.gain)};
    wakes = floorWho;
    lit = max(step(cellWho, (lamped + few) * ${glsl(OFFICE.used)} + idle * ${glsl(OFFICE.alone)}), landing);
    level = mix(deskLevel, floorLevel, lamped) * (${glsl(OFFICE.own[0])} + ${glsl(OFFICE.own[1])} * facadeHash(cell * 5.9 + 2.0));
    spread = ${glsl(OFFICE.used)} * (lamped * runGlow(floorLevel * gain, ${glsl(OFFICE.room)}, held) + few * runGlow(deskLevel * gain, ${glsl(OFFICE.room)}, held)) + idle * ${both(farDesk ?? 0, nearDesk ?? 0)};
    evenly = ${both(farOffice.idle, nearOffice.idle)} + late * ${both(farOffice.slope, nearOffice.slope)};
    tint = OFFICELAMPS[int((facadeHash(vec2(team * few, cell.y) + 4.0) < ${glsl(OFFICE.other)} ? facadeHash(vec2(team * few, cell.y) + 13.0) : fract(seed * 23.1)) * ${glsl(OFFICE.lamps.length - 0.01)})];
    tint = mix(tint, ${vec(OFFICE.evening.tint)}, (few + idle) * step(facadeHash(vec2(team, cell.y) + 29.0), ${glsl(OFFICE.evening.share)}));`;

export const LIFE_HOME = `float family = floor(cell.x / 2.0), familyWho = facadeHash(vec2(family, cell.y) + seed * 47.0), draw = facadeHash(cell * 3.7 + seed), dim = facadeHash(cell * 2.3 + 7.0), roomWho = facadeHash(cell * 4.3 + seed * 3.0);
    float up = step(familyWho, SHARE[style] * late * (tower ? towerHeap((family + 0.5) * 2.0 * size.x, cell.y + 0.5, seed) : 1.0) * mix(${glsl(HOME.tower)}, 1.0, beside)), lampOn = step(roomWho, ${glsl(HOME.lamp)}), spill = step(roomWho, ${fixed(HOME.lamp + HOME.spill)}) - lampOn, cooks = lampOn * step(hue, ${glsl(KITCHEN.share)}), watches = lampOn * step(facadeHash(cell + 37.0), ${glsl(SCREEN.share)});
    gain *= ${glsl(HOME.gain)};
    wakes = facadeHash(vec2(family, cell.y) + seed * 73.0);
    lit = max(up * (lampOn + spill), landing);
    level = ${levelOf(HOME.levels, 'dim')};
    level = mix(mix(max(level, cooks * ${glsl(KITCHEN.level)}), level * ${glsl(HOME.door)}, spill), ${glsl(SCREEN.level)} * (${glsl(SCREEN.sways[0])} + ${glsl(SCREEN.sways[1])} * sin(uTime * ${glsl(SCREEN.pace[0])} + dim * 40.0) * sin(uTime * ${glsl(SCREEN.pace[1])} + draw * 40.0)), watches);
    spread = up * ${both(flatMean(FAR_HOME), flatMean(NEAR_HOME))};
    evenly = late * SHARE[style] * ${both(flatMean(FAR_HOME) * HOME.tower, flatMean(NEAR_HOME))};`;
