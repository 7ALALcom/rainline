from __future__ import annotations

import math
from collections.abc import Sequence

from build123d import Compound, Shape, export_step
from craft_shapes import COARSE, SHEET, Blade, add, bar, barrel, both, lerp, screw, skin, slab, stack
from craft_sheets import Pair, Triple, arced, pole, pushed, spaced
from helicopter import MM, OUT, plus, rod, spot, unit

AIRFRAME = SHEET['craft']['airframe']
SHOULDER, BOOM, TAIL, RAM, DETAIL = (AIRFRAME[key] for key in ('shoulder', 'boom', 'tailplane', 'ram', 'detail'))
UP, AFT = (0., 1., 0.), (0., 0., -1.)
CARRIAGE = (
    (-0.932, 0.864, 1.069, 0.352),
    (-1.111, 0.756, 1.143, 0.258),
    (-1.39, 0.722, 1.153, 0.23),
    (-1.796, 0.632, 1.131, 0.246),
    (-2.058, 0.592, 1.08, 0.273),
    (-2.262, 0.659, 0.992, 0.351),
)
SKIRT = (
    (-0.928, 1.173, 0.266),
    (-1.034, 1.218, 0.177),
    (-1.26, 1.24, 0.16),
    (-1.484, 1.236, 0.16),
    (-1.72, 1.212, 0.17),
    (-1.879, 1.166, 0.221),
    (-2.082, 1.09, 0.292),
)
SHELL = (
    (-1.112, 0.824, 1.116, 0.621),
    (-1.278, 0.74, 1.183, 0.706),
    (-1.529, 0.631, 1.24, 0.746),
    (-1.714, 0.59, 1.261, 0.758),
    (-1.926, 0.57, 1.26, 0.746),
    (-2.118, 0.612, 1.252, 0.739),
    (-2.437, 0.666, 1.234, 0.732),
    (-2.677, 0.732, 1.183, 0.723),
    (-2.751, 0.774, 1.158, 0.712),
)


def shoulder() -> None:
    x, y, _ = SHOULDER['pin']

    def row(a: float, b: float, low: float) -> list[Pair]:
        return [(a, 0.519), (b, 0.519), (b, 0.422), (b - 0.066, low + 0.037), (b - 0.123, low), (a + 0.048, low), (a, low + 0.074)]

    both('Shoulder', 'carbon', 'carriage', lambda fine: stack([(z, row(a, b, low)) for z, a, b, low in CARRIAGE], 0.005 if fine else 0))
    for px in (0.92, 1.029):
        at = lambda z: (px, SHOULDER['rail'][1], z)
        add('Shoulder', 'metal', 'guide', barrel(at(-1.057), at(-2.069), DETAIL['rail'], 10, 0.004))
        for z in (-1.135, -1.935):
            add('Shoulder', 'carbon', 'slide block', bar(at(z + 0.05), at(z - 0.05), UP, 0.074, 0.054, 0.009))
    for z in (-1.167, -1.628):
        add('Shoulder', 'metal', 'trunnion', [
            bar((1.115, y, z), (x, y, z), UP, 0.136, 0.06, 0.012),
            barrel((x, y, z + 0.065), (x, y, z - 0.065), 0.038, 10),
        ], light=pole((x, y, z + 0.064), (x, y, z - 0.064), 0.037, 6))
        for side in (-1, 1):
            a = z + side * 0.095
            add('Spat', 'metal', 'moving sleeve', [
                barrel((x, y, a - 0.025), (x, y, a + 0.025), 0.034, 10),
                bar((x, y, a), (x, y - 0.07, a), AFT, 0.034, 0.047, 0.005),
            ])
    add('Shoulder', 'metal', 'hinge pin', pole((x, y, -1.012), (x, y, -1.801), 0.02, 9), light=True)
    add('Shoulder', 'metal', 'axle nut', screw((x, y, -1.802), AFT, 0.024, 0.016))

    def shield(wide: float, low: float) -> list[Pair]:
        return [(wide - 0.061, 0.441), (wide, 0.441), (wide + 0.009, 0.414), (wide + 0.003, lerp(low, 0.441, 0.63)), (wide - 0.049, low + 0.061), (wide - 0.113, low + 0.061)]

    def lip(wide: float, low: float) -> list[Pair]:
        return [(wide - 0.113, low + 0.056), (wide - 0.047, low + 0.056), (wide - 0.038, low + 0.041), (wide - 0.059, low), (wide - 0.142, low)]

    both('Spat', 'paint', 'wheel shutter', lambda fine: stack([(z, shield(b, low)) for z, b, low in SKIRT], 0.005 if fine else 0))
    both('Spat', 'carbon', 'shutter sill', lambda fine: stack([(z, lip(b, low)) for z, b, low in SKIRT], 0.004 if fine else 0))
    for z in (-1.293, -1.369, -1.445):
        add('Spat', 'carbon', 'raked extractor', bar((1.244, 0.422, z), (1.212, 0.295, z - 0.073), AFT, 0.029, 0.036, 0.006))


