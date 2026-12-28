import * as THREE from 'three';
import { moltenLift, opening, type Fork } from '../../../sim/mirage/molten.ts';
import { VOYAGE } from '../../../sim/mirage/voyage.ts';
import type { EarthUniforms } from './earth-glsl.ts';
import { basisAt, besidePath, freshBasis, mirrored, type RealmTools } from './realm.ts';

const STREAMS = { half: 3.6, under: 2.45, step: 2 } as const;

const VERTEX = `
attribute vec4 stream;
varying vec4 path;
void main(){
  path = stream;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = `
uniform sampler2D tGrain;
uniform float uMetres, uVoyageTime;
varying vec4 path;
void main(){
  float ahead = path.y - uMetres;
  float fade = smoothstep(0.0, 0.13, path.w) * (1.0 - smoothstep(0.87, 1.0, path.w));
  fade *= (1.0 - smoothstep(43.0, 106.0, ahead)) * smoothstep(-8.0, 2.0, ahead);
  float t = uVoyageTime;
  float x = path.x + 0.054 * sin(path.y * 0.18 + t * 1.2 + path.z);
  float z = path.y * 0.019 - t * 0.28;
  vec3 streaks = texture2D(tGrain, vec2(x * 0.67 + path.z * 0.19, z * 0.21)).rgb;
  x += 0.21 * (streaks.r - 0.5);
  float ash = texture2D(tGrain, vec2(x * 1.2, z * 0.52 + streaks.b * 0.11)).g;
  float strand = abs(abs(x) - 0.46);
  float aa = max(fwidth(x), 0.006);
  float edge = exp(-strand / (0.036 + aa)) * min(1.0, 0.068 / aa);
  float glow = exp(-strand * 7.0);
  float bed = (1.0 - smoothstep(0.26, 0.82, abs(x))) * smoothstep(0.11, 0.64, ash);
  float flare = smoothstep(0.27, 0.78, streaks.g * 0.55 + ash * 0.45);
  vec3 hot = path.z > 0.0 ? vec3(2.3, 1.35, 0.5) : vec3(1.9, 0.52, 0.18);
  vec3 colour = vec3(0.19, 0.034, 0.008) + hot * (glow * 0.6 + 2.6 * edge + 0.28 * bed) * (0.31 + flare);
  float opacity = min(0.88, (bed * 0.77 + edge + 0.43 * glow) * fade);
  gl_FragColor = vec4(colour, opacity);
}`;

export function buildStreams(uniforms: EarthUniforms, fork: Fork, path?: RealmTools['path']): THREE.Mesh {
  const points: number[] = [], streams: number[] = [], order: number[] = [];
  const frame = freshBasis(), spot = new THREE.Vector3(), { split, join } = fork;
  const rows = Math.ceil((join - split) / STREAMS.step);
  for (const side of [-1, 1]) {
    for (let row = 0; row <= rows; row++) {
      const progress = row / rows, v = split + (join - split) * progress;
      const middle = side * opening(v, fork), high = moltenLift(v, middle, fork) - STREAMS.under;
      const start = points.length / 3;
      if (path) basisAt(path, v, 'down', frame);
      for (const edge of [-1, 1]) {
        const x = middle + edge * STREAMS.half;
        if (path) besidePath(frame, x, high, 0, spot);
        else spot.set(x, high, v - VOYAGE.centre);
        points.push(spot.x, spot.y, spot.z);
        streams.push(edge, v, side, progress);
      }
      if (row > 0) order.push(start - 2, start - 1, start, start, start - 1, start + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('stream', new THREE.Float32BufferAttribute(streams, 4));
  geometry.setIndex(order);
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: { ...uniforms }, vertexShader: VERTEX, fragmentShader: FRAGMENT,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  }));
  mesh.name = path ? 'Magma currents' : 'Iron currents';
  mesh.renderOrder = 4;
  return mirrored(mesh);
}
