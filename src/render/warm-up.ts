import * as THREE from 'three';
import { isDrawn, type Drawn } from './draw-alone.ts';
import type { Rest } from './gpu-rest.ts';
import { keepOut, letIn } from './layer-hold.ts';

export const WARM_UP = { materials: 3, atOnce: 8, compileBatches: 3, quickMs: 30, slowMs: 90, mostBatches: 16, quietMs: 40, quietAhead: 3, expectedSteps: 120, letInPerFrame: 2, longestCallMs: 1000 } as const;

type Visit = (object: THREE.Object3D) => void;
export type Report = (share: number) => void;
export type Turn = (part: Drawn) => number;
export type Priority = 'background' | 'grid' | { readonly at: number };

export interface WarmTools {
  readonly parallel?: boolean;
  readonly compile: (selection: THREE.Object3D, progress?: Report) => Promise<void>;
  readonly prime: (parts: readonly Drawn[]) => void;
  readonly rest: Rest;
  readonly settled?: () => Promise<void>;
  readonly report?: Report;
  readonly now?: () => number;
  readonly pause?: (ms: number) => Promise<void>;
}

interface Call {
  readonly from: number;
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
  const queue: Batch[] = [], late: Batch[] = [], ready: Batch[] = [], met = new WeakSet<Drawn>(), gone = new WeakSet<Drawn>(), calls = new WeakMap<Drawn, Call>(), held = new Set<Drawn>(), rounds = new Set<Promise<void>>(), working = new Set<Drawn>();
  let waiting = new Set<Drawn>(), turns = new WeakMap<Drawn, number>(), turnFor = anyTime, sightCall: Call | undefined, compiling = 0, priming = false, opened = false, awake = false, stride = 1, steps = 0, taken = 0;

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
    const asked: Call = { from: now(), linked: false };
    for (const part of parts) if (!hasLinked(part)) calls.set(part, asked);
    return compile(new Selection(parts), progress).catch((error: unknown) => console.error(error)).then(() => { asked.linked = true; });
  };
  const isPending = (asked: Call | undefined): boolean => asked !== undefined && !asked.linked && now() - asked.from < WARM_UP.longestCallMs;
  const mayEnter = (part: Drawn): boolean => calls.has(part) && !isPending(calls.get(part));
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
    if (!awake || compiling + ready.length + (isPending(sightCall) ? 1 : 0) >= WARM_UP.quietAhead) return undefined;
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

  const primeReady = async (): Promise<void> => {
    if (priming || !opened) return;
    priming = true;
    while (ready.length > 0) {
      await settled();
      if (parallel && !awake) {
        for (const batch of ready.splice(0)) {
          stepped(batch);
          batch.done();
        }
        continue;
      }
      const quietFrom = ready.findIndex(({ quiet }) => quiet), batches = ready.splice(0, quietFrom < 0 ? stride : Math.max(1, Math.min(stride, quietFrom))), from = now();
      if (batches.length === 0) continue;
      try {
        prime(batches.flatMap(({ parts }) => parts));
      } catch (error) {
        console.error(error);
      }
      await rest();
      const took = now() - from;
      if (took < WARM_UP.quickMs) stride = Math.min(stride * 2, WARM_UP.mostBatches);
      else if (took > WARM_UP.slowMs) stride = Math.max(1, stride >> 1);
      for (const batch of batches) {
        stepped(batch);
        batch.done();
      }
      if (batches.some(({ quiet }) => quiet)) await pause(WARM_UP.quietMs);
    }
    priming = false;
  };

  const pump = (): void => {
    let quietly = false;
    while (compiling < WARM_UP.atOnce) {
      const batch: Batch | undefined = queue.shift() ?? (quietly ? undefined : nextQuiet());
      if (!batch) return;
      quietly ||= batch.quiet;
      const batches = awake ? [batch] : [batch, ...queue.splice(0, parallel ? queue.length : WARM_UP.compileBatches - 1)];
      compiling++;
      let linked = 0;
      const progress = (share: number): void => {
        const count = Math.floor(batches.length * share);
        while (linked < count && linked < batches.length) {
          const next = batches[linked++];
          if (next) stepped(next);
        }
      };
      const parts = batches.flatMap((each) => each.parts), known = batch.quiet && parts.every(hasLinked);
      void (known ? Promise.resolve() : call(parts, parallel && !awake ? progress : undefined)).then(async () => {
        compiling--;
        progress(1);
        ready.push(...wanted(batches));
        if (awake || queue.length > 0) pump();
        await primeReady();
        pump();
      });
    }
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
    wake(): void {
      awake = true;
      pump();
    },
    catchUp(): void {
      if (held.size === 0) return;
      const seen = byMaterial([...working, ...waiting].filter((part) => held.has(part) && onStage(part)));
      const some = (which: (part: Drawn) => boolean): Drawn[] => seen.map((parts) => parts.filter(which)).filter((parts) => parts.length > 0).slice(0, WARM_UP.letInPerFrame).flat();
      const unasked = isPending(sightCall) ? [] : some((part) => !calls.has(part)), [first] = unasked;
      if (first) {
        void call(unasked).then(pump);
        sightCall = calls.get(first);
      }
      for (const part of some(mayEnter)) {
        waiting.delete(part);
        release(part);
      }
    },
  };
}
