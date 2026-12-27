import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { SKY_PHOTO } from '../src/render/sky-photo.ts';
import { foldPlan } from './fold-plan.ts';
import { BAKE_PLAN } from './mirage-plan.ts';

const work = process.argv[2];
if (!work) throw new Error('Pass an output folder');
mkdirSync(work, { recursive: true });
const { scene, plan } = foldPlan();
if (!plan.ride.frames.length || !plan.ride.frames.every((frame) => frame.every((axis) => axis.every(Number.isFinite)))) throw new Error('Invalid crossing frames');
const sky = await sharp(join('public', SKY_PHOTO.clear)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
if (sky.info.width !== 4096 || sky.info.height !== 2048 || sky.info.channels !== 3) throw new Error('Expected the full-resolution Mirage sky');
writeFileSync(join(work, 'sky.rgb'), sky.data);
writeFileSync(join(work, 'fold.json'), JSON.stringify(plan));
for (const key of ['corners', 'paint', 'glow'] as const) {
  const name = join(work, `${key}.f32`);
  writeFileSync(name, new Float32Array(BAKE_PLAN.night[key]));
  writeFileSync(name, new Float32Array(scene[key]), { flag: 'a' });
}
console.log({ triangles: scene.paint.length / 3, lamps: plan.lamps.length, frames: plan.ride.frames.length, spacing: plan.pitch, sky: sky.info, signature: plan.signature });
