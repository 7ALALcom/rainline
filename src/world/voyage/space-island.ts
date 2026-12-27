import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../sim/math.ts';
import { HOLDS_VEIL } from '../../fx/craft-light.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { BURST, BURST_GLSL, type BurstUniforms } from './space-burst.ts';

export const ISLAND = {
  around: { desktop: 200, phone: 96 },
  rings: { desktop: 96, phone: 46 },
  coast: 1180,
  lobes: [[2, 0.17, 0.7], [3, 0.09, 2.1], [5, 0.075, 1.2], [9, 0.042, 0.3], [17, 0.02, 1.9]],
  steep: 1.62,
  pit: { deep: 118, lake: 0.62 },
  rimBumps: [[3, 9, 0.6], [7, 6, 1.9], [13, 3, 0.2]],
  gullies: { waves: [11, 23, 41], tall: [30, 17, 8], wander: 0.0042 },
  shelf: 0.085,
  reaches: 1.62,
  streams: [
    { turn: 0.35, sways: [0.13, 0.05], phase: 0.4, wide: 11, ends: 1.03 }, { turn: 1.42, sways: [0.1, 0.06], phase: 2.2, wide: 7, ends: 0.62 }, { turn: 2.62, sways: [0.15, 0.05], phase: 4.1, wide: 12, ends: 1.04 },
    { turn: 3.95, sways: [0.09, 0.06], phase: 1.2, wide: 6.5, ends: 0.48 }, { turn: 5.05, sways: [0.12, 0.05], phase: 5.3, wide: 10, ends: 1.02 }, { turn: 5.72, sways: [0.1, 0.04], phase: 3.1, wide: 5.5, ends: 0.7 },
  ],
  sway: [0.0061, 0.0173],
  rock: { dark: [0.042, 0.039, 0.037], ash: [0.17, 0.158, 0.147], rust: [0.12, 0.066, 0.042], tiles: [310, 73, 17], slope: 1.5 },
  lava: { core: [9.5, 3.9, 0.72], edge: [3.3, 0.6, 0.05], halo: [1.5, 0.33, 0.045], glows: 46, crust: 34 },
  lake: [3.9, 1.05, 0.13],
  sea: { shallow: [0.012, 0.05, 0.058], foam: [0.62, 0.52, 0.45], bands: 58, tiles: [190, 47], steam: 0.55 },
} as const;

const { streams, pit, coast, gullies, rock, lava, sea } = ISLAND, RIM = BURST.crater;

export const coastAt = (turn: number): number => coast * (1 + ISLAND.lobes.reduce((sum, [waves, size, phase]) => sum + size * Math.sin(waves * turn + phase), 0));
export const streamAt = (index: number, metres: number): number => {
  const stream = streams[index];
  return stream ? stream.turn + (stream.sways[0] * Math.sin(metres * ISLAND.sway[0] + stream.phase) + stream.sways[1] * Math.sin(metres * ISLAND.sway[1] + stream.phase * 2)) * smoothstep(RIM, RIM + 260, metres) : 0;
};

export function islandHeight(turn: number, metres: number): number {
  const shore = coastAt(turn), rim = BURST.rim + ISLAND.rimBumps.reduce((sum, [waves, tall, phase]) => sum + tall * Math.sin(waves * turn + phase), 0);
  if (metres < RIM) return rim - pit.deep * (1 - smoothstep(pit.lake, 1, metres / RIM));
  const share = (metres - RIM) / (shore - RIM);
  if (share >= 1) return -(metres - shore) * ISLAND.shelf;
  let carved = 0;
  gullies.waves.forEach((waves, i) => { carved += (gullies.tall[i] ?? 0) * (Math.abs(Math.sin(waves / 2 * turn + Math.sin(metres * gullies.wander * (i + 1) + i) * 0.8)) - 0.6); });
  return rim * (1 - share) ** ISLAND.steep + carved * clamp(share * 7, 0, 1) * smoothstep(1, 0.72, share);
}

export function ringAt(share: number, turn: number): number {
  const shore = coastAt(turn);
  if (share < 0.2) return RIM * share / 0.2;
  if (share < 0.8) return lerp(RIM, shore, ((share - 0.2) / 0.6) ** 1.25);
  return lerp(shore, shore * ISLAND.reaches, ((share - 0.8) / 0.2) ** 1.4);
}

const VERTEX = `${BURST_GLSL}
varying vec3 vPlace, vNormal3, vOwn;
void main(){
  vOwn = position;
  vNormal3 = normal;
  vPlace = vec3(AXIS.x, uCraterY - ${number(BURST.rim)}, AXIS.z) + TO_LEFT * position.x + TO_COURSE * position.z + vec3(0.0, max(position.y, 0.0), 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(nearer(vPlace), 1.0);
}`;

