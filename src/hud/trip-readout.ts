import { tripLevel, tripShown } from '../../sim/mirage/voyage-log.ts';
import { MARK } from '../../sim/mirage/voyage.ts';
import { levelText, type Units } from '../units.ts';
import { make } from './dom.ts';
import { createSwapText } from './swap-text.ts';

export interface TripReadout {
  readonly element: HTMLElement;
  write(v: number | null, units: Units): void;
}

export const outOfTheRace = (v: number | null): boolean => v !== null && v > MARK.sinks;

export const levelLabel = (metres: number): string => (metres <= 0 ? 'Depth' : 'Altitude');

export function createTripReadout(): TripReadout {
  const element = make('div', 'readout trip'), label = createSwapText('readout-label', levelLabel(0)), value = make('div', 'readout-value', levelText('mph', 0));
  element.append(label.element, value);
  let shown = value.textContent;
  return {
    element,
    write(v, units) {
      const on = v !== null && tripShown(v);
      element.classList.toggle('on', on);
      if (!on) return;
      const metres = tripLevel(v), next = levelText(units, Math.abs(metres));
      label.set(levelLabel(metres));
      if (next === shown) return;
      shown = next;
      value.textContent = next;
    },
  };
}
