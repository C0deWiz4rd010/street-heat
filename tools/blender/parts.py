"""Wheels (axle along x, the same seen from both sides) and police beacons."""
import math

from mesh import Mesh, box, hexa, revolve

RIM_RADIUS = 0.268
RIM_HALF = 0.175


def tire(spec, level):
    r, half = spec["radius"], spec["width"] / 2
    bevel = 0.055 if spec["width"] < 0.4 else 0.08
    if level == "full":
        profile = [(-half, 0.262), (-half, r - bevel), (-half + bevel, r), (half - bevel, r), (half, r - bevel), (half, 0.262)]
        return revolve("tire", profile, 12)
    profile = [(-half, 0.25), (-half, r), (half, r), (half, 0.25)]
    return revolve("tire", profile, 8)


def mirrored(mesh):
    """The same detail on the other face of the wheel."""
    out = Mesh()
    out.tris = list(mesh.tris)
    for part, points, extra, shade in mesh.tris:
        a, b, c = [(-x, y, z) for x, y, z in points]
        out.tris.append((part, (a, c, b), extra, shade))
    return out


def rim(style, level):
    """One face of the rim at +x, then mirrored."""
    face = Mesh()
    r, x = RIM_RADIUS, RIM_HALF
    if level == "lod":
        if style == "neonRing":
            face.merge(revolve("rim", [(x, r), (x, r - 0.07)], 8))
        else:
            face.merge(revolve("rim", [(x - 0.03, r), (x, 0.0)], 8))
        return mirrored(face)
    if style == "disc":
        # Lip, recessed dish with five dark slots, hub cap.
        face.merge(revolve("rim", [(x, r + 0.004), (x - 0.018, r - 0.055)], 10))
        face.merge(revolve("rim", [(x - 0.018, r - 0.055), (x - 0.035, 0.085)], 10, shade=lambda i, k: 0.25 if k % 2 else 1.0))
        face.merge(revolve("rim", [(x - 0.035, 0.085), (x + 0.004, 0.0)], 10))
    elif style == "turbine":
        face.merge(revolve("rim", [(x, r + 0.004), (x - 0.02, r - 0.05)], 12))
        # Swirled blades, each half a step further round at the hub.
        for k in range(8):
            def at(angle, radius, depth):
                return (depth, math.cos(angle) * radius, math.sin(angle) * radius)

            a = 2 * math.pi * k / 8
            step = 2 * math.pi / 8
            blade = [at(a, r - 0.05, x - 0.008), at(a + step * 0.62, r - 0.05, x - 0.032), at(a + step * 1.3, 0.08, x - 0.012), at(a + step * 0.55, 0.08, x + 0.006)]
            face.face("rim", blade, out=(1, 0, 0))
        face.merge(revolve("rim", [(x - 0.055, r - 0.05), (x - 0.055, 0.0)], 8, shade=lambda i, k: 0.22))
        face.merge(revolve("rim", [(x - 0.01, 0.085), (x + 0.012, 0.0)], 8))
    elif style == "fiveSpoke":
        face.merge(revolve("rim", [(x, r + 0.004), (x - 0.02, r - 0.048)], 12))
        for k in range(5):
            a = 2 * math.pi * k / 5
            c, s = math.cos(a), math.sin(a)

            def at(along, across, depth):
                return (depth, c * along - s * across, s * along + c * across)

            front = [at(0.06, -0.048, x - 0.006), at(r - 0.045, -0.03, x - 0.016), at(r - 0.045, 0.03, x - 0.016), at(0.06, 0.048, x - 0.006)]
            face.face("rim", front, out=(1, 0, 0))
            # One flank in shadow gives the spoke its depth.
            flank = [front[2], front[3], (x - 0.05, front[3][1], front[3][2]), (x - 0.05, front[2][1], front[2][2])]
            face.face("rim", flank, out=(0.0, -s, c), shade=0.5)
        face.merge(revolve("rim", [(x - 0.012, 0.08), (x + 0.012, 0.0)], 8))
        # The brake disc behind the open spokes.
        face.merge(revolve("rim", [(x - 0.09, r - 0.055), (x - 0.075, 0.0)], 10, shade=lambda i, k: 0.34))
    elif style == "neonRing":
        face.merge(revolve("rim", [(x, r + 0.004), (x, r - 0.05), (x - 0.04, r - 0.068)], 12))
        for k in range(3):
            a = 2 * math.pi * k / 3
            c, s = math.cos(a), math.sin(a)
            face.face("rim", [(x - 0.035, c * 0.05 + s * 0.018, s * 0.05 - c * 0.018), (x - 0.035, c * 0.21 + s * 0.012, s * 0.21 - c * 0.012),
                              (x - 0.035, c * 0.21 - s * 0.012, s * 0.21 + c * 0.012), (x - 0.035, c * 0.05 - s * 0.018, s * 0.05 + c * 0.018)], out=(1, 0, 0))
        face.merge(revolve("rim", [(x - 0.035, 0.065), (x - 0.005, 0.0)], 8))
    else:
        raise ValueError("unknown rim style " + style)
    return mirrored(face)


