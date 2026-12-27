import * as THREE from 'three';
import { between, seededRandom } from '../random.ts';
import { RIM_DECLARE, ROAD_PLATES } from './road-plates.ts';
import { glslNumber as n } from './glsl.ts';

export interface Ring {
  readonly y: number;
  readonly other: number;
  readonly out: number;
}

export const SLAB_SHAPE = {
  mean: 0.92,
  edge: 0.01,
  own: [37, 53],
  rings: [{ y: 0.008, other: 0, out: 0 }, { y: -0.05, other: 0, out: -0.02 }, { y: -0.057, other: 0.35, out: 0.09 }, { y: -0.15, other: 0.7, out: 0.03 }, { y: -0.225, other: 1, out: -0.1 }],
  simple: [0, 2, 4],
  under: { y: -0.25, inside: 0.52, lump: 0.24, middle: -0.3 },
  bars: { seed: 881, count: 5, y: [-0.17, -0.1], at: [0.18, 0.82], inside: 0.3, bend: [0.05, 0.12], knee: { aside: 0.25, drop: 0.2 }, out: [0.12, 0.34], aside: [-0.09, 0.09], drop: [-0.12, 0.05], sides: 3, radius: 0.009, pixels: 0.55, gone: [55, 95], flat: 0.5, least: 0.001 },
  sink: { metres: 0.03, until: 0.08 },
} as const;

export const KIND = { corner: 0, first: 1, second: 2, inner: 3, bar: 4 } as const;
const CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]] as const;
type Side = 0 | 1 | 2 | 3;

const sideOf = (at: number): Side => at % CORNERS.length as Side;
const pickOf = (which: number): readonly number[] => CORNERS.map((_, at) => (at === which ? 1 : 0));

interface Shape {
  readonly places: number[];
  readonly picks: number[];
  readonly bands: number[];
  readonly bends: number[];
  readonly index: number[];
}

interface Spot {
  readonly u: number;
  readonly v: number;
  readonly pick: number;
  readonly kind: number;
}

interface Band {
  readonly y: number;
  readonly other?: number;
  readonly lump?: number;
  readonly out?: number;
}

export function outline(): Spot[] {
  return CORNERS.flatMap(([u, v], side): Spot[] => {
    const [nextU, nextV] = CORNERS[sideOf(side + 1)], along = (share: number, kind: number): Spot => ({ u: u + (nextU - u) * share, v: v + (nextV - v) * share, pick: side, kind });
    return [{ u, v, pick: side, kind: KIND.corner }, along(ROAD_PLATES.knots[0], KIND.first), along(ROAD_PLATES.knots[1], KIND.second)];
  });
}

export function slabShape(simple: boolean): THREE.BufferGeometry {
  const { mean, rings, under, bars, simple: few } = SLAB_SHAPE, shape: Shape = { places: [], picks: [], bands: [], bends: [], index: [] }, round = outline(), shown = simple ? few.map((at) => rings[at]) : rings;
  const put = ({ u, v, pick, kind }: Spot, { y, other = 0, lump = 0, out = 0 }: Band, bend: readonly number[] = [0, 0, 0, 0]): number => {
    shape.places.push((u - 0.5) * mean, y, (0.5 - v) * mean);
    shape.picks.push(...pickOf(pick));
    shape.bands.push(kind, y, kind === KIND.inner ? lump : other, out);
    shape.bends.push(...bend);
    return shape.places.length / 3 - 1;
  };
  const laid = shown.map((ring) => round.map((spot) => put(spot, ring))), inner = round.map((spot) => put({ ...spot, u: 0.5 + (spot.u - 0.5) * under.inside, v: 0.5 + (spot.v - 0.5) * under.inside, kind: KIND.inner }, under)), middle = put({ u: 0.5, v: 0.5, pick: 0, kind: KIND.inner }, { y: under.middle });
  const all = [...laid, inner];
  all.slice(1).forEach((lower, i) => {
    const upper = all[i] ?? [];
    round.forEach((_, at) => {
      const next = (at + 1) % round.length, a = upper[at] ?? 0, b = upper[next] ?? 0, c = lower[at] ?? 0, d = lower[next] ?? 0;
      shape.index.push(a, c, b, b, c, d);
    });
  });
  inner.forEach((at, i) => shape.index.push(at, middle, inner[(i + 1) % inner.length] ?? 0));
  if (!simple) {
    const random = seededRandom(bars.seed);
    for (let bar = 0; bar < bars.count; bar++) {
      const side = sideOf(bar), [u, v] = CORNERS[side], [nextU, nextV] = CORNERS[sideOf(side + 1)], share = between(random, ...bars.at), spot: Spot = { u: u + (nextU - u) * share, v: v + (nextV - v) * share, pick: side, kind: KIND.bar }, y = between(random, ...bars.y), aside = between(random, ...bars.aside), drop = between(random, ...bars.drop), knee = between(random, ...bars.bend), tip = between(random, ...bars.out);
      const joints = ([[-bars.inside, 0, 0], [knee, aside * bars.knee.aside, drop * bars.knee.drop], [knee + tip, aside, drop]] as const).map(([out, across, up]) => Array.from({ length: bars.sides }, (_, corner) => put(spot, { y: y + up }, [out, across, up, corner / bars.sides * Math.PI * 2])));
      joints.slice(1).forEach((far, i) => {
        const near = joints[i] ?? [];
        for (let corner = 0; corner < bars.sides; corner++) {
          const next = (corner + 1) % bars.sides, a = near[corner] ?? 0, b = near[next] ?? 0, c = far[corner] ?? 0, d = far[next] ?? 0;
          shape.index.push(a, c, b, b, c, d);
        }
      });
    }
  }
  const geometry = new THREE.BufferGeometry(), add = (name: string, values: number[], size: number): void => { geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(values), size)); };
  add('position', shape.places, 3);
  add('aPick', shape.picks, 4);
  add('aBand', shape.bands, 4);
  add('aBend', shape.bends, 4);
  geometry.setIndex(shape.index);
  geometry.computeVertexNormals();
  const ways = geometry.getAttribute('normal'), way = new THREE.Vector3();
  for (let i = 0; i < ways.count; i++) if (way.fromBufferAttribute(ways, i).lengthSq() < bars.flat) ways.setXYZ(i, 0, 1, 0);
  return geometry;
}

