import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createMirageUniforms, LAMPS } from './finish.ts';
import { enamelMaterial, glazedMaterial, SKIN } from './tunnel-skin.ts';
import { TUNNEL } from './tunnel.ts';

const luma = ([r, g, b]: readonly [number, number, number]): number => r * 0.2126 + g * 0.7152 + b * 0.0722;

const written = (material: THREE.MeshStandardMaterial): string => {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard, shader = { uniforms: {}, vertexShader, fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  return shader.fragmentShader;
};

test('the panels turn from a warm tiled wall into clean white enamel, much brighter than the road below', () => {
  const { enamel, glaze } = SKIN, old = [0, 1, 2].map((i) => ((glaze.pale[i] ?? 0) + (glaze.deep[i] ?? 0)) / 2);
  assert.ok(luma(enamel.band) > 0.8 && luma(enamel.vault) > 0.68 && Math.max(...enamel.band) - Math.min(...enamel.band) < 0.05, 'enamel is white');
  assert.ok((old[0] ?? 0) > (old[1] ?? 0) * 1.4 && (old[1] ?? 0) > (old[2] ?? 0) * 1.8, 'the glaze is a warm ochre');
  assert.ok(luma(LAMPS.white) * luma(enamel.band) > luma(LAMPS.road.white) * 0.12 * 5);
  assert.ok(enamel.runs > 0.8 && enamel.cloud < 0.15 && enamel.crown > 0.75 && luma(enamel.foot) < 0.6, 'dirt gathers at the foot and hardly anywhere else');
});

test('behind the turning panels there is a lit concrete vault, darker than the panels and never a black hole', () => {
  const lining = new THREE.Color(TUNNEL.lining), stone = luma([lining.r, lining.g, lining.b]);
  for (const light of [LAMPS.sodium, LAMPS.white]) {
    const dimmest = stone * (luma(light) * LAMPS.floor + luma(TUNNEL.liningGlow));
    assert.ok(dimmest > 0.1 && dimmest < luma(SKIN.enamel.vault) * luma(light) * LAMPS.floor * 1.4, `${dimmest}`);
  }
});

test('the light runs along a panel instead of stopping at its joint', () => {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard, shader = { uniforms: {}, vertexShader, fragmentShader }, material = enamelMaterial(createMirageUniforms(), 'panel-run', SKIN.enamel.band);
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  const run = shader.vertexShader.indexOf('vStation.x += position.z * length(instanceMatrix[2].xyz);');
  assert.ok(run > shader.vertexShader.indexOf('vStation = aStation;') && shader.vertexShader.includes('vStation = aStation;'));
});

test('the lamps light the road as they did, warm before the panels turn and white after', () => {
  const { sodium, white } = LAMPS.road;
  assert.ok(sodium[0] > sodium[1] * 2 && sodium[1] > sodium[2] * 3 && Math.max(...white) - Math.min(...white) < 0.2);
  assert.ok(luma(LAMPS.white) > 1.2 && LAMPS.sodium[0] > LAMPS.sodium[1] * 1.8);
});

test('a panel mirrors the lamps of its own half: sodium in the glaze until it turns, strips and bulkheads in the enamel after', () => {
  const shared = createMirageUniforms(), enamel = written(enamelMaterial(shared, 'panel-test', SKIN.enamel.band)), glaze = written(glazedMaterial(shared));
  assert.equal(enamel.match(/lampSeen\(glassAt/g)?.length, 3);
  assert.equal(glaze.match(/lampSeen\(glassAt/g)?.length, 2);
  assert.ok(enamel.includes(') * lampTurn()) * glassShare') && glaze.includes('* (1.0 - lampTurn()) * (1.0 - glazeLost)) * glassShare'));
  for (const text of [enamel, glaze]) assert.ok(text.includes('max(dot(way, way), 0.0001)') && text.includes('sqrt(max(1.0 - glassHigh * glassHigh, 0.0))'));
});