const STREAMS_GLSL = `const vec4 STREAM[${streams.length}] = vec4[${streams.length}](${streams.map(({ turn, sways, phase }) => vector([turn, sways[0], sways[1], phase])).join(', ')});
const vec2 STREAM_SIZE[${streams.length}] = vec2[${streams.length}](${streams.map(({ wide, ends }) => vector([wide, ends])).join(', ')});
vec2 streamsAt(float turn, float metres, float shore, float ragged){
  float core = 0.0, halo = 0.0, share = (metres - ${number(RIM)}) / (shore - ${number(RIM)});
  for (int i = 0; i < ${streams.length}; i++) {
    float at = STREAM[i].x + (STREAM[i].y * sin(metres * ${number(ISLAND.sway[0])} + STREAM[i].w) + STREAM[i].z * sin(metres * ${number(ISLAND.sway[1])} + STREAM[i].w * 2.0)) * smoothstep(${number(RIM)}, ${number(RIM + 260)}, metres);
    float off = abs(mod(turn - at + 3.14159265, 6.2831853) - 3.14159265) * metres, wide = STREAM_SIZE[i].x * (0.55 + 0.9 * share + ragged), lasts = 1.0 - smoothstep(STREAM_SIZE[i].y - 0.16, STREAM_SIZE[i].y, share);
    core = max(core, (1.0 - smoothstep(wide * 0.35, wide, off)) * lasts);
    halo += exp(-off / ${number(lava.glows)}) * lasts;
  }
  return vec2(core, min(halo, 1.4)) * step(${number(RIM * 0.9)}, metres);
}`;

const SHORE_GLSL = `float shoreAt(float turn){ return ${number(coast)} * (1.0 + ${ISLAND.lobes.map(([waves, size, phase]) => `${number(size)} * sin(turn * ${number(waves)} + ${number(phase)})`).join(' + ')}); }`;

const LAND = `${BURST_GLSL}
uniform sampler2D tBillow;
varying vec3 vPlace, vNormal3, vOwn;
${SHORE_GLSL}
${STREAMS_GLSL}
float roughAt(vec2 p){ return texture2D(tBillow, p / ${number(rock.tiles[0])}).r * 0.5 + texture2D(tBillow, p.yx / ${number(rock.tiles[1])}).r * 0.32 + texture2D(tBillow, p / ${number(rock.tiles[2])}).r * 0.18; }
void main(){
  if (vOwn.y < -0.4) discard;
  float metres = length(vOwn.xz), turn = atan(vOwn.z, vOwn.x), shore = shoreAt(turn), share = clamp((metres - ${number(RIM)}) / (shore - ${number(RIM)}), 0.0, 1.0), e = clamp(length(dFdx(vOwn.xz)) + length(dFdy(vOwn.xz)), 0.4, 14.0);
  float h = roughAt(vOwn.xz), hx = roughAt(vOwn.xz + vec2(e, 0.0)) - h, hz = roughAt(vOwn.xz + vec2(0.0, e)) - h;
  vec2 slope = vec2(hx, hz) * 26.0 / e;
  slope *= ${number(rock.slope)} / (1.0 + length(slope));
  vec3 own = normalize(vNormal3), n = normalize(TO_LEFT * (own.x - slope.x * 0.6) + TO_COURSE * (own.z - slope.y * 0.6) + vec3(0.0, own.y, 0.0));
  vec3 tone = mix(${vector(rock.ash)}, ${vector(rock.dark)}, smoothstep(0.02, 0.5, share + (h - 0.45) * 0.9));
  tone = mix(tone, ${vector(rock.rust)}, smoothstep(0.55, 0.8, h) * (1.0 - share) * 0.5) * (0.55 + 0.9 * h);
  vec2 stream = streamsAt(turn, metres, shore, (h - 0.45) * 1.1);
  float sunny = max(dot(n, uSunWay), 0.0) * smoothstep(-0.12, 0.1, dot(normalize(TO_LEFT * own.x + TO_COURSE * own.z + vec3(0.0, own.y, 0.0)), uSunWay) + 0.03);
  vec3 colour = tone * (SUN_TONE * sunny * ${number(1.15 / Math.PI)} + mix(SKY_BELOW, SKY_ABOVE, n.y * 0.5 + 0.5) + flashLight(vPlace, n) * 0.1);
  colour += tone * ${vector(lava.halo)} * stream.y * 9.0 * (0.4 + h);
  float crust = texture2D(tBillow, vec2(turn * metres, metres - uClock * 5.0) / ${number(lava.crust)}).r;
  colour = mix(colour, mix(${vector(lava.edge)}, ${vector(lava.core)}, smoothstep(0.3, 1.0, stream.x) * (1.0 - smoothstep(0.25, 0.75, crust))) * (0.35 + 0.9 * (1.0 - crust)), smoothstep(0.02, 0.4, stream.x));
  float lake = 1.0 - smoothstep(${number(pit.lake * 0.86)}, ${number(pit.lake * 1.02)}, metres / ${number(RIM)}), inside = 1.0 - smoothstep(0.7, 1.12, metres / ${number(RIM)});
  colour += tone * ${vector(lava.halo)} * inside * 7.0;
  colour = mix(colour, ${vector(ISLAND.lake)} * (0.3 + 1.3 * (1.0 - smoothstep(0.2, 0.62, crust))), lake);
  gl_FragColor = vec4(hazed(colour, distance(cameraPosition, vPlace)), 1.0);
}`;

