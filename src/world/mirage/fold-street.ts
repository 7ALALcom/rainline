import * as THREE from 'three';
import { lerp, smoothstep } from '../../../sim/math.ts';
import { FOLD } from '../../../sim/mirage/fold.ts';
import { BLOCKS, foldLamps } from '../../../sim/mirage/fold-blocks.ts';
import { foldAt, foldLength } from '../../../sim/mirage/fold-ride.ts';
import type { Track } from '../../../sim/track.ts';
import { ROAD } from '../road-material.ts';
import { surfaceMaps, tiledTexture } from '../surfaces.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { SIDE_ASPHALT, SIDE_ASPHALT_PARS, townSky } from './fold-asphalt.ts';
import { FOLD_LAWN_LAID, FOLD_LAWN_PARS } from './fold-lawn.ts';
import { FOLD_VIEW, foldSideFrame } from './fold-layout.ts';
import { FOLD_LIGHT_LIT, FOLD_LIGHT_PARS } from './fold-light.ts';
import { FOLD_SLABS, FOLD_SLABS_LAID } from './fold-slabs.ts';
import { glslNumber as n, glslVector as v, glslVectors } from './glsl.ts';
import { TOWN_PAINT } from './town-paint.ts';

export const STREET = {
  depth: 2.2, run: 0.9, join: 12.64,
  edge: 3.2, paint: 0.19, dash: 7.5, stop: 5.5, crossing: 3.2,
  kerb: 0.25, stripe: 1.18, gutter: 0.38, rain: 0.68,
  lightFalloff: 0.075, lightReach: 14,
  gallery: {
    photo: 2.1, group: 31, reverse: 13.8, spacing: [6.1, 8.7], depth: 0.22, light: [0.065, 0.04, 0.019],
    plaster: {
      width: 15.5, tier: [11.8, 15.8], base: [4.6, 7.8],
      panels: [
        [0.009, 0.487, 0.137, 0.561], [0.149, 0.488, 0.257, 0.562],
        [0.154, 0.399, 0.261, 0.455], [0.082, 0.61, 0.169, 0.696],
        [0.365, 0.594, 0.479, 0.673], [0.856, 0.606, 0.947, 0.694],
        [0.106, 0.857, 0.214, 0.957], [0.712, 0.856, 0.817, 0.956],
      ],
    },
    damp: [0.087, 0.016], streak: [0.48, 0.56, 0.49], tint: [0.63, 0.59, 0.53], reveal: [0.3, 1.2],
  },
  white: [0.76, 0.74, 0.67], yellow: [0.82, 0.52, 0.17],
} as const;

