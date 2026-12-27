import * as THREE from 'three';

const LOAD = { frame: 16, stall: 33, mips: 4 / 3, texel: 4, megabyte: 1048576 } as const;

export function watchStalls(): () => string {
  const gaps: number[] = [], from = performance.now();
  let last = from, open = true;
  const tick = (): void => {
    const now = performance.now();
    gaps.push(now - last);
    last = now;
    if (open) setTimeout(tick, 0);
  };
  setTimeout(tick, 0);
  return () => {
    open = false;
    const over = (limit: number): number => gaps.filter((gap) => gap > limit).length;
    return `built in ${((performance.now() - from) / 1000).toFixed(1)} s, longest stall ${Math.max(0, ...gaps).toFixed(0)} ms, ${over(LOAD.frame)} over ${LOAD.frame} ms, ${over(LOAD.stall)} over ${LOAD.stall} ms`;
  };
}

function textureBytes(texture: THREE.Texture): number {
  const image: unknown = texture.image;
  if (typeof image !== 'object' || image === null || !('width' in image) || !('height' in image)) return 0;
  const { width, height } = image;
  if (typeof width !== 'number' || typeof height !== 'number') return 0;
  const deep = 'depth' in image && typeof image.depth === 'number' ? image.depth : 1, texel = texture.type === THREE.HalfFloatType ? LOAD.texel * 2 : LOAD.texel;
  return width * height * deep * texel * (texture.generateMipmaps ? LOAD.mips : 1);
}

export function weigh(renderer: THREE.WebGLRenderer, root: THREE.Object3D): string {
  const seen = new Set<object>();
  let triangles = 0, buffers = 0, pictures = 0, meshes = 0;
  const once = (thing: object): boolean => !seen.has(thing) && Boolean(seen.add(thing));
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh || part instanceof THREE.Points || part instanceof THREE.Line)) return;
    const geometry: unknown = part.geometry, material: unknown = part.material;
    meshes += 1;
    if (geometry instanceof THREE.BufferGeometry) {
      const { index, attributes } = geometry, copies = part instanceof THREE.InstancedMesh ? part.count : 1;
      if (part instanceof THREE.Mesh) triangles += (index?.count ?? attributes.position?.count ?? 0) / 3 * copies;
      const kept: (THREE.BufferAttribute | THREE.InterleavedBufferAttribute | THREE.GLBufferAttribute)[] = Object.values(geometry.attributes);
      for (const attribute of [...kept, ...(index ? [index] : [])]) if ('array' in attribute && once(attribute.array)) buffers += attribute.array.byteLength;
    }
    for (const each of Array.isArray(material) ? material : [material]) {
      if (!(each instanceof THREE.Material)) continue;
      const kept: unknown = renderer.properties.get(each);
      if (typeof kept !== 'object' || kept === null || !('uniforms' in kept) || typeof kept.uniforms !== 'object' || kept.uniforms === null) continue;
      for (const uniform of Object.values(kept.uniforms)) {
        const value: unknown = typeof uniform === 'object' && uniform !== null && 'value' in uniform ? uniform.value : null;
        if (value instanceof THREE.Texture && once(value.source)) pictures += textureBytes(value);
      }
    }
  });
  return `${root.name}: ${meshes} meshes, ${(triangles / 1000).toFixed(0)}k triangles, ${(buffers / LOAD.megabyte).toFixed(1)} MB buffers, ${(pictures / LOAD.megabyte).toFixed(0)} MB pictures`;
}
