import * as THREE from 'three';
import { WIDTH } from '../../../sim/mirage/course.ts';
import { FOLD, foldLift, foldPose } from '../../../sim/mirage/fold.ts';
import { BLOCKS } from '../../../sim/mirage/fold-blocks.ts';
import { ROAD } from '../road-material.ts';
import { surfaceMaps } from '../surfaces.ts';
import { finish } from './finish.ts';
import { DECK, buildFoldSurface } from './fold-deck.ts';
import { FOLD_LIGHT_LIT, FOLD_LIGHT_PARS } from './fold-light.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';
import { GROUND } from './ground.ts';
import type { LandmarkMaker } from './landmarks.ts';

const PAVING = {
  white: [0.63, 0.63, 0.56], ochre: [0.61, 0.39, 0.105],
  ceramic: [0.36, 0.28, 0.19], reflector: [2.2, 1.37, 0.67],
  shoulder: 0.62, lamp: 0.49, length: 1.6, band: 0.095,
  wet: 0.55, depth: -1, night: 0.86, polish: 0.07, tyre: 0.82, path: [0.18, 0.66],
} as const;

const { lineLateral, laneLateral, lineWidth, dash } = GROUND;
const { reflector, ceramic, white, ochre, shoulder, lamp, length, band, wet, night, polish, tyre, path } = PAVING;
const tarmac = new THREE.Color(ROAD.tint);
const VARYING = 'varying vec2 vDeck;';
const MARKS = `
float deckStripe(float d, float span, float aa) {
  return (1.0 - smoothstep(span - aa, span + aa, abs(d))) * min(span / aa, 1.0);
}
float deckRepeat(float d, float period) {
  return abs(fract(d / period + 0.5) - 0.5) * period;
}`;
const PAINT = `
vec2 softness = max(vec2(0.003), fwidth(vDeck) * 0.65);
float lateral = abs(vDeck.x), shoulder = ${n(WIDTH.wall)} - lateral;
float cycle = deckRepeat(vDeck.y - ${n(dash[0] / 2)}, ${n(dash[1])});
float dash = deckStripe(cycle, ${n(dash[0] / 2)}, softness.y);
float broken = deckStripe(lateral - ${n(laneLateral)}, ${n(lineWidth / 2)}, softness.x) * dash;
float solid = deckStripe(lateral - ${n(lineLateral)}, ${n(lineWidth / 2)}, softness.x);
float edging = deckStripe(shoulder - ${n(shoulder)}, ${n(lineWidth / 2)}, softness.x);
float strip = deckRepeat(vDeck.y, ${n(DECK.lightSpacing)});
float gloss = clamp(roughnessFactor * ${n(wet)}, 0.38, 0.54);
vec3 spans = abs(vec3(vDeck.y) - ${v(BLOCKS.crossings)});
float intersection = min(min(spans.x, spans.y), spans.z);
float crosswalk = deckStripe(intersection - 5.5, 1.2, softness.y) * deckStripe(deckRepeat(vDeck.x, 1.18), 0.31, softness.x);
float ink = max(crosswalk, max(broken, solid) * smoothstep(4.0, 4.3, intersection));
float wear = smoothstep(0.18, 0.52, gloss);
float trackOffset = abs(deckRepeat(vDeck.x, ${n(2 * laneLateral)}) - ${n(tyre)});
float wheelPath = (1.0 - smoothstep(${path.map(n).join(', ')}, trackOffset)) * (1.0 - smoothstep(0.3, 0.8, softness.x));
diffuseColor.rgb *= mix(${v([tarmac.r, tarmac.g, tarmac.b])}, vec3(${n(night)}), uTurn) * (1.0 - wheelPath * 0.19);
diffuseColor.rgb *= mix(0.54, 1.0, smoothstep(0.0, 0.72, shoulder));
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(white)}, ink * (0.91 - wear * 0.17));
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(ochre)}, edging * 0.92);
roughnessFactor = max(0.38, gloss - ${n(polish)} * wheelPath) + 0.075 * max(ink, edging);
totalEmissiveRadiance += diffuseColor.rgb * 0.16 * max(ink, edging);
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

export const buildFoldDeck: LandmarkMaker = ({ track, shared }) => {
  const group = new THREE.Group(), panels: ((progress: number) => void)[] = [];
  let last = Number.NaN;
  group.name = 'inverted-boulevard';
  for (const road of [true, false]) {
    const maps = surfaceMaps(road ? 'asphalt' : 'concrete', 1 / DECK.tile);
    const material = new THREE.MeshStandardMaterial({
      ...maps, envMapIntensity: road ? ROAD.environmentIntensity : 1,
      polygonOffset: road, polygonOffsetFactor: PAVING.depth, polygonOffsetUnits: PAVING.depth,
    });
    const name = road ? 'fold-deck' : 'fold-barrier';
    finish(material, shared, name, {
      vertex: { declare: VARYING, body: 'vDeck = uv;' },
      declare: `${VARYING}\n${MARKS}\n${FOLD_LIGHT_PARS}`,
      fragment: road ? PAINT : RAIL, lit: FOLD_LIGHT_LIT,
    });
    material.addEventListener('dispose', () => Object.values(maps).forEach((texture) => texture.dispose()));
    const { geometry, update } = buildFoldSurface(track, road);
    panels.push(update);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.receiveShadow = mesh.castShadow = true;
    group.add(mesh);
  }
  return {
    group,
    update({ station }) {
      group.visible = station > FOLD.sweep[0] && station < FOLD.sink[1];
      if (!group.visible) return;
      group.position.y = foldLift(station);
      const pose = foldPose(station);
      if (last === pose) return;
      last = pose;
      for (const update of panels) update(station);
    },
  };
};
