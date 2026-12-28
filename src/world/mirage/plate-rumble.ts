import * as THREE from 'three';
import { clamp } from '../../../sim/math.ts';
import { STATION } from '../../../sim/mirage/course.ts';
import { sampleAt } from '../../../sim/track.ts';
import type { FarVoice } from '../../audio/far-voices.ts';
import type { Landmark, LandmarkSite, LandmarkView } from './landmarks.ts';
import { PLATE_DUST, platesGone } from './plate-dust.ts';

export const PLATE_RUMBLE = {
  voice: { sound: 'far-road-breaks', loud: 1.3, near: 48, reach: 380 },
  heard: STATION.plateFrom + 14,
  rate: [0.72, 1.15],
  leap: 30,
  shake: { starts: 0.14, ends: 0.42 },
} as const;

interface Breaking extends FarVoice {
  takes: number;
  rate: number;
}

export function buildPlateRumble({ track }: Pick<LandmarkSite, 'track'>): Landmark {
  const { heard, leap, rate, shake } = PLATE_RUMBLE, { x, z } = sampleAt(track, Math.round(heard / track.spacing));
  const voice: Breaking = { ...PLATE_RUMBLE.voice, place: new THREE.Vector3(x, track.relief?.height(heard, 0, 0) ?? 0, z), rate: 1, takes: 0 };
  let moving = false, last = Number.NaN, shaken = 0;
  return {
    group: new THREE.Group(),
    voices: [voice],
    get rumble() { return shaken; },
    update({ station, speed }: LandmarkView) {
      const gone = platesGone(station), moves = gone > 0 && gone < 1;
      if (moves && !moving && Math.abs(station - last) < leap) {
        voice.takes += 1;
        voice.rate = clamp(speed / PLATE_DUST.pace, ...rate);
      }
      moving = moves;
      last = station;
      shaken = moves ? (shake.starts + (shake.ends - shake.starts) * gone) * Math.sin(Math.PI * gone) : 0;
    },
  };
}
