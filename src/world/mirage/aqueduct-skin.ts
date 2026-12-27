import { OPEN } from './aqueduct-losses.ts';
import { STONES } from './aqueduct-stones.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';

export const RUIN_SKIN = {
  luma: [0.2126, 0.7152, 0.0722],
  stone: [0.147, 0.131, 0.108],
  sheet: { mean: 0.15, span: [-2.2, 1.3], share: [0.15, 0.32], from: [0.3, 0.7], hue: 0.3, far: 0.7, dressed: 0.6 },
  block: { least: 0.02, tone: 0.3, far: 0.78, new: [0.9, 0.93], fresh: 0.22, old: [0.06, 0.09], crusted: 0.36, warm: [1.06, 1, 0.9], cool: [0.95, 1, 1.08], turn: 3.7, kept: 0.996, half: 0.382, tilt: 0.1, tilted: [7.7, 13.3], dressed: [0.15, 0.45] },
  slit: { signed: -0.0001, turn: 5.3, spread: 0.6, away: 9 },
  gap: { wide: [-0.004, 0.034], uneven: 1.4, jag: 1.9, torn: [0.02, 0.17], pixel: 0.0005, dark: 0.42, lime: 1.14, limed: [0.46, 0.7], scale: 0.11, shift: 0.61, soft: 1, moss: 0.55 },
  chip: { most: 0.21, ragged: 0.12, share: 0.65, apart: 91, slant: 0.707 },
  round: { reach: [0.018, 0.07], lean: [0.22, 0.7], open: [0.06, 0.34] },
  joint: { from: [0.2, 0.7], tone: [1.05, 0.72] },
  scan: { mean: 0.495, broad: 0.043, turn: 0.55, middle: 0.17, soft: [2.4, 1], shift: 0.37, least: 0.004, level: [7.3, 7.3], side: [3.1, 0] },
  open: { face: [0.55, 0.85], least: 0.000001, weathered: 0.4, stained: 0.3 },
  weather: { tone: [0.62, 1.2], from: [0.28, 0.7], crust: [0.09, 0.086, 0.078], mixed: 0.16, crusted: [0.42, 0.92], share: 0.52, high: [9, 25, 0.16] },
  streak: { colour: [0.036, 0.034, 0.031], ledges: [18.75, 24.1, 25.9], tops: [19.3, 24.4], lip: [-0.05, 0.12], broad: [0.083, 0.009], thread: [0.17, 0.016], soft: 1.6, mixed: 0.34, from: [0.42, 0.68], reach: [0.7, 6.2], share: 0.58 },
  lime: { colour: [0.208, 0.197, 0.172], thread: [0.19, 0.017], from: [0.56, 0.74], reach: [1.2, 6.5], share: 0.55 },
  lichen: { ochre: [0.146, 0.114, 0.062], pale: [0.2, 0.196, 0.168], scale: 0.83, shift: 0.29, from: [0.6, 0.7], where: [0.46, 0.62], share: 0.5 },
  foot: { hill: [-14.5, 6.2, -20, 0.36], bay: [14.5, 0.87], soft: 0.6, high: [0.5, 3.6], ragged: 5, stain: [0.074, 0.062, 0.043], stained: 0.65 },
  moss: { colour: [0.04, 0.049, 0.018], foot: 0.6, ledge: 0.45, level: [0.55, 0.9], from: [0.36, 0.56] },
  grain: { tone: 0.4, lean: 0.35, close: [0.008, 0.07] },
  relief: [0.5, 0.75],
  air: 2.3,
  bounce: { colour: [0.7, 0.57, 0.43], under: 4, sky: [0.5, 0.53, 0.57], side: 1.25, dusk: 0.5 },
  occlusion: 0.42,
  distant: 0.96,
  fill: { dark: [0.112, 0.098, 0.078], pale: [0.165, 0.147, 0.119], broad: 0.4, fine: 1.7, mixed: 0.5, deep: [0.35, 0.2], from: [0.28, 0.68], open: [0.5, 1.05], lining: 0.7 },
  cobble: { size: [0.27, 0.2], stray: 0.78, swirl: 0.55, apart: [41.7, 17.3], far: 9, ragged: 0.5, edge: [0.06, 0.2], soft: 1.5, tone: 1.25, lean: 0.95, rough: 0.6, mortar: 0.7, stone: 1.08, turn: 5.3, warm: [1.07, 1, 0.9], cool: [0.94, 1, 1.07], shown: [0.05, 0.16], pixel: 0.002 },
} as const;