const { mean, edge, bars, own } = SLAB_SHAPE, past = (kind: number): string => n(kind + 0.5);
export const SLAB_VERTEX = {
  declare: `${RIM_DECLARE} attribute vec4 aPlace; attribute vec4 aPick; attribute vec4 aBand; attribute vec4 aBend; uniform float uTall; varying vec3 vSlab; varying vec2 vSlabOwn;`,
  body: `vec2 slabRect = vec2(position.x, -position.z) / ${n(mean)} + 0.5, slabIn = step(slabRect, vec2(${n(edge)})) - step(vec2(1.0 - ${n(edge)}), slabRect);
float slabFirst = dot(aRimA, aPick), slabSecond = dot(aRimB, aPick), slabRust = step(${past(KIND.inner)}, aBand.x);
vec2 slabOwn = aBand.x < ${past(KIND.corner)} ? vec2(dot(aRimU, aPick), dot(aRimV, aPick)) : vec2(aBand.x < ${past(KIND.first)} ? slabFirst : aBand.x < ${past(KIND.second)} ? slabSecond : 0.0);
vec2 slabOther = aBand.x < ${past(KIND.corner)} ? vec2(dot(aRimV.yzwx, aPick), dot(aRimU.zwxy, aPick)) : vec2(aBand.x < ${past(KIND.first)} ? dot(aRimB.yzwx, aPick) : aBand.x < ${past(KIND.second)} ? dot(aRimA.zwxy, aPick) : 0.0);
vec2 slabAt = slabRect * aPlace.zw + (mix(slabOwn, slabOther, aBand.z) - aBand.w) * slabIn * (1.0 - step(${past(KIND.second)}, aBand.x));
float slabHigh = aBand.y + (slabFirst + slabSecond - ${n(ROAD_PLATES.side[0] + ROAD_PLATES.side[1])}) * aBand.z * step(${past(KIND.second)}, aBand.x) * (1.0 - slabRust);
#ifdef USE_INSTANCING
if (slabRust > 0.5) {
  float slabAway = max(-(modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).z, 0.0), slabThick = max(${n(bars.radius)}, ${n(bars.pixels)} * 2.0 * slabAway / max(projectionMatrix[1][1] * uTall, ${n(bars.least)})), slabKept = 1.0 - smoothstep(${n(bars.gone[0])}, ${n(bars.gone[1])}, slabAway);
  vec2 slabAlong = vec2(-slabIn.y, slabIn.x);
  slabAt += slabIn * ((slabFirst + slabSecond) * 0.5 - aBend.x * slabKept) + slabAlong * (aBend.y * slabKept + cos(aBend.w) * slabThick * slabKept);
  slabHigh = aBand.y + sin(aBend.w) * slabThick * slabKept;
}
#endif
transformed = vec3(slabAt.x / aPlace.z - 0.5, slabHigh, 0.5 - slabAt.y / aPlace.w);
vSlab = vec3(slabAt.x + aPlace.x, slabHigh, slabAt.y + aPlace.y);
vSlabOwn = vec2(slabRust, fract(aRimU.x * ${n(own[0])} + aRimA.y * ${n(own[1])}));
#ifdef USE_INSTANCING
vMirage = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#endif`,
} as const;
