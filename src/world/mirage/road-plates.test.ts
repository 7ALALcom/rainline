import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { PLATE_WAVE, tilePhase } from '../../../sim/mirage/world.ts';
import { buildTrack } from '../../../sim/track.ts';
import { glslNumber as n } from './glsl.ts';
import { planPlates } from './ground.ts';
import { planRims, PLATE_HELD, PLATE_LIT, platePhase, RIM_CUT, RIM_FRAGMENT, RIM_LANES, RIM_VERTEX, rimPlates, ROAD_PLATES, waveFront } from './road-plates.ts';
import { plateGeometry } from './tiles.ts';

const WHOLE_NUMBER = /(?<![\w.])\d+(?![\w.\]])/g, COUNT = 410, CORNERS = 4;

test('every plate breaks along its own line, and the same way each time', () => {
  const rims = planRims(COUNT), again = planRims(COUNT), known = new Set<string>();
  for (const name of RIM_LANES) {
    const [low, high] = name === 'aRimU' || name === 'aRimV' ? ROAD_PLATES.corner : ROAD_PLATES.side;
    assert.equal(rims[name].length, COUNT * CORNERS);
    assert.deepEqual(rims[name], again[name]);
    assert.ok(rims[name].every((inset) => inset >= low - 1e-6 && inset <= high));
    assert.ok(high - low > 0.4 && Math.min(...rims[name]) < low + 0.05 && Math.max(...rims[name]) > high - 0.05, 'some corners barely chip, others lose a hand');
    for (let plate = 0; plate < COUNT; plate++) known.add(rims[name].subarray(plate * CORNERS, (plate + 1) * CORNERS).join());
  }
  assert.equal(known.size, COUNT * RIM_LANES.length);
});

test('the break is carried by every plate of the field', () => {
  const sheet = plateGeometry();
  rimPlates(sheet, planRims(7));
  for (const name of RIM_LANES) assert.deepEqual([sheet.getAttribute(name).count, sheet.getAttribute(name).itemSize], [7, CORNERS]);
});

test('the plates follow the wave of the world on every part of the lap', () => {
  const plates = planPlates(buildTrack(MIRAGE_COAST)), seen = { resting: 0, turning: 0, gone: 0 };
  for (let station = PLATE_WAVE.trigger - 40; station < PLATE_WAVE.until + 40; station += 3.7) for (const plate of plates) {
    const phase = platePhase(waveFront(station), plate);
    assert.ok(Math.abs(phase - tilePhase(PLATE_WAVE, station, plate.station, plate.delay)) < 1e-9, `${station} ${plate.station}`);
    seen[phase === 0 ? 'resting' : phase === 1 ? 'gone' : 'turning']++;
  }
  assert.ok(Math.min(...Object.values(seen)) > plates.length, JSON.stringify(seen));
});

test('no plate jumps where the wave begins, each one starts from rest', () => {
  const plates = planPlates(buildTrack(MIRAGE_COAST)), metres = 0.5, most = metres * PLATE_WAVE.rate / PLATE_WAVE.flipMetres + 1e-9;
  for (let station = PLATE_WAVE.trigger - 3; station < PLATE_WAVE.trigger + 90; station += metres) for (const plate of plates) {
    assert.ok(platePhase(waveFront(station + metres), plate) - platePhase(waveFront(station), plate) <= most, `${station} ${plate.station + plate.delay}`);
  }
});

test('a plate at rest is whole, so the road has no cracks before it breaks', () => {
  assert.ok(ROAD_PLATES.shut > Math.max(ROAD_PLATES.corner[1], ROAD_PLATES.side[1]));
  assert.ok(RIM_VERTEX.body.includes(`vRimOpen = ${n(ROAD_PLATES.shut)} * (1.0 - smoothstep(0.0, ${n(ROAD_PLATES.opens)}, rimPhase));`) && RIM_CUT.endsWith('< -vRimOpen) discard;'));
  assert.ok(ROAD_PLATES.opens * PLATE_WAVE.flipMetres / PLATE_WAVE.rate > 1, 'the cracks open over a metre of road or more, not in one frame');
});

test('the shader text holds floats only and closes what it opens', () => {
  for (const text of [RIM_VERTEX.declare, RIM_VERTEX.body, RIM_FRAGMENT, RIM_CUT, PLATE_LIT, PLATE_HELD]) {
    assert.deepEqual(text.match(WHOLE_NUMBER), null, text);
    assert.equal(text.split('(').length, text.split(')').length);
    assert.doesNotMatch(text, /undefined|NaN|\[object/);
  }
});

test('a plate shines no more than the road around it', () => {
  assert.match(PLATE_LIT, /mirageShine\.x \/ \(1\.0 \+ max\(plateSheen/);
  assert.ok(PLATE_LIT.includes('mirageShine.y'));
});

test('a plate keeps the light of the road until it leaves the road, and gives it up over many frames', () => {
  const metres = ROAD_PLATES.freed * PLATE_WAVE.flipMetres / PLATE_WAVE.rate, fastest = 90, frames = 60;
  assert.ok(metres / fastest * frames > 4, `${metres} m`);
  assert.ok(ROAD_PLATES.freed > ROAD_PLATES.opens * 2 && ROAD_PLATES.freed < 1);
  assert.ok(RIM_VERTEX.body.includes(`vRimHeld = 1.0 - smoothstep(0.0, ${n(ROAD_PLATES.freed)}, rimPhase);`) && RIM_FRAGMENT.includes('varying float vRimHeld;') && PLATE_LIT.includes('1.0, vRimHeld)'));
  assert.ok(ROAD_PLATES.kept > 0.4 && ROAD_PLATES.kept < 1 && PLATE_HELD === `mix(${n(ROAD_PLATES.kept)}, 1.0, vRimHeld)`, 'the asphalt of a raised plate stays darker than its broken faces, because the hill shades the road');
});
