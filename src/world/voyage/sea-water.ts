import * as THREE from 'three';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import { glslList, glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import type { RealmTools } from './realm.ts';
import { MOTTLE_GLSL } from './sea-glsl.ts';
import { SEA_SUN, type WaterTints } from './sea-light.ts';
import { GLOWS, litByVoyage, VOYAGE_LIGHT_PARS, type VoyageShader, type VoyageUniforms } from './voyage-light.ts';

export const WATER = {
  picture: 'voyage/sea/caustics.webp',
  mottle: 'voyage/sea/mottle.webp',
  net: { one: 23, other: 17.6, turn: [0.81, 0.59], drift: [0.026, 0.017], against: [-0.019, 0.024], mean: 0.379, stored: 5, blurs: [34, 96], walls: 0.22, cap: 1.6 },
  shaft: {
    full: { at: [3.4, 8, 14.5, 24, 37, 55, 82], wide: [4.6, 5.2, 7.4, 11, 15, 21, 32] },
    light: { at: [7, 24, 60], wide: [12, 20, 44] },
    one: 43, other: 29, drift: [0.011, 0.007], against: [-0.009, 0.012], crisp: 0.2, base: 0.17, gain: 2.1, fades: 46, starts: [0, 2.5], near: 0.0105, phase: [0.62, 0.9, 5, 0.3],
  },
  air: { level: [-0.8, 0.06], rise: [-0.08, 0.98], lobe: [7, 60, 0.6] },
  mist: { at: [7, 11, 16, 23, 32, 44], wide: [4, 4.4, 6, 8, 10.5, 14], lamp: 0.00007, glow: 0.03 },
  dome: { radius: 900, metres: 700, around: 32, high: 20, order: -50 },
  hazed: { none: -0.5, some: [0.02, 0.34], half: 0.5, near: [0.36, 0.58] },
  flood: { ahead: 3.4, colour: [1, 0.9, 0.74], power: 190, soft: 46, wide: [-0.7, 0.72], wrap: 0.22, take: [0.036, 0.016, 0.014], beam: { ahead: 0.83, aside: 0.55, down: -0.06, cone: [0.8, 0.975], power: 1500, soft: 230 }, far: { cone: [0.88, 0.99], power: 2100, soft: 420 } },
  texels: 1024,
} as const;

const { net, shaft, air, mist, dome, hazed, flood } = WATER;

const waterPars = (light: boolean): string => {
  const { at, wide } = light ? shaft.light : shaft.full;
  return `${MOTTLE_GLSL}uniform sampler2D tCaustics;
uniform vec3 uWaterUp, uWaterMid, uWaterDown, uWaterLobe, uWaterTake, uShafts;
uniform float uWaterThick, uCaustic, uMist;
float seaCap = ${number(net.cap)};
const vec3 SEA_SUN = ${vector(SEA_SUN)};
${glslList('SHAFT_AT', at)}
${glslList('SHAFT_WIDE', wide)}
${glslList('MIST_AT', mist.at)}
${glslList('MIST_WIDE', mist.wide)}
vec2 seaEntry(vec3 place){ return place.xz + SEA_SUN.xz * ((${number(SEA_LEVEL)} - place.y) / SEA_SUN.y); }
vec3 causticNet(vec3 place, float metres){
  vec2 at = seaEntry(place), turned = vec2(at.x * ${number(net.turn[0])} - at.y * ${number(net.turn[1])}, at.x * ${number(net.turn[1])} + at.y * ${number(net.turn[0])});
  vec3 one = texture2D(tCaustics, at / ${number(net.one)} + ${vector(net.drift)} * uVoyageTime).rgb, other = texture2D(tCaustics, turned / ${number(net.other)} + ${vector(net.against)} * uVoyageTime).rgb;
  vec3 least = min(one, other);
  return mix(least * least * ${number(Number((net.stored / net.mean).toFixed(3)))}, vec3(1.0), smoothstep(${net.blurs.map(number).join(', ')}, metres));
}
float shaftAt(vec2 at, float blur){
  float one = textureLod(tCaustics, at / ${number(shaft.one)} + ${vector(shaft.drift)} * uVoyageTime, blur).g, other = textureLod(tCaustics, at.yx / ${number(shaft.other)} + ${vector(shaft.against)} * uVoyageTime, blur + 0.6).g;
  return max(one * other - ${number(shaft.base)}, 0.0) * ${number(shaft.gain)};
}
float seaShafts(vec3 eye, vec3 way, float metres){
  vec2 from = seaEntry(eye), slide = way.xz - SEA_SUN.xz * (way.y / SEA_SUN.y);
  float run = length(slide), sum = 0.0, facing = dot(way, SEA_SUN);
  for (int i = 0; i < ${at.length}; i++) {
    float at = SHAFT_AT[i], wide = SHAFT_WIDE[i], under = ${number(SEA_LEVEL)} - eye.y - way.y * at, dim = at * uWaterThick;
    float share = clamp((metres - at) / wide + 0.5, 0.0, 1.0) * smoothstep(${shaft.starts.map(number).join(', ')}, under) * exp(-max(under, 0.0) / ${number(shaft.fades)} - dim * dim);
    sum += share * wide * shaftAt(from + slide * at, log2(max(wide * run * ${number(Number((WATER.texels / shaft.one * shaft.crisp).toFixed(3)))}, 1.0)));
  }
  return sum * ${number(shaft.near)} * (${number(shaft.phase[0])} + ${number(shaft.phase[1])} * pow(max(facing, 0.0), ${number(shaft.phase[2])}) + ${number(shaft.phase[3])} * max(-facing, 0.0));
}
vec3 waterColour(vec3 way){
  vec3 colour = mix(uWaterDown, uWaterMid, smoothstep(${air.level.map(number).join(', ')}, way.y));
  colour = mix(colour, uWaterUp, smoothstep(${air.rise.map(number).join(', ')}, way.y));
  float facing = max(dot(way, SEA_SUN), 0.0);
  return colour + uWaterLobe * (pow(max(facing, 0.0), ${number(air.lobe[0])}) + ${number(air.lobe[2])} * pow(max(facing, 0.0), ${number(air.lobe[1])}));
}
float seaClear(float metres){
  float dim = metres * uWaterThick;
  return exp(-dim * dim);
}
vec3 craftFlood(vec3 place, vec3 facing){
  vec3 to = uCraft + uCraftAhead * ${number(flood.ahead)} - place;
  float metres = max(length(to), 0.1), lit = max(dot(facing, to) / metres * ${number(1 - flood.wrap)} + ${number(flood.wrap)}, 0.0), wide = smoothstep(${flood.wide.map(number).join(', ')}, -dot(to, uCraftAhead) / metres);
  float beams = 0.0;
  float straight = -dot(to, uCraftAhead) / metres;
  for (int i = 0; i < 2; i++) beams += smoothstep(${flood.beam.cone.map(number).join(', ')}, -dot(to, normalize(uCraftAhead * ${number(flood.beam.ahead)} + uCraftSide * (float(i) * 2.0 - 1.0) * ${number(flood.beam.aside)} + cross(uCraftAhead, uCraftSide) * ${number(flood.beam.down)})) / metres);
  return ${vector(flood.colour)} * exp(-${vector(flood.take)} * metres) * (uLamps * lit * (${number(flood.power)} * wide / (metres * metres + ${number(flood.soft)}) + ${number(flood.beam.power)} * beams / (metres * metres + ${number(flood.beam.soft)}) + ${number(flood.far.power)} * smoothstep(${flood.far.cone.map(number).join(', ')}, straight) / (metres * metres + ${number(flood.far.soft)})));
}
vec3 seaMist(vec3 eye, vec3 way, float metres){
  vec3 sum = vec3(0.0), ray;
  for (int i = 0; i < ${mist.at.length}; i++) {
    vec3 place = eye + way * MIST_AT[i];
    sum += (craftLamp(place, -1.0, ray) + craftLamp(place, 1.0, ray)) * MIST_WIDE[i] * clamp((metres - MIST_AT[i]) / MIST_WIDE[i] + 0.5, 0.0, 1.0);
  }
  sum *= ${number(mist.lamp)};
  for (int i = 0; i < ${GLOWS}; i++) {
    vec3 to = uGlowAt[i].xyz - eye;
    float along = dot(to, way), beside = sqrt(max(dot(to, to) - along * along, 0.25)), reach = max(uGlowAt[i].w, 0.01), left = clamp(1.0 - beside / reach, 0.0, 1.0);
    sum += uGlowColour[i] * (left * left * (atan((metres - along) / beside) + atan(along / beside)) / beside * ${number(mist.glow)} * seaClear(length(to)));
  }
  return sum * uMist;
}
vec3 throughWater(vec3 colour, vec3 place){
  vec3 line = place - cameraPosition;
  float metres = max(length(line), 0.01), clear = seaClear(metres);
  vec3 way = line / metres, seen = colour * exp(-uWaterTake * metres) * clear + waterColour(way) * (1.0 - clear);
  if (uShafts.g > 0.0) seen += uShafts * seaShafts(cameraPosition, way, metres);
  if (uMist > 0.0) seen += seaMist(cameraPosition, way, metres);
  return seen;
}`;
};

const WATER_LAST = `
  #if NUM_DIR_LIGHTS > 0
  if (uCaustic > 0.0) gl_FragColor.rgb += min(diffuseColor.rgb * directLight.color * (1.0 - metalnessFactor) * (max(dot(normal, directLight.direction), 0.0) * RECIPROCAL_PI * uCaustic * mix(${number(net.walls)}, 1.0, smoothstep(0.1, 0.7, dot(normal, viewMatrix[1].xyz)))) * (causticNet(vVoyage, distance(vVoyage, cameraPosition)) - 1.0), vec3(seaCap));
  #endif
  if (uLamps > 0.0) gl_FragColor.rgb += diffuseColor.rgb * RECIPROCAL_PI * craftFlood(vVoyage, normalize((vec4(normal, 0.0) * viewMatrix).xyz));
  gl_FragColor.rgb = throughWater(max(gl_FragColor.rgb, 0.0), vVoyage);
  float seaSeen = seaClear(distance(vVoyage, cameraPosition));
  gl_FragColor.a = min(gl_FragColor.a, ${number(hazed.none)} + ${number(hazed.half)} * smoothstep(${hazed.some.map(number).join(', ')}, seaSeen) + smoothstep(${hazed.near.map(number).join(', ')}, seaSeen));
`;

export interface Sea {
  readonly voyage: VoyageUniforms;
  readonly water: WaterTints & { readonly tCaustics: THREE.IUniform<THREE.Texture>; readonly tMottle: THREE.IUniform<THREE.Texture> };
  readonly glsl: string;
  readonly light: boolean;
}

export async function loadSea({ picture, uniforms, light }: Pick<RealmTools, 'picture' | 'uniforms' | 'light'>): Promise<Sea> {
  const colour = (): THREE.IUniform<THREE.Color> => ({ value: new THREE.Color(0, 0, 0) }), [caustics, spots] = await Promise.all([picture(WATER.picture, { anisotropy: 8 }), picture(WATER.mottle)]);
  return {
    voyage: uniforms, light, glsl: waterPars(light),
    water: {
      tCaustics: { value: caustics }, tMottle: { value: spots },
      uWaterUp: colour(), uWaterMid: colour(), uWaterDown: colour(), uWaterLobe: colour(), uWaterTake: colour(), uShafts: colour(), uWaterThick: { value: 0 }, uCaustic: { value: 0 }, uMist: { value: 0 },
    },
  };
}

export function underWater<Finish extends THREE.MeshStandardMaterial>(material: Finish, sea: Sea, own: VoyageShader): Finish {
  material.fog = false;
  return litByVoyage(material, sea.voyage, { ...own, key: `sea-${own.key}`, uniforms: { ...sea.water, ...own.uniforms ?? {} }, fragmentPars: `${sea.glsl}\n${own.fragmentPars ?? ''}`, last: `${own.last ?? ''}\n${WATER_LAST}` });
}

export interface WaterShader {
  readonly vertex: string;
  readonly fragment: string;
  readonly uniforms?: Readonly<Record<string, THREE.IUniform>>;
}

export const drawnInWater = (sea: Sea, { vertex, fragment, uniforms = {} }: WaterShader, options: THREE.ShaderMaterialParameters = {}): THREE.ShaderMaterial => new THREE.ShaderMaterial({
  uniforms: { ...sea.voyage, ...sea.water, ...uniforms },
  vertexShader: `varying vec3 vVoyage;\nuniform float uVoyageTime, uMetres;\nuniform vec3 uCraft, uCraftAhead, uCraftSide;\n${vertex}`,
  fragmentShader: `${VOYAGE_LIGHT_PARS}\n${sea.glsl}\n${fragment}`,
  fog: false, ...options,
});

export function buildDome(sea: Sea): { readonly mesh: THREE.Mesh; follow(eye: THREE.Vector3): void } {
  const material = drawnInWater(sea, {
    vertex: 'void main(){ vVoyage = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vVoyage, 1.0); }',
    fragment: `void main(){
  vec3 way = normalize(vVoyage - cameraPosition);
  gl_FragColor = vec4(throughWater(vec3(0.0), cameraPosition + way * ${number(dome.metres)}), ${number(hazed.none)});
}`,
  }, { side: THREE.BackSide, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(dome.radius, dome.around, dome.high), material);
  mesh.name = 'Open water';
  mesh.frustumCulled = false;
  mesh.renderOrder = dome.order;
  return { mesh, follow: (eye) => { mesh.position.copy(eye); } };
}
