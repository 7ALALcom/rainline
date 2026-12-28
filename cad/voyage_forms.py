from __future__ import annotations

from dataclasses import dataclass, field
from math import copysign, cos, sin, tau
from typing import Sequence

Point = tuple[float, float, float]
Section = tuple[float, float, float, float]
UV = tuple[float, float]
Mat = tuple[int, float, float, float]
Path = Sequence[tuple[float, float]]

SILVER: Mat = (0xc4d3db, .64, 0, 0)
WHITE: Mat = (0xecebe4, .27, 0, 0)
BLACK: Mat = (0x181e28, .15, 0, 0)
BLUE: Mat = (0x21445a, .42, 0, 0)
SLATE: Mat = (0x576978, .56, 0, 0)
STEEL: Mat = (0x92a0a6, .79, 0, 0)
BRASS: Mat = (0xe59e4c, .72, 0, 0)
TITANIUM: Mat = (0xe3dfce, .85, 0, 0)
ENAMEL: Mat = (0xf5b132, .23, 0, 0)
AMBER: Mat = (0xff7622, .21, 0, 0)
LIVERY: Mat = (0xffffff, .28, 1, 0)
GLASS: Mat = (0x428097, .87, 0, 0)
IRIDIUM: Mat = (0xc28247, .87, 0, 0)
AZURE: Mat = (0x46deff, .08, 0, 1.4)
WHITE_HOT: Mat = (0xffedb8, .06, 0, 1.35)
CARBON: Mat = (0x232831, .38, 0, 0)
TUNGSTEN: Mat = (0x44505a, .81, 0, 0)
IRON: Mat = (0x625b52, .72, 0, 0)
COPPER: Mat = (0xad5d31, .7, 0, 0)
SHUTTLE: Mat = (0xa5b1bf, .32, 0, 0)
GUARD: Mat = (0xb97821, .5, 0, 0)
BRAKE: Mat = (0xff8f36, .37, 0, .42)
ICE: Mat = (0x57c2f4, .08, 0, .58)
EMBER: Mat = (0xff3204, .1, 0, .85)
SIDES = ((-1, 'R'), (1, 'L'))
RINGS = 48
BORE = 64
AXIS = .73


def shaped(v: float, power: float) -> float:
    return copysign(abs(v) ** power, v)


def axes(way: str, x: float, y: float, z: float) -> Point:
    if way == 'x':
        return z, x, y
    if way == 'y':
        return y, z, x
    return x, y, z


