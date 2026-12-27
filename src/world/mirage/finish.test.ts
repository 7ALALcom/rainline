import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { pixelsAcross } from '../../render/pixel-footprint.ts';
import { lerp, smoothstep } from '../../../sim/math.ts';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { lowSunWarmth, morningShare, nightShare, tunnelShelter, TURN } from '../../../sim/mirage/world.ts';
import { buildTrack, sampleAt } from '../../../sim/track.ts';
import { BAKE, BLAZE, cityThick, createMirageUniforms, finish, GLINT, hazeAt, lampLit, LAMPS, ROAD_SUN, seenThrough, SLIM, SOFT_CUT, SUN_PATCH, THIN_AIR, type FinishOptions } from './finish.ts';
import { BRIDGE } from './bridge-plan.ts';
import type { Family } from './finish-kin.ts';
import { NIGHT_HILLS } from './night-hills.ts';
import { DAY, DUSK, fogDensityAt, handOver, NIGHT } from './sky.ts';

const VIEW = { metres: 90, fov: 60, tall: 1080 } as const;

function shaderOf(options: FinishOptions): { readonly vertexShader: string; readonly fragmentShader: string; readonly uniforms: Record<string, THREE.IUniform> } {
  const material = finish(new THREE.MeshStandardMaterial(), createMirageUniforms(), 'probe', options);
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  return shader;
}

test('a bridge rope is thinner than a pixel from the approach, so it takes the slim finish', () => {
  assert.ok(pixelsAcross(BRIDGE.hanger.thick, VIEW.metres, VIEW.fov, VIEW.tall) < SLIM.pixels);
  const { vertexShader: source, uniforms } = shaderOf({ slim: true });
  assert.ok(source.indexOf('transformed *= slimGrow') > 0 && source.indexOf('transformed *= slimGrow') < source.indexOf('vec4 miragePlace'));
  assert.ok('uTall' in uniforms);
  assert.ok(!shaderOf({}).vertexShader.includes('slimGrow'));
});

