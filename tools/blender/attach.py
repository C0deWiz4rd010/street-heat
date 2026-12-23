"""Attachments (the parts of src/vehicleParts.js) and the upgrade parts of applyTuning(), built per body shape in the
body's own coordinates, so every part fits the body it sits on: feet and bases follow the surface found by rays on
the finished body mesh. The game adds them in the same material groups as its boxes (no extra draws).

A part is built in two levels: "full" (near; `body.rich` marks the player's car, which gets the finer version) and
"lod" (far: a few blocks). Upgrade parts exist for the player's car only and only in "full"."""
import math

from mathutils import Vector

import bake
import kit
from mesh import Mesh, add, box, chamfer_box, hexa, loft, mul, norm, revolve, sub


class Fit:
    """Rays against the finished body."""

    def __init__(self, mesh):
        self.tree = bake.tree_of([t[1] for t in mesh.tris])

    def y(self, x, z, default=0.0, below=6.0):
        """Height of the surface under `below` at (x, z)."""
        hit = self.tree.ray_cast(Vector((x, below, z)), Vector((0, -1, 0)))
        return default if hit[0] is None else hit[0].y

    def high(self, x0, x1, z0, z1, steps=4, below=6.0):
        return max(self.y(x0 + (x1 - x0) * i / steps, z0 + (z1 - z0) * k / steps, -9.0, below) for i in range(steps + 1) for k in range(steps + 1))

    def x(self, side, z, y, default=0.0):
        """Distance of the outermost surface from the centre line, seen from that side."""
        hit = self.tree.ray_cast(Vector((side * 6.0, y, z)), Vector((-side, 0, 0)))
        return default if hit[0] is None else abs(hit[0].x)


def block(fit, part, x, z, width, depth, top, sink=0.02, shade=1.0, taper=1.0):
    """A block from the body's surface (each corner on its own height) up to `top`."""
    ring = [(-width / 2, -depth / 2), (width / 2, -depth / 2), (width / 2, depth / 2), (-width / 2, depth / 2)]
    bottom = [(x + dx, fit.y(x + dx, z + dz, top - 0.1) - sink, z + dz) for dx, dz in ring]
    return hexa(part, bottom, [(x + dx * taper, top, z + dz * taper) for dx, dz in ring], shade=shade, skip=("bottom",))


# --- wings -------------------------------------------------------------------------------------------------
def plank(part, width, y, z, chord, thick):
    """A wing blade: a flat profile with the trailing edge kicked up, across the car."""
    profile = [(-chord / 2, thick), (chord * 0.1, thick * 0.8), (chord / 2, thick * 0.1), (-chord * 0.12, -thick * 0.2)]
    rings = [[(x, y + dy, z + dz) for dz, dy in profile] for x in (-width / 2, width / 2)]
    return loft(rings, lambda g, i: (part, 1.0), part)


def end_plate(part, x, y, z, chord):
    half = 0.022
    z0, z1 = z - chord * 0.6, z + chord * 0.56
    bottom = [(x - half, y - 0.07, z0 + 0.04), (x + half, y - 0.07, z0 + 0.04), (x + half, y - 0.05, z1 - 0.02), (x - half, y - 0.05, z1 - 0.02)]
    top = [(x - half, y + 0.14, z0), (x + half, y + 0.14, z0), (x + half, y + 0.05, z1), (x - half, y + 0.05, z1)]
    return hexa(part, bottom, top)


def has_deck(body):
    """Room for a wing behind the cabin; hatches, vans and SUVs carry it on the roof instead."""
    return body.cab_z0 - body.end_rear >= 0.42


