"""The body of one shape from a recipe: lofted lower body with wheel arches and fender flares, greenhouse with
inset glass and roof panel, the far model and the anchors. Everything that is shared detail (lamps, bumpers,
seams, ...) lives in kit.py and samples this surface.

A recipe gives `stations` [(z / L, half width / (W/2), bottom, shoulder, deck)] from rear to front (heights in
metres relative to the car's middle) and a few switches; see coupe.py. Switches that shape a silhouette:
  cab, roofSpan   (rear, front) of the greenhouse at its base and at the roof, as fractions of L
  sidePanes       [(u0, u1)] windows of a side, u from front (0) to rear (1); backPanes likewise for the tail
  paneSill, paneHead   painted band under and over the glass (metres)
  bed             (z0 / L, z1 / L, floor height, half width): the deck drops to an open bed or cockpit
  noArch, noRise  no wheel pockets / no shoulder swelling (open wheels)
  archStep        degrees per arch facet (bigger = angular)
  flush           lamps sit almost flush"""
import math
from collections import namedtuple

from mesh import Mesh, add, hexa, loft, lerp, mul, norm, sub, cross

END = 0.02          # the lower body ends this far beyond L/2
ARCH_GAP = 0.045    # wheel arch radius beyond the tyre
WELL_DEPTH = 0.2    # half a tyre plus play, inward from the wheel centre
SHOULDER_RISE = 0.075  # the shoulder over a wheel lies at least this far above the arch ...
RISE_RUN = 0.42        # ... easing back this far beyond the arch radius
# x = widest point of the side wall, edge = outer edge of the deck.
Section = namedtuple("Section", "x yb ys yd edge arch")


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


