from __future__ import annotations

import json
import math
import struct
import sys
import zlib
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'cad'))
from voyage_forms import GLASS, IRIDIUM, Solid, design

SIZE = 1024
RAYS = 18
MAX_DISTANCE = .29
EDGE = 43
ANGLES = .5 * math.tau * (3 - math.sqrt(5))
CHANNELS = ('Enamel panels', 'Rivets and seams', 'Brushed metal')
VERTICES, INDICES = 34962, 34963


def png(pixels: np.ndarray) -> bytes:
    def chunk(key: bytes, data: bytes) -> bytes:
        return struct.pack('>I', len(data)) + key + data + struct.pack('>I', zlib.crc32(key + data))
    head = struct.pack('>IIBBBBB', SIZE, SIZE, 8, 2, 0, 0, 0)
    rows = np.zeros((SIZE, SIZE * 3 + 1), dtype=np.uint8)
    rows[:, 1:] = np.rint(np.clip(pixels.reshape(SIZE, -1), 0, 255)).astype(np.uint8)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', head) + chunk(b'IDAT', zlib.compress(rows.tobytes(), 8)) + chunk(b'IEND', b'')


def textures() -> list[bytes]:
    y, x = np.mgrid[:SIZE, :SIZE].astype(np.float64)
    col = np.floor(x / 256)
    v = (y + (col % 2) * 185) % 512
    u = x % 256
    trim = np.minimum.reduce([u, v, 256 - u, 512 - v])
    step = np.maximum(abs(u - 119) - 83, abs(v - 175) - 117)
    hatch = np.maximum.reduce([step, abs(u - 119) + abs(v - 175) - 177])
    hatch = np.where(col % 2 == 1, abs(hatch), 16)
    edge = np.minimum(trim, hatch)
    seam = np.exp(-np.square(edge * .435))
    bead = np.exp(-np.square((edge - 2.1) * 1.1))
    screw = np.hypot(np.minimum(u, 256 - u) - 9, v % 64 - 32)
    dimple = np.maximum(0, 1 - np.square(screw / 3.4))
    rim = np.exp(-np.square((screw - 3) * 1.4))
    vents = (u > 64) & (u < 171) & (v > 124) & (v < 193) & (col % 2 == 0)
    shade = np.where(vents, np.clip(3.5 - abs(v % 12 - 6), 0, 1), 0)
    grain = np.random.default_rng(8921)
    traces = grain.normal(size=(SIZE, 1)) + .5 * np.sin(x / 19 + y / 13)
    streak = np.round(traces * 2) * .5
    scuff = np.round(np.sin(.063 * x + .018 * y) + np.sin(.015 * x + .036 * y))
    height = -.59 * seam + .105 * bead - .28 * dimple - .29 * rim - .53 * shade + .003 * streak
    dx, dy = [np.roll(height, 1, axis) - np.roll(height, -1, axis) for axis in (1, 0)]
    n = np.stack([dx, dy, np.ones_like(dx)], axis=2)
    n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), .01)
    intensity = 245 - 117 * seam - 33 * rim - 19 * dimple - 104 * shade + 4 * bead + scuff + np.rint(streak)
    rough = 89 + 33 * seam + 23 * dimple + 53 * shade + 4 * streak + 3 * scuff + 6 * (col % 2)
    metal = 247 - 42 * seam - 22 * dimple - 37 * shade
    pictures = [np.stack([intensity, intensity + 1, intensity + 2], axis=2), 127.5 + 127.5 * n, np.stack([np.full_like(y, 255), rough, metal], axis=2)]
    return [png(image) for image in pictures]


def occlusion(vertices: np.ndarray, normals: np.ndarray, solid: Solid) -> np.ndarray:
    bvh = BVHTree.FromPolygons(solid.points, solid.faces)
    r = np.sqrt((np.arange(RAYS) + .5) / RAYS)
    azimuth = ANGLES * np.arange(RAYS)
    side = np.cross(normals, [1, 0, 0])
    fallback = np.abs(normals[:, 0]) > .89
    side[fallback] = np.cross(normals[fallback], [0, 1, 0])
    side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), .01)
    around = np.cross(side, normals)
    light = np.ones(len(vertices))
    origins = list(map(Vector, vertices + .003 * normals))
    for u, v, w in zip(r * np.cos(azimuth), r * np.sin(azimuth), np.sqrt(1 - r ** 2)):
        for i, d in enumerate(normals * w + side * u + around * v):
            distance = bvh.ray_cast(origins[i], Vector(d), MAX_DISTANCE)[3]
            if distance is not None:
                light[i] -= .74 * (1 - distance / MAX_DISTANCE) / RAYS
    return np.clip(light, .27, 1)


