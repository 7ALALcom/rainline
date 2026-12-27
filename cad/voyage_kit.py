from __future__ import annotations

import json
import math
import sys
import time
from collections.abc import Callable, Sequence
from pathlib import Path

import cadquery as cq
import numpy as np
from voyage_shapes import FINE, PLAN, ROUGH, Mesh, add, bar, blade, bolts, box, disc, export, faired, fluted, kinds, pick, ring, rod, soft, tooth, tube, turned, wedge

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/voyage-kit')
SCREWS, HEAD, ROCKETS = PLAN['screws'], PLAN['head'], PLAN['rockets']


def duct() -> None:
    d, column = SCREWS['duct'], SCREWS['column']
    r, bore, h = d['radius'], d['bore'], d['length'] / 2
    add('Duct', 'paint', turned([(bore + 0.012, -h + 0.012), (r - 0.018, -h + 0.006), (r - 0.004, -h * 0.35), (r, h * 0.3), (r - 0.006, h - 0.012), (bore + 0.016, h - 0.012)], 64))
    add('Duct', 'steel', turned([(bore, -h), (bore + 0.012, -h), (bore + 0.012, h - 0.004), (bore + 0.006, h), (bore, h - 0.02)], 56))
    add('Duct', 'dark', turned([(bore + 0.004, -h - 0.012), (r - 0.022, -h - 0.012), (r - 0.012, -h + 0.008), (bore + 0.004, -h + 0.008)], 64))
    add('Duct', 'chrome', turned([(bore + 0.008, h - 0.014), (r - 0.003, h - 0.014), (r + 0.002, h - 0.002), (r - 0.006, h + 0.008), (bore + 0.012, h + 0.008)], 64))
    for turn in range(4):
        vane = soft(box(0.012, bore - 0.045, 0.07).translate((0, (bore + 0.045) / 2, -0.066)), 0.003)
        add('Duct', 'steel', vane.rotate((0, 0, 0), (0, 0, 1), 45 + 90 * turn))
    add('Duct', 'dark', turned([(0, -0.19), (0.018, -0.186), (0.036, -0.165), (0.05, -0.125), (0.054, -0.09), (0.054, -0.026), (0.048, -0.02), (0, -0.02)], 28))
    add('Duct', 'steel', turned([(0.052, -0.108), (0.058, -0.104), (0.058, -0.092), (0.052, -0.088)], 28))
    foot = -d['back']
    add('Duct', 'dark', soft(box(0.24, 0.036, 0.2).translate((0, -r - 0.006, foot + 0.075)), 0.008))
    add('Duct', 'steel', soft(box(0.2, 0.03, 0.062).translate((0, -r - 0.034, foot)), 0.007))
    for side in (-1, 1):
        add('Duct', 'dark', soft(wedge(0.02, 0.09, 0.15).translate((side * 0.1, -r - 0.012, foot + 0.02)), 0.004))
        add('Duct', 'chrome', rod((side * column['x'], -r - 0.03, foot), (side * column['x'], -r - 0.03 - column['long'], foot), column['radius'], 18))
        add('Duct', 'steel', ring((side * column['x'], -r - 0.052, foot), (0, 1, 0), column['radius'] + 0.012, 0.018, 18))
    add('Duct', 'steel', bolts([(side * 0.1, -r - 0.026, foot + 0.12) for side in (-1, 1)], (0, -1, 0), 0.011))
    add('Duct', 'steel', bolts([(math.cos(a) * (r - 0.012), math.sin(a) * (r - 0.012), -h - 0.01) for a in np.arange(16) * math.tau / 16], (0, 0, -1), 0.007))


def screw() -> None:
    b = SCREWS['blade']
    add('Screw', 'bronze', turned([(0, 0.13), (0.016, 0.126), (0.034, 0.108), (0.05, 0.076), (0.059, 0.036), (0.061, 0.0), (0.057, -0.018), (0, -0.018)], 32))
    add('Screw', 'dark', turned([(0.0575, 0.052), (0.061, 0.049), (0.0625, 0.043), (0.0605, 0.038)], 32))
    for i in range(b['count']):
        add('Screw', 'bronze', blade(b, i * math.tau / b['count']))


