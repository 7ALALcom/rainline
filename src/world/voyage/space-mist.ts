import * as THREE from 'three';
import { clamp, smoothstep } from '../../../sim/math.ts';
import { HOLDS_VEIL } from '../../fx/craft-light.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import type { Basis } from './realm.ts';

type Rgb = readonly [number, number, number];

export const MIST = {
  depth: 11.5,
  behind: 7,
  cards: { desktop: 8, phone: 5 },
  spacing: 4.6,
  tiles: [61, 17],
  shares: [0.62, 0.38],
  near: [0.6, 6],
  far: 0.22,
  slant: [60, 150],
  steepest: 0.05,
  cut: [1.05, 0.06],
  soft: 0.46,
  thick: 0.8,
  whole: [0.84, 1],
  opens: [1.9, 3],
  texels: 1024,
  wander: [0.7548777, 0.5698403],
  lit: { middle: 0.42, turned: 0.46, relief: 0.85 },
  glare: { power: 5, share: 0.35 },
} as const;

export interface MistLook {
  readonly bright: Rgb;
  readonly shade: Rgb;
}

export interface MistView {
  readonly v: number;
  readonly eye: THREE.Vector3;
  readonly basis: Basis;
  readonly sun: THREE.Vector3;
}

const { tiles, shares, cut, lit, glare, near, slant } = MIST;

const VERTEX = `varying vec3 vWay;
void main(){
  vec4 far = inverse(projectionMatrix) * vec4(position.xy, 0.0, 1.0), clip = projectionMatrix * vec4(0.0, 0.0, ${number(-MIST.depth)}, 1.0);
  vWay = transpose(mat3(viewMatrix)) * (far.xyz / far.w);
  gl_Position = vec4(position.xy * clip.w, clip.z, clip.w);
}`;

const FRAGMENT = `uniform sampler2D tDeck;
uniform vec3 uSun, uBright, uShade, uAlong, uSide, uOver;
uniform vec2 uEye;
uniform float uFirst, uCard, uHole, uWhole, uAhead[CARDS], uBehind[CARDS];
varying vec3 vWay;
vec3 wispAt(vec2 on, float tile, vec2 shift, float fan){ return textureLod(tDeck, on / tile + shift, log2(max(fan / tile * ${number(MIST.texels)}, 1.0))).rgb; }
void main(){
  vec3 way = normalize(vWay), gathered = vec3(0.0);
  float slope = dot(way, uAlong), steep = max(abs(slope), ${number(MIST.steepest)}), left = 1.0, toSun = dot(way, uSun);
  bool ahead = slope > 0.0;
  vec2 across = vec2(dot(way, uSide), dot(way, uOver)) / steep;
  float fan = max(length(dFdx(across)), length(dFdy(across))), shine = pow(max(toSun, 0.0), ${number(glare.power)}) * ${number(glare.share)};
  for (int i = 0; i < CARDS; i++) {
    float cover = ahead ? uAhead[i] : uBehind[i];
    if (cover <= 0.0) continue;
    float far = (ahead ? uFirst : ${number(MIST.spacing)} - uFirst) + float(i) * ${number(MIST.spacing)}, card = uCard + (ahead ? float(i) : -1.0 - float(i)), metres = far / steep;
    float reach = smoothstep(${number(near[0])}, ${number(near[1])}, metres) * (1.0 - smoothstep(${number(MIST.far)} * CARDS_LONG, CARDS_LONG, far)) * (1.0 - smoothstep(${number(slant[0])}, ${number(slant[1])}, metres));
    if (reach <= 0.0) continue;
    vec2 on = uEye + across * far, shift = fract(card * ${vector(MIST.wander)});
    vec3 broad = wispAt(on, ${number(tiles[0])}, shift, fan * far), fine = wispAt(on.yx, ${number(tiles[1])}, shift.yx, fan * far);
    float low = mix(${number(cut[0])}, ${number(cut[1])}, cover), open = uHole <= 0.0 ? 1.0 : smoothstep(uHole, uHole * ${number(MIST.opens[0])} + ${number(MIST.opens[1])}, length(on));
    float thick = smoothstep(low, low + ${number(MIST.soft)}, broad.r * ${number(shares[0])} + fine.r * ${number(shares[1])}) * ${number(MIST.thick)} * reach * open;
    gathered += left * thick * mix(uShade, uBright, clamp(${number(lit.middle)} + ${number(lit.turned)} * toSun + (broad.g * 0.6 + fine.g * 0.4 - 0.4) * ${number(lit.relief)} + shine, 0.0, 1.0));
    left *= 1.0 - thick;
  }
  gathered += left * uWhole * mix(uShade, uBright, clamp(${number(lit.middle)} + ${number(lit.turned)} * toSun + shine, 0.0, 1.0));
  left *= 1.0 - uWhole;
  gl_FragColor = vec4(gathered, 1.0 - left);
}`;

export function buildMist(deck: THREE.Texture, { bright, shade }: MistLook, order: number, light: boolean): { readonly mesh: THREE.Mesh; show(view: MistView, coverAt: (v: number) => number, hole?: number): void } {
  const cards = light ? MIST.cards.phone : MIST.cards.desktop, { spacing } = MIST, ahead = new Float32Array(cards), behind = new Float32Array(cards), off = new THREE.Vector3();
  const uniforms = {
    tDeck: { value: deck }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uBright: { value: new THREE.Vector3(...bright) }, uShade: { value: new THREE.Vector3(...shade) }, uAlong: { value: new THREE.Vector3(0, 1, 0) }, uSide: { value: new THREE.Vector3(1, 0, 0) }, uOver: { value: new THREE.Vector3(0, 0, 1) },
    uEye: { value: new THREE.Vector2() }, uFirst: { value: 0 }, uCard: { value: 0 }, uHole: { value: 0 }, uWhole: { value: 0 }, uAhead: { value: ahead }, uBehind: { value: behind },
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, defines: { CARDS: cards, CARDS_LONG: number(cards * spacing) }, ...HOLDS_VEIL }));
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  mesh.name = 'Racing clouds';
  return {
    mesh,
    show({ v, eye, basis, sun }, coverAt, hole = 0) {
      off.copy(eye).sub(basis.point);
      const at = v + MIST.behind + off.dot(basis.forward), next = Math.floor(at / spacing) + 1;
      let most = 0;
      for (let i = 0; i < cards; i++) {
        ahead[i] = clamp(coverAt((next + i) * spacing), 0, 1);
        behind[i] = clamp(coverAt((next - 1 - i) * spacing), 0, 1);
        most = Math.max(most, ahead[i] ?? 0, behind[i] ?? 0);
      }
      const here = clamp(coverAt(at), 0, 1);
      mesh.visible = most > 0 || here > 0;
      if (!mesh.visible) return;
      uniforms.uWhole.value = hole > 0 ? 0 : smoothstep(MIST.whole[0], MIST.whole[1], here);
      uniforms.uFirst.value = next * spacing - at;
      uniforms.uCard.value = next;
      uniforms.uHole.value = hole;
      uniforms.uEye.value.set(off.dot(basis.left), off.dot(basis.up));
      uniforms.uAlong.value.copy(basis.forward);
      uniforms.uSide.value.copy(basis.left);
      uniforms.uOver.value.copy(basis.up);
      uniforms.uSun.value.copy(sun);
    },
  };
}
