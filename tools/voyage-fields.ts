import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import sharp from 'sharp';
import { lerp, smoothstep } from '../sim/math.ts';
import { buildTrack } from '../sim/track.ts';
import { MIRAGE_COAST } from '../sim/mirage/course.ts';
import { createWays } from '../sim/mirage/sky-way.ts';
import { halfOf } from '../sim/mirage/voyage-path.ts';
import { createVoyageWay } from '../sim/mirage/voyage-way.ts';
import { linearAt, MARK, smoothAt, VOYAGE } from '../sim/mirage/voyage.ts';
import { DAY_SKY, viewTurn } from '../src/world/mirage/day-sky.ts';
import { DAY } from '../src/world/mirage/sky.ts';
import { SKY_SHOT } from '../src/world/mirage/sky-shot.ts';
import { FIELD, fieldHeight, fieldWidth } from '../src/world/voyage/field-light.ts';
import { CORE, ROOMS, THROAT, layerAt, moodAt, roomWall, throatRadius, type Triple } from '../src/world/voyage/earth-plan.ts';
import { MOODS } from '../src/world/voyage/earth-light.ts';
import { CAVE, HUES, plantCave } from '../src/world/voyage/earth-cave.ts';
import { BED, TRENCH, createSeaBed, freshSpot } from '../src/world/voyage/sea-bed.ts';
import { SEA_LIGHT, SEA_SKIES, SEA_SUN } from '../src/world/voyage/sea-light.ts';
import { basisAt, freshBasis } from '../src/world/voyage/realm.ts';
import { SPACE_LIGHT, paintScene } from '../src/world/voyage/space-light.ts';
import { DOME } from '../src/world/voyage/space-dome.ts';
import { spaceAt, freshSpace } from '../src/world/voyage/space-plan.ts';

const PLAN = {
  profile: 32, step: 2, planet: [32, 16],
  floor: { step: 3, across: 90, from: -60 },
  sky: { width: 4096, height: 2048, step: 16, land: [0.2, 0.205, 0.2], horizon: [0.12, 0.5] },
  coreOpening: 12,
} as const;

const asRgb = (array: readonly number[]): Triple => [array[0] ?? 0, array[1] ?? 0, array[2] ?? 0];
const blend = (a: Triple, b: Triple, t: number): Triple => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const values = (from: number, to: number, step: number): number[] => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
const circle = (count: number): number[] => Array.from({ length: count }, (_, i) => i * Math.PI * 2 / count);

async function atmosphere(file: string) {
  const { width, height, step, land } = PLAN.sky, w = width / step, h = height / step;
  const photo = sharp(resolve('public', file)).removeAlpha(), head = await photo.metadata();
  if (head.width !== width || head.height !== height) throw new Error(`Expected full-resolution sky in ${file}`);
  const photos = await photo.resize(w, h).raw().toBuffer();
  return (way: THREE.Vector3, sun?: THREE.Vector3): Triple => {
    const turn = sun ? SKY_SHOT.day.sunAt - Math.atan2(sun.z, sun.x) / (2 * Math.PI) - 0.5 : viewTurn(DAY.sun);
    if (way.y < 0) return land;
    const u = Math.atan2(way.z, way.x) / (2 * Math.PI) + 0.5 + turn, v = 0.5 - Math.asin(way.y) / Math.PI;
    const slot = 3 * (Math.floor((u - Math.floor(u)) * w) + Math.floor(v * h) * w);
    return asRgb(DAY_SKY.tint.map((tint, i) => {
      if (sun) return DOME.duskBright * (2 ** ((photos[slot + i] ?? 0) * SKY_SHOT.encodeStops / 255) - 1) / SKY_SHOT.encodeGain;
      const linear = (2 ** ((photos[slot + i] ?? 0) * DAY_SKY.encodeStops / 255) - 1) / DAY_SKY.encodeGain;
      return tint * DAY_SKY.gain * linear / (1 + linear * DAY_SKY.gain * DAY_SKY.tone.bend);
    }));
  };
}

type Sky = Awaited<ReturnType<typeof atmosphere>>;

