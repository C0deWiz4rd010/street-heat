"""The shared car kit: details every shape is dressed with, each sampling the body's surface.

`cost` sets the triangle budget of a piece: 2 = the player's car (every bevel and edge), 1 = an NPC car seen
close (the shape only). The far model gets none of it (see common.low)."""
import math

from mesh import Mesh, add, box, chamfer_box, hexa, loft, lerp, mul, norm, revolve, sub, cross

from common import low

SEAM = 0.016  # width of a panel gap


def cost_of(body):
    return 2 if body.rich else 1


def ribbon(part, points, width, up, offset=0.007, shade=1.0):
    """A thin strip along surface points; `up` is the surface normal."""
    mesh = Mesh()
    lifted = [add(p, mul(up, offset)) for p in points]
    for a, b in zip(lifted, lifted[1:]):
        across = mul(norm(cross(up, norm(sub(b, a)))), width / 2)
        mesh.face(part, [sub(a, across), sub(b, across), add(b, across), add(a, across)], out=up, shade=shade)
    return mesh


def deck_line(body, part, x0, z0, x1, z1, width=SEAM, offset=0.006, steps=6, shade=1.0):
    points = []
    for i in range(steps + 1):
        x, z = x0 + (x1 - x0) * i / steps, z0 + (z1 - z0) * i / steps
        points.append((x, body.top_y(x, z), z))
    return ribbon(part, points, width, (0, 1, 0), offset, shade)


def side_line(body, part, side, points, width=SEAM, offset=0.006, shade=1.0):
    """A strip on the side wall through (z, y) points, following every fold of the wall between them."""
    folded = [points[0]]
    for (za, ya), (zb, yb) in zip(points, points[1:]):
        if za == zb:
            folded += [(zb, y) for _, y in sorted(body.wall(zb), key=lambda p: p[1], reverse=ya > yb) if min(ya, yb) + 0.01 < y < max(ya, yb) - 0.01]
        folded.append((zb, yb))
    path = [(side * body.side_x(z, y), y, z) for z, y in folded]
    return ribbon(part, path, width, (side, 0, 0), offset, shade)


def side_patch(body, part, side, z0, z1, y0, y1, offset=0.008, columns=3, shade=1.0):
    """A filled field on the side wall that bends with it (door panels, intakes)."""
    mesh = Mesh()
    mid = (z0 + z1) / 2
    ys = [y0] + sorted(y for _, y in body.wall(mid) if y0 + 0.03 < y < y1 - 0.03) + [y1]
    grid = []
    for i in range(columns + 1):
        z = z0 + (z1 - z0) * i / columns
        grid.append([(side * (body.side_x(z, y) + offset), y, z) for y in ys])
    for a, b in zip(grid, grid[1:]):
        for j in range(len(ys) - 1):
            mesh.face(part, [a[j], b[j], b[j + 1], a[j + 1]], out=(side, 0.05, 0), shade=shade)
    return mesh


def door_panels(body, z0, z1, part="accent", levels="full"):
    """Police two-tone: the door skins in another colour, part of the surface with a thin body-colour gap at the
    B-pillar. For the attachments of 8b-2; `levels` "lod" is one flat field per side."""
    mesh = Mesh()
    y0, y1 = -body.H * 0.26, body.H * 0.3
    mid = (z0 + z1) / 2
    for side in (-1, 1):
        if levels == "lod":
            x = side * (body.section(mid).x + 0.012)
            mesh.face(part, [(x, y0, z0), (x, y0, z1), (x, y1, z1), (x, y1, z0)], out=(side, 0, 0))
            continue
        for a, b in ((z0, mid - 0.02), (mid + 0.02, z1)):
            mesh.merge(side_patch(body, part, side, a, b, y0, y1, columns=2 if body.rich else 1))
    return mesh


