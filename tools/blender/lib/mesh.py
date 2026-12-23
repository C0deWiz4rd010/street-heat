"""Deterministic mesh building in game coordinates (x across, y up, z forward, metres). Pure Python: no Blender
modifiers, so the same recipe gives the same triangles and normals on every run."""
import math

# Faces of one part meeting at less than this angle share a smooth normal (area weighted: flat panels stay flat,
# chamfers roll off and catch the light).
SMOOTH_COS = math.cos(math.radians(46))


def add(a, b):
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def mul(a, s):
    return (a[0] * s, a[1] * s, a[2] * s)


def dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def length(a):
    return math.sqrt(dot(a, a))


def norm(a):
    n = length(a)
    return mul(a, 1 / n) if n > 1e-12 else (0.0, 1.0, 0.0)


def lerp(a, b, t):
    return add(a, mul(sub(b, a), t))


class Mesh:
    """Triangles with a part name. `extra` marks add-ons (mirrors, ...) that do not count for the car's size,
    `shade` darkens the baked ambient occlusion of a face (slots, inner faces)."""

    def __init__(self):
        self.tris = []

    def tri(self, part, a, b, c, extra=False, shade=1.0):
        if length(cross(sub(b, a), sub(c, a))) < 2e-6:
            return
        self.tris.append((part, (a, b, c), extra, shade))

    def face(self, part, points, out=None, extra=False, shade=1.0):
        """A convex polygon; with `out` it is wound so its normal points that way."""
        if out is not None:
            n = (0.0, 0.0, 0.0)
            for i, p in enumerate(points):
                n = add(n, cross(p, points[(i + 1) % len(points)]))
            if dot(n, out) < 0:
                points = points[::-1]
        for i in range(1, len(points) - 1):
            self.tri(part, points[0], points[i], points[i + 1], extra, shade)

    def merge(self, other):
        self.tris.extend(other.tris)

    def volume(self):
        return sum(dot(p[0], cross(p[1], p[2])) for _, p, _, _ in self.tris) / 6

    def solid(self):
        """Turns a closed shape outward (positive volume); returns self."""
        if self.volume() < 0:
            self.tris = [(part, (p[0], p[2], p[1]), extra, shade) for part, p, extra, shade in self.tris]
        return self

    def turned(self):
        """Half a turn about the y axis (a left-hand wheel: the outer face toward -x)."""
        out = Mesh()
        out.tris = [(part, tuple((-q[0], q[1], -q[2]) for q in p), extra, shade) for part, p, extra, shade in self.tris]
        return out

    def scaled(self, factor):
        out = Mesh()
        out.tris = [(part, tuple(mul(q, factor) for q in p), extra, shade) for part, p, extra, shade in self.tris]
        return out

    def moved(self, offset):
        out = Mesh()
        out.tris = [(part, tuple(add(q, offset) for q in p), extra, shade) for part, p, extra, shade in self.tris]
        return out

    def corner_normals(self):
        """One normal per triangle corner, weighted towards the biggest faces around it."""
        faces = [cross(sub(p[1], p[0]), sub(p[2], p[0])) for _, p, _, _ in self.tris]
        units = [norm(n) for n in faces]
        at = {}
        for i, (part, points, _, _) in enumerate(self.tris):
            for q in points:
                at.setdefault((part, round(q[0], 4), round(q[1], 4), round(q[2], 4)), []).append(i)
        out = []
        for i, (part, points, _, _) in enumerate(self.tris):
            corners = []
            for q in points:
                total = (0.0, 0.0, 0.0)
                for j in at[(part, round(q[0], 4), round(q[1], 4), round(q[2], 4))]:
                    if dot(units[i], units[j]) > SMOOTH_COS:
                        # By area squared: big panels stay flat like sheet metal, the narrow faces roll off.
                        total = add(total, mul(faces[j], length(faces[j])))
                corners.append(norm(total))
            out.append(corners)
        return out


def loft(rings, part_of, cap_part, closed_ends=True):
    """Connects rings (equal point counts) and caps both ends with fans. part_of(gap, segment) names a face."""
    mesh = Mesh()
    count = len(rings[0])
    for g in range(len(rings) - 1):
        a, b = rings[g], rings[g + 1]
        for i in range(count):
            j = (i + 1) % count
            name, shade = part_of(g, i)
            # Split a bent quad along its shorter diagonal: fewer creases where the body swells. The tolerance
            # keeps flat quads (and so the two sides of a car) on one choice.
            if length(sub(b[j], a[i])) <= length(sub(b[i], a[j])) + 1e-6:
                mesh.tri(name, a[i], a[j], b[j], shade=shade)
                mesh.tri(name, a[i], b[j], b[i], shade=shade)
            else:
                mesh.tri(name, a[i], a[j], b[i], shade=shade)
                mesh.tri(name, a[j], b[j], b[i], shade=shade)
    if closed_ends:
        for ring, flip in ((rings[0], True), (rings[-1], False)):
            centre = mul((sum(p[0] for p in ring), sum(p[1] for p in ring), sum(p[2] for p in ring)), 1 / count)
            for i in range(count):
                j = (i + 1) % count
                if flip:
                    mesh.tri(cap_part, centre, ring[j], ring[i])
                else:
                    mesh.tri(cap_part, centre, ring[i], ring[j])
    return mesh.solid()


