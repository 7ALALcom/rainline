from __future__ import annotations

import math
from collections.abc import Sequence

from craft_shapes import SHEET, Ring, add, bar, barrel, both, faired, lerp, ovals, screw, slab, stack
from craft_sheets import Pair, Sheet, Triple, chamfered, pole, turnings

SPINE = SHEET['craft']['spine']
NOSE, CHEEKS, HOOD, DECK = (SPINE[key] for key in ('nose', 'cheeks', 'hood', 'deck'))
UP, AFT, FRONT = (0., 1., 0.), (0., 0., -1.), (0., 0., 1.)
SIDES = (-1, 1)
PLATES = ('Spine', 'SpineMid', 'SpineAft')


def nose() -> None:
    for node, rows, power in (('Cowling', NOSE['cowl'], 2.9), ('Radome', NOSE['cone'], 2.2)):
        rings = [Ring((0, y, z), width, high, low, power) for z, y, width, high, low in rows]
        both(node, 'paint', 'nose skins', lambda fine: ovals(rings, 28 if fine else 14, 12 if fine else 6))
    lip = [Ring((0, 0.58, z), x, top, low, 2.9) for z, x, top, low in ((2.689, 0.536, 0.144, 0.233), (2.722, 0.531, 0.149, 0.24), (2.757, 0.508, 0.143, 0.23), (2.767, 0.479, 0.127, 0.218))]
    both('Cowling', 'carbon', 'radome seal', lambda fine: ovals(lip, 28 if fine else 14, 5 if fine else 3))
    probe = [Ring((0, 0.542, z), x, top, low) for z, x, top, low in ((3.354, 0.131, 0.051, 0.077), (3.412, 0.111, 0.05, 0.07), (3.512, 0.044, 0.026, 0.039), (NOSE['end'], 0.009, 0.009, 0.009))]
    both('Radome', 'carbon', 'nose cap', lambda fine: ovals(probe, 18 if fine else 8, 7 if fine else 4))
    for side in SIDES:
        add('Cowling', 'carbon', 'anti glare rail', bar((side * 0.59, 0.849, 1.5), (side * 0.322, 0.759, 2.496), UP, 0.064, 0.038, 0.009))
        add('Cowling', 'metal', 'nose runner', barrel((side * 0.496, 0.425, 1.24), (side * 0.496, 0.425, 2.492), 0.025, 10))


def fairings() -> None:
    x, y, z = CHEEKS['hinge']
    sections = [(0.865, 1.043, 0.347), (1.053, 1.123, 0.212), (1.37, 1.148, 0.185), (1.68, 1.093, 0.205), (1.917, 1.005, 0.269), (2.177, 0.827, 0.397)]

    def shell(fine: bool, upper: bool) -> Sheet:
        def chord(edge: float, low: float) -> list[Pair]:
            start = min(0.858, edge - 0.159)
            row = [(start, low), (edge - 0.044, low), (edge - 0.027, low + 0.031), (edge - 0.011, low + 0.078), (start, low + 0.078)]
            if upper:
                row = [(start, low + 0.081), (edge - 0.011, low + 0.081), (edge, lerp(low, y, 0.702)), (edge - 0.012, y - 0.018), (edge - 0.054, y + 0.03), (start, y + 0.04)]
            return chamfered(row, 0.007) if fine else row
        return stack([(at, chord(xout, lo)) for at, xout, lo in faired(sections, 12 if fine else 6)], 0.004 if fine else 0.)

    both('Cheek', 'paint', 'nose gear door', lambda fine: shell(fine, True))
    both('Cheek', 'carbon', 'lower chine', lambda fine: shell(fine, False))
    for shift in (-0.236, 0.236):
        at = z + shift
        add('Cheek', 'metal', 'hinge knuckle', barrel((x, y, at - 0.089), (x, y, at + 0.089), 0.029))
        for end in SIDES:
            add('Cheek', 'carbon', 'knuckle seat', barrel((x, y, at + end * 0.046), (x, y, at + end * 0.078), 0.038))