def petal() -> None:
    p = SCREWS['petal']
    near, far = 2 * p['hinge'][0] * math.tan(math.pi / p['count']) * 0.96, 2 * (p['hinge'][0] + p['long'] * math.sin(math.radians(p['flare']))) * math.tan(math.pi / p['count']) * 1.06

    def plate(depth: float, thick: float, trim: float) -> Mesh:
        rows = []
        for share in (0.0, 0.35, 0.8, 0.93, 1.0):
            wide = (near + (far - near) * share) / 2 - trim
            if share > 0.8:
                wide -= 0.028 * ((share - 0.8) / 0.2) ** 2
            rows.append([(x * wide, depth + 0.012 * math.sin(math.pi * share) - 0.009 * x * x, 0.008 + share * (p['long'] - trim)) for x in np.linspace(-1, 1, 4)])
        return faired(np.array(rows), thick)

    add('DuctPetal', 'paint', plate(p['thick'], p['thick'], 0.0))
    add('DuctPetal', 'steel', plate(0.0, p['thick'] * 0.8, 0.006))
    add('DuctPetal', 'dark', rod((-near * 0.42, 0.002, 0), (near * 0.42, 0.002, 0), 0.009, 12))
    add('DuctPetal', 'steel', soft(box(0.02, 0.016, 0.075).translate((0, -0.006, 0.042)), 0.004))


def screw_arm() -> None:
    column, width = SCREWS['column'], 0.36
    add('ScrewArm', 'dark', rod((-width / 2, 0, 0), (width / 2, 0, 0), 0.034, 24))
    for side in (-1, 1):
        x = side * column['x']
        add('ScrewArm', 'steel', rod((x, -0.01, 0), (x, column['high'], 0), column['sleeve'], 24))
        add('ScrewArm', 'dark', ring((x, column['high'] - 0.012, 0), (0, 1, 0), column['sleeve'] + 0.008, 0.026, 24))
        add('ScrewArm', 'steel', ring((side * width * 0.42, 0, 0), (1, 0, 0), 0.043, 0.036, 24))
        add('ScrewArm', 'steel', bolts([(side * width / 2, 0, 0)], (side, 0, 0), 0.018))
    add('ScrewArm', 'dark', soft(box(column['x'] * 2 - 0.03, column['high'] * 0.72, 0.03).translate((0, column['high'] * 0.42, 0)), 0.006))
    add('ScrewArm', 'yellow', soft(box(column['x'] * 2 - 0.055, column['high'] * 0.42, 0.036).translate((0, column['high'] * 0.46, 0)), 0.004))
    add('ScrewArm', 'steel', soft(box(0.05, 0.05, 0.12).translate((0, -0.012, 0.058)), 0.008))


