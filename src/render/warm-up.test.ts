import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createWarmUp, WARM_UP } from './warm-up.ts';

const turn = (): Promise<void> => new Promise((resolve) => { setImmediate(resolve); });
const settle = async (turns = 40): Promise<void> => { for (let i = 0; i < turns; i++) await turn(); };
const part = (name: string, material: THREE.Material = new THREE.MeshStandardMaterial()): THREE.Mesh => Object.assign(new THREE.Mesh(new THREE.BufferGeometry(), material), { name });

function world() {
  const root = new THREE.Group(), day = new THREE.Group(), night = new THREE.Group(), road = part('road'), body = part('body'), lens = part('lens');
  lens.visible = night.visible = false;
  body.add(lens);
  day.add(road, body, new THREE.PointLight());
  root.add(day, night);
  return { root, night, road, body, lens };
}

function watch(restMs = 20) {
  const compiled: string[][] = [], primed: string[][] = [], shares: number[] = [], pauses: number[] = [], state = { clock: 0, resting: 0, held: false };
  let letGo: (() => void)[] = [];
  const warmUp = createWarmUp({
    compile(selection) {
      const names: string[] = [];
      selection.traverse((object) => names.push(object.name));
      compiled.push(names);
      return Promise.resolve();
    },
    prime(parts) { primed.push(parts.map(({ name }) => name)); },
    rest() {
      state.clock += restMs;
      state.resting++;
      return state.held ? new Promise<void>((resolve) => letGo.push(resolve)) : Promise.resolve();
    },
    report(share) { shares.push(share); },
    now: () => state.clock,
    pause(ms) { pauses.push(ms); return Promise.resolve(); },
  });
  return { warmUp, compiled, primed, shares, pauses, state, letGo: () => { for (const go of letGo) go(); letGo = []; } };
}

test('what is on screen is compiled at once, but drawn only when the camera has its place', async () => {
  const { root, night } = world(), { warmUp, compiled, primed } = watch();
  night.add(part('tower'));
  let done = false;
  void warmUp.prepare(root).then(() => { done = true; });
  await settle();
  assert.deepEqual([compiled, primed, done], [[['road', 'body']], [], false]);
  warmUp.open();
  await settle();
  assert.deepEqual([compiled.length, primed, done], [1, [['road', 'body']], true]);
});

test('a part stays out of the picture until all that came with it is ready', async () => {
  const { root, road, body, lens } = world(), { warmUp, state, letGo } = watch();
  state.held = true;
  warmUp.open();
  const ready = warmUp.prepare(root);
  await settle();
  assert.deepEqual([road, body, lens].map(({ layers }) => layers.mask), [0, 0, 0]);
  letGo();
  await ready;
  assert.deepEqual([road, body, lens].map(({ layers }) => layers.mask), [1, 1, 0]);
});

test('the next step waits until the graphics card has done the one before', async () => {
  const root = new THREE.Group(), { warmUp, primed, state, letGo } = watch(WARM_UP.slowMs + 1);
  root.add(...Array.from({ length: WARM_UP.materials * 3 }, (_, i) => part(`wall ${i}`)));
  state.held = true;
  warmUp.open();
  void warmUp.prepare(root);
  await settle();
  assert.equal(primed.length, 1);
  letGo();
  await settle();
  assert.equal(primed.length, 2);
});

test('opening compiles several batches before waiting for links, then primes each part once in small steps', async () => {
  const size = WARM_UP.materials * WARM_UP.compileBatches, root = new THREE.Group();
  root.add(...Array.from({ length: size * 2 }, (_, i) => part(`tree ${i}`)));
  const compiled: number[] = [], primed: string[][] = [], release: (() => void)[] = [];
  const warmUp = createWarmUp({
    compile(selection) {
      let count = 0;
      selection.traverse(() => { count++; });
      compiled.push(count);
      return new Promise<void>((resolve) => release.push(resolve));
    },
    prime(parts) { primed.push(parts.map(({ name }) => name)); },
    rest: () => Promise.resolve(),
    now: () => 0,
  });
  const ready = warmUp.prepare(root);
  assert.deepEqual(compiled, [size, size]);
  for (const resolve of release) resolve();
  await turn();
  assert.equal(primed.length, 0);
  warmUp.open();
  await ready;
  assert.equal(primed[0]?.length, WARM_UP.materials);
  assert.deepEqual(primed.flat(), root.children.map(({ name }) => name));
});

