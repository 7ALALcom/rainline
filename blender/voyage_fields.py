from pathlib import Path
import hashlib
import json
import struct
import sys

import bpy
import numpy as np

SOURCE, OUTPUT = Path(sys.argv[-2]), Path(sys.argv[-1])
PLAN = json.loads(SOURCE.read_bytes())
SHAPE = PLAN['shape']
STEP = PLAN['step']
PITCH = SHAPE['pitch']
STRIDE = SHAPE['stride']
ROWS, COLUMNS = SHAPE['rows'], SHAPE['columns']
AT = PLAN['locations']
SAMPLES = 96
BOUNCES = 4
SEED = 1321
HALF = .0015
MINIMUM = 1e-7
LUMA = np.array([.2126, .7152, .0722], dtype=np.float32)
ROTATE = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], dtype=np.float32)
SKY = {'centre': 180, 'radius': 328, 'size': [96, 48], 'bed': [.36, .33, .25], 'spot': .45}
OCEAN = {'rise': .7, 'fall': .6, 'stone': [.14, .175, .165]}
SPACE = {'radius': 72, 'size': 17, 'start': 900, 'gap': 155}
ROCK = {'shine': .47, 'ice': [.2, .48, .66], 'magma': [1.42, .37, .052], 'core': [.54, .23, .096]}
TEXTURE = {'base': .8, 'amount': .2, 'broad': .17, 'fine': .12, 'across': 5, 'rise': 4}
FILL = {'rear': .24, 'crystals': .4, 'lake': .36, 'core': [.85, .5, .4]}
GEM = {'sides': 6, 'shaft': .85, 'tip': .03, 'light': .22}
OFFSET = np.array(PLAN['frames'][0][0])

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = SAMPLES
scene.cycles.seed = SEED
scene.cycles.max_bounces = scene.cycles.diffuse_bounces = BOUNCES
scene.cycles.use_denoising = False
scene.cycles.use_adaptive_sampling = False
scene.cycles.use_auto_tile = False
scene.render.bake.target = 'VERTEX_COLORS'


def route() -> np.ndarray:
    frames = np.array(PLAN['frames'])
    frames[:, 0] -= OFFSET
    centre = AT['centre'] // STEP
    post = frames[centre:]
    before, after = frames[centre - 1], post[0].copy()
    turn = after[1:].T @ before[1:]
    post[:, 0] -= after[0]
    post[:] = post @ turn
    post[:, 0] += before[0] + STEP * before[3]
    return frames


def geometry(name: str, corners: np.ndarray) -> bpy.types.Object:
    faces, size, _ = corners.shape
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(size * faces)
    mesh.vertices.foreach_set('co', (corners.astype(np.float32) @ ROTATE).ravel())
    mesh.loops.add(size * faces)
    mesh.loops.foreach_set('vertex_index', np.arange(size * faces, dtype=np.int32))
    mesh.polygons.add(faces)
    mesh.polygons.foreach_set('loop_start', np.arange(0, size * faces, size, dtype=np.int32))
    mesh.update(calc_edges=True)
    thing = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(thing)
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    material.node_tree.nodes.clear()
    material.cycles.emission_sampling = 'NONE'
    mesh.materials.append(material)
    return thing


def tiles(values: np.ndarray, wrap: bool = True) -> np.ndarray:
    if wrap:
        values = np.concatenate([values, values[..., :1, :]], axis=-2)
    return np.stack([values[..., :-1, :-1, :], values[..., :-1, 1:, :], values[..., 1:, 1:, :], values[..., 1:, :-1, :]], axis=-2).reshape(-1, 4, 3)


