"""Contact sheets into tools/blender/out/: per car near front left, near rear right and today's box car for
comparison, then the game camera (24 m up, 62 degrees) with two headings, the LOD and the boxes. Looking at
them is part of building a model; the checks cannot tell a dull car from a good one."""
import json
import math
import os

import bpy
import numpy as np
from mathutils import Vector

NEON = "#2ff3ff"
UPGRADES = ("skirtL", "skirtR", "wing", "postL", "postR", "scoop", "bumper")
# Contact sheets of the attachments: (car, parts) per entry.
PART_SHEETS = {
    "parts-wings": [("needle", ["spoiler"]), ("interceptor", ["spoiler", "doorPanels"]), ("hornet", ["spoilerGT"]),
                    ("comet", ["spoilerGT", "hoodScoop"]), ("mule", ["spoilerGT"])],
    "parts-roof": [("comet", ["roofRack", "lightBar"]), ("wagon", ["surfboard"]), ("wagon", ["roofRack"]), ("serviceVan", ["roofBox"]),
                   ("newsVan", ["newsDish"]), ("taxi", ["taxiSign"]), ("hatchback", ["roofBox"]), ("scarab", ["roofRack", "lightBar"]), ("tide", ["roofRack", "neonBars"])],
    "parts-front": [("comet", ["bullBar"]), ("forge", ["exhaustStacks", "blower"]), ("needle", ["hoodScoop", "exhaustStacks"]),
                    ("mule", ["snorkel", "sideSteps"]), ("wraith", ["bullBar", "hoodScoop"])],
    "parts-sides": [("cruiser", ["doorPanels"]), ("interceptor", ["doorPanels", "spoiler"]), ("wraith", ["edgeGlow"]),
                    ("tide", ["neonBars"]), ("comet", ["fins", "exhaustStacks"]), ("mule", ["fins"])],
}


def linear(hex_value):
    value = int(hex_value[1:], 16)
    out = []
    for shift in (16, 8, 0):
        c = ((value >> shift) & 255) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return out


def looks(car):
    """part -> (colour, roughness, metalness, emission, alpha), close to the game's materials."""
    head = linear(car.get("head", "#fff6a8"))
    return {
        "paint": (linear(car["paint"]), 0.24, 0.36, 0, 1),
        "glass": (linear("#3f5f7a"), 0.08, 0.55, 0, 0.74),
        "trim": (linear(car["trim"]), 0.34, 0.4, 0, 1),
        "dark": (linear("#10151c"), 0.45, 0.25, 0, 1),
        "accent": (linear(car["accent"]), 0.34, 0.4, 0, 1),
        "head": (head, 0.4, 0, 1.8, 1),
        "tail": (linear("#ff394b"), 0.4, 0, 1.2, 1),
        "glow": (linear(NEON), 0.4, 0, 2.5, 1),
        "strip": (linear(car.get("strip", NEON)), 0.4, 0, 1.8, 1),
        "base": (linear(car["accent"]), 0.34, 0.4, 0, 1),
        "red": (linear("#ff344c"), 0.38, 0.25, 1.6, 1),
        "blue": (linear("#326dff"), 0.38, 0.25, 2.2, 1),
        "tire": (linear("#08090a"), 0.9, 0.0, 0, 1),
        "rim": (linear("#c9d2dc"), 0.22, 0.85, 0, 1),
    }


materials = {}


