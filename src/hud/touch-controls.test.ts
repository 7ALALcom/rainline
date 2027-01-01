import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCraft, stepPlane } from '../../sim/mirage/craft.ts';
import { SKY } from '../../sim/mirage/sky-way.ts';
import { FakeElement, withFakeDom } from '../../test/fake-dom.ts';
import { createControls } from '../input.ts';
import { createTouchControls, touchLayout } from './touch-controls.ts';

test('touch buttons drive the car through the keyboard codes', () => {
  const codes = touchLayout(false).map((button) => button.code);
  for (const code of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'Escape', 'KeyR', 'KeyV']) assert.ok(codes.includes(code), code);
  assert.equal(new Set(codes).size, codes.length);
});

test('kicks only appear in Beaver Run and fire once per press', () => {
  assert.ok(!touchLayout(false).some((button) => button.cluster === 'kick'));
  const kicks = touchLayout(true).filter((button) => button.cluster === 'kick');
  assert.deepEqual(kicks.map((button) => button.code), ['KeyZ', 'KeyC']);
  assert.ok(kicks.every((button) => button.action === 'tap'));
});

test('steering, throttle and brake are held, menu actions are tapped', () => {
  for (const button of touchLayout(true)) {
    const held = button.cluster === 'steer' || button.cluster === 'drive';
    assert.equal(button.action, held ? 'hold' : 'tap', button.label);
  }
});


test('V8 combat touch layout adds a fire control only when combat is enabled', () => {
  assert.ok(!touchLayout(false).some((button) => button.code === 'KeyF'));
  const fire = touchLayout(false, true).find((button) => button.code === 'KeyF');
  assert.deepEqual(fire && { label: fire.label, action: fire.action, cluster: fire.cluster }, { label: 'Fire weapon', action: 'tap', cluster: 'kick' });
  const switcher = touchLayout(false, true).find((button) => button.code === 'KeyX');
  assert.deepEqual(switcher && { label: switcher.label, action: switcher.action, cluster: switcher.cluster }, { label: 'Switch weapon', action: 'tap', cluster: 'kick' });
  const mine = touchLayout(false, true).find((button) => button.code === 'KeyG');
  assert.deepEqual(mine && { label: mine.label, action: mine.action, cluster: mine.cluster }, { label: 'Drop mine', action: 'tap', cluster: 'kick' });
});

function touchRig() {
  const screen = new EventTarget();
  Object.assign(window, { addEventListener: screen.addEventListener.bind(screen), innerWidth: 375, innerHeight: 740 });
  const controls = createControls(window), buttons = new Map<FakeElement, EventTarget>();
  let hit: FakeElement | null = null;
  Object.assign(document, {
    elementFromPoint: () => hit,
    createElement(tag: string) {
      const element = new FakeElement(tag);
      if (tag !== 'button') return element;
      const events = new EventTarget();
      buttons.set(element, events);
      return Object.assign(element, {
        setPointerCapture() {},
        closest: () => element,
        addEventListener: events.addEventListener.bind(events),
      });
    },
  });
  const touch = createTouchControls(controls, false);
  function button(label: string) {
    for (const [element, events] of buttons) if (element.getAttribute('aria-label') === label) return { element, events };
    throw new Error(`Missing touch button ${label}`);
  }
  function fire(label: string, type: string, pointerId: number, over?: string): void {
    hit = over ? button(over).element : null;
    button(label).events.dispatchEvent(Object.assign(new Event(type), { pointerId }));
  }
  const down = () => [...buttons.keys()].filter((element) => element.classes.has('down')).map((element) => element.getAttribute('aria-label'));
  return { controls, down, fire, screen, touch };
}

test('a steering thumb stays independent while one thumb slides from gas to nitro and brake', () => withFakeDom(() => {
  const { controls, down, fire } = touchRig();
  fire('Steer left', 'pointerdown', 1);
  fire('Gas', 'pointerdown', 2);
  assert.ok(controls.consume('ArrowUp'));
  fire('Gas', 'pointermove', 2, 'Nitro');
  assert.deepEqual(down(), ['Steer left', 'Nitro']);
  assert.deepEqual(controls.read(), { throttle: 1, brake: 0, steer: 1, handbrake: false, boost: true });
  assert.equal(controls.consume('ArrowUp'), false);
  fire('Gas', 'pointermove', 2, 'Brake');
  assert.deepEqual(controls.read(), { throttle: 0, brake: 1, steer: 1, handbrake: false, boost: false });
  fire('Gas', 'pointermove', 2, 'Steer right');
  fire('Gas', 'pointermove', 2, 'Pause');
  assert.deepEqual(down(), ['Steer left', 'Brake']);
  assert.equal(controls.consume('Escape'), false);
  fire('Gas', 'pointercancel', 2);
  assert.deepEqual(down(), ['Steer left']);
}));

