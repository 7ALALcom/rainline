import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { KIND, outline, SLAB_SHAPE, SLAB_VERTEX, slabShape } from './slab-shape.ts';

const LANES = ['position', 'normal', 'aPick', 'aBand', 'aBend'] as const, BUILT_IN = 2, MATRIX = 4, MOST_ATTRIBUTES = 16;

test('a slab has twelve break points around it, in one turn', () => {
  const round = outline();
  assert.equal(round.length, 12);
  let turned = 0;
  round.forEach(({ u, v }, i) => {
    const next = round[(i + 1) % round.length];
    assert.ok(next);
    turned += Math.sign((u - 0.5) * (next.v - 0.5) - (v - 0.5) * (next.u - 0.5));
    assert.ok(Math.min(u, 1 - u, v, 1 - v) === 0, 'every point lies on the rim');
  });
  assert.equal(turned, 12);
});

test('the body hangs under the asphalt sheet, layer below layer', () => {
  const { rings, under } = SLAB_SHAPE;
  rings.forEach(({ y }, i) => assert.ok(i === 0 || y < (rings[i - 1]?.y ?? 0)));
  assert.ok(rings[0].y < 0.011 && under.y < rings[rings.length - 1 as 4].y && under.middle < under.y);
  assert.ok(rings[2].out > rings[1].out, 'the concrete stands out below the asphalt');
});

test('phones get fewer rings and no bars', () => {
  const [full, few] = [false, true].map((simple) => {
    const shape = slabShape(simple), bands = shape.getAttribute('aBand'), kinds = Array.from({ length: bands.count }, (_, i) => bands.getX(i));
    return { faces: (shape.getIndex()?.count ?? 0) / 3, bars: kinds.filter((kind) => kind === KIND.bar).length, levels: new Set(Array.from({ length: bands.count }, (_, i) => bands.getY(i)).filter((_, i) => (kinds[i] ?? 0) <= KIND.second)).size };
  });
  assert.ok(full && few);
  assert.ok(few.faces < full.faces * 0.5 && full.faces < 240, `${full.faces} ${few.faces}`);
  assert.deepEqual([full.levels, few.levels], [SLAB_SHAPE.rings.length, SLAB_SHAPE.simple.length]);
  assert.ok(few.bars === 0 && full.bars === SLAB_SHAPE.bars.count * SLAB_SHAPE.bars.sides * 3 && SLAB_SHAPE.bars.count > 3, `${full.bars} ${few.bars}`);
});

test('every face of the body looks outwards, near and on phones', () => {
  const middle = new THREE.Vector3(0, -0.1, 0), face = new THREE.Triangle(), way = new THREE.Vector3(), at = new THREE.Vector3();
  for (const simple of [false, true]) {
    const shape = slabShape(simple), places = shape.getAttribute('position'), index = shape.getIndex(), rings = simple ? SLAB_SHAPE.simple.length : SLAB_SHAPE.rings.length;
    assert.ok(index);
    let seen = 0;
    for (let i = 0; i < index.count; i += 3) {
      face.a.fromBufferAttribute(places, index.getX(i));
      face.b.fromBufferAttribute(places, index.getX(i + 1));
      face.c.fromBufferAttribute(places, index.getX(i + 2));
      if (face.getArea() < 1e-6) continue;
      seen++;
      assert.ok(face.getNormal(way).dot(face.getMidpoint(at).sub(middle)) > 0, `face ${i / 3}`);
    }
    assert.equal(seen, outline().length * (rings * 2 + 1), 'a wall of two faces below every ring and a fan at the bottom');
  }
});

test('every corner has a way to look, and the slab fits the attributes every browser has', () => {
  const shape = slabShape(false), ways = shape.getAttribute('normal');
  for (let i = 0; i < ways.count; i++) assert.ok(Math.abs(Math.hypot(ways.getX(i), ways.getY(i), ways.getZ(i)) - 1) < 1e-3, String(i));
  assert.deepEqual(Object.keys(shape.attributes).sort(), [...LANES].sort());
  const declared = SLAB_VERTEX.declare.match(/attribute /g)?.length ?? 0;
  assert.ok(declared > 5 && declared + BUILT_IN + MATRIX <= MOST_ATTRIBUTES, String(declared));
});

test('the vertex text holds floats only, and a bar is never thinner than a pixel', () => {
  for (const text of [SLAB_VERTEX.declare, SLAB_VERTEX.body]) {
    assert.deepEqual(text.replace(/projectionMatrix\[1\]\[1\]/g, '').match(/(?<![\w.])\d+(?![\w.\]])/g), null, text);
    assert.equal(text.split('(').length, text.split(')').length);
  }
  assert.ok(SLAB_SHAPE.bars.pixels * 2 >= 1 && SLAB_SHAPE.bars.gone[0] < SLAB_SHAPE.bars.gone[1]);
  assert.ok(SLAB_VERTEX.body.includes(`slabThick = max(${SLAB_SHAPE.bars.radius}, ${SLAB_SHAPE.bars.pixels} * 2.0 * slabAway /`));
  assert.deepEqual(Object.values(KIND), [0, 1, 2, 3, 4], 'the shader tells the kinds apart by their order');
});
