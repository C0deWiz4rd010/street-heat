"""Builds one car body from a recipe: lofted lower body with wheel arches, greenhouse with inset glass, roof
panel, bumpers, flares and mirrors; plus the light nodes and anchors that sit on the same surfaces.

A recipe gives `stations` [(z / L, half width / (W/2), bottom, shoulder, deck)] from rear to front (heights in
metres relative to the car's middle) and a few switches; see coupe.py."""
import math

from mesh import Mesh, add, box, chamfer_box, hexa, loft, lerp, mul, norm, revolve, sub, cross

END = 0.02          # the lower body ends this far beyond L/2
ARCH_GAP = 0.045    # wheel arch radius beyond the tyre
WELL_DEPTH = 0.2    # half a tyre plus play, inward from the wheel centre


class Body:
    """The lofted surface of one shape, sampled by everything that has to sit on it."""

    def __init__(self, shape, recipe, detail):
        self.shape = shape
        self.recipe = recipe
        self.L, self.W, self.H = shape["length"], shape["width"], shape["height"]
        self.detail = detail
        # The player car gets the full cross section and closed add-ons; NPC bodies keep to their budget.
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
        self.arch_r = wheels[0]["radius"] + ARCH_GAP
        self.wheel_y = wheels[0]["y"]
        self.wheel_z = sorted({w["z"] for w in wheels})
        self.well_x = abs(wheels[0]["x"]) - WELL_DEPTH
        self.end_front = self.controls[-1][0]
        self.end_rear = self.controls[0][0]
        cabin = shape["cabin"]
        slope = cabin["rake"] * L
        self.cab_z0 = cabin["from"] * L
        self.cab_z1 = cabin["to"] * L
        self.top_z0 = self.cab_z0 + 0.8 * slope
        self.top_z1 = self.cab_z1 - slope
        self.cab_base = self.H / 2 - 0.03
        self.cab_top = self.H / 2 + cabin["height"]
        self.cab_hb = W * recipe.get("cabinBase", 0.44)
        self.cab_ht = W * recipe.get("cabinTop", 0.37)

    # --- surface ---------------------------------------------------------------------------------------
    def arch_y(self, z):
        for wz in self.wheel_z:
            d = abs(z - wz)
            if d <= self.arch_r + 1e-6:
                return self.wheel_y + math.sqrt(max(0.0, self.arch_r ** 2 - d * d))
        return None

    def section(self, z):
        """(half width, bottom, shoulder, deck, arch height or None) at z, linear between the controls."""
        c = self.controls
        z = min(max(z, c[0][0]), c[-1][0])
        for a, b in zip(c, c[1:]):
            if z <= b[0]:
                t = (z - a[0]) / (b[0] - a[0])
                xs, yb, ys, yd = (a[k] + (b[k] - a[k]) * t for k in range(1, 5))
                break
        ya = self.arch_y(z)
        if ya is not None and ya <= yb:
            ya = None
        if ya is not None:
            ys = max(ys, ya + 0.075)
            yd = max(yd, ys + 0.03)
        return xs, yb, ys, yd, ya

    def half(self, z):
        """The cross section the mesh is lofted from; NPC bodies leave out the sill chamfer and the crown point."""
        points = self.profile(z)
        return points if self.rich else points[:4] + points[5:8] + points[9:]

    def profile(self, z):
        """The right half of the cross section, from the bottom centre to the top centre."""
        xs, yb, ys, yd, arch = self.section(z)
        ya = yb if arch is None else arch
        xw = min(self.well_x, xs - 0.08)
        ym = max(ya + 0.07, ys - 0.11)
        return [
            (0.0, yb), (xw, yb), (xw, ya), (xs - 0.035, ya), (xs - 0.004, min(ya + 0.055, ym - 0.012)),
            (xs, ym), (xs - 0.035, ys), (xs - 0.11, yd), (xs * 0.45, yd + self.crown), (0.0, yd + self.crown * 1.3),
        ]

    def ring(self, z):
        half = self.half(z)
        right = [(x, y, z) for x, y in half]
        left = [(-x, y, z) for x, y in reversed(half[1:-1])]
        return right + left

    def top_y(self, x, z):
        """Height of the deck (hood, trunk) at (x, z)."""
        top = self.profile(z)[6:]  # shoulder ... centre, x falling
        x = abs(x)
        for (x0, y0), (x1, y1) in zip(top, top[1:]):
            if x >= x1:
                return y0 + (y1 - y0) * min(1.0, max(0.0, (x0 - x) / (x0 - x1)))
        return top[-1][1]

    def side_x(self, z, y):
        """Width of the side wall at height y."""
        wall = self.half(z)[3:7 if self.rich else 6]
        for (x0, y0), (x1, y1) in zip(wall, wall[1:]):
            if y0 <= y <= y1:
                return x0 + (x1 - x0) * ((y - y0) / (y1 - y0) if y1 > y0 else 0)
        return wall[-2][0]

    def station_list(self):
        zs = [c[0] for c in self.controls]
        if self.rich:
            zs += [self.cab_z0 + 0.05, self.cab_z1 - 0.05]
        r = self.arch_r
        angles = (0, 30, 60, 90) if self.rich else (0, 45, 90)
        for wz in self.wheel_z:
            zs = [z for z in zs if abs(z - wz) > r + 0.07]
            for sign in (-1, 1):
                for a in angles:
                    zs.append(wz + sign * r * math.cos(math.radians(a)))
                zs.append(wz + sign * (r + 0.004))
        zs = sorted(zs)
        out = [zs[0]]
        for z in zs[1:]:
            if z - out[-1] > 0.0035:
                out.append(z)
        return out

    def lower(self):
        zs = self.station_list()
        rings = [self.ring(z) for z in zs]
        half_count = len(self.half(zs[0]))
        segments = half_count - 1

        def part_of(gap, i):
            seg = i if i < segments else 2 * segments - 1 - i
            mid = (zs[gap] + zs[gap + 1]) / 2
            if seg <= 2:
                return "dark", 1.0
            # The deck under the greenhouse is the dark cabin floor, so the glass does not show paint.
            if self.rich and seg >= segments - 2 and self.cab_z0 + 0.049 < mid < self.cab_z1 - 0.049:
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

    def greenhouse(self):
        """Painted pillars and frames around recessed glass."""
        mesh = Mesh()
        pillar, sill, header = 0.065, 0.07, 0.05
        for side, face in self.cabin_faces().items():
            n = self.face_normal(face)
            width = math.dist(lerp(face[0], face[3], 0.5), lerp(face[1], face[2], 0.5))
            height = math.dist(lerp(face[0], face[1], 0.5), lerp(face[3], face[2], 0.5))
            edge = pillar / width
            panes = [(edge, 1 - edge)]
            if side in ("right", "left") and self.recipe.get("bPillar"):
                at = self.recipe["bPillar"] if side == "right" else 1 - self.recipe["bPillar"]
                gap = 0.04 / width
                panes = [(edge, at - gap), (at + gap, 1 - edge)]
            us = [0.0] + [u for pane in panes for u in pane] + [1.0]
            vs = [0.0, sill / height, 1 - header / height, 1.0]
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
            octagon(self.cab_ht + 0.008, self.top_z0 - 0.012, self.top_z1 + 0.012, y1 + 0.028, 0.06),
            octagon(self.cab_ht - 0.075, self.top_z0 + 0.09, self.top_z1 - 0.08, top, 0.06),
        ]
        mesh = Mesh()
        for a, b in zip(rings, rings[1:]):
            for i in range(8):
                j = (i + 1) % 8
                out = (a[i][0] + a[j][0], 0.3, a[i][2] + a[j][2] - self.top_z0 - self.top_z1)
                mesh.face("trim", [a[i], a[j], b[j], b[i]], out=out)
        mesh.face("trim", rings[-1], out=(0, 1, 0))
        return mesh

    # --- add-ons ---------------------------------------------------------------------------------------
    def bumpers(self):
        mesh = Mesh()
        for end, sign in ((self.end_front, 1), (self.end_rear, -1)):
            _, yb, _, _, _ = self.section(end - sign * 0.01)
            width = self.W * 0.95
            zc = end + sign * 0.02
            y = yb + 0.085
            if self.rich:
                mesh.merge(chamfer_box("dark", (0, y, zc), (width, 0.13, 0.1), 0.032))
                for side in (-1, 1):
                    # Wrapped bumper ends.
                    mesh.merge(chamfer_box("dark", (side * (width / 2 - 0.05), y, zc - sign * 0.13), (0.11, 0.12, 0.24), 0.028))
            else:
                # A bar with a bevelled top edge.
                x, za, zb = width / 2, zc - 0.05, zc + 0.05
                bottom = [(-x, y - 0.065, za), (x, y - 0.065, za), (x, y - 0.065, zb), (-x, y - 0.065, zb)]
                top = [(-x + 0.04, y + 0.065, za + 0.02), (x - 0.04, y + 0.065, za + 0.02), (x - 0.04, y + 0.065, zb - 0.02), (-x + 0.04, y + 0.065, zb - 0.02)]
                mesh.merge(hexa("dark", bottom, top, skip=("bottom",)))
        return mesh

    def flares(self, part):
        """Wheel arch lips; on NPC bodies only the two faces that are seen."""
        mesh = Mesh()
        angles = range(0, 181, 30 if self.rich else 45)
        r = self.arch_r
        for wheel in self.shape["wheels"]:
            side = 1 if wheel["x"] > 0 else -1
            rows = []
            path = [0] + list(angles) + [180]
            for index, angle in enumerate(path):
                c, s = math.cos(math.radians(angle)), math.sin(math.radians(angle))
                z = wheel["z"] + c * r
                xs, yb, _, _, _ = self.section(z)
                drop = (self.wheel_y - (yb + 0.02)) if index in (0, len(path) - 1) else 0

                def at(x, radius):
                    return (side * x, wheel["y"] + s * radius - drop, wheel["z"] + c * radius)

                outer = min(self.W / 2 + 0.042, xs + 0.045)
                rows.append([at(xs - 0.03, r - 0.004), at(outer, r - 0.004), at(outer - 0.012, r + 0.042), at(xs - 0.03, r + 0.062)])
            if self.rich:
                mesh.merge(loft(rows, lambda g, i: (part, 1.0), part))
                continue
            for a, b in zip(rows, rows[1:]):
                middle = lerp(a[0], b[0], 0.5)
                mesh.face(part, [a[1], a[2], b[2], b[1]], out=(side, 0, 0))
                top = [a[2], a[3], b[3], b[2]]
                mesh.face(part, top, out=(0, middle[1] - wheel["y"] + 0.02, middle[2] - wheel["z"]))
        return mesh

    def mirrors(self):
        mesh = Mesh()
        z = self.cab_z1 - 0.1
        for side in (-1, 1):
            deck = self.top_y(self.W / 2 - 0.1, z)
            x = side * (self.W / 2 + 0.07)
            if self.rich:
                y = deck + 0.11
                mesh.merge(chamfer_box("paint", (x, y, z), (0.15, 0.1, 0.17), 0.028, extra=True))
                mesh.merge(box("dark", (side * (self.W / 2 - 0.05), deck + 0.04, z + 0.01), (0.14, 0.11, 0.06), extra=True))
            else:
                mesh.merge(box("paint", (x - side * 0.04, deck + 0.045, z), (0.22, 0.1, 0.15), extra=True))
        return mesh

    def ribbon(self, part, points, width, up, offset=0.007, shade=1.0):
        """A thin decal strip along surface points; `up` is the surface normal."""
        mesh = Mesh()
        lifted = [add(p, mul(up, offset)) for p in points]
        for a, b in zip(lifted, lifted[1:]):
            direction = norm(sub(b, a))
            across = mul(norm(cross(up, direction)), width / 2)
            mesh.face(part, [sub(a, across), sub(b, across), add(b, across), add(a, across)], out=up, shade=shade)
        return mesh

    def deck_line(self, part, x0, z0, x1, z1, width, offset=0.008, steps=6, shade=1.0):
        points = []
        for i in range(steps + 1):
            x, z = x0 + (x1 - x0) * i / steps, z0 + (z1 - z0) * i / steps
            points.append((x, self.top_y(x, z), z))
        return self.ribbon(part, points, width, (0, 1, 0), offset, shade)

    def side_line(self, part, side, points, width, offset=0.008):
        """A strip on the side wall through (z, y) points, following every fold of the wall between them."""
        folded = [points[0]]
        for (za, ya), (zb, yb) in zip(points, points[1:]):
            for _, y in self.half(zb)[3:7 if self.rich else 6]:
                if za == zb and min(ya, yb) + 0.01 < y < max(ya, yb) - 0.01:
                    folded.append((zb, y))
            folded.append((zb, yb))
        folded = folded[:1] + [p for a, p in zip(folded, folded[1:]) if p != a]
        path = [(side * self.side_x(z, y), y, z) for z, y in folded]
        return self.ribbon(part, path, width, (side, 0, 0), offset)

    def grille(self, half_width, y0, y1, slats, slat_part="accent"):
        mesh = Mesh()
        z = self.end_front
        mid, h = (y0 + y1) / 2, y1 - y0
        mesh.merge(box("dark", (0, mid, z + 0.004), (half_width * 2, h, 0.025), shade=0.55, skip=("back",)))
        for i in range(slats):
            y = y0 + h * (i + 0.5) / slats
            mesh.merge(box(slat_part, (0, y, z + 0.022), (half_width * 1.85, 0.016, 0.012), skip=("back",)))
        return mesh

    def exhausts(self, xs, y):
        mesh = Mesh()
        z = self.end_rear
        for x in xs:
            mesh.merge(revolve("accent", [(z - 0.1, 0.042), (z - 0.1, 0.062), (z + 0.1, 0.062)], 8 if self.rich else 6, (x, y, 0), axis="z"))
            mesh.merge(revolve("dark", [(z - 0.099, 0.0), (z - 0.099, 0.042)], 8 if self.rich else 6, (x, y, 0), axis="z", shade=lambda i, k: 0.3))
        return mesh

    # --- lights ----------------------------------------------------------------------------------------
    def lamp(self, part, x0, x1, end, height, reach, drop=0.0):
        """A lamp that wraps from the nose (or tail) face onto the deck, so it reads from the camera above."""
        sign = 1 if end > 0 else -1
        xc = (x0 + x1) / 2
        top = self.top_y(xc, end - sign * 0.005) - drop
        if not self.detail:
            # Two quads: the face and the top that the game camera sees.
            lo, hi = min(x0, x1), max(x0, x1)
            z, zb = end + sign * 0.02, end - sign * reach
            yb = self.top_y(xc, zb) - drop * 0.4
            mesh = Mesh()
            mesh.face(part, [(lo, top - height, z), (hi, top - height, z), (hi, top + 0.02, z), (lo, top + 0.02, z)], out=(0, 0, sign))
            mesh.face(part, [(lo, top + 0.02, z), (hi, top + 0.02, z), (hi, yb + 0.02, zb), (lo, yb + 0.02, zb)], out=(0, 1, 0))
            return mesh
        mesh = box(part, (xc, top - height / 2 + 0.008, end + sign * 0.008), (abs(x1 - x0), height, 0.034), skip=("back", "bottom") if sign > 0 else ("front", "bottom"))
        if reach > 0:
            za, zb = end + sign * 0.022, end - sign * reach
            ya = self.top_y(xc, end - sign * 0.005) - drop
            yb = self.top_y(xc, zb) - drop * 0.4
            lo, hi = min(x0, x1), max(x0, x1)
            bottom = [(lo, ya - 0.012, za), (hi, ya - 0.012, za), (hi, yb - 0.02, zb), (lo, yb - 0.02, zb)]
            upper = [(lo, ya + 0.02, za), (hi, ya + 0.02, za), (hi, yb + 0.018, zb + sign * 0.02), (lo, yb + 0.018, zb + sign * 0.02)]
            mesh.merge(hexa(part, bottom, upper, skip=("bottom",)))
        return mesh

    def lights(self, style):
        """Head and tail lamps of one of the four layouts, plus the thin Phase 8 light strips."""
        W, front, rear = self.W, self.end_front, self.end_rear
        mesh = Mesh()
        reach = 0.2 if self.detail else 0.22
        both = (-1, 1)
        if style == "default":
            for s in both:
                mesh.merge(self.lamp("head", s * W * 0.2, s * W * 0.42, front, 0.095, reach * 0.7))
                mesh.merge(self.lamp("tail", s * W * 0.18, s * W * 0.43, rear, 0.105, reach * 0.65, 0.015))
        elif style == "slit":
            for s in both:
                mesh.merge(self.lamp("head", s * W * 0.08, s * W * 0.43, front, 0.05, reach * 0.7))
            mesh.merge(self.lamp("tail", -W * 0.44, W * 0.44, rear, 0.06, reach * 0.6, 0.01))
        elif style == "quad":
            for s in both:
                for k in (0.16, 0.36):
                    mesh.merge(self.lamp("head", s * (W * k - 0.09), s * (W * k + 0.09), front, 0.1, reach * 0.8))
                    mesh.merge(self.lamp("tail", s * (W * k - 0.09), s * (W * k + 0.09), rear, 0.09, reach * 0.6, 0.015))
        elif style == "ledBar":
            mesh.merge(self.lamp("head", -W * 0.4, W * 0.4, front, 0.05, reach * 0.55))
            for s in both:
                mesh.merge(self.lamp("tail", s * W * 0.05, s * W * 0.44, rear, 0.045, reach * 0.55, 0.015))
        else:
            raise ValueError("unknown light style " + style)
        if self.detail:
            _, yb, _, _, _ = self.section(front - 0.01)
            mesh.merge(box("head", (0, yb + 0.175, front + 0.006), (W * 0.62, 0.022, 0.022), skip=("back", "bottom")))
            tail_top = self.top_y(0, rear + 0.005)
            mesh.merge(box("tail", (0, tail_top - 0.14, rear - 0.006), (W * 0.84, 0.024, 0.022), skip=("front", "bottom")))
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
    """The far model: a few cross sections, the cabin as four panes, the roof and two bumper faces."""
    zs = sorted({body.end_rear, body.cab_z0, (body.cab_z0 + body.cab_z1) / 2, body.cab_z1, 0.34 * body.L, body.end_front})
    rings = []
    for z in zs:
        xs, yb, ys, yd, _ = body.section(z)
        half = [(0.0, yb), (xs, yb + 0.07), (xs, ys - 0.01), (xs - 0.12, yd), (0.0, yd + 0.02)]
        rings.append([(x, y, z) for x, y in half] + [(-x, y, z) for x, y in reversed(half[1:-1])])
    mesh = loft(rings, lambda gap, i: ("dark" if i in (0, 7) else "paint", 1.0), "paint")
    for face in body.cabin_faces().values():
        mesh.face("glass", face, out=body.face_normal(face))
    hx, z0, z1 = body.cab_ht, body.top_z0, body.top_z1
    y0, y1 = body.cab_top, body.shape["roofY"] + 0.035
    bottom = [(-hx, y0, z0), (hx, y0, z0), (hx, y0, z1), (-hx, y0, z1)]
    top = [(x * 0.93, y1, z) for x, _, z in bottom]
    mesh.merge(hexa("trim", bottom, top, skip=("bottom",)))
    for end, sign in ((body.end_front, 1), (body.end_rear, -1)):
        xs, yb, _, _, _ = body.section(end - sign * 0.01)
        x, z = body.W * 0.47, end + sign * 0.065
        mesh.face("dark", [(-x, yb, z), (x, yb, z), (x, yb + 0.17, z), (-x, yb + 0.17, z)], out=(0, 0, sign))
        mesh.face("dark", [(-x, yb + 0.17, z), (x, yb + 0.17, z), (x, yb + 0.17, end - sign * 0.01), (-x, yb + 0.17, end - sign * 0.01)], out=(0, 1, 0))
    # The mirrors stick out of the outline: without them a long flank reads as a smooth slab. Only where the
    # recipe asks: the police wedge has no triangles to spare with its wing and door panels.
    z = body.cab_z1 - 0.1
    for side in (-1, 1) if body.recipe.get("lodMirrors") else ():
        deck = body.top_y(body.W / 2 - 0.1, z)
        mesh.merge(box("paint", (side * (body.W / 2 + 0.05), deck + 0.045, z), (0.22, 0.1, 0.15), extra=True, skip=("bottom",)))
    return mesh