def panels(name: str, points: np.ndarray, emission: np.ndarray, albedo: np.ndarray | None = None, wrap: bool = True) -> None:
    obj = geometry(name, tiles(points, wrap))
    tree = obj.data.materials[0].node_tree
    finish = tree.nodes.new('ShaderNodeOutputMaterial')

    def shade(label: str, values: np.ndarray, kind: str) -> bpy.types.NodeSocket:
        rgb = tiles(np.broadcast_to(values, points.shape), wrap).reshape(-1, 3)
        rgba = np.column_stack((rgb, np.ones(len(rgb))))
        data = obj.data.color_attributes.new(name=label, type='FLOAT_COLOR', domain='CORNER')
        data.data.foreach_set('color', rgba.astype(np.float32).ravel())
        source = tree.nodes.new('ShaderNodeAttribute')
        source.attribute_name = label
        shader = tree.nodes.new(kind)
        tree.links.new(source.outputs[0], shader.inputs[0])
        return shader.outputs[0]

    light = shade('Radiance', emission, 'ShaderNodeEmission')
    if albedo is not None:
        both = tree.nodes.new('ShaderNodeAddShader')
        tree.links.new(light, both.inputs[0])
        tree.links.new(shade('Reflectance', albedo, 'ShaderNodeBsdfDiffuse'), both.inputs[1])
        light = both.outputs[0]
    tree.links.new(light, finish.inputs[0])
    print(name, len(obj.data.polygons), 'faces', flush=True)


def sphere(columns: int, rows: int) -> np.ndarray:
    angle = np.arange(columns) * 2 * np.pi / columns
    pitch = np.linspace(-.5, .5, rows + 1)[:, None] * np.pi
    return np.stack([np.cos(angle) * np.cos(pitch), np.broadcast_to(np.sin(pitch), (rows + 1, columns)), np.sin(angle) * np.cos(pitch)], axis=-1)


