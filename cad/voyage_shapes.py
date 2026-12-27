from __future__ import annotations

import json
import math
import subprocess
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

import cadquery as cq
import numpy as np
from OCP.BRep import BRep_Tool
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.GeomLProp import GeomLProp_SLProps
from OCP.TopAbs import TopAbs_REVERSED
from OCP.TopLoc import TopLoc_Location

ROOT = Path(__file__).resolve().parent.parent
READ = "import * as plan from './src/world/voyage/kit-plan.ts'; console.log(JSON.stringify({ screws: plan.SCREWS, head: plan.HEAD, rockets: plan.ROCKETS, finishes: plan.KIT_FINISHES }));"
PLAN = json.loads(subprocess.run(['node', '--experimental-strip-types', '--no-warnings', '--input-type=module', '-e', READ], cwd=ROOT, check=True, capture_output=True, text=True).stdout)
Triple = tuple[float, float, float]
Solid = cq.Workplane
FINE, ROUGH = (0.0032, 0.62), (0.006, 0.8)
SMOOTH_JOIN = 0.985


@dataclass(frozen=True)
class Mesh:
    v: np.ndarray
    n: np.ndarray
    t: np.ndarray

    def rotate(self, _: Triple, axis: Triple, degrees: float) -> 'Mesh':
        by = turning(axis, math.radians(degrees))
        return Mesh(self.v @ by.T, self.n @ by.T, self.t)


@dataclass(frozen=True)
class Piece:
    part: str
    kind: str
    shape: Solid | Mesh


PIECES: list[Piece] = []


def add(part: str, kind: str, shape: Solid | Mesh) -> None:
    if kind not in PLAN['finishes']:
        raise ValueError(f'{part} wants an unknown finish {kind}')
    PIECES.append(Piece(part, kind, shape))


def kinds() -> dict[str, list[str]]:
    return {part: sorted({piece.kind for piece in PIECES if piece.part == part}) for part in dict.fromkeys(piece.part for piece in PIECES)}


def turning(axis: Triple, angle: float) -> np.ndarray:
    x, y, z = np.array(axis, dtype=float) / np.linalg.norm(axis)
    c, s, d = math.cos(angle), math.sin(angle), 1 - math.cos(angle)
    return np.array([[c + x * x * d, x * y * d - z * s, x * z * d + y * s], [y * x * d + z * s, c + y * y * d, y * z * d - x * s], [z * x * d - y * s, z * y * d + x * s, c + z * z * d]])


def soft(body: Solid, size: float, which: str | None = None) -> Solid:
    for share in (1.0, 0.6, 0.35):
        try:
            made = body.edges(which).chamfer(size * share)
            if made.val().isValid() and made.val().Volume() > 0:
                return made
        except Exception:
            continue
    return body


def box(x: float, y: float, z: float) -> Solid:
    return cq.Workplane('XY').box(x, y, z)


def wedge(x: float, y: float, z: float) -> Solid:
    return cq.Workplane('YZ').polyline([(0, -z / 2), (0, z / 2), (-y * 0.3, z / 2), (-y, -z * 0.2), (-y, -z / 2)]).close().extrude(x / 2, both=True)


def plane_at(at: Triple, way: Triple) -> cq.Plane:
    w = np.array(way, dtype=float) / np.linalg.norm(way)
    side = np.cross((0, 1, 0) if abs(w[1]) < 0.9 else (1, 0, 0), w)
    return cq.Plane(origin=tuple(at), xDir=tuple(side / np.linalg.norm(side)), normal=tuple(w))


def rod(a: Triple, b: Triple, radius: float, _: int = 0) -> Solid:
    way = np.array(b) - np.array(a)
    long = float(np.linalg.norm(way))
    body = cq.Workplane(plane_at(a, tuple(way))).circle(radius).extrude(long)
    return soft(body, min(radius * 0.16, long * 0.1, 0.006), '%CIRCLE')


