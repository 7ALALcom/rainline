import * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import { glslNumber as n } from '../mirage/glsl.ts';
import { COMMON_GLSL, GRAIN_GLSL, THROUGH_AIR, type EarthUniforms } from './earth-glsl.ts';
import { BORE, CAVE_LEAN, faceAt, freshFace, HEAT, LAKE, ledgeAt, lumps, ROOMS, roomWall, RUNS, type FaceState, type Ledge, type Room, type Run } from './earth-plan.ts';
import { FROST_GLSL } from './earth-frost.ts';
import { MANTLE_GLSL } from './earth-mantle.ts';
import { STRATA, STRATA_GLSL, type RockPictures } from './earth-strata.ts';
import { buildPipe, showPipe, type Skin } from './earth-tube.ts';
import { basisAt, freshBasis, mirrored, type RealmTools } from './realm.ts';
import { litByVoyage } from './voyage-light.ts';

export const CUT = {
  step: 0.55,
  around: 88,
  rings: 22,
  lighter: { step: 1, around: 56 },
  lumps: { scale: 0.42, along: 0.24, fine: 1.35, share: 0.3 },
  grooves: { count: 13, lead: 78, cut: 0.17, deep: 0.5, fine: 5, fineDeep: 0.26, shade: 0.45, worn: [0.2, 0.46] },
  dusk: { metres: 4.6, least: 0.07 },
  torn: 1.1,
  cracks: { thin: 0.86, wide: 0.3, soft: 0.2, heat: [0.62, 1.08], breath: 0.12, chamber: 0.24 },
} as const;

const PIPE_VERTEX = { pars: 'attribute vec3 aBore;\nvarying vec3 vBore;\nvarying vec2 vPipe;', main: 'vBore = aBore;\nvPipe = uv;' } as const;
const { grooves, dusk, cracks } = CUT;

const CRACK_GLSL = `vec3 crackGlow(float crack, float at){
  float heated = smoothstep(${n(HEAT.cracks[0])}, ${n(HEAT.cracks[1])}, at) * mix(1.0, ${n(cracks.chamber)}, smoothstep(${n(HEAT.chamber[0])}, ${n(HEAT.chamber[1])}, at)), edge = mix(${n(cracks.thin)}, ${n(cracks.wide)}, heated);
  return ember(smoothstep(edge, edge + ${n(cracks.soft)}, crack) * mix(${n(cracks.heat[0])}, ${n(cracks.heat[1])}, heated) * (1.0 + ${n(cracks.breath)} * sin(uVoyageTime * 1.7 + at * 0.31))) * smoothstep(0.0, 0.02, heated);
}`;

export type Ground = 'strata' | 'mantle';
const GROUND: Readonly<Record<Ground, string>> = { strata: STRATA_GLSL, mantle: MANTLE_GLSL };
const pipePars = (ground: Ground): string => `varying vec3 vBore;\nvarying vec2 vPipe;\nuniform float uCut;\n${COMMON_GLSL}\n${GROUND[ground]}\n${CRACK_GLSL}`;

const BORE_COLOUR = `vec2 place = vec2(vPipe.x * ${n(STRATA.around)}, vPipe.y);
float bed = bedAt(vec3(vBore.xy, vPipe.y));
vec2 mapped = vec2(place.x, bed), mappedX = dFdx(mapped), mappedY = dFdy(mapped);
float gone = uCut + (texture2D(tGrain, vec2(vPipe.x * 3.0, vPipe.y * 0.05)).g - 0.5) * ${n(CUT.torn)};
if (vPipe.y > gone) discard;
Stone stone = groundAt(mapped, mappedX, mappedY, bed, place.x, vPipe.y);
float spiral = (vPipe.x + vPipe.y / ${n(grooves.lead)}) * ${n(grooves.count * Math.PI * 2)}, kept = (1.0 - vBore.z) * smoothstep(${n(grooves.worn[0])}, ${n(grooves.worn[1])}, texture2D(tGrain, vec2(vPipe.x * 2.0, vPipe.y * 0.023)).r);
stone.tilt.x += (cos(spiral) * ${n(grooves.deep)} + cos(spiral * ${n(grooves.fine)} + sin(spiral) * 2.0) * ${n(grooves.fineDeep)}) * kept;
stone.colour *= 1.0 - ${n(grooves.shade)} * kept * (1.0 - smoothstep(-1.0, 0.2, sin(spiral)));
diffuseColor.rgb = stone.colour;`;

