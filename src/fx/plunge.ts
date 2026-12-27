import type { Particles } from './particles.ts';

export const PLUNGE = { sea: -6.95, loud: 1, dark: { outside: 0.42, inside: 0 } } as const;

export interface Falling {
  readonly sunk: number;
  readonly rescued: boolean;
}

export interface PlungeSite {
  readonly smoke: Pick<Particles, 'ground'>;
  splash(volume: number): void;
  veil(on: boolean): void;
  back(): void;
}

export interface Plunge {
  step(ride: Falling, inside: boolean): void;
}

export function createPlunge({ smoke, splash, veil, back }: PlungeSite): Plunge {
  let under = false, dark = false;
  const surface = (): void => {
    smoke.ground = 0;
    if (dark) veil(false);
    under = dark = false;
  };
  return {
    step(ride, inside) {
      if (ride.rescued) {
        surface();
        back();
        return;
      }
      if (ride.sunk <= 0) {
        surface();
        return;
      }
      if (!under) {
        under = true;
        smoke.ground = PLUNGE.sea;
        splash(PLUNGE.loud);
      }
      if (dark || ride.sunk < PLUNGE.dark[inside ? 'inside' : 'outside']) return;
      dark = true;
      veil(true);
    },
  };
}