def crown(rows: Sequence[Sequence[float]], fine: bool, flat: bool = False) -> Sheet:
    def section(half: float, low: float, high: float) -> list[Pair]:
        side = [(0., 1.), (0.39, 0.986), (0.65, 0.942), (0.84, 0.814), (0.959, 0.58), (1., 0.31), (0.99, 0.06), (0.945, 0.)]
        if flat:
            side = [(0., 1.), (0.4, 0.988), (0.69, 0.959), (0.86, 0.891), (0.949, 0.746), (1., 0.505), (0.978, 0.167), (0.918, 0.)]
        half_row = side if fine else [side[i] for i in (0, 2, 3, 5, 7)]
        return [(hand * wide * half, lerp(low, high, t)) for hand in SIDES for wide, t in (reversed(half_row[1:]) if hand < 0 else half_row)]
    stations = faired(rows, 10 if flat else 7) if fine else rows
    return stack([(z, section(half, low, high)) for z, half, low, high in stations], 0.005 if fine else 0.)


def cowls() -> None:
    for node, rows in zip(PLATES, HOOD['steps']):
        both(node, 'paint', 'dorsal shell', lambda fine: crown(rows, fine))
        z, half, low, high = rows[0]
        next_row = rows[1]
        factor = 0.037 / (next_row[0] - z)
        rim = [(z - 0.007, half, low - 0.009, high + 0.002), (z + 0.003, half + 0.007, low - 0.007, high + 0.008), (z + 0.037, lerp(half, next_row[1], factor) + 0.003, low, lerp(high, next_row[3], factor) + 0.006)]
        both(node, 'carbon', 'overlap seal', lambda fine: crown(rim, False))
        for hand in SIDES:
            add(node, 'metal', 'slide shoe', bar((hand * half * 0.936, low + 0.028, z), (hand * rows[-1][1] * 0.946, rows[-1][2] + 0.024, rows[-1][0]), UP, 0.04, 0.056, 0.007))
    for side in SIDES:
        add('SpineAft', 'carbon', 'outlet bed', bar((side * 0.175, 1.147, -1.509), (side * 0.175, 0.999, -2.026), UP, 0.232, 0.038, 0.007))
        for index in range(5):
            z = -1.571 - index * 0.094
            y = 1.16 - index * 0.027
            add('SpineAft', 'metal', 'louvre vane', bar((side * 0.066, y, z), (side * 0.284, y, z), (0., 0.85, 0.52), 0.063, 0.017, 0.003))
        add('Spine', 'carbon', 'shoulder gasket', bar((side * 0.35, 1.238, -0.145), (side * 0.435, 1.264, -0.936), UP, 0.047, 0.049, 0.006))