@dataclass
class Solid:
    points: list[Point] = field(default_factory=list)
    faces: list[list[int]] = field(default_factory=list)
    uv: list[UV] = field(default_factory=list)
    finish: list[Mat] = field(default_factory=list)

    def grid(self, mat: Mat, rows: list[list[Point]], closed: bool = True, cap: bool = True, flip: bool = False) -> None:
        w = len(rows[0])
        base = len(self.points)
        for row in rows:
            self.points.extend(row)
            self.finish.extend([mat] * w)
        def face(ids: list[int], uv: list[UV]) -> None:
            self.faces.append(ids[::-1] if flip else ids)
            self.uv.extend(uv[::-1] if flip else uv)
        across = w if closed else w - 1
        for j in range(len(rows) - 1):
            v, t = j / (len(rows) - 1), (j + 1) / (len(rows) - 1)
            for i in range(across):
                a, b = base + w * j + i, base + w * j + (i + 1) % w
                u, s = i / across, (i + 1) / across
                face([a, b, b + w, a + w], [(u, v), (s, v), (s, t), (u, t)])
        if closed and cap:
            uv = [(.5 + .49 * cos(tau * i / w), .5 + .49 * sin(tau * i / w)) for i in range(w)]
            end = base + w * (len(rows) - 1)
            for i in range(1, w - 1):
                face([base, base + i + 1, base + i], [uv[0], uv[i + 1], uv[i]])
                face([end, end + i, end + i + 1], [uv[0], uv[i], uv[i + 1]])

    def shell(self, mat: Mat, ribs: Sequence[Section], x: float = 0, power: float = 1, sides: int = RINGS, way: str = 'z', cap: bool = True) -> None:
        angles = [(shaped(cos(tau * i / sides), power), shaped(sin(tau * i / sides), power)) for i in range(sides)]
        rows = [[axes(way, x + a * rx, y + b * ry, z) for a, b in angles] for z, rx, ry, y in ribs]
        self.grid(mat, rows, cap=cap, flip=ribs[0][0] > ribs[-1][0])

    def turn(self, mat: Mat, x: float, y: float, profile: Path, sides: int = RINGS, way: str = 'z', cap: bool = True) -> None:
        self.shell(mat, [(z, r, r, y) for z, r in profile], x, sides=sides, way=way, cap=cap)

    def collar(self, mat: Mat, x: float, y: float, z: float, radius: float, width: float, wall: float, sides: int = RINGS, way: str = 'z') -> None:
        a, b, r, lip = z - width * .5, z + width * .5, radius - wall, min(width * .2, wall * .22)
        self.turn(mat, x, y, [(a, radius - lip), (a + lip, radius), (b - lip, radius), (b, radius - lip), (b, r), (a, r), (a, radius - lip)], sides, way, False)

    def pod(self, mat: Mat, center: Point, size: Point, power: float = .45, sides: int = 20, tilt: float = 0) -> None:
        x, y, z = center
        rx, ry, rz = size
        ribs = [(-1, .8), (-.95, .97), (-.86, 1), (.86, 1), (.95, .97), (1, .8)]
        start = len(self.points)
        self.shell(mat, [(z + h * rz, r * rx, r * ry, y) for h, r in ribs], x, power, sides)
        if tilt:
            for i in range(start, len(self.points)):
                a, b, c = self.points[i]
                self.points[i] = (a * cos(tilt) - (b - AXIS) * sin(tilt), AXIS + a * sin(tilt) + (b - AXIS) * cos(tilt), c)

    def conduit(self, mat: Mat, offset: float, tilt: float, run: Path, sides: int = 12) -> None:
        start = len(self.points)
        self.turn(mat, 0, AXIS + offset, run, sides)
        for i in range(start, len(self.points)):
            x, y, z = self.points[i]
            self.points[i] = (x * cos(tilt) - (y - AXIS) * sin(tilt), AXIS + x * sin(tilt) + (y - AXIS) * cos(tilt), z)

    def blade(self, mat: Mat, rows: Sequence[tuple[float, float, float, float, float, float]], power: float = .72) -> None:
        sections = []
        for x, y, fore, aft, thick, cant in rows:
            section = []
            for i in range(24):
                angle = i * tau / 24
                u = shaped(sin(angle), power) * .5 + .5
                h = thick * shaped(cos(angle), power) * (.69 + .56 * u)
                section.append((x - sin(cant) * h, y + cos(cant) * h, aft + (fore - aft) * u))
            sections.append(section)
        a, b = rows[0], rows[-1]
        self.grid(mat, sections, flip=(b[0] - a[0]) * cos(a[5]) + (b[1] - a[1]) * sin(a[5]) < 0)


def flight(f: dict[str, Solid]) -> None:
    s = f['Flight'] = Solid()
    s.shell(LIVERY, [(-2.09, .305, .315, .5), (-1.96, .46, .4, .557), (-1.5, .715, .434, .618), (-.94, .873, .45, .635), (-.15, .924, .48, .603), (.81, .894, .398, .547), (1.65, .751, .292, .541), (2.26, .49, .2, .533)], power=.78)
    s.shell(GLASS, [(-.72, .388, .19, 1.045), (-.427, .53, .332, 1.076), (.086, .526, .367, 1.044), (.53, .496, .323, .958), (1.12, .386, .186, .877), (1.545, .22, .094, .784)])
    s.collar(STEEL, 0, .46, -2.029, .351, .133, .048)
    s.collar(BRASS, 0, .46, -2.101, .325, .046, .036)
    for side, suffix in SIDES:
        p = f['Cowling' + suffix] = Solid()
        x = side * .59
        p.shell(SLATE, [(-2.12, .167, .166, .589), (-1.891, .25, .285, .58), (-1.35, .343, .413, .586), (-.505, .397, .43, .565), (.315, .44, .393, .539), (.524, .418, .357, .533)], x, .67, 28)
        p.shell(BLACK, [(.5, .395, .332, .536), (.551, .346, .277, .54)], x, .676, 28)
        p.pod(SILVER, (x, .748, -1.868), (.099, .11, .245))
        p.collar(TITANIUM, x, .589, -2.129, .172, .111, .034, 24)
        p.turn(BLACK, x, .589, [(-2.151, .138), (-2.09, .138)], 24)
        p.collar(AZURE, x, .589, -2.155, .111, .031, .026, 24)
        for n in range(4):
            p.pod(BLACK, (x, 1.0 - n * .008, -.75 - n * .125), (.138, .026, .039), sides=12)