const DUSK = `gl_FragColor.rgb = totalEmissiveRadiance + (gl_FragColor.rgb - totalEmissiveRadiance) * mix(${n(dusk.least)}, 1.0, exp(-max(uMetres + ${n(BORE.reach)} - vPipe.y, 0.0) / ${n(dusk.metres)}));`;

const ROOM_COLOUR = `float bed = bedAt(vec3(vBore.xy, vPipe.y));
vec3 facing = inverseTransformDirection(normalize(vNormal), viewMatrix), most = abs(facing);
int first = most.y > max(most.x, most.z) ? 1 : most.x > most.z ? 0 : 2;
int second = first == 0 ? (most.y > most.z ? 1 : 2) : first == 1 ? (most.x > most.z ? 0 : 2) : (most.x > most.y ? 0 : 1);
vec2 onFirst = planeOf(first, vVoyage), onSecond = planeOf(second, vVoyage), firstX = dFdx(onFirst), firstY = dFdy(onFirst), secondX = dFdx(onSecond), secondY = dFdy(onSecond);
float beside = smoothstep(0.42, 0.62, most[second] / max(most[first] + most[second], 0.001) + 0.08);
Stone stone = groundAt(onFirst, firstX, firstY, bed, vBore.x + vBore.y, vPipe.y);
vec3 bent = tiltOf(first, stone.tilt);
if (beside > 0.0) {
  Stone other = groundAt(onSecond, secondX, secondY, bed, vBore.x + vBore.y, vPipe.y);
  bent = mix(bent, tiltOf(second, other.tilt), beside);
  stone = mixStones(stone, other, beside);
}
diffuseColor.rgb = stone.colour;`;

const ROOM_PARS = `${pipePars('strata')}
vec2 planeOf(int axis, vec3 at){ return axis == 0 ? at.zy : axis == 1 ? at.xz : at.xy; }
vec3 tiltOf(int axis, vec2 tilt){ return axis == 0 ? vec3(0.0, tilt.y, tilt.x) : axis == 1 ? vec3(tilt.x, 0.0, tilt.y) : vec3(tilt, 0.0); }`;

export type PipeKind = 'bore' | 'room' | 'shone';

export function pipeMaterial(uniforms: EarthUniforms, rocks: RockPictures, kind: PipeKind, lean = 1, ground: Ground = 'strata'): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0, fog: false });
  return litByVoyage(material, uniforms, {
    key: `earth-${kind}-${ground}`,
    uniforms: { ...uniforms, ...rocks, uLamps: uniforms.uRockLamps, uLean: { value: lean } },
    vertexPars: kind === 'shone' ? `${PIPE_VERTEX.pars}\nattribute vec3 aShine;\nvarying vec3 vShine;` : PIPE_VERTEX.pars,
    vertex: kind === 'shone' ? `${PIPE_VERTEX.main}\nvShine = aShine;` : PIPE_VERTEX.main,
    fragmentPars: kind === 'bore' ? pipePars(ground) : kind === 'shone' ? `varying vec3 vShine;\n${ROOM_PARS}` : ROOM_PARS,
    colour: kind === 'bore' ? BORE_COLOUR : kind === 'shone' ? `${ROOM_COLOUR}\n${FROST_GLSL.colour}` : ROOM_COLOUR,
    rough: 'roughnessFactor = stone.rough;\nmetalnessFactor = stone.metal;',
    normal: kind === 'bore' ? 'normal = normalize(surfaceFrame(-vViewPosition, normal, place) * vec3(stone.tilt, 1.0));' : 'normal = normalize(normal + (viewMatrix * vec4(bent, 0.0)).xyz);',
    glow: ground === 'mantle' ? 'totalEmissiveRadiance += stone.glow;' : kind === 'shone' ? FROST_GLSL.glow : 'totalEmissiveRadiance += crackGlow(stone.crack, vPipe.y);',
    last: kind === 'bore' ? `${DUSK}\n${THROUGH_AIR}` : THROUGH_AIR,
  });
}