def beacons(style, body, level):
    """Roof bar or grille strobes, built where they sit on this body."""
    mesh = Mesh()
    W = body.W
    if style == "bar":
        y = body.shape["roofY"] + 0.028
        z = 0.0
        if level == "lod":
            mesh.merge(box("base", (0, y + 0.05, z), (W * 0.74, 0.1, 0.42), skip=("bottom",)))
            for part, side in (("blue", -1), ("red", 1)):
                mesh.merge(box(part, (side * W * 0.19, y + 0.14, z), (W * 0.33, 0.09, 0.36), skip=("bottom",)))
            return mesh
        mesh.merge(box("base", (0, y + 0.035, z), (W * 0.76, 0.07, 0.4), skip=("bottom",)))
        mesh.merge(box("base", (0, y + 0.13, z), (0.1, 0.12, 0.32), skip=("bottom",)))
        for part, side in (("blue", -1), ("red", 1)):
            x0, x1 = sorted((side * 0.05, side * W * 0.37))
            low, high = y + 0.07, y + 0.2
            bottom = [(x0, low, z - 0.18), (x1, low, z - 0.18), (x1, low, z + 0.18), (x0, low, z + 0.18)]
            inset = 0.05
            top = [(x0 + inset * (side < 0), high, z - 0.13), (x1 - inset * (side > 0), high, z - 0.13),
                   (x1 - inset * (side > 0), high, z + 0.13), (x0 + inset * (side < 0), high, z + 0.13)]
            mesh.merge(hexa(part, bottom, top, skip=("bottom",)))
    elif style == "grille":
        # Strobes on the nose lid (seen from above) and on the outside of the rear window.
        face = body.cabin_faces()["rear"]
        normal = body.face_normal(face)
        z = body.end_front - 0.36
        for part, side in (("blue", -1), ("red", 1)):
            x = side * W * 0.2
            mesh.merge(box(part, (x, body.top_y(x, z) + 0.025, z), (0.3, 0.05, 0.12), skip=("bottom",)))
            u = 0.5 - side * 0.24
            points = [body.on_face(face, u - 0.14, 0.2), body.on_face(face, u + 0.14, 0.2), body.on_face(face, u + 0.14, 0.45), body.on_face(face, u - 0.14, 0.45)]
            lifted = [tuple(p[k] + normal[k] * 0.02 for k in range(3)) for p in points]
            mesh.face(part, lifted, out=normal)
            for i in range(4):
                j = (i + 1) % 4
                outward = tuple(points[i][k] + points[j][k] - sum(p[k] for p in points) / 2 for k in range(3))
                mesh.face(part, [points[i], points[j], lifted[j], lifted[i]], out=outward)
    else:
        raise ValueError("no beacon model for style " + style)
    return mesh
