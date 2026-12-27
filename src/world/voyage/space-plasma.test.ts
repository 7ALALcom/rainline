import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { PLASMA, plasmaShake, shellSpot } from './space-plasma.ts';

const CRAFT = { nose: [0, 0.4, 3.55], tail: [0, 0.6, -3.34], tip: [4.42, 0.88, -0.86], belly: [0, -0.6, 0], fin: [1.5, 1.75, -1.5] } as const;

test('the hot gas flows round the whole craft', () => {
  const spot = new THREE.Vector3();
  for (const [name, [x, y, z]] of Object.entries(CRAFT)) {
    const turn = Math.atan2(y - PLASMA.shell.middle, x), wall = shellSpot(turn, z, spot);
    assert.ok(Math.hypot(wall.x, wall.y - PLASMA.shell.middle) > Math.hypot(x, y - PLASMA.shell.middle) * 0.98, `the ${name} sticks out of the gas`);
  }
});

test('the gas closes in front of the nose and opens behind the craft', () => {
  const wide = (z: number): number => shellSpot(0, z, new THREE.Vector3()).x;
  assert.ok(wide(PLASMA.shell.nose) < 0.1);
  for (let z = PLASMA.shell.nose; z > -14; z -= 0.5) assert.ok(wide(z - 0.5) >= wide(z) - 0.02, `it narrows at ${z}`);
});

test('the shake grows with the heat', () => {
  assert.equal(plasmaShake(0, 4100), 0);
  for (let v = 4000; v < 4440; v += 1) {
    const now = plasmaShake(1, v);
    assert.ok(now > 0.2 && now <= PLASMA.shake.most + 1e-9 && Math.abs(plasmaShake(1, v + 1) - now) < 0.05);
  }
});
