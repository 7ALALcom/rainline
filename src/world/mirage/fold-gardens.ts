import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Track } from '../../../sim/track.ts';
import { FADE_GLSL, fadeOf, fadeSent } from './crossfade.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { LEVEL_GLSL, levelCuts, levelHues } from './flora-levels.ts';
import { raggedEdge } from './flora-needles.ts';
import { WILD_NOISE } from './flora-wild.ts';
import { FLORA, LEAF_BODY, leafRound, leafWay, type FloraAssets } from './flora.ts';
import { PIECE, planGardens, type GardenTree } from './fold-garden-plan.ts';
import { foldHouse } from './fold-houses.ts';
import { FOLD_VIEW, foldMatrix, foldStretch } from './fold-layout.ts';
import { FOLD_NOISE } from './fold-lawn.ts';
import { FOLD_LIGHT_LIT, FOLD_LIGHT_PARS } from './fold-light.ts';
import { dressRoof, roofOf } from './fold-roofs.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';
import { shellOf } from './herd.ts';
import type { TownAssets } from './town.ts';
import { unevenUniforms, UNEVEN_GLSL } from './uneven-crown.ts';

export const FOLD_GARDEN = {
  levels: [{ name: 'mid', from: 0, until: 36 }, { name: 'far', from: 36, until: 0 }],
  leaf: { calm: 0.5, open: [0.18, 0.95], shade: [0.34, 1.5], lots: [[0.9, 1.02, 0.78], [1.08, 1, 0.86]], tuft: 0.3, fine: [0.3, 0.85], tone: [0.5, 1.5], relief: [60, 160], tints: { olive: [0.61, 0.68, 0.7], cypress: [0.62, 0.76, 0.66] } },
  bark: [0.5, 0.45, 0.38],
  glow: 0.9,
  stone: { waves: [1.25, 6.1], shares: [0.6, 0.4], tone: [0.74, 1.16], foot: [0.62, 0.45], cap: 1.22 },
  glass: { frame: 0.07, bar: 0.02, rough: [0.5, 0.07], warm: [1.5, 0.98, 0.5], tone: [0.55, 1.15], dusk: 0.5 },
  cells: { panel: [1.03, 1.66], frame: 0.028, cell: 0.172, line: 0.006, silver: [0.32, 0.33, 0.34], share: 0.4, rough: [0.16, 0.5] },
  soil: { colour: [0.052, 0.036, 0.024], rim: 0.08, tone: [0.6, 1.4] },
  wood: { plank: 0.14, joint: 0.012, dark: 0.6, tone: 0.3, grain: [1.2, 14] },
  metal: { rough: 0.42, share: 0.5, tone: [0.85, 1.15], fan: { at: [-0.12, 0], radius: 0.28, least: 0.3, dark: 0.16 } },
  rough: 0.92,
  hedge: { dark: [0.02, 0.036, 0.013], light: [0.085, 0.12, 0.042], waves: [1.3, 5.5], shares: [0.45, 0.65], blurs: [0.08, 0.4], sway: [3.1, 1.7], puff: 0.3, bump: 0.9, pinch: 0.82, pieces: [10, 2, 3] },
  parasol: { sides: 8, dim: 0.72, under: [0.3, 0.2, 0.1] },
} as const;

const { leaf, stone, soil, glass, cells, wood, metal, hedge, parasol } = FOLD_GARDEN;
const range = ([from, to]: readonly [number, number]): string => `${n(from)}, ${n(to)}`;

const LEAF_VERTEX = {
  declare: `attribute vec4 color;\nattribute vec2 aLot;\nvarying vec3 vTone;\n${FADE_GLSL.fragmentPars}\n${UNEVEN_GLSL.declare}`,
  body: `vTone = vec3(color.ra, aLot.x);\nvFade = aLot.y;\n${UNEVEN_GLSL.body('aLot.x')}`,
} as const;