def wing(body, fit, full, width, deck_rise, roof_rise, chord, part="trim", plates=True, roof_z=None):
    mesh, posts, blade = Mesh(), {}, Mesh()
    if has_deck(body):
        z = body.end_rear + max(0.2, chord * 0.55)
        foot_z, rise = z + 0.04, deck_rise
    elif roof_z is None:
        z = body.top_z0 - 0.02
        foot_z, rise = body.top_z0 + 0.14, roof_rise
    else:
        z = roof_z
        foot_z, rise = z + 0.04, roof_rise
    post_x = width * 0.36
    surface = fit.high(-width / 2, width / 2, z - chord / 2, z + chord / 2) if has_deck(body) else fit.y(0, foot_z)
    y = max(surface, fit.y(post_x, foot_z, surface)) + rise
    for side in (-1, 1):
        x = side * post_x
        # On the roof the post stands on the roof panel, inside its width.
        fx = x if has_deck(body) else side * min(post_x, body.cab_ht - 0.1)
        if full:
            bottom = [(fx - 0.028, fit.y(fx - 0.028, foot_z - 0.09) - 0.03, foot_z - 0.09), (fx + 0.028, fit.y(fx + 0.028, foot_z - 0.09) - 0.03, foot_z - 0.09),
                      (fx + 0.028, fit.y(fx + 0.028, foot_z + 0.09) - 0.03, foot_z + 0.09), (fx - 0.028, fit.y(fx - 0.028, foot_z + 0.09) - 0.03, foot_z + 0.09)]
            top = [(x - 0.02, y + 0.01, z - 0.07), (x + 0.02, y + 0.01, z - 0.07), (x + 0.02, y + 0.01, z + 0.04), (x - 0.02, y + 0.01, z + 0.04)]
            posts[side] = hexa(part, bottom, top)
        else:
            low = fit.y(fx, foot_z) - 0.03
            posts[side] = box(part, ((x + fx) / 2, (low + y) / 2, (z + foot_z) / 2), (0.07, y - low, 0.14), skip=("top", "bottom"))
        mesh.merge(posts[side])
    if full:
        blade.merge(plank(part, width, y, z, chord, 0.075))
        if plates:
            for side in (-1, 1):
                blade.merge(end_plate(part, side * (width / 2 + 0.01), y + 0.01, z, chord))
    else:
        blade.merge(box(part, (0, y + 0.02, z), (width, 0.07, chord)))
    mesh.merge(blade)
    return mesh, posts, blade


def spoiler(body, fit, full, name):
    return wing(body, fit, full, body.W * 0.9, 0.24, 0.13, 0.34, plates=body.rich)[0]


def spoiler_gt(body, fit, full, name):
    mesh, _, blade = wing(body, fit, full, body.W * 0.98, 0.5, 0.3, 0.46)
    if full and body.rich:
        # A bright gurney lip on the kicked trailing edge (the plank's rearmost points).
        planks = [q for _, p, _, _ in blade.tris for q in p if abs(abs(q[0]) - body.W * 0.49) < 0.002]
        edge = min(planks, key=lambda q: (q[2], -q[1]))
        mesh.merge(box("accent", (0, edge[1] + 0.008, edge[2] + 0.02), (body.W * 0.94, 0.024, 0.032), skip=("bottom",)))
    return mesh


# --- hood --------------------------------------------------------------------------------------------------
def scoop(body, fit, part, x, z0, z1, half, rise, mouth=True):
    """An air intake: flat at the back, open toward the nose. It sits on what the hood carries, not on the buggy's
    cage above it."""
    below = body.top_y(0, (z0 + z1) / 2) + 0.34
    mesh = Mesh()
    bottom = [(x + dx, fit.y(x + dx, z, below=below) - 0.025, z) for dx, z in ((-half, z0), (half, z0), (half * 0.92, z1), (-half * 0.92, z1))]
    crest = fit.high(x - half, x + half, z0, z1, below=below)
    back = fit.y(x, z0, below=below) + 0.025
    top = [(x - half * 0.55, back, z0 + 0.05), (x + half * 0.55, back, z0 + 0.05),
           (x + half * 0.82, crest + rise, z1 - 0.03), (x - half * 0.82, crest + rise, z1 - 0.03)]
    mesh.merge(hexa(part, bottom, top, skip=("bottom",)))
    if mouth:
        lip = crest + rise - 0.022
        low = fit.y(x, z1, below=below) + 0.012
        if lip - low > 0.02:
            mesh.face("dark", [(x - half * 0.66, low, z1 + 0.004), (x + half * 0.66, low, z1 + 0.004), (x + half * 0.68, lip, z1 - 0.022), (x - half * 0.68, lip, z1 - 0.022)],
                      out=(0, 0.2, 1), shade=0.25)
    return mesh


def hood_span(body, length):
    """(rear, front) of a part on the hood: ahead of the windshield, short of the nose."""
    length = min(length, max(0.28, body.end_front - body.cab_z1 - 0.34))
    z0 = min(max(body.L * 0.2 - length / 2, body.cab_z1 + 0.14), body.end_front - length - 0.14)
    return z0, z0 + length


