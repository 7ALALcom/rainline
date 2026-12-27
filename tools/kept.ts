import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';

export const KEPT = {
  folder: 'node_modules/.cache/rainline-build',
  days: 30,
  recipe: ['tools/parcels.ts', 'tools/small-pictures.ts', 'src/render/small-pictures.ts', 'package-lock.json'],
} as const;

export type Keep = (step: string, name: string, bytes: Uint8Array, make: () => Promise<Uint8Array>) => Promise<Uint8Array>;

export async function allOf<T>(items: readonly T[], work: (item: T) => Promise<void>, atOnce = availableParallelism()): Promise<void> {
  const left = items.values(), failures: unknown[] = [];
  await Promise.all(Array.from({ length: atOnce }, async () => {
    for (const item of left) {
      if (failures.length > 0) return;
      await work(item).catch((error: unknown) => { failures.push(error); });
    }
  }));
  if (failures.length > 0) throw failures[0];
}

const digest = (...parts: readonly (string | Uint8Array)[]): string => parts.reduce((hash, part) => hash.update(`${part.length} `).update(part), createHash('sha256')).digest('hex');

export async function keepIn(folder: string = KEPT.folder, recipe: readonly string[] = KEPT.recipe): Promise<Keep> {
  const made = digest(process.version, ...await Promise.all(recipe.map((file) => readFile(file))));
  await mkdir(folder, { recursive: true });
  return async (step, name, bytes, make) => {
    const path = join(folder, digest(made, step, name, bytes)), kept = await readFile(path).catch(() => null);
    if (kept) {
      const now = new Date();
      await utimes(path, now, now);
      return kept;
    }
    const fresh = await make();
    if (fresh === bytes) return fresh;
    const draft = `${path}.${process.pid}`;
    await writeFile(draft, fresh);
    await rename(draft, path);
    return fresh;
  };
}

export async function forgetOld(folder: string = KEPT.folder, now = Date.now()): Promise<void> {
  await allOf(await readdir(folder), async (name) => {
    const path = join(folder, name);
    if (now - (await stat(path)).mtimeMs > KEPT.days * 86_400_000) await rm(path);
  });
}
