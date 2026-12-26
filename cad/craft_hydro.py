from __future__ import annotations

import math
from collections.abc import Sequence

from craft_shapes import SHEET, add, bar, barrel, bevel, both, faired, lerp, screw, slab, stack, tray
from craft_sheets import Pair, Sheet, Triple, loft, pole, pushed, turnings
from helicopter import plus, unit

HYDRO = SHEET['craft']['hydro']
SLEEVE, FORE, AFT = HYDRO['sleeve'], HYDRO['fore']['sections'], HYDRO['aft']['sections']
RAIL, VENT, TRIM = HYDRO['rail'], HYDRO['vent'], HYDRO['trim']
UP, ACROSS, AHEAD = (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0)


def deck(row: Sequence[float], fine: bool) -> list[Pair]:
    _, inner, outer, chine, rail, crown = row
    edge = lambda s: lerp(inner, outer, s)
    height = lambda s: lerp(rail, crown, s)
    skin = [(inner, chine), (inner, height(0.68)), (edge(0.13), crown), (edge(0.32), crown), (edge(0.56), height(0.86)), (edge(0.77), height(0.55)), (edge(0.952), height(0.16)), (outer, rail), (edge(0.98), lerp(rail, chine, 0.21)), (edge(0.915), lerp(rail, chine, 0.82)), (edge(0.88), chine)]
    return skin if fine else [skin[i] for i in (0, 2, 4, 7, 10)]


def step(row: Sequence[float], fine: bool) -> list[Pair]:
    z, inner, outer, chine = row[:4]
    aft = max(0.0, min(1.0, (-z - 1.98) / (-AFT[0][0] - 1.98)))
    foot = max(0.166 - 0.073 * aft, chine - 0.106)
    edge = lambda s: lerp(inner, outer, s)
    skin = [(inner, chine), (edge(0.88), chine), (edge(0.925), lerp(chine, foot, 0.11)), (edge(0.926), lerp(chine, foot, 0.31)), (edge(0.8), lerp(chine, foot, 0.63)), (edge(0.72), foot), (edge(0.19), foot), (inner, lerp(foot, chine, 0.49))]
    return skin if fine else [skin[i] for i in (0, 2, 5, 6)]


def rubbing_strip(row: Sequence[float], bead: bool) -> list[Pair]:
    _, inner, outer, _, height, _ = row
    size = min(1.0, (outer - inner) / 0.25)
    half = RAIL['depth'] * size / 2
    if bead:
        half = RAIL['bead'] * size / 2
        inset, raised = outer + RAIL['reach'] * size * 0.56, outer + RAIL['reach'] * size
        return [(inset, height - half), (raised, height - half), (raised, height + half), (inset, height + half)]
    inside, shoulder, lip = outer - 0.03 * size, outer + 0.009 * size, outer + RAIL['reach'] * 0.8 * size
    return [(inside, height - half), (shoulder, height - half), (lip, height - half * 0.55), (lip, height + half * 0.55), (shoulder, height + half), (inside, height + half)]


def shell(node: str, rows: Sequence[Sequence[float]], count: int) -> None:
    wide = faired(rows, count)
    for finish, surface in (('paint', deck), ('carbon', step)):
        def skin(fine: bool) -> Sheet:
            rings = [[(x, y, row[0]) for x, y in surface(row, fine)] for row in (wide if fine else rows)]
            return loft(rings, node == 'HydroAft', node == 'HydroFore')
        both(node, finish, 'stepped topside', skin)
    add(node, 'carbon', 'rub rail', stack([(row[0], rubbing_strip(row, False)) for row in wide]))
    add(node, 'metal', 'polished rubbing strip', stack([(row[0], rubbing_strip(row, True)) for row in wide]))