def marine(f: dict[str, Solid]) -> None:
    s = f['Hydrofoil'] = Solid()
    s.shell(WHITE, [(-2.325, .876, .289, .413), (-2.22, .93, .335, .414), (-1.5, .989, .42, .449), (-.61, 1.046, .45, .461), (.62, 1.021, .431, .44), (1.55, .879, .416, .402), (2.4, .489, .34, .364), (2.855, .118, .218, .349)], power=.55)
    s.shell(LIVERY, [(-2.356, .907, .087, .541), (-2.301, .941, .097, .546), (-1.17, 1.038, .078, .557), (.09, 1.071, .072, .548), (1.176, .979, .066, .525), (2.213, .652, .048, .493)], power=.37)
    s.shell(BLACK, [(-1.164, .438, .165, .91), (-.835, .706, .318, .977), (-.56, .76, .32, 1.017), (.21, .764, .279, 1.025), (1.167, .59, .165, .897), (1.54, .346, .092, .823)], power=.7)
    s.shell(GLASS, [(-.953, .489, .235, 1), (-.708, .631, .345, 1), (-.265, .695, .369, 1), (.234, .695, .324, 1), (.666, .681, .226, .983), (1.248, .518, .124, .899)], power=.73)
    for side, suffix in SIDES:
        x = .763 * side
        p = f['Tunnel' + suffix] = Solid()
        p.shell(BLUE, [(-2.374, .161, .193, .402), (-2.242, .233, .224, .421), (-1.798, .299, .28, .492), (-1.22, .29, .266, .545), (-.72, .258, .239, .58)], x, .72, 28)
        p.collar(STEEL, x, .402, -2.421, .171, .148, .047, 28)
        p.turn(BLACK, x, .402, [(-2.408, .133), (-2.272, .133)], 24)
        p.collar(BRASS, x, .402, -2.495, .164, .022, .021, 28)
        p.pod(WHITE, (side * .805, .839, -.978), (.076, .118, .45))
        p.pod(BLACK, (side * .805, .934, -.978), (.067, .049, .305))
        for n in range(5):
            p.pod(SILVER, (side * .805, .982, -1.225 + n * .121), (.062, .019, .035), sides=12)