def tube(a: Triple, b: Triple, radius: float, hole: float, _: int = 0) -> Solid:
    way = np.array(b) - np.array(a)
    return cq.Workplane(plane_at(a, tuple(way))).circle(radius).circle(hole).extrude(float(np.linalg.norm(way)))


def ring(at: Triple, way: Triple, radius: float, high: float, _: int = 0) -> Solid:
    w = np.array(way, dtype=float) / np.linalg.norm(way)
    body = cq.Workplane(plane_at(tuple(np.array(at) - w * high / 2), way)).circle(radius).extrude(high)
    return soft(body, min(high * 0.22, radius * 0.12, 0.006), '%CIRCLE')


def disc(at: Triple, way: Triple, radius: float, high: float) -> Solid:
    return cq.Workplane(plane_at(at, way)).circle(radius).extrude(high)



def bar(a: Triple, b: Triple, wide: float, deep: float, ends: float) -> Solid:
    way = np.array(b, dtype=float) - np.array(a, dtype=float)
    long = float(np.linalg.norm(way))
    w = way / long
    across = np.array((1.0, 0.0, 0.0))
    plane = cq.Plane(origin=tuple(a), xDir=tuple(across), normal=tuple(w))
    return cq.Workplane(plane).rect(wide, deep).workplane(offset=long).rect(wide * 0.92, ends).loft(ruled=True)


def turned(profile: Sequence[tuple[float, float]], _: int = 0) -> Solid:
    points = [(max(r, 0.0), z) for r, z in profile]
    return cq.Workplane('XZ').polyline(points).close().revolve(360, (0, 0, 0), (0, 1, 0))


def bolts(at: Sequence[Triple], way: Triple, radius: float) -> Solid:
    made = None
    for place in at:
        body = cq.Workplane(plane_at(place, way)).polygon(6, radius * 2.1).extrude(radius * 0.85)
        made = body if made is None else made.add(body)
    if made is None:
        raise ValueError('no bolts to place')
    return cq.Workplane('XY').newObject([cq.Compound.makeCompound([solid for item in made.objects for solid in item.Solids()])])


def pick(at: tuple[float, float], lean: float, radius: float, long: float) -> list[tuple[str, Solid]]:
    r, z = at
    turn = math.radians(lean)
    way = (0.0, math.sin(turn), math.cos(turn))
    seat = (0.0, r - way[1] * radius * 0.7, z - way[2] * radius * 0.7)
    collar = cq.Workplane(plane_at(seat, way)).polygon(10, radius * 3.3).workplane(offset=long * 0.62).polygon(10, radius * 2.3).loft(ruled=True)
    tip_at = tuple(np.array(seat) + np.array(way) * long * 0.6)
    tip = cq.Workplane(plane_at(tip_at, way)).polygon(8, radius * 1.9).workplane(offset=long * 0.42).polygon(8, radius * 1.45).loft(ruled=True)
    point_at = tuple(np.array(tip_at) + np.array(way) * long * 0.42)
    point = cq.Workplane(plane_at(point_at, way)).polygon(8, radius * 1.45).workplane(offset=long * 0.5).polygon(8, radius * 0.4).loft(ruled=True)
    return [('steel', collar), ('carbide', tip), ('carbide', point)]


def tooth(at: tuple[float, float], lean: float, wide: float, deep: float, tall: float) -> list[tuple[str, Solid]]:
    turn = math.radians(lean)
    way = np.array((0.0, math.sin(turn), math.cos(turn)))
    seat = np.array((0.0, at[0], at[1])) - way * tall * 0.3
    stem = cq.Workplane(cq.Plane(origin=tuple(seat), xDir=(1, 0, 0), normal=tuple(way))).rect(wide, deep).workplane(offset=tall * 0.86).rect(wide * 0.8, deep * 0.52).loft(ruled=True)
    cap = cq.Workplane(cq.Plane(origin=tuple(seat + way * tall * 0.8), xDir=(1, 0, 0), normal=tuple(way))).rect(wide * 0.88, deep * 0.62).workplane(offset=tall * 0.5).rect(wide * 0.66, deep * 0.16).loft(ruled=True)
    return [('steel', stem), ('carbide', cap)]


