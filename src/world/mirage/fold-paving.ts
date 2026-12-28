import * as THREE from 'three';
import { mod } from '../../../sim/math.ts';
import { STATION, WIDTH } from '../../../sim/mirage/course.ts';
import { FOLD, foldLift, foldPose } from '../../../sim/mirage/fold.ts';
import { BLOCKS } from '../../../sim/mirage/fold-blocks.ts';
import { CROSSING } from '../../../sim/mirage/fold-ride.ts';
import { ROAD, streakAsphalt } from '../road-material.ts';
import { surfaceMaps } from '../surfaces.ts';
import { finish } from './finish.ts';
import { DECK_ASPHALT, DECK_ASPHALT_PARS, DECK_SHINE } from './fold-asphalt.ts';
import { DECK, buildFoldSurface } from './fold-deck.ts';
import { createLampHeads, LAMPLIGHT_PARS, lampStreaks } from './fold-lamplight.ts';
import { FOLD_DECK_LIT, FOLD_LIGHT_LIT, FOLD_LIGHT_PARS, shadeByLoop } from './fold-light.ts';
import { FOLD_SLABS } from './fold-slabs.ts';
import { CLEAR_OF_MIRROR, WATER_LIES, WATER_PARS, WATER_SKY, waterShines, waterUniforms } from './fold-water.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';
import { GROUND } from './ground.ts';
import type { LandmarkMaker, LandmarkSite } from './landmarks.ts';

const PAVING = {
  white: [0.63, 0.63, 0.56], ochre: [0.61, 0.39, 0.105],
  ceramic: [0.36, 0.28, 0.19], reflector: [2.2, 1.37, 0.67],
  shoulder: 0.62, lamp: 0.49, length: 1.6, band: 0.095,
  wet: 0.55, depth: -1, glow: 0.085,
  joint: { distance: [0, 3.8], height: [0.06, 0.22], order: 0.05 },
  intersection: [4, 4.3],
} as const;

const { lineLateral, laneLateral, lineWidth, dash } = GROUND;
const { reflector, ceramic, white, ochre, shoulder, lamp, length, band, wet, glow, joint, intersection } = PAVING;

export function pavingPhase(lap: number): THREE.Vector4 {
  const start = lap + FOLD.from, end = lap + FOLD.lower - CROSSING.length;
  const paintAt = (at: number): number => mod(at - STATION.shoreFrom, dash[1]);
  const mapAt = (at: number): number => mod(at, ROAD.tileMetres) / ROAD.tileMetres;
  return new THREE.Vector4(paintAt(start), paintAt(end), mapAt(start), mapAt(end));
}

const VARYING = 'varying vec2 vDeck;';
const ROAD_PHASE = `${VARYING}\nuniform vec4 uPavingPhase;`;
const ROAD_VERTEX = `vDeck = uv;
float tileShift = mix(uPavingPhase.z, uPavingPhase.w, smoothstep(${n(CROSSING.arc)}, ${n(CROSSING.arc + CROSSING.roof)}, uv.y));
vMapUv.y += tileShift;
vNormalMapUv.y += tileShift;
vRoughnessMapUv.y += tileShift;`;
const MARKS = `
float deckStripe(float d, float span, float aa) {
  return (1.0 - smoothstep(span - aa, span + aa, abs(d))) * min(span / aa, 1.0);
}
float deckRepeat(float d, float period) {
  return abs(fract(d / period + 0.5) - 0.5) * period;
}`;
const PAINT = `${DECK_ASPHALT}
vec2 softness = max(vec2(0.003), fwidth(vDeck) * 0.65);
float lateral = abs(vDeck.x), shoulder = ${n(WIDTH.wall)} - lateral;
float dashAt = vDeck.y + mix(uPavingPhase.x, uPavingPhase.y, step(${n(BLOCKS.middle)}, vDeck.y));
float cycle = deckRepeat(dashAt - ${n(dash[0] / 2)}, ${n(dash[1])});
float dash = deckStripe(cycle, ${n(dash[0] / 2)}, softness.y);
float broken = deckStripe(lateral - ${n(laneLateral)}, ${n(lineWidth / 2)}, softness.x) * dash;
float solid = deckStripe(lateral - ${n(lineLateral)}, ${n(lineWidth / 2)}, softness.x);
float edging = deckStripe(shoulder - ${n(shoulder)}, ${n(lineWidth / 2)}, softness.x);
float strip = deckRepeat(vDeck.y, ${n(DECK.lightSpacing)});
float gloss = clamp(roughnessFactor * ${n(wet)}, 0.38, 0.54);
vec3 spans = abs(vec3(vDeck.y) - ${v(BLOCKS.crossings)});
float intersection = min(min(spans.x, spans.y), spans.z);
float crosswalk = deckStripe(intersection - 5.5, 1.2, softness.y) * deckStripe(deckRepeat(vDeck.x, 1.18), 0.31, softness.x);
float ink = max(crosswalk, max(broken, solid) * smoothstep(${intersection.map(n).join(', ')}, intersection));
float fromJoint = min(vDeck.y, ${n(CROSSING.length)} - vDeck.y);
float deckCover = max(smoothstep(${joint.distance.map(n).join(', ')}, fromJoint), smoothstep(${joint.height.map(n).join(', ')}, abs(vMirage.y)));
diffuseColor.a = cameraPosition.y < 0.0 ? 1.0 : max(deckCover, max(ink, edging));
float wear = smoothstep(0.18, 0.52, gloss);
diffuseColor.rgb *= mix(0.54, 1.0, smoothstep(0.0, 0.72, shoulder));
${WATER_LIES}
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(white)}, ink * (0.91 - wear * 0.17));
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(ochre)}, edging * 0.92);
roughnessFactor = mix(roughnessFactor, gloss, uTurn) + 0.075 * max(ink, edging);
${waterShines('max(ink, edging)')}
${lampStreaks('vDeck.y', 'deckShown')}
totalEmissiveRadiance += diffuseColor.rgb * ${n(glow)} * max(ink, edging);
totalEmissiveRadiance += ${v(reflector)} * 0.065 * exp(-0.31 * strip * strip - 1.8 * shoulder);
`;
const RAIL = `
vec2 softness = max(vec2(0.003), fwidth(vDeck) * 0.65);
float strip = deckRepeat(vDeck.y, ${n(DECK.lightSpacing)});
float rail = deckStripe(vDeck.x - ${n(lamp)}, ${n(band)}, softness.x);
float lamp = rail * deckStripe(strip, ${n(length / 2)}, softness.y);
float joint = deckStripe(strip - ${n(DECK.lightSpacing / 2)}, ${n(DECK.seam)}, softness.y);
float pool = exp(-0.7 * strip * strip - 8.0 * abs(vDeck.x - ${n(lamp)}));
diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.56 * joint), ${v(ceramic)}, rail);
totalEmissiveRadiance += ${v(reflector)} * (lamp + pool * 0.12);
roughnessFactor = max(0.38, roughnessFactor * 0.76);
`;