def hood_scoop(body, fit, full, name):
    z0, z1 = hood_span(body, body.L * 0.17)
    return scoop(body, fit, "paint", 0.0, z0, z1, body.W * 0.15, 0.12 if full else 0.11, mouth=True)


def blower(body, fit, full, name):
    """A supercharger standing out of the hood: finned case, belt drive and an intake on top."""
    mesh = Mesh()
    z0, z1 = hood_span(body, 0.56)
    z = (z0 + z1) / 2
    base = fit.high(-0.2, 0.2, z0, z1)
    if not full:
        mesh.merge(block(fit, "dark", 0, z, 0.4, z1 - z0, base + 0.2, taper=0.8))
        mesh.merge(box("accent", (0, base + 0.28, z), (0.26, 0.16, 0.3), skip=("bottom",)))
        return mesh
    mesh.merge(block(fit, "dark", 0, z, 0.44, z1 - z0, base + 0.09, taper=0.9))
    rings = []
    for dz in (-0.2, 0.2):
        rings.append([(x, base + y, z + dz) for x, y in ((-0.17, 0.08), (0.17, 0.08), (0.2, 0.17), (0.12, 0.25), (-0.12, 0.25), (-0.2, 0.17))])
    mesh.merge(loft(rings, lambda g, i: ("accent", 0.8), "dark"))
    for k in (0,):
        mesh.merge(box("dark", (0, base + 0.252, z + k * 0.11 + 0.04), (0.25, 0.014, 0.035), shade=0.6, skip=("bottom",)))
    # Pulleys and belt on the front.
    for y, r in ((0.1, 0.07), (0.23, 0.052)):
        mesh.merge(kit.disc("accent", (0, base + y, z + 0.23), r, 0.04, 6))
    mesh.merge(box("dark", (0, base + 0.165, z + 0.235), (0.07, 0.14, 0.03), skip=("back",)))
    # The bug-catcher intake.
    bottom = [(-0.11, base + 0.25, z - 0.12), (0.11, base + 0.25, z - 0.12), (0.11, base + 0.25, z + 0.12), (-0.11, base + 0.25, z + 0.12)]
    top = [(-0.14, base + 0.36, z - 0.1), (0.14, base + 0.36, z - 0.1), (0.15, base + 0.4, z + 0.17), (-0.15, base + 0.4, z + 0.17)]
    mesh.merge(hexa("accent", bottom, top, skip=("bottom",)))
    mesh.face("dark", [(-0.11, base + 0.275, z + 0.156), (0.11, base + 0.275, z + 0.156), (0.13, base + 0.385, z + 0.172), (-0.13, base + 0.385, z + 0.172)],
              out=(0, -0.3, 1), shade=0.25)
    return mesh


def exhaust_stacks(body, fit, full, name):
    mesh = Mesh()
    # Ahead of the windshield, clear of the glass.
    z = min(body.cab_z1 + 0.22, body.end_front - 0.3)
    for side in (-1, 1):
        x = side * body.W * 0.34
        y = fit.y(x, z)
        if not full:
            mesh.merge(box("dark", (x, y + 0.24, z), (0.13, 0.56, 0.13), skip=("bottom",)))
            continue
        mesh.merge(kit.tube("dark", [(x, y - 0.05, z), (x, y + 0.4, z)], 0.075, 6))
        mesh.merge(kit.tube("accent", [(x, y - 0.03, z), (x, y + 0.035, z)], 0.098, 6))
        # The mouth leans back.
        mesh.merge(kit.tube("accent", [(x, y + 0.39, z), (x, y + 0.47, z), (x, y + 0.53, z - 0.05)], 0.083, 6))
    return mesh


def snorkel(body, fit, full, name):
    mesh = Mesh()
    z = min(body.cab_z1 + 0.24, body.end_front - 0.4)
    foot = body.W / 2 - 0.16
    out = max(body.W / 2 - 0.02, body.cab_hb + 0.075)
    y0 = fit.y(foot, z)
    y1 = body.cab_top - 0.1
    zt = body.cab_z1 - 0.16
    if not full:
        mesh.merge(box("dark", (out, (y0 + y1) / 2, zt), (0.11, y1 - y0 + 0.1, 0.11)))
        return mesh
    mesh.merge(kit.tube("dark", [(foot, y0 - 0.04, z), (out, y0 + 0.08, z - 0.02), (out, y0 + 0.24, z - 0.12), (out, y1, zt)], 0.055, 6))
    mesh.merge(chamfer_box("dark", (out, y1 + 0.05, zt + 0.02), (0.15, 0.14, 0.2), 0.035))
    mesh.merge(box("accent", (out, y1 + 0.05, zt + 0.124), (0.1, 0.085, 0.012), shade=0.5, skip=("back",)))
    return mesh


