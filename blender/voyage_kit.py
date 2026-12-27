from __future__ import annotations

import json
import math
import struct
import sys
import time
from dataclasses import dataclass
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

FOLDER, OUT = Path(sys.argv[1]), Path(sys.argv[2])
NAMES = {'full': 'voyage-kit.glb', 'light': 'voyage-kit-light.glb'}
SHADE = {'rays': 48, 'reach': 0.3, 'lift': 0.0016, 'floor': 0.05, 'power': 1.5}
HIDDEN = 0.012
THIN = {'light': 0.42}
WELD = 1e5
FLOAT, BYTE, UBYTE, USHORT, UINT = 5126, 5120, 5121, 5123, 5125
VERTICES, INDICES = 34962, 34963
PAINT = 'paint'


@dataclass
class Part:
    name: str
    v: np.ndarray
    n: np.ndarray
    t: np.ndarray
    kind: np.ndarray
    shade: np.ndarray


def gathered(size: str) -> tuple[list[Part], list[str]]:
    sheet, arrays = json.loads((FOLDER / 'parts.json').read_text()), np.load(FOLDER / 'parts.npz')
    finishes, made = sheet['finishes'], []
    for name in dict.fromkeys(piece['part'] for piece in sheet['pieces']):
        points, normals, corners, kinds, offset = [], [], [], [], 0
        for i, piece in enumerate(sheet['pieces']):
            if piece['part'] != name or piece['size'] != size:
                continue
            v, n, t = arrays[f'{i}.v'].astype(np.float64), arrays[f'{i}.n'].astype(np.float64), arrays[f'{i}.t'].astype(np.int64)
            a, b, c = (v[t[:, k]] for k in range(3))
            t = t[np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-11]
            points.append(v)
            normals.append(n)
            corners.append(t + offset)
            kinds.append(np.full(len(v), finishes.index(piece['kind'])))
            offset += len(v)
        v, n, t, kind = np.concatenate(points), np.concatenate(normals), np.concatenate(corners), np.concatenate(kinds)
        made.append(Part(name, v, n, t, kind, np.ones(len(v))))
    return made, finishes


def fan() -> np.ndarray:
    rays, golden = SHADE['rays'], math.pi * (3 - 5 ** 0.5)
    radius = np.sqrt((np.arange(rays) + 0.5) / rays)
    return np.stack([radius * np.cos(np.arange(rays) * golden), radius * np.sin(np.arange(rays) * golden), np.sqrt(1 - radius ** 2)], axis=1)


FAN = fan()


def open_shares(points: np.ndarray, normals: np.ndarray, world: BVHTree) -> np.ndarray:
    values = np.empty(len(points))
    for i, (at, way) in enumerate(zip(points, normals)):
        side = np.cross(way, (0, 1, 0) if abs(way[1]) < 0.9 else (1, 0, 0))
        side /= max(np.linalg.norm(side), 1e-9)
        start, total = Vector(at + way * SHADE['lift']), 0.0
        for ray in FAN @ np.stack([side, np.cross(way, side), way]):
            gap = world.ray_cast(start, Vector(ray), SHADE['reach'])[3]
            total += 1 if gap is None else min(1.0, gap / SHADE['reach']) ** SHADE['power']
        values[i] = total / len(FAN)
    return values


def welded(part: Part) -> Part:
    keys = np.concatenate([np.round(part.v * WELD), np.round(part.n * 50), part.kind[:, None]], axis=1).astype(np.int64)
    _, first, back = np.unique(keys, axis=0, return_index=True, return_inverse=True)
    t = back.reshape(-1)[part.t]
    t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    return Part(part.name, part.v[first], part.n[first], t, part.kind[first], part.shade[first])


def compact(part: Part) -> Part:
    used, back = np.unique(part.t, return_inverse=True)
    return Part(part.name, part.v[used], part.n[used], back.reshape(-1, 3), part.kind[used], part.shade[used])


def seen(part: Part) -> Part:
    world = BVHTree.FromPolygons(part.v.tolist(), part.t.tolist(), all_triangles=True)
    a, b, c = (part.v[part.t[:, k]] for k in range(3))
    way = np.cross(b - a, c - a)
    way /= np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-12)
    middle = open_shares((a + b + c) / 3, way, world)
    part.shade = open_shares(part.v, part.n, world)
    corner = np.maximum.reduce([part.shade[part.t[:, k]] for k in range(3)])
    return compact(Part(part.name, part.v, part.n, part.t[(middle > HIDDEN) | (corner > HIDDEN * 3)], part.kind, part.shade))


