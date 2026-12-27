from math import pi
from pathlib import Path
import json
import struct
import sys
import bpy
import numpy as np
from mathutils import Vector

work, output = Path(sys.argv[-2]), Path(sys.argv[-1])
plan = json.loads((work / 'fold.json').read_text())
PHOTO = (2048, 4096)
SAMPLES = 48
BOUNCES = 4
HALF = .001
LUMA = np.array([.2126, .7152, .0722], dtype=np.float32)
AXES = np.repeat(np.eye(3), 2, axis=0) * np.tile([1, -1], 3)[:, None]
ROTATE = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], dtype=np.float32)
PITCH = np.array(plan['pitch'])
ROAD = np.array(plan['road'])
ENDS = ROAD[:, None, :2] + ROAD[:, None, 2:4] * np.array(plan['edge'])[None, :, None]
LOW = ENDS.min(axis=(0, 1))
HIGH = ENDS.max(axis=(0, 1))
ORIGIN = np.array([LOW[0], plan['floor'], LOW[1]])
WIDTH, DEPTH = np.ceil((HIGH - LOW) / (PITCH[[0, 2]] * 2)).astype(int) * 2 + 1
HEIGHT = plan['height']
if max(WIDTH, DEPTH, HEIGHT * 2) > 256 or HEIGHT % 2 == 0:
    raise ValueError('Invalid probe texture dimensions')

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = SAMPLES
scene.cycles.max_bounces = scene.cycles.diffuse_bounces = BOUNCES
scene.cycles.use_denoising = False
scene.cycles.use_light_tree = True
scene.cycles.use_auto_tile = False
scene.render.bake.target = 'VERTEX_COLORS'
scene.world = bpy.data.worlds.new('Mirage night')
scene.world.use_nodes = True


