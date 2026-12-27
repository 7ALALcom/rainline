import * as THREE from 'three';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { THREE_WAY_GLSL } from './sea-glsl.ts';
import { underWater, type Sea } from './sea-water.ts';
import type { VoyageShader } from './voyage-light.ts';

export const SKIN = {
  reef: { tile: 3.9, bump: 1, tones: [0.72, 1.28] },
  spread: { broad: 9.1, fine: 3.3, edge: [0.4, 0.6], up: 0.2 },
  foot: { high: [0.05, 0.95], colour: [0.25, 0.23, 0.187] },
  wall: { tile: 2.75, bump: 1.05, tint: [0.92, 0.9, 0.82], mean: 0.245 },
  boulder: { tile: 2.2, bump: 0.8, colour: [0.24, 0.215, 0.17] },
} as const;

const { reef, spread, foot, wall } = SKIN;

export interface SkinPictures {
  readonly reef: THREE.Texture;
  readonly reefBump: THREE.Texture;
  readonly wall: THREE.Texture;
  readonly wallBump: THREE.Texture;
}

export const SKIN_PARS = `uniform sampler2D tReef, tReefBump, tWall, tWallBump;
${THREE_WAY_GLSL}
vec3 skinFacing, skinBump = vec3(0.0);
float skinRough = 0.92;
vec3 overgrown(vec3 colour, vec3 place, vec3 share, float much){
  vec3 broad = mottled(place / ${number(spread.broad)}), fine = mottled(place.zyx / ${number(spread.fine)});
  float cover = smoothstep(${spread.edge.map(number).join(', ')}, broad.g * 0.6 + fine.b * 0.24 + (much - 0.5) * 0.8 + ${number(spread.up)} * max(skinFacing.y, 0.0));
  vec3 life = threeWay(tReef, place / ${number(reef.tile)}, share).rgb * mix(${reef.tones.map(number).join(', ')}, broad.r);
  skinBump = mix(skinBump, threeBump(tReefBump, place / ${number(reef.tile)}, share, ${number(reef.bump)}), cover);
  return mix(colour, life, cover);
}
vec3 sandedFoot(vec3 colour, vec3 place, float above){
  float sandy = 1.0 - smoothstep(${foot.high.map(number).join(', ')}, above + (mottled(place / 2.7).g - 0.5) * 0.9);
  skinBump *= 1.0 - sandy;
  return mix(colour, ${vector(foot.colour)}, sandy * 0.9);
}
vec3 rubbleWall(vec3 place, vec3 share){
  skinBump = threeBump(tWallBump, place / ${number(wall.tile)}, share, ${number(wall.bump)});
  return threeWay(tWall, place / ${number(wall.tile)}, share).rgb * ${vector(wall.tint)} * mix(0.65, 1.15, mottled(place / 5.7).r);
}`;

export const skinTextures = ({ reef: life, reefBump, wall: stone, wallBump }: SkinPictures): Readonly<Record<string, THREE.IUniform<THREE.Texture>>> => ({ tReef: { value: life }, tReefBump: { value: reefBump }, tWall: { value: stone }, tWallBump: { value: wallBump } });

export interface SkinShader extends Pick<VoyageShader, 'key' | 'uniforms' | 'vertexPars' | 'vertex' | 'glow'> {
  readonly pars?: string;
  readonly mapped?: boolean;
  readonly colour: string;
}

export function grownFinish(sea: Sea, pictures: SkinPictures, { key, uniforms = {}, pars = '', mapped = false, colour, ...rest }: SkinShader, options: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return underWater(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, ...options }), sea, {
    key, ...rest, uniforms: { ...skinTextures(pictures), ...uniforms }, fragmentPars: `${pars}\n${SKIN_PARS}`,
    colour: `skinFacing = facingWorld(normalize(vNormal)${options.side === THREE.DoubleSide ? ' * (gl_FrontFacing ? 1.0 : -1.0)' : ''});\n${colour}`,
    normal: mapped ? 'normal = facingView(facingWorld(normal) + skinBump);' : 'normal = facingView(skinFacing + skinBump);',
    rough: 'roughnessFactor = skinRough;',
  });
}
