import * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { between, seededRandom, type Random } from '../random.ts';
import { BURST, BURST_GLSL, FLASHES, type BurstUniforms } from './space-burst.ts';
import { ADDS_LIGHT } from './space-lights-on.ts';

export const BOLTS = {
  seed: 1752,
  splits: 6,
  tall: [12, 19],
  turns: [0.28, 0.66],
  jag: { turn: 0.17, high: 2.6, out: 0.75, keeps: 0.56 },
  branches: { chance: 0.1, share: [0.22, 0.6], splits: 4, thin: 0.42, turn: 0.4, high: 8 },
  out: BURST.flash.out,
  wide: 0.05,
  glow: { wide: 9, share: 0.022 },
  least: 0.00095,
  colour: [0.7, 0.86, 1],
  bright: 7.5,
} as const;

type Bead = readonly [turn: number, high: number, out: number];
export interface BoltPiece { readonly from: Bead; readonly to: Bead; readonly wide: number; readonly bolt: number }

function jagged(from: Bead, to: Bead, splits: number, random: Random): Bead[] {
  const { jag } = BOLTS;
  let beads: Bead[] = [from, to], reach = 1;
  for (let round = 0; round < splits; round++) {
    const finer: Bead[] = [];
    beads.forEach((bead, i) => {
      const next = beads[i + 1];
      finer.push(bead);
      if (next) finer.push([lerp(bead[0], next[0], 0.5) + between(random, -1, 1) * jag.turn * reach, lerp(bead[1], next[1], 0.5) + between(random, -1, 1) * jag.high * reach, lerp(bead[2], next[2], 0.5) + between(random, -1, 1) * jag.out * reach]);
    });
    beads = finer;
    reach *= jag.keeps;
  }
  return beads;
}

export function boltPieces(): readonly BoltPiece[] {
  const random = seededRandom(BOLTS.seed), pieces: BoltPiece[] = [], { tall, turns, branches, out, splits } = BOLTS;
  const lay = (beads: readonly Bead[], wide: number, bolt: number): void => {
    beads.forEach((from, i) => {
      const to = beads[i + 1];
      if (to) pieces.push({ from, to, bolt, wide: wide * lerp(1, 0.45, i / beads.length) });
    });
  };
  BURST.flashes.forEach(({ turn, high }, bolt) => {
    const reach = between(random, tall[0], tall[1]), lean = between(random, turns[0], turns[1]) * (random() < 0.5 ? -1 : 1), trunk = jagged([turn - lean / 2, high + reach / 2, out], [turn + lean / 2, high - reach / 2, out], splits, random);
    lay(trunk, 1, bolt);
    trunk.forEach((bead) => {
      if (random() > branches.chance) return;
      const share = between(random, branches.share[0], branches.share[1]);
      lay(jagged(bead, [bead[0] + between(random, -1, 1) * branches.turn, bead[1] - branches.high * share * 2, out], branches.splits, random), branches.thin * share * 2, bolt);
    });
  });
  return pieces;
}

const VERTEX = `attribute vec3 aFrom;
attribute vec3 aTo;
attribute vec2 aOwn;
${BURST_GLSL}
varying vec2 vAt;
varying float vBright;
vec3 beadAt(vec3 bead){
  vec3 place = AXIS + outAt(bead.x) * bead.z;
  place.y = bead.y + ${number(BURST.starts)} + uRise;
  return place + TO_COURSE * bentAt(place.y);
}
void main(){
  vec3 from = beadAt(aFrom), to = beadAt(aTo), middle = mix(from, to, position.y), along = to - from, view = cameraPosition - middle;
  float metres = max(length(view), 0.01);
  along /= max(length(along), 0.001);
  vec3 across = cross(along, view / metres);
  across /= max(length(across), 0.1);
  float real = ${number(BOLTS.wide)} * aOwn.x, wide = max(real, metres * ${number(BOLTS.least)}) * ${number(BOLTS.glow.wide)};
  vAt = vec2(position.x, 0.0);
  vBright = uFlash[int(aOwn.y + 0.5)] * min(1.0, 0.35 + real * ${number(BOLTS.glow.wide)} / wide);
  gl_Position = projectionMatrix * viewMatrix * vec4(nearer(middle + across * position.x * wide), 1.0);
}`;

const FRAGMENT = `varying vec2 vAt;
varying float vBright;
void main(){
  float x = abs(vAt.x), edge = max(1.0 - x, 0.0), core = 1.0 - smoothstep(${number(0.35 / BOLTS.glow.wide)}, ${number(1 / BOLTS.glow.wide)}, x);
  gl_FragColor = vec4((mix(${vector(BOLTS.colour)}, vec3(1.0), core * 0.7) * core + ${vector(BOLTS.colour)} * edge * edge * edge * ${number(BOLTS.glow.share)}) * vBright * ${number(BOLTS.bright)}, 0.0);
}`;

export function buildBolts(uniforms: BurstUniforms): { readonly mesh: THREE.Mesh; update(): void } {
  const pieces = boltPieces(), geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('aFrom', new THREE.InstancedBufferAttribute(new Float32Array(pieces.flatMap(({ from }) => [...from])), 3));
  geometry.setAttribute('aTo', new THREE.InstancedBufferAttribute(new Float32Array(pieces.flatMap(({ to }) => [...to])), 3));
  geometry.setAttribute('aOwn', new THREE.InstancedBufferAttribute(new Float32Array(pieces.flatMap(({ wide, bolt }) => [wide, bolt])), 2));
  geometry.instanceCount = pieces.length;
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms: { ...uniforms }, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide, ...ADDS_LIGHT }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 24;
  mesh.name = 'Lightning in the ash';
  return {
    mesh,
    update() {
      let most = 0;
      for (let i = 0; i < FLASHES; i++) most = Math.max(most, uniforms.uFlash.value[i] ?? 0);
      mesh.visible = most > 0;
    },
  };
}