def water(frames: np.ndarray) -> None:
    directions = sphere(*SKY['size'])
    sky = PLAN['skies']['reef']
    height = directions[..., 1:2]
    end = np.where(height >= 0, sky['up'], sky['down'])
    radiance = sky['level'] + (end - sky['level']) * np.abs(height) ** np.where(height >= 0, OCEAN['rise'], OCEAN['fall'])
    sun = np.maximum(0, directions @ PLAN['seaSun']) ** sky['tight']
    radiance += np.array(sky['sun']) * sun[..., None] * SKY['spot']
    panels('Filtered light', frames[SKY['centre'] // STEP, 0] + SKY['radius'] * directions, radiance)
    floor = np.array(PLAN['seabed']) - OFFSET
    panels('Sand', floor, np.zeros(3), np.array(SKY['bed']), wrap=False)


def tunnel(frames: np.ndarray, radius: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    angle = np.arange(radius.shape[1]) * 2 * np.pi / radius.shape[1]
    x, y = np.cos(angle)[None, :, None], np.sin(angle)[None, :, None]
    wall = frames[:, None, 0] + radius[..., None] * (frames[:, None, 1] * x + frames[:, None, 2] * y)
    return wall, x, y


def earth(frames: np.ndarray) -> None:
    depth = AT['trench'] // STEP
    trench = PLAN['trench']
    wall, x, y = tunnel(frames[depth:depth + len(trench)], np.array([line['radius'] for line in trench]))
    change = np.array([line['light'] for line in trench])[:, None, None]
    shallow, deep = PLAN['skies']['reef'], PLAN['skies']['deep']
    surface = shallow['level'] + np.maximum(0, y) * shallow['up']
    below = deep['level'] + np.maximum(0, y) * deep['up'] + np.maximum(0, -y) * deep['down']
    panels('Trench', wall, (surface * (1 - change) + below * change) * ROCK['shine'], np.array(OCEAN['stone']))

    rocks = PLAN['rocks']
    depth = AT['bites'] // STEP
    wall, x, y = tunnel(frames[depth:depth + len(rocks)], np.array([line['radius'] for line in rocks]))

    def tones(key: str) -> np.ndarray:
        return np.array([line[key] for line in rocks])[:, None, :]

    def where(key: str) -> np.ndarray:
        return np.array([line['rock'] == key for line in rocks])[:, None, None]

    v = np.arange(len(rocks))[:, None, None] * STEP + AT['bites']
    sun = tones('sun')
    side = np.maximum(0, x * sun[..., :1] + y * sun[..., 1:2])
    albedo = tones('albedo')
    shade = TEXTURE['base'] + TEXTURE['amount'] * np.sin(v * TEXTURE['broad'] + x * TEXTURE['across']) * np.cos(v * TEXTURE['fine'] - y * TEXTURE['rise'])
    glow = tones('glow') + side * tones('key') * ROCK['shine'] + tones('back') * (1 - side) * FILL['rear']
    ice = where('crystals') * np.maximum(0, y - x * FILL['crystals']) ** 2
    magma = where('magma') * np.maximum(0, -y + x * FILL['lake']) ** 2
    base, tilt, high = FILL['core']
    core = where('core') * (base + tilt * x + high * y)
    glow += ice * ROCK['ice'] + magma * ROCK['magma'] + core * ROCK['core']
    panels('Mantle', wall, shade * glow, albedo)


def crystals(frames: np.ndarray) -> None:
    plan = PLAN['crystals']
    gem = plan['gems']
    if not gem:
        return
    seat = frames[plan['seat'] // STEP]
    at = np.array([[g['x'], g['y'], g['z'] - plan['seat']] for g in gem])
    axis = np.array([[g['dx'], g['dy'], g['dz']] for g in gem])
    a = np.cross(axis, np.eye(3)[np.argmin(np.abs(axis), axis=1)])
    a /= np.linalg.norm(a, axis=-1, keepdims=True)
    b = np.cross(axis, a)
    turn = np.arange(GEM['sides']) * 2 * np.pi / GEM['sides']
    cross = a[:, None] * np.cos(turn)[:, None] + b[:, None] * np.sin(turn)[:, None]
    girth = np.array([g['thick'] for g in gem])[:, None] * np.array([1, 1, GEM['tip']])
    lengths = np.array([g['tall'] for g in gem])[:, None] * np.array([0., GEM['shaft'], 1.])
    joins = at[:, None, :] + axis[:, None, :] * lengths[..., None]
    points = seat[0] + (joins[:, :, None, :] + cross[:, None, :, :] * girth[..., None, None]) @ seat[1:]
    colour = np.array([plan['hues'][g['hue']]['shine'] for g in gem])[:, None, None, :]
    panels('Crystal pillars', points, colour * GEM['light'], colour * ROCK['shine'])


def orbit(frames: np.ndarray) -> None:
    sky = np.array(PLAN['spheres'])
    directions = sphere(*PLAN['planet'])
    index = np.arange(len(sky))
    centres = SPACE['gap'] * np.column_stack([index % SPACE['size'] - SPACE['size'] // 2, index // SPACE['size'], np.zeros_like(index)])
    centres[:, 1] += SPACE['start']
    frames[AT['bursts'] // STEP::PITCH // STEP, 0] = centres
    points = centres[:, None, None, :] + directions * SPACE['radius']
    panels('Planet light', points, sky.reshape(points.shape))


def receivers(frames: np.ndarray) -> bpy.types.Object:
    lines = frames[::PITCH // STEP]
    across = np.array(PLAN['widths'])[:, None, None] * np.linspace(-1, 1, COLUMNS)[None, None, :]
    heights = np.array(PLAN['heights'])[:, None, None] * np.linspace(-1, 1, ROWS)[None, :, None]
    places = lines[:, None, None, 0] + across[..., None] * lines[:, None, None, 1] + heights[..., None] * lines[:, None, None, 2]
    axes = np.repeat(lines[:, 1:], 2, axis=1) * np.tile([1., -1.], 3)[None, :, None]
    normals = np.repeat(axes, COLUMNS * ROWS, axis=0).reshape(-1, 3)
    points = np.repeat(places.reshape(-1, 3), len(axes[0]), axis=0) + HALF * normals
    a = np.cross(np.eye(3)[np.argmin(np.abs(normals), axis=1)], normals)
    a /= np.linalg.norm(a, axis=1, keepdims=True)
    b = np.cross(normals, a)
    cards = geometry('Cosine receivers', points[:, None, :] + HALF * np.stack([-a - b, a - b, a + b, -a + b], axis=1))
    cards.visible_shadow = cards.visible_diffuse = cards.visible_glossy = False
    cards.visible_transmission = cards.visible_volume_scatter = False
    tree = cards.data.materials[0].node_tree
    end, matte = tree.nodes.new('ShaderNodeOutputMaterial'), tree.nodes.new('ShaderNodeBsdfDiffuse')
    matte.inputs[0].default_value = (1, 1, 1, 1)
    tree.links.new(matte.outputs[0], end.inputs[0])
    cards.data.uv_layers.new()
    cards.data.color_attributes.active_color = cards.data.color_attributes.new(name='Irradiance', type='FLOAT_COLOR', domain='POINT')
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = cards
    cards.select_set(True)
    return cards


def bake(cards: bpy.types.Object) -> np.ndarray:
    layer = cards.data.color_attributes.active_color
    print('Baking', len(layer.data), 'vertices at', SAMPLES, 'samples', flush=True)
    result = bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, target='VERTEX_COLORS', use_clear=True)
    if 'FINISHED' not in result:
        raise RuntimeError('Cycles failed to capture irradiance')
    values = np.empty(len(layer.data) * 4, dtype=np.float32)
    layer.data.foreach_get('color', values)
    rgb = values.reshape(-1, ROWS, COLUMNS, 6, 4, 4)[..., :3].mean(axis=-2)
    if not np.isfinite(rgb).all() or np.any(rgb.max(axis=(-1, -2)) <= 0):
        raise ValueError('Empty or out-of-range probes')
    print('Hemisphere radiance', np.percentile(rgb, [0, 5, 50, 95, 99.9, 100]).round(5), flush=True)
    return rgb


def pack(rgb: np.ndarray) -> None:
    for axis in [1, 2]:
        cells = rgb.swapaxes(0, axis)
        halo = cells[np.arange(-1, len(cells) + 1).clip(0, len(cells) - 1)]
        cells[:] = .5 * cells + .25 * (halo[:-2] + halo[2:])
    ahead, back = rgb[..., ::2, :], rgb[..., 1::2, :]
    delta = ahead - back
    directed = delta @ LUMA
    strength = np.linalg.norm(directed, axis=-1, keepdims=True)
    direction = directed / np.maximum(strength, MINIMUM)
    tint = np.maximum((delta * direction[..., None]).sum(axis=-2), 0)
    ambient = np.minimum(ahead, back).mean(axis=-2)
    for v in [160, 560, 910, 1090, 1430, 1790, 2020, 2350, 2740, 3300, 3770, 4490]:
        k = (v // PITCH, ROWS // 2, COLUMNS // 2)
        print(v, 'beam', direction[k].round(3), tint[k].round(3), 'fill', ambient[k].round(3), flush=True)
    beam = np.concatenate([direction, strength], axis=-1)
    sun = np.concatenate([tint, tint @ LUMA[:, None]], axis=-1)
    fill = np.concatenate([ambient, ambient @ LUMA[:, None]], axis=-1)
    volume = np.concatenate([beam, sun, fill], axis=1)
    pages = [volume[np.arange(start, start + STRIDE + 1).clip(max=len(volume) - 1)] for start in range(0, len(volume) - 1, STRIDE)]
    data = np.concatenate(pages, axis=2).astype('<f2')
    depth, height, width, _ = data.shape
    if not np.isfinite(data).all() or max(width, height, depth) > 256:
        raise ValueError('Unsupported texture')
    signature = hashlib.sha256(SOURCE.read_bytes()).digest()
    header = struct.pack('<4I', SHAPE['mark'], width, height, depth) + signature
    OUTPUT.write_bytes(header + data.tobytes())
    print('Volume', width, height, depth, 'bytes', OUTPUT.stat().st_size, 'signature', signature.hex(), flush=True)


route_frames = route()
water(route_frames)
earth(route_frames)
crystals(route_frames)
orbit(route_frames)
pack(bake(receivers(route_frames)))
