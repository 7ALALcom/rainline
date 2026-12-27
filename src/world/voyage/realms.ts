import type { RealmMakers } from './voyage-world.ts';

export const VOYAGE_REALMS: RealmMakers = {
  sea: async () => (await import('./sea.ts')).buildSea,
  earth: async () => (await import('./earth.ts')).buildEarth,
  space: async () => (await import('./space.ts')).buildSpace,
  home: async () => (await import('./home.ts')).buildHome,
};