test('parallel opening releases linked materials for the full scene draw once the pictures are ready', async () => {
  const root = new THREE.Group(), count = WARM_UP.materials * (WARM_UP.atOnce * WARM_UP.compileBatches + 1);
  const visible = Array.from({ length: count }, (_, i) => part(`house ${i}`));
  const hidden = part('launch site');
  hidden.visible = false;
  root.add(hidden, ...visible);
  const calls: string[][] = [], sizes: number[] = [], shares: number[] = [];
  let arrive = (): void => undefined;
  const pictures = new Promise<void>((resolve) => { arrive = resolve; });
  const warm = createWarmUp({
    parallel: true,
    settled: () => pictures,
    report(share) { shares.push(share); },
    async compile(selection, progress) {
      const parts: string[] = [];
      selection.traverse((mesh) => parts.push(mesh.name));
      calls.push(parts);
      progress?.(0.5);
    },
    prime(parts) { sizes.push(parts.length); },
    rest: () => Promise.resolve(),
    now: () => 0,
  });
  const done = warm.prepare(root);
  assert.deepEqual(calls, [visible.map((mesh) => mesh.name)]);
  const halfway = Math.floor(count / WARM_UP.materials / 2);
  assert.equal(shares.at(-1), halfway / WARM_UP.expectedSteps);
  assert.deepEqual(sizes, []);
  warm.open();
  await turn();
  assert.ok(visible.every((mesh) => mesh.layers.mask === 0));
  arrive();
  await done;
  assert.deepEqual(sizes, []);
  assert.ok(visible.every((mesh) => mesh.layers.mask === 1));
  assert.equal(shares.length, 2 * count / WARM_UP.materials);
  assert.equal(hidden.layers.mask, 0);
  warm.wake();
  await settle();
  assert.equal(hidden.layers.mask, 1);
  assert.deepEqual(sizes, [1]);
});

test('parallel opening uploads the hidden voyage and fold once before releasing their layers', async () => {
  const trip = new THREE.Group(), deck = part('fold'), hull = part('hull'), reef = part('reef'), road = part('road');
  trip.visible = deck.visible = false;
  trip.add(hull, reef);
  const draws: string[][] = [];
  let resume = (): void => undefined;
  const fence = new Promise<void>((resolve) => { resume = resolve; });
  const warm = createWarmUp({
    parallel: true,
    compile: () => Promise.resolve(),
    prime(parts, uploadOnly) { if (uploadOnly) draws.push(parts.map(({ name }) => name)); },
    rest: () => fence,
  });
  const ready = Promise.all([warm.prepare(road), warm.settleIn(trip, { at: 1150 }), warm.settleIn(deck, 'grid')]);
  await turn();
  warm.open();
  await turn();
  assert.deepEqual(draws, [['hull', 'reef', 'fold']]);
  assert.deepEqual([hull, reef, deck].map((mesh) => mesh.layers.mask), [0, 0, 0]);
  resume();
  await ready;
  assert.deepEqual([road, hull, reef, deck].map((mesh) => mesh.layers.mask), [1, 1, 1, 1]);
  assert.equal(trip.visible || deck.visible, false);
  await warm.settleIn(trip);
  assert.deepEqual(draws, [['hull', 'reef', 'fold']]);
});

test('steps grow while the graphics card is quick', async () => {
  const root = new THREE.Group(), { warmUp, primed } = watch(1);
  root.add(...Array.from({ length: WARM_UP.materials * 7 }, (_, i) => part(`wall ${i}`)));
  const ready = warmUp.prepare(root);
  await settle();
  warmUp.open();
  await ready;
  assert.deepEqual(primed.map(({ length }) => length / WARM_UP.materials), [1, 2, 4]);
});

test('hidden parts are linked one material at a time once the game is on screen, and drawn one at a time with a pause after each', async () => {
  const { root, night, lens } = world(), { warmUp, compiled, pauses } = watch(), shared = new THREE.MeshStandardMaterial();
  night.add(part('tower', shared), part('shop'), part('bridge', shared));
  warmUp.open();
  await warmUp.prepare(root);
  await settle();
  assert.equal(compiled.length, 1);
  assert.equal(warmUp.busy, true);
  warmUp.wake();
  await settle();
  assert.deepEqual(compiled.slice(1), [['lens'], ['tower', 'bridge'], ['shop']]);
  assert.deepEqual([pauses, lens.layers.mask, warmUp.busy], [[WARM_UP.askMs, WARM_UP.askMs, WARM_UP.quietMs, WARM_UP.quietMs, WARM_UP.quietMs], 1, false]);
});