def lit(points: np.ndarray, corners: np.ndarray) -> np.ndarray:
    a, b, c = (points[corners[:, k]] for k in range(3))
    face = np.cross(b - a, c - a)
    normals = np.zeros_like(points)
    for k in range(3):
        np.add.at(normals, corners[:, k], face)
    return normals / np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-12)


def grid(rows: int, columns: int, start: int, flip: bool) -> list[tuple[int, int, int]]:
    made = []
    for i in range(rows - 1):
        for j in range(columns - 1):
            a, b, c, d = start + i * columns + j, start + i * columns + j + 1, start + (i + 1) * columns + j, start + (i + 1) * columns + j + 1
            made += [(a, c, b), (b, c, d)] if flip else [(a, b, c), (b, d, c)]
    return made


def closed(top: np.ndarray, bottom: np.ndarray) -> Mesh:
    rows, columns = top.shape[:2]
    middle = (top + bottom).reshape(-1, 3) / 2
    centre = middle.mean(axis=0)
    parts, corners, offset = [], [], 0
    for sheet in (top, bottom):
        faces = np.array(grid(rows, columns, 0, False))
        flat = sheet.reshape(-1, 3)
        out = (flat - middle)
        side = np.einsum('ij,ij->', lit(flat, faces), out if np.abs(out).sum() > 1e-9 else flat - centre)
        parts.append((flat, faces if side > 0 else faces[:, ::-1]))
    rim_top = np.concatenate([top[0], top[1:, -1], top[-1, -2::-1], top[-2:0:-1, 0]])
    rim_bottom = np.concatenate([bottom[0], bottom[1:, -1], bottom[-1, -2::-1], bottom[-2:0:-1, 0]])
    count = len(rim_top)
    wall = np.concatenate([rim_top, rim_bottom])
    faces = np.array([face for i in range(count) for face in ((i, (i + 1) % count, count + i), ((i + 1) % count, count + (i + 1) % count, count + i))])
    outward = np.einsum('ij,ij->', lit(wall, faces), wall - centre)
    parts.append((wall, faces if outward > 0 else faces[:, ::-1]))
    points, normals = [], []
    for flat, faces in parts:
        points.append(flat)
        normals.append(lit(flat, faces))
        corners.append(faces + offset)
        offset += len(flat)
    return Mesh(np.concatenate(points), np.concatenate(normals), np.concatenate(corners))


def faired(sheet: np.ndarray, thick: float) -> Mesh:
    faces = np.array(grid(sheet.shape[0], sheet.shape[1], 0, False))
    normals = lit(sheet.reshape(-1, 3), faces).reshape(sheet.shape)
    return closed(sheet + normals * thick / 2, sheet - normals * thick / 2)


def blade(plan: dict, turn: float, rows: int = 9, columns: int = 9) -> Mesh:
    root, reach = plan['hub'] * 0.8, plan['reach']
    top, bottom = np.zeros((rows, columns, 3)), np.zeros((rows, columns, 3))
    for i, share in enumerate(np.linspace(0, 1, rows)):
        r = root + (reach - root) * share
        c0, c1, c2 = plan['chord']
        chord = c0 * (1 - share) ** 2 + 2 * c1 * 1.18 * share * (1 - share) + c2 * share ** 2
        if share > 0.72:
            chord *= math.sqrt(max(1 - ((share - 0.72) / 0.29) ** 2, 0.03))
        pitch = math.radians(plan['pitch'][0] + (plan['pitch'][1] - plan['pitch'][0]) * share ** 0.7)
        thick = plan['thick'][0] + (plan['thick'][1] - plan['thick'][0]) * share ** 0.6
        skew = math.radians(plan['skew']) * share ** 1.6
        for j, along in enumerate(np.linspace(0, 1, columns)):
            c = 0.5 - 0.5 * math.cos(math.pi * along)
            half = thick * 2.4 * (0.2969 * math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.0986 * c ** 4) + 0.0011
            bow = 0.055 * chord * 4 * c * (1 - c)
            for sheet, side in ((top, 1), (bottom, -1)):
                x, y = (c - 0.42) * chord, bow + side * half
                around, forward = x * math.cos(pitch) - y * math.sin(pitch), -x * math.sin(pitch) - y * math.cos(pitch)
                angle = turn + around / max(r, 0.03) + skew
                sheet[i, j] = (math.sin(angle) * r, math.cos(angle) * r, forward + 0.018)
    return closed(top, bottom)