# --- wheel arches ------------------------------------------------------------------------------------------
def fenders(body, part="paint"):
    """A rounded flare around every wheel arch, set onto the straight flank: it reaches out to the tyre's face,
    carries the arch lip and rolls back into the body above it."""
    mesh = Mesh()
    cost = cost_of(body)
    r = body.arch_r
    step = body.recipe.get("archStep", 18 if cost == 2 else 22.5)
    angles = [step * i for i in range(int(180 / step) + 1)]
    out = body.tyre_out
    for wheel in body.shape["wheels"]:
        side = 1 if wheel["x"] > 0 else -1
        rows = []
        for index, angle in enumerate([0] + angles + [180]):
            c, s = math.cos(math.radians(angle)), math.sin(math.radians(angle))
            end = index in (0, len(angles) + 1)

            def at(dr, x=None):
                z = wheel["z"] + c * (r + dr)
                skin = body.section(z).x
                width = skin + x[1] if isinstance(x, tuple) else x
                y = wheel["y"] + s * (r + dr)
                # The two ends run down to the bottom of the body; on top the flare never floats over the deck.
                if end:
                    y = body.section(z).yb + 0.02
                elif isinstance(x, tuple):
                    y = min(y, body.top_y(width, z) - 0.006)
                return (side * width, y, z)

            if cost == 2:
                rows.append([at(0.004, ("skin", -0.075)), at(0.0, out - 0.014), at(0.028, out + 0.008), at(0.075, out - 0.035), at(0.135, ("skin", -0.05))])
            else:
                rows.append([at(0.0, ("skin", -0.06)), at(0.004, out + 0.006), at(0.06, out - 0.028), at(0.125, ("skin", -0.05))])
        for g in range(len(rows) - 1):
            a, b = rows[g], rows[g + 1]
            middle = lerp(a[1], b[1], 0.5)
            radial = norm((0, middle[1] - wheel["y"], middle[2] - wheel["z"]))
            last = len(rows[0]) - 2
            for i in range(last + 1):
                inner = i == 0  # the underside, seen from below the lip
                if inner:
                    facing = mul(radial, -1)
                else:
                    facing = (side * (1.0 - 0.6 * (i - 1) / last), radial[1] * (0.3 + 0.7 * (i - 1) / last), radial[2] * (0.3 + 0.7 * (i - 1) / last))
                mesh.face("dark" if inner else part, [a[i], a[i + 1], b[i + 1], b[i]], out=facing, shade=0.5 if inner else 1.0)
        # The flat undersides at both ends.
        for row in (rows[0], rows[-1]):
            mesh.face(part, row, out=(0, -1, 0), shade=0.6)
    return mesh


# --- bumpers -----------------------------------------------------------------------------------------------
def sweep(part, path, section):
    """A bar: the closed `section` [(outward, up)] carried along `path` [(point, outward direction)]."""
    rings = [[(p[0] + out[0] * u, p[1] + v, p[2] + out[1] * u) for u, v in section] for p, out in path]
    return loft(rings, lambda g, i: (part, 1.0), part)


def bumper(body, end, part="dark", height=0.13, depth=0.11, lift=0.085):
    """A bevelled bar that wraps around the corners and follows the body's width."""
    sign = 1 if end > 0 else -1
    cost = cost_of(body)
    h, d = height / 2, depth / 2
    yb = body.section(end - sign * 0.01).yb
    y = yb + lift
    bevel = 0.032
    if cost == 2:
        section = [(-d, -h), (d - bevel, -h), (d, -h + bevel), (d, h - bevel), (d - bevel, h), (-d, h)]
    else:
        section = [(-d, -h), (d, -h + bevel), (d - bevel, h), (-d, h)]

    def width(z):
        return body.section(z).x - 0.012

    back = end - sign * 0.24
    corner = end - sign * 0.07
    zc = end + sign * 0.012
    path = []
    for side in (-1, 1):
        points = [((side * width(back), y, back), (side, 0)), ((side * (width(corner) + 0.004), y, corner), (side, 0)),
                  ((side * (width(end) - 0.1), y, zc), (side * 0.38, sign * 0.92))]
        path += points if side < 0 else points[::-1]
    return sweep(part, path, section)