def material(look):
    key = (tuple(look[0]),) + tuple(look[1:])
    if key not in materials:
        color, rough, metal, emit, alpha = look
        m = bpy.data.materials.new("m%d" % len(materials))
        m.use_nodes = True
        tree = m.node_tree
        bsdf = tree.nodes["Principled BSDF"]
        vc = tree.nodes.new("ShaderNodeVertexColor")
        vc.layer_name = "Col"
        mix = tree.nodes.new("ShaderNodeVectorMath")
        mix.operation = "MULTIPLY"
        mix.inputs[1].default_value = color
        tree.links.new(vc.outputs["Color"], mix.inputs[0])
        tree.links.new(mix.outputs[0], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
        bsdf.inputs["Alpha"].default_value = alpha
        if emit:
            tree.links.new(mix.outputs[0], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = emit
        materials[key] = m
    return materials[key]


def to_blender(p):
    return (p[0], -p[2], p[1])


def add_object(part, points, normals, shading, look, origin, heading):
    mesh = bpy.data.meshes.new(part)
    verts = [to_blender(p) for p in points]
    mesh.from_pydata(verts, [], [(i, i + 1, i + 2) for i in range(0, len(verts), 3)])
    colors = mesh.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    for i, a in enumerate(shading):
        colors.data[i].color = (a, a, a, 1)
    if normals:
        mesh.shade_smooth()
        mesh.normals_split_custom_set_from_vertices([to_blender(n) for n in normals])
    mesh.materials.append(material(look))
    obj = bpy.data.objects.new(part, mesh)
    obj.location = to_blender(origin)
    obj.rotation_euler.z = heading
    bpy.context.scene.collection.objects.link(obj)


def add_model(entry, look, origin, heading, offset=(0, 0, 0)):
    mesh, normals, shading = entry[2], entry[3], entry[4]
    grouped = {}
    for (part, points, _, _), corner, values in zip(mesh.tris, normals, shading):
        g = grouped.setdefault(part, ([], [], []))
        g[0].extend(tuple(p[k] + offset[k] for k in range(3)) for p in points)
        g[1].extend(corner)
        g[2].extend(values)
    for part, (points, corner, values) in grouped.items():
        add_object(part, points, corner, values, look[part], origin, heading)


def add_flat(pieces, look, origin, heading):
    for piece in pieces:
        p = piece["positions"]
        points = [tuple(p[i:i + 3]) for i in range(0, len(p), 3)]
        add_object(piece["part"], points, None, [1.0] * len(points), look[piece["part"]], origin, heading)


class Assembled:
    def __init__(self, spec, models):
        self.spec = spec
        self.by_name = {entry[0]: entry for entries in models.values() for entry in entries}

    def car(self, data, level, origin, heading):
        rim, tire = data.get("rim", "disc"), data.get("tire", "standard")
        shape = next(s for s in self.spec["shapes"] if s["name"] == data["shape"])
        look = looks(data)
        key = shape["key"]
        style = data["lights"] if data.get("lights") in shape["lights"] else "default" if "default" in shape["lights"] else shape["lights"][0]
        add_model(self.by_name["body/%s/%s" % (key, level)], look, origin, heading)
        add_model(self.by_name["lights/%s/%s/%s" % (style, key, level)], look, origin, heading)
        if data.get("beacons"):
            add_model(self.by_name["beacons/%s/%s/%s" % (data["beacons"], key, level)], look, origin, heading)
        for part in data.get("parts", []):
            node = "part/%s/%s/%s" % (part, key, level)
            if node in self.by_name:
                add_model(self.by_name[node], look, origin, heading)
        if data.get("upgrades"):
            for part in UPGRADES:
                add_model(self.by_name["upgrade/%s/%s/full" % (part, key)], look, origin, heading)
        wheel_level = "player" if shape["group"] == "player" and level == "full" else level
        for w in shape["wheels"]:
            at = (w["x"], w["y"], w["z"])
            # A bike's wheels are the car wheels scaled down.
            scale = w["radius"] / self.spec["tires"]["standard"]["radius"] if len(shape["wheels"]) == 2 else 1.0
            for name in ("tire/%s/%s" % (tire, wheel_level), "rim/%s/%s" % (rim, wheel_level)):
                entry = self.by_name[name]
                if w["x"] < 0:
                    entry = (entry[0], entry[1], entry[2].turned(), [[(-n[0], n[1], -n[2]) for n in c] for c in entry[3]], entry[4])
                if scale != 1.0:
                    entry = (entry[0], entry[1], entry[2].scaled(scale), entry[3], entry[4])
                add_model(entry, look, origin, heading, at)


def stage():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    materials.clear()
    scene = bpy.context.scene
    ground = material(([0.022, 0.026, 0.036], 0.45, 0.0, 0, 1))
    bpy.ops.mesh.primitive_plane_add(size=300, location=(0, 0, -0.645))
    plane = bpy.context.object
    attribute = plane.data.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    for item in attribute.data:
        item.color = (1, 1, 1, 1)
    plane.data.materials.append(ground)
    # Moonlight plus the cyan and magenta of the neon signs.
    for direction, energy, color in (((5, -6, 9), 2.4, (0.75, 0.83, 1)), ((-8, -3, 4), 1.1, (0.1, 0.85, 1)),
                                     ((8, 3, 4), 1.0, (1, 0.2, 0.6)), ((1, 9, 5), 0.8, (1, 0.82, 0.58))):
        light = bpy.data.lights.new("l", "SUN")
        light.energy = energy
        light.color = color
        light.angle = 0.3
        obj = bpy.data.objects.new("l", light)
        obj.rotation_euler = Vector(direction).to_track_quat("Z", "Y").to_euler()
        scene.collection.objects.link(obj)
    world = bpy.data.worlds.new("w")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.045, 0.065, 0.12, 1)
    camera = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.eevee.taa_render_samples = 12
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = 0.25


def shot(path, position, target, fov, width, height):
    """position/target in game coordinates; fov is vertical, as in three.js."""
    scene = bpy.context.scene
    camera = scene.camera
    camera.location = to_blender(position)
    camera.rotation_euler = (Vector(to_blender(target)) - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.sensor_fit = "VERTICAL"
    camera.data.angle = math.radians(fov)
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(path)
    pixels = np.array(image.pixels[:], dtype=np.float32).reshape(height, width, 4)
    bpy.data.images.remove(image)
    os.remove(path)
    return pixels


def save(path, rows):
    width = max(sum(tile.shape[1] for tile in row) for row in rows)
    canvas = []
    for row in rows:
        height = max(tile.shape[0] for tile in row)
        line = np.zeros((height, width, 4), dtype=np.float32)
        line[:, :, 3] = 1
        x = 0
        for tile in row:
            line[height - tile.shape[0]:, x:x + tile.shape[1]] = tile
            x += tile.shape[1]
        canvas.append(line)
    pixels = np.concatenate(canvas[::-1], axis=0)  # Blender images start at the bottom row
    image = bpy.data.images.new("sheet", width, pixels.shape[0], alpha=True)
    image.pixels = pixels.ravel()
    image.filepath_raw = path
    image.file_format = "PNG"
    image.save()
    bpy.data.images.remove(image)


def game_view(path, position_y=24.0, back=12.8):
    """The game camera at its native pixel scale (720 px tall), cropped to the cars and doubled to look at."""
    fov = math.degrees(2 * math.atan(math.tan(math.radians(28)) * 200 / 720))
    tile = shot(path, (0, position_y, -back), (0, 0, 0), fov, 640, 200)
    return tile.repeat(2, axis=0).repeat(2, axis=1)


def lineup(built, data, out, temp):
    """All player cars side by side in two rows of five, straight from above and as the game camera sees them."""
    players = [c for c in data["cars"] if next(s for s in built.spec["shapes"] if s["name"] == c["shape"])["group"] == "player"]
    stage()
    for i, car in enumerate(players):
        built.car(car, "full", ((2 - i % 5) * 4.2, 0, 3.4 if i < 5 else -3.4), 0)
    above = shot(temp, (0, 42, -0.05), (0, 0, 0), 20.5, 1600, 1100)
    stage()
    for i, car in enumerate(players):
        built.car(car, "full", ((2 - i % 5) * 4.6, 0, 3.6 if i < 5 else -3.6), math.radians(35))
    game = shot(temp, (0, 36, -19.2), (0, 0, 0), 20.5, 1600, 900)
    save(os.path.join(out, "lineup-player.png"), [[above], [game]])
    print("[art] sheet lineup-player.png")


def lineup_traffic(built, data, out, temp):
    """Sedan, taxi and every other traffic shape in two rows, from above and as the game camera sees them: no two
    classes may be mistaken for each other."""
    order = ["sedan", "taxi", "hatchback", "wagon", "limo", "pickup", "tow", "serviceVan", "iceCream", "minibus", "bus", "boxTruck", "dumpTruck", "scooter"]
    by_name = {c["name"]: c for c in data["cars"]}
    images = []
    for heading, position, size, target in ((0, (0, 56, -0.05), (1600, 1000), (0, 0, 0)), (math.radians(40), (0, 44, -23.4), (1600, 900), (0, 0, 0))):
        stage()
        for i, name in enumerate(order):
            built.car(by_name[name], "full", ((3 - i % 7) * 4.6, 0, 5.0 if i < 7 else -5.0), heading)
        images.append([shot(temp, position, target, 21.5, *size)])
    save(os.path.join(out, "lineup-traffic.png"), images)
    print("[art] sheet lineup-traffic.png")


def lineup_police(built, data, out, temp):
    """The police shapes and the boss next to ordinary traffic, from above and from the game camera: police must
    read as police, the unmarked car must not."""
    order = ["cruiser", "interceptor", "pursuit", "swat", "bike", "sedan", "unmarked", "hatchback", "armored", "serviceVan"]
    by_name = {c["name"]: c for c in data["cars"]}
    images = []
    for heading, position, size, target in ((0, (0, 44, -0.05), (1600, 1000), (0, 0, 0)), (math.radians(40), (0, 36, -19.2), (1600, 900), (0, 0, 0))):
        stage()
        for i, name in enumerate(order):
            built.car(by_name[name], "full", ((2 - i % 5) * 4.6, 0, 3.8 if i < 5 else -3.8), heading)
        images.append([shot(temp, position, target, 21.5, *size)])
    save(os.path.join(out, "lineup-police.png"), images)
    print("[art] sheet lineup-police.png")


def part_sheet(built, data, out, temp, name, entries):
    """Each entry from front left and rear right, then all of them from the game camera."""
    by_name = {c["name"]: c for c in data["cars"]}
    cars = [dict(by_name[car], parts=parts) for car, parts in entries]
    rows = []
    for car in cars:
        far = max(1.0, car.get("length", 4.4) / 4.4)
        stage()
        built.car(car, "full", (0, 0, 0), 0)
        front = shot(temp, (-4.4 * far, 2.8 * far, 5.0 * far), (0, 0.1, 0.0), 26, 640, 400)
        rear = shot(temp, (4.4 * far, 2.8 * far, -5.0 * far), (0, 0.1, 0.0), 26, 640, 400)
        rows.append([front, rear])
    rows = [rows[i] + (rows[i + 1] if i + 1 < len(rows) else []) for i in range(0, len(rows), 2)]
    stage()
    for i, car in enumerate(cars):
        built.car(car, "full", (((len(cars) - 1) / 2 - i) * 4.6, 0, 0), math.radians(35))
    fov = math.degrees(2 * math.atan(math.tan(math.radians(28)) * 240 / 720))
    game = shot(temp, (0, 24, -12.8), (0, 0, 0), fov, 260 * len(cars), 240)
    rows.append([game.repeat(2, axis=0).repeat(2, axis=1)] if len(cars) <= 5 else [game])
    stage()
    for i, car in enumerate(cars):
        built.car(car, "lod", (((len(cars) - 1) / 2 - i) * 4.6, 0, 0), math.radians(215))
    game = shot(temp, (0, 24, -12.8), (0, 0, 0), fov, 260 * len(cars), 240)
    rows.append([game.repeat(2, axis=0).repeat(2, axis=1)] if len(cars) <= 5 else [game])
    save(os.path.join(out, "%s.png" % name), rows)
    print("[art] sheet %s.png" % name)


def upgraded(built, data, out, temp, names):
    """Every player car with its own parts and all upgrades: two near shots each, five cars per sheet."""
    by_name = {c["name"]: c for c in data["cars"]}
    players = [s["name"] for s in built.spec["shapes"] if s["group"] == "player"]
    for name in names:
        chunk = players[:5] if name == "upgraded-1" else players[5:]
        rows = []
        for player in chunk:
            car = dict(by_name[player], upgrades=True)
            far = max(1.0, car.get("length", 4.4) / 4.4)
            stage()
            built.car(car, "full", (0, 0, 0), 0)
            rows.append([shot(temp, (-4.4 * far, 2.8 * far, 5.0 * far), (0, 0.0, 0.0), 26, 720, 460),
                         shot(temp, (4.4 * far, 2.8 * far, -5.0 * far), (0, 0.0, 0.0), 26, 720, 460)])
        save(os.path.join(out, "%s.png" % name), rows)
        print("[art] sheet %s.png" % name)


def render(spec, models, out, data_file, only=None):
    with open(data_file, encoding="utf-8") as handle:
        data = json.load(handle)
    temp = os.path.join(out, "_tile.png")
    built = Assembled(spec, models)
    wanted = only.split(",") if only else None
    cars = [c for c in data["cars"] if not wanted or c["name"] in wanted or c["shape"] in wanted]
    for car in cars:
        rows = []
        # Long cars are shot from a little further away.
        far = max(1.0, car.get("length", 4.4) / 4.4)

        def away(x, y, z):
            return (x * far, y * far, z * far)

        stage()
        built.car(car, "full", (0, 0, 0), 0)
        # Game x < 0 is the car's left side.
        front = shot(temp, away(-4.6, 2.7, 5.4), (0, -0.1, 0.1), 26, 800, 520)
        rear = shot(temp, away(4.6, 2.7, -5.4), (0, -0.1, -0.1), 26, 800, 520)
        top = shot(temp, away(0, 9, -0.01), (0, 0, 0), 33, 320, 520)
        # Close-ups from about 4 m: front three-quarter and the flank with the front wheel.
        near = max(0.75, car.get("length", 4.4) / 4.4)
        close = shot(temp, (-3.0 * near, 1.35 * near + 0.3, 4.2 * near), (-0.35, 0.1, 1.25 * near), 34, 800, 520)
        flank = shot(temp, (-4.4 * far, 0.75 * far, 1.0), (0, 0.1, 0.95 if far == 1.0 else 0.0), 30, 800, 520)
        stage()
        look = looks(car)
        add_flat(car["old"] + car["attach"], look, (0, 0, 0), 0)
        old = shot(temp, away(-4.6, 2.7, 5.4), (0, -0.1, 0.1), 26, 800, 520)
        rows.append([front, rear, top])
        stage()
        step = 5.6 * max(1.0, far * 0.82)
        built.car(car, "full", (1.5 * step, 0, 0), math.radians(35))
        built.car(car, "full", (0.5 * step, 0, 0), math.radians(215))
        built.car(car, "lod", (-0.5 * step, 0, 0), math.radians(35))
        add_flat(car["old"] + car["attach"], look, (-1.5 * step, 0, 0), math.radians(35))
        game = game_view(temp, 24.0 * step / 5.6, 12.8 * step / 5.6)
        rows.append([game])
        rows.append([old, close])
        rows.append([flank])
        save(os.path.join(out, "%s.png" % car["name"]), rows)
        print("[art] sheet %s.png" % car["name"])
    if not wanted or "lineup" in wanted:
        lineup(built, data, out, temp)
    if not wanted or "lineup-traffic" in wanted:
        lineup_traffic(built, data, out, temp)
    if not wanted or "lineup-police" in wanted:
        lineup_police(built, data, out, temp)
    for name, entries in PART_SHEETS.items():
        if not wanted or name in wanted:
            part_sheet(built, data, out, temp, name, entries)
    upgraded(built, data, out, temp, [n for n in ("upgraded-1", "upgraded-2") if not wanted or n in wanted])
    if not only or only.startswith(("tire", "rim")):
        stage()
        look = looks({"paint": "#888888", "trim": "#222222", "accent": "#f7f1de"})
        for i, style in enumerate(spec["rims"]):
            for level, y in (("player", 1.75), ("full", 0.78), ("lod", -0.19)):
                at = ((i - 1.5) * 1.05, y, 0)
                add_model(built.by_name["tire/%s/%s" % ("fat" if i == 2 else "standard", level)], look, at, math.radians(-62))
                add_model(built.by_name["rim/%s/%s" % (style, level)], look, at, math.radians(-62))
        save(os.path.join(out, "wheels.png"), [[shot(temp, (0, 0.9, 7.0), (0, 0.75, 0), 26, 1100, 800)]])
        print("[art] sheet wheels.png")
