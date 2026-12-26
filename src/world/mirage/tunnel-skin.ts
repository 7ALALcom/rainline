import * as THREE from 'three';
import { STATION } from '../../../sim/mirage/course.ts';
import { surfaceMaps } from '../surfaces.ts';
import { ROOM } from '../tunnel-room.ts';
import { finish, type FinishOptions, type MirageUniforms } from './finish.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';
import type { Triple } from './solid.ts';

export const SKIN = {
  mapMetres: 3.2,
  turnGlow: [0.9, 0.92, 0.88],
  mirror: { face: 0.05, power: 5, dull: { enamel: 0.05, glaze: 0.035 }, gain: { strips: 11, bulkheads: 7, sodium: 9 }, most: 1.7, room: { up: 0.4, down: 0.04, level: 0.2 } },
  enamel: {
    vault: [0.7, 0.72, 0.72], band: [0.84, 0.84, 0.81], rough: 0.4, relief: 0.1,
    runs: 0.86, cloud: 0.12, crown: 0.8, soot: [4.4, 8], foot: [0.6, 0.54, 0.45], damp: [0.6, 1.5],
    stripe: [2.44, 2.7], stripeColour: [0.78, 0.23, 0.045], stripeCover: 0.94,
    joint: { half: 0.022, dark: 0.62, shade: 0.12, soft: 0.14 }, bolt: { from: 0.38, half: 0.032, dark: 0.45, clear: [0.06, 0.4] },
  },
  glaze: {
    size: [0.15, 0.3], pale: [0.74, 0.53, 0.29], deep: [0.6, 0.35, 0.15], grout: [0.2, 0.17, 0.13], joint: [0.035, 0.018], near: [0.3, 0.8], lost: 0.985,
    cloud: 0.3, crown: 0.62, soot: [4.6, 8.2], foot: [0.5, 0.42, 0.34], damp: [0.6, 1.4], rough: 0.45, relief: 0.35, edge: { half: 0.03, dark: 0.55 },
  },
} as const;

type Lamp = 'strips' | 'bulkheads' | 'sodium';

const { enamel, glaze, mirror } = SKIN, { joint, bolt } = enamel;

const DECLARE = `varying vec2 vPlate; varying vec2 vPlateSize; varying vec4 vPlateWay;
float lampSeen(vec2 at, vec2 way, float along, float ahead, vec2 lamp, vec2 lens, float every, float dull){
  float far = max(dot(lamp - at, way) / max(dot(way, way), 0.0001), 0.0), soft = dull * far, wide = lens.x + soft, reach = lens.y + soft;
  vec2 miss = at + way * far - lamp;
  float off = (fract((along + ahead * far) / every) - 0.5) * every;
  return exp(-dot(miss, miss) / (wide * wide)) * mix(exp(-off * off / (reach * reach)), min(reach * 1.77 / every, 1.0), smoothstep(0.2, 0.45, reach / every)) * lens.x / wide;
}`;

const VERTEX = {
  declare: 'varying vec2 vPlate; varying vec2 vPlateSize; varying vec4 vPlateWay;',
  body: `vPlate = uv; vPlateSize = aPlace.zw; vPlateWay = vec4(0.0, 0.0, 1.0, aStation.x - ${n(STATION.tunnelFrom)});
#ifdef USE_INSTANCING
  float plateLong = max(length(instanceMatrix[2].xyz), 0.0001);
  vPlateWay = vec4(instanceMatrix[2].xyz / plateLong, aStation.x - ${n(STATION.tunnelFrom)} + position.z * plateLong);
#endif`,
};

const lampsSeen = (lamp: Lamp, dull: number, sides: readonly number[]): string => {
  const { at: [out, high], half, every, colour } = ROOM[lamp];
  return `${v(colour)} * ${n(mirror.gain[lamp])} * (${sides.map((side) => `lampSeen(glassAt, glassWay, vPlateWay.w, glassOn, vec2(glassSide * ${n(side * out)}, ${n(high)}), ${v(half)}, ${n(every)}, ${n(dull)})`).join(' + ')})`;
};

const mirrored = (lamps: string, room: string): string => `vec3 glassLook = normalize(vMirage - cameraPosition), glassFace = normalize(vMirageNormal), glassAhead = normalize(vPlateWay.xyz), glassAcross = vec3(glassAhead.z, 0.0, -glassAhead.x);
glassFace *= dot(glassFace, glassLook) > 0.0 ? -1.0 : 1.0;
vec3 glassBack = reflect(glassLook, glassFace);
float glassHigh = max(plateRise - ${n(ROOM.band)}, 0.0) / ${n(ROOM.rise)}, glassSide = dot(glassFace, glassAcross) > 0.0 ? -1.0 : 1.0, glassOn = dot(glassBack, glassAhead), glassShare = ${n(mirror.face)} + ${n(1 - mirror.face)} * pow(max(1.0 + dot(glassLook, glassFace), 0.0), ${n(mirror.power)});
vec2 glassAt = vec2(glassSide * ${n(ROOM.wall)} * sqrt(max(1.0 - glassHigh * glassHigh, 0.0)), plateRise), glassWay = vec2(dot(glassBack, glassAcross), glassBack.y);
totalEmissiveRadiance += min((${lamps}) * glassShare, vec3(${n(mirror.most)})) + ${room} * mix(${n(mirror.room.down)}, ${n(mirror.room.up)}, smoothstep(-${n(mirror.room.level)}, ${n(mirror.room.level)}, glassBack.y)) * (glassShare - ${n(mirror.face)});`;

