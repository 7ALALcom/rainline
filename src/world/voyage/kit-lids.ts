import * as THREE from 'three';
import { CRAFT_KIND } from '../craft-coat.ts';
import { HOW_OPEN } from '../craft-lids.ts';
import { CRAFT_NODES, MATRIX } from '../craft-pose.ts';
import type { LidPlan, Place } from './kit-plan.ts';
import { put, radians } from './kit-rig.ts';
import { cornersIn, face, handBack, RECORD, vertex, viewOf, type Slab } from './kit-slab.ts';
import type { Pacer } from './sea-grid.ts';

export const LID_LOOK = { clear: 0.002, thick: 0.011, faces: 0.25, plate: 0.0005, inside: [0.055, 0.62], seat: 0.004, least: 1e-7, rim: 0.7, soft: 1e-4, scans: 768 } as const;

export interface Panel {
  readonly finish: 'paint' | 'accent';
  readonly shape: THREE.BufferGeometry;
}

export type Loop = readonly number[];
export type Skins = readonly { readonly finish: Panel['finish']; readonly faces: ReadonlyMap<number, Loop> }[];
export type LidCuts = readonly { readonly finish: Panel['finish']; readonly loops: readonly Loop[] }[];

const { wide, way, rest, note, shade } = RECORD, SIZES = [['position', 3], ['normal', 3], ['aRest', 3], ['aCraft', 4], ['_ao', 1], ['uv', 2]] as const;
const slotsOf = ({ from }: LidPlan): readonly number[] => from.map((name) => CRAFT_NODES.findIndex((node) => node.name === name));

const taken = new Float64Array(wide * 3);

function facesUp(): boolean {
  const at = (corner: number, k: number): number => taken[corner * wide + k] ?? 0;
  const area = (at(1, 2) - at(0, 2)) * (at(2, 0) - at(0, 0)) - (at(1, 0) - at(0, 0)) * (at(2, 2) - at(0, 2));
  return area >= LID_LOOK.least && (at(0, way + 1) + at(1, way + 1) + at(2, way + 1)) / 3 >= LID_LOOK.faces;
}

export function* skinsOf(panels: readonly Panel[], plans: readonly LidPlan[], pacer: Pacer): Generator<void, Skins> {
  const made: { finish: Panel['finish']; faces: Map<number, number[]> }[] = [], wanted = [...new Set(plans.flatMap(slotsOf))];
  for (const { finish, shape } of panels) {
    const views = SIZES.map(([name, size]) => ({ ...viewOf(shape.getAttribute(name)), size })), bone = viewOf(shape.getAttribute('skinIndex')), index: ArrayLike<number> = shape.getIndex()?.array ?? [], faces = new Map(wanted.map((slot): [number, number[]] => [slot, []]));
    for (let i = 0; i < index.length; i += 3) {
      if (i % LID_LOOK.scans === 0 && pacer.due()) yield* handBack(pacer);
      const into = faces.get(bone.list[(index[i] ?? 0) * bone.stride + bone.first] ?? -1);
      if (!into) continue;
      let at = 0;
      for (let k = 0; k < 3; k++) for (const { list, stride, first, span, size } of views) for (let n = 0; n < size; n++) taken[at++] = (list[(index[i + k] ?? 0) * stride + first + n] ?? 0) / span;
      if (facesUp()) for (const value of taken) into.push(value);
    }
    made.push({ finish, faces });
  }
  return made;
}

interface Edge {
  readonly x: number;
  readonly z: number;
  readonly along: number;
  readonly up: number;
}

export function edgesOf(outline: readonly Place[]): readonly Edge[] {
  const next = (i: number): Place => outline[(i + 1) % outline.length] ?? [0, 0], turn = outline.reduce((sum, [x, z], i) => sum + x * next(i)[1] - next(i)[0] * z, 0) > 0 ? 1 : -1;
  return outline.map(([x, z], i) => ({ x, z, along: (next(i)[0] - x) * turn, up: (next(i)[1] - z) * turn }));
}