test('a lean surface works out its world place and sun place per pixel, and the others still send them', () => {
  const lean = shaderOf({ lean: true, probes: true }), full = shaderOf({ probes: true });
  for (const text of [lean.vertexShader, lean.fragmentShader]) assert.doesNotMatch(text, /varying (vec3 vMirage|vec4 vDirectionalShadowCoord)/);
  assert.ok(lean.fragmentShader.indexOf('vMirage = cameraPosition - (') > 0 && lean.fragmentShader.indexOf('vMirage = cameraPosition - (') < lean.fragmentShader.indexOf('probeSpot = vMirage'));
  assert.match(full.vertexShader, /varying vec3 vMirage;/);
  assert.match(full.fragmentShader, /varying vec3 vMirage;/);
  assert.match(full.vertexShader, /#include <shadowmap_pars_vertex>/);
});

test('a lean surface knows how the camera looks before it is drawn, whatever picture it is drawn into', () => {
  const shared = createMirageUniforms(), lean = finish(new THREE.MeshStandardMaterial(), shared, 'probe', { lean: true }), camera = new THREE.PerspectiveCamera(60, 2, 0.1, 100);
  const drawn = (x: number, y: number, wide: number, tall: number): THREE.Vector4 => {
    Reflect.apply(lean.onBeforeRender, lean, [{ getCurrentViewport: (into: THREE.Vector4) => into.set(x, y, wide, tall) }, null, camera]);
    return shared.uEye.value.clone();
  };
  assert.deepEqual(drawn(0, 0, 800, 400).toArray().slice(2), [400, 200]);
  assert.deepEqual(drawn(100, 50, 400, 200).toArray().slice(2), [300, 150]);
});

test('a fire far away lights every finished material and costs nothing while it is out', () => {
  const material = finish(new THREE.MeshStandardMaterial(), createMirageUniforms(), 'fire', {}), shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.ok('uBlaze' in shader.uniforms && 'uBlazeAt' in shader.uniforms);
  assert.ok(shader.fragmentShader.includes('if (uBlaze.r > 0.0)'));
  assert.ok(shader.fragmentShader.indexOf('vec3 blazeWay') > shader.fragmentShader.indexOf('#include <normal_fragment_maps>'));
});

test('the fire in the distance lights leaves in their own dark colour, softly and only once', () => {
  const tone = 'diffuseColor.rgb *= vec3(0.1);', leaves = sourcesOf({ leafy: true, fragment: tone }).fragment, wall = sourcesOf({ fragment: tone }).fragment;
  assert.ok(leaves.indexOf('vec3 blazeWay') > leaves.indexOf(tone) && wall.indexOf('vec3 blazeWay') < wall.indexOf(tone));
  for (const source of [leaves, wall]) assert.equal(source.split('if (uBlaze.r > 0.0)').length, 2);
  assert.ok(leaves.includes('max(length(blazeLeaf), 0.05)') && BLAZE.leaf.gain < 1 && BLAZE.leaf.wrap > 0.2 && BLAZE.leaf.relief < 0.6);
});

function sourcesOf(options: FinishOptions): { readonly vertex: string; readonly fragment: string } {
  const material = finish(new THREE.MeshStandardMaterial(), createMirageUniforms(), 'probe', options);
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  return { vertex: shader.vertexShader, fragment: shader.fragmentShader };
}

test('a fading finish works out both weights and drops the pixels of the other version', () => {
  const { vertex, fragment } = sourcesOf({ fade: 'detail', world: 'both' });
  for (const part of ['attribute vec4 aFade;', 'vFade = fadeFrom > 0.0 ? fadeFrom : fadeTo - 1.0;', 'aFade.w > 0.5 ? sinkLift(turnAway) : aFade.w < -0.5 ? riseLift(turnAway) : 0.0']) assert.ok(vertex.includes(part), part);
  for (const part of ['varying float vFade;', 'fadeNoise < vFade || fadeNoise >= 1.0 + vFade']) assert.ok(fragment.includes(part), part);
  assert.ok(!vertex.includes('attribute float aCut;'));
  const plain = sourcesOf({ world: 'both' });
  assert.ok(plain.vertex.includes('attribute float aCut;') && !plain.vertex.includes('aFade') && !plain.fragment.includes('vFade'));
});

test('what belongs to one world is moved as a whole and never cut into pieces while the world turns', () => {
  for (const [world, lift] of [['day', 'sinkLift(turnAway)'], ['night', 'riseLift(turnAway)']] as const) {
    const { vertex, fragment } = sourcesOf({ world });
    assert.ok(vertex.indexOf(`turnLift = ${lift};`) > vertex.indexOf('#include <project_vertex>'), world);
    assert.ok(!fragment.replace('if (diffuseColor.a <= 0.0) discard;', '').includes('discard'), world);
  }
  const both = sourcesOf({ world: 'both', holds: '-3.0' });
  assert.ok(both.vertex.includes('turnLift = max(turnLift, -3.0);') && both.fragment.includes('if (uTurn >= 1.0 ? vCut > 0.5 : uTurn <= 0.0 && vCut < -0.5) discard;'));
  assert.ok(!sourcesOf({}).vertex.includes('turnLift'));
});

test('the night city has its own haze, which is gone before the car jumps from the bridge and never jumps itself', () => {
  const track = buildTrack(MIRAGE_COAST), { at, reach } = THIN_AIR.city, share = (station: number): number => {
    const { x, z } = sampleAt(track, station);
    return 1 - smoothstep(...reach, Math.hypot(x - at[0], z - at[1]));
  };
  for (let station: number = TURN.nightTo; station <= 1288; station++) assert.ok(share(station) > 0.99, `${station}`);
  assert.equal(share(1530), 0);
  for (let station: number = TURN.nightTo; station < 1530; station++) assert.ok(Math.abs(share(station + 1) - share(station)) < 0.02, `${station}`);
  const { fragment } = sourcesOf({});
  assert.ok(fragment.includes(hazeAt('vMirage')));
  const { fall, thin, low, high } = THIN_AIR.city;
  assert.ok(thin < 0.5 && Math.exp(-120 / fall) < 0.05, 'the tops of the towers stand above it');
  assert.ok(low[0] > low[2] && high[0] < high[2], 'warm over the streets, blue above');
});

const airOf = new Function('depth', 'day', 'city', `const { exp } = Math; return 1 - ${seenThrough('depth', 'day', 'city')};`) as (depth: number, day: number, city: number) => number;
const airShare = (metres: number, night: number, dusk: number, shelter = 0): number => {
  const day = (1 - night) * (1 - shelter);
  return airOf(fogDensityAt(night, dusk) * Math.max(metres - lerp(THIN_AIR.clearMetres, THIN_AIR.day.clearMetres, day), 0), day, 0);
};

test('by day the air softens what is more than a stone\'s throw away, most of all in the middle distance, and never takes half of a mountain\'s own colour', () => {
  for (const dusk of [0, 1]) {
    const share = (metres: number): number => airShare(metres, 0, dusk);
    assert.ok(share(THIN_AIR.day.clearMetres) === 0 && share(45) < 0.03, 'the cars around the player stay clear');
    assert.ok(share(150) > 0.09 && share(150) < 0.18 && share(300) > 0.17 && share(300) < 0.32, `${share(150)} ${share(300)}`);
    assert.ok(share(1000) > share(300) + 0.12 && share(1000) < 0.45 && share(1e5) < 0.45, `${share(1000)} ${share(1e5)}`);
  }
  const { fragment } = sourcesOf({});
  assert.ok(fragment.includes(`- mix(${THIN_AIR.clearMetres}.0, ${THIN_AIR.day.clearMetres}.0, airDay), 0.0)`) && fragment.includes(seenThrough('airDepth', 'airDay', `${cityThick('airLow')} * airCity`)));
});

test('where the night or a tunnel ends the air over the bay goes straight to that of the day, neither thicker nor thinner on the way', () => {
  for (const dusk of [0, 1]) for (const [metres, slack] of [[300, 0.01], [600, 0.03], [1000, 0.02], [1500, 0.05]] as const) {
    const dawn = [airShare(metres, 1, dusk), airShare(metres, 0, dusk)], mouth = [airShare(metres, 0, dusk, 1), airShare(metres, 0, dusk)];
    for (let dark = 0; dark <= 1; dark += 0.02) {
      const turning = airShare(metres, dark, dusk), leaving = airShare(metres, 0, dusk, dark);
      assert.ok(turning < Math.max(...dawn) + slack && turning > Math.min(...dawn) - slack, `${metres} m, night ${dark.toFixed(2)}: ${turning.toFixed(3)} beside ${dawn.map((end) => end.toFixed(3)).join(' and ')}`);
      assert.ok(leaving < Math.max(...mouth) + slack && leaving > Math.min(...mouth) - slack, `${metres} m, shelter ${dark.toFixed(2)}: ${leaving.toFixed(3)} beside ${mouth.map((end) => end.toFixed(3)).join(' and ')}`);
    }
  }
});

test('at night the hills across the bay wear the tone of the painted hills behind them and never glow like mist', () => {
  const { clearMetres, city: { fall, low, high, across } } = THIN_AIR, { near, haze } = NIGHT_HILLS;
  for (const [metres, up] of [[950, 85], [1150, 104], [1260, 100], [1400, 175], [1480, 188]] as const) {
    const foot = Math.exp(-up / fall), far = smoothstep(...across.from, metres - clearMetres), behind = Math.exp(-up / metres * haze.fall);
    for (const part of [0, 1, 2] as const) {
      const air = NIGHT.fog[part] * lerp(lerp(high[part], across.tint[part], far), low[part], foot), painted = lerp(near.dark[part], haze.colour[part], behind);
      assert.ok(air < painted * 1.2 && air > near.dark[part], `${metres} m away, ${up} m up, part ${part}: ${air.toFixed(4)} in front of ${painted.toFixed(4)}`);
    }
  }
  assert.equal(smoothstep(...across.from, 380), 0, 'the towers of the city keep their blue air');
});

test('long shadows stay on the ground until the real sun is gone, and leave without a jump', () => {
  const [from, until] = BAKE.sunGone;
  assert.ok(handOver(from) < 0.35 && until - from > 0.1);
});

test('fully open probes keep directional bounce and live shadows while partial exposure samples the sun', () => {
  const open = shaderOf({ probes: true, open: 1, lit: 'float castHere = probeCast;' }).fragmentShader;
  for (const part of ['probeCast = receiveShadow', 'probeLight(probeSpot, probeWay)', 'probeGlow * PI', 'uProbed * (1.0 - uTurn)', 'castHere = probeCast']) assert.ok(open.includes(part));
  assert.doesNotMatch(open, /probeSun\(probeSpot|\*= probeSeen/);
  assert.match(shaderOf({ probes: true }).fragmentShader, /probeShade = probeSun\(probeSpot, uDusk\),/);
  assert.match(shaderOf({ probes: true, open: 0.6 }).fragmentShader, /mix\(probeSun\(probeSpot, uDusk\), 1\.0, 0\.6\)/);
});

test('fixed bakes keep the dusk and probe inputs needed by each surface and moving bakes keep the transition', () => {
  const day = shaderOf({ baked: true, world: 'day' }).fragmentShader, night = shaderOf({ baked: true, world: 'night' }).fragmentShader;
  assert.ok(day.includes('bakedLight = bakedDay;') && day.includes('mix(vBakeDay.a, vBakeNight.a, uDusk)'));
  assert.ok(night.includes('bakedLight = bakedNight;') && !night.includes('*= bakedSun;'));
  const both = shaderOf({ baked: true, world: 'both' }).fragmentShader;
  assert.ok(both.includes('float bakedTurn = uTurn;') && both.includes('bakedTurn * (2.0 - bakedTurn)') && both.includes('*= bakedSun;'));
  for (const source of [day, night, both]) assert.ok(source.includes('bakedShare = uBaked;') && source.includes('bakedLight * PI * bakedLean'));
});

test('a thin fading thing gives up its light instead of its width', () => {
  const { vertex } = sourcesOf({ fade: 'detail', slim: true });
  assert.ok(vertex.indexOf('transformed *= slimGrow') < vertex.indexOf('vSlim *= 1.0 - fadeFrom'));
});

test('a plant shapes its cut before the holes are punched, its sun after the light and its tone at the very end', () => {
  const { fragment } = sourcesOf({ probes: true, cutout: 'float cutHere = 1.0;', lit: 'float litHere = probeCast;', shown: 'float shownHere = 1.0;' }), at = (text: string): number => {
    const found = fragment.indexOf(text);
    assert.ok(found > 0, text);
    return found;
  };
  assert.ok(at('float cutHere') < at('#include <alphatest_fragment>'));
  assert.ok(at('#include <lights_fragment_maps>') < at('probeCast = 0.0') && at('probeCast = 0.0') < at('float litHere'));
  assert.ok(at('float litHere') < at('float shownHere') && at('float shownHere') < at('#include <opaque_fragment>'));
  const plain = sourcesOf({ probes: true }).fragment;
  for (const chunk of ['#include <alphatest_fragment>', '#include <opaque_fragment>']) assert.equal(plain.split(chunk).length, 2, chunk);
});

test('the edge of a leaf is as wide as one pixel, so its rim is shared out and its middle stays whole', () => {
  const { fragment } = sourcesOf({}), soft = fragment.indexOf('float cutSoft = clamp(fwidth(diffuseColor.a) * 0.5');
  assert.ok(soft > fragment.indexOf('#if defined( ALPHA_TO_COVERAGE )') && soft < fragment.indexOf('#include <alphatest_fragment>'));
  assert.ok(SOFT_CUT.least > 0 && SOFT_CUT.most < 0.5);
});

test('a road under the lamps wears its own marks before it is lit, and its sheen towards the sun stays soft', () => {
  const material = lampLit(new THREE.MeshStandardMaterial(), createMirageUniforms(), 'probe', [0, 1], [1, 1, 1], '', { pars: '', body: 'float wornHere = 1.0;', vertex: { declare: 'attribute float aWorn;', body: 'float wornCorner = aWorn;' } });
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  const { vertexShader: vertex, fragmentShader: fragment } = shader;
  assert.ok(vertex.indexOf('attribute float aWorn;') > 0 && vertex.indexOf('attribute float aWorn;') < vertex.indexOf('float wornCorner = aWorn;'));
  assert.ok(fragment.indexOf('float wornHere') > 0 && fragment.indexOf('float wornHere') < fragment.indexOf('#include <lights_fragment_maps>'));
  assert.ok(fragment.indexOf('#include <lights_fragment_maps>') < fragment.indexOf('float sheenPeak'));
  const { from, soft } = LAMPS.sheen;
  assert.ok(from[1] < from[0] && soft[1] > soft[0], 'a lamp just above the wet road blinds no one');
  assert.ok(fragment.includes(`uShade * smoothstep(${1 - SUN_PATCH.fades[0]}.0, ${1 - SUN_PATCH.fades[1]}.0, vStation.x)`), 'the sun reaches into the tunnel from its exit only');
  const bright = fragment.indexOf(`mirageSun * mix(${ROAD_SUN.day}, 1.0, max(uTurn, uDusk))`);
  assert.ok(bright > fragment.indexOf('float mirageSun') && ROAD_SUN.day > 0.4 && ROAD_SUN.day < 1, 'the asphalt lies darker in the sun than in the photograph it is made of, by day only');
  assert.ok(fragment.includes(`max(uTurn, uDusk)) * mix(vec3(1.0), vec3(${ROAD_SUN.morning.join(', ')}), uMorning * (1.0 - uTurn));`), 'the evening and the night keep their own light on the road');
  const greyer = fragment.indexOf('radiance = mix(vec3(dot(radiance');
  assert.ok(greyer > 0 && greyer < fragment.indexOf('radiance *= mix(vec3(1.0)'), 'the dry road mirrors a blue sky with less of its blue');
  assert.ok(LAMPS.sheen.skyHue > 0 && LAMPS.sheen.skyHue < 1);
});

test('the low morning sun lands on the road about half as orange as on the rocks and just as bright, so the asphalt stays grey', () => {
  const [red, green, blue] = ROAD_SUN.morning, light = (parts: readonly [number, number, number]): number => parts[0] * 0.2126 + parts[1] * 0.7152 + parts[2] * 0.0722;
  const { length } = buildTrack(MIRAGE_COAST), stations = Array.from({ length: Math.floor(length) }, (_, metre) => metre).filter((station) => morningShare(station) > 0);
  assert.ok(stations.filter((station) => morningShare(station) === 1).length > length / 2);
  assert.ok(stations.every((station) => morningShare(station) === 1 || tunnelShelter(station) === 1 || nightShare(station) === 1), 'morning and evening only trade places in the tunnel and at night, where no sun lies on the road');
  for (const station of stations) {
    const { r, g, b } = new THREE.Color(DAY.sunColour).lerp(new THREE.Color(DUSK.sunColour), lowSunWarmth(station)), share = morningShare(station), laid = [r * lerp(1, red, share), g * lerp(1, green, share), b * lerp(1, blue, share)] as const;
    assert.ok(laid[0] > laid[1] && laid[1] > laid[2] && laid[0] / laid[2] < r / b * lerp(1, 0.6, share), `${laid} at ${station}`);
    assert.ok(Math.abs(light(laid) / light([r, g, b]) - 1) < 0.04, `${light(laid)} for ${light([r, g, b])} at ${station}`);
  }
});

const familyOf = (family: Family, ...members: readonly FinishOptions[]): { readonly key: string; readonly vertexShader: string; readonly fragmentShader: string; readonly uniforms: Record<string, THREE.IUniform> }[] => {
  const shared = createMirageUniforms(), materials = members.map((member, i) => finish(new THREE.MeshStandardMaterial(), shared, `${family}-${i}`, { ...member, family }));
  return materials.map((material) => {
    const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    Reflect.apply(material.onBeforeCompile, material, [shader, null]);
    return { ...shader, key: material.customProgramCacheKey() };
  });
};

test('finishes of one family share one text and one program, and a number says which of them is drawn', () => {
  const [stone, wall] = familyOf('walls', { world: 'day', probes: true, open: 0.4, fragment: 'diffuseColor.rgb *= 0.5;' }, { world: 'night', probes: true, open: 0.9, indoor: true });
  assert.ok(stone && wall);
  assert.equal(stone.key, wall.key);
  assert.equal(stone.vertexShader, wall.vertexShader);
  assert.equal(stone.fragmentShader, wall.fragmentShader);
  assert.deepEqual(Object.keys(stone.uniforms).sort(), Object.keys(wall.uniforms).sort());
  const read = ({ uniforms }: typeof stone): unknown[] => ['uKind', 'uKinInside', 'uKinCap', 'uKinOpen', 'uKinFixed'].map((name) => uniforms[name]?.value);
  assert.deepEqual(read(stone), [0, 0, 0.8, 0.4, 0]);
  assert.deepEqual(read(wall), [1, 1, 6, 0.9, 1]);
  assert.ok(stone.fragmentShader.includes('mix(probeSun(probeSpot, uDusk), 1.0, uKinOpen)'));
  assert.match(stone.fragmentShader, /if \(uKind == 0\) \{\ndiffuseColor\.rgb \*= 0\.5;\n\}/);
});

test('a finish without a family, or alone in one, is written without any choice in it', () => {
  const options: FinishOptions = { world: 'day', probes: true, open: 0.4, fragment: 'diffuseColor.rgb *= 0.5;' }, [alone] = familyOf('horns', options), plain = shaderOf(options);
  assert.ok(alone);
  assert.equal(alone.fragmentShader, plain.fragmentShader);
  assert.equal(alone.vertexShader, plain.vertexShader);
  assert.doesNotMatch(plain.fragmentShader + plain.vertexShader, /uKin/);
});

test('a finish never holds on to a picture that only another one of its family reads', () => {
  const picture = new THREE.Texture(), [first, second] = familyOf('painted', { declare: 'uniform sampler2D tOwn;', uniforms: { tOwn: { value: picture } }, fragment: 'diffuseColor.rgb *= texture2D(tOwn, vec2(0.5)).rgb;' }, { fragment: 'diffuseColor.rgb *= 0.5;' });
  assert.equal(first?.uniforms.tOwn?.value, picture);
  assert.equal(second?.uniforms.tOwn?.value, null);
});

test('a wide smooth surface can ask for a limit that keeps the colour of a strong lamp', () => {
  const warm = [40, 25.6, 12.8] as const, cap = 0.8, peak = Math.max(...warm), held = warm.map((part) => part * cap / Math.max(cap, peak)), cut = warm.map((part) => Math.min(part, cap));
  assert.deepEqual(cut, [cap, cap, cap], 'cut channel by channel, the middle of a warm glint turns pale');
  held.forEach((part, k) => assert.ok(Math.abs(part - cap * (warm[k] ?? 0) / peak) < 1e-9));
  const plain = shaderOf({ fragment: 'diffuseColor.rgb *= 0.5;' }).fragmentShader, kept = shaderOf({ fragment: 'diffuseColor.rgb *= 0.5;', keepsHue: true }).fragmentShader;
  assert.ok(plain.includes(GLINT.channels('0.8')) && !plain.includes(GLINT.hue('0.8')));
  assert.ok(kept.includes(GLINT.hue('0.8')) && !kept.includes(GLINT.channels('0.8')));
});
