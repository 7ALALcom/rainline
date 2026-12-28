import * as THREE from 'three';
import { isDrawn, type Drawn } from './draw-alone.ts';
import type { Rest } from './gpu-rest.ts';
import { keepOut, letIn } from './layer-hold.ts';

export const WARM_UP = { materials: 3, atOnce: 8, compileBatches: 3, quickMs: 30, slowMs: 90, mostBatches: 16, quietMs: 40, quietGroup: 6, askMs: 16, driverMs: 1500, driverShare: 0.4, openingMs: 20_000, longLinkMs: 2_000, digestMs: 3_000, expectedSteps: 120, sightGroup: 8, letInPerFrame: 2, longestCallMs: 20_000 } as const;

type Visit = (object: THREE.Object3D) => void;
export type Report = (share: number) => void;
export type Turn = (part: Drawn) => number;
export type Priority = 'background' | 'grid' | { readonly at: number };

export interface WarmTools {
  readonly parallel?: boolean;
  readonly compile: (selection: THREE.Object3D, progress?: Report) => Promise<void>;
  readonly prime: (parts: readonly Drawn[], uploadOnly: boolean) => void;
  readonly rest: Rest;
  readonly settled?: () => Promise<void>;
  readonly report?: Report;
  readonly now?: () => number;
  readonly pause?: (ms: number) => Promise<void>;
}

interface Call {
  readonly from: number;
  readonly done: Promise<void>;
  linked: boolean;
}

interface Batch {
  readonly parts: readonly Drawn[];
  readonly quiet: boolean;
  readonly turn: number;
  readonly done: () => void;
}

const nothing = (): void => undefined, anyTime: Turn = () => 0;
const materialKey = ({ material }: Drawn): string => (Array.isArray(material) ? material : [material]).map(({ uuid }) => uuid).join('|');

export class Selection extends THREE.Object3D {
  readonly parts: readonly Drawn[];

  constructor(parts: readonly Drawn[]) {
    super();
    this.parts = parts;
  }

  override traverse(visit: Visit): void { this.parts.forEach(visit); }
}

function byMaterial(parts: readonly Drawn[]): Drawn[][] {
  const groups = new Map<string, Drawn[]>();
  for (const part of parts) {
    const key = materialKey(part), group = groups.get(key);
    if (group) group.push(part);
    else groups.set(key, [part]);
  }
  return [...groups.values()];
}

function partsOf(root: THREE.Object3D, shown: boolean): Drawn[] {
  const parts: Drawn[] = [], visit: Visit = (object) => { if (isDrawn(object)) parts.push(object); };
  if (shown) root.traverseVisible(visit);
  else root.traverse(visit);
  return parts;
}

function soonest<Item>(items: readonly Item[], turn: (item: Item) => number): Item | undefined {
  let best: Item | undefined, least = Infinity;
  for (const item of items) {
    const at = turn(item);
    if (best !== undefined && at >= least) continue;
    best = item;
    least = at;
  }
  return best;
}

function onStage(part: THREE.Object3D): boolean {
  for (let at: THREE.Object3D | null = part; at; at = at.parent) if (!at.visible) return false;
  return true;
}