const SURFACE = `float plateRise = vMirage.y - roadLift(vStation.x);
vec2 plateAt = vPlate * vPlateSize, plateEdge = min(plateAt, vPlateSize - plateAt);
float plateStep = max(length(fwidth(plateAt)), 0.002), plateNear = min(plateEdge.x, plateEdge.y), plateCloud = texture2D(map, vMapUv * 0.13 + 0.4).g;`;

const grime = ({ crown, soot, foot, damp }: typeof enamel | typeof glaze): string =>
  `diffuseColor.rgb *= mix(1.0, ${n(crown)}, smoothstep(${n(soot[0])}, ${n(soot[1])}, plateRise)) * mix(${v(foot)}, vec3(1.0), smoothstep(${n(damp[0])}, ${n(damp[1])}, plateRise + plateCloud * 0.5));`;

const ENAMEL = `${SURFACE}
float plateRun = texture2D(map, vec2(vMapUv.y * 1.7, vMapUv.x * 0.06)).g;
diffuseColor.rgb = uPlateTint * mix(1.0, ${n(enamel.runs)}, smoothstep(0.34, 0.62, plateRun)) * (1.0 + ${n(enamel.cloud)} * (plateCloud * 2.0 - 1.0));
${grime(enamel)}
float plateStripe = smoothstep(${n(enamel.stripe[0])} - plateStep, ${n(enamel.stripe[0])} + plateStep, plateRise) * (1.0 - smoothstep(${n(enamel.stripe[1])} - plateStep, ${n(enamel.stripe[1])} + plateStep, plateRise));
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(enamel.stripeColour)}, plateStripe * ${n(enamel.stripeCover)});
diffuseColor.rgb *= 1.0 - ${n(joint.dark)} * (1.0 - smoothstep(${n(joint.half)}, ${n(joint.half)} + plateStep, plateNear)) - ${n(joint.shade)} * (1.0 - smoothstep(0.0, ${n(joint.soft)}, plateNear));
diffuseColor.rgb *= 1.0 - ${n(bolt.dark)} * (1.0 - smoothstep(${bolt.clear.map(n).join(', ')}, plateStep)) * (1.0 - smoothstep(${n(bolt.half)}, ${n(bolt.half)} + plateStep, length(plateEdge - vec2(${n(bolt.from)}))));
${mirrored(`(${lampsSeen('strips', mirror.dull.enamel, [1, -1])} + ${lampsSeen('bulkheads', mirror.dull.enamel, [-1])}) * lampTurn()`, 'vec3(lampTurn())')}`;

const GLAZE = `${SURFACE}
vec2 glazeSoft = max(fwidth(plateAt), vec2(0.0005)) / ${v(glaze.size)}, glazeGrid = plateAt / ${v(glaze.size)};
float glazeRow = floor(glazeGrid.x), glazeNear = 1.0 - smoothstep(${glaze.near.map(n).join(', ')}, max(glazeSoft.x, glazeSoft.y));
glazeGrid.y += 0.5 * mod(glazeRow, 2.0);
vec2 glazeIn = abs(fract(glazeGrid) - 0.5), glazeLine = smoothstep(vec2(${n(0.5 - glaze.joint[0])}, ${n(0.5 - glaze.joint[1])}) - glazeSoft, vec2(${n(0.5 - glaze.joint[0])}, ${n(0.5 - glaze.joint[1])}) + glazeSoft, glazeIn);
float glazeSeed = fract(sin(dot(vec3(glazeRow, floor(glazeGrid.y), floor(vStation.y * 8.0) + floor(vPlateSize.x * 64.0)), vec3(12.9898, 78.233, 37.719))) * 43758.5453), glazeLost = step(${n(glaze.lost)}, glazeSeed) * glazeNear;
diffuseColor.rgb = mix(${v(glaze.deep)}, ${v(glaze.pale)}, mix(0.5, glazeSeed, glazeNear)) * (1.0 + ${n(glaze.cloud)} * (plateCloud * 2.0 - 1.0));
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(glaze.grout)}, max(max(glazeLine.x, glazeLine.y) * glazeNear, glazeLost));
${grime(glaze)}
diffuseColor.rgb *= 1.0 - ${n(glaze.edge.dark)} * (1.0 - smoothstep(${n(glaze.edge.half)}, ${n(glaze.edge.half)} + plateStep, plateNear));
${mirrored(`${lampsSeen('sodium', mirror.dull.glaze, [1, -1])} * (1.0 - lampTurn()) * (1.0 - glazeLost)`, `${v(ROOM.sodium.colour)} * (1.0 - lampTurn())`)}`;

const plated = (shared: MirageUniforms, key: string, rough: number, relief: number, options: FinishOptions): THREE.MeshStandardMaterial => {
  const material = new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1 / SKIN.mapMetres), roughness: rough, normalScale: new THREE.Vector2(relief, relief) });
  return finish(material, shared, key, { indoor: true, lamps: true, lengthwise: true, plates: true, turnGlow: SKIN.turnGlow, vertex: VERTEX, ...options });
};

export const enamelMaterial = (shared: MirageUniforms, key: string, tint: Triple): THREE.MeshStandardMaterial =>
  plated(shared, key, enamel.rough, enamel.relief, { family: 'cast', uniforms: { uPlateTint: { value: new THREE.Vector3(...tint) } }, declare: `${DECLARE}\nuniform vec3 uPlateTint;`, fragment: ENAMEL });

export const glazedMaterial = (shared: MirageUniforms): THREE.MeshStandardMaterial => plated(shared, 'panel-glazed', glaze.rough, glaze.relief, { declare: DECLARE, fragment: GLAZE });