const TUFTS = `vec2 tuftSpot = (vMirage.xz + vMirage.y * vec2(0.7, -0.8)) / ${n(leaf.tuft)};
float tuftFine = 1.0 - smoothstep(${range(leaf.fine)}, length(fwidth(vMirage)) / ${n(leaf.tuft)}), tuftFull = wildNoise(tuftSpot);
${raggedEdge('tuftFull', 'tuftFine')}`;

type GardenSpecies = keyof typeof leaf.tints;
const speciesOf = (name: GardenTree['species']): GardenSpecies => (name === 'cypress-b' ? 'cypress' : 'olive');

function plantSkin(species: GardenSpecies, sheet: string, assets: FloraAssets, shared: MirageUniforms, uFoldPresence: THREE.IUniform<number>): THREE.MeshStandardMaterial | null {
  const maps = assets.sheets.get(`${species}-${sheet}`), leafy = sheet === 'leaf';
  if (!maps) return null;
  return finish(new THREE.MeshStandardMaterial({ ...maps, roughness: leafy ? 0.72 : 0.95, side: THREE.DoubleSide, ...(leafy ? { alphaTest: FLORA.alpha, alphaToCoverage: true } : {}) }), shared, `fold-${species}-${sheet}`, {
    vertex: LEAF_VERTEX, lit: FOLD_LIGHT_LIT,
    declare: `${FOLD_VIEW.declare}\n${FADE_GLSL.fragmentPars}\nvarying vec3 vTone; uniform vec3 uTreeTint; uniform float uLeafRound;\n${FOLD_LIGHT_PARS}\n${WILD_NOISE}\n${LEVEL_GLSL.cutPars}\n${LEVEL_GLSL.huePars}`,
    cutout: `${FOLD_VIEW.cutout}\n${FADE_GLSL.fragment}${leafy ? `\n${LEVEL_GLSL.cut('vTone.y')}\n${TUFTS}` : ''}`,
    ...(leafy ? { normal: leafWay(n(LEAF_BODY.card.tree), range(leaf.relief)) } : {}),
    uniforms: {
      uFoldPresence, ...unevenUniforms(species), uLevelCut: levelCuts(species), uLevelHue: levelHues(species), uLeafRound: leafRound(species),
      uTreeTint: { value: new THREE.Vector3(...(leafy ? leaf.tints[species] : FOLD_GARDEN.bark)) },
    },
    fragment: leafy ? `${LEVEL_GLSL.hue}
float leafLuma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(leafLuma), ${n(leaf.calm)}) * uTreeTint * mix(${v(leaf.lots[0])}, ${v(leaf.lots[1])}, fract(vTone.z * 7.31)) * mix(1.0, mix(${range(leaf.tone)}, tuftFull), tuftFine) * mix(${range(leaf.shade)}, smoothstep(${range(leaf.open)}, vTone.x));` : 'diffuseColor.rgb *= uTreeTint;',
  });
}

const PIECE_VERTEX = {
  declare: 'attribute vec4 aCoat;\nvarying vec4 vCoat;\nvarying vec3 vPieceAt, vPieceHalf, vPieceWay;',
  body: 'vCoat = aCoat;\nvPieceWay = normal;\nvPieceHalf = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)) * 0.5;\nvPieceAt = position * vPieceHalf * 2.0;',
} as const;

