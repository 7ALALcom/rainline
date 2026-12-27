import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST, roadLift, WIDTH } from '../../../sim/mirage/course.ts';
import { CHANNEL, DECK_HALF, SEA_LEVEL, SKY } from '../../../sim/mirage/sky-way.ts';
import { buildTrack, locate } from '../../../sim/track.ts';
import { lineAway, SEA_ROOM, seaLine } from './sea-line.ts';
import { TOWN_BAYS } from './town-bays.ts';
import { TOWN_PAINT } from './town-paint.ts';
import { along, edgeAt, edgeSpans, KIT_FORMS, quayAt, roofLimit, spotAt, terraceAt, VILLAGE, villageHouses, villageWaters, type VillageHouse } from './village-plan.ts';

const track = buildTrack(MIRAGE_COAST), line = seaLine(track), houses = villageHouses(track), ROOM = SEA_ROOM.at(-1) ?? { from: 0, to: 0, metres: 0 }, BOAT = 2.4, EAVES = 0.45, STEP = 0.06, SHORE = -34.5, SLIP = VILLAGE.slip.until - VILLAGE.slip.from, away = (x: number, z: number): number => lineAway(line, x, z, ROOM.from, SKY.wheels), deck = (x: number, z: number): number => lineAway(line, x, z, SKY.slipFrom, ROOM.to);
const onQuay = houses.filter(({ row }) => row === 'front' || row === 'back'), onSlope = houses.filter(({ row }) => row === 'climb' || row === 'above');

function corners({ kind, x, z, yaw }: VillageHouse, over = 0): [number, number][] {
  const form = KIT_FORMS[kind], cos = Math.cos(yaw), sin = Math.sin(yaw);
  if (!form) return [];
  return ([[-form.left - over, -form.back - over], [form.right + over, -form.back - over], [form.right + over, form.front + over], [-form.left - over, form.front + over]] as const).map(([across, deep]) => [x + across * cos + deep * sin, z - across * sin + deep * cos]);
}

test('the houses stand between the road and the quay, clear of both, walls and eaves', () => {
  assert.ok(onQuay.length === 27 && onSlope.length === 7);
  for (const house of houses) for (const [over, room] of [[0, 1], [EAVES, 0.3]] as const) for (const [x, z] of corners(house, over)) {
    const { progress, lateral } = locate(track, x, z, null), where = `${house.station} at ${progress.toFixed(1)}, ${lateral.toFixed(1)}`;
    assert.ok(lateral < -WIDTH.wall - 2.5, `${where} stands at the road`);
    assert.ok(lateral > (onSlope.includes(house) ? SHORE : edgeAt(progress) + room), `${where} hangs over the quay`);
  }
});

test('houses and quay leave the whole channel of the boat free, with room to spare', () => {
  assert.ok(ROOM.metres > CHANNEL.sea + BOAT * 2);
  for (const house of houses) for (const [x, z] of corners(house, EAVES)) assert.ok(away(x, z) > ROOM.metres + 1 && deck(x, z) > DECK_HALF * 2.8, `${house.station}: ${away(x, z).toFixed(1)}, ${deck(x, z).toFixed(1)}`);
  for (const { from, to } of edgeSpans(VILLAGE.quay.edge)) for (const [station, lateral] of [from, to]) assert.ok(away(...spotAt(track, station, lateral)) > ROOM.metres + 3, String(station));
});

test('no roof stands two storeys over the road beside it, so the sea stays in view', () => {
  for (const { kind, y, station } of houses) {
    const top = y + (KIT_FORMS[kind]?.tall ?? 0);
    assert.ok(top <= roofLimit(station) + 0.01, `${station}: ${top.toFixed(2)} over ${roofLimit(station).toFixed(2)}`);
  }
  assert.ok(VILLAGE.roofs < TOWN_BAYS.storey * 2);
});