export interface RuinShader {
  readonly vertex: { readonly declare: string; readonly body: string };
  readonly declare: string;
  readonly normal: string;
  readonly fragment: string;
  readonly lit: string;
}

const LUMA = v(RUIN_SKIN.luma), RUBBLE_FROM = n((OPEN.lining + OPEN.least) / 2);
const between = ([low, high]: readonly [number, number], value: string): string => `smoothstep(${n(low)}, ${n(high)}, ${value})`;
const blend = ([low, high]: readonly [number, number], share: string): string => `mix(${n(low)}, ${n(high)}, ${share})`;
const PLACED = 'vRuin = vec3(transformed.xy, transformed.z * sign(determinant(mat3(modelMatrix))));';
const SCAN = `uniform sampler2D tGrain;
float ruinScan(vec2 at, float soft){ return texture2D(tGrain, at, soft).g; }`;

function edges(): string {
  const { scan, block, slit, gap, chip, round, grain, relief, open } = RUIN_SKIN;
  return `ruinClose = 1.0 - ${between(grain.close, 'length(fwidth(vRuin))')};
vec3 ruinFace = abs(cross(dFdx(vRuin), dFdy(vRuin)));
ruinFront = ${between(open.face, `ruinFace.z / max(ruinFace.x + ruinFace.y + ruinFace.z, ${n(open.least)})`)};
ruinWall = ruinFace.y > max(ruinFace.x, ruinFace.z) ? vRuin.xz + ${v(scan.level)} : ruinFace.x > ruinFace.z ? vRuin.zy + ${v(scan.side)} : vRuin.xy;
vec2 ruinHalf = max(abs(vStone.zw) * ${n(STONES.reach)}, vec2(${n(block.least)})), ruinCut = step(vStone.zw, vec2(${n(slit.signed)})), ruinPast = vStone.xy - (fract(vKind.y * ${n(slit.turn)}) - 0.5) * ${n(slit.spread)};
vec2 ruinPixel = max(fwidth(vStone.xy) * ruinHalf, vec2(${n(gap.pixel)})), ruinSplit = mix(vec2(${n(slit.away)}), abs(ruinPast) * ruinHalf, ruinCut), ruinRim = (1.0 - abs(vStone.xy)) * ruinHalf;
vec2 ruinOut = mix(sign(vStone.xy), -sign(ruinPast), step(ruinSplit, ruinRim));
ruinOwn = fract(vKind.x * ${n(block.kept)} + dot(ruinCut, step(vec2(0.0), ruinPast)) * ${n(block.half)});
float ruinJag = ruinScan(ruinWall * ${n(gap.jag)}, 0.0) - ${n(scan.mean)};
ruinRim = max(min(ruinRim, ruinSplit) + ruinJag * ${blend(gap.torn, 'vKind.z')}, vec2(0.0));
vec2 ruinWide = vec2(max(${blend(gap.wide, 'vKind.w')} * (1.0 + ruinJag * ${n(gap.uneven)}), 0.0));
vec2 ruinFilled = clamp((min(ruinRim + ruinPixel * 0.5, ruinWide) - max(ruinRim - ruinPixel * 0.5, -ruinWide)) / ruinPixel, 0.0, 1.0);
float ruinCorner = vKind.z * vKind.z * ${n(chip.most)} * shardHash(vKind.xy * ${n(chip.apart)} + step(vec2(0.0), vStone.xy)), ruinCoarse = max(ruinPixel.x, ruinPixel.y);
float ruinChip = clamp(0.5 - ((ruinRim.x + ruinRim.y) * ${n(chip.slant)} - ruinCorner + ruinJag * vKind.z * ${n(chip.ragged)}) / ruinCoarse, 0.0, 1.0) * clamp(ruinCorner / ruinCoarse, 0.0, 1.0);
ruinGap = 1.0 - (1.0 - ruinFilled.x) * (1.0 - ruinFilled.y) * (1.0 - ruinChip * ${n(chip.share)});
float ruinRound = ${blend(round.reach, 'vKind.z')};
vec2 ruinBend = (1.0 - smoothstep(vec2(0.0), vec2(ruinRound), ruinRim)) * ruinOut * clamp(ruinRound / ruinPixel, 0.0, 1.0) * ${blend(round.lean, 'vKind.z')} * ${between(round.open, 'vKind.w')};
ruinBend += (vec2(fract(ruinOwn * ${n(block.tilted[0])}), fract(ruinOwn * ${n(block.tilted[1])} + vKind.y)) - 0.5) * ${n(block.tilt)};
vec2 ruinLean = texture2D(tGrainLean, vNormalMapUv * uGrain).xy * 2.0 - 1.0;
normal = normalize(mix(nonPerturbedNormal, normal, ${blend(relief, 'ruinClose')}) + tbn[0] * ruinBend.x + tbn[1] * ruinBend.y + (tbn[0] * ruinLean.x - tbn[1] * ruinLean.y) * ${n(grain.lean)} * ruinClose);`;
}