class Export:
    def __init__(self) -> None:
        self.data = bytearray()
        self.views: list[dict] = []
        self.accessors: list[dict] = []
        self.nodes: list[dict] = []
        self.meshes: list[dict] = []

    def blob(self, data: bytes, extra: dict) -> int:
        self.data.extend(bytes(-len(self.data) % 4))
        self.views.append(dict(buffer=0, byteOffset=len(self.data), byteLength=len(data), **extra))
        self.data.extend(data)
        return len(self.views) - 1

    def accessor(self, raw: np.ndarray, kind: str, normalized: bool = False, bounds: bool = False) -> int:
        data = np.ascontiguousarray(raw)
        extra = {'target': INDICES if kind == 'SCALAR' else VERTICES}
        if kind != 'SCALAR':
            extra['byteStride'] = data.strides[0]
        entry = dict(bufferView=self.blob(data.tobytes(), extra), componentType={'f': 5126, 'B': 5121, 'b': 5120, 'H': 5123}[raw.dtype.char], type=kind, count=len(raw))
        if normalized:
            entry['normalized'] = True
        if bounds:
            entry.update(min=raw.min(axis=0).tolist(), max=raw.max(axis=0).tolist())
        self.accessors.append(entry)
        return len(self.accessors) - 1

    def piece(self, name: str, solid: Solid) -> None:
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(solid.points, [], solid.faces)
        if mesh.validate():
            raise ValueError('invalid geometry: ' + name)
        for p in mesh.polygons:
            p.use_smooth = True
        mesh.set_sharp_from_angle(angle=math.radians(EDGE))
        uv = np.array(solid.uv)
        finish = np.array(solid.finish)
        index = np.array([loop.vertex_index for loop in mesh.loops])
        for p in mesh.polygons:
            first = p.loop_start
            group = slice(first, first + p.loop_total)
            mat = solid.finish[index[first]]
            if mat in (GLASS, IRIDIUM) or mat[-1] > 0 or p.area < .002:
                uv[group] = uv[group] * [.051, .068] + [.146, .283]
        layer = mesh.uv_layers.new(name='panel')
        layer.data.foreach_set('uv', uv.astype(np.float32).reshape(-1))
        mesh.calc_loop_triangles()
        mesh.calc_tangents(uvmap='panel')
        triangles = np.array([tri.loops[:] for tri in mesh.loop_triangles])
        normals = np.array([loop.normal[:] for loop in mesh.loops])
        tangent = np.array([(*loop.tangent, loop.bitangent_sign) for loop in mesh.loops])
        keys = np.column_stack([index, np.rint(normals * 127), np.rint(tangent * 127), np.rint(uv * 65535)])
        _, kept, remap = np.unique(keys, axis=0, return_index=True, return_inverse=True)
        remap = remap.reshape(-1)
        assert len(kept) < 65536
        positions = np.array(solid.points)[index[kept]]
        normals = normals[kept]
        shape = finish[index[kept]]
        light = occlusion(positions, normals, solid)
        codes = shape[:, 0].astype(np.int64)
        rgb = ((codes[:, None] >> np.array([16, 8, 0])) & 255) / 255
        colours = np.where(rgb <= .04045, rgb / 12.92, np.power((rgb + .055) / 1.055, 2.4))
        coating = np.column_stack([shape[:, 1], shape[:, 2], shape[:, 3] / 3, light])
        values = {
            'POSITION': self.accessor(positions.astype(np.float32), 'VEC3', bounds=True),
            'NORMAL': self.accessor(np.rint(np.pad(normals * 127, ((0, 0), (0, 1)))).astype(np.int8), 'VEC3', True),
            'TANGENT': self.accessor(np.rint(tangent[kept] * 127).astype(np.int8), 'VEC4', True),
            'TEXCOORD_0': self.accessor(np.rint(uv[kept] * 65535).astype(np.uint16), 'VEC2', True),
            'COLOR_0': self.accessor(np.rint(np.column_stack([colours, np.ones(len(colours))]) * 255).astype(np.uint8), 'VEC4', True),
            '_FINISH': self.accessor(np.rint(coating * 255).astype(np.uint8), 'VEC4', True),
        }
        primitive = {'attributes': values, 'indices': self.accessor(remap[triangles].reshape(-1).astype(np.uint16), 'SCALAR'), 'material': 0}
        self.nodes.append(dict(name=name, mesh=len(self.meshes)))
        self.meshes.append(dict(name=name, primitives=[primitive]))
        print(f'{name}: {len(triangles)} triangles, {len(kept)} vertices', flush=True)
        bpy.data.meshes.remove(mesh)

    def write(self, target: Path) -> None:
        images = [dict(name=name, mimeType='image/png', bufferView=self.blob(data, {})) for name, data in zip(CHANNELS, textures())]
        textures_ = [dict(source=i, sampler=0) for i in range(len(images))]
        metal = dict(baseColorTexture=dict(index=0), metallicRoughnessTexture=dict(index=2), metallicFactor=1, roughnessFactor=1)
        finish = dict(name='Fuselage', normalTexture=dict(index=1, scale=.62), pbrMetallicRoughness=metal)
        self.data.extend(bytes(-len(self.data) % 4))
        model = {
            'asset': dict(version='2.0', generator='Rainline / Blender'), 'scene': 0, 'scenes': [dict(nodes=list(range(len(self.nodes))))],
            'nodes': self.nodes, 'meshes': self.meshes, 'materials': [finish], 'textures': textures_, 'images': images,
            'samplers': [dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497)],
            'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'],
            'buffers': [dict(byteLength=len(self.data))], 'bufferViews': self.views, 'accessors': self.accessors,
        }
        text = json.dumps(model, separators=(',', ':')).encode()
        text += b' ' * (-len(text) % 4)
        header = struct.pack('<IIIII', 0x46546C67, 2, 28 + len(text) + len(self.data), len(text), 0x4E4F534A)
        target.write_bytes(header + text + struct.pack('<II', len(self.data), 0x004E4942) + bytes(self.data))


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    path, target = sys.argv[sys.argv.index('--') + 1:]
    drill = json.loads(Path(path).read_text())
    writer = Export()
    for name, solid in design(drill).items():
        writer.piece(name, solid)
    writer.write(Path(target))


main()
