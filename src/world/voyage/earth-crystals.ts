import * as THREE from 'three';
import { glslNumber as n, glslVector as v } from '../mirage/glsl.ts';
import { pipeMaterial, roomSkin } from './earth-bore.ts';
import { CAVE, HABITS, HUES, plantCave, wallTold, type Garden, type Gem } from './earth-cave.ts';
import { gemMesh, gemShape, PLANES, type GemShape, type Plane } from './earth-gems.ts';
import { COMMON_GLSL, THROUGH_AIR, type EarthUniforms } from './earth-glsl.ts';
import { CAVE_LEAN, ROOMS, sowing } from './earth-plan.ts';
import type { RockPictures } from './earth-strata.ts';
import { buildPipe, showPipe } from './earth-tube.ts';
import { basisAt, besidePath, freshBasis, mirrored, type RealmTools } from './realm.ts';
import { litByVoyage } from './voyage-light.ts';

export const GEM_LOOK = {
  bend: 1.52,
  bounces: [2, 1],
  body: { clear: 0.064, frosted: 0.15, share: 0.28, rough: [0.12, 0.32], rock: [0.1, 0.075, 0.055] },
  milk: { haze: 0.24, uneven: [0.38, 1.15], front: 0.085, holds: 0.15, air: 0.9, least: 0.006, shown: [0.5, 0.95], deep: 0.6 },
  back: { aside: 0.12, through: 0.9, tight: 5, blocks: 1.5, catches: 2.6 },
  veil: { satin: [0.21, 0.011], cloud: [0.034, 0.13], share: 0.4, edge: [0.28, 0.76] },
  crack: { every: 4.3, thin: 0.018, gain: 0.86 },
  ridge: { sharp: 18, gain: 0.45 },
  rim: { wide: 0.039, pixels: 1.02, bend: 0.5, front: 0.07, back: 0.52, least: 0.042, broken: [0.45, 1.25], grain: [0.23, 0.09] },
  around: { air: 1.2, heart: 0.05, tight: 12 },
  fresnel: { least: 0.04, power: 4.2, gain: 1.3 },
  flash: { gain: 0.1, tight: 64, flood: 4 },
  foot: 1.6,
  prism: { stripe: 0.245, hue: [0.18, 0.57, 0.68], floor: 0.46, core: 0.72, side: 0.24, shine: 0.24 },
} as const;

const { body, milk, back, veil, prism, crack, ridge, rim, fresnel, around, flash } = GEM_LOOK;

const VERTEX_PARS = `attribute vec3 aGem, aDark, aShine;
varying vec3 vGem, vGemRay, vGemX, vGemY, vGemZ, vGemKind, vDark, vShine;`;

const VERTEX = `mat3 gemTurn = mat3(modelMatrix) * mat3(instanceMatrix);
vec3 gemSee = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz - cameraPosition;
vGem = position;
vGemKind = aGem;
vDark = aDark;
vShine = aShine;
vGemX = gemTurn[0];
vGemY = gemTurn[1];
vGemZ = gemTurn[2];
vGemRay = vec3(dot(vGemX, gemSee) / max(dot(vGemX, vGemX), 0.00001), dot(vGemY, gemSee) / max(dot(vGemY, vGemY), 0.00001), dot(vGemZ, gemSee) / max(dot(vGemZ, vGemZ), 0.00001));`;

const FRAGMENT_PARS = `varying vec3 vGem, vGemRay, vGemX, vGemY, vGemZ, vGemKind, vDark, vShine;
uniform vec4 uPlane[${PLANES}];
${COMMON_GLSL}
vec3 gemHeart[3], gemHeartWay[3];
float gemLod = 0.0;
vec3 gemOut(vec3 way){ return normalize(vGemX * way.x + vGemY * way.y + vGemZ * way.z); }
vec3 gemAround(vec3 way){
  vec3 seen = airColour(way) * ${n(around.air)};
  for (int i = 0; i < 3; i++) seen += gemHeart[i] * pow(max(dot(way, gemHeartWay[i]), 0.0), ${n(around.tight)}) * ${n(around.heart)};
  return seen;
}
float gemVeil(vec3 at){
  float satin = textureLod(tGrain, vec2((at.x + at.y * 0.61) * ${n(veil.satin[0])}, at.z * ${n(veil.satin[1])}) + vGemKind.x * 7.13, gemLod).g;
  float cloud = textureLod(tGrain, vec2(at.z * ${n(veil.cloud[0])} + at.y * 0.05, (at.x - at.y * 0.4) * ${n(veil.cloud[1])}) + vGemKind.x * 3.37, gemLod).r;
  return smoothstep(${n(veil.edge[0])}, ${n(veil.edge[1])}, mix(cloud, satin, ${n(veil.share)}));
}`;