# --- front -------------------------------------------------------------------------------------------------
def bull_bar(body, fit, full, name):
    mesh = Mesh()
    z = body.end_front + 0.15
    yb = body.section(body.end_front - 0.01).yb
    x = body.W * 0.27
    if not full:
        for side in (-1, 1):
            mesh.merge(box("dark", (side * x, yb + 0.22, z - 0.08), (0.08, 0.44, 0.28)))
        mesh.merge(box("dark", (0, yb + 0.44, z), (x * 2, 0.08, 0.08)))
        return mesh
    mesh.merge(kit.tube("dark", [(-x, yb + 0.02, z), (-x, yb + 0.39, z + 0.01), (-x + 0.09, yb + 0.47, z), (x - 0.09, yb + 0.47, z),
                                 (x, yb + 0.39, z + 0.01), (x, yb + 0.02, z)], 0.042, 6))
    mesh.merge(chamfer_box("dark", (0, yb + 0.2, z + 0.015), (body.W * 0.8, 0.085, 0.075), 0.025))
    mesh.merge(box("accent", (0, yb + 0.34, z), (x * 2, 0.035, 0.035)))
    for side in (-1, 1):
        mesh.merge(box("dark", (side * x, yb + 0.14, z - 0.1), (0.07, 0.07, 0.22), shade=0.7))
    return mesh


# --- roof --------------------------------------------------------------------------------------------------
def roof_frame(body, name):
    """(half width, rear, front) of what carries roof loads: the roof panel, on the open buggy its roll cage."""
    if name == "tide":
        zc = body.anchors()["roof"][2]
        return body.W * 0.38, zc - body.L * 0.11, zc + body.L * 0.11
    z0, z1 = body.top_z0 + 0.04, body.top_z1 - 0.04
    return min(body.W * 0.34, body.cab_ht - 0.07), z0, z1


def rails(body, fit, full, name, parts_name="dark", rise=0.075, grow=0.0):
    """Two roof rails on feet. Returns (mesh, half width, height, rear, front) for what sits on them."""
    mesh = Mesh()
    x, z0, z1 = roof_frame(body, name)
    crest = max(fit.high(side * x, side * x, z0, z1, 6) for side in (-1, 1))
    y = crest + rise
    far0, far1 = z0 - grow, z1 + grow
    for side in (-1, 1):
        px = side * x
        if not full:
            # Far away one block from the roof up to the rail.
            mesh.merge(block(fit, parts_name, px, (z0 + z1) / 2, 0.055, z1 - z0, y + 0.02))
            continue
        if body.rich:
            mesh.merge(kit.tube(parts_name, [(px, y - 0.045, far0 - 0.07), (px, y, far0), (px, y, far1), (px, y - 0.045, far1 + 0.07)], 0.028, 4))
        else:
            mesh.merge(box(parts_name, (px, y, (far0 + far1) / 2), (0.05, 0.045, far1 - far0 + 0.06)))
        for z in (z0 + 0.02, z1 - 0.02):
            mesh.merge(block(fit, parts_name, px, z, 0.07, 0.09, y - 0.01))
    # Far away the rails end with the roof: longer ones would cut the windscreen.
    return (mesh, x, y, far0, far1) if full else (mesh, x, y, z0, z1)


def roof_rack(body, fit, full, name):
    mesh, x, y, z0, z1 = rails(body, fit, full, name, grow=max(0.0, (0.7 - (body.top_z1 - body.top_z0)) / 2))
    bars = 3 if z1 - z0 > 0.6 and full else 2
    for k in range(bars):
        z = z0 + 0.06 + (z1 - z0 - 0.12) * k / (bars - 1)
        mesh.merge(box("dark", (0, y + 0.028, z), (x * 2 + 0.12, 0.035, 0.065), skip=("bottom",) if full else ("bottom", "left", "right")))
    return mesh