const PIECE_SKIN = `vec3 pieceWay = abs(vPieceWay);
float pieceKind = floor(vCoat.w + 0.01), pieceGlow = max(vCoat.w - pieceKind, 0.0) / ${n(FOLD_GARDEN.glow)}, pieceTop = step(0.5, vPieceWay.y);
vec2 pieceSpot = pieceWay.y > 0.5 ? vPieceAt.xz : pieceWay.x > 0.5 ? vPieceAt.zy : vPieceAt.xy, pieceRoom = (pieceWay.y > 0.5 ? vPieceHalf.xz : pieceWay.x > 0.5 ? vPieceHalf.zy : vPieceHalf.xy) - abs(pieceSpot);
float pieceEdge = min(pieceRoom.x, pieceRoom.y), pieceSoft = max(length(fwidth(pieceSpot)), 0.002) * 0.7, pieceOwn = dot(vCoat.rgb, vec3(37.1, 71.3, 13.7));
float pieceNoise = foldNoise(pieceSpot * ${n(stone.waves[0])} + pieceOwn * 9.0) * ${n(stone.shares[0])} + foldNoise(pieceSpot * ${n(stone.waves[1])} + pieceOwn) * ${n(stone.shares[1])};
diffuseColor.rgb = vCoat.rgb;
roughnessFactor = ${n(FOLD_GARDEN.rough)};
metalnessFactor = 0.0;
if (pieceKind < 0.5 || abs(pieceKind - ${n(PIECE.planted)}) < 0.5) {
  diffuseColor.rgb *= mix(${range(stone.tone)}, pieceNoise) * mix(1.0 - ${n(stone.foot[0])} * exp(-(vPieceAt.y + vPieceHalf.y) / ${n(stone.foot[1])}), ${n(stone.cap)}, pieceTop);
  if (pieceKind > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, ${v(soil.colour)} * mix(${range(soil.tone)}, pieceNoise), pieceTop * smoothstep(${n(soil.rim)} - pieceSoft, ${n(soil.rim)} + pieceSoft, pieceEdge));
} else if (pieceKind < 1.5) {
  float paneShare = pieceTop * smoothstep(${n(glass.frame)} - pieceSoft, ${n(glass.frame)} + pieceSoft, pieceEdge) * smoothstep(${n(glass.bar)} - pieceSoft, ${n(glass.bar)} + pieceSoft, abs(pieceSpot.y));
  roughnessFactor = mix(${range(glass.rough)}, paneShare);
  totalEmissiveRadiance += ${v(glass.warm)} * mix(${range(glass.tone)}, pieceNoise) * paneShare * pieceGlow * max(uTurn, uDusk * ${n(glass.dusk)});
} else if (pieceKind < 2.5) {
  vec2 panelAt = (pieceSpot + vPieceHalf.xz) / ${v(cells.panel)}, panelOff = (0.5 - abs(fract(panelAt) - 0.5)) * ${v(cells.panel)}, cellOff = (0.5 - abs(fract((pieceSpot + vPieceHalf.xz) / ${n(cells.cell)}) - 0.5)) * ${n(cells.cell)};
  float panelRim = 1.0 - smoothstep(${n(cells.frame)} - pieceSoft, ${n(cells.frame)} + pieceSoft, min(panelOff.x, panelOff.y)), cellRim = (1.0 - smoothstep(${n(cells.line)} - pieceSoft, ${n(cells.line)} + pieceSoft, min(cellOff.x, cellOff.y))) * min(1.0, ${n(cells.line * 2)} / pieceSoft);
  diffuseColor.rgb = mix(diffuseColor.rgb, ${v(cells.silver)}, max(panelRim, cellRim * ${n(cells.share)}) * pieceTop);
  roughnessFactor = mix(${range(cells.rough)}, panelRim);
} else if (pieceKind < 4.5) {
  bool pieceLies = pieceRoom.x + abs(pieceSpot.x) > pieceRoom.y + abs(pieceSpot.y);
  float plankAt = (pieceLies ? pieceSpot.y : pieceSpot.x) / ${n(wood.plank)}, plankOff = (0.5 - abs(fract(plankAt) - 0.5)) * ${n(wood.plank)};
  diffuseColor.rgb *= 1.0 + ${n(wood.tone)} * (shardHash(vec2(floor(plankAt), pieceOwn)) + foldNoise(pieceSpot * (pieceLies ? ${v(wood.grain)} : ${v([wood.grain[1], wood.grain[0]])})) - 1.0);
  diffuseColor.rgb *= 1.0 - ${n(wood.dark)} * (1.0 - smoothstep(${n(wood.joint)} - pieceSoft, ${n(wood.joint)} + pieceSoft, plankOff)) * min(1.0, ${n(wood.joint * 2)} / pieceSoft);
} else {
  float fanAway = length(pieceSpot - ${v(metal.fan.at)}), fanShare = step(0.5, pieceWay.z) * step(${n(metal.fan.least)}, min(vPieceHalf.x, vPieceHalf.y)) * (1.0 - smoothstep(${n(metal.fan.radius)} - pieceSoft, ${n(metal.fan.radius)} + pieceSoft, fanAway));
  diffuseColor.rgb *= mix(mix(${range(metal.tone)}, pieceNoise), ${n(metal.fan.dark)}, fanShare);
  roughnessFactor = ${n(metal.rough)};
  metalnessFactor = ${n(metal.share)} * (1.0 - fanShare);
}`;

