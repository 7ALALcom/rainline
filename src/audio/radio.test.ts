import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRadio, currentStation, currentTrack, nextStation, nextTrack, stationDisplay, syncPlayer } from './radio.ts';

test('all presets default to radio off with no music tracks', () => {
  for (const preset of [null, 'rainline-fm', 'night-drive', 'pothole-fm', 'off']) {
    const radio = createRadio(preset);
    assert.equal(stationDisplay(currentStation(radio)), 'Radio Off');
    assert.equal(currentTrack(radio), null);
  }
});

test('saved radio off remains silent until explicitly tuned back in', () => {
  const radio = createRadio('off');
  assert.equal(currentTrack(radio), null);
  assert.equal(nextTrack(radio), null);
  assert.equal(nextStation(radio).id, 'off');
  assert.equal(currentTrack(radio), null);
});

test('radio has no programme segments or playable tracks', () => {
  const radio = createRadio();
  assert.deepEqual(currentStation(radio).tracks, []);
  assert.equal(nextTrack(radio), null);
});

test('radio off never starts a stream and clears any existing source', () => {
  const radio = createRadio();
  const calls: string[] = [];
  const player = { src: 'audio/radio/old.mp3', paused: false, ended: false,
    getAttribute() { return this.src || null; }, removeAttribute() { this.src = ''; },
    load() { calls.push('load'); }, pause() { this.paused = true; }, async play() { calls.push('play'); },
  };
  syncPlayer(player, currentTrack(radio), false);
  assert.equal(player.src, '');
  assert.equal(player.paused, true);
  assert.deepEqual(calls, ['load']);
});