function shapes(): string {
  const { stone, sheet, block, joint, scan, weather, open } = RUIN_SKIN, along = Math.cos(scan.turn) * scan.broad, across = Math.sin(scan.turn) * scan.broad;
  return `vec3 ruinRise = inverseTransformDirection(nonPerturbedNormal, viewMatrix);
float ruinBroad = ruinScan(vec2(ruinWall.x * ${n(along)} - ruinWall.y * ${n(across)}, ruinWall.x * ${n(across)} + ruinWall.y * ${n(along)}), ${n(scan.soft[0])}), ruinMiddle = ruinScan(ruinWall * ${n(scan.middle)} + ${n(scan.shift)}, ${n(scan.soft[1])});
vec3 ruinSheet = diffuseColor.rgb / diffuse;
float ruinOpen = ${between(sheet.from, 'ruinMiddle')}, ruinLuma = max(dot(ruinSheet, ${LUMA}), ${n(scan.least)});
float ruinTone = clamp(log2(ruinLuma / ${n(sheet.mean)}), ${n(sheet.span[0])}, ${n(sheet.span[1])}) * ${blend(sheet.share, 'ruinOpen')} * mix(${n(sheet.far)}, 1.0, ruinClose) * mix(${n(sheet.dressed)}, 1.0, ${between(block.dressed, 'vKind.z')});
ruinTone += ((ruinOwn - 0.5) * ${n(block.tone * 2)} + ${between(block.new, 'ruinOwn')} * ${n(block.fresh)} - (1.0 - ${between(block.old, 'ruinOwn')}) * ${n(block.crusted)}) * mix(${n(block.far)}, 1.0, ruinClose);
diffuseColor.rgb = ${v(stone)} * diffuse * exp2(ruinTone) * mix(vec3(1.0), ruinSheet / ruinLuma, ${n(sheet.hue)}) * mix(${v(block.warm)}, ${v(block.cool)}, fract(ruinOwn * ${n(block.turn)}));
diffuseColor.rgb *= mix(${blend(joint.tone, 'ruinOpen')}, 1.0, ${between(joint.from, 'texelRoughness.r')}) * mix(1.0, ${blend(weather.tone, between(weather.from, 'ruinBroad'))}, mix(${n(open.weathered)}, 1.0, ruinFront));
float ruinCrust = 1.0 - mix(ruinBroad, ruinMiddle, ${n(weather.mixed)}) + smoothstep(${n(weather.high[0])}, ${n(weather.high[1])}, vRuin.y) * ${n(weather.high[2])};
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(weather.crust)}, ${between(weather.crusted, 'ruinCrust')} * ${n(weather.share)} * mix(${n(open.stained)}, 1.0, ruinFront));`;
}

