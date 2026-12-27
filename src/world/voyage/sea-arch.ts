import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { fetchParcel } from '../../render/parcel.ts';
import type { KitNote } from '../mirage/kit.ts';
import { openPack, type Pack } from '../mirage/pack.ts';
import { freshSpot, type SeaBed } from './sea-bed.ts';
import { paced, type Pacer } from './sea-grid.ts';
import { grownFinish, type SkinPictures } from './sea-skin.ts';
import { standOn } from './sea-town.ts';
import type { Sea } from './sea-water.ts';

export const ARCH = {
  model: 'mirage/aqueduct/aqueduct.bin', piece: 'far',
  colour: 'voyage/sea/arch-colour.webp', bump: 'voyage/sea/arch-normal.webp',
  v: 262, scale: 1.46, sunk: 2.7, slide: 0.4, turn: 0.035,
} as const;

export async function loadStones(url: string = ARCH.model): Promise<Pack<KitNote>> {
  const [bytes] = await Promise.all([fetchParcel(url), MeshoptDecoder.ready]);
  return openPack<KitNote>(bytes, MeshoptDecoder);
}

export function* cutStones(pack: Pack<KitNote>, name: string = ARCH.piece): Generator<void, THREE.BufferGeometry[]> {
  const stones: THREE.BufferGeometry[] = [];
  for (const [i, piece] of pack.note.pieces.entries()) {
    if (piece.name !== name) continue;
    const { low, high, uvLow, uvHigh } = piece, packed = pack.part(`${i}p`);
    yield;
    const sheet = pack.part(`${i}t`), way = pack.part(`${i}n`), count = packed.length / 4, places = new Float32Array(count * 3), normals = new Float32Array(count * 3), flat = new Float32Array(count * 2), geometry = new THREE.BufferGeometry();
    for (let v = 0; v < count; v++) {
      for (let k = 0; k < 3; k++) {
        places[v * 3 + k] = (low[k] ?? 0) + (packed[v * 4 + k] ?? 0) / 65535 * ((high[k] ?? 0) - (low[k] ?? 0));
        normals[v * 3 + k] = (way[v * 4 + k] ?? 0) / 127;
      }
      for (let k = 0; k < 2; k++) flat[v * 2 + k] = (uvLow[k] ?? 0) + (sheet[v * 2 + k] ?? 0) / 65535 * ((uvHigh[k] ?? 0) - (uvLow[k] ?? 0));
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(places, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(flat, 2));
    yield;
    geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(pack.part(`${i}i`)), 1));
    stones.push(geometry);
    yield;
  }
  return stones;
}

export function archPlace(bed: SeaBed): THREE.Matrix4 {
  const { v, scale, sunk, slide, turn } = ARCH;
  return standOn(bed, v, bed.roadAt(v) + slide, Math.PI / 2 + turn, new THREE.Matrix4()).multiply(new THREE.Matrix4().makeScale(scale, scale, scale).setPosition(0, -sunk * scale, 0));
}

export function* buildArch(sea: Sea, bed: SeaBed, pictures: SkinPictures, pack: Pack<KitNote>, sheet: { readonly colour: THREE.Texture; readonly bump: THREE.Texture }, pacer: Pacer): Generator<void, THREE.Group> {
  const group = new THREE.Group(), stones = yield* paced(cutStones(pack), pacer), place = archPlace(bed), corner = new THREE.Vector3(), at = freshSpot();
  group.name = 'Drowned aqueduct';
  const stone = grownFinish(sea, pictures, {
    key: 'arch', mapped: true, vertexPars: 'attribute float aAbove; varying float vAbove;', vertex: 'vAbove = aAbove;', pars: 'varying float vAbove;',
    colour: `
  vec3 share = threeShares(skinFacing, 5.0);
  diffuseColor.rgb = sandedFoot(overgrown(diffuseColor.rgb * mix(0.7, 1.2, mottled(vVoyage / 23.0).r), vVoyage, share, 0.42), vVoyage, vAbove);`,
  }, { map: sheet.colour, normalMap: sheet.bump });
  for (const geometry of stones) for (const half of [1, -1]) {
    const shape = new THREE.BufferGeometry(), whole = place.clone().multiply(new THREE.Matrix4().makeScale(1, 1, half)), points = geometry.getAttribute('position'), above = new Float32Array(points.count);
    for (const name of ['position', 'normal', 'uv']) shape.setAttribute(name, geometry.getAttribute(name));
    shape.setIndex(geometry.getIndex());
    let near: number = ARCH.v;
    for (let i = 0; i < points.count; i++) {
      corner.fromBufferAttribute(points, i).applyMatrix4(whole);
      const spot = bed.beside(corner.x, corner.z, near);
      near = spot.v;
      above[i] = corner.y - bed.floor(spot.v, spot.across, at).y;
      if (i % 24 !== 0 || !pacer.due()) continue;
      yield;
      pacer.rest();
    }
    shape.setAttribute('aAbove', new THREE.BufferAttribute(above, 1));
    shape.computeBoundingSphere();
    const mesh = new THREE.Mesh(shape, stone);
    mesh.name = 'Arch over the road';
    mesh.applyMatrix4(whole);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