def light_bar(body, fit, full, name):
    """A row of spot lamps at the front edge of the roof."""
    mesh = Mesh()
    x, _, z1 = roof_frame(body, name)
    z = z1 - 0.06
    half = min(body.W * 0.29, x + 0.02)
    crest = fit.high(-half, half, z - 0.08, z + 0.06)
    y = crest + 0.105
    if not full:
        mesh.merge(block(fit, "dark", 0, z, half * 2, 0.13, y + 0.065))
        mesh.face("head", [(-half * 0.9, y - 0.01, z + 0.07), (half * 0.9, y - 0.01, z + 0.07), (half * 0.9, y + 0.05, z + 0.07), (-half * 0.9, y + 0.05, z + 0.07)], out=(0, 0, 1))
        return mesh
    for side in (-1, 1):
        mesh.merge(block(fit, "dark", side * half * 0.8, z, 0.07, 0.08, y - 0.02))
    mesh.merge(chamfer_box("dark", (0, y + 0.018, z), (half * 2, 0.085, 0.13), 0.022))
    for k in (-1.5, -0.5, 0.5, 1.5):
        cx = k * half * 0.47
        mesh.merge(box("head", (cx, y + 0.02, z + 0.072), (half * 0.38, 0.062, 0.022), skip=("back",)))
        # The lens shows on top as well: the game camera looks down.
        mesh.face("head", [(cx - half * 0.16, y + 0.063, z + 0.012), (cx + half * 0.16, y + 0.063, z + 0.012),
                           (cx + half * 0.16, y + 0.063, z + 0.04), (cx - half * 0.16, y + 0.063, z + 0.04)], out=(0, 1, 0))
    return mesh


def taxi_sign(body, fit, full, name):
    mesh = Mesh()
    z = body.anchors()["roof"][2]
    half, long = body.W * 0.19, 0.18
    crest = fit.high(-half, half, z - long, z + long)
    mesh.merge(block(fit, "dark", 0, z, half * 2 + 0.06, long * 2 + 0.02, crest + 0.045))
    y = crest + 0.045
    bottom = [(-half, y, z - long * 0.85), (half, y, z - long * 0.85), (half, y, z + long * 0.85), (-half, y, z + long * 0.85)]
    top = [(x * 0.82, y + 0.13, z + (dz - z) * 0.55) for x, _, dz in bottom]
    mesh.merge(hexa("head", bottom, top, skip=("bottom",)))
    if full:
        mesh.merge(box("dark", (0, y + 0.14, z), (half * 1.3, 0.025, long * 0.85), skip=("bottom",)))
        # The checker band.
        for k in (-2, 0, 2):
            for way in (-1, 1):
                mesh.merge(box("dark", (k * half * 0.27, y + 0.035, z + way * (long * 0.83)), (half * 0.24, 0.045, 0.02)))
    return mesh


def roof_box(body, fit, full, name):
    mesh = Mesh()
    mesh_rails, x, y, z0, z1 = rails(body, fit, full, name, rise=0.06)
    z = (z0 + z1) / 2
    long = max(0.8, min(1.7, (z1 - z0) * 0.92))
    if full:
        mesh.merge(mesh_rails)
        for cz in (z - long * 0.3, z + long * 0.3):
            mesh.merge(box("dark", (0, y + 0.012, cz), (x * 2, 0.03, 0.07), skip=("bottom",)))
    else:
        # Far away one block from the roof up into the box.
        mesh.merge(block(fit, "dark", 0, z, body.W * 0.34, long * 0.6, y + 0.05))
    half = body.W * 0.28
    zr, zf = z - long / 2, z + long / 2
    low, mid, high = y + 0.02, y + 0.13, y + 0.24
    rings = [[(px, py, pz) for px, py in ((-half * w, low), (half * w, low), (half * w, m), (half * w * 0.74, h), (-half * w * 0.74, h), (-half * w, m))]
             for pz, w, m, h in ((zr, 0.9, mid, high - 0.02), (zr + long * 0.6, 1.0, mid + 0.01, high), (zf, 0.55, y + 0.075, y + 0.1))]
    if not full:
        rings = [rings[0], rings[2]]
    mesh.merge(loft(rings, lambda g, i: ("dark", 1.0), "dark"))
    if full:
        for side in (-1, 1):
            mesh.merge(box("accent", (side * half * 0.45, high + 0.004, zr + long * 0.34), (0.035, 0.012, long * 0.55), skip=("bottom",)))
    return mesh