# --- lamps -------------------------------------------------------------------------------------------------
def lamp(body, part, x0, x1, end, height, reach, drop=0.0):
    """A lamp that follows the body from the nose (or tail) face over its edge onto the deck, in a dark housing
    with a raised frame: it reads recessed up close and from the camera above."""
    sign = 1 if end > 0 else -1
    cost = cost_of(body)
    lo, hi = min(x0, x1), max(x0, x1)
    limit = body.section(end).x - 0.075
    lo, hi = max(lo, -limit), min(hi, limit)
    face_n = (0, 0, sign)
    edge_n = norm((0, 1, sign))

    # Stations of the lofted body under the lamp: the deck bends there.
    folds = [z for z in body.station_list() if 0.03 < sign * (end - z) < reach - 0.02][::-sign]

    def path(x, grow):
        """(point, normal) from the bottom of the lamp over the edge to its end on the deck."""
        top = body.top_y(x, end - sign * 0.004) - drop
        out = [((x, top - height - grow, end), face_n), ((x, top - 0.022, end), face_n), ((x, top - 0.002, end - sign * 0.014), edge_n)]
        last = end - sign * (reach + grow)
        for z in folds + [last]:
            f = abs(end - z) / (reach + grow)
            out.append(((x, body.top_y(x, z) - drop * (1 - f), z), (0, 1, 0)))
        return out

    def surface(mesh, name, columns, grow, offset, shade):
        rows = [[add(p, mul(n, offset)) for p, n in path(x, grow)] for x in columns]
        normals = [n for _, n in path(columns[0], grow)]
        for a, b in zip(rows, rows[1:]):
            for i in range(len(normals) - 1):
                mesh.face(name, [a[i], b[i], b[i + 1], a[i + 1]], out=add(normals[i], normals[i + 1]), shade=shade)

    mesh = Mesh()
    lift = 0.4 if body.recipe.get("flush") else 1.0
    mid = (lo + hi) / 2
    wide = cost == 2 and hi - lo > 0.3
    rim = 0.026
    section = body.section(end - sign * 0.06)
    creases = [0.0] + [s * (section.x - 0.13) * k for s in (-1, 1) for k in (0.5, 1.0)] + [s * (section.x - 0.058) for s in (-1, 1)]

    def columns(a, b):
        return [a] + sorted(x for x in creases if a + 0.02 < x < b - 0.02) + [b]

    surface(mesh, part, columns(lo, hi), 0.0, 0.03 * lift, 1.0)
    surface(mesh, "dark", columns(lo - rim, hi + rim), rim, 0.018 * lift, 0.6)
    if cost == 2:
        for x, out in ((lo - rim / 2, -1), (hi + rim / 2, 1)):
            points = [add(p, mul(n, 0.038 * lift)) for p, n in path(x, rim / 2)]
            normals = [n for _, n in path(x, rim / 2)]
            for i in range(len(points) - 1):
                n = norm(add(normals[i], normals[i + 1]))
                across = (rim / 2, 0, 0)
                mesh.face("dark", [sub(points[i], across), add(points[i], across), add(points[i + 1], across), sub(points[i + 1], across)], out=n)
        # A dark split in the lens.
        points = [add(p, mul(n, 0.034 * lift)) for p, n in path(mid, 0.0)]
        if wide:
            for i in range(len(points) - 1):
                mesh.face("dark", [sub(points[i], (0.007, 0, 0)), add(points[i], (0.007, 0, 0)), add(points[i + 1], (0.007, 0, 0)), sub(points[i + 1], (0.007, 0, 0))],
                          out=(0, 1, sign))
    return mesh