test('what loads during the race comes before the hidden parts, one material at a time, and shows up as a whole', async () => {
  const { root, night } = world(), { warmUp, compiled, primed, pauses } = watch(1), ruin = new THREE.Group(), arch = part('arch'), rubble = part('rubble');
  ruin.add(arch, rubble);
  night.add(part('tower'));
  warmUp.open();
  await warmUp.prepare(root);
  root.add(ruin);
  warmUp.wake();
  let whole = false;
  void warmUp.settleIn(ruin).then(() => { whole = arch.layers.mask === 1 && rubble.layers.mask === 1; });
  await settle();
  assert.deepEqual(compiled.slice(1), [['lens'], ['arch'], ['rubble'], ['tower']]);
  assert.deepEqual(primed.slice(1).map(({ length }) => length), [1, 1, 1, 1]);
  assert.deepEqual([whole, pauses.filter((ms) => ms === WARM_UP.quietMs).length], [true, 4]);
});

test('the race prepares first what the car reaches first, whether it was hidden or loads now', async () => {
  const { root, night } = world(), { warmUp, compiled } = watch(), metres: Record<string, number> = { lens: 0, bridge: 1800, street: 555, harbour: 1400, festival: 3000 }, loads = new THREE.Group(), trip = new THREE.Group();
  night.add(part('bridge'), part('street'));
  loads.add(part('festival'), part('harbour'));
  trip.add(part('sea'), part('core'));
  warmUp.arrange(({ name }) => metres[name] ?? 0);
  warmUp.open();
  await warmUp.prepare(root);
  warmUp.wake();
  void warmUp.settleIn(loads);
  void warmUp.settleIn(trip, { at: 1150 });
  await settle(80);
  assert.deepEqual(compiled.slice(1).flat(), ['lens', 'street', 'sea', 'core', 'harbour', 'bridge', 'festival']);
});

function card(linkMs: number, longer: Readonly<Record<string, number>> = {}) {
  const steps: string[] = [], state = { clock: 0, linking: 0 };
  const after = (ms: number): Promise<void> => new Promise((done) => { timers.push({ at: state.clock + ms, done }); }), timers: { readonly at: number; readonly done: () => void }[] = [];
  const names = (selection: THREE.Object3D): string => {
    const found: string[] = [];
    selection.traverse(({ name }) => found.push(name));
    return found.join(' ');
  };
  const warmUp = createWarmUp({
    async compile(selection) {
      steps.push(`link ${names(selection)}`);
      state.linking++;
      await after(longer[names(selection)] ?? linkMs);
      state.linking--;
    },
    prime(parts) { steps.push(`${state.linking > 0 ? 'early ' : ''}draw ${parts.map(({ name }) => name).join(' ')}`); },
    rest: () => Promise.resolve(),
    now: () => state.clock,
    pause: after,
  });
  const run = async (ms: number, frame: () => void = () => undefined): Promise<void> => {
    for (const end = state.clock + ms; state.clock < end; state.clock++) {
      for (const { done } of timers.filter(({ at }) => at <= state.clock)) done();
      timers.splice(0, timers.length, ...timers.filter(({ at }) => at > state.clock));
      await settle(3);
      frame();
    }
  };
  return { warmUp, steps, state, run };
}

test('links and first uses take turns, a group at a time, and the driver gets its time before the next group', async () => {
  const { warmUp, steps, state, run } = card(300), root = new THREE.Group(), names = Array.from({ length: WARM_UP.quietGroup + 2 }, (_, i) => `wall ${i}`), first = names.slice(0, WARM_UP.quietGroup), second = names.slice(WARM_UP.quietGroup);
  root.add(...names.map((name) => part(name)));
  warmUp.open();
  warmUp.wake();
  void warmUp.settleIn(root);
  const starts: number[] = [];
  let seen = 0;
  await run(4000, () => { for (; seen < steps.length; seen++) if (steps[seen] === `draw ${first.at(-1)}` || steps[seen] === `link ${second[0]}`) starts.push(state.clock); });
  assert.deepEqual(steps, [first, second].flatMap((group) => [...group.map((name) => `link ${name}`), ...group.map((name) => `draw ${name}`)]));
  const [drawn = 0, asked = 0] = starts;
  assert.ok(asked - drawn >= 300, `the next group came ${asked - drawn} ms after the last use`);
  assert.equal(warmUp.busy, false);
});

