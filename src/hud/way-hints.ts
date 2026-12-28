import type { ForkHint } from '../../sim/mirage/craft-calls.ts';
import { make } from './dom.ts';
import { shape } from './svg.ts';

export const WAY_WORDS = { left: 'Air and sea', world: 'Round the world', assist: 'Steering assist', right: 'Bridge jump', tip: ['Space + steer', 'Drift + steer'], rolls: 'Barrel roll' } as const;

export interface WayHints {
  readonly element: HTMLElement;
  write(hint: ForkHint | null, tip: boolean, world?: boolean): void;
}

function guidedHint(): HTMLElement {
  const hint = make('div', 'way-hint guided'), label = make('span', 'guided-label');
  const globe = shape('svg', { class: 'guided-globe', viewBox: '0 0 40 40', 'aria-hidden': 'true' });
  globe.append(
    shape('circle', { cx: 20, cy: 20, r: 14 }),
    shape('path', { d: 'M6 20H34M20 6C11 12 11 28 20 34C29 28 29 12 20 6Z' }),
    shape('path', { class: 'orbit', d: 'M8 19C-10 39 29 22 37 9L31 10M37 9L36 15' }),
  );
  label.append(make('span', '', WAY_WORDS.world), make('span', 'guided-assist', WAY_WORDS.assist));
  hint.append(globe, label);
  return hint;
}

export function createWayHints(touch: boolean): WayHints {
  const element = make('div', 'way-hints'), fork = make('div', 'way-hint fork'), tip = make('div', 'way-hint tip'), left = make('span', 'fork-side left', WAY_WORDS.left);
  const sign = shape('svg', { class: 'fork-sign', viewBox: '0 0 40 40', 'aria-hidden': 'true' });
  sign.append(shape('path', { class: 'stem', d: 'M20 38V27' }), shape('path', { class: 'arm left', d: 'M20 27C20 17 9 17 8 5M3 10L8 4L13 10' }), shape('path', { class: 'arm right', d: 'M20 27C20 17 31 17 32 5M27 10L32 4L37 10' }));
  fork.append(left, sign, make('span', 'fork-side right', WAY_WORDS.right));
  tip.append(make('span', 'tip-keys', WAY_WORDS.tip[touch ? 1 : 0]), make('span', '', WAY_WORDS.rolls));
  const guided = guidedHint();
  element.append(fork, guided, tip);
  let shown = '';
  return {
    element,
    write(hint, tipping, world = false) {
      const next = `${hint ?? ''}${tipping ? ' tip' : ''}`;
      if (next === shown) return;
      shown = next;
      const side = hint === 'guided' ? null : hint;
      guided.classList.toggle('on', hint === 'guided');
      if (side && !fork.classList.contains('on')) left.textContent = world ? WAY_WORDS.world : WAY_WORDS.left;
      fork.classList.toggle('on', side !== null);
      if (side) fork.dataset['side'] = side;
      tip.classList.toggle('on', tipping);
    },
  };
}