def deck() -> None:
    cap, slide, axle, vane = DECK['cap'], DECK['rail'], DECK['axle'], DECK['vane']
    both('SunDeck', 'paint', 'competition deck', lambda fine: crown(cap, fine, True))
    y, z = axle[1:]
    for hand in SIDES:
        add('SternFrame', 'metal', 'deck hinge', barrel((hand * 0.452, y, z), (hand * 0.59, y, z), 0.032))
        add('SternFrame', 'carbon', 'deck runner', bar((hand * 0.497, y, z), (hand * 0.497, slide[1], -2.223), UP, 0.095, 0.096, 0.009))
        add('SunDeck', 'metal', 'deck hinge lug', barrel((hand * 0.594, y, z), (hand * 0.656, y, z), 0.047))
        add('SunDeck', 'carbon', 'aft louvre bed', bar((hand * 0.21, 1.092, -1.3), (hand * 0.21, 0.961, -2.143), UP, 0.296, 0.045, 0.005))
        for index in range(7):
            rear = -1.409 - index * 0.113
            top = 1.116 - index * 0.017
            add('SunDeck', 'carbon', 'heat outlet', bar((hand * 0.066, top, rear), (hand * 0.364, top, rear), (0., 0.812, 0.584), 0.102, 0.031, 0.006))
    x, y, z = vane['hinge']
    pairs = [(z, x, x + 0.184, y - 0.008, y + 0.077), (z - 0.17, x - 0.017, x + 0.236, y - 0.034, y + 0.09), (z - 0.574, x + 0.064, x + 0.251, y - 0.096, y - 0.007), (z - 0.8, x + 0.134, x + 0.228, y - 0.17, y - 0.108)]
    duct = lambda a, b, low, high: [(a, low), (b, low), (b - 0.012, high - 0.025), (b - 0.033, high), (a + 0.023, high), (a, high - 0.024)]
    both('Scoop', 'paint', 'plenum', lambda fine: stack([(rear, duct(a, b, low, high)) for rear, a, b, low, high in (faired(pairs, 8) if fine else pairs)], 0.004 if fine else 0.))
    add('Scoop', 'carbon', 'intake throat', slab(duct(x + 0.01, x + 0.174, y, y + 0.067), lambda a, b, c: (a, b, c), z, z + 0.01), light=True)
    for i in range(vane['rows']):
        at = z - 0.138 - i * vane['pitch']
        h = y + 0.094 - i * 0.017
        add('Scoop', 'carbon', 'intake slat', bar((x + 0.036 + i * 0.008, h, at), (x + 0.194, h, at), UP, 0.04, 0.018, 0.003))

    def section(half: float, top: float, bottom: float) -> list[Pair]:
        return [(hand * half * u, lerp(bottom, top, v)) for hand in SIDES for u, v in (reversed(points) if hand < 0 else points)]
    points = [(0.626, 0.), (0.873, 0.062), (0.972, 0.288), (1., 0.837), (0.961, 1.)]
    bays = [(-2.415, 0.837, 0.715, 0.215), (-2.368, 0.884, 0.76, 0.211), (-2.125, 0.932, 0.728, 0.215), (-1.744, 0.789, 0.646, 0.243)]
    both('SternFrame', 'carbon', 'stern well', lambda fine: stack([(rear, section(half, top, bottom)) for rear, half, top, bottom in bays], 0.011 if fine else 0.))
    for hand in SIDES:
        for x in (0.106, 0.696):
            add('SternFrame', 'metal', 'reinforcement', bar((hand * x, 0.268, -2.414), (hand * (x + 0.048), 0.713, -2.414), AFT, 0.041, 0.041, 0.007))
        add('SunDeck', 'metal', 'deck rub rail', bar((hand * 0.81, 0.727, -2.386), (hand * 0.014, 0.727, -2.386), UP, 0.031, 0.03, 0.005))
    for i in range(3):
        add('SternFrame', 'metal', 'transom ladder', bar((-0.101, 0.323 + i * 0.122, -2.443), (0.101, 0.323 + i * 0.122, -2.443), UP, 0.046, 0.025, 0.004))


def pumps() -> None:
    x, y, z = DECK['drive']
    radius, bearing = DECK['radius'], DECK['bearing']
    bore, front, lip = (bearing[key] for key in ('bore', 'front', 'lip'))
    ring = lambda side, row, count: turnings([(radius * r, z + off) for r, off in row], (side * x, y, 0.), FRONT, count)
    flange = [(bore, front), (1.235, front), (1.235, -0.059), (1.184, -lip), (bore, -lip), (bore, front)]
    pipe = [(0.793, 0.137), (bearing['sleeve'], 0.135), (0.931, -0.136), (0.875, -0.234), (0.917, -0.25), (0.917, -0.279), (0.873, -DECK['length']), (0.786, -DECK['length']), (0.779, -0.172)]
    for hand in SIDES:
        both('SternFrame', 'metal', 'pump mount', lambda fine: ring(hand, flange, bearing['steps'][0 if fine else 1]))
        for i in range(10):
            angle = math.tau * i / 10
            point = (hand * x + math.cos(angle) * radius * 1.076, y + math.sin(angle) * radius * 1.076, z - lip)
            add('SternFrame', 'carbon', 'mount fastener', screw(point, AFT, 0.0145, 0.012))
    both('Pump', 'metal', 'variable water nozzle', lambda fine: ring(1, pipe, 24 if fine else 12))
    both('Pump', 'carbon', 'jet throat', lambda fine: ring(1, [(0.003, -0.074), (0.799, -0.074), (0.796, -0.267), (0.751, -0.267), (0.73, -0.088), (0.003, -0.085)], 20 if fine else 10))
    both('Pump', 'carbon', 'steering collar', lambda fine: ring(1, [(0.888, -0.145), (bearing['band'], -0.145), (bearing['band'], -0.162), (0.942, -0.213), (0.877, -0.213)], 20 if fine else 10))
    both('Pump', 'metal', 'impeller cone', lambda fine: ring(1, [(0.001, -0.067), (0.272, -0.074), (0.241, -0.152), (0.061, -0.239), (0.001, -0.239)], 16 if fine else 8))
    for i in range(7):
        angle = math.tau * i / 7
        at = lambda r, a: (x + radius * r * math.cos(a), y + radius * r * math.sin(a), z - 0.112)
        add('Pump', 'metal', 'stator', bar(at(0.225, angle), at(0.791, angle + 0.39), AFT, 0.019, 0.057, 0.003))
    for hand in SIDES:
        for side in SIDES:
            at = lambda h: (side * x, y + hand * h, z - bearing['axis'])
            add('SternFrame', 'metal', 'steering pin', barrel(at(0.168), at(0.213), 0.028, 10))
            add('SternFrame', 'carbon', 'trunnion', bar(at(0.188), at(0.208), AFT, 0.076, 0.061, 0.005))