def surfboard(body, fit, full, name):
    mesh = Mesh()
    mesh_rails, x, y, z0, z1 = rails(body, fit, full, name, rise=0.06)
    mesh.merge(mesh_rails)
    z = (z0 + z1) / 2
    long = body.L * 0.66
    stations = [(-0.5, 0.07), (-0.36, 0.17), (0.0, 0.22), (0.3, 0.17), (0.5, 0.015)]
    if not full:
        stations = [stations[0], stations[2], stations[4]]
    base = y + 0.03
    if full:
        for cz in (z - long * 0.24, z + long * 0.24):
            mesh.merge(box("dark", (0, y + 0.014, cz), (x * 2, 0.034, 0.07), skip=("bottom",)))
    else:
        mesh.merge(block(fit, "dark", 0, z, 0.18, long * 0.4, base + 0.04))
    rings = [[(-w, base + 0.025, z + k * long), (0, base, z + k * long), (w, base + 0.025, z + k * long), (0, base + 0.065 + max(0, k - 0.3) * 0.25, z + k * long)]
             for k, w in stations]
    mesh.merge(loft(rings, lambda g, i: ("accent", 1.0), "accent"))
    if full:
        for (ka, wa), (kb, wb) in zip(stations, stations[1:]):
            ya, yb = base + 0.066 + max(0, ka - 0.3) * 0.25, base + 0.066 + max(0, kb - 0.3) * 0.25
            mesh.face("dark", [(-0.022, ya + 0.004, z + ka * long), (0.022, ya + 0.004, z + ka * long), (0.022, yb + 0.004, z + kb * long), (-0.022, yb + 0.004, z + kb * long)],
                      out=(0, 1, 0))
    return mesh


def pitched(mesh, angle, centre):
    """The mesh turned about the x axis through `centre` (positive tips the +z end down)."""
    c, s = math.cos(angle), math.sin(angle)

    def turn(q):
        y, z = q[1] - centre[1], q[2] - centre[2]
        return (q[0], centre[1] + y * c - z * s, centre[2] + y * s + z * c)

    out = Mesh()
    out.tris = [(part, tuple(turn(q) for q in p), extra, shade) for part, p, extra, shade in mesh.tris]
    return out


def news_dish(body, fit, full, name):
    mesh = Mesh()
    z = body.anchors()["roof"][2]
    crest = fit.high(-0.3, 0.3, z - 0.3, z + 0.3)
    hub = (0, crest + 0.55, z)
    mesh.merge(block(fit, "dark", 0, z, 0.36, 0.36, crest + 0.1, taper=0.7))
    mesh.merge(box("dark", (0, crest + 0.33, z), (0.085, 0.48, 0.085), skip=("bottom",)))
    # The bowl opens along +z and is then tipped back to the sky.
    sides = 12 if full else 7
    inside = [(0.13, 0.46), (0.045, 0.33), (0.0, 0.0)] if full else [(0.12, 0.46), (0.0, 0.0)]
    # Bright inside, the back in the car's second colour.
    bowl = revolve("accent", inside, sides, hub, axis="z")
    back = revolve("trim", [(a - 0.035, r) for a, r in inside[::-1]], sides, hub, axis="z")
    bowl.merge(back)
    if full:
        bowl.merge(revolve("dark", [(0.135, 0.475), (0.135, 0.43)], sides, hub, axis="z"))
        bowl.merge(kit.tube("dark", [(0, hub[1], z), (0, hub[1], z + 0.3)], 0.022, 4))
        bowl.merge(box("dark", (0, hub[1], z + 0.31), (0.09, 0.09, 0.07)))
    mesh.merge(pitched(bowl, -0.95, hub))
    return mesh