def thinned(part: Part, share: float) -> Part:
    pieces, offset = [], 0
    for kind in np.unique(part.kind):
        chosen = part.t[(part.kind[part.t[:, 0]] == kind)]
        used, back = np.unique(chosen, return_inverse=True)
        mesh = bpy.data.meshes.new('part')
        mesh.from_pydata(part.v[used].tolist(), [], back.reshape(-1, 3).tolist())
        thing = bpy.data.objects.new('part', mesh)
        bpy.context.scene.collection.objects.link(thing)
        weld = thing.modifiers.new('weld', 'WELD')
        weld.merge_threshold = 0.0004
        less = thing.modifiers.new('less', 'DECIMATE')
        less.ratio = share
        made = thing.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        made.calc_loop_triangles()
        v = np.array([tuple(vertex.co) for vertex in made.vertices]).reshape(-1, 3)
        t = np.array([tuple(face.vertices) for face in made.loop_triangles]).reshape(-1, 3)
        bpy.data.objects.remove(thing)
        if len(t):
            pieces.append((v, t, kind))
    points, normals, corners, kinds = [], [], [], []
    for v, t, kind in pieces:
        flat, n, faces = split_at_edges(v, t, math.radians(38))
        points.append(flat)
        normals.append(n)
        corners.append(faces + offset)
        kinds.append(np.full(len(flat), kind))
        offset += len(flat)
    v = np.concatenate(points)
    return Part(part.name, v, np.concatenate(normals), np.concatenate(corners), np.concatenate(kinds), np.ones(len(v)))


