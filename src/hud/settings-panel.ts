import type { ChaseView } from '../camera/chase-camera.ts';
import { UNIT_CHOICES, UNITS, speedUnit, type Units } from '../units.ts';
import { createAudioControl, type AudioControl } from './audio-control.ts';
import { controlLines, drawControls, touchLines, type CourseMoves } from './controls-list.ts';
import { make, makeButton } from './dom.ts';
import { FRAME_RATE_STORAGE_KEY, frameRateWanted } from './frame-rate.ts';
import { createQualityControl, defaultQuality, type QualityControl } from './quality-control.ts';
import { createSegmented, type SegmentOption } from './segmented.ts';

type Page = 'game' | 'controls';
type Orientation = 'landscape' | 'portrait';
type Language = 'system' | 'en' | 'ar';

const PAGES: readonly SegmentOption<Page>[] = [{ value: 'game', label: 'Game' }, { value: 'controls', label: 'Controls' }];
const CAMERAS: readonly SegmentOption<ChaseView>[] = [{ value: 'chase', label: 'Chase' }, { value: 'far', label: 'Far' }, { value: 'hood', label: 'Hood' }, { value: 'cockpit', label: 'Cockpit' }];
const SWITCH: readonly SegmentOption<boolean>[] = [{ value: false, label: 'Off' }, { value: true, label: 'On' }];
const ORIENTATIONS: readonly SegmentOption<Orientation>[] = [{ value: 'landscape', label: 'Landscape' }, { value: 'portrait', label: 'Portrait' }];
const LANGUAGES: readonly SegmentOption<Language>[] = [{ value: 'system', label: 'Device' }, { value: 'en', label: 'English' }, { value: 'ar', label: 'العربية' }];

export interface SettingsOptions {
  readonly storage: Storage | null;
  readonly tiers: readonly string[];
  readonly touch: boolean;
  readonly moves: CourseMoves;
}

export interface SettingsPanel {
  readonly element: HTMLElement;
  readonly audio: AudioControl;
  readonly quality: QualityControl;
  readonly frameRate: boolean;
  setMoves(moves: CourseMoves): void;
  setSong(station: string, track: string, hasNext: boolean): void;
  showCamera(view: ChaseView): void;
  showWeather(wet: boolean | null): void;
  focus(): void;
  onClose(handler: () => void): void;
  onFrameRate(handler: (on: boolean) => void): void;
  onOrientation(handler: (orientation: Orientation) => void): void;
  onLanguage(handler: (language: Language) => void): void;
  onCamera(handler: (view: ChaseView) => void): void;
  onWeather(handler: (wet: boolean) => void): void;
  onStation(handler: () => void): void;
  onNextSong(handler: () => void): void;
}

function readFrameRate(storage: Storage | null, touch: boolean): boolean {
  try {
    const stored = storage?.getItem(FRAME_RATE_STORAGE_KEY) ?? null;
    return stored === null ? touch : frameRateWanted(stored);
  } catch {
    return false;
  }
}

function saveFrameRate(storage: Storage | null, on: boolean): void {
  try {
    storage?.setItem(FRAME_RATE_STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    return;
  }
}

function row(label: string, control: HTMLElement): HTMLElement {
  const element = make('div', 'setting');
  element.append(make('span', 'setting-label', label), control);
  return element;
}

export function createSettingsPanel({ storage, tiers, touch, moves }: SettingsOptions): SettingsPanel {
  const element = make('section', 'menu settings');
  element.setAttribute('role', 'dialog');
  element.setAttribute('aria-label', 'Settings');
  const closeHandlers: (() => void)[] = [];

  const back = makeButton({ className: 'icon-button', label: 'Back', icon: 'back' }, () => { for (const handler of closeHandlers) handler(); });
  const head = make('header', 'settings-head');
  const tabs = createSegmented(PAGES, 'game', { label: 'Settings pages', tabs: true });
  head.append(back, make('h2', 'menu-title', 'Settings'), tabs.element);

  const units = createSegmented<Units>(UNIT_CHOICES.map((value) => ({ value, label: speedUnit(value) })), UNITS.current, { label: 'Units' });
  units.onPick((value) => UNITS.set(value));
  UNITS.onChange((value) => units.show(value));
  const audio = createAudioControl(storage);
  const quality = createQualityControl(storage, tiers, defaultQuality(touch));
  const camera = createSegmented(CAMERAS, null, { label: 'Camera' });
  const weather = createSegmented(SWITCH, null, { label: 'Rain' });
  let frameRate = readFrameRate(storage, touch);
  const frames = createSegmented(SWITCH, frameRate, { label: 'Frame rate' });
  const orientation = createSegmented(ORIENTATIONS, 'landscape', { label: 'Screen orientation' });
  const language = createSegmented(LANGUAGES, 'system', { label: 'Language' });
  const click = typeof Audio === 'undefined' ? null : new Audio('/audio/ui-click.ogg');
  if (click) { click.preload = 'auto'; click.volume = 0.45; }
  element.addEventListener('click', () => { try { if (click) { click.currentTime = 0; void click.play().catch(() => undefined); } } catch { /* audio may be locked until the first gesture */ } }, true);
  frames.onPick((on) => {
    frameRate = on;
    saveFrameRate(storage, on);
  });
  const game = make('div', 'settings-page');
  game.append(
    row('Units', units.element), row('Camera', camera.element), row('Rain', weather.element), row('Volume', audio.element),
    row('Graphics', quality.element), row('Frame rate', frames.element), row('Orientation', orientation.element), row('Language', language.element),
  );
  const controls = make('div', 'settings-page');
  const instructions = (moves: CourseMoves) => touch ? drawControls('controls-list touch-list', touchLines(moves)) : drawControls('controls-list', controlLines(moves));
  let list = instructions(moves);
  controls.append(list);
  const pages = make('div', 'settings-pages');
  pages.append(game, controls);
  element.append(head, pages);

  const turnTo = (page: Page): void => {
    element.dataset['page'] = page;
    game.inert = page !== 'game';
    controls.inert = page !== 'controls';
    if (touch) element.scrollTop = 0;
  };
  tabs.onPick(turnTo);
  turnTo('game');

  return {
    element, audio, quality,
    get frameRate() { return frameRate; },
    setMoves(next) {
      const fresh = instructions(next);
      list.remove();
      list = fresh;
      controls.append(fresh);
    },
    setSong() {},
    showCamera(view) { camera.show(view); },
    showWeather(wet) { weather.show(wet); },
    focus() { back.focus(); },
    onClose(handler) { closeHandlers.push(handler); },
    onFrameRate(handler) { frames.onPick(handler); },
    onOrientation(handler) { orientation.onPick(handler); },
    onLanguage(handler) { language.onPick(handler); },
    onCamera(handler) { camera.onPick(handler); },
    onWeather(handler) { weather.onPick(handler); },
    onStation() {},
    onNextSong() {},
  };
}
