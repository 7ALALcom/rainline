import * as THREE from 'three';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { basisAt, freshBasis, type RealmTools } from './realm.ts';
import { EVENING } from './sea-light.ts';
import { drawnInWater, WATER, type Sea } from './sea-water.ts';

export const SURFACE = {
  index: 1.333,
  from: -40, until: 330, centre: 70, reach: 520,
  waves: [[0.83, 0.56, 17, 0.1, 1.1], [-0.35, 0.94, 11.3, 0.085, 1.35], [0.98, -0.2, 7.1, 0.08, 1.7], [0.4, 0.92, 4.3, 0.075, 2.2], [-0.88, 0.47, 2.7, 0.06, 2.8], [0.65, -0.76, 1.6, 0.05, 3.6]],
  fades: 26,
  fine: { tile: 9.3, strength: 0.5, fades: [14, 60] },
  sky: { high: [0.36, 0.62, 0.86], low: [1.25, 0.86, 0.56], back: [0.62, 0.68, 0.76], sun: [34, 24, 12], halo: [3.4, 2.1, 1.0], tight: 900, wide: 26 },
  mirror: 1.25,
  shows: 0.36,
} as const;

const { waves, fine, sky } = SURFACE, SUN = new THREE.Vector3(...EVENING).normalize();

const FRAGMENT = `
vec2 swell(vec2 at, float metres){
  vec2 lean = vec2(0.0);
${waves.map(([x, z, long, steep, pace]) => `  lean += vec2(${number(x)}, ${number(z)}) * (${number(steep)} * cos(dot(at, vec2(${number(x)}, ${number(z)})) * ${number(Number((Math.PI * 2 / long).toFixed(4)))} + uVoyageTime * ${number(pace)}) * exp(-metres / ${number(Number((long * SURFACE.fades).toFixed(1)))}));`).join('\n')}
  vec3 stir = mottle(at / ${number(fine.tile)} + uVoyageTime * 0.021), other = mottle(at.yx / ${number(fine.tile * 0.61)} - uVoyageTime * 0.017);
  return lean + (vec2(stir.g, other.g) - 0.5) * ${number(fine.strength)} * (1.0 - smoothstep(${fine.fades.map(number).join(', ')}, metres));
}
vec3 eveningSky(vec3 way){
  float facing = max(dot(way, ${vector([SUN.x, SUN.y, SUN.z])}), 0.0), low = pow(max(1.0 - max(way.y, 0.0), 0.0), 3.0);
  vec3 colour = mix(${vector(sky.high)}, mix(${vector(sky.back)}, ${vector(sky.low)}, facing * facing), low);
  return colour + ${vector(sky.halo)} * pow(max(facing, 0.0), ${number(sky.wide)}) + ${vector(sky.sun)} * pow(max(facing, 0.0), ${number(sky.tight)});
}
void main(){
  vec3 line = vVoyage - cameraPosition;
  float metres = max(length(line), 0.01);
  vec3 way = line / metres;
  if (way.y <= 0.0) discard;
  vec2 lean = swell(vVoyage.xz, metres);
  vec3 facing = -normalize(vec3(-lean.x, 1.0, -lean.y));
  float into = min(dot(way, facing), -0.0001);
  vec3 mirrored = reflect(way, facing), through = refract(way, facing, ${number(SURFACE.index)}), colour = waterColour(mirrored) * ${number(SURFACE.mirror)};
  if (dot(through, through) > 0.25) {
    float leaves = clamp(-dot(through, facing), 0.0, 1.0), turned = 1.0 - leaves, twice = turned * turned, mirrors = 0.02 + 0.98 * twice * twice * turned;
    colour = mix(eveningSky(normalize(through)), colour, mirrors);
  }
  gl_FragColor = vec4(throughWater(colour, vVoyage), ${number(WATER.hazed.none)} + 1.5 * smoothstep(0.3, 0.6, seaClear(metres)));
}`;

export function buildSurface({ path }: Pick<RealmTools, 'path'>, sea: Sea): { readonly mesh: THREE.Mesh; update(v: number): void } {
  const { point } = basisAt(path, SURFACE.centre, 'down', freshBasis()), mesh = new THREE.Mesh(new THREE.CircleGeometry(SURFACE.reach, 48), drawnInWater(sea, { vertex: 'void main(){ vVoyage = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vVoyage, 1.0); }', fragment: FRAGMENT }, { side: THREE.DoubleSide }));
  mesh.name = 'Underside of the sea';
  mesh.position.set(point.x, SEA_LEVEL, point.z);
  mesh.rotation.x = Math.PI / 2;
  mesh.renderOrder = -40;
  return { mesh, update: (v) => { mesh.visible = v < SURFACE.until; } };
}