# --- flanks ------------------------------------------------------------------------------------------------
def fins(body, fit, full, name):
    """Two tail fins rising to the rear along the deck edges."""
    mesh = Mesh()
    z = -body.L * 0.36
    z0, z1 = max(body.end_rear + 0.04, z - 0.5), z + 0.5
    x = body.W / 2 - 0.13
    if z1 > body.cab_z0:
        x = max(x, body.cab_hb + 0.05)
    zs = [z1, z1 - (z1 - z0) * 0.55, z0 + (z1 - z0) * 0.12, z0] if full else [z1, z0]
    heights = [0.02, 0.2, 0.4, 0.4] if full else [0.04, 0.4]
    for side in (-1, 1):
        px = side * x
        base = [fit.y(px, q) for q in zs]
        for i in range(len(zs) - 1):
            a, b = zs[i + 1], zs[i]
            ya, yb = base[i + 1], base[i]
            bottom = [(px - 0.04, ya - 0.05, a), (px + 0.04, ya - 0.05, a), (px + 0.04, yb - 0.05, b), (px - 0.04, yb - 0.05, b)]
            top = [(px - 0.015, ya + heights[i + 1], a), (px + 0.015, ya + heights[i + 1], a), (px + 0.015, yb + heights[i], b), (px - 0.015, yb + heights[i], b)]
            mesh.merge(hexa("paint", bottom, top, skip=("bottom",)))
            if full and body.rich:
                mesh.merge(kit.tube("accent", [(px, ya + heights[i + 1], a), (px, yb + heights[i], b)], 0.022, 4))
    return mesh


def between_arches(body, margin=0.08):
    return body.wheel_z[0] + body.arch_r + margin, body.wheel_z[-1] - body.arch_r - margin


def side_height(body):
    return body.section(0).yb


def side_steps(body, fit, full, name):
    mesh = Mesh()
    z0, z1 = between_arches(body, 0.04)
    y = side_height(body) + 0.04
    for side in (-1, 1):
        wall = max(fit.x(side, z0 + (z1 - z0) * i / 6, y + 0.07, body.section(0).x) for i in range(7))
        x = side * (wall + 0.075)
        if not full:
            mesh.merge(box("dark", (side * (wall + 0.035), y, (z0 + z1) / 2), (0.15, 0.07, z1 - z0)))
            continue
        mesh.merge(kit.tube("accent", [(x - side * 0.11, y + 0.04, z1 + 0.02), (x, y, z1 - 0.1), (x, y, z0 + 0.1), (x - side * 0.11, y + 0.04, z0 - 0.02)], 0.042, 6))
        for k in (0.22, 0.78):
            mesh.merge(box("dark", (x - side * 0.08, y + 0.02, z0 + (z1 - z0) * k), (0.16, 0.05, 0.09)))
        mesh.merge(box("dark", (x, y + 0.035, (z0 + z1) / 2), (0.085, 0.022, (z1 - z0) * 0.62), skip=("bottom",)))
    return mesh


def door_panels(body, fit, full, name):
    """Police two-tone: flush door skins that follow the flank (kit.door_panels)."""
    z0 = max(body.cab_z0 + 0.14, body.wheel_z[0] + body.arch_r + 0.36)
    z1 = min(body.cab_z1 - 0.08, body.wheel_z[-1] - body.arch_r - 0.06)
    return kit.door_panels(body, z0, z1, levels="full" if full else "lod")


def side_glow(body, fit, z0, z1, y, height, offset, steps):
    """A flat light strip along both flanks, following whatever is outermost there."""
    mesh = Mesh()
    for side in (-1, 1):
        points = []
        for i in range(steps + 1):
            z = z0 + (z1 - z0) * i / steps
            points.append((side * (fit.x(side, z, y, body.section(z).x) + offset), y, z))
        for a, b in zip(points, points[1:]):
            mesh.face("glow", [(a[0], y - height / 2, a[2]), (b[0], y - height / 2, b[2]), (b[0], y + height / 2, b[2]), (a[0], y + height / 2, a[2])], out=(side, 0.4, 0))
            mesh.face("glow", [(a[0], y + height / 2, a[2]), (b[0], y + height / 2, b[2]), (b[0] - side * 0.035, y + height / 2, b[2]), (a[0] - side * 0.035, y + height / 2, a[2])],
                      out=(0, 1, 0))
    return mesh


def edge_glow(body, fit, full, name):
    z0, z1 = between_arches(body, 0.05)
    return side_glow(body, fit, z0, z1, -0.095, 0.045, 0.014, 6 if full else 1)


def cross_glow(body, fit, z, half, steps):
    """A light bar across the deck at `z`."""
    mesh = Mesh()
    points = [(x, fit.y(x, z) + 0.022, z) for x in (-half + 2 * half * i / steps for i in range(steps + 1))]
    for a, b in zip(points, points[1:]):
        mesh.face("glow", [(a[0], a[1], z - 0.032), (b[0], b[1], z - 0.032), (b[0], b[1], z + 0.032), (a[0], a[1], z + 0.032)], out=(0, 1, 0))
        mesh.face("glow", [(a[0], a[1] - 0.03, z + 0.032), (b[0], b[1] - 0.03, z + 0.032), (b[0], b[1], z + 0.032), (a[0], a[1], z + 0.032)], out=(0, 0, 1))
    return mesh


