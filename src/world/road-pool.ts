import * as THREE from 'three';

export const ROAD_POOL = {
  rows: 12, contact: [0.24, 0.57], pitch: [0.12, 0.36],
  light: [0.7, 1.06], surface: [0.015, 0.23],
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

const { rows, pitch, contact, surface, light } = ROAD_POOL;

export const BEAM_PARS = `uniform mat4 uBeamCar;
uniform vec4 uBeamFrame;
uniform vec2 uBeamRoad[${rows + 1}];
uniform vec3 uBeamTint;
uniform sampler2D tBeam;
vec3 roadBeam(vec3 world, float albedo) {
  vec3 here = (world - uBeamCar[3].xyz) * mat3(uBeamCar);
  vec2 at = (here.xz - vec2(0.0, uBeamFrame.z)) * uBeamFrame.xy + vec2(0.5, 0.0);
  if (uBeamFrame.w <= 0.0 || any(greaterThanEqual(abs(at - 0.5), vec2(0.5)))) return vec3(0.0);
  float along = at.y * ${rows}.0;
  int row = min(int(along), ${rows - 1});
  vec2 edges = mix(uBeamRoad[row], uBeamRoad[row + 1], along - float(row));
  float gap = abs(here.y - mix(edges.x, edges.y, at.x));
  float onRoad = 1.0 - smoothstep(${contact.join(', ')}, gap);
  float slope = 1.0 - smoothstep(${pitch.join(', ')}, abs(here.y) / max(here.z, 1.0));
  float response = mix(${light.join(', ')}, smoothstep(${surface.join(', ')}, albedo));
  return uBeamTint * (uBeamFrame.w * textureLod(tBeam, at, 0.0).a * onRoad * slope * response);
}`;

export const BEAM_LIT = 'totalEmissiveRadiance += roadBeam(vMirage, diffuseColor.g);';

export const poolShape = ([wide, long]: readonly [number, number]): THREE.PlaneGeometry =>
  new THREE.PlaneGeometry(wide, long, 1, ROAD_POOL.rows).rotateX(-Math.PI / 2).rotateY(Math.PI);

export function layPool({ geometry, position, scale }: THREE.Mesh<THREE.PlaneGeometry>, ahead: RoadAhead): void {
  const places = geometry.getAttribute('position');
  for (let i = 0; i < places.count; i++) places.setY(i, ahead(position.z + places.getZ(i) * scale.z, position.x + places.getX(i) * scale.x));
  places.needsUpdate = true;
}