def far_lamp(body, part, x0, x1, end, height, reach, drop=0.0):
    """Two quads: the face and the top that the game camera sees."""
    sign = 1 if end > 0 else -1
    xc = (x0 + x1) / 2
    limit = body.section(end).x - 0.02
    lo, hi = max(min(x0, x1), -limit), min(max(x0, x1), limit)
    top = body.top_y(xc, end - sign * 0.005) - drop
    z, zb = end + sign * 0.02, end - sign * reach
    yb = body.top_y(xc, zb) - drop * 0.4
    mesh = Mesh()
    mesh.face(part, [(lo, top - height, z), (hi, top - height, z), (hi, top + 0.02, z), (lo, top + 0.02, z)], out=(0, 0, sign))
    mesh.face(part, [(lo, top + 0.02, z), (hi, top + 0.02, z), (hi, yb + 0.024, zb), (lo, yb + 0.024, zb)], out=(0, 1, 0))
    return mesh


def lights(body, style):
    """Head and tail lamps of one of the four layouts, plus the thin Phase 8 light strips."""
    W, front, rear = body.W, body.end_front, body.end_rear
    mesh = Mesh()
    make = lamp if body.detail else far_lamp
    reach = 0.19 if body.detail else 0.22
    both = (-1, 1)

    def head(x0, x1, height, scale=1.0):
        mesh.merge(make(body, "head", x0, x1, front, height, reach * scale))

    def tail(x0, x1, height, scale=1.0, drop=0.004):
        mesh.merge(make(body, "tail", x0, x1, rear, height, reach * scale, drop))

    if style == "default":
        for s in both:
            head(s * W * 0.2, s * W * 0.41, 0.095, 0.9)
            tail(s * W * 0.17, s * W * 0.41, 0.1, 0.8)
    elif style == "slit":
        for s in both:
            head(s * W * 0.07, s * W * 0.41, 0.045, 0.5)
        tail(-W * 0.41, W * 0.41, 0.055, 0.45)
    elif style == "quad":
        for s in both:
            for k in (0.155, 0.34):
                head(s * (W * k - 0.065), s * (W * k + 0.065), 0.09, 0.9)
                tail(s * (W * k - 0.065), s * (W * k + 0.065), 0.085, 0.75)
    elif style == "ledBar":
        head(-W * 0.39, W * 0.39, 0.042, 0.65)
        for s in both:
            tail(s * W * 0.06, s * W * 0.41, 0.042, 0.65)
    else:
        raise ValueError("unknown light style " + style)
    if body.detail:
        yb = body.section(front - 0.01).yb
        mesh.merge(box("head", (0, yb + 0.175, front + 0.006), (W * 0.56, 0.018, 0.018), skip=("back", "bottom")))
        tail_top = body.top_y(0, rear + 0.005)
        mesh.merge(box("tail", (0, tail_top - 0.14, rear - 0.006), (W * 0.74, 0.022, 0.018), skip=("front", "bottom")))
    return mesh


# --- nose and tail -----------------------------------------------------------------------------------------
def grille(body, half_width, y0, y1, slats, slat_part="accent"):
    """A dark field with slats in a bevelled frame."""
    mesh = Mesh()
    z = body.end_front
    mid, h = (y0 + y1) / 2, y1 - y0
    mesh.merge(box("dark", (0, mid, z + 0.004), (half_width * 2, h, 0.012), shade=0.4, skip=("back",)))
    for i in range(slats):
        y = y0 + h * (i + 0.5) / slats
        mesh.merge(box(slat_part, (0, y, z + 0.014), (half_width * 1.86, 0.014, 0.01), skip=("back",)))
    frame = [(-half_width, y0), (half_width, y0), (half_width, y1), (-half_width, y1)]
    for i, (x, y) in enumerate(frame):
        nx, ny = frame[(i + 1) % 4]
        size = (abs(nx - x) + 0.024, abs(ny - y) + 0.024, 0.03)
        if cost_of(body) == 2:
            mesh.merge(box("dark", ((x + nx) / 2, (y + ny) / 2, z + 0.012), size, skip=("back",)))
    return mesh