function stains(): string {
  const { scan, sheet, streak, lime, lichen, foot, gap, moss } = RUIN_SKIN, { hill, bay, soft } = foot;
  return `float ruinDrop = (vRuin.y < ${n(streak.tops[0])} ? ${n(streak.ledges[0])} : vRuin.y < ${n(streak.tops[1])} ? ${n(streak.ledges[1])} : ${n(streak.ledges[2])}) - vRuin.y;
float ruinStreak = ${between(streak.lip, 'ruinDrop')} * exp(-max(ruinDrop, 0.0) / ${blend(streak.reach, 'ruinBroad')}) * ${between(streak.from, `1.0 - mix(ruinScan(ruinWall * ${v(streak.broad)}, 0.0), ruinScan(ruinWall * ${v(streak.thread)}, ${n(streak.soft)}), ${n(streak.mixed)})`)} * ruinFront;
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(streak.colour)}, ruinStreak * ${n(streak.share)});
float ruinLime = ${between(streak.lip, 'ruinDrop')} * exp(-max(ruinDrop, 0.0) / ${blend(lime.reach, 'ruinMiddle')}) * ${between(lime.from, `ruinScan(ruinWall * ${v(lime.thread)}, ${n(streak.soft)})`)} * (1.0 - ruinStreak) * ruinFront;
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(lime.colour)}, ruinLime * ${n(lime.share)});
float ruinCrop = ruinScan(ruinWall * ${n(lichen.scale)} + ${n(lichen.shift)}, 0.0), ruinGrown = ${between(lichen.from, 'ruinCrop')} * ${between(lichen.where, 'ruinMiddle')} * ruinClose;
diffuseColor.rgb = mix(diffuseColor.rgb, mix(${v(lichen.ochre)}, ${v(lichen.pale)}, ${between(sheet.from, 'ruinBroad')}), ruinGrown * ${n(lichen.share)});
float ruinFoot = mix(${n(hill[1])} + max(${n(hill[2])} - vRuin.x, 0.0) * ${n(hill[3])}, -max(vRuin.x - ${n(bay[0])}, 0.0) * ${n(bay[1])}, smoothstep(${n(-soft)}, ${n(soft)}, vRuin.x - ${n(hill[0])}));
float ruinDamp = 1.0 - ${between(foot.high, `vRuin.y - ruinFoot + (ruinMiddle - ${n(scan.mean)}) * ${n(foot.ragged)}`)};
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(foot.stain)}, ruinDamp * ${n(foot.stained)});
float ruinLimed = ${between(gap.limed, `ruinScan(ruinWall * ${n(gap.scale)} + ${n(gap.shift)}, ${n(gap.soft)})`)}, ruinGreen = ${between(moss.from, 'ruinMiddle')};
diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * ${blend([gap.dark, gap.lime], 'ruinLimed')}, ${v(moss.colour)}, ruinGreen * (1.0 - ruinLimed) * ${n(gap.moss)}), ruinGap);
float ruinMoss = max(ruinDamp * ruinDamp * ${n(moss.foot)}, ${between(moss.level, 'ruinRise.y')} * ${n(moss.ledge)}) * ruinGreen;
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(moss.colour)}, ruinMoss);`;
}

function airLit(share = '1.0'): string {
  const { air, bounce } = RUIN_SKIN;
  return `#if defined( RE_IndirectDiffuse )
  irradiance *= mix(${n(air)}, 1.0, uTurn);
  irradiance += (${v(bounce.colour)} * (max(-ruinRise.y, 0.0) * ${n(bounce.under)}) + ${v(bounce.sky)} * ((1.0 - abs(ruinRise.y)) * ${n(bounce.side)})) * (1.0 - uTurn) * mix(1.0, ${n(bounce.dusk)}, uDusk);
  irradiance *= ${share};
#endif`;
}

export function ruinShader(): RuinShader {
  const { scan, grain } = RUIN_SKIN, sent = 'varying vec3 vRuin; varying vec4 vStone; varying vec4 vKind;';
  return {
    vertex: { declare: `attribute vec4 aStone; attribute vec4 aKind; ${sent}`, body: `${PLACED} vStone = aStone; vKind = aKind;` },
    declare: `${sent} ${SCAN}
uniform sampler2D tGrainLean; uniform float uGrain; float ruinClose = 1.0; float ruinGap = 0.0; float ruinOwn = 0.5; float ruinFront = 1.0; vec2 ruinWall = vec2(0.0);`,
    normal: edges(),
    fragment: `${shapes()}
${stains()}
diffuseColor.rgb *= 1.0 + (ruinScan(vMapUv * uGrain, 0.0) - ${n(scan.mean)}) * ${n(grain.tone)} * ruinClose;`,
    lit: airLit(),
  };
}