function planet(v: number, sky: Sky, dusk: Sky): readonly Triple[] {
  const state = spaceAt(v, freshSpace()), paint = paintScene(state), scale = smoothAt(SPACE_LIGHT.environment, v), [longitudes, latitudes] = PLAN.planet;
  const sunlight = smoothstep(MARK.plasma[1], MARK.glides, v);
  return values(0, latitudes, 1).flatMap((i) => circle(longitudes).map((angle) => {
    const pitch = (i / latitudes - 0.5) * Math.PI, level = Math.cos(pitch);
    const way = new THREE.Vector3(Math.cos(angle) * level, Math.sin(pitch), Math.sin(angle) * level), colour = new THREE.Color(0);
    if (sunlight < 1) paint(way, colour);
    const evening = linearAt(DOME.dusk, v) * smoothstep(...PLAN.sky.horizon, way.y);
    const air = blend(asRgb(colour.multiplyScalar(scale).toArray()), dusk(way, state.sun), evening);
    return blend(air, sky(way), sunlight);
  }));
}

function geology(v: number) {
  const room = Object.values(ROOMS).find(({ from, to }) => v >= from && v <= to);
  const { from, to, share } = moodAt(v, { from: 'clay', to: 'clay', share: 0 });
  const a = MOODS[from], b = MOODS[to], layer = layerAt(v);
  const core = Math.abs(v - VOYAGE.centre) <= CORE.wide;
  return {
    radius: circle(PLAN.profile).map((angle) => {
      if (core) return Math.sqrt(CORE.wide ** 2 - (v - VOYAGE.centre) ** 2 + PLAN.coreOpening ** 2);
      if (v > THROAT.from) return throatRadius(v);
      return roomWall(room ?? ROOMS.gallery, v, angle);
    }),
    albedo: blend(layer.dark, layer.light, 0.5), glow: blend(a.around.beside, b.around.beside, share),
    key: blend(a.around.ahead, b.around.ahead, share), back: blend(a.around.behind, b.around.behind, share),
    sun: blend(a.sun, b.sun, share), rock: room?.name ?? (core ? 'core' : 'tube'),
  };
}

export async function voyagePlan() {
  const track = buildTrack(MIRAGE_COAST), { path } = createVoyageWay(track, createWays(track).sky), bed = createSeaBed(path);
  const [sky, dusk] = await Promise.all([atmosphere(DAY_SKY.file), atmosphere(SKY_SHOT.day.file)]);
  const { columns, rows, pitch, tall, stride, mark } = FIELD, { floor, profile } = PLAN;
  const frames = values(0, VOYAGE.metres, PLAN.step).map((v) => {
    const { point, left, up, forward } = basisAt(path, v, halfOf(v), freshBasis());
    return [point, left, up, forward].map((axis) => axis.toArray());
  });
  const seabed = values(floor.from, BED.lip.at, floor.step).map((v) => values(-floor.across, floor.across, floor.step).map((x) => {
    const spot = bed.floor(v, x, freshSpot());
    return [spot.x, spot.y, spot.z];
  }));
  const trench = values(TRENCH.from, MARK.bites, PLAN.step).map((v) => ({
    radius: circle(profile).map((angle) => bed.radius(v, angle)),
    light: smoothstep(...SEA_LIGHT.share, v),
  }));
  const growing = plantCave(1);
  let garden = growing.next();
  while (!garden.done) garden = growing.next();
  const plan = {
    shape: { columns, rows, pitch, tall, stride, mark }, frames, widths: values(0, VOYAGE.metres, pitch).map(fieldWidth), heights: values(0, VOYAGE.metres, pitch).map(fieldHeight),
    locations: { centre: VOYAGE.centre, trench: TRENCH.from, bites: MARK.bites, bursts: MARK.bursts },
    step: PLAN.step, seabed, trench, seaSun: SEA_SUN, skies: SEA_SKIES,
    rocks: values(MARK.bites, MARK.bursts, PLAN.step).map(geology),
    crystals: { seat: CAVE.seat, gems: garden.value.great, hues: HUES },
    planet: PLAN.planet, spheres: values(MARK.bursts, VOYAGE.metres, pitch).map((v) => planet(v, sky, dusk)),
  };
  const source = JSON.stringify(plan, (_, value: unknown) => typeof value === 'number' ? Number(value.toFixed(5)) : value);
  return { source, signature: createHash('sha256').update(source).digest('hex') };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const target = process.argv[2];
  if (!target) throw new Error('Pass a destination for the Cycles scene plan');
  const { source, signature } = await voyagePlan();
  writeFileSync(target, source);
  console.log({ target, signature, bytes: source.length });
}