def plate(body, y, half_width=0.24, height=0.11):
    """Number plate in its dark recess on the tail."""
    z = body.end_rear
    mesh = box("dark", (0, y, z - 0.005), (half_width * 2 + 0.08, height + 0.05, 0.02), shade=0.5, skip=("front",))
    mesh.merge(box("accent", (0, y, z - 0.018), (half_width * 2, height - 0.01, 0.012), skip=("front",)))
    if cost_of(body) == 2:
        for k in (-2, -1, 1, 2):
            mesh.merge(box("dark", (k * half_width * 0.36, y, z - 0.027), (half_width * 0.16, height * 0.45, 0.006), skip=("front",)))
    return mesh


def exhausts(body, xs, y):
    mesh = Mesh()
    z = body.end_rear
    sides = 8 if cost_of(body) == 2 else 6
    for x in xs:
        mesh.merge(revolve("accent", [(z - 0.11, 0.04), (z - 0.11, 0.06), (z - 0.095, 0.066), (z + 0.1, 0.066)], sides, (x, y, 0), axis="z"))
        mesh.merge(revolve("dark", [(z - 0.108, 0.0), (z - 0.108, 0.041)], sides, (x, y, 0), axis="z", shade=lambda i, k: 0.3))
    return mesh


def underbody(body):
    """Diffuser fins and the exhaust run, seen from low behind."""
    mesh = Mesh()
    z = body.end_rear
    yb = body.section(z + 0.05).yb
    for x in (-0.3, 0.0, 0.3):
        mesh.merge(box("dark", (x, yb - 0.01, z + 0.14), (0.03, 0.07, 0.24), shade=0.6, skip=("top",)))
    return mesh


# --- flanks ------------------------------------------------------------------------------------------------
def sills(body, y=None):
    """Side skirts between the wheel arches."""
    mesh = Mesh()
    rear, front = body.wheel_z[0] + body.arch_r + 0.05, body.wheel_z[-1] - body.arch_r - 0.05
    mid = (rear + front) / 2
    y = body.section(mid).yb + 0.05 if y is None else y
    for side in (-1, 1):
        x = side * (body.section(mid).x - 0.025)
        if cost_of(body) == 2:
            mesh.merge(chamfer_box("dark", (x, y, mid), (0.085, 0.1, front - rear), 0.028))
        else:
            mesh.merge(box("dark", (x, y, mid), (0.07, 0.09, front - rear), skip=("bottom",)))
    return mesh


def doors(body, za, zb, y0=None, handle=True):
    """Door gaps as thin dark insets, the sill line and the handle."""
    mesh = Mesh()
    y0 = -body.H * 0.3 if y0 is None else y0
    for side in (-1, 1):
        for z in (za, zb):
            mesh.merge(side_line(body, "dark", side, [(z, y0), (z, body.section(z).ys - 0.01)], shade=0.45))
        mesh.merge(side_line(body, "dark", side, [(za, y0), (zb, y0)], shade=0.45))
        if handle:
            z, y = za + 0.17, body.section(za).ys - 0.075
            x = side * body.side_x(z, y)
            mesh.merge(box("dark", (x + side * 0.004, y, z), (0.014, 0.06, 0.19)))
            if cost_of(body) == 2:
                mesh.merge(chamfer_box("accent", (x + side * 0.02, y + 0.004, z), (0.024, 0.028, 0.15), 0.008))
    return mesh