export function createWarmUp({ parallel = false, compile, prime, rest, settled = () => Promise.resolve(), report = nothing, now = () => performance.now(), pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }) }: WarmTools) {
  const queue: Batch[] = [], late: Batch[] = [], ready: Batch[] = [], met = new WeakSet<Drawn>(), gone = new WeakSet<Drawn>(), calls = new WeakMap<Drawn, Call>(), underway = new Set<Call>(), held = new Set<Drawn>(), rounds = new Set<Promise<void>>(), working = new Set<Drawn>();
  let waiting = new Set<Drawn>(), turns = new WeakMap<Drawn, number>(), turnFor = anyTime, compiling = 0, priming = false, opened = false, awake = false, stride = 1, steps = 0, taken = 0, linkMs = 0, freeAt = 0, freeAwaited = false, inView = false, driverIsFree = nothing;
  const calm = new Promise<void>((resolve) => { driverIsFree = resolve; });

  const hold = (part: Drawn): void => {
    if (held.has(part)) return;
    held.add(part);
    keepOut(part);
  };
  const release = (part: Drawn): void => { if (held.delete(part)) letIn(part); };
  const turnOf = (parts: readonly Drawn[]): number => parts.reduce((least, part) => {
    const at = turns.get(part) ?? turnFor(part);
    turns.set(part, at);
    return Math.min(least, at);
  }, Infinity);
  const hasLinked = (part: Drawn): boolean => calls.get(part)?.linked === true, isLinking = (part: Drawn): boolean => calls.get(part)?.linked === false;
  const call = (parts: readonly Drawn[], progress?: Report): Promise<void> => {
    const from = now(), done = compile(new Selection(parts), progress).catch((error: unknown) => console.error(error)).then(() => {
      underway.delete(asked);
      asked.linked = true;
      linkMs = Math.max(awake ? 0 : linkMs, now() - from);
    });
    const asked: Call = { from, done, linked: false };
    for (const part of parts) if (!hasLinked(part)) calls.set(part, asked);
    underway.add(asked);
    return done;
  };
  const allLinked = async (): Promise<void> => { while (underway.size > 0) await Promise.all([...underway].map(({ done }) => done)); };
  const used = (): void => { if (awake) freeAt = Math.max(freeAt, now() + Math.min(linkMs, WARM_UP.driverMs)); };
  const linking = (): boolean => {
    for (const { from } of underway) if (now() - from < WARM_UP.longestCallMs) return true;
    return false;
  };
  const wanted = (batches: readonly Batch[]): Batch[] => batches.flatMap((batch) => {
    const parts = batch.parts.filter((part) => !gone.has(part));
    if (parts.length > 0) return [{ ...batch, parts }];
    batch.done();
    return [];
  });
  const stepped = ({ quiet }: Batch): void => {
    if (quiet || awake) return;
    taken++;
    report(taken / Math.max(steps, WARM_UP.expectedSteps));
  };

  const nextQuiet = (): Batch | undefined => {
    const called = soonest(late, ({ turn }) => turn), parts = soonest(byMaterial([...waiting].filter((part) => !isLinking(part))), turnOf);
    if (called && (!parts || called.turn <= turnOf(parts))) return late.splice(late.indexOf(called), 1)[0];
    if (!parts) return undefined;
    for (const part of parts) {
      waiting.delete(part);
      working.add(part);
    }
    return { parts, quiet: true, turn: turnOf(parts), done: () => {
      for (const part of parts) {
        working.delete(part);
        release(part);
      }
    } };
  };

  const linkGroup = async (first: Batch): Promise<Batch[]> => {
    const group: Batch[] = [], links: Promise<void>[] = [], from = now();
    let batch: Batch | undefined = first;
    while (batch) {
      group.push(batch);
      const asks = !batch.parts.every(hasLinked), more = group.length < WARM_UP.quietGroup && late.length + waiting.size > 0;
      if (asks) links.push(call(batch.parts));
      if (asks && more) await pause(WARM_UP.askMs);
      batch = more ? nextQuiet() : undefined;
    }
    await Promise.all(links);
    const took = now() - from;
    if (links.length > 0 && took > WARM_UP.longLinkMs) {
      const digest = Math.min(took * WARM_UP.driverShare, WARM_UP.digestMs);
      freeAt = Math.max(freeAt, now() + digest);
      await pause(digest);
    }
    return group;
  };

  const primeReady = async (): Promise<void> => {
    if (priming || !opened) return;
    priming = true;
    while (ready.length > 0) {
      await settled();
      if (awake) await allLinked();
      const opening = parallel && !awake, quietFrom = ready.findIndex(({ quiet }) => quiet);
      const limit = quietFrom < 0 ? stride : Math.max(1, Math.min(stride, quietFrom));
      const batches = ready.splice(0, opening ? ready.length : limit), from = now();
      if (batches.length === 0) continue;
      const parts = batches.flatMap((batch) => batch.parts), firstDraw = opening ? parts.filter((part) => !onStage(part)) : parts;
      if (firstDraw.length > 0) {
        try {
          prime(firstDraw, opening);
        } catch (error) {
          console.error(error);
        }
        await rest();
        used();
        const took = now() - from;
        if (took < WARM_UP.quickMs) stride = Math.min(stride * 2, WARM_UP.mostBatches);
        else if (took > WARM_UP.slowMs) stride = Math.max(1, stride >> 1);
      }
      for (const batch of batches) {
        stepped(batch);
        batch.done();
      }
      if (batches.some(({ quiet }) => quiet)) await pause(WARM_UP.quietMs);
    }
    priming = false;
  };

  const drawLinked = async (batches: readonly Batch[]): Promise<void> => {
    compiling--;
    ready.push(...wanted(batches));
    if (awake || queue.length > 0) pump();
    await primeReady();
    pump();
  };

  const followUp = (): void => {
    if (!awake || priming || inView || compiling + ready.length > 0 || linking()) return;
    const left = freeAt - now(), first = left > 0 ? undefined : nextQuiet();
    if (first) {
      compiling++;
      void linkGroup(first).then(drawLinked);
    } else if (left > 0 && !freeAwaited) {
      freeAwaited = true;
      void pause(left).then(() => {
        freeAwaited = false;
        pump();
      });
    }
  };

  const pump = (): void => {
    while (queue.length > 0 && compiling < WARM_UP.atOnce) {
      const batches = queue.splice(0, awake ? 1 : parallel ? queue.length : WARM_UP.compileBatches);
      compiling++;
      let shown = 0;
      const progress = (share: number): void => {
        for (const batch of batches.slice(shown, Math.floor(batches.length * share))) {
          shown++;
          stepped(batch);
        }
      };
      void call(batches.flatMap(({ parts }) => parts), parallel && !awake ? progress : undefined).then(() => {
        progress(1);
        return drawLinked(batches);
      });
    }
    followUp();
  };

  const enter = (parts: readonly Drawn[], quiet: boolean, size: number = WARM_UP.materials, needed?: number): Promise<void> => {
    const groups = byMaterial(parts), batches: Drawn[][] = [];
    for (let at = 0; at < groups.length; at += size) batches.push(groups.slice(at, at + size).flat());
    if (batches.length === 0) return Promise.resolve();
    parts.forEach(hold);
    const round = new Promise<void>((finish) => {
      let left = batches.length;
      const done = (): void => {
        if (--left > 0) return;
        parts.forEach(release);
        finish();
      };
      (quiet ? late : queue).push(...batches.map((batch): Batch => ({ parts: batch, quiet, turn: quiet ? needed ?? turnOf(batch) : 0, done })));
    });
    if (!quiet) steps += batches.length * 2;
    rounds.add(round);
    void round.then(() => { rounds.delete(round); });
    pump();
    return round;
  };
  const meet = (parts: readonly Drawn[]): Drawn[] => parts.filter((part) => {
    if (met.has(part)) return waiting.delete(part);
    met.add(part);
    return true;
  });

  return {
    get busy(): boolean { return queue.length > 0 || late.length > 0 || ready.length > 0 || compiling > 0 || priming || waiting.size > 0; },
    async prepare(root: THREE.Object3D): Promise<void> {
      const shown = meet(partsOf(root, true)), hidden = partsOf(root, false).filter((part) => !met.has(part));
      for (const part of hidden) {
        met.add(part);
        hold(part);
      }
      waiting = new Set([...hidden, ...waiting]);
      turnOf(hidden);
      void enter(shown, false);
      await Promise.all(rounds);
    },
    settleIn(root: THREE.Object3D, priority: Priority = 'background'): Promise<void> {
      const parts = meet(partsOf(root, false));
      if (!awake) return enter(parts, false);
      if (priority === 'grid') return enter(parts, false, WARM_UP.materials * WARM_UP.atOnce);
      return enter(parts, true, 1, priority === 'background' ? undefined : priority.at);
    },
    arrange(turn: Turn): void {
      turnFor = turn;
      turns = new WeakMap();
    },
    forget(root: THREE.Object3D): void {
      for (const part of partsOf(root, false)) {
        gone.add(part);
        if (waiting.delete(part)) release(part);
      }
      for (const line of [queue, late, ready]) line.push(...wanted(line.splice(0)));
    },
    open(): void {
      if (opened) return;
      opened = true;
      void primeReady().then(pump);
    },
    calm,
    wake(): void {
      if (!awake) {
        const rest = Math.min(linkMs * WARM_UP.driverShare, WARM_UP.openingMs);
        freeAt = now() + rest;
        if (rest > 0) void pause(rest).then(driverIsFree);
        else driverIsFree();
      }
      awake = true;
      pump();
    },
    catchUp(): void {
      const cleared = inView, seen = held.size === 0 ? [] : byMaterial([...working, ...waiting].filter((part) => held.has(part) && onStage(part)));
      inView = seen.length > 0;
      if (!inView) {
        if (cleared) pump();
        return;
      }
      const some = (count: number, which: (part: Drawn) => boolean): Drawn[] => seen.map((parts) => parts.filter(which)).filter((parts) => parts.length > 0).slice(0, count).flat();
      const asked = seen.filter((parts) => parts.some((part) => calls.has(part))).length, room = now() < freeAt ? 0 : Math.max(0, WARM_UP.sightGroup - asked);
      const unasked = some(Math.min(WARM_UP.letInPerFrame, room), (part) => !calls.has(part));
      if (unasked.length > 0) void call(unasked).then(pump);
      const entering = linking() ? [] : some(WARM_UP.letInPerFrame, (part) => calls.has(part));
      for (const part of entering) {
        waiting.delete(part);
        release(part);
      }
      if (entering.length > 0) used();
    },
  };
}