const COLOUR = `float gemNear = 1000.0, gemNext = 1000.0, gemWhich = 0.0;
vec3 gemFace = vec3(0.0, 0.0, 1.0), gemOther = gemFace;
for (int i = 0; i < ${PLANES}; i++) {
  float left = uPlane[i].w - dot(vGem, uPlane[i].xyz);
  if (left < gemNear) { gemNext = gemNear; gemOther = gemFace; gemNear = left; gemFace = uPlane[i].xyz; gemWhich = float(i); }
  else if (left < gemNext) { gemNext = left; gemOther = uPlane[i].xyz; }
}
float gemWide = max(${n(rim.wide)}, fwidth(gemNext) * ${n(rim.pixels)}), gemRim = (1.0 - smoothstep(0.0, gemWide, gemNext)) * min(1.0, ${n(rim.wide)} * 2.5 / gemWide), gemFrost = step(${n(1 - body.share)}, speck(vec2(gemWhich * 1.73 + 0.4, floor(vGemKind.x * 977.0)))), gemFoot = 1.0 - smoothstep(0.0, ${n(GEM_LOOK.foot)}, vGem.z);
diffuseColor.rgb = mix(vShine * mix(${n(body.clear)}, ${n(body.frosted)}, gemFrost), ${v(body.rock)}, gemFoot);`;

const NORMAL = `normal = normalize(normal + (viewMatrix * vec4(gemOut(gemOther), 0.0)).xyz * gemRim * ${n(rim.bend)});`;