def mirrors(body):
    mesh = Mesh()
    z = body.cab_z1 - 0.1
    for side in (-1, 1):
        deck = body.top_y(body.W / 2 - 0.13, z)
        x = side * (body.W / 2 + 0.07)
        y = deck + 0.11
        if cost_of(body) == 2:
            mesh.merge(chamfer_box("paint", (x, y, z), (0.17, 0.105, 0.13), 0.034, extra=True))
            mesh.merge(box("accent", (x, y, z - 0.068), (0.13, 0.07, 0.008), extra=True, skip=("front",)))
            stalk = side * (body.W / 2 - 0.08)
            bottom = [(stalk - 0.045, deck - 0.03, z - 0.03), (stalk + 0.045, deck - 0.03, z - 0.03), (stalk + 0.045, deck - 0.03, z + 0.04), (stalk - 0.045, deck - 0.03, z + 0.04)]
            top = [(px + side * 0.09, y - 0.035, pz) for px, _, pz in bottom]
            mesh.merge(hexa("dark", bottom, top, extra=True, skip=("bottom",)))
        else:
            mesh.merge(box("paint", (x - side * 0.055, deck + 0.04, z), (0.25, 0.095, 0.13), extra=True))
    return mesh


# --- glasshouse --------------------------------------------------------------------------------------------
def window_seals(body):
    """Rubber seals around every pane, on the painted frame."""
    mesh = Mesh()
    for _, face, u0, u1, v0, v1 in body.panes():
        n = body.face_normal(face)
        corners = [body.on_face(face, u, v) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))]
        for i in range(4):
            mesh.merge(ribbon("dark", [corners[i], corners[(i + 1) % 4]], 0.022, n, 0.004, 0.5))
    return mesh


def gutter(body):
    """The rain gutter along both sides of the roof."""
    mesh = Mesh()
    for side in (-1, 1):
        x = side * (body.cab_ht + 0.012)
        mesh.merge(box("dark", (x, body.cab_top + 0.004, (body.top_z0 + body.top_z1) / 2), (0.024, 0.022, body.top_z1 - body.top_z0), skip=("bottom",)))
    return mesh


def wipers(body):
    mesh = Mesh()
    mesh.merge(deck_line(body, "dark", -body.cab_hb * 0.92, body.cab_z1 + 0.04, body.cab_hb * 0.92, body.cab_z1 + 0.04, 0.075, 0.008, 4, 0.6))
    face = body.cabin_faces()["front"]
    n = body.face_normal(face)
    for a, b in ((0.16, 0.5), (0.56, 0.9)):
        mesh.merge(ribbon("dark", [body.on_face(face, a, 0.11), body.on_face(face, b, 0.27)], 0.026, n, 0.006))
    return mesh


def antenna(body, x, z, height=0.42):
    y = body.top_y(x, z)
    mesh = chamfer_box("dark", (x, y + 0.012, z), (0.07, 0.03, 0.07), 0.01, extra=True)
    bottom = [(x - 0.008, y, z - 0.008), (x + 0.008, y, z - 0.008), (x + 0.008, y, z + 0.008), (x - 0.008, y, z + 0.008)]
    top = [(px, y + height, pz - height * 0.45) for px, _, pz in bottom]
    mesh.merge(hexa("dark", bottom, top, extra=True, skip=("bottom",)))
    return mesh


def interior(body):
    """Dashboard, two seats and (on the player car) the steering wheel behind the glass."""
    mesh = Mesh()
    cost = cost_of(body)
    floor = body.H / 2 + 0.015
    z0, z1 = body.cab_z0, body.cab_z1
    mesh.merge(box("dark", (0, floor + 0.05, z1 - 0.17), (body.cab_hb * 1.7, 0.1, 0.2), skip=("bottom",)))
    seat_z = z0 + (z1 - z0) * 0.5
    for side in (-1, 1):
        x = side * body.W * 0.2
        if cost == 2:
            mesh.merge(box("accent", (x, floor + 0.04, seat_z), (0.42, 0.08, 0.36), shade=0.3, skip=("bottom",)))
        back = [(x - 0.2, floor, seat_z - 0.16), (x + 0.2, floor, seat_z - 0.16), (x + 0.2, floor, seat_z - 0.27), (x - 0.2, floor, seat_z - 0.27)]
        head = body.H / 2 + body.shape["cabin"]["height"] * 0.66
        top = [(x - 0.17, head, seat_z - 0.27), (x + 0.17, head, seat_z - 0.27), (x + 0.17, head, seat_z - 0.36), (x - 0.17, head, seat_z - 0.36)]
        mesh.merge(hexa("accent", back, top, shade=0.32, skip=("bottom",)))
    if cost == 2:
        wheel = (-body.W * 0.2, floor + 0.14, 0)
        # Back far enough that it stays under a raked screen.
        rise = max(0.01, body.cab_top - body.cab_base)
        z = z1 - max(0.34, (wheel[1] + 0.17 - body.cab_base) / rise * (z1 - body.top_z1))
        mesh.merge(revolve("dark", [(z, 0.13), (z, 0.095)], 10, wheel, axis="z"))
        mesh.merge(revolve("dark", [(z, 0.095), (z, 0.13)], 10, wheel, axis="z"))
    return mesh