def night_photo() -> bpy.types.NodeSocket:
    shot = plan['shot']
    source = np.fromfile(work / 'sky.rgb', np.uint8).reshape(*PHOTO, 3)[::-1]
    edge = shot['edge']
    def mip(level: int) -> np.ndarray:
        block = 2 ** level
        return source.reshape(PHOTO[0] // block, block, PHOTO[1] // block, block, 3).mean(axis=(1, 3), dtype=np.float32)
    low_mip = int(edge['broadMip'])
    share = edge['broadMip'] - low_mip
    blurred = mip(low_mip) * (1 - share) + mip(low_mip + 1).repeat(2, axis=0).repeat(2, axis=1) * share
    broad = (np.exp2(blurred * (shot['stops'] / 255)) - 1) / shot['gain']
    photo = (np.exp2(source.astype(np.float32) * (shot['stops'] / 255)) - 1) / shot['gain']
    np.minimum(photo, 24, out=photo)
    block = 2 ** low_mip
    soft = broad[..., 0] / np.maximum(broad[..., 2], .001)
    ratio = photo[..., 0] / np.maximum(photo[..., 2], .001)
    cut = soft.repeat(block, axis=0).repeat(block, axis=1) * (1 - edge['share']) + ratio * edge['share']
    cloud = np.clip((cut - edge['from']) / (edge['to'] - edge['from']), 0, 1)
    cloud *= cloud * (3 - 2 * cloud) * (.35 + .4 * (photo @ LUMA))
    up = np.maximum(np.sin(((np.arange(PHOTO[0]) + .5) / PHOTO[0] - .5) * pi), 0)[:, None, None]
    sky = shot['sky']
    low = (1 - up) ** 4
    light = np.array(sky['high']) * (1 - low) + np.array(sky['low']) * low + np.array(sky['glow']) * np.exp(-up * sky['fall'])
    night = light + cloud[..., None] * (np.array(sky['cloud']) + np.array(shot['cloudGlow']) * low - light)
    received = np.ones((*PHOTO, 4), dtype=np.float32)
    received[..., :3] = np.roll(night, -round(PHOTO[1] * shot['turn']), axis=1)
    image = bpy.data.images.new('Mirage sky', PHOTO[1], PHOTO[0], alpha=False, float_buffer=True, is_data=True)
    image.pixels.foreach_set(received.ravel())
    nodes, links = scene.world.node_tree.nodes, scene.world.node_tree.links
    nodes.clear()
    end, back, sky_map = nodes.new('ShaderNodeOutputWorld'), nodes.new('ShaderNodeBackground'), nodes.new('ShaderNodeTexEnvironment')
    sky_map.image = image
    links.new(sky_map.outputs[0], back.inputs[0])
    links.new(back.outputs[0], end.inputs[0])
    back.inputs[1].default_value = plan['look']['environment']
    return back.inputs[1]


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
    mesh.materials.append(material)
    return thing


def streets() -> bpy.types.NodeSocket:
    corners = np.fromfile(work / 'corners.f32', '<f4').reshape(-1, 3, 3)
    paint = np.fromfile(work / 'paint.f32', '<f4').reshape(-1, 3)
    glow = np.fromfile(work / 'glow.f32', '<f4').reshape(-1, 3)
    edge = corners[:, :, [0, 2]]
    here = np.all((edge.max(axis=1) >= LOW - plan['reach']) & (edge.min(axis=1) <= HIGH + plan['reach']), axis=1)
    print('Street triangles', here.sum(), flush=True)
    lit = glow.max(axis=1) > 1e-5
    for bright in [False, True]:
        subset = here & (lit == bright)
        city = geometry('Street', corners[subset])
        mat = city.data.materials[0]
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        nodes.clear()
        finish, stone = nodes.new('ShaderNodeOutputMaterial'), nodes.new('ShaderNodeBsdfDiffuse')
        colours = [('Albedo', paint[subset], stone)]
        if bright:
            glass, both = nodes.new('ShaderNodeEmission'), nodes.new('ShaderNodeAddShader')
            colours.append(('Windows', glow[subset], glass))
            links.new(stone.outputs[0], both.inputs[0])
            links.new(glass.outputs[0], both.inputs[1])
            links.new(both.outputs[0], finish.inputs[0])
        else:
            links.new(stone.outputs[0], finish.inputs[0])
        for label, values, shader in colours:
            layer = city.data.color_attributes.new(name=label, type='FLOAT_COLOR', domain='CORNER')
            layer.data.foreach_set('color', np.repeat(np.c_[values, np.ones(len(values))], 3, axis=0).astype(np.float32).ravel())
            tint = nodes.new('ShaderNodeAttribute')
            tint.attribute_name = label
            links.new(tint.outputs[0], shader.inputs[0])
    return glass.inputs[1]


def lamps(specs: list[dict]) -> list[bpy.types.Object]:
    added = []
    for spec in specs:
        point = np.array(spec['at'], dtype=np.float64)
        if np.any(point[[0, 2]] < LOW - plan['reach']) or np.any(point[[0, 2]] > HIGH + plan['reach']):
            continue
        aimed = spec.get('down') or 'way' in spec
        source = bpy.data.lights.new('Lamp', 'SPOT' if aimed else 'POINT')
        source.energy, source.color, source.shadow_soft_size = spec['candela'] * 4 * pi, spec['colour'], .12
        lamp = bpy.data.objects.new('Lamp', source)
        if 'way' not in spec:
            point[1] -= .35
        lamp.location = point @ ROTATE
        if aimed:
            source.spot_size, source.spot_blend = 2.7, .6
            lamp.rotation_euler = Vector(np.array(spec.get('way', (0, -1, 0))) @ ROTATE).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(lamp)
        added.append(lamp)
    return added


def moon() -> None:
    light = plan['look']
    source = bpy.data.lights.new('Moon', 'SUN')
    source.energy, source.color, source.angle = light['strength'], light['colour'], .02
    lamp = bpy.data.objects.new('Moon', source)
    lamp.rotation_euler = Vector(np.array(light['sun']) @ ROTATE).to_track_quat('Z', 'Y').to_euler()
    scene.collection.objects.link(lamp)


def near_drive(places: np.ndarray) -> np.ndarray:
    ride = plan['ride']
    below, above = ride['height']
    radii = [ride['width'], max(-below, above), ride['overlap']]
    selected = np.zeros(places.shape[:-1], dtype=bool)
    for frame in np.array(ride['frames']):
        centre, basis = frame[0], frame[1:]
        span = radii @ np.abs(basis)
        start = np.maximum(0, np.floor((centre - span - ORIGIN) / PITCH).astype(int))
        stop = np.ceil((centre + span - ORIGIN) / PITCH).astype(int) + 1
        region = tuple(slice(a, b) for a, b in zip(start[::-1], stop[::-1]))
        local = (places[region] - centre) @ basis.T
        side, up, along = np.moveaxis(local, -1, 0)
        selected[region] |= (np.abs(side) <= ride['width']) & (up >= below) & (up <= above) & (np.abs(along) <= ride['overlap'])
    return selected


def grid() -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    z, y, x = np.indices((DEPTH, HEIGHT, WIDTH))
    places = np.stack([x, y, z], axis=-1) * PITCH + ORIGIN
    near = places[:, 0][:, :, [0, 2]]
    offsets = near[:, :, None, :] - ROAD[None, None, :, :2]
    road = ROAD[np.sum(offsets ** 2, axis=-1).argmin(axis=-1)]
    gap = near - road[..., :2]
    across = (gap * road[..., 2:4]).sum(axis=-1)
    along = gap[..., 0] * road[..., 3] - gap[..., 1] * road[..., 2]
    valid = (across >= plan['edge'][0]) & (across <= plan['edge'][1]) & (np.abs(along) < 2 * PITCH[0])
    close = near_drive(places)
    district = np.broadcast_to(valid[:, None, :], close.shape)
    if np.any(close & ~district):
        raise ValueError('Drive extends beyond the folded district')
    close[::2, ::2, ::2] = True
    capture = close & district
    print('Base grid', int(capture[::2, ::2, ::2].sum()), flush=True)
    return places, capture, district


def receivers(places: np.ndarray) -> bpy.types.Object:
    normals = np.tile(AXES, (len(places), 1))
    points = np.repeat(places, len(AXES), axis=0) + HALF * normals
    axis = np.where(np.abs(normals[:, 1:2]) < .5, [[0., 1., 0.]], [[1., 0., 0.]])
    a = np.cross(axis, normals)
    b = np.cross(normals, a)
    faces = points[:, None, :] + HALF * np.stack([-a - b, a - b, a + b, -a + b], axis=1)
    cards = geometry('Receivers', faces)
    cards.visible_shadow = cards.visible_diffuse = cards.visible_glossy = False
    cards.visible_transmission = cards.visible_volume_scatter = False
    tree = cards.data.materials[0].node_tree
    tree.nodes.clear()
    end, matte = tree.nodes.new('ShaderNodeOutputMaterial'), tree.nodes.new('ShaderNodeBsdfDiffuse')
    matte.inputs[0].default_value = (1, 1, 1, 1)
    tree.links.new(matte.outputs[0], end.inputs[0])
    cards.data.uv_layers.new()
    cards.data.color_attributes.active_color = cards.data.color_attributes.new(name='Irradiance', type='FLOAT_COLOR', domain='POINT')
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = cards
    cards.select_set(True)
    return cards


def bake(cards: bpy.types.Object, passes: set[str]) -> np.ndarray:
    layer = cards.data.color_attributes.active_color
    print('Capturing', passes, 'samples', SAMPLES, 'vertices', len(layer.data), flush=True)
    result = bpy.ops.object.bake(type='DIFFUSE', pass_filter=passes, target='VERTEX_COLORS', use_clear=True)
    if 'FINISHED' not in result:
        raise RuntimeError(f'Cycles failed to capture {passes}')
    values = np.empty(len(layer.data) * 4, dtype=np.float32)
    layer.data.foreach_get('color', values)
    rgb = values.reshape(-1, 6, 4, 4)[..., :3].mean(axis=2)
    if not np.isfinite(rgb).all() or rgb.max() <= 0:
        raise ValueError('Invalid probe capture')
    print('Energy', np.percentile(rgb, [0, 5, 50, 95, 99.9, 100]).round(5), flush=True)
    return rgb


def restore(cells: np.ndarray, active: np.ndarray) -> None:
    found = (cells[..., 3] + cells[..., 7]) > 1e-6
    print('Unlit samples inside occluders', int((active & ~found).sum()), flush=True)
    for _ in range(8):
        missing = active & ~found
        if not missing.any():
            break
        neighbours = np.zeros_like(cells)
        count = np.zeros_like(found, dtype=np.float32)
        for axis in range(3):
            for sign in (-1, 1):
                mask = np.roll(found, sign, axis)
                mask.swapaxes(0, axis)[0 if sign == 1 else -1] = False
                neighbours += np.roll(cells, sign, axis) * mask[..., None]
                count += mask
        filled = missing & (count > 0)
        cells[filled] = neighbours[filled] / count[filled, None]
        found |= filled
    if np.any(active & ~found):
        raise ValueError('Incomplete base grid')


def expand(cells: np.ndarray, captured: np.ndarray, district: np.ndarray) -> np.ndarray:
    base = np.s_[::2, ::2, ::2]
    samples = np.zeros((*captured.shape, 9), dtype=np.float32)
    samples[base][..., :8] = cells[base]
    samples[base][..., 8] = captured[base]
    for axis in range(3):
        rows = samples.swapaxes(0, axis)
        rows[1::2] = (rows[:-1:2] + rows[2::2]) * .5
    weight = samples[..., 8:]
    filled = np.zeros_like(cells)
    np.divide(samples[..., :8], weight, out=filled, where=district[..., None] & (weight > 0))
    return filled


def pack(rgb: np.ndarray, active: np.ndarray, district: np.ndarray) -> None:
    delta = rgb[:, ::2] - rgb[:, 1::2]
    directed = delta @ LUMA
    strength = np.linalg.norm(directed, axis=1)
    direction = directed / np.maximum(strength[:, None], 1e-7)
    tint = np.sum(delta * direction[..., None], axis=1)
    ambient = np.minimum(rgb[:, ::2], rgb[:, 1::2]).mean(axis=(1, 2))
    cells = np.zeros((*active.shape, 8), dtype=np.float32)
    cells[active] = np.c_[direction, strength, tint, ambient]
    restore(cells[::2, ::2, ::2], active[::2, ::2, ::2])
    detail = active & (cells[..., 3] + cells[..., 7] > 1e-6)
    detail[::2, ::2, ::2] = False
    field = expand(cells, active, district)
    field[detail] = cells[detail]
    cells = field
    print('Ride detail', int(detail.sum()), 'outside', int(np.count_nonzero(cells[~district])), flush=True)
    if np.any(active & (cells[..., 3] + cells[..., 7] <= 0)) or np.max(np.abs(cells)) > np.finfo(np.float16).max:
        raise ValueError('Incomplete or out-of-range light field')
    packed = np.concatenate([cells[..., :4], cells[..., 4:]], axis=1).astype('<f2')
    header = struct.pack('<4I3f', plan['mark'], WIDTH, HEIGHT, DEPTH, *ORIGIN) + bytes.fromhex(plan['signature'])
    output.write_bytes(header + packed.tobytes())
    print('Field', WIDTH, HEIGHT, DEPTH, 'origin', ORIGIN, 'end', ORIGIN + PITCH * (np.array([WIDTH, HEIGHT, DEPTH]) - 1), 'bytes', output.stat().st_size, flush=True)


positions, mask, district_mask = grid()
print('Grid', mask.shape, 'capturing', int(mask.sum()), flush=True)
sky_energy, windows = night_photo(), streets()
overhead = lamps(plan['lamps'])
panels = receivers(positions[mask])
irradiance = bake(panels, {'DIRECT', 'INDIRECT'})
for lamp in overhead:
    bpy.data.objects.remove(lamp, do_unlink=True)
sky_energy.default_value = 0
windows.default_value = 0
lamps(plan['city'])
moon()
irradiance += bake(panels, {'INDIRECT'})
pack(irradiance, mask, district_mask)
