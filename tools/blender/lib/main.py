"""Runs inside Blender (see build.mjs): builds, checks and writes the models, optionally renders contact sheets."""
import json
import os
import sys
import time

sys.dont_write_bytecode = True
TOOL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
for folder in (TOOL, os.path.join(TOOL, "lib"), os.path.join(TOOL, "cars")):
    sys.path.insert(0, folder)

import armored
import attach
import bake
import bike
import check
import glb
import overrides
import parts
from barge import build as barge
from box_truck import build as box_truck
from bus import build as bus
from dump_truck import build as dump_truck
from estate import build as estate
from hatchback import build as hatchback
from limo import build as limo
import pickup
import police
import scooter
from shuttle import build as shuttle
import van
from bulldog import build as bulldog
from coupe import build as coupe
from forge import build as forge
from hornet import build as hornet
import kit
from mule import build as mule
from needle import build as needle
from scarab import build as scarab
from sedan import build as sedan
from sport import build as sport
from tide import build as tide, lights as tide_lights
from wraith import build as wraith

RECIPES = {
    "comet": coupe, "bulldog": bulldog, "needle": needle, "mule": mule, "hornet": hornet, "scarab": scarab,
    "barge": barge, "forge": forge, "tide": tide, "wraith": wraith, "sedan": sedan, "interceptor": sport,
    "hatchback": hatchback, "wagon": estate, "limo": limo, "pickup": pickup.build, "tow": pickup.build_tow,
    "serviceVan": van.build, "iceCream": van.build_ice, "minibus": shuttle, "bus": bus, "boxTruck": box_truck,
    "dumpTruck": dump_truck, "scooter": scooter.build, "pursuit": police.build_pursuit, "swat": police.build_swat,
    "bike": bike.build, "unmarked": police.build_unmarked, "armored": armored.build,
}
# Shapes with lamps of their own instead of the four layouts of the kit.
LAMPS = {"scooter": scooter.lights, "bike": bike.lights, "tide": tide_lights}
LEVELS = ("full", "lod")
# Wheels also come in the player's own level.
WHEEL_LEVELS = ("player", "full", "lod")


def options():
    argv = sys.argv[sys.argv.index("--") + 1:]
    return {argv[i][2:]: argv[i + 1] for i in range(0, len(argv), 2)}


def finish(name, mesh, occluders=(), ground=None, unshaded=()):
    normals = mesh.corner_normals()
    shading = bake.bake(mesh, normals, occluders, ground, unshaded)
    check.finite(name, mesh, normals, shading)
    return normals, shading