class Body:
    """The lofted surface of one shape, sampled by everything that has to sit on it."""

    def __init__(self, shape, recipe, detail):
        self.shape = shape
        self.recipe = recipe
        self.L, self.W, self.H = shape["length"], shape["width"], shape["height"]
        self.detail = detail
        # The player car gets the full cross section and every detail; NPC bodies keep to their budget.
        self.rich = recipe.get("rich", False)
        self.crown = recipe.get("crown", 0.025)
        L, W = self.L, self.W
        self.controls = []
        for fz, wf, yb, ys, yd in recipe["stations"]:
            z = fz * L
            if abs(fz) >= 0.4999:
                z = math.copysign(L / 2 + END, fz)
            self.controls.append((z, wf * W / 2, yb, ys, yd))
        wheels = shape["wheels"]
        self.arch_r = wheels[0]["radius"] + recipe.get("archGap", ARCH_GAP)
        self.wheel_y = wheels[0]["y"]
        self.wheel_z = sorted({w["z"] for w in wheels})
        self.well_x = abs(wheels[0]["x"]) - WELL_DEPTH
        # The fender flares end flush with the tyre's outer face.
        self.tyre_out = abs(wheels[0]["x"]) + shape["tyreWidth"] / 2
        self.end_front = self.controls[-1][0]
        self.end_rear = self.controls[0][0]
        cabin = shape["cabin"]
        slope = cabin["rake"] * L
        base = recipe.get("cab", (cabin["from"], cabin["to"]))
        self.cab_z0, self.cab_z1 = base[0] * L, base[1] * L
        span = recipe.get("roofSpan")
        self.top_z0 = span[0] * L if span else self.cab_z0 + 0.8 * slope
        self.top_z1 = span[1] * L if span else self.cab_z1 - slope
        bed = recipe.get("bed")
        self.bed = (bed[0] * L, bed[1] * L, bed[2], bed[3]) if bed else None
        self.cab_base = self.H / 2 - 0.03
        self.cab_top = self.H / 2 + cabin["height"]
        self.cab_hb = W * recipe.get("cabinBase", 0.44)
        self.cab_ht = W * recipe.get("cabinTop", 0.37)
        self.shoulder = 7 if self.rich else 5  # index of the shoulder point in half()
        self._half = {}

    # --- surface ---------------------------------------------------------------------------------------
    def in_bed(self, z):
        return self.bed is not None and self.bed[0] - 1e-6 <= z <= self.bed[1] + 1e-6

    def arch_y(self, z):
        if self.recipe.get("noArch"):
            return None
        for wz in self.wheel_z:
            d = abs(z - wz)
            if d <= self.arch_r + 1e-6:
                return self.wheel_y + math.sqrt(max(0.0, self.arch_r ** 2 - d * d))
        return None

    def rise_weight(self, z):
        if self.recipe.get("noRise"):
            return 0.0
        d = min(abs(z - wz) for wz in self.wheel_z)
        return 1 - smooth((d - self.arch_r * 0.9) / (RISE_RUN + self.arch_r * 0.1))

    def control(self, z):
        """(half width, bottom, shoulder, deck) at z, linear between the recipe's stations."""
        c = self.controls
        z = min(max(z, c[0][0]), c[-1][0])
        for a, b in zip(c, c[1:]):
            if z <= b[0]:
                t = (z - a[0]) / (b[0] - a[0])
                return tuple(a[k] + (b[k] - a[k]) * t for k in range(1, 5))
        return c[-1][1:]

    def section(self, z):
        x, yb, ys, yd = self.control(z)
        # The shoulder rises smoothly over the arch; the flank itself stays straight (kit.fenders adds the width).
        ys += self.rise_weight(z) * max(0.0, self.wheel_y + self.arch_r + SHOULDER_RISE - ys)
        edge = max(yd, ys + 0.022)
        yd = max(yd, ys - 0.03)
        ya = self.arch_y(z)
        if ya is not None and ya <= yb:
            ya = None
        return Section(x, yb, ys, yd, edge, ya)

    def profile(self, z):
        """The right half of the cross section, from the bottom centre to the top centre."""
        s = self.section(z)
        ya = s.yb if s.arch is None else s.arch
        xw = min(self.well_x, s.x - 0.08)
        ym = max(ya + 0.06, s.ys - 0.11)
        round_y = max(ym + 0.012, s.ys - 0.032)
        inner = s.x - 0.13
        deck = [(inner, s.edge), (inner * 0.5, s.yd + self.crown), (0.0, s.yd + self.crown * 1.3)]
        if self.in_bed(z):
            floor, half = self.bed[2], self.bed[3]
            deck = [(half + 0.015, s.edge), (half, floor), (0.0, floor)]
        return [
            (0.0, s.yb), (xw, s.yb), (xw, ya), (s.x - 0.035, ya), (s.x - 0.004, min(ya + 0.045, ym - 0.012)),
            (s.x, ym), (s.x - 0.014, round_y), (s.x - 0.058, s.ys),
        ] + deck

    def half(self, z):
        """The cross section the mesh is lofted from; NPC bodies leave out three rounding points."""
        points = self._half.get(z)
        if points is None:
            points = self.profile(z)
            if not self.rich:
                # An open bed needs the foot of its wall as well.
                points = [points[i] for i in ((0, 1, 2, 3, 5, 7, 8, 9, 10) if self.bed else (0, 1, 2, 3, 5, 7, 8, 10))]
            self._half[z] = points
        return points

    def ring(self, z):
        half = self.half(z)
        right = [(x, y, z) for x, y in half]
        left = [(-x, y, z) for x, y in reversed(half[1:-1])]
        return right + left

    def top_y(self, x, z):
        """Height of the deck (hood, trunk, fender tops) at (x, z)."""
        top = self.half(z)[self.shoulder:]  # shoulder ... centre, x falling
        x = abs(x)
        for (x0, y0), (x1, y1) in zip(top, top[1:]):
            if x >= x1:
                return y0 + (y1 - y0) * min(1.0, max(0.0, (x0 - x) / (x0 - x1)))
        return top[-1][1]

    def wall(self, z):
        """The side wall from the bottom edge up to the shoulder."""
        return self.half(z)[3:self.shoulder + 1]

    def side_x(self, z, y):
        """Width of the side wall at height y (clamped to its bottom edge and shoulder)."""
        wall = self.wall(z)
        for (x0, y0), (x1, y1) in zip(wall, wall[1:]):
            if y0 <= y <= y1:
                return x0 + (x1 - x0) * ((y - y0) / (y1 - y0) if y1 > y0 else 0)
        return wall[0][0] if y < wall[0][1] else wall[-1][0]

    def station_list(self):
        zs = [c[0] for c in self.controls]
        if self.rich:
            zs += [self.cab_z0 + 0.05, self.cab_z1 - 0.05]
        r = self.arch_r
        step = self.recipe.get("archStep", 18 if self.rich else 22.5)
        if self.bed:
            zs += [self.bed[0] - 0.03, self.bed[0], self.bed[1], self.bed[1] + 0.03]
        angles = [step * i for i in range(int(90 / step) + 1)]
        for wz in [] if self.recipe.get("noArch") else self.wheel_z:
            zs = [z for z in zs if abs(z - wz) > r + 0.07]
            for sign in (-1, 1):
                for a in angles:
                    zs.append(wz + sign * r * math.cos(math.radians(a)))
                zs.append(wz + sign * (r + 0.004))
                zs.append(wz + sign * (r + RISE_RUN * 0.55))
        zs = sorted(z for z in zs if self.end_rear <= z <= self.end_front)
        out = [zs[0]]
        for z in zs[1:]:
            if z - out[-1] > 0.02 or z - out[-1] > 0.0035 and self.arch_y(z) is not None:
                out.append(z)
        out[-1] = self.end_front
        return out

    def lower(self):
        zs = self.station_list()
        rings = [self.ring(z) for z in zs]
        segments = len(self.half(zs[0])) - 1
        deck = self.shoulder + 1  # first segment inside the deck edge

        def part_of(gap, i):
            seg = i if i < segments else 2 * segments - 1 - i
            mid = (zs[gap] + zs[gap + 1]) / 2
            if seg <= 2:
                return "dark", 1.0
            if seg >= deck + 1 and self.in_bed(zs[gap]) and self.in_bed(zs[gap + 1]):
                return "dark", 0.8
            # The deck under the greenhouse is the dark cabin floor, so the glass does not show paint.
            if self.rich and seg >= deck and self.cab_z0 + 0.049 < mid < self.cab_z1 - 0.049:
                return "dark", 0.8
            return "paint", 1.0

        return loft(rings, part_of, "paint")

    # --- greenhouse ------------------------------------------------------------------------------------
    def cabin_faces(self):
        """Corner points (bottom a, bottom b, top b, top a) of windshield, rear window and both sides."""
        y0, y1, hb, ht = self.cab_base, self.cab_top, self.cab_hb, self.cab_ht
        z0, z1, t0, t1 = self.cab_z0, self.cab_z1, self.top_z0, self.top_z1
        front = [(-hb, y0, z1), (hb, y0, z1), (ht, y1, t1), (-ht, y1, t1)]
        rear = [(hb, y0, z0), (-hb, y0, z0), (-ht, y1, t0), (ht, y1, t0)]
        right = [(hb, y0, z1), (hb, y0, z0), (ht, y1, t0), (ht, y1, t1)]
        left = [(-hb, y0, z0), (-hb, y0, z1), (-ht, y1, t1), (-ht, y1, t0)]
        return {"front": front, "rear": rear, "right": right, "left": left}

    @staticmethod
    def on_face(face, u, v):
        return lerp(lerp(face[0], face[1], u), lerp(face[3], face[2], u), v)

    @staticmethod
    def face_normal(face):
        return norm(cross(sub(face[1], face[0]), sub(face[3], face[0])))

    def spans(self, side):
        """(u0, u1) of the windows in one face."""
        face = self.cabin_faces()[side]
        width = math.dist(lerp(face[0], face[3], 0.5), lerp(face[1], face[2], 0.5))
        edge = 0.065 / width
        flank = side in ("right", "left")
        given = self.recipe.get("sidePanes") if flank else self.recipe.get("backPanes") if side == "rear" else None
        if given is not None:
            # u runs from the front on the right side and from the rear on the left one.
            return sorted((1 - b, 1 - a) for a, b in given) if side == "left" else list(given)
        if flank and self.recipe.get("bPillar"):
            at = self.recipe["bPillar"] if side == "right" else 1 - self.recipe["bPillar"]
            gap = 0.04 / width
            return [(edge, at - gap), (at + gap, 1 - edge)]
        return [(edge, 1 - edge)]

    def panes(self):
        """(side, face, u0, u1, v0, v1) of every window."""
        sill, header = self.recipe.get("paneSill", 0.07), self.recipe.get("paneHead", 0.05)
        out = []
        for side, face in self.cabin_faces().items():
            height = math.dist(lerp(face[0], face[1], 0.5), lerp(face[3], face[2], 0.5))
            out += [(side, face, u0, u1, sill / height, 1 - header / height) for u0, u1 in self.spans(side)]
        return out

    def greenhouse(self):
        """Painted pillars and frames around recessed glass."""
        mesh = Mesh()
        panes = self.panes()
        for side, face in self.cabin_faces().items():
            n = self.face_normal(face)
            own = [p for p in panes if p[0] == side]
            if not own:
                mesh.face("paint", face, out=n)
                continue
            us = [0.0] + [u for p in own for u in p[2:4]] + [1.0]
            vs = [0.0, own[0][4], own[0][5], 1.0]
            for i in range(len(us) - 1):
                for j in range(3):
                    quad = [self.on_face(face, us[i], vs[j]), self.on_face(face, us[i + 1], vs[j]),
                            self.on_face(face, us[i + 1], vs[j + 1]), self.on_face(face, us[i], vs[j + 1])]
                    if j == 1 and i % 2 == 1:
                        inner = [add(q, mul(n, -0.022)) for q in quad]
                        mesh.face("glass", inner, out=n)
                        centre = mul(tuple(sum(q[k] for q in inner) for k in range(3)), 0.25)
                        for a in range(4):
                            b = (a + 1) % 4
                            middle = mul(add(quad[a], quad[b]), 0.5)
                            mesh.face("dark", [quad[a], quad[b], inner[b], inner[a]], out=sub(centre, middle))
                    else:
                        mesh.face("paint", quad, out=n)
        return mesh

    def roof(self):
        """The roof panel: trim colour (two-tone paint jobs, the white police roof)."""
        y1 = self.cab_top
        top = self.shape["roofY"] + 0.035

        def octagon(hx, z0, z1, y, c):
            return [(hx - c, y, z0), (hx, y, z0 + c), (hx, y, z1 - c), (hx - c, y, z1),
                    (-hx + c, y, z1), (-hx, y, z1 - c), (-hx, y, z0 + c), (-hx + c, y, z0)]

        rings = [
            octagon(self.cab_ht, self.top_z0, self.top_z1, y1, 0.05),
            octagon(self.cab_ht + 0.008, self.top_z0 - 0.012, self.top_z1 + 0.012, y1 + 0.022, 0.06),
            octagon(self.cab_ht - 0.02, self.top_z0 + 0.022, self.top_z1 - 0.018, top - 0.008, 0.06),
            octagon(self.cab_ht - 0.09, self.top_z0 + 0.1, self.top_z1 - 0.09, top, 0.06),
        ]
        mesh = Mesh()
        for a, b in zip(rings, rings[1:]):
            for i in range(8):
                j = (i + 1) % 8
                out = (a[i][0] + a[j][0], 0.3, a[i][2] + a[j][2] - self.top_z0 - self.top_z1)
                mesh.face("trim", [a[i], a[j], b[j], b[i]], out=out)
        mesh.face("trim", rings[-1], out=(0, 1, 0))
        return mesh

    def anchors(self):
        H, W, front, rear = self.H, self.W, self.end_front, self.end_rear
        roof = self.shape["roofY"] + 0.035
        roof_z = (self.top_z0 + self.top_z1) / 2
        hood_z = (self.cab_z1 + front) / 2
        tail_z = (self.cab_z0 + rear) / 2
        trail_y = self.top_y(W * 0.3, rear + 0.005) - 0.06
        out = {
            "roof": (0, roof, roof_z),
            "hood": (0, self.top_y(0, hood_z), hood_z),
            "tail": (0, self.top_y(0, tail_z), tail_z),
            "frontBumper": (0, -H / 2 + 0.12, front + 0.07),
            "rearBumper": (0, -H / 2 + 0.12, rear - 0.07),
            "sideL": (-W / 2, -H / 2 + 0.1, 0),
            "sideR": (W / 2, -H / 2 + 0.1, 0),
            "lightbar": (0, roof, roof_z),
            "exhaustL": (-W * 0.3, -H / 2 + 0.1, rear - 0.08),
            "exhaustR": (W * 0.3, -H / 2 + 0.1, rear - 0.08),
            "trailL": (-W * 0.3, trail_y, rear),
            "trailR": (W * 0.3, trail_y, rear),
        }
        return {name: [round(v, 4) for v in p] for name, p in out.items()}