test('the pause for the driver is as long as its links took, up to a limit', async () => {
  const waits = await Promise.all([20, WARM_UP.driverMs * 4].map(async (linkMs) => {
    const { warmUp, steps, state, run } = card(linkMs), root = new THREE.Group(), times: number[] = [];
    root.add(...Array.from({ length: WARM_UP.quietGroup + 1 }, (_, i) => part(`wall ${i}`)));
    warmUp.open();
    warmUp.wake();
    void warmUp.settleIn(root);
    let seen = 0;
    await run(linkMs * 2 + WARM_UP.driverMs + 1500, () => { for (; seen < steps.length; seen++) times.push(state.clock); });
    const next = steps.lastIndexOf(`link wall ${WARM_UP.quietGroup}`);
    return (times[next] ?? 0) - (times[next - 1] ?? 0);
  }));
  const [quick = 0, slow = 0] = waits;
  assert.ok(quick < WARM_UP.quietMs * 3, `${quick} ms`);
  assert.ok(slow >= WARM_UP.driverMs && slow < WARM_UP.driverMs + WARM_UP.quietMs * 3, `${slow} ms`);
});

test('after the opening the driver gets a share of the time its links took before anything new is linked', async () => {
  const waits = await Promise.all([0, 4000, WARM_UP.openingMs * 4].map(async (linkMs) => {
    const { warmUp, steps, state, run } = card(linkMs, { last: 0, grid: 0 }), root = new THREE.Group(), tower = part('tower');
    tower.visible = false;
    root.add(part('road'), tower);
    warmUp.open();
    const ready = Promise.all([warmUp.prepare(root), warmUp.settleIn(part('last'))]);
    await run(linkMs + 10);
    await ready;
    const from = state.clock;
    let linkedAt = Number.NaN, calmAt = Number.NaN;
    void warmUp.calm.then(() => { calmAt = state.clock - from; });
    await settle();
    assert.ok(Number.isNaN(calmAt), 'before the race nothing is calm');
    warmUp.wake();
    void warmUp.settleIn(part('grid'), 'grid');
    await run(WARM_UP.openingMs + 100, () => { if (Number.isNaN(linkedAt) && steps.includes('link tower')) linkedAt = state.clock - from; });
    assert.ok(Math.abs(linkedAt - calmAt) <= 2, `${calmAt} ms`);
    return linkedAt;
  }));
  const [none = -1, some = -1, most = -1] = waits, near = (is: number, wanted: number): boolean => Math.abs(is - wanted) <= 2;
  assert.ok(near(none, 0) && near(some, 4000 * WARM_UP.driverShare) && near(most, WARM_UP.openingMs), waits.join(', '));
});

test('a very long link gets a rest before its first use, and nothing new is linked meanwhile', async () => {
  const { longLinkMs, driverShare, digestMs } = WARM_UP, long = longLinkMs * 2, endless = digestMs / driverShare * 2;
  const rests = await Promise.all([longLinkMs / 2, long, endless].map(async (linkMs) => {
    const { warmUp, steps, state, run } = card(10, { paint: linkMs }), root = new THREE.Group(), tower = part('tower'), times = new Map<string, number>();
    tower.visible = false;
    root.add(tower);
    warmUp.open();
    warmUp.wake();
    void warmUp.settleIn(part('paint'));
    await run(20);
    void warmUp.prepare(root);
    let seen = 0, frames = 0;
    await run(linkMs + digestMs + 2000, () => {
      for (; seen < steps.length; seen++) times.set(steps[seen] ?? '', state.clock);
      tower.visible = state.clock > linkMs + 100;
      if (++frames % 16 === 0) warmUp.catchUp();
    });
    const drawn = times.get('draw paint') ?? Number.NaN, next = times.get('link tower') ?? Number.NaN;
    assert.ok(next >= drawn - 16, `${next} ms, ${drawn} ms`);
    return drawn - linkMs;
  }));
  const [short = -1, some = -1, most = -1] = rests, near = (is: number, wanted: number): boolean => Math.abs(is - wanted) <= 3;
  assert.ok(near(short, 0) && near(some, long * driverShare) && near(most, digestMs), rests.join(', '));
});

