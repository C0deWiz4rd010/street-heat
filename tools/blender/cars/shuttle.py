"""The shuttle: a short sloped nose, a long row of big windows, a sliding door on the kerb side and two roof
hatches at the ends (a roof box fits between them)."""
import kit
from mesh import box

from common import Body
from traffic import hatch, roof_top, stripe

RECIPE = {
    "stations": [
        (-0.5, 0.95, -0.45, 0.40, 0.49),
        (-0.47, 1.0, -0.525, 0.47, 0.53),
        (0.20, 1.0, -0.525, 0.47, 0.53),
        (0.36, 0.99, -0.525, 0.44, 0.50),
        (0.45, 0.98, -0.525, 0.28, 0.36),
        (0.5, 0.90, -0.44, 0.14, 0.20),
    ],
    "cab": (-0.49, 0.41),
    "roofSpan": (-0.47, 0.30),
    "cabinBase": 0.47,
    "cabinTop": 0.42,
    "sidePanes": [(0.03, 0.19), (0.22, 0.40), (0.43, 0.61), (0.64, 0.82), (0.85, 0.97)],
    "paneSill": 0.11,
}


def build(shape, level):
    body = Body(shape, RECIPE, level == "full")
    mesh = kit.shell(body)
    top, z0, z1, W = roof_top(body), body.top_z0, body.top_z1, body.W
    mesh.merge(hatch(body, z0 + 0.55, 0.34, 0.55))
    mesh.merge(hatch(body, z1 - 0.55, 0.34, 0.55))
    # The roof edge in the body colour of a two-tone coach.
    for side in (-1, 1):
        mesh.merge(box("accent", (side * (body.cab_ht - 0.03), top + 0.005, (z0 + z1) / 2), (0.09, 0.03, z1 - z0 - 0.2), skip=("bottom",)))
    if level != "full":
        return body, mesh
    mesh.merge(stripe(body, "accent", -2.4, 2.3, 0.03, 0.2, 7))
    mesh.merge(kit.doors(body, 0.35, 1.3, -0.3))
    for side in (-1, 1):
        mesh.merge(box("dark", (side * (body.cab_hb + 0.012), body.H / 2 + 0.03, -0.9), (0.045, 0.06, 2.2)))
    mesh.merge(box("dark", (0, 0.1, body.end_rear - 0.004), (0.022, 0.74, 0.012), shade=0.4, skip=("front",)))
    for y in (0.16, 0.26, 0.36):
        mesh.merge(box("dark", (0.45, y - 0.35, body.end_rear - 0.008), (0.5, 0.04, 0.014), shade=0.5, skip=("front",)))
    mesh.merge(kit.grille(body, W * 0.17, -0.24, -0.02, 3))
    mesh.merge(kit.plate(body, -0.26, 0.22))
    mesh.merge(kit.exhausts(body, (W * 0.28,), -0.46))
    return body, mesh