def low(body):
    """The far model: a few cross sections with a hint of the fenders, the cabin as four panes, the roof and two
    bumper faces."""
    zs = [body.end_rear, body.cab_z0, body.cab_z1, body.end_front]
    r = body.arch_r
    for wz in body.wheel_z:
        zs += [wz - r - 0.1, wz - r * 0.7, wz + r * 0.7, wz + r + 0.1]
    out = []
    for z in sorted(zs):
        if body.end_rear <= z <= body.end_front and (not out or z - out[-1] > 0.12):
            out.append(z)
    out[-1] = body.end_front
    rings = []
    for z in out:
        s = body.section(z)
        # A box flare over each wheel, a little inside the tyre's face so the wheel stays visible.
        flared = not body.recipe.get("noArch") and any(abs(z - wz) < r for wz in body.wheel_z)
        x = max(s.x, body.tyre_out - 0.05) if flared else s.x
        side = body.wheel_y + 0.26 if flared else s.yb + 0.07
        half = [(0.0, s.yb), (x, side), (x, s.ys - 0.01), (s.x - 0.13, s.edge), (0.0, s.yd + 0.02)]
        rings.append([(px, py, z) for px, py in half] + [(-px, py, z) for px, py in reversed(half[1:-1])])
    mesh = loft(rings, lambda gap, i: ("dark" if i in (0, 7) else "paint", 1.0), "paint")
    for side, face in body.cabin_faces().items():
        n = body.face_normal(face)
        custom = body.recipe.get("sidePanes" if side in ("right", "left") else "backPanes" if side == "rear" else "") is not None
        if not custom:
            mesh.face("glass", face, out=n)
            continue
        mesh.face("paint", face, out=n)
        for _, _, u0, u1, v0, v1 in (p for p in body.panes() if p[0] == side):
            pane = [body.on_face(face, u, v) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))]
            mesh.face("glass", [add(p, mul(n, 0.012)) for p in pane], out=n)
    hx, z0, z1 = body.cab_ht, body.top_z0, body.top_z1
    y0, y1 = body.cab_top, body.shape["roofY"] + 0.035
    bottom = [(-hx, y0, z0), (hx, y0, z0), (hx, y0, z1), (-hx, y0, z1)]
    top = [(x * 0.93, y1, z) for x, _, z in bottom]
    mesh.merge(hexa("trim", bottom, top, skip=("bottom",)))
    for end, sign in ((body.end_front, 1), (body.end_rear, -1)):
        yb = body.section(end - sign * 0.01).yb
        x, z = min(body.W * 0.44, body.section(end - sign * 0.01).x), end + sign * 0.065
        mesh.face("dark", [(-x, yb, z), (x, yb, z), (x, yb + 0.17, z), (-x, yb + 0.17, z)], out=(0, 0, sign))
        mesh.face("dark", [(-x, yb + 0.17, z), (x, yb + 0.17, z), (x, yb + 0.17, end - sign * 0.01), (-x, yb + 0.17, end - sign * 0.01)], out=(0, 1, 0))
    return mesh
