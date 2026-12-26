import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { createMirageUniforms, SUN_PATCH } from './finish.ts';
import { DUSK } from './sky.ts';
import { buildTunnel, TUNNEL, vaultLean, vaultPoint } from './tunnel.ts';

const pen: ProxyHandler<object> = { get: () => () => new Proxy({}, pen), set: () => true }, sheet = (): object => ({ getContext: () => new Proxy({}, pen), addEventListener: () => undefined, removeEventListener: () => undefined });

test('a lamp on the vault lies flat against the panel behind it', () => {
  for (let angle = 0.2; angle < Math.PI - 0.2; angle += 0.1) {
    const at = vaultPoint(angle), near = vaultPoint(angle + 0.001), lean = vaultLean(at.lateral, at.y);
    const along = [near.lateral - at.lateral, near.y - at.y] as const, inward = [-Math.sin(lean), Math.cos(lean)] as const;
    assert.ok(Math.abs(along[0] * inward[0] + along[1] * inward[1]) / Math.hypot(...along) < 0.002, String(angle));
  }
  assert.equal(vaultLean(TUNNEL.wall, TUNNEL.bandTop), Math.PI / 2);
});

test('the low sun lights nothing in the tunnel that lies in the shadow of its vault', () => {
  Object.assign(globalThis, { document: { createElement: sheet, createElementNS: sheet } });
  const open: string[] = [];
  let lit = 0;
  buildTunnel(buildTrack(MIRAGE_COAST), createMirageUniforms()).group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const materials: THREE.Material[] = Array.isArray(object.material) ? object.material : [object.material];
    if (!materials.some((material) => material instanceof THREE.MeshStandardMaterial && material.envMapIntensity > 0)) return;
    lit++;
    if (!object.receiveShadow) open.push(materials.map((material) => material.customProgramCacheKey()).join());
  });
  assert.ok(lit >= 7, `${lit}`);
  assert.deepEqual(open, []);
});

test('the sunlight on the road behind the exit fades before it reaches the edge of the arch\'s shadow', () => {
  const [x, y, z] = DUSK.sun, reach = (TUNNEL.bandTop + TUNNEL.rise) * Math.hypot(x, z) / y, [gone, full] = SUN_PATCH.fades;
  assert.ok(1 - smoothstep(full, gone, reach) < 0.02 && 1 - smoothstep(full, gone, reach / 2) > 0.5, `${reach}`);
  assert.ok(SUN_PATCH.gloss > 1 && SUN_PATCH.gloss < 2.5);
});
