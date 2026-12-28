import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { createWays } from '../../../sim/mirage/sky-way.ts';
import { MOLTEN, opening, moltenLift } from '../../../sim/mirage/molten.ts';
import { freshFrame, halfOf } from '../../../sim/mirage/voyage-path.ts';
import { freshKit, VOYAGE } from '../../../sim/mirage/voyage.ts';
import { createVoyageWay } from '../../../sim/mirage/voyage-way.ts';
import { buildTrack } from '../../../sim/track.ts';
import { createVoyageField, FIELD, fieldHeight, fieldWidth, fieldSize, litVoyageCraft, readField, reflectedLamps } from './field-light.ts';
import { createVoyageUniforms, litByVoyage } from './voyage-light.ts';

const source = new Uint8Array(readFileSync(`public/${FIELD.file}`)).buffer;
const track = buildTrack(MIRAGE_COAST), { path } = createVoyageWay(track, createWays(track).sky);
const [width, height, depth] = fieldSize;
const { stride, pitch, rows, columns } = FIELD;

test('the bake covers both molten streams and contracts to shaft height at the exits', () => {
  for (const fork of [MOLTEN.lake, MOLTEN.iron]) {
    for (let v = fork.split; v <= fork.join; v++) {
      const x = opening(v, fork);
      assert.ok(fieldWidth(v) > x + 1.5);
      assert.ok(fieldHeight(v) > Math.abs(moltenLift(v, x, fork)) + 1.5);
    }
    assert.equal(fieldHeight(fork.join), FIELD.tall);
  }
});

test('phone and desktop share a single filterable volume with no mip bleed', () => {
  const texture = readField(source);
  assert.deepEqual([texture.image.width, texture.image.height, texture.image.depth], fieldSize);
  assert.equal(texture.format, THREE.RGBAFormat);
  assert.equal(texture.type, THREE.HalfFloatType);
  assert.equal(texture.generateMipmaps, false);
  assert.equal(texture.minFilter, THREE.LinearFilter);
  assert.equal(texture.magFilter, THREE.LinearFilter);
  assert.ok(texture.image.data);
  assert.equal(texture.image.data.buffer, source);
  assert.ok(texture.image.data.byteLength < 640 * 1024);
  assert.ok(Math.max(...fieldSize) <= 256);
  assert.throws(() => readField(source.slice(0, -1)));
  const corrupt = source.slice(0);
  new DataView(corrupt).setUint32(4, width + 1, true);
  assert.throws(() => readField(corrupt));
  texture.dispose();
});

const data = new Uint16Array(source, FIELD.header);
const channels = (x: number, y: number, z: number): number[] => {
  const index = ((z * height + y) * width + x) * 4;
  return Array.from(data.subarray(index, index + 4), THREE.DataUtils.fromHalfFloat);
};

test('all captures yield finite irradiance with duplicate boundary stations across pages', () => {
  assert.ok(data.every((value) => Number.isFinite(THREE.DataUtils.fromHalfFloat(value))));
  for (let x = 0; x < width; x++) for (let y = 0; y < rows; y++) {
    for (let z = 0; z < depth; z++) {
      const beam = channels(x, y, z), light = channels(x, y + rows, z), fill = channels(x, y + 2 * rows, z);
      assert.ok(Math.abs(Math.hypot(...beam.slice(0, 3)) - 1) < 0.001);
      assert.ok(Math.min(beam[3] ?? 0, ...fill) > 0);
      assert.ok(Math.min(...light) >= 0);
    }
    if (x + columns >= width) continue;
    for (let row = y; row < height; row += rows) assert.deepEqual(channels(x, row, stride), channels(x + columns, row, 0));
  }
});

test('sunlight reaches the reef from above while lava lights the hull from below', () => {
  const centre = (v: number, layer: number): THREE.Vector3 => {
    const step = v / pitch, x = Math.floor(step / stride) * columns + (columns - 1) / 2;
    return new THREE.Vector3().fromArray(channels(x, layer * rows + (rows - 1) / 2, step % stride));
  };
  assert.ok(centre(160, 0).y > 0.75);
  assert.ok(centre(1430, 0).y < -0.75);
  const core = centre(VOYAGE.centre, 2), ocean = centre(160, 2), daylight = centre(3770, 1);
  assert.ok(core.x > 0.3 && core.x > core.y && core.y > core.z);
  assert.ok(ocean.z > ocean.x && daylight.z > daylight.x);
  assert.ok(centre(1090, 1).z > centre(910, 1).z);
});