const { depth, run, join, edge, paint, dash, stop, crossing, kerb, stripe, gutter, rain, white, yellow, gallery } = STREET;
const { plaster } = gallery;
const washes = TOWN_PAINT.washes.filter(({ street }) => street > 0).map(({ colour }) => colour);
const { side, middle, lamp, crossings, width } = BLOCKS;
const VARYING = 'varying vec2 vFoldMetres, vFoldGlow;\nvarying float vFoldSkirt, vGallery;';
const MARKS = `
const vec4 wallPanels[${plaster.panels.length}] = vec4[${plaster.panels.length}](${plaster.panels.map(v).join(', ')});
${glslVectors('wallPaint', washes)}
float stripeMask(float x, float wide, float aa) {
  return (1.0 - smoothstep(wide - aa, wide + aa, abs(x))) * min(1.0, wide / aa);
}
float foldRepeat(float x, float span) {
  return abs(fract(x / span + 0.5) - 0.5) * span;
}`;
const PAVING = `
vec2 local = vFoldMetres, aa = max(fwidth(local), vec2(0.005)) * 0.6;
float street = 1.0 - vFoldSkirt, lateral = abs(local.x);
vec3 crossings = abs(vec3(local.y) - ${v(crossings)});
float lane = abs(lateral - ${n(side)}), block = min(crossings.x, min(crossings.y, crossings.z));
float through = stripeMask(lane, ${n(edge)}, aa.x), side = stripeMask(block, ${n(crossing)}, aa.y);
float asphalt = max(through, side) * street;
float letter = stripeMask(lane - ${n(edge - gutter)}, ${n(paint / 2)}, aa.x);
float tick = stripeMask(lane, ${n(paint / 2)}, aa.x) * stripeMask(foldRepeat(local.y, ${n(dash)}), 1.8, aa.y);
float stopLine = stripeMask(block - ${n(stop)}, 1.2, aa.y) * stripeMask(foldRepeat(local.x, ${n(stripe)}), 0.3, aa.x) * through;
float branchLine = stripeMask(block, ${n(paint / 2)}, aa.y) * stripeMask(foldRepeat(local.x, ${n(dash)}), 1.8, aa.x) * (1.0 - through);
float walk = stripeMask(lane - ${n(stop)}, 1.2, aa.x) * stripeMask(foldRepeat(local.y, ${n(stripe)}), 0.3, aa.y) * side;
float trim = stripeMask(lane - ${n(edge + kerb / 2)}, ${n(kerb / 2)}, aa.x) * (1.0 - side);
${FOLD_SLABS_LAID}
${FOLD_LAWN_LAID}
normal = normalize(mix(tbn * relief, normal, asphalt));
roughnessFactor = mix(slabRough, roughnessFactor, asphalt);
${SIDE_ASPHALT}
diffuseColor.rgb = mix(stone, diffuseColor.rgb, asphalt);
diffuseColor.rgb *= 1.0 - 0.35 * stripeMask(lane - ${n(edge)}, ${n(gutter)}, aa.x) * (1.0 - side);
float markings = max(max(tick, letter) * (1.0 - side), max(branchLine, max(stopLine, walk)));
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(white)}, markings * street);
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(yellow)}, trim * street);
vec2 lampAcross = vec2(lateral) - ${v([lamp.offset - lamp.reach, lamp.outer + lamp.reach])};
float warm = dot(vFoldGlow, exp(-${n(STREET.lightFalloff)} * lampAcross * lampAcross)) * street;
roughnessFactor = max(0.38, roughnessFactor * mix(1.0, ${n(rain)}, asphalt * uTurn));
totalEmissiveRadiance += diffuseColor.rgb * vec3(0.37, 0.27, 0.17) * warm * uFoldPresence * (1.0 - uFoldLight);
float wallTop = abs(vGallery) - ${n(depth)};
if (wallTop > ${n(gallery.reveal[0])}) {
  vec2 wall = vec2(local.y + (vGallery < 0.0 ? ${n(gallery.reverse)} : 0.0), local.x - ${n(depth)});
  vec2 stoneUv = wall / ${n(gallery.photo)};
  vec2 dx = slabDx.yx * ${n(FOLD_SLABS.photo / gallery.photo)}, dy = slabDy.yx * ${n(FOLD_SLABS.photo / gallery.photo)};
  vec3 masonry = textureGrad(tWallStone, stoneUv, dx, dy).rgb;
  vec3 rockNormal = textureGrad(tWallRelief, stoneUv, dx, dy).yxz * 2.0 - 1.0;
  vec2 stains = ${v(gallery.damp)} * ${n(gallery.photo)};
  float damp = textureGrad(tWallStone, stoneUv * stains, dx * stains, dy * stains).g;
  float age = textureGrad(tWallStone, stoneUv * 0.12 + 0.3, dx * 0.12, dy * 0.12).g;
  float blur = max(aa.x, aa.y), cap = wallTop - wall.y;
  float face = smoothstep(${gallery.reveal.map(n).join(', ')}, wallTop);
  float coping = stripeMask(cap - 0.24, 0.24, aa.x);
  float shade = 0.78 + 0.35 * age - 0.25 * exp(-abs(cap - 0.65) * 1.6);
  vec3 tone = mix(masonry, vec3(dot(masonry, vec3(0.2126, 0.7152, 0.0722))), 0.72) * ${v(gallery.tint)};
  tone *= mix(vec3(1.0), ${v(gallery.streak)}, smoothstep(0.29, 0.59, damp) * 0.68);
  tone *= shade * mix(0.55, 1.0, smoothstep(-0.4, 4.5, wall.y + age * 2.0));
  tone = mix(tone, vec3(0.125, 0.118, 0.105), 0.55 * coping);
  float frontage = wall.x / ${n(gallery.group)}, row = floor(frontage);
  float section = shardHash(vec2(row, 6.2)), count = 2.0 + floor(3.0 * shardHash(vec2(row, 2.7)));
  float bay = fract(frontage) * count, spacing = mix(${gallery.spacing.map(n).join(', ')}, section);
  float storey = (wall.y - section * 2.0) / spacing;
  float level = floor(storey), stepUp = shardHash(vec2(row, level + 22.0));
  vec2 room = vec2(row * 5.0 + floor(bay), level);
  float chosen = step(0.38, shardHash(room + 7.4)) * step(0.0, level) * step(level, floor(section * 2.6));
  float enabled = chosen * smoothstep(0.8, 2.6, cap) * (1.0 - smoothstep(0.52, 1.7, blur));
  vec2 halfSize = vec2(0.68 + 0.53 * section, 0.84 + 0.56 * stepUp);
  vec2 centre = vec2((fract(bay) - 0.5) * ${n(gallery.group)} / count, (fract(storey) - 0.5) * spacing);
  vec2 edges = abs(centre) - halfSize;
  float border = max(edges.x, edges.y);
  float frame = stripeMask(border, 0.15, blur) * enabled;
  float opening = (1.0 - smoothstep(-blur, blur, border)) * enabled;
  float reveal = smoothstep(-blur, blur, max(edges.x + ${n(gallery.depth)}, centre.y - halfSize.y + 0.32));
  float posts = max(stripeMask(centre.x, 0.055, aa.y), stripeMask(centre.y - 0.34, 0.05, aa.x));
  float glass = opening * (1.0 - reveal) * (1.0 - posts);
  tone *= 1.0 + 0.17 * frame - 0.52 * opening;
  tone = mix(tone, vec3(0.026, 0.038, 0.044), glass * 0.8);
  float house = wall.x / ${n(plaster.width)}, lot = floor(house);
  float seed = shardHash(vec2(lot, 7.7));
  float plinth = mix(${plaster.base.map(n).join(', ')}, seed), tier = mix(${plaster.tier.map(n).join(', ')}, shardHash(vec2(lot, 2.3)));
  float above = wall.y - plinth, course = above / tier;
  float lime = smoothstep(-blur, blur + 0.18, above) * smoothstep(0.2, 1.1, cap);
  vec2 cell = vec2(lot, floor(course));
  int panel = int(floor(shardHash(cell + 3.1) * ${n(plaster.panels.length)}));
  int colour = int(floor(shardHash(cell + 9.1) * ${n(washes.length)}));
  vec4 bounds = wallPanels[panel];
  vec2 faceUv = vec2(fract(house), 1.0 - fract(course));
  vec2 stretch = (bounds.zw - bounds.xy) * ${n(gallery.photo)} / vec2(${n(plaster.width)}, -tier);
  vec3 buildings = textureGrad(tWallTown, mix(bounds.xy, bounds.zw, faceUv), dx * stretch, dy * stretch).rgb;
  float corner = min(faceUv.x, 1.0 - faceUv.x) * ${n(plaster.width)};
  float ledge = faceUv.y * tier;
  float shadeBelow = 0.44 + 0.56 * smoothstep(0.0, 1.18 + age, ledge);
  float sideShade = 0.62 + 0.38 * smoothstep(0.0, 1.5, corner);
  vec3 stucco = buildings * wallPaint[colour] * (0.62 + 0.37 * age) * sideShade * shadeBelow;
  stucco = mix(stucco, vec3(0.32, 0.245, 0.19), 0.8 * stripeMask(ledge - 0.14, 0.14, aa.x));
  tone = mix(tone, stucco, lime);
  glass *= 1.0 - lime;
  diffuseColor.rgb = mix(diffuseColor.rgb, tone, face);
  normal = normalize(mix(normal, tbn * rockNormal, face * (0.78 - 0.64 * glass - 0.62 * lime)));
  roughnessFactor = mix(roughnessFactor, 0.83 + 0.14 * slabRough - 0.2 * glass, face);
  float evening = smoothstep(0.04, 0.54, uTurn);
  float occupied = smoothstep(0.66, 0.88, shardHash(room + 14.3));
  totalEmissiveRadiance += ${v(gallery.light)} * evening * occupied * glass;
}`;