test('nothing is drawn for the first time while a link for something in view is under way', async () => {
  const { warmUp, steps, run } = card(200), root = new THREE.Group(), street = new THREE.Group(), tower = part('tower');
  street.add(tower);
  street.visible = false;
  root.add(street);
  warmUp.open();
  await warmUp.prepare(root);
  const hill = new THREE.Group(), trees = Array.from({ length: 3 }, (_, i) => part(`tree ${i}`));
  hill.add(...trees);
  warmUp.wake();
  void warmUp.settleIn(hill);
  let frames = 0;
  await run(3000, () => {
    if (++frames === 100) street.visible = true;
    if (frames % 16 === 0) warmUp.catchUp();
  });
  assert.deepEqual(steps.filter((step) => step.startsWith('early')), []);
  assert.deepEqual([steps.filter((step) => step === 'link tower').length, [tower, ...trees].map(({ layers }) => layers.mask)], [1, [1, 1, 1, 1]]);
});

test('a newly selected race grid goes ahead of scenery without reopening boot progress', async () => {
  const { warmUp, compiled, pauses, shares } = watch(), coast = new THREE.Group(), grid = new THREE.Group();
  coast.add(part('pier'), part('boat'));
  const cars = Array.from({ length: WARM_UP.materials * WARM_UP.atOnce }, (_, index) => part(`car panel ${index}`));
  grid.add(...cars);
  warmUp.open();
  warmUp.wake();
  const scenery = warmUp.settleIn(coast);
  await warmUp.settleIn(grid, 'grid');
  assert.ok(grid.children.every(({ layers }) => layers.mask === 1));
  await scenery;
  await settle();
  assert.deepEqual(compiled, [['pier'], cars.map(({ name }) => name), ['boat']]);
  assert.deepEqual([pauses.filter((ms) => ms === WARM_UP.quietMs).length, shares.length], [2, 0]);
});

test('quiet parts are drawn one by one, also when a race grid is ready in front of them', async () => {
  const { warmUp, primed, state, letGo } = watch(1), [boot, pier, coast, grid] = [new THREE.Group(), new THREE.Group(), new THREE.Group(), new THREE.Group()];
  boot.add(...Array.from({ length: WARM_UP.materials * WARM_UP.atOnce }, (_, i) => part(`wall ${i}`)));
  pier.add(part('pier'));
  coast.add(part('boat'), part('crane'));
  grid.add(part('red car'));
  warmUp.open();
  await warmUp.prepare(boot);
  assert.ok(Math.max(...primed.map((names) => names.length)) > WARM_UP.materials, 'the steps have grown');
  warmUp.wake();
  state.held = true;
  void warmUp.settleIn(pier);
  await settle();
  primed.length = 0;
  void warmUp.settleIn(grid, 'grid');
  void warmUp.settleIn(coast);
  await settle();
  state.held = false;
  letGo();
  await settle();
  assert.deepEqual(primed, [['red car'], ['boat'], ['crane']]);
});

test('a hidden part that comes on screen meanwhile is not left for later', async () => {
  const { root, night, lens } = world(), { warmUp, compiled } = watch(), tower = part('tower');
  night.add(tower);
  warmUp.open();
  await warmUp.prepare(root);
  lens.visible = true;
  await warmUp.prepare(root);
  assert.deepEqual([compiled.at(-1), lens.layers.mask, tower.layers.mask], [['lens'], 1, 0]);
});

test('hidden parts that come on screen during the race are all linked first, then let in a few materials at a time', async () => {
  const { root, night, lens } = world(), { warmUp, compiled } = watch(), shops = ['tower', 'shop', 'arch', 'quay', 'pier'].map((name) => part(name)), shed = part('shed');
  const shown = (): number => shops.filter(({ layers }) => layers.mask === 1).length, counts: number[] = [];
  night.add(...shops, shed);
  warmUp.open();
  await warmUp.prepare(root);
  warmUp.catchUp();
  assert.equal(compiled.length, 1);
  shed.visible = false;
  night.visible = true;
  warmUp.catchUp();
  assert.deepEqual([compiled.length, shown()], [2, 0]);
  for (let frame = 0; frame < 6; frame++) {
    await turn();
    warmUp.catchUp();
    counts.push(shown());
  }
  assert.deepEqual(counts, [0, 0, WARM_UP.letInPerFrame, WARM_UP.letInPerFrame * 2, shops.length, shops.length]);
  assert.deepEqual(compiled.slice(1), [['tower', 'shop'], ['arch', 'quay'], ['pier']]);
  assert.deepEqual([shed.layers.mask, lens.layers.mask], [0, 0]);
  warmUp.wake();
  await settle();
  assert.deepEqual(compiled.slice(4), [['lens'], ['shed']]);
});

