import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { coneOverRoad, LIGHT_CONE, lightConeMaterial } from './light-cone.ts';
import { BEAM_ROAD, blankBeam, ROAD_POOL } from './road-pool.ts';

test('the light cones of a car end softly above the road its lamps know, those of a street lamp keep their shape', () => {
  const cone = lightConeMaterial([1, 0.9, 0.8], 0.2), lamp = lightConeMaterial([1, 0.9, 0.8], 0.2, true), field = blankBeam(), frame = (): unknown => cone.uniforms['uBeamFrame']?.value;
  assert.equal(lamp.defines['USE_CONE_ROAD'], undefined);
  coneOverRoad(cone);
  const first = frame();
  assert.ok(cone.defines['USE_CONE_ROAD'] === 1 && first instanceof THREE.Vector4 && first.y === 0, 'without a road ahead nothing fades');
  coneOverRoad(cone, field);
  assert.ok(frame() === field.uBeamFrame.value && cone.uniforms['uBeamCar'] === field.uBeamCar && cone.uniforms['uBeamRoad'] === field.uBeamRoad);
  coneOverRoad(cone, undefined);
  assert.ok(frame() !== field.uBeamFrame.value);
  const { fragmentShader } = cone, [from, full] = LIGHT_CONE.clears;
  assert.ok(fragmentShader.includes(`if (uBeamFrame.y > 0.0) clears = smoothstep(${from}, ${full}, aboveRoad(fromCar(vConeAt)));`) && fragmentShader.indexOf(BEAM_ROAD) < fragmentShader.indexOf('void main'));
  assert.ok(from > 0 && full > ROAD_POOL.contact[0] * 3, 'the fade is wider than the lamps can misjudge the road');
});