def shell(body, flare_part="paint"):
    """What every body shares."""
    if not body.detail:
        return low(body)
    mesh = body.lower()
    mesh.merge(body.greenhouse())
    mesh.merge(body.roof())
    for end in (body.end_front, body.end_rear):
        mesh.merge(bumper(body, end))
    mesh.merge(fenders(body, flare_part))
    mesh.merge(mirrors(body))
    if not body.recipe.get("noInterior"):
        mesh.merge(interior(body))
    if body.rich:
        mesh.merge(window_seals(body))
        mesh.merge(gutter(body))
        mesh.merge(wipers(body))
    return mesh


# --- parts that give a car its own silhouette --------------------------------------------------------------
def tube(part, points, radius, sides=6, shade=1.0):
    """A closed round bar along a polyline (roll cages, pipes, ladders, nerf bars)."""
    rings = []
    across = None
    for i, p in enumerate(points):
        ahead = norm(sub(points[min(i + 1, len(points) - 1)], points[max(i - 1, 0)]))
        if across is None:
            across = (1.0, 0.0, 0.0) if abs(ahead[0]) < 0.9 else (0.0, 0.0, 1.0)
        # Carried along the path, so the facets do not twist at a bend.
        across = norm(sub(across, mul(ahead, sum(across[k] * ahead[k] for k in range(3)))))
        up = cross(ahead, across)
        rings.append([add(p, add(mul(across, radius * math.cos(2 * math.pi * (j + 0.5) / sides)),
                                  mul(up, radius * math.sin(2 * math.pi * (j + 0.5) / sides)))) for j in range(sides)])
    return loft(rings, lambda g, i: (part, shade), part)


def hump(body, part, stations, sink=0.03, top=0.82, shade=1.0):
    """A raised section along the deck (power dome, engine cover): stations [(z, half width, height)] from rear
    to front; `top` is the width of the flat top relative to the foot."""
    rings = []
    for z, half, height in stations:
        foot = body.top_y(half, z) - sink
        crest = body.top_y(0, z) + height
        rings.append([(-half, foot, z), (half, foot, z), (half * top, crest, z), (-half * top, crest, z)])
    return loft(rings, lambda g, i: (part, shade), part)


def strips(body, z0, z1, inset=0.13, width=0.045, part="strip", steps=16):
    """The neon edge lines of the player car along the deck edge, so the camera above sees them."""
    mesh = Mesh()
    for side in (-1, 1):
        points = []
        for i in range(steps + 1):
            z = z0 + (z1 - z0) * i / steps
            x = body.section(z).x - inset
            points.append((side * x, body.top_y(x, z), z))
        mesh.merge(ribbon(part, points, width, (0, 1, 0), 0.012))
    return mesh


