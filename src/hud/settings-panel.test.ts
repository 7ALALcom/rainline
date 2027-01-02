import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fake, withFakeDom, type FakeElement } from '../../test/fake-dom.ts';
import { UNITS } from '../units.ts';
import { createSettingsPanel, type SettingsPanel } from './settings-panel.ts';

const open = (): SettingsPanel => createSettingsPanel({ storage: null, tiers: ['Ultra', 'High', 'Medium', 'Low', 'Minimum'], touch: false, moves: { kicks: false, flies: false } });
const setting = (panel: SettingsPanel, label: string): FakeElement | undefined => fake(panel.element).byClass('setting').find((row) => row.byClass('setting-label')[0]?.textContent === label);
const press = (panel: SettingsPanel, label: string, choice: string): void => {
  setting(panel, label)?.byClass('segment').find((segment) => segment.textContent === choice)?.fire('click');
};

test('phone settings explain one-thumb boost and the flight gesture for Mirage', () => withFakeDom(() => {
  const panel = createSettingsPanel({ storage: null, tiers: ['Ultra'], touch: true, moves: { kicks: false, flies: true } });
  const help = () => fake(panel.element).byClass('touch-list')[0]?.textContent ?? '';
  assert.match(help(), /NitroAccelerate with boost/);
  assert.match(help(), /Drift←→Roll in flight/);
  assert.doesNotMatch(help(), /Mouse|Shift|Space/);
  panel.setMoves({ kicks: false, flies: false });
  assert.doesNotMatch(help(), /Roll in flight/);
}));

test('every option has a row, and none is a control the browser draws', () => {
  withFakeDom(() => {
    const panel = open();
    for (const label of ['Units', 'Camera', 'Rain', 'Volume', 'Graphics', 'Frame rate', 'Orientation', 'Language']) assert.ok(setting(panel, label), label);
    assert.equal(fake(panel.element).all((element) => element.tag === 'select' || element.tag === 'details').length, 0);
  });
});

test('units switch the game at once and follow a change made elsewhere', () => {
  withFakeDom(() => {
    UNITS.set('mph');
    const panel = open();
    press(panel, 'Units', 'km/h');
    assert.equal(UNITS.current, 'kmh');
    UNITS.set('mph');
    const first = setting(panel, 'Units')?.byClass('segment')[0];
    assert.equal(first?.getAttribute('aria-checked'), 'true');
  });
});

test('the frame rate, camera and weather tell the game what was picked', () => {
  withFakeDom(() => {
    const panel = open(), told: unknown[] = [];
    panel.onFrameRate((on) => told.push(on));
    panel.onCamera((view) => told.push(view));
    panel.onWeather((wet) => told.push(wet));
    panel.onOrientation((value) => told.push(value));
    panel.onLanguage((value) => told.push(value));
    assert.equal(panel.frameRate, false);
    press(panel, 'Frame rate', 'On');
    press(panel, 'Camera', 'Cockpit');
    press(panel, 'Rain', 'Off');
    press(panel, 'Orientation', 'Portrait');
    press(panel, 'Language', 'العربية');
    assert.deepEqual(told, [true, 'cockpit', false, 'portrait', 'ar']);
    assert.equal(panel.frameRate, true);
  });
});

test('only the page on show can be reached with the keyboard', () => {
  withFakeDom(() => {
    const panel = open(), [game, controls] = fake(panel.element).byClass('settings-page');
    assert.deepEqual([game?.inert, controls?.inert], [false, true]);
    fake(panel.element).byClass('segment').find((segment) => segment.textContent === 'Controls')?.fire('click');
    assert.deepEqual([game?.inert, controls?.inert], [true, false]);
  });
});
