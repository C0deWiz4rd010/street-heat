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


def linear(hex_value):
    value = int(hex_value[1:], 16)
    out = []
    for shift in (16, 8, 0):
        c = ((value >> shift) & 255) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return out


def looks(car):
    """part -> (colour, roughness, metalness, emission, alpha), close to the game's materials."""
    head = linear("#fff6a8")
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

    def car(self, data, level, origin, heading, rim="disc"):
        shape = next(s for s in self.spec["shapes"] if s["name"] == data["shape"])
        look = looks(data)
        key = shape["key"]
        style = "default" if "default" in shape["lights"] else shape["lights"][0]
        add_model(self.by_name["body/%s/%s" % (key, level)], look, origin, heading)
        add_model(self.by_name["lights/%s/%s/%s" % (style, key, level)], look, origin, heading)
        if data.get("beacons"):
            add_model(self.by_name["beacons/%s/%s/%s" % (data["beacons"], key, level)], look, origin, heading)
        add_flat(data["attach"], look, origin, heading)
        for w in shape["wheels"]:
            at = (w["x"], w["y"], w["z"])
            add_model(self.by_name["tire/standard/%s" % level], look, origin, heading, at)
            add_model(self.by_name["rim/%s/%s" % (rim, level)], look, origin, heading, at)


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


def render(spec, models, out, data_file, only=None):
    with open(data_file, encoding="utf-8") as handle:
        data = json.load(handle)
    temp = os.path.join(out, "_tile.png")
    built = Assembled(spec, models)
    cars = [c for c in data["cars"] if not only or only in (c["name"], c["shape"])]
    for car in cars:
        rows = []
        stage()
        built.car(car, "full", (0, 0, 0), 0)
        # Game x < 0 is the car's left side.
        front = shot(temp, (-4.6, 2.7, 5.4), (0, -0.1, 0.1), 26, 800, 520)
        rear = shot(temp, (4.6, 2.7, -5.4), (0, -0.1, -0.1), 26, 800, 520)
        top = shot(temp, (0, 9, -0.01), (0, 0, 0), 33, 320, 520)
        stage()
        look = looks(car)
        add_flat(car["old"] + car["attach"], look, (0, 0, 0), 0)
        old = shot(temp, (-4.6, 2.7, 5.4), (0, -0.1, 0.1), 26, 800, 520)
        rows.append([front, rear, top])
        stage()
        built.car(car, "full", (8.4, 0, 0), math.radians(35))
        built.car(car, "full", (2.8, 0, 0), math.radians(215))
        built.car(car, "lod", (-2.8, 0, 0), math.radians(35))
        add_flat(car["old"] + car["attach"], look, (-8.4, 0, 0), math.radians(35))
        game = game_view(temp)
        rows.append([game])
        rows.append([old])
        save(os.path.join(out, "%s.png" % car["name"]), rows)
        print("[art] sheet %s.png" % car["name"])
    if not only or only.startswith(("tire", "rim")):
        stage()
        look = looks({"paint": "#888888", "trim": "#222222", "accent": "#f7f1de"})
        for i, style in enumerate(spec["rims"]):
            for level, y in (("full", 0.6), ("lod", -0.45)):
                at = ((i - 1.5) * 1.05, y, 0)
                add_model(built.by_name["tire/%s/%s" % ("fat" if i == 2 else "standard", level)], look, at, math.radians(-62))
                add_model(built.by_name["rim/%s/%s" % (style, level)], look, at, math.radians(-62))
        save(os.path.join(out, "wheels.png"), [[shot(temp, (0, 0.8, 6.5), (0, 0.1, 0), 22, 1100, 520)]])
        print("[art] sheet wheels.png")