const ledge: Ledge = { deep: 0, edge: 0 };

export function boreSkin(metres: number, angle: number, into: Skin): void {
  const { scale, along, fine, share } = CUT.lumps, c = Math.cos(angle) * BORE.wide, s = Math.sin(angle) * BORE.wide;
  const broad = lumps(c * scale + 40, s * scale + 40, metres * along), close = lumps(c * fine + 90, s * fine + 90, metres * fine * 0.5);
  ledgeAt(angle * BORE.wide, metres, BORE.wide * Math.PI * 2, 11, ledge);
  into.broken = Math.min(1, ledge.deep * 1.6);
  const spiral = (angle / (Math.PI * 2) + metres / grooves.lead) * grooves.count * Math.PI * 2;
  into.radius = BORE.wide + (broad + close * share) * BORE.uneven + Math.sin(spiral) * grooves.cut * (1 - into.broken) + ledge.deep * lerp(0.75, 1.1, close);
}

export const roomSkin = (room: Room) => (metres: number, angle: number, into: Skin): void => {
  into.broken = 1;
  into.radius = roomWall(room, metres, angle);
};

export interface FaceMesh {
  readonly mesh: THREE.Mesh;
  readonly state: FaceState;
  update(v: number): void;
}

const DISC = { rings: 44, around: 108, wide: BORE.wide + 2.2, bowl: 0.78, bite: 0.32, biteRadius: [0.28, 1.55], rough: 1.02, noise: 0.085, octave: 9, twist: 0.42, layers: 3, rest: { broad: [0.021, 1.1], fine: [0.09, 0.4] }, heat: { core: [0.98, 0.14], gain: 0.88 }, soot: 0.5, broken: { cells: 0.052, radial: 0.42 } } as const;