def drum() -> None:
    d = HEAD['drum']
    r, hole, deep, long = d['radius'], d['cavity'], d['deep'], d['long']
    add('Drum', 'dark', turned([(hole, 0.004), (r - 0.012, 0.004), (r - 0.012, 0.04), (r - 0.03, 0.05), (r - 0.03, long - 0.05), (r - 0.012, long - 0.04), (r - 0.012, long - 0.006), (r - 0.06, long), (0, long), (0, deep), (hole - 0.03, deep), (hole, deep - 0.03)], 72))
    add('Drum', 'steel', turned([(hole + 0.02, -0.008), (r - 0.002, -0.008), (r + 0.004, 0.0), (r + 0.004, 0.03), (r - 0.012, 0.036), (hole + 0.02, 0.036)], 72))
    add('Drum', 'steel', turned([(r - 0.05, long - 0.034), (r - 0.002, long - 0.034), (r + 0.004, long - 0.026), (r + 0.004, long - 0.006), (r - 0.006, long + 0.002), (r - 0.05, long + 0.002)], 72))
    add('Drum', 'yellow', turned([(r - 0.032, 0.068), (r - 0.012, 0.074), (r - 0.012, long - 0.074), (r - 0.032, long - 0.068)], 72))
    for i in range(12):
        rib = soft(box(0.03, 0.026, long - 0.07).translate((0, r - 0.012, long / 2)), 0.006)
        add('Drum', 'dark', rib.rotate((0, 0, 0), (0, 0, 1), 15 + 30 * i))
    add('Drum', 'steel', bolts([(math.cos(a) * (r - 0.026), math.sin(a) * (r - 0.026), -0.006) for a in (np.arange(24) + 0.5) * math.tau / 24], (0, 0, -1), 0.011))
    for x, y, z in (HEAD['upper']['lug'], HEAD['lower']['lug']):
        for side in (-1, 1):
            turn = math.degrees(math.atan2(side * x, y))
            reach = math.hypot(x, y)
            for cheek in (-1, 1):
                add('Drum', 'steel', soft(bar((cheek * 0.05, r - 0.05, z), (cheek * 0.05, reach, z), 0.03, 0.12, 0.05), 0.006).rotate((0, 0, 0), (0, 0, 1), -turn))
            add('Drum', 'chrome', rod((-0.075, reach, z), (0.075, reach, z), 0.022, 16).rotate((0, 0, 0), (0, 0, 1), -turn))
    for turn in range(4):
        motor = turned([(0, 0.012), (0.066, 0.012), (0.078, 0.024), (0.078, deep), (0, deep)]).translate((0.215, 0, 0))
        cap = turned([(0, -0.004), (0.034, -0.004), (0.034, 0.016), (0, 0.016)]).translate((0.215, 0, 0))
        add('Drum', 'steel', motor.rotate((0, 0, 0), (0, 0, 1), 45 + 90 * turn))
        add('Drum', 'copper', cap.rotate((0, 0, 0), (0, 0, 1), 45 + 90 * turn))
    add('Drum', 'dark', turned([(0, 0.03), (0.09, 0.03), (0.105, 0.045), (0.105, deep), (0, deep)]))
    add('Drum', 'yellow', turned([(0.045, 0.022), (0.082, 0.022), (0.082, 0.034), (0.045, 0.034)]))
    for turn in (-32, -12, 12, 32):
        port = tube((0, r - 0.03, 0.05), (0, r + 0.026, 0.05), 0.022, 0.012, 16)
        add('Drum', 'copper', port.rotate((0, 0, 0), (0, 0, 1), turn))


def rotor() -> None:
    q, leg, gauge, pilot = HEAD['rotor'], HEAD['leg'], HEAD['gauge'], HEAD['pilot']
    a, b, r = q['from'], q['to'], q['radius']
    add('Rotor', 'chrome', turned([(0.36, a - 0.004), (0.4, a - 0.004), (0.4, a + 0.012), (0.36, a + 0.012)], 64))
    add('Rotor', 'steel', turned([(0, a + 0.008), (r + 0.045, a + 0.008), (r + 0.055, a + 0.02), (r + 0.055, a + 0.05), (r + 0.03, a + 0.062), (0.2, a + 0.075), (0.17, b), (0, b)], 64))
    add('Rotor', 'dark', turned([(0.172, a + 0.09), (0.19, a + 0.094), (0.19, b - 0.024), (0.176, b - 0.01), (0.168, b - 0.01)], 40))
    hinge_r, hinge_z = leg['hinge']
    for i in range(HEAD['cone']['count']):
        turn = 120 * i
        for cheek in (-1, 1):
            lug = soft(bar((cheek * 0.118, hinge_r - 0.16, a + 0.055), (cheek * 0.118, hinge_r, hinge_z), 0.036, 0.15, 0.062), 0.008)
            add('Rotor', 'steel', lug.rotate((0, 0, 0), (0, 0, 1), -turn))
        add('Rotor', 'chrome', rod((-0.15, hinge_r, hinge_z), (0.15, hinge_r, hinge_z), 0.03, 18).rotate((0, 0, 0), (0, 0, 1), -turn))
        add('Rotor', 'dark', bolts([(side * 0.15, hinge_r, hinge_z) for side in (-1,)], (-1, 0, 0), 0.026).rotate((0, 0, 0), (0, 0, 1), -turn))
        socket = soft(box(0.17, 0.2, 0.13).translate((0, 0.27, gauge['z'])), 0.012)
        add('Rotor', 'dark', socket.rotate((0, 0, 0), (0, 0, 1), -(turn + 60)))
        collar = soft(box(0.2, 0.034, 0.155).translate((0, 0.36, gauge['z'])), 0.009)
        add('Rotor', 'steel', collar.rotate((0, 0, 0), (0, 0, 1), -(turn + 60)))
    add('Rotor', 'steel', turned([(0, pilot['from'] - 0.01), (pilot['radius'], pilot['from'] - 0.01), (pilot['radius'], pilot['from'] + 0.05), (pilot['radius'] * 0.8, pilot['from'] + 0.09), (pilot['radius'] * 0.78, pilot['from'] + 0.17), (pilot['radius'] * 0.52, pilot['from'] + 0.21), (pilot['radius'] * 0.5, pilot['from'] + 0.29), (pilot['radius'] * 0.24, pilot['to'] - 0.04), (0, pilot['to'] - 0.02)], 36))
    for ring_r, z, count, lean in ((pilot['radius'], pilot['from'] + 0.045, 9, 68), (pilot['radius'] * 0.8, pilot['from'] + 0.165, 7, 58), (pilot['radius'] * 0.52, pilot['from'] + 0.285, 5, 44)):
        for i in range(count):
            for kind, piece in pick((ring_r, z), lean, 0.019, 0.034):
                add('Rotor', kind, piece.rotate((0, 0, 0), (0, 0, 1), 360 * i / count))
    for kind, piece in pick((0.0, pilot['to'] - 0.03), 0, 0.024, 0.04):
        add('Rotor', kind, piece)