def submarine(f: dict[str, Solid]) -> None:
    s = f['Nautilus'] = Solid()
    s.shell((0xd09433, .37, 0, 0), [(-2.294, .339, .336, AXIS), (-2.09, .494, .45, AXIS), (-1.83, .658, .591, AXIS), (-1.496, .768, .695, AXIS), (-.91, .86, .76, AXIS), (.12, .888, .792, AXIS), (1.111, .875, .771, AXIS), (1.68, .79, .713, AXIS), (2.114, .629, .588, AXIS), (2.345, .415, .423, AXIS), (2.499, .194, .195, AXIS), (2.542, .05, .05, AXIS)])
    s.shell(BLUE, [(-1.832, .57, .234, .384), (-.95, .801, .347, .286), (.681, .81, .36, .267), (1.602, .694, .272, .267), (2.131, .423, .2, .404)], power=.779)
    s.shell(GLASS, [(1.54, .535, .487, 1.103), (1.803, .621, .519, 1.067), (2.19, .535, .484, .968), (2.433, .362, .297, .877), (2.534, .147, .157, .815)], power=.96)
    for z, rx, ry, mat, w in [(-1.544, .773, .698, BLACK, .027), (-.86, .874, .774, WHITE, .148), (-.712, .88, .779, BLACK, .036), (.928, .89, .795, LIVERY, .115), (1.154, .889, .784, BLACK, .032)]:
        s.shell(mat, [(z - w, rx, ry, AXIS), (z + w, rx, ry, AXIS)], cap=False)
    s.turn(SLATE, 0, AXIS, [(-2.352, .267), (-2.2, .45), (-2.045, .556), (-1.915, .621)])
    s.turn(BLUE, 0, AXIS, [(-2.872, .497), (-2.849, .534), (-2.761, .561), (-2.595, .552), (-2.421, .506), (-2.411, .472), (-2.425, .451), (-2.846, .451), (-2.872, .497)], cap=False)
    s.collar(TITANIUM, 0, AXIS, -2.869, .499, .035, .048)
    s.collar(AZURE, 0, AXIS, -2.841, .453, .041, .029)
    s.collar(ENAMEL, 0, AXIS, -2.652, .56, .079, .032)
    for a in (-1.23, -.734, .734, 1.23):
        s.conduit(TUNGSTEN, .831, a, [(-.985, .051), (1.444, .052)])
        s.conduit(STEEL, .863, a, [(-.911, .034), (1.309, .036)])
        for z in (-.592, .522, 1.091):
            s.conduit(BLACK, .832, a, [(z, .072), (z + .062, .071)])
    for n in range(12):
        a = tau * n / 12
        s.conduit(BRASS, .586, a, [(-2.065, .018), (-2.016, .044), (-1.914, .044)], 6)
        s.conduit(STEEL, .545, a, [(-2.742, .019), (-2.601, .029), (-2.526, .022)], 8)
    for side in (-1, 1):
        s.blade(WHITE, [(0, AXIS + side * .21, -1.482, -2.365, .082, side * 1.571), (0, AXIS + side * .632, -1.747, -2.707, .058, side * 1.571), (0, AXIS + side * .851, -2.34, -2.751, .032, side * 1.571)], .59)
        s.blade(ENAMEL, [(0, AXIS + side * .845, -2.34, -2.751, .036, side * 1.571), (0, AXIS + side * .931, -2.554, -2.74, .029, side * 1.571)])
        s.blade(ENAMEL, [(side * .245, AXIS, -1.47, -2.345, .091, 0), (side * .819, AXIS, -1.968, -2.768, .064, 0), (side * 1.25, AXIS, -2.39, -2.713, .033, 0)])
        s.blade(BLUE, [(side * 1.22, AXIS, -2.356, -2.723, .039, 0), (side * 1.34, AXIS, -2.498, -2.721, .037, 0)])
        for z in (-.308, .267, .816):
            s.turn(STEEL, .909, z, [(side * .784, .165), (side * .933, .153)], 24, 'x')
            s.collar(TITANIUM, .909, z, side * .931, .162, .052, .042, 24, 'x')
            s.turn(GLASS, .909, z, [(side * .919, .127), (side * .954, .109)], 24, 'x')
            s.collar(ICE, .909, z, side * .951, .134, .023, .029, 24, 'x')
        s.pod(BLUE, (side * .388, 1.333, .029), (.079, .112, .633), .692)
        s.pod(STEEL, (side * .389, 1.432, .021), (.062, .049, .532), .717)
        s.pod(BLACK, (side * .389, 1.441, -.458), (.079, .052, .064), .656)
        s.pod(AZURE, (side * .388, 1.429, -.521), (.056, .033, .028), .671)
    prop = f['Impeller'] = Solid()
    prop.turn(BRASS, 0, AXIS, [(-2.967, .022), (-2.932, .087), (-2.853, .122), (-2.669, .147), (-2.21, .206)], 32)
    for k in range(7):
        rows = []
        for r, rake, wide in [(.088, 0, .29), (.207, .07, .28), (.33, .184, .248), (.393, .287, .184), (.416, .344, .083)]:
            row = []
            for i in range(12):
                a = tau * i / 12
                phase = tau * k / 7 + rake + wide * cos(a)
                row.append((r * cos(phase), AXIS + r * sin(phase), -2.697 + .071 * cos(a) + .016 * sin(a)))
            rows.append(row)
        prop.grid(BRASS, rows)
    sail = f['Sail'] = Solid()
    sail.shell(BLUE, [(-.991, .066, .113, 1.42), (-.66, .19, .279, 1.59), (-.24, .218, .309, 1.62), (.15, .206, .307, 1.626), (.319, .143, .29, 1.614), (.397, .043, .235, 1.563)], power=.52, sides=28)
    sail.pod(ENAMEL, (0, 1.844, -.187), (.214, .088, .49))
    sail.pod(BLACK, (0, 1.925, -.139), (.187, .058, .391))
    for k in range(3):
        sail.pod(STEEL, (0, 1.517 + k * .093, -.701), (.139, .021, .072), .49, 12)
    sail.pod(AZURE, (0, 1.824, -.683), (.137, .026, .021))
    for x, z, h in [(-.067, -.27, 2.177), (.081, .049, 2.257)]:
        sail.turn(STEEL, z, x, [(1.909, .045), (h, .036)], 16, 'y')
        sail.pod(BLACK, (x, h, z + .057), (.049, .053, .106), .64)
        sail.pod(WHITE_HOT, (x, h, z + .163), (.032, .032, .013))
    for side, suffix in SIDES:
        p = f['Plane' + suffix] = Solid()
        p.blade(WHITE, [(side * .479, .681, 1.675, -.146, .105, 0), (side * .986, .69, 1.442, -.022, .106, 0), (side * 1.671, .657, .476, .047, .036, 0)])
        p.blade(LIVERY, [(side * 1.462, .667, .781, .031, .064, 0), (side * 1.702, .657, .456, .035, .042, 0)])
        x = 1.153 * side
        p.shell(ENAMEL, [(-.437, .084, .087, .678), (-.13, .162, .157, .68), (.894, .176, .17, .68), (1.299, .104, .102, .682), (1.422, .023, .027, .683)], x, sides=24)
        p.collar(SLATE, x, .68, -.443, .12, .086, .052, 24)
        p.collar(AZURE, x, .68, -.485, .079, .031, .03, 24)