test('unpowered or out-of-range lamps leave no residual bounce', () => {
  const lights = createVoyageUniforms(), fill = new THREE.Vector3();
  lights.uGlowColour.value[0]?.set(15, 4, 1);
  lights.uGlowAt.value[0]?.set(1, 0, 0, 6);
  const red = reflectedLamps(lights, fill).x;
  assert.ok(red > 0 && red < FIELD.bounce.peak);
  lights.uCraft.value.x = 6;
  assert.ok(reflectedLamps(lights, fill).x < red);
  lights.uCraft.value.x = 7;
  assert.equal(reflectedLamps(lights, fill).length(), 0);
  lights.uCraft.value.x = 0;
  lights.uGlowColour.value[0]?.set(0, 0, 0);
  assert.equal(reflectedLamps(lights, fill).length(), 0);
});

function compile(material: THREE.MeshStandardMaterial) {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
  const uniforms: Record<string, THREE.IUniform<unknown>> = {}, shader = { uniforms, vertexShader, fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  return shader;
}

test('scene and vehicle fragments use the same probe volume with live path orientation and clean disposal', () => {
  const lights = createVoyageUniforms(), texture = readField(source), probes = createVoyageField(path, lights, texture);
  const hull = compile(litVoyageCraft(new THREE.MeshPhysicalMaterial()));
  const wall = compile(litByVoyage(new THREE.MeshStandardMaterial(), lights, { key: 'stone' }));
  assert.equal(hull.uniforms.tVoyageField, wall.uniforms.tVoyageField);
  assert.ok(hull.uniforms.tCaustics && !wall.uniforms.tCaustics);
  assert.ok(hull.fragmentShader.indexOf('causticNet(hullAt') > hull.fragmentShader.indexOf('irradiance = mix'));
  assert.ok(wall.fragmentShader.includes('glowLight(i, vVoyage'));
  for (const { fragmentShader } of [wall, hull]) {
    assert.match(fragmentShader, /cameraPosition - vViewPosition \* mat3\(viewMatrix\)/);
    assert.match(fragmentShader, /geometryNormal \* mat3\(viewMatrix\)/);
    assert.ok(fragmentShader.indexOf('irradiance = mix') > fragmentShader.indexOf('#include <lights_fragment_maps>'));
    assert.ok(fragmentShader.indexOf('irradiance = mix') < fragmentShader.indexOf('#include <lights_fragment_end>'));
  }
  for (const v of [140, 900, 1380, 2010, 2020, 2440, 3620, 4570]) {
    const frame = path.frame(v, halfOf(v), freshFrame());
    probes.update(v, freshKit());
    assert.equal(wall.uniforms.tVoyageField?.value, texture);
    const basis = hull.uniforms.uFieldBasis?.value;
    assert.ok(basis instanceof THREE.Matrix3);
    assert.deepEqual(basis.elements, [...frame.left, ...frame.up, ...frame.forward]);
  }
  const wash = hull.uniforms.uFieldWash?.value;
  assert.ok(wash instanceof THREE.Vector3 && wash.length() === 0);
  probes.update(2010, { ...freshKit(), head: 1 });
  assert.ok(wash.x > wash.y && wash.x > wash.z);
  probes.update(2600, { ...freshKit(), rockets: 0.5 });
  assert.equal(wash.length(), 0);
  probes.update(3300, { ...freshKit(), rockets: 1 });
  assert.ok(wash.z > wash.x && wash.z > wash.y);
  probes.hide();
  assert.equal(wall.uniforms.tVoyageField?.value, null);
  let releases = 0;
  texture.addEventListener('dispose', () => { releases++; });
  probes.update(3770, freshKit());
  assert.equal(wash.length(), 0);
  probes.dispose();
  assert.equal(hull.uniforms.tVoyageField?.value, null);
  assert.equal(releases, 1);
});