export function paveBeforeGrid(stage: LandmarkSite['stage'], surface: THREE.Object3D): () => void {
  let queued = false;
  return () => {
    if (queued) return;
    queued = true;
    void stage.settleIn(surface, 'grid');
  };
}

export const buildFoldDeck: LandmarkMaker = ({ track, shared, stage, rush }) => {
  const { reflection, renderer } = stage;
  const group = new THREE.Group(), panels: ((progress: number) => void)[] = [], { heads, place } = createLampHeads(track);
  const night = { ...waterUniforms(reflection, renderer.capabilities.getMaxAnisotropy()), uFoldLamps: { value: heads }, uPavingPhase: { value: pavingPhase(track.length) } };
  const pave = paveBeforeGrid(stage, group);
  let last = Number.NaN, lastLift = Number.NaN;
  group.name = 'inverted-boulevard';
  for (const road of [true, false]) {
    const maps = surfaceMaps(road ? 'asphalt' : 'sidewalk', 1 / (road ? ROAD.tileMetres : FOLD_SLABS.photo));
    const material = new THREE.MeshStandardMaterial({
      ...maps, color: road ? new THREE.Color(ROAD.tint) : new THREE.Color().setRGB(...FOLD_SLABS.tint.dry),
      polygonOffset: road, polygonOffsetFactor: PAVING.depth, polygonOffsetUnits: PAVING.depth,
    });
    const name = road ? 'fold-deck' : 'fold-barrier';
    const varying = road ? ROAD_PHASE : VARYING;
    finish(material, shared, name, {
      vertex: { declare: varying, body: road ? ROAD_VERTEX : 'vDeck = uv;' },
      declare: `${varying}\n${MARKS}\n${FOLD_LIGHT_PARS}${road ? `\n${DECK_ASPHALT_PARS}\n${WATER_PARS}\n${LAMPLIGHT_PARS}` : ''}`,
      ...(road ? { headlights: true, uniforms: night, fragment: PAINT, lit: `${FOLD_DECK_LIT}\n${DECK_SHINE}\n${WATER_SKY}` } : { cutout: CLEAR_OF_MIRROR, fragment: RAIL, lit: FOLD_LIGHT_LIT }),
    });
    if (road) {
      material.blending = THREE.CustomBlending;
      material.blendSrc = THREE.SrcAlphaFactor;
      material.blendSrcAlpha = THREE.OneFactor;
      material.blendDst = material.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
      streakAsphalt(material, rush);
      shadeByLoop(material);
    }
    material.addEventListener('dispose', () => Object.values(maps).forEach((texture) => texture.dispose()));
    const { geometry, update } = buildFoldSurface(track, road);
    panels.push(update);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    if (road) mesh.renderOrder = joint.order;
    mesh.receiveShadow = mesh.castShadow = true;
    group.add(mesh);
  }
  return {
    group,
    update({ station }) {
      group.visible = station > FOLD.sweep[0] && station < FOLD.sink[1];
      pave();
      if (!group.visible) return;
      const pose = foldPose(station), lift = foldLift(station), moved = last !== pose;
      group.position.y = lift;
      if (moved || lastLift !== lift) place(station);
      if (moved) for (const update of panels) update(station);
      last = pose;
      lastLift = lift;
    },
  };
};