test('a part is asked for once, whether it came into view first or had its turn first', async () => {
  for (const [first, second] of [['tower', 'arch'], ['arch', 'tower']] as const) {
    const links: { readonly names: string[]; readonly link: () => void }[] = [], root = new THREE.Group(), street = new THREE.Group(), square = new THREE.Group(), tower = part('tower'), arch = part('arch');
    const warmUp = createWarmUp({
      compile: (selection) => new Promise<void>((link) => {
        const names: string[] = [];
        selection.traverse(({ name }) => names.push(name));
        links.push({ names, link });
      }),
      prime: () => undefined, rest: () => Promise.resolve(), pause: () => Promise.resolve(),
    });
    street.add(tower);
    square.add(arch);
    root.add(street, square, part('lamp'));
    root.children.forEach((child) => { child.visible = false; });
    warmUp.open();
    await warmUp.prepare(root);
    street.visible = true;
    warmUp.catchUp();
    warmUp.wake();
    square.visible = true;
    warmUp.catchUp();
    await settle();
    const asked = (): string[] => links.flatMap(({ names }) => names).toSorted(), finish = (wanted: string): void => links.find(({ names }) => names.includes(wanted))?.link();
    assert.deepEqual(asked(), ['arch', 'tower']);
    assert.deepEqual([tower, arch].map(({ layers }) => layers.mask), [0, 0]);
    finish(first);
    await settle();
    warmUp.catchUp();
    assert.deepEqual([tower, arch].map(({ layers }) => layers.mask), [0, 0]);
    finish(second);
    await settle();
    warmUp.catchUp();
    assert.deepEqual([asked(), tower.layers.mask, arch.layers.mask], [['arch', 'tower'], 1, 1]);
    warmUp.catchUp();
    await settle();
    assert.deepEqual(asked(), ['arch', 'lamp', 'tower']);
  }
});

test('parts that come into view unprepared are asked for a few per frame up to a limit, and a stuck call does not hold up the rest for ever', async () => {
  const links: (() => void)[] = [], root = new THREE.Group(), night = new THREE.Group(), state = { clock: 0 };
  const warmUp = createWarmUp({ compile: () => new Promise<void>((link) => { links.push(link); }), prime: () => undefined, rest: () => Promise.resolve(), now: () => state.clock });
  const frames = (): number => {
    for (let frame = 0; frame < WARM_UP.sightGroup; frame++) warmUp.catchUp();
    return links.length;
  };
  night.add(...Array.from({ length: WARM_UP.sightGroup + WARM_UP.letInPerFrame }, (_, i) => part(`shop ${i}`)));
  night.visible = false;
  root.add(night);
  await warmUp.prepare(root);
  night.visible = true;
  const asked = [frames()];
  links[0]?.();
  await settle();
  asked.push(frames());
  state.clock = WARM_UP.longestCallMs;
  asked.push(frames());
  const most = WARM_UP.sightGroup / WARM_UP.letInPerFrame;
  assert.deepEqual(asked, [most, most, most + 1]);
});

test('what is thrown away leaves the line, and what waited for it goes on', async () => {
  const links: (() => void)[] = [], primed: string[] = [], reef = new THREE.Group(), pier = new THREE.Group();
  const warmUp = createWarmUp({ compile: () => new Promise<void>((link) => { links.push(link); }), prime(parts) { primed.push(...parts.map(({ name }) => name)); }, rest: () => Promise.resolve(), pause: () => Promise.resolve() });
  let ended = false;
  reef.add(...Array.from({ length: WARM_UP.quietGroup * 3 }, (_, i) => part(`coral ${i}`)));
  pier.add(part('crane'));
  warmUp.open();
  warmUp.wake();
  void warmUp.settleIn(reef).then(() => { ended = true; });
  const kept = warmUp.settleIn(pier);
  await settle();
  warmUp.forget(reef);
  assert.equal(ended, false);
  for (let step = 0; step <= WARM_UP.quietGroup; step++) {
    links[step]?.();
    await settle();
  }
  await kept;
  assert.deepEqual([ended, primed, warmUp.busy], [true, ['crane'], false]);
  assert.ok(links.length <= WARM_UP.quietGroup + 1, 'only what was already compiling is finished');
});