export function clipped(corners: Loop, edges: readonly Edge[]): Loop {
  let held = corners;
  for (const { x, z, along, up } of edges) {
    const now = held, next: number[] = [], inside = (at: number): number => along * ((now[at + 2] ?? 0) - z) - up * ((now[at] ?? 0) - x);
    for (let p = 0; p < now.length; p += wide) {
      const q = (p + wide) % now.length, here = inside(p), there = inside(q);
      if (here >= 0) for (let k = 0; k < wide; k++) next.push(now[p + k] ?? 0);
      if (here >= 0 === there >= 0) continue;
      const share = here / (here - there);
      for (let k = 0; k < wide; k++) next.push((now[p + k] ?? 0) + ((now[q + k] ?? 0) - (now[p + k] ?? 0)) * share);
    }
    held = next;
  }
  return held;
}

export function* cutLid(skins: Skins, plan: LidPlan, pacer: Pacer): Generator<void, LidCuts> {
  const edges = edgesOf(plan.outline), made: { finish: Panel['finish']; loops: Loop[] }[] = [], slots = slotsOf(plan), [left, right, back, front] = [0, 1].flatMap((k) => [Math.min(...plan.outline.map((place) => place[k] ?? 0)), Math.max(...plan.outline.map((place) => place[k] ?? 0))]) as [number, number, number, number];
  for (const { finish, faces } of skins) {
    const loops: Loop[] = [];
    for (const slot of slots) {
      const all = faces.get(slot) ?? [], beside = (at: number, least: number, most: number): boolean => {
        const a = all[at] ?? 0, b = all[at + wide] ?? 0, c = all[at + wide * 2] ?? 0;
        return Math.max(a, b, c) < least || Math.min(a, b, c) > most;
      };
      for (let i = 0; i < all.length; i += wide * 3) {
        if (beside(i, left, right) || beside(i + 2, back, front)) continue;
        if (pacer.due()) yield* handBack(pacer);
        const loop = clipped(all.slice(i, i + wide * 3), edges);
        if (cornersIn(loop) > 2) loops.push(loop);
      }
    }
    made.push({ finish, loops });
  }
  return made;
}

type Note = readonly [number, number, number, number];

const DARK: Note = [LID_LOOK.inside[0], LID_LOOK.inside[1], 0, CRAFT_KIND.plain + CRAFT_KIND.lid], HOLE: Note = [0, 0, 0, CRAFT_KIND.hole + CRAFT_KIND.lid];
const record = new Float64Array(wide);

function hold(loop: Loop, at: number, hand: 1 | -1, lift: number, mark: Note | null): void {
  for (let k = 0; k < wide; k++) record[k] = (loop[at + k] ?? 0) * (k % 3 === 0 && k < note ? hand : 1);
  record[1] = (loop[at + 1] ?? 0) + lift;
  if (mark) record.set(mark, note);
  else record[note + 3] = Math.round(record[note + 3] ?? 0) % CRAFT_KIND.lid + CRAFT_KIND.lid;
}

function sheet(loops: readonly Loop[], slot: number, hand: 1 | -1, lift: number, mark: Note | null, turned: boolean, into: Slab): void {
  for (const loop of loops) {
    const first = into.count, last = cornersIn(loop) - 1;
    for (let at = 0; at < loop.length; at += wide) {
      hold(loop, at, hand, lift, mark);
      if (turned) {
        for (let k = way; k < rest; k++) record[k] = -(record[k] ?? 0);
        record[shade] = 1;
      }
      vertex(into, slot, record);
    }
    for (let k = 1; k < last; k++) face(into, first, first + k, first + k + 1, hand > 0 === turned);
  }
}