def cone() -> None:
    c = HEAD['cone']
    r, tall = c['radius'], c['tall']
    outer = [(r * 0.86, 0.0), (r * 0.985, 0.0), (r, 0.014), (r * 0.985, 0.1), (r * 0.9, 0.112), (r * 0.9, 0.126), (r * 0.86, 0.13), (r * 0.71, 0.206), (r * 0.625, 0.214), (r * 0.625, 0.228), (r * 0.59, 0.232), (r * 0.42, 0.306), (r * 0.345, 0.312), (r * 0.345, 0.326), (r * 0.31, 0.33), (r * 0.17, tall - 0.02), (r * 0.09, tall), (0, tall)]
    inner = [(0, 0.12), (r * 0.46, 0.12), (r * 0.5, 0.108), (r * 0.8, 0.078)]
    add('Cone', 'steel', turned(outer + inner))
    add('Cone', 'dark', turned([(0.0, 0.03), (r * 0.36, 0.03), (r * 0.39, 0.042), (r * 0.39, 0.125), (0, 0.125)]))
    add('Cone', 'steel', turned([(r * 0.2, 0.012), (r * 0.27, 0.012), (r * 0.27, 0.034), (r * 0.2, 0.034)]))
    add('Cone', 'yellow', turned([(r * 0.87, -0.007), (r * 0.965, -0.007), (r * 0.965, 0.004), (r * 0.87, 0.004)]))
    for i in range(8):
        web = soft(box(0.04, r * 0.46, 0.08).translate((0, r * 0.62, 0.062)), 0.009)
        add('Cone', 'steel', web.rotate((0, 0, 0), (0, 0, 1), 45 * i))
    add('Cone', 'steel', bolts([(math.cos(a) * r * 0.32, math.sin(a) * r * 0.32, 0.031) for a in np.arange(8) * math.tau / 8], (0, 0, -1), 0.016))
    rows = [(r * 0.985, 0.045, 94, 16, 0.0, 0.092, 0.074, 0.072), (r * 0.895, 0.122, 56, 13, 0.4, 0.09, 0.07, 0.07), (r * 0.64, 0.222, 48, 9, 0.1, 0.086, 0.066, 0.066), (r * 0.36, 0.32, 38, 5, 0.6, 0.078, 0.062, 0.062)]
    for ring_r, z, lean, count, start, wide, deep, high in rows:
        for i in range(count):
            for kind, piece in tooth((ring_r, z), lean, wide, deep, high):
                add('Cone', kind, piece.rotate((0, 0, 0), (0, 0, 1), 360 * (i + start) / count))
    for kind, piece in tooth((0.0, tall - 0.006), 0, 0.09, 0.06, 0.06):
        add('Cone', kind, piece)