const AROUND = [-1, 0, 1] as const;

function cobbles(): string {
  const { cobble, scan, fill } = RUIN_SKIN, { size, swirl, far, ragged, edge, soft, lean, rough, shown, pixel } = cobble;
  return `vec2 ruinSpot = vRuin.xy + vRuin.z * ${v(fill.deep)};
ruinGrit = mix(ruinScan(ruinSpot * ${n(fill.broad)}, 0.0), ruinScan(ruinSpot * ${n(fill.fine)}, 0.0), ${n(fill.mixed)});
vec2 ruinBed = ruinSpot / ${v(size)} + (vec2(ruinScan(ruinSpot * ${n(fill.broad)} + ${n(scan.shift)}, ${n(soft)}), ruinScan(ruinSpot.yx * ${n(fill.broad)}, ${n(soft)})) - ${n(scan.mean)}) * ${n(swirl)}, ruinCell = floor(ruinBed);
vec4 ruinFound = vec4(${n(far)}, ${n(far)}, 0.0, 0.0);
${AROUND.flatMap((row) => AROUND.map((column) => `ruinFound = ruinStep(ruinFound, ruinBed, ruinCell + ${v([column, row])});`)).join('\n')}
float ruinCoarse = max(length(fwidth(vRuin)), ${n(pixel)}), ruinSharp = ruinCoarse / ${n(size[1])};
ruinNear = (1.0 - ${between(shown, 'ruinCoarse')}) * step(${RUBBLE_FROM}, vRuinOpen);
ruinStone = smoothstep(${n(edge[0])} - ruinSharp, ${n(edge[1])} + ruinSharp, ruinFound.y - ruinFound.x + (ruinGrit - ${n(scan.mean)}) * ${n(ragged)}) * ruinNear;
normal = normalize(normal - (vRuinSide * ruinFound.z + vRuinRise * ruinFound.w) * ruinStone * ${n(lean)} + (vRuinSide * (ruinGrit - ${n(scan.mean)}) + vRuinRise * (ruinStray - 0.5) * ruinStone) * ${n(rough)} * ruinNear);`;
}

export function fillShader(): RuinShader {
  const { fill, cobble } = RUIN_SKIN, { stray, apart } = cobble, sent = 'varying vec3 vRuin; varying float vRuinOpen; varying vec3 vRuinSide; varying vec3 vRuinRise;';
  return {
    vertex: { declare: `attribute float aOpen; ${sent}`, body: `${PLACED} vRuinOpen = aOpen; vRuinSide = normalize(normalMatrix * vec3(1.0, 0.0, 0.0)); vRuinRise = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));` },
    declare: `${sent} ${SCAN}
float ruinGrit = 0.5; float ruinStray = 0.5; float ruinStone = 0.0; float ruinNear = 0.0;
vec4 ruinStep(vec4 found, vec2 bed, vec2 cell){
  vec2 away = cell + 0.5 + (vec2(shardHash(cell), shardHash(cell + ${n(apart[0])})) - 0.5) * ${n(stray)} - bed;
  float far = length(away);
  if (far < found.x) { ruinStray = shardHash(cell + ${n(apart[1])}); return vec4(far, found.x, away); }
  return vec4(found.x, min(found.y, far), found.zw);
}`,
    normal: cobbles(),
    fragment: `vec3 ruinRise = inverseTransformDirection(nonPerturbedNormal, viewMatrix);
diffuseColor.rgb = mix(${v(fill.dark)}, ${v(fill.pale)}, ${between(fill.from, 'ruinGrit')}) * mix(1.0, ${n(cobble.mortar)}, ruinNear * (1.0 - ruinStone));
diffuseColor.rgb *= mix(vec3(1.0), exp2((ruinStray - 0.5) * ${n(cobble.tone)}) * ${n(cobble.stone)} * mix(${v(cobble.warm)}, ${v(cobble.cool)}, fract(ruinStray * ${n(cobble.turn)})), ruinStone);
diffuseColor.rgb *= mix(${n(fill.lining)}, 1.0, step(${RUBBLE_FROM}, vRuinOpen));`,
    lit: airLit(blend(fill.open, 'vRuinOpen')),
  };
}