def fluted(profile: Sequence[tuple[float, float]], count: int, proud: float, per: int = 4) -> Mesh:
    columns = count * per + 1
    sheet = np.zeros((len(profile), columns, 3))
    for i, (r, z) in enumerate(profile):
        for j in range(columns):
            across, turn = (j % per) / per * 2 - 1, j * math.tau / (count * per)
            wide = r + proud * math.sqrt(max(1 - across * across * 0.92, 0))
            sheet[i, j] = (math.sin(turn) * wide, math.cos(turn) * wide, z)
    points, faces = sheet.reshape(-1, 3), np.array(grid(len(profile), columns, 0, False))
    normals = lit(points, faces)
    if np.einsum('ij,ij->', normals[:, :2], points[:, :2]) < 0:
        faces, normals = faces[:, ::-1], -normals
    return Mesh(points, normals, faces)


def facets(shape: Solid, detail: tuple[float, float]) -> Mesh:
    points, normals, corners, offset = [], [], [], 0
    for item in shape.objects:
        BRepMesh_IncrementalMesh(item.wrapped, detail[0], False, detail[1], True)
        for face in item.Faces():
            where = TopLoc_Location()
            mesh = BRep_Tool.Triangulation_s(face.wrapped, where)
            if mesh is None:
                continue
            by = where.Transformation()
            surface = BRep_Tool.Surface_s(face.wrapped)
            count, back = mesh.NbNodes(), face.wrapped.Orientation() == TopAbs_REVERSED
            at = np.array([(p.X(), p.Y(), p.Z()) for p in (mesh.Node(i + 1).Transformed(by) for i in range(count))])
            way = np.zeros((count, 3))
            for i in range(count):
                uv = mesh.UVNode(i + 1)
                look = GeomLProp_SLProps(surface, uv.X(), uv.Y(), 1, 1e-9)
                if look.IsNormalDefined():
                    d = look.Normal()
                    way[i] = (d.X(), d.Y(), d.Z())
            faces = np.array([(t.Value(1) - 1, t.Value(2) - 1, t.Value(3) - 1) for t in (mesh.Triangle(i + 1) for i in range(mesh.NbTriangles()))])
            if back:
                faces, way = faces[:, ::-1], -way
            missing = np.linalg.norm(way, axis=1) < 0.5
            if missing.any():
                way[missing] = lit(at, faces)[missing]
            points.append(at)
            normals.append(way)
            corners.append(faces + offset)
            offset += count
    return Mesh(np.concatenate(points), np.concatenate(normals), np.concatenate(corners))


def export(out: Path, details: dict[str, tuple[float, float]]) -> None:
    out.mkdir(parents=True, exist_ok=True)
    arrays, listed = {}, []
    for size, detail in details.items():
        total: dict[str, int] = {}
        for piece in PIECES:
            mesh = piece.shape if isinstance(piece.shape, Mesh) else facets(piece.shape, detail)
            index = len(listed)
            arrays[f'{index}.v'], arrays[f'{index}.n'], arrays[f'{index}.t'] = mesh.v.astype(np.float32), mesh.n.astype(np.float32), mesh.t.astype(np.int32)
            listed.append({'size': size, 'part': piece.part, 'kind': piece.kind})
            total[piece.part] = total.get(piece.part, 0) + len(mesh.t)
        print(size, sum(total.values()), 'triangles', json.dumps(total))
    np.savez(out / 'parts.npz', **arrays)
    (out / 'parts.json').write_text(json.dumps({'pieces': listed, 'finishes': PLAN['finishes']}))