def wing() -> None:
    q = HEAD['wing']
    long, wide, thick = q['long'], q['wide'], q['thick']
    outline = [(-wide * 0.36, 0.0), (wide * 0.36, 0.0), (wide * 0.5, long * 0.3), (wide * 0.42, long * 0.8), (wide * 0.27, long), (-wide * 0.27, long), (-wide * 0.42, long * 0.8), (-wide * 0.5, long * 0.3)]
    add('Wing', 'steel', soft(cq.Workplane('XY').polyline(outline).close().extrude(thick / 2, both=True), 0.007))
    inner = [(x * 0.8, 0.03 + y * 0.78) for x, y in outline]
    add('Wing', 'yellow', soft(cq.Workplane('XY').workplane(offset=-thick / 2 - 0.007).polyline(inner).close().extrude(0.012), 0.003))
    add('Wing', 'dark', soft(bar((0, 0.0, -thick / 2 - 0.01), (0, long * 0.86, -thick / 2 - 0.004), 0.04, 0.05, 0.014), 0.006))
    add('Wing', 'steel', rod((-wide * 0.34, 0, 0), (wide * 0.34, 0, 0), 0.03))
    for x, y, lean in ((-wide * 0.17, long, 0), (wide * 0.17, long, 0), (-wide * 0.43, long * 0.62, 62), (wide * 0.43, long * 0.62, -62)):
        for kind, piece in tooth((0.0, 0.0), 78, 0.07, 0.05, 0.064):
            add('Wing', kind, piece.rotate((0, 0, 0), (0, 0, 1), lean).translate((x, y, 0.0)))


def leg() -> None:
    q = HEAD['leg']
    long, wide, deep = q['stage'], q['wide'], q['deep']
    add('Leg', 'yellow', soft(box(wide[0], long - 0.05, deep[0]).translate((0, long / 2 + 0.005, 0)), 0.014))
    add('Leg', 'steel', rod((-wide[0] / 2 - 0.012, 0, 0), (wide[0] / 2 + 0.012, 0, 0), 0.07))
    add('Leg', 'steel', soft(box(wide[0] + 0.026, 0.056, deep[0] + 0.026).translate((0, long - 0.028, 0)), 0.01))
    for side in (-1, 1):
        add('Leg', 'dark', soft(box(0.012, long - 0.2, deep[0] * 0.46).translate((side * wide[0] / 2, long / 2, 0)), 0.004))
        add('Leg', 'steel', bolts([(side * (wide[0] / 2 + 0.013), long - 0.028, z) for z in (-0.06, 0, 0.06)], (side, 0, 0), 0.012))
    add('Leg', 'steel', bolts([(x, long - 0.028, -deep[0] / 2 - 0.013) for x in (-0.075, 0, 0.075)], (0, 0, -1), 0.012))
    for x in (-0.05, 0.05):
        add('Leg', 'dark', rod((x, 0.06, -deep[0] / 2 - 0.02), (x, long - 0.075, -deep[0] / 2 - 0.02), 0.024))
        add('Leg', 'copper', rod((x, 0.03, -deep[0] / 2 - 0.02), (x, 0.07, -deep[0] / 2 - 0.02), 0.012))
    for name, i, kind in (('LegA', 1, 'dark'), ('LegB', 2, 'steel'), ('LegC', 3, 'steel')):
        add(name, kind, soft(box(wide[i], long, deep[i]).translate((0, -long / 2, 0)), 0.01))
        if i < 3:
            add(name, 'steel', soft(box(wide[i] + 0.018, 0.04, deep[i] + 0.018).translate((0, -0.02, 0)), 0.007))
        for x in (-0.3, 0.3):
            add(name, 'chrome', soft(box(wide[i] * 0.16, long - 0.05, 0.006).translate((x * wide[i], -long / 2 - 0.02, -deep[i] / 2 - 0.001)), 0.002))
    add('LegC', 'steel', rod((-0.09, 0, 0), (0.09, 0, 0), 0.066))
    behind = HEAD['cone']['behind']
    add('Yoke', 'dark', turned([(0, -behind + 0.04), (0.16, -behind + 0.04), (0.185, -behind + 0.058), (0.185, -behind + 0.088), (0.14, -behind + 0.106), (0.12, 0.05), (0, 0.05)]))
    for side in (-1, 1):
        add('Yoke', 'steel', soft(bar((side * 0.112, 0, -behind + 0.07), (side * 0.112, 0, -behind), 0.036, 0.15, 0.1), 0.008))
        add('Yoke', 'chrome', rod((side * 0.09, 0, -behind), (side * 0.145, 0, -behind), 0.032))
        add('Yoke', 'steel', bolts([(side * 0.144, 0, -behind)], (side, 0, 0), 0.022))
        add('Yoke', 'dark', rod((0, side * 0.12, -behind + 0.05), (0, side * 0.12, -behind - 0.05), 0.04))
        add('Yoke', 'copper', rod((0, side * 0.12, -behind - 0.05), (0, side * 0.12, -behind - 0.072), 0.018))
    add('Yoke', 'steel', bolts([(math.cos(a) * 0.164, math.sin(a) * 0.164, -behind + 0.058) for a in (np.arange(10) + 0.5) * math.tau / 10], (0, 0, -1), 0.012))