test('Nitro supplies throttle alone and leaves a separately held gas pedal down', () => withFakeDom(() => {
  const { controls, fire } = touchRig();
  fire('Nitro', 'pointerdown', 1);
  assert.equal(controls.read().throttle, 1);
  fire('Gas', 'pointerdown', 2);
  fire('Nitro', 'pointerup', 1);
  assert.equal(controls.read().boost, false);
  assert.equal(controls.read().throttle, 1);
  fire('Gas', 'pointerup', 2);
  assert.equal(controls.read().throttle, 0);
}));

test('rotation, focus loss, pause and changing venues release the thumbs but toolbar resizing keeps a hold', () => withFakeDom(() => {
  const { controls, down, fire, screen, touch } = touchRig();
  const drive = () => { fire('Steer right', 'pointerdown', 1); fire('Nitro', 'pointerdown', 2); };
  const neutral = () => {
    assert.deepEqual(controls.read(), { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false });
    assert.deepEqual(down(), []);
  };
  drive();
  Object.assign(window, { innerHeight: 680 });
  screen.dispatchEvent(new Event('resize'));
  assert.equal(controls.read().boost, true);
  Object.assign(window, { innerWidth: 740, innerHeight: 375 });
  screen.dispatchEvent(new Event('resize'));
  fire('Nitro', 'pointermove', 2, 'Gas');
  neutral();
  for (const type of ['blur', 'pagehide', 'orientationchange']) {
    drive();
    screen.dispatchEvent(new Event(type));
    neutral();
  }
  drive();
  fire('Pause', 'pointerdown', 3);
  assert.ok(controls.consume('Escape'));
  fire('Pause', 'pointerdown', 4);
  assert.equal(controls.consume('Escape'), false);
  fire('Pause', 'pointerup', 3);
  fire('Pause', 'pointerup', 4);
  neutral();
  drive();
  touch.dispose();
  neutral();
}));

test('two thumbs on Drift and an arrow turn the plane over, each arrow to its own side', () => withFakeDom(() => {
  for (const [arrow, side] of [['Steer left', 1], ['Steer right', -1]] as const) {
    const { controls, fire } = touchRig(), craft = createCraft(), place = { along: SKY.leaps + 100, lateral: 0, speed: 60, drift: 0 };
    craft.kind = 'plane';
    craft.lead = craft.parts.wings = 1;
    fire('Drift', 'pointerdown', 1);
    stepPlane(craft, place, 0, controls.read(), false, 1 / 60);
    assert.equal(craft.spin, 0, 'Drift alone does nothing in the air');
    fire(arrow, 'pointerdown', 2);
    stepPlane(craft, place, 0, controls.read(), false, 1 / 60);
    assert.equal(Math.sign(craft.spin), side, arrow);
    fire(arrow, 'pointerup', 2);
    fire('Drift', 'pointerup', 1);
    assert.deepEqual([controls.read().steer, controls.read().handbrake], [0, false], 'both thumbs lift again');
  }
}));

test('sliding across the steering buttons changes direction while gas stays held', () => {
  withFakeDom(() => {
    const { controls, down, fire } = touchRig();
    fire('Gas', 'pointerdown', 1);
    fire('Steer left', 'pointerdown', 2);
    fire('Steer left', 'pointermove', 2);
    assert.equal(controls.read().steer, 1);
    fire('Steer left', 'pointermove', 2, 'Steer right');
    assert.equal(controls.read().steer, -1);
    assert.deepEqual(down(), ['Steer right', 'Gas']);
    fire('Steer left', 'pointermove', 2, 'Brake');
    assert.equal(controls.read().brake, 0);
    fire('Steer left', 'pointercancel', 2);
    fire('Steer left', 'lostpointercapture', 2);
    fire('Steer left', 'pointermove', 2, 'Steer right');
    assert.equal(controls.read().steer, 0);
    assert.equal(controls.read().throttle, 1);
    assert.deepEqual(down(), ['Gas']);
    fire('Gas', 'pointerup', 1);
    assert.equal(controls.read().throttle, 0);
  });
});

test('when two fingers meet on a button, it stays active until the last finger lifts', () => {
  withFakeDom(() => {
    const { controls, down, fire } = touchRig();
    fire('Steer left', 'pointerdown', 1);
    fire('Steer right', 'pointerdown', 2);
    assert.equal(controls.read().steer, -1);
    fire('Steer right', 'pointermove', 2, 'Steer left');
    fire('Steer left', 'pointerup', 1);
    assert.deepEqual(down(), ['Steer left']);
    assert.equal(controls.read().steer, 1);
    fire('Steer right', 'lostpointercapture', 2);
    assert.equal(controls.read().steer, 0);
    assert.deepEqual(down(), []);
  });
});