function rim(loops: readonly Loop[], outline: readonly Place[], slot: number, hand: 1 | -1, into: Slab): void {
  const { clear, thick, soft } = LID_LOOK, middle = [0, 1].map((k) => outline.reduce((sum, place) => sum + (place[k] ?? 0) / outline.length, 0));
  for (const [i, [ax, az]] of outline.entries()) {
    const [bx, bz] = outline[(i + 1) % outline.length] ?? [ax, az], span = Math.hypot(bx - ax, bz - az), nx = (bz - az) / span, nz = -(bx - ax) / span, out = (ax - (middle[0] ?? 0)) * nx + (az - (middle[1] ?? 0)) * nz > 0 ? 1 : -1;
    const lay = (loop: Loop, at: number, down: number): number => {
      hold(loop, at, hand, clear - down, DARK);
      record.set([nx * out * hand, 0, nz * out], way);
      record[shade] = LID_LOOK.rim;
      record.fill(0, RECORD.thread);
      return vertex(into, slot, record);
    };
    for (const loop of loops) for (let p = 0; p < loop.length; p += wide) {
      const q = (p + wide) % loop.length, x = loop[p] ?? 0, z = loop[p + 2] ?? 0, u = loop[q] ?? 0, w = loop[q + 2] ?? 0;
      if (Math.abs((x - ax) * nx + (z - az) * nz) >= soft || Math.abs((u - ax) * nx + (w - az) * nz) >= soft) continue;
      const a = lay(loop, p, 0), b = lay(loop, q, 0), c = lay(loop, q, thick), d = lay(loop, p, thick), turned = ((w - z) * nx - (u - x) * nz) * out > 0 !== hand > 0;
      face(into, a, b, c, turned);
      face(into, a, c, d, turned);
    }
  }
}

const COPIES = { sheets: 3, rim: 4 } as const;

export function roomFor(cuts: LidCuts, finish: Panel['finish']): { readonly vertices: number; readonly corners: number } {
  const most = cuts.reduce((sum, cut) => sum + (cut.finish === finish ? cut.loops.reduce((all, loop) => all + cornersIn(loop), 0) : 0), 0);
  return { vertices: most * (COPIES.sheets + COPIES.rim), corners: most * (COPIES.sheets * 3 + 6) };
}

export function* layLid(cuts: LidCuts, { outline }: LidPlan, slot: number, hand: 1 | -1, into: Readonly<Record<Panel['finish'], Slab>>, pacer: Pacer): Generator<void, void> {
  const { clear, thick, plate } = LID_LOOK;
  for (const { finish, loops } of cuts) {
    sheet(loops, slot, hand, clear, null, false, into[finish]);
    sheet(loops, slot, hand, clear - thick, DARK, true, into[finish]);
    if (pacer.due()) yield* handBack(pacer);
    rim(loops, outline, slot, hand, into[finish]);
    sheet(loops, slot + 1, hand, plate, HOLE, false, into[finish]);
    if (pacer.due()) yield* handBack(pacer);
  }
}

export interface LidHinge {
  readonly at: THREE.Vector3;
  readonly axis: THREE.Vector3;
  readonly open: number;
}

export const lidHinge = ({ hinge: [a, b], open }: LidPlan, hand: 1 | -1): LidHinge => {
  const at = new THREE.Vector3(...a), axis = new THREE.Vector3(...b).sub(at).normalize();
  if (hand < 0) {
    at.x *= -1;
    axis.x *= -1;
  }
  return { at, axis, open: radians(open) * hand };
};

const m = new THREE.Matrix4(), back = new THREE.Matrix4();

export function poseLid({ at, axis, open }: LidHinge, share: number, into: Float32Array, slot: number): void {
  if (share < LID_LOOK.seat) {
    into.fill(0, slot * MATRIX, (slot + 2) * MATRIX);
    return;
  }
  m.makeRotationAxis(axis, open * share).premultiply(back.makeTranslation(at.x, at.y, at.z)).multiply(back.makeTranslation(-at.x, -at.y, -at.z));
  put(into, slot, m, false);
  put(into, slot + 1, m.identity(), false);
  into[(slot + 1) * MATRIX + HOW_OPEN] = Math.min(share, 1);
}
