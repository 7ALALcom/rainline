import assert from 'node:assert/strict';
import { test } from 'node:test';
import { smoothstep } from '../../../sim/math.ts';
import { flatMean, LIFE, LIFE_GLSL, LIFE_HOME, LIFE_LATE, LIFE_OFFICE, meanRoom, officeMean, roomGlow, type Hold } from './facade-life.ts';
import { RHYTHM } from './facade-rhythm.ts';
import { lampLevel, meanLevel, STYLES } from './facade-styles.ts';
import { seededRandom } from '../random.ts';

const FAR: Hold = { gain: LIFE.office.gain, held: LIFE.held.far }, NEAR: Hold = { gain: LIFE.home.gain * LIFE.near.gain, held: LIFE.held.near };

interface Walk {
  readonly bright: number;
  readonly lit: number;
}

function walkOffices(late: number, hold: Hold, floors: number, bays: number): Walk {
  const random = seededRandom(77), { floors: shares, part, teams, used, alone, floor, desk, room } = LIFE.office;
  let bright = 0, lit = 0;
  for (let storey = 0; storey < floors; storey++) {
    const who = random(), strength = lampLevel(floor, random()), whole = who < late * shares.whole, half = !whole && who < late * (shares.whole + shares.part), some = !whole && !half && who < late * (shares.whole + shares.part + shares.some), side = random() < part.inside, team = lampLevel(desk, random()), here = random() < teams.share;
    for (let bay = 0; bay < bays; bay++) {
      const lamped = whole || half && side, few = some && here, on = random() < (lamped || few ? used : alone);
      if (!on) continue;
      lit++;
      bright += roomGlow(lamped ? strength : team, room, hold);
    }
  }
  return { bright: bright / floors / bays, lit: lit / floors / bays };
}

test('most office windows are dark, a few floors are lit from end to end, and a far tower keeps the middle of them', () => {
  for (const late of [0.4, 1, 1.9]) {
    const { idle, slope } = officeMean(FAR), { bright, lit } = walkOffices(late, FAR, 60_000, 8);
    assert.ok(Math.abs(bright / (idle + late * slope) - 1) < 0.05, `${late}: ${bright} ${idle + late * slope}`);
    assert.ok(lit < 0.24 * late + 0.02 && lit > 0.16 * late, `${late}: ${lit}`);
  }
  const { whole, part, some } = LIFE.office.floors;
  assert.ok((whole + part + some) * LIFE.late.most < 1, 'even the busiest tower has dark floors');
});

test('in most flats at most one room is bright, and a far house keeps the middle of them', () => {
  const { lamp, spill, door, kitchen, screen, levels, room } = LIFE.home, random = seededRandom(5), flats = 200_000;
  let bright = 0, strong = 0;
  for (let i = 0; i < flats; i++) {
    const who = random(), level = lampLevel(levels, random()), cooks = random() < kitchen.share, watches = random() < screen.share, shown = who < lamp ? (watches ? screen.level * screen.sways[0] : Math.max(level, cooks ? kitchen.level : 0)) : who < lamp + spill ? level * door : 0;
    bright += roomGlow(shown, room, NEAR);
    if (shown > 0.4) strong++;
  }
  assert.ok(Math.abs(bright / flats / flatMean(NEAR) - 1) < 0.03, `${bright / flats} ${flatMean(NEAR)}`);
  assert.ok(strong / flats < 0.25, String(strong / flats));
  for (const { share, office } of Object.values(STYLES)) if (!office) assert.ok(share * (lamp + spill) * LIFE.near.more < 0.5, 'more than half of the street is dark');
});

test('rooms differ in brightness by far more than two times, and only a few are strong', () => {
  for (const levels of [LIFE.office.desk, LIFE.home.levels]) {
    const [dim, middle, strong] = [lampLevel(levels, 0.2), lampLevel(levels, 0.5), lampLevel(levels, 0.95)];
    assert.ok(strong / dim > 7, `${(strong / dim).toFixed(1)} times`);
    assert.ok(middle < strong / 4, 'most rooms stay quiet');
  }
  assert.ok(meanLevel(LIFE.office.floor) > meanLevel(LIFE.office.desk) * 1.5, 'the lamps of a whole floor beat a lamp on a desk');
  assert.ok(meanRoom(LIFE.office.floor, LIFE.office.room, FAR) < roomGlow(1, LIFE.office.room, FAR));
});

test('buildings and blocks of floors differ in how many windows are lit, but the city keeps its middle', () => {
  const { house, stack, most } = LIFE.late, steps = 200;
  let sum = 0;
  for (let i = 0; i < steps; i++) for (let k = 0; k < steps; k++) sum += Math.min(most, (house[0] + (house[1] - house[0]) * (i + 0.5) / steps) * (stack[0] + (stack[1] - stack[0]) * (k + 0.5) / steps));
  assert.ok(Math.abs(sum / steps / steps - 1) < 0.03, String(sum / steps / steps));
  assert.ok(house[1] > house[0] * 2 && stack[1] > stack[0] * 2);
  const { share, over } = RHYTHM.heap, teams = Array.from({ length: steps }, (_, i) => share[0] + (share[1] - share[0]) * smoothstep(...over, (i + 0.5) / steps));
  assert.ok(Math.max(...teams) * LIFE.office.teams.share < 1);
});

test('offices burn neutral white and evenings at a desk warm, and none of them is blue', () => {
  for (const [red, green, blue] of LIFE.office.lamps) assert.ok(green > 0.75 && blue > 0.5 && blue < 0.95 && blue <= green && red >= green * 0.94, `${red} ${green} ${blue}`);
  const [red, green, blue] = LIFE.office.evening.tint;
  assert.ok(red > green && green > blue * 1.5);
});

test('a television is dim beside a lamp, breathes slowly and never flashes', () => {
  const { screen, kitchen } = LIFE.home;
  assert.ok(screen.level < kitchen.level / 2);
  assert.ok(screen.sways[0] - screen.sways[1] > 0.4 && Math.max(...screen.pace) < Math.PI);
});

test('no whole number slips into the text of the rooms', () => {
  for (const text of [LIFE_GLSL, LIFE_LATE, LIFE_OFFICE, LIFE_HOME]) assert.deepEqual(text.replace(/int\([^;]*;/g, '').match(/(?:[(,]|[-+*/<>?:])\s*-?\d+(?![\d.eE])\b/g), null);
});