const line = [join, lamp.offset, side - edge - kerb, side - edge, side, side + edge, side + edge + kerb, width];
const steps = Math.ceil(2 * middle / run), span = line.length + 6;
const lamps = foldLamps();
const rows = Array.from({ length: steps + 1 }, (_, i) => {
  const length = i * 2 * middle / steps;
  const block = Math.min(...crossings.map((at) => Math.abs(at - length)));
  const lights = lamps.flatMap(({ station, across }) => {
    const distance = length - foldLength(station);
    if (Math.abs(distance) > STREET.lightReach) return [];
    return [{ side: Math.sign(across), inner: Math.abs(across) === lamp.offset, weight: Math.exp(-STREET.lightFalloff * distance * distance) }];
  });
  return { length, station: foldAt(length), high: BLOCKS.walk * smoothstep(crossing, crossing + kerb, block), lights };
});

export function foldSheet(track: Track) {
  const geometry = new THREE.BufferGeometry(), indices: number[] = [], count = rows.length * span * 2;
  const moving = (size: number) => new THREE.BufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage);
  const positions = moving(3), uvs = moving(2), glow = moving(2), skirt = new THREE.BufferAttribute(new Uint8Array(count), 1);
  const wall = moving(1);
  for (let row = 0; row <= steps; row++) for (const sign of [-1, 1]) {
    const start = (row * 2 + (sign > 0 ? 1 : 0)) * span;
    const lights = rows[row]?.lights ?? [];
    let inner = 0, outer = 0;
    for (const light of lights) if (light.side === sign) {
      if (light.inner) inner += light.weight;
      else outer += light.weight;
    }
    for (let col = 0; col < span; col++) {
      const i = start + col;
      if (col >= line.length) skirt.setX(i, 1);
      else glow.setXY(i, inner, outer);
      if (row === steps || col === line.length - 1 || col >= line.length && (col - line.length) % 2 === 1) continue;
      const next = i + 2 * span;
      if (sign > 0) indices.push(i, next, next + 1, i, next + 1, i + 1);
      else indices.push(i, next + 1, next, i, i + 1, next + 1);
    }
  }
  geometry.setAttribute('uv', uvs).setAttribute('aSkirt', skirt).setAttribute('aFoldGlow', glow).setAttribute('aGallery', wall).setAttribute('position', positions).setIndex(indices);
  const update = (progress: number): void => {
    rows.forEach(({ station, length, high }, row) => {
      let k = row * 2 * span;
      for (const sign of [-1, 1]) {
        const { point, right, normal, width: until, terrace } = foldSideFrame(track, station, 0, progress, sign);
        const inside = sign * join, outside = sign * until;
        const write = (x: number, up: number, u: number, below = 0): void => {
          positions.setXYZ(k, point.x + x * right.x + up * normal.x, point.y - below + up * normal.y, point.z + x * right.z + up * normal.z);
          uvs.setXY(k++, u, length);
        };
        for (const distance of line) {
          const x = lerp(join, until, (distance - join) / (width - join));
          write(sign * x, high * smoothstep(edge, edge + kerb, Math.abs(x - side)), sign * x);
        }
        write(outside, high, 0);
        write(outside, -depth, depth + high);
        write(outside, -depth, until);
        write(inside, -depth, join);
        const wallHeight = depth + high + terrace;
        wall.setX(k, sign * wallHeight).setX(k + 1, sign * wallHeight);
        write(inside, -depth, 0, terrace);
        write(inside, high, wallHeight);
      }
    });
    positions.needsUpdate = uvs.needsUpdate = wall.needsUpdate = true;
    geometry.computeVertexNormals();
  };
  update(FOLD.closed);
  return { geometry, update };
}