test('the quay lies a step above the water and the terrace above the quay, both without jumps', () => {
  for (let station: number = VILLAGE.from; station <= VILLAGE.until; station++) {
    const over = quayAt(station) - SEA_LEVEL;
    assert.ok(over >= 1.2 && over <= 1.6, `${station}: ${over}`);
    assert.ok(terraceAt(station) > quayAt(station) + 1.5, String(station));
    assert.ok(terraceAt(station) < roadLift(station) + 0.3, String(station));
    assert.ok(Math.abs(quayAt(station + 1) - quayAt(station)) < 0.05 && Math.abs(terraceAt(station + 1) - terraceAt(station)) < 0.12, String(station));
  }
});

test('every house has its floor in the ground it stands on, never above it', () => {
  for (const { y, ground, station } of houses) assert.ok(y <= ground + STEP && ground - y < 9.5, `${station}: ${(ground - y).toFixed(2)}`);
});

test('from the water the front is closed: only the slip and the lanes open it', () => {
  const spans = houses.map((house) => corners(house).map(([x, z]) => locate(track, x, z, null).progress)).map((all) => [Math.min(...all), Math.max(...all)] as const).sort((a, b) => a[0] - b[0]);
  let reached = spans[0]?.[0] ?? 0, open = 0;
  const first = reached;
  for (const [from, until] of spans) {
    open += Math.max(0, from - reached);
    assert.ok(from - reached < (reached < VILLAGE.slip.until && from > VILLAGE.slip.from ? SLIP + 1 : 8), `a gap from ${reached.toFixed(0)} to ${from.toFixed(0)}`);
    reached = Math.max(reached, until);
  }
  assert.ok(reached - first > 240 && open < (reached - first) * 0.12, `${open.toFixed(0)} of ${(reached - first).toFixed(0)}`);
});

test('no house looks like the one beside it', () => {
  const names = new Set<string>(TOWN_PAINT.washes.map(({ name }) => name));
  houses.forEach((house, i) => {
    assert.ok(names.has(house.wash), house.wash);
    for (const other of houses.slice(i + 1)) {
      if (Math.hypot(house.x - other.x, house.z - other.z) > 15) continue;
      assert.ok(house.kind !== other.kind && house.wash !== other.wash, `${house.station} and ${other.station}`);
    }
  });
  assert.ok(new Set(houses.map(({ wash }) => wash)).size >= 10);
  assert.ok(new Set(houses.map(({ kind }) => kind)).size >= 14);
});

test('the edge of the quay is found for every station, and the slip steps back from it', () => {
  assert.ok(Math.abs(edgeAt(1845) + 47.3) < 1e-9 && edgeAt(1870) === -37 && edgeAt(1700) === 0);
  assert.equal(along([[0, 1], [10, 3]], 5), 2);
  assert.equal(along([[0, 1], [10, 3]], -4), 1);
  assert.equal(along([[0, 1], [10, 3]], 40), 3);
});

test('trees and climbers stand outside the houses and off the edge', () => {
  for (const [name, station, lateral] of [...VILLAGE.trees, ...VILLAGE.slope, ...VILLAGE.climbers.map(([at, off]) => ['climber', at, off] as const)]) {
    const [x, z] = spotAt(track, station, lateral), form = houses.map((house) => {
      const shape = KIT_FORMS[house.kind], dx = x - house.x, dz = z - house.z, cos = Math.cos(house.yaw), sin = Math.sin(house.yaw), across = dx * cos - dz * sin, deep = dx * sin + dz * cos;
      return shape ? Math.max(-shape.left - across, across - shape.right, -shape.back - deep, deep - shape.front) : 1;
    });
    assert.ok(Math.min(...form) > 0.2, `${name} at ${station} stands in a house`);
    assert.ok(lateral > (station > VILLAGE.until ? SHORE : edgeAt(station) + 1.5), `${name} at ${station} stands on the edge`);
  }
});

test('the water in front of the quay is known, the bay beyond it is not', () => {
  const inside = villageWaters(track);
  assert.ok(inside(...spotAt(track, 1900, -55)) && !inside(...spotAt(track, 1900, -80)) && !inside(...spotAt(track, 1700, -50)) && !inside(...spotAt(track, 1900, 20)));
});
