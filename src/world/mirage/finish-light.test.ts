import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { standardLights } from './finish-light.ts';
import { createMirageUniforms, finish } from './finish.ts';

const { lights_physical_pars_fragment: physical, lights_fragment_end: end } = THREE.ShaderChunk;
const fallback = '#include <lights_physical_pars_fragment>', standard = standardLights(physical, end);

test('standard finishes compute each direct light angle once and keep both Fresnel colours', () => {
  assert.ok(standard !== fallback && standard.length < physical.length / 2);
  assert.equal(standard.match(/normalize\(/g)?.length, 1);
  assert.equal(standard.match(/dotNL = saturate/g)?.length, 1);
  assert.equal(standard.match(/dotVH = saturate/g)?.length, 1);
  assert.match(standard, /BRDF_GGX\( directLight.direction, geometryViewDir, geometryNormal, material, dotNL, dotVH \);/);
  assert.match(standard, /vec3 f0 = material.specularColorBlended;/);
  assert.match(standard, /F_Schlick\( f0, f90, dotVH \)/);
  assert.match(standard, /F_Schlick\( material.specularColor, material.specularF90, dotVH \)/);
  assert.doesNotMatch(standard, /LTC_|USE_IRIDESCENCE|USE_CLEARCOAT|USE_SHEEN/);
});

test('the two indirect contributions reuse only the dielectric scattering and preserve their operation order', () => {
  assert.equal(standard.match(/computeMultiscattering\( material.dfg, material.specularColor/g)?.length, 1);
  assert.equal(standard.match(/computeMultiscattering\( material.dfg, material.diffuseColor/g)?.length, 1);
  assert.match(standard, /singleScatteringDielectric = singleScattering;\s*multiScatteringDielectric = multiScattering;/);
  for (const expression of ['1.0 - singleScattering - multiScattering', 'singleScatteringDielectric + multiScatteringDielectric', 'mix( singleScatteringDielectric, singleScatteringMetallic, material.metalness )', 'multiScattering * cosineWeightedIrradiance']) {
    assert.ok(physical.includes(expression) && standard.includes(expression));
  }
});

test('an unfamiliar lighting chunk or changed order of indirect calls keeps Three’s shader', () => {
  assert.equal(standardLights(physical.replaceAll('float dotNL = saturate( dot( normal, lightDir ) );', 'float dotNL = 0.0;'), end), fallback);
  assert.equal(standardLights(physical, end.replace('RE_IndirectDiffuse( irradiance,', 'RE_Other( irradiance,')), fallback);
});

test('only standard materials with the supported lighting features use shared calculations', () => {
  const material = finish(new THREE.MeshStandardMaterial(), createMirageUniforms(), 'probe', {});
  const source = (options: Partial<THREE.WebGLProgramParameters>): string => {
    const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, shaderType: material.type, numRectAreaLights: 0, defines: material.defines, ...options };
    Reflect.apply(material.onBeforeCompile, material, [shader, null]);
    return shader.fragmentShader;
  };
  assert.ok(source({}).includes(standard));
  for (const options of [{ shaderType: 'MeshPhysicalMaterial' }, { numRectAreaLights: 1 }, { clearcoat: true }, { sheen: true }, { defines: { CUSTOM: 1 } }]) assert.ok(source(options).includes(fallback));
});
