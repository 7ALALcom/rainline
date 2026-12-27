import * as THREE from 'three';

export const ROAD_POOL = {
  rows: 12, contact: [0.24, 0.57],
  climb: { gain: 3.5, most: [0.55, 0.85], falls: [0.12, 0.36] },
  shown: { gain: 2.1, knee: 0.14 },
  lamp: [0.59, 2.14],
  grain: { share: 0.6, least: 0.05, range: [0.25, 2.2] },
  most: 3.5,
} as const;

export type RoadAhead = (metres: number, aside: number) => number;

export interface BeamUniforms {
  readonly uBeamCar: THREE.IUniform<THREE.Matrix4>;
  readonly uBeamFrame: THREE.IUniform<THREE.Vector4>;
  readonly uBeamRoad: THREE.IUniform<THREE.Vector2[]>;
  readonly uBeamTint: THREE.IUniform<THREE.Color>;
  readonly tBeam: THREE.IUniform<THREE.Texture | null>;
}

export function blankBeam(): BeamUniforms {
  return {
    uBeamCar: { value: new THREE.Matrix4() },
    uBeamFrame: { value: new THREE.Vector4(0, 0, 0, 0) },
    uBeamRoad: { value: Array.from({ length: ROAD_POOL.rows + 1 }, () => new THREE.Vector2()) },
    uBeamTint: { value: new THREE.Color() }, tBeam: { value: null },
  };
}

export function aimBeam(field: BeamUniforms, car: THREE.Object3D, beam: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>, ahead?: RoadAhead): void {
  const { width, height } = beam.geometry.parameters;
  const reach = beam.scale.z * height, start = beam.position.z - reach / 2;
  field.uBeamCar.value = car.matrixWorld;
  field.uBeamTint.value = beam.material.color;
  field.tBeam.value = beam.material.map;
  field.uBeamFrame.value.set(1 / width, reach > 0 ? 1 / reach : 0, start, reach > 0 ? beam.material.opacity : 0);
  for (const [row, edges] of field.uBeamRoad.value.entries()) {
    const metres = start + reach * row / ROAD_POOL.rows;
    if (ahead) edges.set(ahead(metres, -width / 2), ahead(metres, width / 2));
    else edges.set(0, 0);
  }
}

const { rows, climb, contact, shown, lamp, grain, most } = ROAD_POOL;

export const BEAM_ROAD = `uniform mat4 uBeamCar;
uniform vec4 uBeamFrame;
uniform vec2 uBeamRoad[${rows + 1}];
vec3 fromCar(vec3 world) { return (world - uBeamCar[3].xyz) * mat3(uBeamCar); }
vec2 inBeam(vec3 here) { return (here.xz - vec2(0.0, uBeamFrame.z)) * uBeamFrame.xy + vec2(0.5, 0.0); }
float aboveRoad(vec3 here) {
  vec2 at = clamp(inBeam(here), 0.0, 1.0);
  float along = at.y * ${rows}.0;
  int row = min(int(along), ${rows - 1});
  vec2 edges = mix(uBeamRoad[row], uBeamRoad[row + 1], along - float(row));
  return here.y - mix(edges.x, edges.y, at.x);
}`;

export const BEAM_PARS = `${BEAM_ROAD}
uniform vec3 uBeamTint;
uniform sampler2D tBeam;
vec3 roadBeam(vec3 world, vec3 albedo, vec3 smoothed, vec3 grained) {
  vec3 here = fromCar(world);
  vec2 at = inBeam(here);
  if (uBeamFrame.w <= 0.0 || any(greaterThanEqual(abs(at - 0.5), vec2(0.5)))) return vec3(0.0);
  float gap = abs(aboveRoad(here));
  float onRoad = 1.0 - smoothstep(${contact.join(', ')}, gap);
  float climb = here.y / max(here.z, 1.0);
  float slope = (1.0 + ${climb.gain} * max(climb, 0.0)) * (1.0 - smoothstep(${climb.most.join(', ')}, climb)) * (1.0 - smoothstep(${climb.falls.join(', ')}, -climb));
  vec3 lit = normalize(mat3(viewMatrix) * (mat3(uBeamCar) * (vec3(0.0, ${lamp.join(', ')}) - here)));
  float grain = clamp(mix(1.0, max(dot(grained, lit), 0.0) / max(dot(smoothed, lit), ${grain.least}), ${grain.share}), ${grain.range.join(', ')});
  vec3 shown = albedo * (${shown.gain} / (dot(albedo, vec3(0.2126, 0.7152, 0.0722)) + ${shown.knee}));
  return uBeamTint * shown * (uBeamFrame.w * textureLod(tBeam, at, 0.0).a * onRoad * min(slope * grain, ${most}));
}`;

export const BEAM_LIT = 'totalEmissiveRadiance += roadBeam(vMirage, diffuseColor.rgb, nonPerturbedNormal, normal);';

export const poolShape = ([wide, long]: readonly [number, number]): THREE.PlaneGeometry =>
  new THREE.PlaneGeometry(wide, long, 1, ROAD_POOL.rows).rotateX(-Math.PI / 2).rotateY(Math.PI);

export function layPool({ geometry, position, scale }: THREE.Mesh<THREE.PlaneGeometry>, ahead: RoadAhead): void {
  const places = geometry.getAttribute('position');
  for (let i = 0; i < places.count; i++) places.setY(i, ahead(position.z + places.getZ(i) * scale.z, position.x + places.getX(i) * scale.x));
  places.needsUpdate = true;
}