def gauge() -> None:
    q = HEAD['gauge']
    long, lift, r = q['long'], q['lift'], q['disc']
    add('GaugeArm', 'steel', soft(box(0.128, long - 0.1, 0.092).translate((0, -long / 2 - 0.05, 0)), 0.01))
    add('GaugeArm', 'dark', soft(box(0.178, 0.15, 0.135).translate((0, -0.13, 0)), 0.014))
    add('GaugeArm', 'yellow', soft(box(0.182, 0.05, 0.139).translate((0, -0.15, 0)), 0.004))
    lean = math.radians(q['tilt'])
    way = (0.0, math.cos(lean), -math.sin(lean))
    seat = lambda along, side=0.0: (side, way[1] * along, lift + way[2] * along)
    for along in (-0.066, 0.066):
        add('GaugeArm', 'dark', soft(bar((0, -0.12, 0.0), seat(along), 0.15, 0.04, 0.05), 0.008))
        add('GaugeArm', 'steel', ring(seat(along), way, 0.058, 0.032))
    add('GaugeArm', 'chrome', rod(seat(-0.09), seat(0.09), 0.028, 18))
    add('GaugeArm', 'steel', bolts([seat(0.088)], way, 0.022))
    add('Disc', 'steel', turned([(0, -0.036), (0.07, -0.036), (0.082, -0.026), (r * 0.72, -0.022), (r * 0.8, -0.03), (r * 0.93, -0.024), (r, -0.004), (r, 0.004), (r * 0.93, 0.024), (r * 0.8, 0.03), (r * 0.72, 0.022), (0.082, 0.026), (0.07, 0.036), (0, 0.036)], 44))
    add('Disc', 'carbide', turned([(r * 0.95, -0.013), (r + 0.006, -0.0035), (r + 0.006, 0.0035), (r * 0.95, 0.013)], 44))


def arms() -> None:
    for name, q, thick in (('Upper', HEAD['upper'], 1.0), ('Lower', HEAD['lower'], 0.86)):
        long, middle, end = q['barrel'], q['middle'], q['rod']
        add(f'{name}Barrel', 'dark', rod((0, 0, 0.03), (0, 0, long), 0.058 * thick, 28))
        add(f'{name}Barrel', 'steel', rod((-0.05, 0, 0), (0.05, 0, 0), 0.05 * thick, 22))
        add(f'{name}Barrel', 'steel', ring((0, 0, long - 0.03), (0, 0, 1), 0.07 * thick, 0.06, 28))
        add(f'{name}Barrel', 'steel', ring((0, 0, 0.09), (0, 0, 1), 0.067 * thick, 0.03, 28))
        add(f'{name}Barrel', 'yellow', ring((0, 0, long - 0.13), (0, 0, 1), 0.0595 * thick, 0.09, 28))
        add(f'{name}Barrel', 'copper', rod((0.05 * thick, 0.045 * thick, 0.09), (0.05 * thick, 0.045 * thick, long - 0.05), 0.0085, 10))
        add(f'{name}Middle', 'chrome', rod((0, 0, -middle), (0, 0, 0), 0.046 * thick, 24))
        add(f'{name}Middle', 'steel', ring((0, 0, -0.022), (0, 0, 1), 0.055 * thick, 0.044, 24))
        add(f'{name}Rod', 'chrome', rod((0, 0, -end), (0, 0, -0.03), 0.034 * thick, 22))
        add(f'{name}Rod', 'steel', soft(bar((0, 0, -0.09), (0, 0, 0), 0.066, 0.074, 0.088), 0.008))
        add(f'{name}Rod', 'steel', rod((-0.042, 0, 0), (0.042, 0, 0), 0.046 * thick, 20))


def nozzle(z: float) -> float:
    throat, skirt = ROCKETS['throat'], ROCKETS['skirt']
    share = max((throat['z'] - z) / (throat['z'] - skirt['ends']), 0.0)
    return throat['radius'] + (skirt['radius'] - throat['radius']) * share ** ROCKETS['bell']['swells']