const SHORE = `${BURST_GLSL}
uniform sampler2D tBillow;
varying vec3 vPlace, vNormal3, vOwn;
${SHORE_GLSL}
void main(){
  float metres = length(vOwn.xz), turn = atan(vOwn.z, vOwn.x), off = metres - shoreAt(turn);
  if (off < -14.0) discard;
  float broad = texture2D(tBillow, vOwn.xz / ${number(sea.tiles[0])} + uClock * 0.006).r, fine = texture2D(tBillow, vOwn.zx / ${number(sea.tiles[1])} - uClock * 0.013).r;
  float roll = off + (broad - 0.45) * 78.0 + uClock * 4.5, swell = pow(max(0.5 + 0.5 * sin(roll * ${number(Math.PI * 2 / sea.bands)}), 0.0), 7.0);
  float wash = (1.0 - smoothstep(-4.0, 26.0, off + (fine - 0.5) * 34.0)), lines = swell * (1.0 - smoothstep(30.0, 210.0, off)) * smoothstep(0.3, 0.62, fine);
  float foam = clamp(max(wash, lines * 0.75), 0.0, 1.0), shallow = (1.0 - smoothstep(0.0, 260.0, off)) * 0.6, shade = smoothstep(-0.9, 0.5, dot(normalize(TO_LEFT * vOwn.x + TO_COURSE * vOwn.z), uSunWay));
  float cover = max(foam, shallow) * (1.0 - smoothstep(160.0, ${number(coast * (ISLAND.reaches - 1) * 0.9)}, off));
  vec3 lit = SUN_TONE * 0.05 * (0.25 + 0.75 * shade) + SKY_ABOVE;
  gl_FragColor = vec4(hazed(mix(${vector(sea.shallow)}, ${vector(sea.foam)} * lit, foam / max(max(foam, shallow), 0.001)), distance(cameraPosition, vPlace)) * cover, cover);
}`;

export function islandGrid(light: boolean): THREE.BufferGeometry {
  const around = light ? ISLAND.around.phone : ISLAND.around.desktop, rings = light ? ISLAND.rings.phone : ISLAND.rings.desktop, wide = around + 1, places = new Float32Array((rings + 1) * wide * 3), index: number[] = [];
  for (let ring = 0; ring <= rings; ring++) {
    for (let i = 0; i <= around; i++) {
      const turn = i % around / around * Math.PI * 2, metres = ringAt(ring / rings, turn), slot = ring * wide + i;
      places.set([Math.cos(turn) * metres, islandHeight(turn, metres), Math.sin(turn) * metres], slot * 3);
      if (ring < rings && i < around) index.push(slot, slot + 1, slot + wide, slot + 1, slot + wide + 1, slot + wide);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(places, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute('normal');
  for (let i = 0; i < normals.count; i++) if (normals.getY(i) < 0) normals.setXYZ(i, -normals.getX(i), -normals.getY(i), -normals.getZ(i));
  return geometry;
}

export function buildIsland(uniforms: BurstUniforms, billow: THREE.Texture, light: boolean): { readonly land: THREE.Mesh; readonly shore: THREE.Mesh } {
  const geometry = islandGrid(light), own = { ...uniforms, tBillow: { value: billow } };
  const land = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms: own, vertexShader: VERTEX, fragmentShader: LAND, side: THREE.DoubleSide }));
  const shore = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms: own, vertexShader: VERTEX, fragmentShader: SHORE, side: THREE.DoubleSide, ...HOLDS_VEIL }));
  land.name = 'Volcano island';
  shore.name = 'Surf round the volcano';
  land.frustumCulled = shore.frustumCulled = false;
  shore.renderOrder = 12;
  return { land, shore };
}