export function buildFoldStreet(track: Track, shared: MirageUniforms, town: THREE.Texture, uFoldPresence = { value: 1 }) {
  const { geometry, update } = foldSheet(track);
  const maps = surfaceMaps('asphalt', 1 / ROAD.tileMetres), paving = surfaceMaps('sidewalk');
  const blocks = tiledTexture('mirage/city/blocks-colour.webp', true, 1, 1), relief = tiledTexture('mirage/city/blocks-normal.webp', false, 1, 1);
  const surface = finish(new THREE.MeshStandardMaterial({ ...maps, roughness: 1 }), shared, 'fold-street', {
    vertex: { declare: `${VARYING}\nattribute float aSkirt, aGallery;\nattribute vec2 aFoldGlow;`, body: 'vFoldMetres = uv;\nvFoldSkirt = aSkirt;\nvFoldGlow = aFoldGlow;\nvGallery = aGallery;' },
    declare: `${FOLD_VIEW.declare}\n${VARYING}\nuniform sampler2D tFoldStone, tFoldRelief, tFoldRough, tWallStone, tWallRelief, tWallTown;\n${SIDE_ASPHALT_PARS}\n${MARKS}\n${FOLD_LAWN_PARS}\n${FOLD_LIGHT_PARS}`,
    uniforms: {
      uFoldPresence, tWallTown: { value: town }, tFoldStone: { value: paving.map }, tFoldRelief: { value: paving.normalMap }, tFoldRough: { value: paving.roughnessMap },
      tWallStone: { value: blocks }, tWallRelief: { value: relief },
    },
    cutout: FOLD_VIEW.cutout,
    fragment: PAVING, lit: `${FOLD_LIGHT_LIT}\n${townSky()}`,
  });
  surface.addEventListener('dispose', () => [...Object.values(maps), ...Object.values(paving), blocks, relief].forEach((texture) => texture.dispose()));
  const mesh = new THREE.Mesh(geometry, surface);
  mesh.name = 'fold-street';
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  return { mesh, update };
}
