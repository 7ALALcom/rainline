from __future__ import annotations

import json
import math
import sys
import time
from collections.abc import Callable, Sequence
from pathlib import Path

import numpy as np
from voyage_shapes import FINE, PLAN, ROUGH, add, bar, bolts, box, export, fluted, kinds, ring, rod, soft, turned

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/voyage-kit')
ROCKETS = PLAN["rockets"]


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


STEPS: Sequence[Callable[[], None]] = (rocket, rocket_arm)


def main() -> None:
    for step in STEPS:
        begun = time.time()
        step()
        print(f'{step.__name__}: {time.time() - begun:.1f} s', flush=True)
    export(OUT, {'full': FINE, 'light': ROUGH})
    print(json.dumps(kinds()))


if __name__ == '__main__':
    main()