def hexa(part, bottom, top, extra=False, shade=1.0, skip=()):
    """A six-sided block from 4 bottom and 4 matching top points (both in the same turning order)."""
    mesh = Mesh()
    quads = [("bottom", bottom[::-1]), ("top", top)]
    for i in range(4):
        j = (i + 1) % 4
        quads.append(("side%d" % i, [bottom[i], bottom[j], top[j], top[i]]))
    for _, quad in quads:
        mesh.face(part, list(quad), extra=extra, shade=shade)
    mesh.solid()
    if skip:
        keep = Mesh()
        centre = mul(tuple(sum(p[k] for p in bottom + top) for k in range(3)), 1 / 8)
        directions = {"bottom": (0, -1, 0), "top": (0, 1, 0), "back": (0, 0, -1), "front": (0, 0, 1), "left": (-1, 0, 0), "right": (1, 0, 0)}
        for tri in mesh.tris:
            a, b, c = tri[1]
            n = norm(cross(sub(b, a), sub(c, a)))
            if not any(dot(n, directions[s]) > 0.9 and dot(sub(a, centre), directions[s]) > 0 for s in skip):
                keep.tris.append(tri)
        return keep
    return mesh


def box(part, centre, size, extra=False, shade=1.0, skip=()):
    cx, cy, cz = centre
    hx, hy, hz = size[0] / 2, size[1] / 2, size[2] / 2
    ring = [(-hx, -hz), (hx, -hz), (hx, hz), (-hx, hz)]
    return hexa(part, [(cx + x, cy - hy, cz + z) for x, z in ring], [(cx + x, cy + hy, cz + z) for x, z in ring], extra, shade, skip)


def chamfer_box(part, centre, size, c, extra=False, shade=1.0):
    """A box with all 12 edges bevelled by `c` (26 faces, 44 triangles)."""
    half = [s / 2 for s in size]
    mesh = Mesh()

    def p(signs, axis):
        # The corner of the face normal to `axis` near the box corner `signs`.
        return tuple(centre[k] + signs[k] * (half[k] if k == axis else half[k] - c) for k in range(3))

    for axis in range(3):
        u, v = (axis + 1) % 3, (axis + 2) % 3
        for side in (-1, 1):
            quad = []
            for su, sv in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                signs = [0, 0, 0]
                signs[axis], signs[u], signs[v] = side, su, sv
                quad.append(p(signs, axis))
            out = [0, 0, 0]
            out[axis] = side
            mesh.face(part, quad, out=tuple(out), extra=extra, shade=shade)
    for axis in range(3):  # edges running along `axis`
        u, v = (axis + 1) % 3, (axis + 2) % 3
        for su in (-1, 1):
            for sv in (-1, 1):
                a, b = [0, 0, 0], [0, 0, 0]
                a[axis], a[u], a[v] = -1, su, sv
                b[axis], b[u], b[v] = 1, su, sv
                out = [0, 0, 0]
                out[u], out[v] = su, sv
                mesh.face(part, [p(a, u), p(b, u), p(b, v), p(a, v)], out=tuple(out), extra=extra, shade=shade)
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                s = (sx, sy, sz)
                mesh.face(part, [p(s, 0), p(s, 1), p(s, 2)], out=s, extra=extra, shade=shade)
    return mesh


def revolve(part, profile, segments, centre=(0, 0, 0), axis="x", shade=None, phase=0.0):
    """Turns a profile [(along axis, radius), ...] around `axis`. Faces look to the left of the profile's
    direction (walk from -axis to +axis along the outside). shade(profile_segment, around) darkens faces."""
    mesh = Mesh()

    def point(along, radius, k):
        angle = 2 * math.pi * (k + phase) / segments
        c, s = math.cos(angle) * radius, math.sin(angle) * radius
        local = (along, c, s) if axis == "x" else (s, c, along)
        return add(centre, local)

    for i in range(len(profile) - 1):
        (a0, r0), (a1, r1) = profile[i], profile[i + 1]
        for k in range(segments):
            quad = [point(a0, r0, k), point(a1, r1, k), point(a1, r1, k + 1), point(a0, r0, k + 1)]
            factor = shade(i, k) if shade else 1.0
            if axis == "x":
                quad = quad[::-1]
            mesh.face(part, quad, shade=factor)
    return mesh