def hoop(part: str, kind: str, at: float, radius: float, high: float, deep: float) -> None:
    add(part, kind, turned([(radius - 0.004, at - deep), (radius + high * 0.7, at - deep), (radius + high, at - deep * 0.5), (radius + high, at + deep * 0.5), (radius + high * 0.7, at + deep), (radius - 0.004, at + deep)]))


def rocket() -> None:
    chamber, throat, bell, cowl = ROCKETS['chamber'], ROCKETS['throat'], ROCKETS['bell'], ROCKETS['cowl']
    r, z0, z1, neck, zt = chamber['radius'], chamber['from'], chamber['to'], throat['radius'], throat['z']
    down = [zt + (bell['ends'] - zt) * share for share in (0.0, 0.06, 0.16, 0.32, 0.54, 0.77, 1.0)]
    add('Rocket', 'bell', fluted([(nozzle(z) + 0.012, z) for z in down], bell['tubes'], bell['proud']))
    add('Rocket', 'ember', turned([(nozzle(z), z) for z in down] + [(nozzle(z) + 0.009, z) for z in reversed(down)]))
    add('Rocket', 'ember', turned([(0, zt + 0.012), (neck, zt + 0.012), (neck, zt), (0, zt)]))
    add('Rocket', 'copper', turned([(0, z0), (r - 0.01, z0), (r, z0 - 0.012), (r, z1), (r - 0.014, z1 - 0.03), (neck + 0.022, zt + 0.035), (neck + 0.018, zt - 0.02), (0, zt - 0.02)]))
    for at in (z0 - 0.05, z0 - 0.1, z0 - 0.15):
        hoop('Rocket', 'steel', at, r, 0.012, 0.008)
    hoop('Rocket', 'steel', zt - 0.035, neck + 0.02, 0.045, 0.026)
    for at, high in ((-0.56, 0.016), (-0.68, 0.016), (bell['ends'] + 0.02, 0.024)):
        hoop('Rocket', 'steel', at, nozzle(at) + 0.016, high, 0.011)
    add('Rocket', 'dark', turned([(0, 0.012), (0.05, 0.008), (0.096, -0.022), (0.136, -0.066), (0.14, z0 + 0.004), (0, z0 + 0.004)]))
    add('Rocket', 'steel', turned([(0, z0 + 0.012), (0.15, z0 + 0.012), (0.155, z0 + 0.004), (0.155, z0 - 0.014), (0, z0 - 0.014)]))
    add('Rocket', 'steel', bolts([(math.cos(a) * 0.146, math.sin(a) * 0.146, z0 - 0.012) for a in np.arange(12) * math.tau / 12], (0, 0, -1), 0.008))
    add('Rocket', 'steel', soft(box(0.11, 0.11, 0.07).translate((0, 0, 0.02)), 0.012))
    for side in (-1, 1):
        x, y = side * 0.128, 0.122
        add('Rocket', 'dark', rod((x, y, -0.05), (x, y, -0.33), 0.044))
        for at in (-0.1, -0.24, -0.32):
            add('Rocket', 'steel', ring((x, y, at), (0, 0, 1), 0.053, 0.024))
        add('Rocket', 'copper', rod((x, y, -0.32), (side * 0.082, 0.078, zt - 0.03), 0.024))
        add('Rocket', 'steel', rod((side * 0.178, -0.03, -0.06), (side * 0.19, -0.03, -0.36), 0.03))
        add('Rocket', 'chrome', rod((side * 0.19, -0.03, -0.35), (side * 0.2, -0.03, -0.56), 0.017))
        add('Rocket', 'steel', ring((side * 0.19, -0.03, -0.35), (side * 0.04, 0, -1), 0.036, 0.03))
    for a, b in (((0, 0.1, -0.05), (0, 0.17, -0.12)), ((0, 0.17, -0.11), (0, 0.17, -0.34)), ((0, 0.17, -0.33), (0, 0.108, zt - 0.03))):
        add('Rocket', 'steel', rod(a, b, 0.021))
    wide = cowl['radius']
    add('Rocket', 'paint', turned([(wide - 0.03, cowl['from']), (wide - 0.008, cowl['from'] - 0.012), (wide, cowl['from'] - 0.05), (wide, cowl['to'] + 0.012), (wide - 0.006, cowl['to']), (wide - 0.014, cowl['to']), (wide - 0.014, cowl['from'] - 0.04), (wide - 0.034, cowl['from'] - 0.012)]))
    add('Rocket', 'dark', turned([(wide - 0.018, cowl['to'] - 0.008), (wide + 0.004, cowl['to'] - 0.008), (wide + 0.004, cowl['to'] + 0.01), (wide - 0.018, cowl['to'] + 0.01)]))
    for turn in range(4):
        add('Rocket', 'steel', soft(box(0.02, wide - 0.13, 0.05).translate((0, (wide + 0.13) / 2, -0.06)), 0.004).rotate((0, 0, 0), (0, 0, 1), 45 + 90 * turn))
    skirt = ROCKETS['skirt']
    run = [skirt['starts'] + (skirt['ends'] - skirt['starts']) * share for share in (0.0, 0.25, 0.5, 0.75, 1.0)]
    slim = [nozzle(z) + skirt['outside'] * (1 - i / 4) + 0.006 for i, z in enumerate(run)]
    add('RocketSkirt', 'ember', turned([(wide_, z) for wide_, z in zip(slim, run)] + [(wide_ + 0.004, z) for wide_, z in reversed(list(zip(slim, run)))]))
    add('RocketSkirt', 'bell', turned([(wide_ + 0.004, z) for wide_, z in zip(slim, run)] + [(wide_ + 0.011, z) for wide_, z in reversed(list(zip(slim, run)))]))
    for at, spot in ((run[0] - 0.012, slim[0]), (run[1], slim[1]), (run[2], slim[2]), (run[3], slim[3]), (run[4] + 0.012, slim[4])):
        hoop('RocketSkirt', 'steel', at, spot + 0.01, 0.014, 0.01)


