import * as THREE from 'three';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import type { RealmTools } from './realm.ts';
import type { Finish } from './space-station-shapes.ts';
import { litByVoyage } from './voyage-light.ts';

export const STATION_FINISH = {
  folder: 'voyage/space',
  cloth: { rough: 0.88, metal: 0, depth: 0.05, tone: null, dims: 0.52 },
  plates: { rough: 0.44, metal: 0.5, depth: 0.035, tone: null, dims: 0.64 },
  foil: { rough: 0.27, metal: 1, depth: 0.075, tone: [1, 0.66, 0.27], dims: 1 },
  dark: { rough: 0.5, metal: 0.55, depth: 0.006, tone: [0.1, 0.103, 0.11], dims: 1 },
  white: { rough: 0.55, metal: 0, depth: 0.006, tone: [0.45, 0.45, 0.438], dims: 1 },
  strut: { rough: 0.42, metal: 0.65, colour: [0.68, 0.675, 0.66] },
  rail: { rough: 0.4, metal: 0.3, colour: [0.74, 0.54, 0.2] },
  wing: { front: { rough: 0.2, metal: 0.25, bright: 1.5 }, back: { rough: 0.55, colour: [0.5, 0.235, 0.07] }, through: [0.85, 0.36, 0.09], leaks: [0.05, 0.42], share: 0.2 },
  pane: { colour: [0.02, 0.022, 0.025], glows: [1, 0.68, 0.36], bright: 1.5 },
  step: 0.0016,
} as const;

const bump = (channel: 'a' | 'r', depth: number): string => `
{
  vec2 e = vec2(${number(STATION_FINISH.step)}, 0.0);
  float h0 = texture2D(map, vMapUv).${channel}, h1 = texture2D(map, vMapUv + e.xy).${channel}, h2 = texture2D(map, vMapUv + e.yx).${channel};
  vec2 slope = vec2(h1 - h0, h2 - h0) * ${number(depth / STATION_FINISH.step / 4)}, du = dFdx(vMapUv), dv = dFdy(vMapUv);
  vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px);
  vec3 t = r1 * du.x + r2 * dv.x, b = r1 * du.y + r2 * dv.y;
  normal = normalize(normal - (t * slope.x + b * slope.y) * inversesqrt(max(max(dot(t, t), dot(b, b)), 1e-12)));
}`;

export interface StationSkins {
  readonly solid: Readonly<Record<Finish, THREE.MeshStandardMaterial>>;
  readonly strut: THREE.MeshStandardMaterial;
  readonly rail: THREE.MeshStandardMaterial;
  readonly box: THREE.MeshStandardMaterial;
  readonly wing: THREE.MeshStandardMaterial;
  readonly pane: THREE.MeshStandardMaterial;
}

export async function stationSkins(tools: RealmTools): Promise<StationSkins> {
  const { folder, strut, rail, wing, pane } = STATION_FINISH, { uniforms } = tools, read = (name: string, colour: boolean): Promise<THREE.Texture> => tools.picture(`${folder}/${name}.webp`, { colour, anisotropy: 8 });
  const [quilt, plates, solar, foil] = await Promise.all([read('quilt', true), read('plates', true), read('solar', true), read('foil', false)]);
  const make = (finish: Finish, map: THREE.Texture, channel: 'a' | 'r', kind: string = finish): THREE.MeshStandardMaterial => {
    const { rough, metal, depth, tone, dims } = STATION_FINISH[finish];
    return litByVoyage(new THREE.MeshStandardMaterial({ map, roughness: rough, metalness: metal }), uniforms, {
      key: `station-${kind}`, normal: bump(channel, depth), colour: tone ? `diffuseColor.rgb = ${vector(tone)} * (0.86 + 0.28 * sampledDiffuseColor.r);` : `diffuseColor.rgb *= ${number(dims)};`,
    });
  };
  const plain = ({ rough, metal, colour }: { readonly rough: number; readonly metal: number; readonly colour: readonly [number, number, number] }, key: string): THREE.MeshStandardMaterial => litByVoyage(new THREE.MeshStandardMaterial({ color: new THREE.Color(...colour), roughness: rough, metalness: metal }), uniforms, { key });
  const wings = litByVoyage(new THREE.MeshStandardMaterial({ map: solar, roughness: wing.front.rough, metalness: wing.front.metal, side: THREE.DoubleSide }), uniforms, {
    key: 'station-wing',
    colour: `float cellHere = texture2D(map, vMapUv).a;
diffuseColor.rgb = gl_FrontFacing ? diffuseColor.rgb * ${number(wing.front.bright)} : ${vector(wing.back.colour)} * (0.62 + 0.38 * cellHere);`,
    rough: `roughnessFactor = gl_FrontFacing ? mix(0.5, roughnessFactor, cellHere) : ${number(wing.back.rough)};
metalnessFactor = gl_FrontFacing ? metalnessFactor : 0.1;`,
    glow: `#if NUM_DIR_LIGHTS > 0
totalEmissiveRadiance += directionalLights[0].color * ${vector(wing.through)} * max(dot(-normal, directionalLights[0].direction), 0.0) * mix(${number(wing.leaks[1])}, ${number(wing.leaks[0])}, cellHere) * ${number(wing.share)};
#endif`,
  });
  return {
    solid: { cloth: make('cloth', quilt, 'a'), plates: make('plates', plates, 'a'), foil: make('foil', foil, 'r'), dark: make('dark', foil, 'r'), white: make('white', foil, 'r') },
    strut: plain(strut, 'station-strut'), rail: plain(rail, 'station-strut'), box: make('plates', plates, 'a', 'box'), wing: wings,
    pane: litByVoyage(new THREE.MeshStandardMaterial({ color: new THREE.Color(...pane.colour), roughness: 0.06, metalness: 0, emissive: new THREE.Color(...pane.glows), emissiveIntensity: pane.bright }), uniforms, { key: 'station-strut' }),
  };
}