test('throwing away one piece of what stands in line leaves the rest, and lets go of parts that never had a turn', async () => {
  const compiled: string[] = [], root = new THREE.Group(), cars = new THREE.Group(), wreck = part('wreck'), cave = new THREE.Group(), crystal = part('crystal');
  const warmUp = createWarmUp({ compile: (selection) => { selection.traverse(({ name }) => compiled.push(name)); return Promise.resolve(); }, prime: () => undefined, rest: () => Promise.resolve() });
  cave.visible = false;
  cave.add(crystal);
  root.add(cave);
  await warmUp.prepare(root);
  warmUp.forget(cave);
  assert.deepEqual([crystal.layers.mask, warmUp.busy], [1, false]);
  cars.add(...Array.from({ length: WARM_UP.materials * WARM_UP.atOnce * WARM_UP.compileBatches }, (_, i) => part(`car ${i}`)), wreck, part('last car'));
  const settled = warmUp.settleIn(cars);
  warmUp.forget(wreck);
  warmUp.open();
  await settled;
  assert.ok(compiled.includes('last car') && !compiled.includes('wreck') && !compiled.includes('crystal'));
});

test('a hidden part on screen does not wait for slow shaders longer than the limit', () => {
  const root = new THREE.Group(), night = new THREE.Group(), tower = part('tower'), state = { clock: 0 }, masks: number[] = [];
  const warmUp = createWarmUp({ compile: () => new Promise<void>(() => undefined), prime: () => undefined, rest: () => Promise.resolve(), now: () => state.clock });
  night.visible = false;
  night.add(tower);
  root.add(night);
  void warmUp.prepare(root);
  night.visible = true;
  for (const clock of [0, WARM_UP.longestCallMs - 1, WARM_UP.longestCallMs]) {
    state.clock = clock;
    warmUp.catchUp();
    masks.push(tower.layers.mask);
  }
  assert.deepEqual(masks, [0, 0, 1]);
});

test('preparing waits for everything asked for before, and a part is never prepared twice', async () => {
  const { root } = world(), rivals = new THREE.Group(), { warmUp, compiled } = watch();
  rivals.add(part('red car'));
  void warmUp.settleIn(rivals);
  const ready = warmUp.prepare(root);
  let done = false;
  void ready.then(() => { done = true; });
  await settle();
  assert.equal(done, false);
  warmUp.open();
  await ready;
  await warmUp.prepare(root);
  assert.deepEqual(compiled, [['red car'], ['road', 'body']]);
});

test('the share of the work done never passes one and reaches it for a large world', async () => {
  const root = new THREE.Group(), { warmUp, shares } = watch();
  root.add(...Array.from({ length: WARM_UP.materials * WARM_UP.expectedSteps }, (_, i) => part(`wall ${i}`)));
  warmUp.open();
  const ready = warmUp.prepare(root);
  await ready;
  assert.equal(shares.at(-1), 1);
  assert.ok(shares.every((share, i) => share <= 1 && share > (shares[i - 1] ?? 0)));
});

test('a part that fails to compile or to draw does not stop the ones after it', async (context) => {
  const error = context.mock.method(console, 'error', () => undefined), root = new THREE.Group(), primed: string[] = [];
  root.add(...Array.from({ length: WARM_UP.materials * 3 }, (_, i) => part(`wall ${i}`)));
  let asked = 0;
  const warmUp = createWarmUp({
    compile: () => (++asked === 1 ? Promise.reject(new Error('no link')) : Promise.resolve()),
    prime(parts) {
      primed.push(...parts.map(({ name }) => name));
      if (primed.length === WARM_UP.materials) throw new Error('no draw');
    },
    rest: () => Promise.resolve(),
    now: () => 0,
  });
  warmUp.open();
  await warmUp.prepare(root);
  assert.equal(primed.length, WARM_UP.materials * 3);
  assert.equal(error.mock.callCount(), 2);
  assert.ok(root.children.every(({ layers }) => layers.mask === 1));
});