def rocket_arm() -> None:
    gx, gy, gz = ROCKETS['gimbal']
    for side in (-1, 1):
        x = side * 0.066
        add('RocketArm', 'paint', soft(bar((x, 0, 0.02), (x + gx, gy, gz + 0.02), 0.028, 0.15, 0.1), 0.008))
        add('RocketArm', 'dark', soft(bar((x + gx * 0.2, gy * 0.2, gz * 0.2), (x + gx * 0.8, gy * 0.8, gz * 0.8), 0.034, 0.06, 0.04), 0.004))
        add('RocketArm', 'steel', ring((x + side * 0.016, 0, 0), (1, 0, 0), 0.07, 0.024))
        add('RocketArm', 'steel', bolts([(side * 0.1, 0, 0)], (side, 0, 0), 0.026))
    add('RocketArm', 'dark', rod((-0.1, 0, 0), (0.1, 0, 0), 0.046))
    add('RocketArm', 'steel', soft(box(0.17, 0.1, 0.05).translate((gx, gy, gz + 0.075)), 0.01))
    add('RocketArm', 'chrome', rod((gx * 0.5, gy * 0.5 + 0.02, gz * 0.4), (gx, gy + 0.02, gz + 0.06), 0.02))
    add('RocketArm', 'steel', rod((0, 0.03, -0.02), (gx * 0.6, gy * 0.6 + 0.02, gz * 0.55), 0.032))
    add('RocketFoot', 'dark', soft(box(0.27, 0.07, 0.34).translate((0, -0.105, 0)), 0.014))
    add('RocketFoot', 'steel', bolts([(x, -0.072, z) for x in (-0.11, 0.11) for z in (-0.14, 0.14)], (0, 1, 0), 0.014))
    for side in (-1, 1):
        add('RocketFoot', 'steel', soft(bar((side * 0.108, -0.08, 0.0), (side * 0.108, 0.03, 0.0), 0.022, 0.2, 0.1), 0.007))


STEPS: Sequence[Callable[[], None]] = (duct, screw, petal, screw_arm, drum, rotor, cone, wing, leg, gauge, arms, rocket, rocket_arm)


def main() -> None:
    for step in STEPS:
        begun = time.time()
        step()
        print(f'{step.__name__}: {time.time() - begun:.1f} s', flush=True)
    export(OUT, {'full': FINE, 'light': ROUGH})
    print(json.dumps(kinds()))


if __name__ == '__main__':
    main()