def guides() -> None:
    for row, sign in ((SLEEVE[0], -1), (SLEEVE[-1], 1)):
        z = row[0]
        face = [*deck(row, True), *step(row, True)[2:]]
        cx, cy, _ = HYDRO['slide']['spindle']
        def seal(scale: float, offset: float) -> list[Triple]:
            return [(lerp(cx, x, scale), lerp(cy, y, scale), z + sign * offset) for x, y in face]
        add('HydroSleeve', 'carbon', 'slide seal', loft([seal(0.824, -0.012), seal(1.002, -0.012), seal(1.002, 0.003), seal(0.975, 0.011), seal(0.824, 0.011)], wrap=True))
    for z in (-0.86, 0.86):
        add('HydroSleeve', 'metal', 'runner socket', bar((1.16, 0.163, z), (1.4, 0.163, z), UP, 0.088, 0.028, 0.004))


def vents() -> None:
    x, y, z = VENT['hinge']
    span, height, half = VENT['length'], math.tan(math.radians(VENT['rise'])) * VENT['length'], VENT['width'] / 2
    def station(share: float, wide: float, cap: bool) -> tuple[float, list[Pair]]:
        top, width = y + share * height, wide * half
        if cap:
            face = [(-1.04, -0.045), (-0.88, 0.001), (-0.39, 0.014), (0.27, 0.011), (0.91, -0.019), (1.04, -0.064), (0.89, -0.061), (0.28, -0.021), (-0.71, -0.023), (-0.9, -0.045)]
        else:
            floor = -share * height - 0.084
            face = [(-0.94, floor), (-0.94, -0.037), (-0.69, -0.006), (0.18, -0.011), (0.95, -0.045), (0.95, floor)]
        return z - share * span, [(x + spread * width, top + rise) for spread, rise in face]
    shoulder = [(0.0, 0.4), (0.18, 0.64), (0.57, 0.92), (0.91, 1.0), (1.0, 0.96)]
    both('HydroVent', 'paint', 'louvre hood', lambda fine: stack([station(t, w, True) for t, w in (shoulder if fine else shoulder[::2])], 0.003 if fine else 0.0))
    both('HydroVent', 'carbon', 'plenum', lambda fine: stack([station(t, w, False) for t, w in (shoulder if fine else shoulder[::2])]))
    add('HydroSleeve', 'metal', 'intake axle', barrel((x - half * 0.53, y, z), (x + half * 0.53, y, z), 0.022))
    for i in range(3):
        at, gap = y + height - 0.071 - i * 0.043, half * (0.82 - i * 0.054)
        add('HydroVent', 'metal', 'outlet vane', bar((x - gap, at, z - span - 0.008), (x + gap, at, z - span - 0.008), UP, 0.033, VENT['vane'], 0.003))


def transom() -> None:
    x, y, z = TRIM['hinge']
    back = AFT[0][0]
    shoe = [(x - 0.248, y + 0.036), (x - 0.246, y + 0.199), (x - 0.195, y + 0.31), (x - 0.067, y + 0.375), (x + 0.062, y + 0.375), (x + 0.191, y + 0.31), (x + 0.213, y + 0.21), (x + 0.196, y + 0.036)]
    both('HydroAft', 'carbon', 'transom shield', lambda fine: stack([(back + 0.012, shoe), (back - 0.022, shoe)], 0.005 if fine else 0.0))
    for hand in (-1, 1):
        at = (x + hand * 0.133, y + 0.205, back - 0.021)
        rim = [(0.054, 0.003), (0.056, -0.029), (0.064, -0.032), (0.072, -0.004), (0.072, 0.003)]
        add('HydroAft', 'metal', 'exhaust rim', turnings(rim, at, AHEAD, 14))
        add('HydroAft', 'carbon', 'exhaust port', pole(plus(at, AHEAD, -0.006), plus(at, AHEAD, 0.009), 0.056, 12))
        cleat = [(y + 0.115, back - 0.019), (y + 0.04, back - 0.019), (y + 0.011, z - 0.012), (y - 0.018, z - 0.012), (y - 0.018, z + 0.032), (y + 0.06, back + 0.049), (y + 0.115, back + 0.049)]
        offset = x + hand * 0.18
        add('HydroAft', 'metal', 'transom knee', slab(cleat, lambda h, d, w: (w, h, d), offset - 0.016, offset + 0.016, 0.003))
        add('HydroAft', 'metal', 'hinge knuckle', barrel((offset - 0.044, y, z), (offset + 0.044, y, z), 0.027, 10))
    add('HydroAft', 'metal', 'transom hinge', pole((x - 0.234, y, z), (x + 0.234, y, z), 0.015, 9), light=True)