const glowOf = (bounces: number): string => `vec3 gemSee = normalize(vGemRay), gemWay = refract(gemSee, gemFace, ${n(1 / GEM_LOOK.bend)}), gemAt = vGem, gemLight = vec3(0.0), gemClear = vec3(1.0);
vec3 gemWorld = normalize(vVoyage - cameraPosition), gemOutside = gemOut(gemFace), lampWay, gemFront = vec3(0.0), gemFlash = vec3(0.0), gemBack = vec3(0.0);
gemLod = clamp(log2(max(length(fwidth(vGem.xy)), 0.0001) * ${n(512 * veil.satin[0])}), 0.0, 6.0);
for (int side = 0; side < 2; side++) {
  vec3 found = craftLamp(vVoyage, float(side) * 2.0 - 1.0, lampWay);
  gemFront += found;
  gemFlash += found * pow(max(dot(gemOutside, normalize(lampWay - gemWorld)), 0.0), ${n(flash.tight)});
}
for (int i = 1; i < 3; i++) {
  vec3 found = glowLight(i, vVoyage, lampWay);
  gemFront += found;
  gemFlash += found * pow(max(dot(gemOutside, normalize(lampWay - gemWorld)), 0.0), ${n(flash.tight)}) * ${n(flash.flood)};
}
for (int i = 0; i < 3; i++) {
  gemHeart[i] = glowLight(i + 3, vVoyage, gemHeartWay[i]);
  gemBack += gemHeart[i] * (${n(back.aside)} + ${n(back.through)} * pow(max(dot(gemWorld, gemHeartWay[i]), 0.0), ${n(back.tight)}));
}
gemFront /= 1.0 + gemFront * ${n(milk.holds)};
vec3 gemMilk = vShine * (gemFront * ${n(milk.front)} + airColour(gemWorld) * ${n(milk.air)} + ${n(milk.least)});
for (int bounce = 0; bounce < ${bounces}; bounce++) {
  float run = 1000.0, after = 1000.0;
  vec3 wall = vec3(0.0, 0.0, 1.0);
  for (int i = 0; i < ${PLANES}; i++) {
    float toward = dot(gemWay, uPlane[i].xyz);
    if (toward < 0.0005) continue;
    float far = (uPlane[i].w - dot(gemAt, uPlane[i].xyz)) / toward;
    if (far < run) { after = run; run = far; wall = uPlane[i].xyz; }
    else after = min(after, far);
  }
  run = clamp(run, 0.0, 40.0);
  vec3 middle = gemAt + gemWay * min(run, 1.0) * ${n(milk.deep)};
  float metres = run * vGemKind.z, cloudy = gemVeil(middle), filled = 1.0 - exp(-metres * ${n(milk.haze)} * mix(${milk.uneven.map(n).join(', ')}, cloudy)), broken = abs(fract(dot(middle, vec3(0.37, 0.52, 0.31)) / ${n(crack.every)} + vGemKind.x * 9.0) - 0.5);
  gemLight += gemClear * filled * gemMilk * (mix(${milk.shown.map(n).join(', ')}, cloudy) + (1.0 - smoothstep(0.0, ${n(crack.thin)}, broken)) * cloudy * ${n(crack.gain)});
  gemLight += gemClear * vShine * gemBack * exp(-metres * ${n(back.blocks)}) * (1.0 - exp(-metres * ${n(back.catches)}));
  gemClear *= exp(-vDark * metres) * (1.0 - filled);
  gemAt += gemWay * run;
  gemLight += gemClear * exp(-max(after - run, 0.0) * ${n(ridge.sharp)}) * (gemMilk * 1.5 + vShine * gemBack * 0.4) * ${n(ridge.gain)};
  if (wall.z < -0.9) gemClear = vec3(0.0);
  vec3 leaves = refract(gemWay, -wall, ${n(GEM_LOOK.bend)});
  float open = dot(leaves, leaves) > 0.0 ? 1.0 - 0.92 * pow(max(1.0 - abs(dot(gemWay, wall)), 0.0), 3.0) : 0.0;
  if (open > 0.0) gemLight += gemClear * open * gemAround(gemOut(leaves));
  gemClear *= 1.0 - open;
  gemWay = reflect(gemWay, wall);
}
float gemMirror = ${n(fresnel.least)} + ${n(1 - fresnel.least)} * pow(max(1.0 - max(dot(-gemSee, gemFace), 0.0), 0.0), ${n(fresnel.power)}), gemBroken = mix(${n(rim.broken[0])}, ${n(rim.broken[1])}, smoothstep(0.3, 0.72, textureLod(tGrain, vec2(vGem.z * ${n(rim.grain[0])} + vGemKind.x * 5.0, gemWhich * ${n(rim.grain[1])} + vGemKind.x), 1.0).r));
totalEmissiveRadiance += gemLight * (1.0 - gemMirror) + gemAround(reflect(gemWorld, gemOutside)) * gemMirror * ${n(fresnel.gain)} + gemFlash * ${n(flash.gain)} * (0.4 + gemMirror);
totalEmissiveRadiance += gemRim * gemBroken * vShine * (gemFront * ${n(rim.front)} + gemBack * ${n(rim.back)} + ${n(rim.least)});
float gemDepth = smoothstep(0.0, 1.0, dot(-gemSee, gemFace));
vec3 gemReflected = reflect(gemWorld, gemOutside);
float gemBand = abs(dot(gemReflected, normalize(vec3(-0.74, 0.33, 0.72))));
float gemStripe = smoothstep(1.0 - ${n(prism.stripe)}, 1.0, gemBand);
float gemCut = ${n(prism.floor)} + ${n(prism.core)} * gemStripe + ${n(prism.side)} * gemFace.z;
diffuseColor.rgb *= gemCut;
totalEmissiveRadiance *= mix(vShine, vec3(1.0), 0.24 + gemMirror * 0.6) * gemCut;
totalEmissiveRadiance += gemStripe * ${n(prism.shine)} * mix(vShine, ${v(prism.hue)}, 0.24);
totalEmissiveRadiance += vShine * vShine * (0.012 + 0.065 * (1.0 - gemDepth)) * (1.0 - gemFrost * 0.55);
totalEmissiveRadiance *= 1.0 - gemFoot * 0.78;`;

function gemMaterial(uniforms: EarthUniforms, { planes }: GemShape, light: boolean): THREE.MeshStandardMaterial {
  const bounces = GEM_LOOK.bounces[light ? 1 : 0];
  return litByVoyage(new THREE.MeshStandardMaterial({ roughness: 0.15, metalness: 0, fog: false }), uniforms, {
    key: `earth-gem-${bounces}`,
    uniforms: { ...uniforms, uLamps: uniforms.uRockLamps, uPlane: { value: Array.from({ length: PLANES }, (_, i) => new THREE.Vector4(...(planes[i] ?? [0, 0, 1, 1000]))) } },
    vertexPars: VERTEX_PARS,
    vertex: VERTEX,
    fragmentPars: FRAGMENT_PARS,
    colour: COLOUR,
    rough: `roughnessFactor = mix(${n(body.rough[0])}, ${n(body.rough[1])}, max(gemFrost, gemFoot));`,
    normal: NORMAL,
    glow: glowOf(bounces),
    last: THROUGH_AIR,
  });
}