def neon_bars(body, fit, full, name):
    z0, z1 = between_arches(body, 0.06)
    y = side_height(body) + 0.12
    mesh = side_glow(body, fit, z0, z1, y, 0.04, 0.016, 4 if full else 1)
    half = body.section(body.end_front - 0.1).x * 0.72
    mesh.merge(cross_glow(body, fit, body.end_front - 0.14, half, 4 if full else 1))
    mesh.merge(cross_glow(body, fit, body.end_rear + 0.14, body.section(body.end_rear + 0.14).x * 0.72, 4 if full else 1))
    return mesh


PARTS = {
    "spoiler": spoiler, "spoilerGT": spoiler_gt, "hoodScoop": hood_scoop, "roofRack": roof_rack, "lightBar": light_bar,
    "bullBar": bull_bar, "fins": fins, "exhaustStacks": exhaust_stacks, "snorkel": snorkel, "sideSteps": side_steps,
    "taxiSign": taxi_sign, "doorPanels": door_panels, "blower": blower, "edgeGlow": edge_glow, "neonBars": neon_bars,
    "surfboard": surfboard, "roofBox": roof_box, "newsDish": news_dish,
}


def build(part, body, fit, level, name):
    return PARTS[part](body, fit, level == "full", name)


# --- upgrade parts (applyTuning): one mesh each, as the game's boxes are ------------------------------------
def skirt(body, fit, side):
    z0, z1 = between_arches(body, 0.03)
    y = side_height(body) + 0.075
    wall = max(fit.x(side, z0 + (z1 - z0) * i / 8, y, body.section(0).x) for i in range(9))
    inner, outer = side * (wall - 0.06), side * (wall + 0.055)
    bottom = [(inner, y - 0.075, z0), (outer, y - 0.075, z0 + 0.07), (outer, y - 0.075, z1 - 0.07), (inner, y - 0.075, z1)]
    top = [(inner, y + 0.035, z0), (outer - side * 0.04, y + 0.035, z0 + 0.1), (outer - side * 0.04, y + 0.035, z1 - 0.1), (inner, y + 0.035, z1)]
    return hexa("dark", bottom, top)


def upgrades(body, fit, shape):
    """{ name: Mesh } of the parts applyTuning() adds: skirts (grip), wing (engine 2), intake (engine 3) and the
    armour bumper (armor 2)."""
    W, front = body.W, body.end_front
    own = set(shape["dressings"][0])
    # A stock wing stays under or over the upgrade, never inside it.
    lift = 0.27 if "spoiler" in own else 0.0
    # The GT wing stands too high to clear: on the roof the upgrade is a second blade ahead of it.
    ahead = body.top_z0 + 0.52 if "spoilerGT" in own and not has_deck(body) else None
    out = {"skirtL": skirt(body, fit, -1), "skirtR": skirt(body, fit, 1)}
    _, posts, blade = wing(body, fit, True, W * 0.96, 0.24 + lift, 0.2 + lift, 0.36, part="dark", roof_z=ahead)
    out.update({"wing": blade, "postL": posts[-1], "postR": posts[1]})

    z0 = min(max(body.L * 0.24 - 0.17, body.cab_z1 + 0.16), front - 0.5)
    if "blower" in own:
        z0 = hood_span(body, 0.56)[1] + 0.06
    out["scoop"] = scoop(body, fit, "dark", 0.0, z0, min(z0 + 0.34, front - 0.1), W * 0.11, 0.085, mouth=False)

    bar = kit.bumper(body, front, "dark", height=0.19, depth=0.14, lift=0.11).moved((0, 0, 0.065))
    yb = body.section(front - 0.01).yb
    for side in (-1, 1):
        bar.merge(hexa("dark", [(side * W * 0.25 + dx, yb - 0.01, front + dz) for dx, dz in ((-0.05, 0.08), (0.05, 0.08), (0.05, 0.2), (-0.05, 0.2))],
                       [(side * W * 0.25 + dx, yb + 0.29, front + dz) for dx, dz in ((-0.04, 0.08), (0.04, 0.08), (0.04, 0.16), (-0.04, 0.16))]))
    out["bumper"] = bar
    return out