def trim_tab() -> None:
    x, y, z = TRIM['hinge']
    width, tip = TRIM['half'], z - TRIM['length']
    edge = [(x - width, z - 0.035), (x - width, tip + 0.10), (x - width + 0.056, tip), (x + width - 0.056, tip), (x + width, tip + 0.10), (x + width, z - 0.035), (x + 0.123, z - 0.035), (x + 0.123, z), (x - 0.123, z), (x - 0.123, z - 0.035)]
    plate = bevel(tray(edge, 0.009, y - 0.015, y + 0.007), 0.003)
    add('HydroTab', 'carbon', 'trim plate', plate, light=pushed(edge, lambda w, d, h: (w, h, d), y - 0.015, y + 0.007))
    add('HydroTab', 'metal', 'plate hinge', barrel((x - 0.131, y, z), (x + 0.131, y, z), 0.024, 12))
    for hand in (-1, 1):
        rail = [(y + 0.006, z - 0.046), (y + 0.034, z - 0.075), (y + 0.033, tip + 0.055), (y + 0.003, tip + 0.012)]
        at = x + hand * 0.154
        add('HydroTab', 'metal', 'tab rib', slab(rail, lambda h, d, w: (w, h, d), at - 0.009, at + 0.009, 0.002))


def actuator() -> None:
    anchor, end = tuple(TRIM['cylinder']), tuple(TRIM['clevis'])
    axis = unit(plus(end, anchor, -1))
    mouth, root = plus(anchor, axis, TRIM['barrel']), plus(end, axis, -TRIM['rod'])
    for node, pin in (('HydroAft', anchor), ('HydroTab', end)):
        x, y, z = pin
        if node == 'HydroAft':
            lug = [(y - 0.085, z + 0.078), (y - 0.025, z - 0.017), (y + 0.021, z - 0.017), (y + 0.038, z + 0.08)]
        else:
            lug = [(y - 0.045, z - 0.044), (y + 0.02, z - 0.018), (y + 0.016, z + 0.018), (y - 0.045, z + 0.062)]
        for hand in (-1, 1):
            at = x + hand * 0.046
            add(node, 'metal', 'ram fork', slab(lug, lambda h, d, w: (w, h, d), at - 0.009, at + 0.009, 0.002))
            add(node, 'metal', 'ram bolt', screw((x + hand * 0.055, y, z), (hand, 0, 0), 0.016, 0.009))
        add(node, 'metal', 'ram eye', barrel(plus(pin, ACROSS, -0.037), plus(pin, ACROSS, 0.037), 0.024, 10))
    add('HydroRam', 'carbon', 'trim cylinder', barrel(anchor, mouth, 0.031, 12, 0.004), light=pole(anchor, mouth, 0.031, 6))
    add('HydroRam', 'metal', 'wiper', barrel(plus(mouth, axis, -0.028), mouth, 0.036, 12, 0.003))
    add('HydroRod', 'metal', 'piston rod', pole(root, end, 0.018, 10), light=pole(root, end, 0.018, 6))


def hydro() -> None:
    shell('HydroSleeve', SLEEVE, 11)
    shell('HydroFore', FORE, 10)
    shell('HydroAft', AFT, 7)
    guides()
    vents()
    transom()
    trim_tab()
    actuator()