class Builder:
    def __init__(self, spec):
        self.spec = spec
        self.models = {}
        self.over = []

    def add(self, file, name, kind, level, mesh, extras=None, occluders=(), ground=None, label=None, unshaded=()):
        mesh = overrides.apply(TOOL, label, level, mesh, extras)
        normals, shading = finish(name, mesh, occluders, ground, unshaded)
        data = {"kind": kind, "level": level, "name": label}
        data.update(extras or {})
        self.models.setdefault(file, []).append((name, data, mesh, normals, shading))
        return mesh

    def wheels(self):
        out = {}
        for level in WHEEL_LEVELS:
            for style, size in self.spec["tires"].items():
                mesh = self.add("traffic", "tire/%s/%s" % (style, level), "tire", level, parts.tire(size, level), {"style": style}, label="tire-" + style)
                check.wheel_size("tire " + style, mesh, size["radius"], size["width"])
                out["tire", style, level] = mesh
            for style in self.spec["rims"]:
                # The neon ring glows as a whole (unlit material, colour past the bloom threshold).
                glowing = ("rim",) if style == "neonRing" else ()
                mesh = self.add("traffic", "rim/%s/%s" % (style, level), "rim", level, parts.rim(style, level), {"style": style}, label="rim-" + style, unshaded=glowing)
                check.rim_size("rim " + style, mesh, parts.RIM_RADIUS, parts.RIM_HALF)
                out["rim", style, level] = mesh
        return out

    def car(self, shape, wheels):
        name = shape["name"]
        for level in LEVELS:
            body, mesh = RECIPES[name](shape, level)
            wheel_level = "player" if shape["group"] == "player" and level == "full" else level
            fat = shape["tyreWidth"] > self.spec["tires"]["standard"]["width"]
            tyre = wheels["tire", "fat" if fat else "standard", wheel_level]
            rim = wheels["rim", "disc", wheel_level]
            bike = len(shape["wheels"]) == 2
            # A bike's wheels are the car wheels scaled down (the game does the same).
            scale = shape["wheels"][0]["radius"] / self.spec["tires"]["standard"]["radius"] if bike else 1.0
            standing = [(m.turned() if w["x"] < 0 else m).scaled(scale).moved((w["x"], w["y"], w["z"])) for w in shape["wheels"] for m in (tyre, rim)]
            ground = shape["wheels"][0]["y"] - shape["wheels"][0]["radius"]
            extras = {"key": shape["key"], "anchors": body.anchors()}
            if shape["builtIn"]:
                extras["builtIn"] = shape["builtIn"]
            mesh = self.add(shape["file"], "body/%s/%s" % (shape["key"], level), "body", level, mesh, extras, standing, ground, label=name)
            lights = {}
            for style in shape["lights"]:
                lamp = LAMPS.get(name, kit.lights)(body, style)
                lights[style] = self.add(shape["file"], "lights/%s/%s/%s" % (style, shape["key"], level), "lights", level, lamp,
                                         {"key": shape["key"], "style": style}, label="lights-%s-%s" % (style, name))
            bars = {}
            for style in shape["beacons"]:
                bar = parts.beacons(style, body, level)
                bars[style] = self.add("traffic", "beacons/%s/%s/%s" % (style, shape["key"], level), "beacons", level, bar,
                                       {"key": shape["key"], "style": style}, [mesh], label="beacons-%s-%s" % (style, name))

            attached = {}
            fit = attach.Fit(mesh)
            for part in shape["parts"]:
                piece = attach.build(part, body, fit, level, name)
                attached[part] = self.add(shape["file"], "part/%s/%s/%s" % (part, shape["key"], level), "part", level, piece,
                                          {"key": shape["key"], "style": part}, [mesh], label="part-%s-%s" % (part, name))
            tuning = {}
            if shape["group"] == "player" and level == "full":
                for part, piece in attach.upgrades(body, fit, shape).items():
                    tuning[part] = self.add(shape["file"], "upgrade/%s/%s/full" % (part, shape["key"]), "upgrade", "full", piece,
                                            {"key": shape["key"], "style": part}, [mesh], label="upgrade-%s-%s" % (part, name))

            complete = type(mesh)()
            complete.merge(mesh)
            complete.merge(lights[shape["lights"][0]] if "default" not in lights else lights["default"])
            check.flipped("%s %s" % (name, level), complete)
            if level == "full":
                check.dimensions(name, mesh, shape)
                if not bike:
                    check.holes(name, complete, shape)
            # Worst case of this car as the game can dress it: the biggest lights and, for the player, any rim.
            rims = self.spec["rims"] if shape["group"] == "player" else sorted({"disc", "turbine"})
            tyres = list(self.spec["tires"]) if shape["group"] == "player" else ["standard"]
            count = len(mesh.tris) + max(len(m.tris) for m in lights.values())
            count += max((len(m.tris) for m in bars.values()), default=0)
            # The player's car wears its own parts and every upgrade; an NPC the heaviest set the game can give it.
            worn = shape["dressings"][:1] if shape["group"] == "player" else shape["dressings"]
            count += max(sum(len(attached[p].tris) for p in names) for names in worn)
            count += sum(len(m.tris) for m in tuning.values()) + (2 if tuning else 0)
            # A bike's wheels are drawn from both sides, so it costs four as well.
            count += 4 * (max(len(wheels["rim", s, wheel_level].tris) for s in rims) + max(len(wheels["tire", s, wheel_level].tris) for s in tyres))
            print("[art] %-12s %-4s body %4d, with lights, beacons and wheels %4d triangles" % (name, level, len(mesh.tris), count))
            self.over.append((name, count, shape["group"], level))


def main():
    started = time.time()
    args = options()
    with open(args["spec"], encoding="utf-8") as handle:
        spec = json.load(handle)
    files = args["files"].split(",")
    builder = Builder(spec)
    wheels = builder.wheels()
    for shape in spec["shapes"]:
        if shape["name"] in spec["pilots"]:
            builder.car(shape, wheels)
    for entry in builder.over:
        check.triangles(*entry)
    os.makedirs(args["out"], exist_ok=True)
    report = {"triangles": {}}
    paths = []
    for file in files:
        path = os.path.join(args["out"], file + ".glb")
        glb.write(path, builder.models[file])
        paths.append(path)
        report["triangles"][file] = {name: len(mesh.tris) for name, _, mesh, _, _ in builder.models[file]}
    others = [os.path.join(TOOL, "..", "..", "src", "assets", "models", f + ".glb") for f in ("cars", "traffic") if f not in files]
    check.file_sizes(paths + [p for p in others if os.path.exists(p)])
    with open(args["report"], "w", encoding="utf-8") as handle:
        json.dump(report, handle)
    print("[art] built in %.1f s" % (time.time() - started))
    if "sheet" in args:
        import sheet
        sheet.render(spec, builder.models, args["sheet"], args["sheet-data"], args.get("only"))
        print("[art] sheets done after %.1f s" % (time.time() - started))


main()