def casing() -> None:
    def outline(a: float, b: float, top: float, fine: bool) -> Sequence[Pair]:
        base = 0.551
        shell = [(a, base), (b - 0.042, base), (b, base + 0.043), (b - 0.012, lerp(base, top, 0.78)), (b - 0.104, top), (a + 0.072, top), (a, top - 0.03)]
        return arced(shell, 0.015, 2) if fine else shell

    both('Boom', 'paint', 'swept nacelle', lambda fine: stack([(z, outline(a, b, top, fine)) for z, a, b, top in SHELL], 0.004 if fine else 0))
    both('Boom', 'carbon', 'track fairing', lambda fine: stack([(z, [(a + 0.045, 0.539), (b - 0.044, 0.539), (b - 0.037, 0.553), (a + 0.035, 0.553)]) for z, a, b, _ in SHELL]))
    for x in (0.916, 1.035):
        add('Boom', 'metal', 'hinge saddle', barrel((x - 0.036, 0.545, -1.124), (x + 0.036, 0.545, -1.124), 0.034, 10))
    edge = [(0.78, 0.551), (1.118, 0.551), (1.159, 0.594), (1.139, 0.705), (0.805, 0.705), (0.763, 0.625)]
    both('Boom', 'carbon', 'cooling duct', lambda fine: stack([(-2.747, edge), (-2.772, edge)], 0.003 if fine else 0))
    for y in (0.576, 0.62, 0.664):
        add('Boom', 'metal', 'exhaust vane', bar((0.806, y, -2.775), (1.116, y, -2.775), (0., 0.71, 0.71), 0.024, DETAIL['blade'], 0.002))
    x, y, z = BOOM['brake']
    plate = [(-0.189, 0.), (0.153, 0.), (0.112, 0.112), (0.067, BOOM['ventDepth']), (-0.149, BOOM['ventDepth'])]
    face = lambda across, back, up: (x + across, y + up, z - back)
    both('AirBrake', 'paint', 'vent shutter', lambda fine: slab(plate, face, -0.009, 0.009, 0.003, 0.009, 2) if fine else pushed(plate, face, -0.009, 0.009))
    for side in (-1, 1):
        px = x - 0.018 + side * 0.134
        add('Boom', 'metal', 'brake bracket', bar((px, y - 0.039, z + 0.089), (px, y, z), UP, 0.033, 0.032, 0.004))
    add('Boom', 'metal', 'brake axle', pole((x - 0.193, y, z), (x + 0.161, y, z), 0.015, 9), light=True)
    for across in (-0.112, 0.04):
        add('AirBrake', 'carbon', 'shutter web', bar(face(across, 0.018, 0.01), face(across, 0.14, 0.01), UP, 0.024, DETAIL['lip'], 0.003))


def tailplane() -> None:
    x, y, z = TAIL['axle']
    root, tip, tilt, flap = TAIL['root'], TAIL['tip'], TAIL['tilt'], TAIL['elevator']
    near, far, hinge = flap['from'], flap['to'], flap['chord']
    along = lambda px, k: lerp(root[k], tip[k], (px - root[0]) / (tip[0] - root[0]))
    blade = Blade(lambda px, c: (along(px, 1), along(px, 2)), lambda px: along(px, 3), lambda px, c, pz, t: (px, y + tilt * (px - x) + t, pz))
    cap = tip[0] - 0.078
    both('Tailplane', 'carbon', 'swept edge', lambda fine: skin(blade, root[0], cap, 0., 0.092, 'nose', 7 if fine else 4, 0.0015 if fine else 0.))
    both('Tailplane', 'paint', 'stabilizer', lambda fine: skin(blade, root[0], cap, 0.096, hinge, 'box', 10 if fine else 5, 0.0024 if fine else 0.))
    both('Tailplane', 'metal', 'tip band', lambda fine: skin(blade, cap + 0.002, cap + DETAIL['rim'], 0., 1., 'whole', 10 if fine else 5, 0.001 if fine else 0.))
    both('Tailplane', 'carbon', 'tip', lambda fine: skin(blade, cap + DETAIL['rim'] + 0.002, tip[0], 0., 1., 'whole', 10 if fine else 5, 0.002 if fine else 0.))
    for a, b in ((root[0], near - 0.005), (far + 0.005, cap)):
        both('Tailplane', 'paint', 'fixed trailing edge', lambda fine, a=a, b=b: skin(blade, a, b, hinge + 0.004, 1., 'tail', 4 if fine else 2, 0.0016 if fine else 0.))
    both('Elevator', 'carbon', 'elevator', lambda fine: skin(blade, near, far, hinge + 0.012, 1., 'flap', 6 if fine else 3, 0.0015 if fine else 0.))
    for px in (near + 0.087, far - 0.1):
        pin = lambda station: blade.at(station, hinge, 0.)
        add('Tailplane', 'metal', 'elevator pin', pole(pin(px - 0.05), pin(px + 0.05), 0.012, 8))
        add('Tailplane', 'metal', 'elevator hinge', bar(blade.at(px, hinge - 0.146, 1.), pin(px), UP, 0.037, 0.015, 0.003))
    radius = RAM['bearing']
    central = lambda py: (x, py, z)
    both('Boom', 'metal', 'turntable spindle', lambda fine: barrel(central(0.69), central(0.883), radius, 16 if fine else 7, 0.004))
    add('Boom', 'carbon', 'race seat', barrel(central(0.709), central(0.752), radius + 0.038, 16, 0.004))
    add('Tailplane', 'metal', 'retainer', barrel(central(0.865), central(0.889), radius + 0.016, 16, 0.003))
    for angle in range(0, 360, 60):
        a = math.radians(angle)
        add('Tailplane', 'metal', 'retainer bolt', screw((x + math.cos(a) * 0.045, 0.888, z + math.sin(a) * 0.045), UP, DETAIL['bolt'] / 2, 0.005))