def excavation(f: dict[str, Solid], drill: dict[str, float]) -> None:
    base, tip, axis, radius = (drill[key] for key in ('base', 'tip', 'axis', 'radius'))
    assert AXIS == axis
    s = f['Borer'] = Solid()
    s.turn(SLATE, 0, axis, [(-1.976, .626), (-1.942, .738), (-1.463, .814), (-.848, .838), (.524, .839), (1.172, .925), (base - .13, .935)])
    s.turn(BLACK, 0, axis, [(-2.03, .362), (-1.944, .362)])
    fly = f['Flywheel'] = Solid()
    fly.turn(BLACK, 0, axis, [(-2.314, .541), (-2.293, .687), (-2.17, .741), (-2.002, .697)])
    fly.collar(TUNGSTEN, 0, axis, -2.214, .792, .233, .118)
    fly.collar(BRAKE, 0, axis, -2.327, .617, .067, .077)
    fly.collar(IRON, 0, axis, -2.321, .517, .083, .088)
    fly.collar(COPPER, 0, axis, -2.246, .842, .058, .092)
    fly.turn(TUNGSTEN, 0, axis, [(-2.424, .197), (-2.411, .229), (-2.359, .28), (-2.257, .321)], 12)
    fly.collar(BRAKE, 0, axis, -2.427, .184, .039, .042, 24)
    fly.turn(IRON, 0, axis, [(-2.461, .091), (-2.441, .128), (-2.393, .13)], 8)
    fly.turn(BLACK, 0, axis, [(-2.466, .061), (-2.416, .069)], 6)
    for n in range(3):
        a = tau * n / 3
        fly.pod(TITANIUM, (0, axis + .465, -2.373), (.089, .265, .053), .44, 12, a)
        fly.pod(GUARD, (0, axis + .477, -2.421), (.05, .178, .019), .43, 10, a)
        fly.pod(BRAKE, (0, axis + .718, -2.353), (.181, .084, .035), .58, 12, a)
        fly.conduit(BLACK, .667, a, [(-2.452, .061), (-2.431, .073), (-2.37, .073)], 6)
        fly.conduit(STEEL, .667, a, [(-2.465, .039), (-2.431, .047)], 6)
    s.collar(TUNGSTEN, 0, axis, .937, 1.026, .234, .156, BORE)
    s.collar(COPPER, 0, axis, 1.083, 1.08, .127, .18, BORE)
    s.collar(BLACK, 0, axis, 1.209, 1.124, .168, .212, BORE)
    s.collar(GUARD, 0, axis, 1.282, 1.141, .069, .128, BORE)
    s.collar(STEEL, 0, axis, base - .091, 1.163, .125, .214, BORE)
    s.turn(BLACK, 0, axis, [(base - .221, .95), (base + .044, .952)])
    s.collar(BRAKE, 0, axis, base - .025, 1.071, .041, .157, BORE)
    for n in range(16):
        a = tau * n / 16
        fly.pod(COPPER if n % 2 == 0 else IRON, (0, axis + .767, -2.17), (.102, .075, .166), .49, 12, a)
        fly.pod(SLATE, (0, axis + .347, -2.337), (.038, .116, .04), .6, 8, a)
        s.pod(AMBER if n % 2 else BLACK, (0, axis + 1.123, 1.187), (.161, .022, .062), .31, 8, a)
    s.shell(GLASS, [(-1.566, .199, .115, 1.461), (-1.155, .36, .29, 1.483), (-.694, .39, .313, 1.498), (-.207, .367, .26, 1.492), (.26, .275, .167, 1.465), (.547, .16, .101, 1.464)], power=.697)
    for side, suffix in SIDES:
        p = f['Shield' + suffix] = Solid()
        for tilt in [-.87, 0, .87]:
            a = side * (1.571 + tilt)
            p.pod(BLACK, (0, axis + .803, -.413), (.321, .137, 1.411), .42, 16, a)
            p.pod(CARBON if tilt == 0 else GUARD, (0, axis + .883, -.32), (.302, .153, 1.166), .436, 16, a)
            p.pod(IRON, (0, axis + .827, -1.54), (.276, .156, .298), .476, 16, a)
            p.pod(TUNGSTEN, (0, axis + .89, -1.775), (.248, .094, .144), .51, 16, a)
            p.pod(BLACK, (0, axis + .995, -.401), (.204, .061, .561), .479, 12, a)
            p.pod(LIVERY, (0, axis + 1.018, .483), (.282, .023, .093), .38, 12, a)
            p.pod(CARBON, (0, axis + 1.018, .319), (.281, .024, .038), .38, 12, a)
            for edge in (-1, 1):
                joint = a + edge * .237
                p.conduit(SILVER if tilt == 0 else TUNGSTEN, 1.032, joint, [(-1.222, .022), (.17, .022)], 8)
                p.conduit(TITANIUM, .938, a + edge * .128, [(-1.968, .039), (-1.899, .05), (-1.769, .05)], 6)
                p.conduit(COPPER, .873, a + edge * .376, [(-1.59, .047), (.621, .047)], 10)
                for z in (-1.454, -.816, .356):
                    p.conduit(TUNGSTEN, .873, a + edge * .376, [(z, .064), (z + .088, .064)], 10)
            for n in range(5):
                p.pod(IRON, (0, axis + 1.06, -.917 + n * .24), (.203, .036, .073), .51, 8, a)
                if n < 4:
                    p.pod(EMBER, (0, axis + 1.047, -.798 + n * .24), (.173, .012, .023), .49, 8, a)
    cut = f['Auger'] = Solid()
    cut.turn(TITANIUM, 0, axis, [(base, 1.178), (base + .036, 1.207), (base + .119, 1.207), (base + .162, 1.13), (base + .193, 1.061)], BORE)
    cut.turn(TUNGSTEN, 0, axis, [(base + .155, 1.077), (tip - .238, .095), (tip - .094, .062)], BORE)
    cut.turn(BRASS, 0, axis, [(tip - .258, .106), (tip - .224, .11), (tip - .088, .09), (tip, .007)], 16)
    for n in range(24):
        cut.pod(BLACK, (0, axis + 1.197, base + .086), (.081, .023, .038), .44, 8, tau * n / 24)
    start, end, steps = base + .172, tip - .204, 312
    def flute(t: float, z: float, h: float) -> Point:
        r = (.119 + (radius - .119) * (1 - t)) * h
        angle = t * tau * 5.75
        return (r * cos(angle), axis + r * sin(angle), start + (end - start) * t + z * (1 - .809 * t))
    profile = [(-.164, .748, IRON), (-.071, .962, TITANIUM), (-.047, 1, TITANIUM), (.019, 1, SILVER), (.048, .982, BRASS), (.114, .738, SLATE)]
    for (z, h, mat), (next_z, next_h, _) in zip(profile, profile[1:]):
        cut.grid(mat, [[flute(i / steps, z, h), flute(i / steps, next_z, next_h)] for i in range(steps + 1)], closed=False, flip=True)
    for t in (0, 1):
        cut.grid(BRASS, [[flute(t, z, h), flute(t, z, .7)] for z, h, _ in profile], closed=False, flip=t == 0)