def shell(body, flare_part="paint"):
    """What every body shares."""
    if not body.detail:
        return low(body)
    mesh = body.lower()
    mesh.merge(body.greenhouse())
    mesh.merge(body.roof())
    mesh.merge(body.bumpers())
    mesh.merge(body.flares(flare_part))
    mesh.merge(body.mirrors())
    return mesh


def interior(body):
    """Dashboard, two seats, wheel and parcel shelf behind the glass."""
    mesh = Mesh()
    floor = body.H / 2 + 0.015
    z0, z1 = body.cab_z0, body.cab_z1
    mesh.merge(box("dark", (0, floor + 0.05, z1 - 0.17), (body.cab_hb * 1.7, 0.1, 0.2), skip=("bottom",)))
    seat_z = z0 + (z1 - z0) * 0.5
    for side in (-1, 1):
        x = side * body.W * 0.2
        mesh.merge(box("accent", (x, floor + 0.04, seat_z), (0.42, 0.08, 0.36), shade=0.3, skip=("bottom",)))
        back = [(x - 0.2, floor, seat_z - 0.16), (x + 0.2, floor, seat_z - 0.16), (x + 0.2, floor, seat_z - 0.27), (x - 0.2, floor, seat_z - 0.27)]
        head = body.H / 2 + body.shape["cabin"]["height"] * 0.66
        top = [(x - 0.17, head, seat_z - 0.27), (x + 0.17, head, seat_z - 0.27), (x + 0.17, head, seat_z - 0.36), (x - 0.17, head, seat_z - 0.36)]
        mesh.merge(hexa("accent", back, top, shade=0.32, skip=("bottom",)))
    mesh.merge(revolve("dark", [(z1 - 0.34, 0.13), (z1 - 0.34, 0.095)], 10, (-body.W * 0.2, floor + 0.14, 0), axis="z"))
    mesh.merge(revolve("dark", [(z1 - 0.34, 0.095), (z1 - 0.34, 0.13)], 10, (-body.W * 0.2, floor + 0.14, 0), axis="z"))
    return mesh