def inspect_drive(tube: Shape, piston: Shape, axis: Triple) -> None:
    bearing, base, horn = TAIL['axle'], RAM['base'], RAM['horn']
    clock = lambda p: math.atan2(p[2] - bearing[2], p[0] - bearing[0])
    reach = lambda p: math.hypot(p[2] - bearing[2], p[0] - bearing[0])
    arm, crank = reach(base), reach(horn)
    gaps = []
    for fold in spaced(-TAIL['fold'] * AIRFRAME['overshoot']['sweep'], TAIL['fold'], 9):
        angle = clock(base) - clock(horn) - math.radians(fold)
        span = math.sqrt(arm ** 2 + crank ** 2 - 2 * arm * crank * math.cos(angle))
        travel = span - math.dist(base, horn)
        moved = piston.translate(spot(*plus((0., 0., 0.), axis, travel)))
        gap = Compound(tube.faces()).distance_to(Compound(moved.faces())) / MM
        gaps.append((gap, fold))
    least, at = min(gaps)
    print(f'   sweep cylinder: {len(gaps)} positions, minimum bore clearance {MM * least:.3f} mm at {at:.2f} degrees')
    if least < RAM['bore'] - RAM['radius'] - 1e-6:
        raise ValueError('sweep shaft does not clear the bore')
    export_step(Compound([tube, piston]), str(OUT / 'sweep-drive.step'))


def sweep_drive() -> None:
    a, b = tuple(RAM['base']), tuple(RAM['horn'])
    direction = unit(tuple(q - p for p, q in zip(a, b)))
    end = RAM['tube']
    seat = lambda along: plus(a, direction, along)
    tip = lambda along: plus(b, direction, -along)
    bore = rod(seat(0.017), seat(end + 0.012), RAM['bore'])
    tube = rod(seat(0.023), seat(end), 0.023).cut(bore)
    piston = rod(tip(RAM['piston']), tip(0.02), RAM['radius'])
    inspect_drive(tube, piston, direction)
    add('SweepRam', 'carbon', 'cylinder', tube, COARSE, pole(seat(0.018), seat(end), 0.024, 7))
    add('SweepRam', 'metal', 'packing gland', rod(seat(end - 0.038), seat(end), RAM['gland']).cut(bore), COARSE)
    add('SweepRod', 'metal', 'piston', piston, COARSE, pole(tip(RAM['piston']), b, RAM['radius'], 7))
    for node, owner, centre, low in (('SweepRam', 'Boom', a, 0.725), ('SweepRod', 'Tailplane', b, 0.839)):
        pin = lambda py: (centre[0], py, centre[2])
        add(owner, 'carbon', 'drive pedestal', barrel(pin(low), pin(centre[1] - 0.029), 0.032, 10, 0.004), light=pole(pin(low), centre, 0.03, 6))
        add(node, 'metal', 'drive bearing', barrel(pin(centre[1] - 0.03), pin(centre[1] + 0.024), 0.029, 10))
        add(owner, 'metal', 'drive pivot', screw(pin(centre[1] + 0.024), UP, 0.019, 0.012))


def airframe() -> None:
    shoulder()
    casing()
    tailplane()
    sweep_drive()