export function planeGeometry(planes: readonly Plane[]): THREE.BufferGeometry {
  const { places, normals } = gemMesh(planes), geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

const PER_STEP = 220, SHAPE_SEED = 19, SPANS = 3;

function* plantGems(tools: RealmTools, materials: readonly THREE.Material[], shapes: readonly GemShape[], gems: readonly Gem[], name: string): Generator<void, THREE.Group> {
  const group = new THREE.Group(), basis = basisAt(tools.path, CAVE.seat, 'down', freshBasis()), turn = new THREE.Matrix4(), at = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), { from, to } = ROOMS.crystals;
  group.name = name;
  for (const [i, shape] of shapes.entries()) {
    const material = materials[i], span = (gem: Gem): number => Math.min(SPANS - 1, Math.floor((gem.z - from) / (to - from) * SPANS));
    if (!material) continue;
    for (let part = 0; part < SPANS; part++) {
      const own = gems.filter((gem) => gem.shape === i && span(gem) === part);
      if (own.length === 0) continue;
      const mesh = new THREE.InstancedMesh(planeGeometry(shape.planes), material, own.length), kinds = new Float32Array(own.length * 3), darks = new Float32Array(own.length * 3), shines = new Float32Array(own.length * 3);
      for (const [k, gem] of own.entries()) {
        z.copy(basis.left).multiplyScalar(gem.dx).addScaledVector(basis.up, gem.dy).addScaledVector(basis.forward, gem.dz).normalize();
        x.crossVectors(Math.abs(gem.dz) < 0.8 ? basis.forward : basis.left, z).normalize().applyAxisAngle(z, gem.spin);
        y.crossVectors(z, x).normalize();
        besidePath(basis, gem.x, gem.y, gem.z - CAVE.seat, at);
        turn.makeBasis(x.multiplyScalar(gem.thick), y.multiplyScalar(gem.thick), z.multiplyScalar(gem.tall / shape.tall)).setPosition(at);
        mesh.setMatrixAt(k, turn);
        const { dark, shine } = HUES[gem.hue];
        kinds.set([gem.seed, gem.tall, gem.thick], k * 3);
        darks.set(dark, k * 3);
        shines.set(shine, k * 3);
        if (k % PER_STEP === PER_STEP - 1) yield;
      }
      mesh.geometry.setAttribute('aGem', new THREE.InstancedBufferAttribute(kinds, 3));
      mesh.geometry.setAttribute('aDark', new THREE.InstancedBufferAttribute(darks, 3));
      mesh.geometry.setAttribute('aShine', new THREE.InstancedBufferAttribute(shines, 3));
      mesh.name = `${name} ${i}.${part}`;
      mesh.computeBoundingSphere();
      group.add(mesh);
      yield;
    }
  }
  return group;
}

const SHONE_ROWS = 170;

function* shineOnWall(parts: readonly THREE.BufferGeometry[], tools: RealmTools, roots: Garden['roots']): Generator<void, void> {
  const { point, left, up, forward } = basisAt(tools.path, CAVE.seat, 'down', freshBasis()), away = new THREE.Vector3(), light: [number, number, number] = [0, 0, 0];
  for (const geometry of parts) {
    const place = geometry.getAttribute('position'), shine = new Float32Array(place.count * 3);
    for (let i = 0; i < place.count; i++) {
      away.fromBufferAttribute(place, i).sub(point);
      wallTold(away.dot(left), away.dot(up), away.dot(forward) + CAVE.seat, roots, light);
      shine.set(light, i * 3);
      if (i % SHONE_ROWS === SHONE_ROWS - 1) yield;
    }
    geometry.setAttribute('aShine', new THREE.BufferAttribute(shine, 3));
    yield;
  }
}

export async function* buildCrystals(tools: RealmTools, uniforms: EarthUniforms, rocks: RockPictures): AsyncGenerator<void, THREE.Group> {
  const group = new THREE.Group(), roll = sowing(SHAPE_SEED), shapes = HABITS.map((habit) => gemShape(roll, habit)), materials = shapes.map((shape) => gemMaterial(uniforms, shape, tools.light));
  group.name = 'Crystal cave';
  yield;
  const { roots, great, small } = yield* plantCave(tools.light ? 0.4 : 1);
  group.add(mirrored(yield* plantGems(tools, materials, shapes, great, 'Great crystals')));
  group.add(yield* plantGems(tools, materials, shapes, small, 'Small crystals'));
  const { from, to } = ROOMS.crystals, wall = yield* buildPipe(tools.path, { half: 'down', from, to, step: tools.light ? 3.2 : 1.7, around: tools.light ? 72 : 116, rings: 26, skin: roomSkin(ROOMS.crystals) });
  yield* shineOnWall(wall, tools, roots);
  group.add(mirrored(showPipe(wall, pipeMaterial(uniforms, rocks, 'shone', CAVE_LEAN), 'Cave wall')));
  return group;
}