const HEDGE_VERTEX = {
  declare: 'attribute vec4 aCoat;\nvarying vec4 vCoat;\nvarying vec3 vPieceAt;',
  body: `vCoat = aCoat;
vec3 hedgeSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
vPieceAt = position * hedgeSize;
vec3 hedgeWave = sin(vPieceAt.zxy * ${n(hedge.sway[0])} + vPieceAt.yzx * ${n(hedge.sway[1])} + aCoat.w * 40.0);
transformed += normal * (hedgeWave.x + hedgeWave.y + hedgeWave.z) * ${n(hedge.puff / 3)} / max(hedgeSize, vec3(0.001));`,
} as const;

const HEDGE_SKIN = `vec2 hedgeSpot = vPieceAt.xz + vPieceAt.y * vec2(0.7, -0.8) + vCoat.w * 31.0;
float hedgeWide = foldNoise(hedgeSpot * ${n(hedge.waves[0])}), hedgeFine = mix(0.5, foldNoise(hedgeSpot * ${n(hedge.waves[1])}), 1.0 - smoothstep(${range(hedge.blurs)}, length(fwidth(vPieceAt))));
diffuseColor.rgb = mix(${v(hedge.dark)}, ${v(hedge.light)}, clamp(dot(vec2(hedgeWide, hedgeFine), ${v(hedge.shares)}), 0.0, 1.0)) * vCoat.rgb;`;
const HEDGE_WAY = `vec2 hedgeAt = (vPieceAt.xz + vPieceAt.y * vec2(0.7, -0.8)) * ${n(hedge.waves[1])} + vCoat.w * 31.0;
normal = normalize(normal + (vec3(foldNoise(hedgeAt), foldNoise(hedgeAt + 7.7), foldNoise(hedgeAt + 15.1)) - 0.5) * ${n(hedge.bump)} * (1.0 - smoothstep(${range(hedge.blurs)}, length(fwidth(vPieceAt)))));`;

export function hedgeShape(): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(1, 1, 1, ...hedge.pieces);
  box.deleteAttribute('uv').deleteAttribute('normal');
  const shape = mergeVertices(box), position = shape.getAttribute('position');
  for (let i = 0; i < position.count; i++) if (position.getY(i) > 0.49) {
    if (Math.abs(position.getX(i)) > 0.49) position.setX(i, position.getX(i) * hedge.pinch);
    if (Math.abs(position.getZ(i)) > 0.49) position.setZ(i, position.getZ(i) * hedge.pinch);
  }
  shape.computeVertexNormals();
  return shape;
}

const PARASOL_SKIN = `float clothPanel = floor(vClothAt * ${n(parasol.sides)});
diffuseColor.rgb = vCoat.rgb * mix(1.0, ${n(parasol.dim)}, mod(clothPanel, 2.0));
if (!gl_FrontFacing) totalEmissiveRadiance += vCoat.rgb * ${v(parasol.under)} * uTurn;`;

interface Placed { readonly anchor: number; readonly local: THREE.Matrix4 }

function crowd(geometry: THREE.BufferGeometry, material: THREE.Material, count: number, name: string): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  geometry.addEventListener('dispose', () => mesh.dispose());
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return mesh;
}

const fixed = (values: readonly number[], wide: number): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(Float32Array.from(values), wide);
const UP = new THREE.Vector3(0, 1, 0), stretch = new THREE.Vector3();