def split_at_edges(v: np.ndarray, t: np.ndarray, sharp: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    a, b, c = (v[t[:, k]] for k in range(3))
    face = np.cross(b - a, c - a)
    unit = face / np.maximum(np.linalg.norm(face, axis=1, keepdims=True), 1e-12)
    around: dict[int, list[int]] = {}
    for i, corner in enumerate(t):
        for k in corner:
            around.setdefault(int(k), []).append(i)
    points, normals, faces, held = [], [], np.empty_like(t), {}
    for i, corner in enumerate(t):
        for k, place in enumerate(corner):
            near = [j for j in around[int(place)] if unit[j] @ unit[i] > math.cos(sharp)]
            way = face[near].sum(axis=0)
            way /= max(np.linalg.norm(way), 1e-12)
            key = (int(place), *np.round(way * 40).astype(int))
            if key not in held:
                held[key] = len(points)
                points.append(v[place])
                normals.append(way)
            faces[i, k] = held[key]
    return np.array(points), np.array(normals), faces


def rolled(part: Part) -> Part:
    a, b, c = (part.v[part.t[:, k]] for k in range(3))
    face = np.cross(b - a, c - a)
    spots, back = np.unique(np.round(part.v * WELD).astype(np.int64), axis=0, return_inverse=True)
    back = back.reshape(-1)
    order = np.argsort(back[part.t].reshape(-1), kind='stable')
    faces_at, starts = (order // 3), np.searchsorted(back[part.t].reshape(-1)[order], np.arange(len(spots) + 1))
    unit = face / np.maximum(np.linalg.norm(face, axis=1, keepdims=True), 1e-12)
    size = np.linalg.norm(face, axis=1)
    made = part.n.copy()
    for i, (spot, way, kind) in enumerate(zip(back, part.n, part.kind)):
        near = faces_at[starts[spot]:starts[spot + 1]]
        near = near[(part.kind[part.t[near, 0]] == kind) & (unit[near] @ way > 0.62)]
        if len(near):
            sum_ = (unit[near] * size[near, None]).sum(axis=0) + way * size[near].max() * 0.15
            made[i] = sum_ / max(np.linalg.norm(sum_), 1e-12)
    return Part(part.name, part.v, made, part.t, part.kind, part.shade)


class Packer:
    def __init__(self) -> None:
        self.data, self.views, self.accessors = bytearray(), [], []

    def accessor(self, values: np.ndarray, form: str, target: int, bounds: bool = False, stride: int = 0, normalised: bool = False) -> int:
        self.data.extend(b'\0' * (-len(self.data) % 4))
        raw = values.tobytes()
        self.views.append({'buffer': 0, 'byteOffset': len(self.data), 'byteLength': len(raw), 'target': target, **({'byteStride': stride} if stride else {})})
        self.data.extend(raw)
        kind = {'f': FLOAT, 'b': BYTE, 'B': UBYTE, 'H': USHORT, 'I': UINT}[values.dtype.char]
        entry = {'bufferView': len(self.views) - 1, 'componentType': kind, 'count': len(values), 'type': form, **({'normalized': True} if normalised else {})}
        if bounds:
            entry |= {'min': values.min(axis=0).tolist(), 'max': values.max(axis=0).tolist()}
        self.accessors.append(entry)
        return len(self.accessors) - 1


def padded(values: np.ndarray) -> np.ndarray:
    wide = np.zeros((len(values), 4), dtype=values.dtype)
    wide[:, 0] = values
    return wide


def write_glb(target: Path, parts: list[Part], finishes: list[str]) -> None:
    pack, meshes, nodes, total = Packer(), [], [], 0
    paint = finishes.index(PAINT)
    for part in parts:
        primitives = []
        for material, chosen in enumerate((part.kind[part.t[:, 0]] != paint, part.kind[part.t[:, 0]] == paint)):
            if not chosen.any():
                continue
            own = compact(Part(part.name, part.v, part.n, part.t[chosen], part.kind, part.shade))
            total += len(own.t)
            ways = np.zeros((len(own.v), 4), dtype=np.int8)
            ways[:, :3] = np.round(own.n * 127)
            shade = np.round(255 * np.clip(own.shade, SHADE['floor'], 1)).astype(np.uint8)
            corners = own.t.reshape(-1)
            primitives.append({
                'attributes': {
                    'POSITION': pack.accessor(own.v.astype(np.float32), 'VEC3', VERTICES, True), 'NORMAL': pack.accessor(ways, 'VEC3', VERTICES, False, 4, True),
                    '_AO': pack.accessor(padded(shade), 'SCALAR', VERTICES, False, 4, True), '_KIND': pack.accessor(padded(own.kind.astype(np.uint8)), 'SCALAR', VERTICES, False, 4),
                },
                'indices': pack.accessor(corners.astype(np.uint16 if len(own.v) < 65536 else np.uint32), 'SCALAR', INDICES), 'material': material,
            })
        meshes.append({'name': part.name, 'primitives': primitives})
        nodes.append({'name': part.name, 'mesh': len(meshes) - 1})
    nodes.append({'name': 'VoyageKit', 'children': list(range(len(nodes)))})
    model = {
        'asset': {'version': '2.0', 'generator': 'Rainline voyage kit'}, 'scene': 0, 'scenes': [{'nodes': [len(nodes) - 1]}], 'nodes': nodes, 'meshes': meshes,
        'materials': [{'name': 'Machine', 'pbrMetallicRoughness': {'metallicFactor': 1, 'roughnessFactor': 0.4}}, {'name': 'Paint', 'pbrMetallicRoughness': {'metallicFactor': 0.2, 'roughnessFactor': 0.3}}],
        'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'], 'accessors': pack.accessors, 'bufferViews': pack.views, 'buffers': [{'byteLength': len(pack.data)}],
    }
    text = json.dumps(model, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    pack.data.extend(b'\0' * (-len(pack.data) % 4))
    whole = 28 + len(text) + len(pack.data)
    target.write_bytes(struct.pack('<III', 0x46546C67, 2, whole) + struct.pack('<II', len(text), 0x4E4F534A) + text + struct.pack('<II', len(pack.data), 0x004E4942) + bytes(pack.data))
    print(f'{target.name}: {total} triangles, {sum(len(part.v) for part in parts)} vertices, {whole / 1048576:.2f} MB')


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    OUT.mkdir(parents=True, exist_ok=True)
    begun = time.time()
    parts, finishes = gathered('full')
    full = [rolled(seen(welded(part))) for part in parts]
    print(json.dumps({part.name: len(part.t) for part in full}), f'{time.time() - begun:.0f} s', flush=True)
    write_glb(OUT / NAMES['full'], full, finishes)
    light = [seen(thinned(part, THIN['light'])) for part in full]
    write_glb(OUT / NAMES['light'], light, finishes)
    print(f'{time.time() - begun:.0f} s')


main()