def canopy() -> None:
    rows = SPINE['canopy']['glass']
    both('Canopy', 'carbon', 'smoked hood', lambda fine: crown(rows, fine))
    for i, width in ((1, 0.078), (5, 0.031)):
        z, half, low, high = rows[i]
        dz, dx, dy, dh = rim_slope(rows[i + 1], rows[i], width)
        arch = [(z, half + 0.013, low - 0.007, high + 0.012), (z + dz, half + dx + 0.013, low + dy - 0.007, high + dh + 0.012)]
        both('Canopy', 'paint' if i == 1 else 'metal', 'canopy bow', lambda fine: crown(arch, False))
    for side in SIDES:
        bed = []
        for z, half, low, high in rows:
            x, y = half, lerp(low, high, 0.215)
            bed.append((z, [(side * (x + u), y + v) for u, v in ((-0.087, -0.072), (0.012, -0.07), (0.018, 0.033), (-0.047, 0.057))]))
        both('Canopy', 'paint', 'cockpit coaming', lambda fine: stack(bed, 0.008 if fine else 0.))


def rim_slope(a: Sequence[float], b: Sequence[float], width: float) -> list[float]:
    return [(u - v) * width / (a[0] - b[0]) for u, v in zip(a, b)]


def foredeck() -> None:
    prow = SPINE['foredeck']
    both('Foredeck', 'paint', 'wave shield', lambda fine: crown(prow['spine'], fine, True))
    for side in SIDES:
        rows = [(z, [(side * (x * half), high + y) for x, y in ((0.44, -0.053), (0.46, 0.003), (0.54, 0.008), (0.58, -0.053))]) for z, half, low, high in prow['spine']]
        both('Foredeck', 'carbon', 'raised strake', lambda fine: stack(rows, 0.002 if fine else 0.))
    x, y, z = prow['pin']
    for dz in (0.027, 0.396):
        add('Chine', 'metal', 'chine hinge', barrel((x, y, z + dz - 0.126), (x, y, z + dz + 0.126), 0.034))
    def blade(fine: bool, band: bool) -> Sheet:
        def section(start: float, end: float, high: float, low: float) -> list[Pair]:
            mid = lerp(start, end, 0.58)
            points = [(start, low), (end - 0.04, low - 0.009), (end, high - 0.094), (end - 0.036, high - 0.05), (mid, high - 0.008), (start, high)]
            if band:
                points = [(end - 0.067, low + 0.022), (end - 0.016, low + 0.006), (end + 0.005, low + 0.054), (end - 0.052, low + 0.062)]
            return chamfered(points, 0.004) if fine else points
        rows = faired(prow['blades'], 11 if fine else 7)
        return stack([(at, section(a, b, c, d)) for at, a, b, c, d in rows], 0.003 if fine else 0.)
    both('Chine', 'paint', 'folding bow shoulder', lambda fine: blade(fine, False))
    both('Chine', 'carbon', 'chine rail', lambda fine: blade(fine, True))


def spine() -> None:
    nose()
    canopy()
    foredeck()
    fairings()
    cowls()
    deck()
    pumps()