export interface FoldGardens {
  readonly group: THREE.Group;
  place(station: number): void;
  update(station: number): void;
}

export function buildFoldGardens(track: Track, { flora, town }: { readonly flora: FloraAssets; readonly town: TownAssets }, shared: MirageUniforms, homes: readonly THREE.Matrix4[], uFoldPresence: THREE.IUniform<number> = { value: 1 }): FoldGardens {
  const group = new THREE.Group(), plan = planGardens(), grounds = plan.anchors.map(() => new THREE.Matrix4()), beds = plan.anchors.map(() => new THREE.Matrix4()), bends = plan.anchors.map(() => 1), moves: (() => void)[] = [], fills: (() => void)[] = [], car = new THREE.Matrix4();
  group.name = 'fold-gardens';
  const first = homes.length, spot = (at: readonly [number, number, number], turn: number, size: readonly [number, number, number]): THREE.Matrix4 => new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromAxisAngle(UP, turn), new THREE.Vector3(...size));
  const seats = (anchor: number): THREE.Matrix4 | undefined => (anchor < first ? homes[anchor] : beds[anchor - first]);
  const boxes: (Placed & { readonly coat: readonly number[] })[] = [], bushes: (Placed & { readonly coat: readonly number[] })[] = [];
  for (const { anchor, at, size, turn, colour, kind } of plan.pieces) boxes.push({ anchor: anchor + first, local: spot(at, turn, size), coat: [...colour, kind] });
  plan.hedges.forEach(({ anchor, at, size, turn, colour }, i) => bushes.push({ anchor: anchor + first, local: spot(at, turn, size), coat: [...colour, i * 0.618 % 1] }));
  homes.forEach((_, site) => {
    const { name, scale } = foldHouse(site, homes.length), shape = town.kit.get(`${name}-far`)?.[0]?.geometry;
    if (!shape) throw new Error(`Missing far model for ${name}`);
    shape.computeBoundingBox();
    const { min, max } = shape.boundingBox ?? new THREE.Box3();
    dressRoof(roofOf(shape, scale), [Math.max(max.x, -min.x) * scale[0], Math.max(max.z, -min.z) * scale[2]], site).forEach(({ at, colour, kind, glow, leaf: leafy }, i) => {
      if (leafy) bushes.push({ anchor: site, local: at, coat: [...colour, (site + i * 0.618) % 1] });
      else boxes.push({ anchor: site, local: at, coat: [...colour, kind + glow * FOLD_GARDEN.glow] });
    });
  });
  const cloths = plan.parasols.map(({ anchor, at, size, turn, colour }) => ({ anchor: anchor + first, local: spot(at, turn, size), coat: [...colour, 0] }));
  const lay = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material, rows: readonly (Placed & { readonly coat: readonly number[] })[]): void => {
    const mesh = crowd(geometry.setAttribute('aCoat', fixed(rows.flatMap(({ coat }) => coat), 4)), material, rows.length, name), matrix = new THREE.Matrix4();
    group.add(mesh);
    moves.push(() => {
      rows.forEach(({ anchor, local }, i) => mesh.setMatrixAt(i, matrix.multiplyMatrices(seats(anchor) ?? matrix.identity(), local)));
      mesh.instanceMatrix.needsUpdate = true;
    });
  };
  const view = { cutout: FOLD_VIEW.cutout, uniforms: { uFoldPresence }, lit: FOLD_LIGHT_LIT }, plain = (): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ roughness: FOLD_GARDEN.rough });
  lay('fold-garden-pieces', new THREE.BoxGeometry(), finish(plain(), shared, 'fold-garden-pieces', { ...view, slim: true, vertex: PIECE_VERTEX, declare: `${FOLD_VIEW.declare}\nvarying vec4 vCoat;\nvarying vec3 vPieceAt, vPieceHalf, vPieceWay;\nuniform float uDusk;\n${FOLD_NOISE}\n${FOLD_LIGHT_PARS}`, fragment: PIECE_SKIN }), boxes);
  lay('fold-garden-hedges', hedgeShape(), finish(plain(), shared, 'fold-garden-hedges', { ...view, vertex: HEDGE_VERTEX, declare: `${FOLD_VIEW.declare}\nvarying vec4 vCoat;\nvarying vec3 vPieceAt;\n${FOLD_NOISE}\n${FOLD_LIGHT_PARS}`, normal: HEDGE_WAY, fragment: HEDGE_SKIN }), bushes);
  const cloth = plain();
  cloth.side = THREE.DoubleSide;
  cloth.flatShading = true;
  lay('fold-garden-parasols', new THREE.ConeGeometry(0.5, 1, parasol.sides, 1, true), finish(cloth, shared, 'fold-garden-parasols', { ...view, vertex: { declare: 'attribute vec4 aCoat;\nvarying vec4 vCoat;\nvarying float vClothAt;', body: 'vCoat = aCoat;\nvClothAt = uv.x;' }, declare: `${FOLD_VIEW.declare}\nvarying vec4 vCoat;\nvarying float vClothAt;\n${FOLD_LIGHT_PARS}`, fragment: PARASOL_SKIN }), cloths);

  const skins = new Map<string, THREE.MeshStandardMaterial | null>(), kinds = [...new Set(plan.trees.map(({ species }) => species))];
  for (const kind of kinds) {
    const rows = plan.trees.filter(({ species }) => species === kind).map(({ anchor, at, scale, turn, lot }) => ({ anchor, lot, along: at[0], local: spot(at, turn, scale), stands: new THREE.Matrix4() })), species = speciesOf(kind);
    moves.push(() => {
      for (const { anchor, along, local, stands } of rows) {
        local.elements[12] = along * (bends[anchor] ?? 1);
        stands.multiplyMatrices(grounds[anchor] ?? stands.identity(), local);
      }
    });
    for (const { name, from, until } of FOLD_GARDEN.levels) {
      const lots = fixed(rows.flatMap(({ lot }) => [lot, 0]), 2).setUsage(THREE.DynamicDrawUsage), meshes: THREE.InstancedMesh[] = [];
      for (const { material: sheet, geometry } of flora.kits.get(species)?.get(`${kind}-${name}`) ?? []) {
        const key = `${species}-${sheet}`, skin = skins.get(key) ?? plantSkin(species, sheet, flora, shared, uFoldPresence);
        skins.set(key, skin);
        if (!skin) continue;
        const mesh = crowd(shellOf(geometry).setAttribute('aLot', lots), skin, rows.length, `fold-${kind}-${name}-${sheet}`), [lead] = meshes;
        if (lead) mesh.instanceMatrix = lead.instanceMatrix;
        meshes.push(mesh);
        group.add(mesh);
      }
      const [lead] = meshes;
      if (!lead) continue;
      fills.push(() => {
        const { elements: at } = car, detail = shared.uWatch.value.z;
        let count = 0;
        for (const { lot, stands: { elements: e }, stands } of rows) {
          const fade = fadeOf(from, until, Math.hypot(e[12] - at[12], e[13] - at[13], e[14] - at[14]), detail);
          if (fade.to <= fade.from) continue;
          lead.setMatrixAt(count, stands);
          lots.setXY(count++, lot, fadeSent(fade));
        }
        for (const mesh of meshes) {
          mesh.count = count;
          mesh.visible = count > 0;
        }
        if (count > 0) lead.instanceMatrix.needsUpdate = lots.needsUpdate = true;
      });
    }
  }
  return {
    group,
    place: (station) => {
      plan.anchors.forEach((anchor, i) => {
        const ground = foldMatrix(track, anchor, station, grounds[i]), bend = bends[i] = foldStretch(track, anchor, plan.spans[i] ?? 1, station);
        beds[i]?.copy(ground).scale(stretch.set(bend, 1, 1));
      });
      for (const move of moves) move();
    },
    update: (station) => {
      foldMatrix(track, { station, across: 0, facing: 1 }, station, car);
      for (const fill of fills) fill();
    },
  };
}
