import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HORIZON } from '../../sim/mirage/horizon.ts';
import { MARK, VOYAGE, voyageParts, voyagePace, freshKit } from '../../sim/mirage/voyage.ts';
import { freshParts } from '../../sim/mirage/craft.ts';
import { ALL_SOUNDS, START_SOUNDS, TRIP_SOUNDS } from './sounds.ts';
import { createTripEvents, createTripMix, drillBite, mixTrip, tripAir, VOYAGE_LOOPS, VOYAGE_SHOTS, VOYAGE_SOUND, type TripMix } from './voyage-mix.ts';

function heard(v: number | null): TripMix {
  const parts = freshParts(), kit = freshKit();
  if (v !== null) voyageParts(v, parts, kit);
  return mixTrip(v, { thrust: 0.8, kit }, v === null ? 40 : voyagePace(v), 1, createTripMix());
}

test('the trip loads its own sounds and the start of the game does not wait for them', () => {
  assert.equal(START_SOUNDS.length + TRIP_SOUNDS.length, ALL_SOUNDS.length);
  for (const name of VOYAGE_LOOPS) assert.ok(TRIP_SOUNDS.includes(name) && !START_SOUNDS.includes(name));
  for (const { name } of VOYAGE_SHOTS) assert.ok(ALL_SOUNDS.includes(name), name);
});

test('whale calls move from left to right before the submarine passes the pod', () => {
  const first = VOYAGE_SHOTS.find(({ name }) => name === 'voyage-whale-1');
  const second = VOYAGE_SHOTS.find(({ name }) => name === 'voyage-whale-2');
  assert.ok(first && first.at > 268 && first.at < 319 && (first.pan ?? 0) < 0);
  assert.ok(second && second.at > 319 && second.at + voyagePace(second.at) * 0.25 < 365 && (second.pan ?? 0) > 0);
});

test('off the trip nothing of it is heard and the rest is left alone', () => {
  const mix = heard(null);
  for (const name of VOYAGE_LOOPS) assert.equal(mix.voices[name].volume, 0);
  assert.deepEqual([mix.air, mix.dry, mix.boat, mix.nitro, mix.radio, mix.radioHz], [1, 1, 1, 1, 1, Number.POSITIVE_INFINITY]);
});

test('each world has its own voice', () => {
  const loudest = (v: number): string => {
    const { voices } = heard(v);
    return VOYAGE_LOOPS.reduce((best, name) => (voices[name].volume > voices[best].volume ? name : best), VOYAGE_LOOPS[0]);
  };
  assert.equal(loudest(300), 'voyage-deep-loop');
  assert.equal(loudest(850), 'voyage-drill-loop');
  assert.equal(loudest(1120), 'voyage-cave-loop');
  assert.equal(loudest(1550), 'voyage-lava-loop');
  assert.equal(loudest(2010), 'voyage-core-loop');
  assert.equal(loudest(2720), 'voyage-rocket-loop');
  assert.equal(loudest(3400), 'voyage-orbit-loop');
  assert.equal(loudest(4200), 'voyage-fire-loop');
});

test('space is quiet, water and rock keep the wind out, and the coast brings everything back', () => {
  const space = heard(3400), sea = heard(300), rock = heard(900), home = heard(VOYAGE.metres);
  assert.equal(space.air, 0);
  assert.equal(space.radio, 0);
  assert.ok(space.voices['voyage-rocket-loop'].volume < 0.1);
  assert.ok(sea.air < 1e-9 && rock.air < 1e-9 && sea.dry < 1e-9);
  assert.ok(sea.radio < 0.5 && sea.radioHz < 1000 && rock.radio < sea.radio);
  assert.deepEqual([home.air, home.radio, home.radioHz, tripAir(VOYAGE.metres)], [1, 1, Number.POSITIVE_INFINITY, 1]);
  for (const name of VOYAGE_LOOPS) assert.equal(home.voices[name].volume, 0);
});

test('no voice of the trip jumps', () => {
  let last = heard(0);
  for (let v = 1; v <= VOYAGE.metres; v += 1) {
    const now = heard(v);
    for (const name of VOYAGE_LOOPS) assert.ok(Math.abs(now.voices[name].volume - last.voices[name].volume) < 0.13, `${name} at ${v}`);
    assert.ok(Math.abs(now.radio - last.radio) < 0.05 && Math.abs(now.air - last.air) < 0.2, `v ${v}`);
    last = now;
  }
});

test('the drill bites in rock and runs free in the caves', () => {
  assert.equal(drillBite(740), 1);
  assert.equal(drillBite(803), 0);
  assert.equal(drillBite(830), 1);
  assert.equal(drillBite(872), 0);
  assert.equal(drillBite(950), 1);
  assert.equal(drillBite(1120), 0);
  assert.equal(drillBite(1300), 1);
  assert.equal(drillBite(1550), 0);
  assert.equal(drillBite(MARK.bites - 20), 0);
});

test('every event of the trip is played once, in order, at any frame rate', () => {
  for (const step of [0.7, 2.2, 9]) {
    const events = createTripEvents(), played: string[] = [];
    for (let v = 0; v <= VOYAGE.metres; v += step) events.step(v, voyagePace(v), (name) => played.push(name));
    assert.deepEqual(played, VOYAGE_SHOTS.map(({ name }) => name));
  }
  const events = createTripEvents();
  events.step(100, 50, () => assert.fail('nothing at the start'));
  events.step(100 + VOYAGE_SOUND.longest + 40, 50, () => assert.fail('nothing after a leap'));
  events.step(null, 50, () => assert.fail('nothing off the trip'));
});

test('the orbital tone sinks into the horizon and rises through the exit', () => {
  const before = heard(HORIZON.station).voices['voyage-orbit-loop'], inside = heard(HORIZON.wide).voices['voyage-orbit-loop'], out = heard(HORIZON.clears).voices['voyage-orbit-loop'];
  assert.ok(inside.rate < before.rate && before.rate < out.rate);
  assert.ok(inside.volume < before.volume * 0.5 && out.volume > inside.volume);
});