function discGeometry(): THREE.BufferGeometry {
  const { rings, around, wide } = DISC, places: number[] = [0, 0, 0], index: number[] = [];
  for (let ring = 1; ring <= rings; ring++) {
    const reach = wide * (ring / rings) ** 0.85;
    for (let i = 0; i < around; i++) places.push(Math.cos(i / around * Math.PI * 2) * reach, Math.sin(i / around * Math.PI * 2) * reach, 0);
  }
  for (let i = 0; i < around; i++) {
    const next = (i + 1) % around;
    index.push(0, 1 + next, 1 + i);
    for (let ring = 0; ring < rings - 1; ring++) {
      const a = 1 + ring * around + i, b = 1 + ring * around + next, c = a + around, d = b + around;
      index.push(a, b, c, b, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(places.map((_, i) => (i % 3 === 2 ? -1 : 0)), 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

const { heat } = DISC;

const ZOOM_GLSL = `uniform vec4 uFace;
uniform vec3 uStrike;
vec3 zoomStep(int i, out float weight){
  float phase = uFace.x / ${n(DISC.octave)}, at = float(i) - fract(phase), who = floor(phase) + float(i);
  weight = clamp((at + 1.0) / 1.2, 0.0, 1.0) * clamp((${n(DISC.layers - 1)} - at) / 1.2, 0.0, 1.0);
  return vec3(exp2(at), who * ${n(DISC.twist)} * 5.0 + phase * ${n(DISC.twist)}, who);
}
vec2 zoomPlace(vec2 at, vec3 stepped){
  float c = cos(stepped.y), s = sin(stepped.y);
  return mat2(c, s, -s, c) * at * stepped.x + vec2(stepped.z * 13.7, stepped.z * 7.9);
}`;

const FACE_VERTEX_PARS = `${GRAIN_GLSL}\n${ZOOM_GLSL}
varying vec3 vFace;
float dugAt(vec2 at){
  float sum = 0.0, whole = 0.0, weight;
  for (int i = 0; i < ${DISC.layers}; i++) {
    vec3 stepped = zoomStep(i, weight);
    sum += weight * textureLod(tGrain, zoomPlace(at, stepped) * ${n(DISC.noise)}, 1.0).b;
    whole += weight;
  }
  float far = length(at) / ${n(BORE.wide)}, bite = ${n(DISC.bowl)} * (1.0 - far * far) + (sum / max(whole, 0.01) - 0.4) * ${n(DISC.rough)};
  float still = (textureLod(tGrain, at * ${n(DISC.rest.broad[0])} + 0.3, 2.0).r - 0.4) * ${n(DISC.rest.broad[1])} + (textureLod(tGrain, at * ${n(DISC.rest.fine[0])}, 1.0).b - 0.4) * ${n(DISC.rest.fine[1])};
  float cut = smoothstep(${n(DISC.biteRadius[0])}, ${n(DISC.biteRadius[1])}, length(at - uStrike.xy));
  return mix(mix(uStrike.z - ${n(DISC.bite)}, bite - ${n(DISC.bowl)}, cut), still, uFace.w);
}`;

const FACE_VERTEX = `float dug = dugAt(position.xy), dugX = dugAt(position.xy + vec2(0.25, 0.0)), dugY = dugAt(position.xy + vec2(0.0, 0.25));
transformed.z += dug;
vFace = vec3(position.xy, dug);
vNormal = normalize(normalMatrix * vec3((dugX - dug) * 4.0, (dugY - dug) * 4.0, -1.0));`;

const FACE_COLOUR = `float bed = bedAt(vec3(vFace.xy, uFace.x + vFace.z)), whole = 0.0, weight;
Stone stone;
stone.colour = vec3(0.0); stone.glow = vec3(0.0); stone.tilt = vec2(0.0); stone.high = 0.0; stone.rough = 0.0; stone.metal = 0.0; stone.crack = 0.0;
for (int i = 0; i < ${DISC.layers}; i++) {
  vec3 stepped = zoomStep(i, weight);
  vec2 at = zoomPlace(vFace.xy, stepped);
  Stone found = groundAt(at, dFdx(at), dFdy(at), bed, vFace.x, uFace.x);
  float c = cos(stepped.y), s = sin(stepped.y), share = weight * (0.12 + found.high * found.high);
  stone.colour += found.colour * share;
  stone.glow += found.glow * share;
  stone.tilt += (found.tilt * mat2(c, s, -s, c)) * share;
  stone.high += found.high * share;
  stone.rough += found.rough * share;
  stone.metal += found.metal * share;
  stone.crack += found.crack * share;
  whole += share;
}
float even = 1.0 / max(whole, 0.0001), hold = mix(texture2D(tGrain, vFace.xy * ${n(DISC.broken.cells)} + 0.37).b, length(vFace.xy) / ${n(BORE.wide)}, ${n(DISC.broken.radial)});
if (uFace.y > 0.0 && hold < uFace.y * 1.15) discard;
stone.colour *= even; stone.glow *= even; stone.tilt *= even; stone.high *= even; stone.rough *= even; stone.metal *= even; stone.crack *= even;
if (uFace.w > 0.0) {
  vec2 still = vVoyage.xz;
  Stone rock = groundAt(still, dFdx(still), dFdy(still), bed, vFace.x + vFace.y, uFace.x);
  vec3 lean = vec3(rock.tilt.x, 0.0, rock.tilt.y);
  rock.tilt = vec2(dot(lean, uLeft), dot(lean, uUp));
  stone = mixStones(stone, rock, uFace.w);
}
float fromDrill = length(vFace.xy - uStrike.xy);
diffuseColor.rgb = stone.colour * mix(1.0, ${n(DISC.soot)}, (1.0 - smoothstep(1.5, 4.5, fromDrill)) * uFace.z);`;

const FACE_GLOW = `totalEmissiveRadiance += ember((1.0 - smoothstep(${n(heat.core[1])}, ${n(heat.core[0])}, fromDrill + (1.0 - stone.high) * 0.9 - 0.4)) * ${n(heat.gain)} * uFace.z);`;

export function faceMaterial(uniforms: EarthUniforms, rocks: RockPictures, { face, lean }: FaceTold, ground: Ground = 'strata'): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, fog: false });
  return litByVoyage(material, uniforms, {
    key: `earth-face-${ground}`,
    uniforms: { ...uniforms, ...rocks, uFace: face, uLamps: uniforms.uRockLamps, uLean: lean },
    vertexPars: FACE_VERTEX_PARS,
    vertex: FACE_VERTEX,
    fragmentPars: `varying vec3 vFace;\nuniform vec3 uLeft, uUp;\n${COMMON_GLSL}\n${GROUND[ground]}\n${CRACK_GLSL}\n${ZOOM_GLSL}`,
    colour: FACE_COLOUR,
    rough: 'roughnessFactor = stone.rough;\nmetalnessFactor = stone.metal;',
    normal: 'normal = normalize(surfaceFrame(-vViewPosition, normal, vFace.xy) * vec3(stone.tilt, 1.0));',
    glow: `${FACE_GLOW}\ntotalEmissiveRadiance += ${ground === 'mantle' ? 'stone.glow' : 'crackGlow(stone.crack, uFace.x)'};`,
    last: THROUGH_AIR,
  });
}

export interface FaceTold {
  readonly face: THREE.IUniform<THREE.Vector4>;
  readonly lean: THREE.IUniform<number>;
}

export function createFaces(tools: RealmTools, material: (told: FaceTold, run: Run) => THREE.Material, runs = RUNS): { readonly group: THREE.Group; readonly faces: readonly FaceMesh[] } {
  const geometry = discGeometry(), group = new THREE.Group(), basis = freshBasis(), place = new THREE.Matrix4();
  const faces = runs.map((run): FaceMesh => {
    const told: FaceTold = { face: { value: new THREE.Vector4() }, lean: { value: 1 } }, mesh = new THREE.Mesh(geometry, material(told, run)), state = freshFace(), restLean = run.from === ROOMS.crystals.to ? CAVE_LEAN : 1;
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    mesh.name = `Rock face ${run.from}`;
    group.add(mirrored(mesh));
    return {
      mesh, state,
      update(at) {
        faceAt(run, at, state);
        mesh.visible = state.shown && (run.from !== LAKE || at > LAKE);
        if (!mesh.visible) return;
        basisAt(tools.path, state.at, 'down', basis);
        mesh.matrix.copy(place.makeBasis(basis.left, basis.up, basis.forward).setPosition(basis.point));
        mesh.matrixWorldNeedsUpdate = true;
        told.face.value.set(state.at, state.open, state.drilling, state.rest);
        told.lean.value = lerp(1, restLean, state.rest);
      },
    };
  });
  group.name = 'Rock faces';
  return { group, faces };
}

export async function* buildBores(tools: RealmTools, uniforms: EarthUniforms, rocks: RockPictures): AsyncGenerator<void, THREE.Group> {
  const group = new THREE.Group(), { step, around } = tools.light ? CUT.lighter : CUT, bore = pipeMaterial(uniforms, rocks, 'bore'), room = pipeMaterial(uniforms, rocks, 'room');
  group.name = 'Bore';
  for (const { from, to } of RUNS.slice(0, 4)) {
    const parts = yield* buildPipe(tools.path, { half: 'down', from, to, step, around, rings: CUT.rings, skin: boreSkin });
    group.add(mirrored(showPipe(parts, bore, 'Bore wall')));
  }
  for (const hollow of [ROOMS.well, ROOMS.gallery]) {
    const parts = yield* buildPipe(tools.path, { half: 'down', from: hollow.from, to: hollow.to, step, around, rings: CUT.rings, skin: roomSkin(hollow) });
    group.add(mirrored(showPipe(parts, room, `${hollow.name} wall`)));
  }
  return group;
}

export async function* buildMantle(tools: RealmTools, uniforms: EarthUniforms, rocks: RockPictures): AsyncGenerator<void, THREE.Group> {
  const run = RUNS[RUNS.length - 1], { step, around } = tools.light ? CUT.lighter : CUT;
  if (!run) throw new Error('the mantle has no run');
  const parts = yield* buildPipe(tools.path, { half: 'down', from: run.from, to: run.to, step, around, rings: CUT.rings, skin: boreSkin });
  return mirrored(showPipe(parts, pipeMaterial(uniforms, rocks, 'bore', 1, 'mantle'), 'Mantle wall'));
}