def louvres(body, z0, z1, half, count, part="dark", lift=0.035):
    """Raised slats across the deck, each leaning back over a dark slot."""
    mesh = Mesh()
    pitch = (z1 - z0) / count
    for i in range(count):
        z = z0 + pitch * (i + 0.5)
        y_back, y_front = body.top_y(0, z - pitch * 0.35), body.top_y(0, z + pitch * 0.3)
        bottom = [(-half, y_back - 0.02, z - pitch * 0.35), (half, y_back - 0.02, z - pitch * 0.35),
                  (half, y_front - 0.02, z + pitch * 0.3), (-half, y_front - 0.02, z + pitch * 0.3)]
        top = [(-half, y_back + lift, z - pitch * 0.35), (half, y_back + lift, z - pitch * 0.35),
               (half, y_front + 0.008, z + pitch * 0.3), (-half, y_front + 0.008, z + pitch * 0.3)]
        mesh.merge(hexa(part, bottom, top, skip=("bottom",)))
    return mesh


def deck_patch(body, part, x0, x1, z0, z1, offset=0.007, shade=0.4, steps=3):
    """A flat field on the deck (vents, stripes, scoop mouths)."""
    mesh = Mesh()
    xm = (x0 + x1) / 2
    for i in range(steps):
        za, zb = z0 + (z1 - z0) * i / steps, z0 + (z1 - z0) * (i + 1) / steps
        for a, b in ((x0, xm), (xm, x1)):
            quad = [(a, body.top_y(a, za) + offset, za), (b, body.top_y(b, za) + offset, za),
                    (b, body.top_y(b, zb) + offset, zb), (a, body.top_y(a, zb) + offset, zb)]
            mesh.face(part, quad, out=(0, 1, 0), shade=shade)
    return mesh


def disc(part, centre, radius, depth, sides=10, axis="z", shade=1.0):
    """A closed short cylinder (lamp pods, filler caps, hubs)."""
    profile = [(-depth / 2, 0.0), (-depth / 2, radius), (depth / 2, radius), (depth / 2, 0.0)]
    mesh = revolve(part, profile, sides, centre, axis=axis, shade=lambda i, k: shade)
    return mesh.solid()


def spare(centre, radius, depth, axis="z", sides=14):
    """A spare wheel: tyre ring with a bright hub."""
    profile = [(-depth / 2, 0.0), (-depth / 2, radius * 0.8), (-depth * 0.25, radius), (depth * 0.25, radius),
               (depth / 2, radius * 0.8), (depth / 2, radius * 0.58), (depth * 0.3, radius * 0.5)]
    mesh = revolve("dark", profile, sides, centre, axis=axis).solid()
    for way in (-1, 1):
        hub = [centre[0], centre[1], centre[2]]
        hub[2 if axis == "z" else 0] += way * depth * 0.36
        mesh.merge(disc("accent", tuple(hub), radius * 0.36, depth * 0.3, 8, axis, 0.7))
    return mesh


def flaps(body, width=0.3, height=0.24, ends=(0, 1)):
    """Mud flaps behind the wheels."""
    mesh = Mesh()
    for wheel in body.shape["wheels"]:
        if body.wheel_z.index(wheel["z"]) not in ends:
            continue
        side = 1 if wheel["x"] > 0 else -1
        z = wheel["z"] - body.arch_r - 0.045
        mesh.merge(box("dark", (side * (body.tyre_out - width / 2 - 0.03), wheel["y"] - 0.03, z), (width, height, 0.035), shade=0.55))
    return mesh


def arch_bead(body, part="dark", radius=0.028, grow=0.03, step=30):
    """A round bead along every flare lip (black cladding of off-road cars)."""
    mesh = Mesh()
    r = body.arch_r + grow
    for wheel in body.shape["wheels"]:
        side = 1 if wheel["x"] > 0 else -1
        points = []
        for i in range(180 // step + 1):
            a = math.radians(step * i)
            points.append((side * body.tyre_out, wheel["y"] + math.sin(a) * r, wheel["z"] + math.cos(a) * r))
        mesh.merge(tube(part, points, radius, 4))
    return mesh
