import { createHudIcon, type HudIconName } from './icons.ts';

export type TouchAction = 'hold' | 'tap';
export type TouchCluster = 'steer' | 'drive' | 'kick' | 'system';

export interface TouchButton {
  readonly label: string;
  readonly code: string;
  readonly action: TouchAction;
  readonly cluster: TouchCluster;
  readonly size: 'big' | 'small';
  readonly icon?: HudIconName;
}

export interface TouchTarget {
  hold(code: string): void;
  release(code: string): void;
  tap(code: string): void;
}

const DRIVING: readonly TouchButton[] = [
  { label: 'Steer left', code: 'ArrowLeft', action: 'hold', cluster: 'steer', size: 'big', icon: 'left' },
  { label: 'Steer right', code: 'ArrowRight', action: 'hold', cluster: 'steer', size: 'big', icon: 'right' },
  { label: 'Drift', code: 'Space', action: 'hold', cluster: 'drive', size: 'small' },
  { label: 'Nitro', code: 'ShiftLeft', action: 'hold', cluster: 'drive', size: 'small' },
  { label: 'Brake', code: 'ArrowDown', action: 'hold', cluster: 'drive', size: 'small' },
  { label: 'Gas', code: 'ArrowUp', action: 'hold', cluster: 'drive', size: 'big' },
  { label: 'Reset the car', code: 'KeyR', action: 'tap', cluster: 'system', size: 'small', icon: 'reset' },
  { label: 'Camera', code: 'KeyV', action: 'tap', cluster: 'system', size: 'small', icon: 'camera' },
  { label: 'Pause', code: 'Escape', action: 'tap', cluster: 'system', size: 'small', icon: 'pause' },
];

const KICKS: readonly TouchButton[] = [
  { label: 'Bump left', code: 'KeyZ', action: 'tap', cluster: 'kick', size: 'small' },
  { label: 'Bump right', code: 'KeyC', action: 'tap', cluster: 'kick', size: 'small' },
];

const WEAPONS: readonly TouchButton[] = [
  { label: 'Fire weapon', code: 'KeyF', action: 'tap', cluster: 'kick', size: 'small' },
  { label: 'Switch weapon', code: 'KeyX', action: 'tap', cluster: 'kick', size: 'small' },
  { label: 'Drop mine', code: 'KeyG', action: 'tap', cluster: 'kick', size: 'small' },
];

export const touchLayout = (kicks: boolean, combat = false): readonly TouchButton[] => [
  ...DRIVING,
  ...(kicks ? KICKS : []),
  ...(combat ? WEAPONS : []),
];

export const TOUCH_CLUSTERS: readonly TouchCluster[] = ['steer', 'drive', 'kick', 'system'];

interface TouchPad {
  readonly spec: TouchButton;
  readonly button: HTMLButtonElement;
  readonly pointers: Set<number>;
}

export function createTouchControls(target: TouchTarget, kicks: boolean, combat = false) {
  const root = document.createElement('div');
  root.className = 'touch';
  const clusters = new Map<TouchCluster, HTMLElement>();
  for (const name of TOUCH_CLUSTERS) {
    const cluster = document.createElement('div');
    cluster.className = `touch-cluster ${name}`;
    clusters.set(name, cluster);
    root.append(cluster);
  }
  const pads = new Map<HTMLButtonElement, TouchPad>(), active = new Map<number, TouchPad>();
  const held = new Set<string>();
  function syncHolds(): void {
    const wanted = new Set<string>();
    for (const { spec } of active.values()) if (spec.action === 'hold') {
      wanted.add(spec.code);
      if (spec.code === 'ShiftLeft') wanted.add('ArrowUp');
    }
    for (const code of held) if (!wanted.has(code)) {
      held.delete(code);
      target.release(code);
    }
    for (const code of wanted) if (!held.has(code)) {
      held.add(code);
      target.hold(code);
    }
  }
  function movePointer(id: number, next?: TouchPad): void {
    const prior = active.get(id);
    if (prior === next) return;
    if (prior) {
      active.delete(id);
      prior.pointers.delete(id);
      if (prior.pointers.size === 0) prior.button.classList.remove('down');
    }
    if (next) {
      active.set(id, next);
      if (next.pointers.size === 0) {
        if (next.spec.action === 'tap') target.tap(next.spec.code);
        next.button.classList.add('down');
      }
      next.pointers.add(id);
    }
    syncHolds();
  }
  const clear = (): void => {
    for (const id of active.keys()) movePointer(id);
  };
  const life = new AbortController(), { signal } = life;
  let portrait = window.innerHeight >= window.innerWidth;
  window.addEventListener('resize', () => {
    const upright = window.innerHeight >= window.innerWidth;
    if (portrait !== upright) clear();
    portrait = upright;
  }, { signal });
  window.addEventListener('orientationchange', clear, { signal });
  window.addEventListener('blur', clear, { signal });
  window.addEventListener('pagehide', clear, { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); }, { signal });
  for (const spec of touchLayout(kicks, combat)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `touch-button ${spec.size}`;
    if (spec.icon) button.append(createHudIcon(spec.icon));
    else button.textContent = spec.label;
    button.setAttribute('aria-label', spec.label);
    const pad: TouchPad = { spec, button, pointers: new Set() };
    const press = (event: PointerEvent): void => {
      event.preventDefault();
      if (spec.code === 'Escape' && !pad.pointers.size) clear();
      button.setPointerCapture(event.pointerId);
      movePointer(event.pointerId, pad);
    };
    const lift = (event: PointerEvent): void => movePointer(event.pointerId);
    if (spec.action === 'hold') {
      pads.set(button, pad);
      button.addEventListener('pointermove', (event) => {
        if (!active.has(event.pointerId)) return;
        const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest('button');
        const next = hit && pads.get(hit);
        if (next && next.spec.cluster === spec.cluster) movePointer(event.pointerId, next);
      });
    }
    button.addEventListener('pointerdown', press);
    button.addEventListener('pointerup', lift);
    button.addEventListener('pointercancel', lift);
    button.addEventListener('lostpointercapture', lift);
    button.addEventListener('contextmenu', (event) => event.preventDefault());
    clusters.get(spec.cluster)?.append(button);
  }
  return {
    element: root,
    dispose() {
      clear();
      life.abort();
      root.remove();
    },
  };
}