def orbiter(f: dict[str, Solid]) -> None:
    s = f['Orbiter'] = Solid()
    s.shell(SHUTTLE, [(-2.25, .742, .403, .692), (-2.017, 1.013, .513, .763), (-1.539, 1.151, .571, .799), (-.757, 1.165, .573, .823), (.332, 1.095, .58, .87), (1.331, .883, .494, .825), (2.314, .57, .347, .712), (3.207, .242, .218, .649), (3.512, .074, .093, .622)], power=.667)
    s.shell(BLACK, [(-2.274, .741, .094, .399), (-1.829, 1.116, .152, .373), (-.756, 1.192, .151, .383), (.917, 1.049, .138, .45), (2.321, .582, .114, .468), (3.188, .257, .142, .534), (3.481, .147, .113, .587), (3.574, .029, .041, .622)], power=.49)
    s.shell(BLACK, [(-1.391, .216, .18, 1.21), (-.991, .344, .24, 1.269), (-.126, .551, .31, 1.338), (.802, .566, .355, 1.312), (1.38, .486, .264, 1.189), (2.134, .312, .181, .981), (2.519, .269, .106, .867)], power=.64)
    s.shell(IRIDIUM, [(-.667, .344, .197, 1.408), (-.084, .5, .317, 1.373), (.688, .526, .378, 1.346), (1.297, .459, .286, 1.241), (2.033, .264, .192, 1.001), (2.382, .191, .097, .904)], power=.683)
    s.shell(TUNGSTEN, [(-2.371, .248, .237, 1.033), (-2.118, .295, .359, 1.087), (-1.372, .336, .351, 1.109), (-.674, .369, .309, 1.256)], power=.676)
    s.pod(BLACK, (0, 1.434, -1.492), (.164, .078, .61), .381)
    s.pod(LIVERY, (0, 1.456, -1.594), (.119, .07, .453), .412)
    for k in range(6):
        s.pod(CARBON, (0, 1.506, -1.904 + k * .119), (.122, .044, .029), .5, 12)
    s.collar(STEEL, 0, .71, -2.286, .275, .13, .051)
    s.turn(BLACK, 0, .71, [(-2.316, .232), (-2.232, .232)])
    s.collar(ICE, 0, .71, -2.317, .195, .063, .044)
    for side, suffix in SIDES:
        x, y = side * .62, 1.18
        s.shell(SHUTTLE, [(-2.094, .303, .304, y), (-1.946, .352, .351, y), (-1.462, .405, .391, y), (-.83, .391, .317, 1.142), (-.114, .324, .182, 1.127), (.951, .116, .127, 1.078)], x, .84, 32)
        s.collar(STEEL, x, y, -2.075, .344, .139, .082, 32)
        s.collar(COPPER, x, y, -1.966, .375, .082, .036, 32)
        s.collar(BLACK, x, y, -1.724, .398, .097, .036, 32)
        s.collar(CARBON, x, y, -1.156, .391, .136, .071, 32)
        s.shell(TUNGSTEN, [(-1.811, .108, .066, 1.538), (-1.356, .121, .062, 1.546), (-.743, .148, .052, 1.436), (-.141, .128, .067, 1.28)], x, .53, 16)
        for i in range(4):
            s.pod(STEEL, (x, 1.589, -1.674 + .121 * i), (.104, .021, .041), .48, 12)
        a = f['Delta' + suffix] = Solid()
        a.blade(BLACK, [(side * .507, .603, 2.449, -2.091, .263, 0), (side * 1.316, .529, 1.174, -2.302, .222, 0), (side * 2.908, .387, -1.017, -2.606, .087, 0)], .528)
        a.blade(SHUTTLE, [(side * .597, .704, 2.122, -2.052, .241, 0), (side * 1.261, .692, 1.051, -2.232, .202, 0), (side * 2.879, .434, -1.136, -2.561, .081, 0)], .481)
        a.blade(LIVERY, [(side * 2.334, .524, -.397, -2.462, .133, 0), (side * 2.702, .468, -.867, -2.537, .123, 0)], .443)
        a.blade(CARBON, [(side * .994, .725, 1.51, -2.22, .211, 0), (side * 1.105, .698, 1.422, -2.254, .22, 0)], .52)
        a.blade(TUNGSTEN, [(side * 1.135, .79, 1.338, -.686, .152, 0), (side * 1.242, .786, 1.266, -.781, .139, 0)], .52)
        a.blade(CARBON, [(side * 1.19, .759, 1.179, .831, .171, 0), (side * 2.343, .526, -.378, -.707, .149, 0)], .481)
        a.blade(BLACK, [(side * 2.211, .567, -.238, -2.415, .125, 0), (side * 2.287, .559, -.347, -2.444, .128, 0)], .46)
        a.blade(TUNGSTEN, [(side * 1.161, .644, -1.065, -2.365, .236, 0), (side * 2.343, .481, -1.501, -2.559, .182, 0)], .42)
        a.blade(BLACK, [(side * 1.471, .702, -1.165, -2.441, .189, 0), (side * 2.261, .497, -1.436, -2.518, .176, 0)], .407)
        a.blade(SLATE, [(side * 1.581, .817, .724, -.139, .086, 0), (side * 1.977, .711, .128, -.629, .084, 0)], .51)
        for k in range(3):
            a.blade(CARBON, [(side * 1.606, .888, .682 - k * .221, .567 - k * .221, .035, 0), (side * 1.946, .781, .198 - k * .221, .102 - k * .221, .033, 0)], .511)
        elevon = f['Elevon' + suffix] = Solid()
        for k in range(4):
            left = 1.527 + k * .174
            right = left + .139
            def hinge(at: float, rise: float, width: float) -> tuple[float, float, float, float, float, float]:
                d = at - 1.527
                return (side * at, .86 + rise - .243 * d, -1.318 - .304 * d, -2.453 - .092 * d, width, 0)
            elevon.blade(STEEL if k % 2 == 0 else SHUTTLE, [hinge(left, 0, .074), hinge(right, 0, .074)], .408)
            elevon.blade(CARBON, [hinge(left + .057, .063, .021), hinge(left + .086, .063, .021)], .443)
        a.pod(BLACK, (side * 1.391, .639, -1.504), (.203, .193, 1.063), .71)
        a.collar(TITANIUM, side * 1.391, .639, -2.577, .172, .097, .047, 24)
        a.collar(ICE, side * 1.391, .639, -2.589, .117, .062, .088, 24)
        fin = f['Rudder' + suffix] = Solid()
        fin.blade(SHUTTLE, [(side * 2.761, .409, -.912, -2.586, .112, side * .947), (side * 3.139, 1.036, -1.891, -2.622, .061, side * .947), (side * 3.246, 1.272, -2.319, -2.65, .039, side * .947)], .61)
        fin.blade(BLACK, [(side * 3.129, 1.024, -1.863, -2.636, .071, side * .947), (side * 3.278, 1.32, -2.387, -2.666, .048, side * .947)])
        fin.blade(TUNGSTEN, [(side * 2.873, .603, -1.269, -2.598, .139, side * .947), (side * 2.938, .711, -1.463, -2.61, .129, side * .947)])
        fin.pod(ICE, (side * 3.254, 1.31, -2.553), (.047, .038, .127), .685, 12)


def design(drill: dict[str, float]) -> dict[str, Solid]:
    forms: dict[str, Solid] = {}
    flight(forms)
    marine(forms)
    submarine(forms)
    excavation(forms, drill)
    orbiter(forms)
    return forms
