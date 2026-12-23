# Prototype: people (rigid bones, walk cycle) and one Old Town house, seen close and from the game camera.
import bpy, bmesh, sys, os, math, random
from mathutils import Vector, Matrix
out = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; R = random.Random(4)
mats = {}
def mat(c, rough=.7, emit=0):
    k = (c, rough, emit)
    if k not in mats:
        m = bpy.data.materials.new("m"); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*c, 1); b.inputs["Roughness"].default_value = rough
        if emit: b.inputs["Emission Color"].default_value = (*c, 1); b.inputs["Emission Strength"].default_value = emit
        mats[k] = m
    return mats[k]
tris = {"person": 0, "house": 0, "old": 0}
def put(bm, m, kind, smooth=False, M=Matrix()):
    me = bpy.data.meshes.new("x"); bm.transform(M); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    tris[kind] += sum(len(f.verts)-2 for f in bm.faces); bm.to_mesh(me); bm.free(); me.materials.append(m)
    if smooth: me.shade_smooth()
    o = bpy.data.objects.new("x", me); sc.collection.objects.link(o); return o
def tube(pts, seg=6):
    bm = bmesh.new(); rings = []
    for x, y, z, rx, ry in pts: rings.append([bm.verts.new((x+rx*math.cos(a*2*math.pi/seg), y+ry*math.sin(a*2*math.pi/seg), z)) for a in range(seg)])
    for a, b in zip(rings, rings[1:]):
        for i in range(seg): bm.faces.new((a[i], a[(i+1)%seg], b[(i+1)%seg], b[i]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1]); return bm
def box(c, s, rot=0):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation(c) @ Matrix.Rotation(rot, 4, "Z") @ Matrix.Diagonal((*s, 1))); return bm
SKIN = [(.62,.38,.26),(.32,.18,.11),(.80,.56,.42),(.18,.09,.05)]
def person(x, y, yaw, phase, top, legs, skin, extra=None, scale=1):
    W = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Scale(scale, 4); s = math.sin(phase); k = "person"
    lean = Matrix.Translation((0,0,.95)) @ Matrix.Rotation(-.06, 4, "X") @ Matrix.Translation((0,0,-.95))
    B = W @ Matrix.Translation((0, 0, .03*abs(math.cos(phase)))) @ lean
    put(tube([(0,0,.88,.17,.11),(0,0,1.05,.15,.10),(0,-.01,1.32,.22,.13),(0,0,1.46,.17,.10),(0,0,1.51,.07,.07)], 8), mat(top), k, True, B)
    put(tube([(0,0,1.49,.05,.05),(0,-.01,1.57,.085,.10),(0,-.01,1.68,.10,.115),(0,0,1.78,.05,.06)], 7), mat(skin), k, True, B)
    put(tube([(0,.02,1.64,.108,.118),(0,.02,1.74,.105,.115),(0,.02,1.81,.05,.055)], 7), mat(R.choice([(.03,.02,.02),(.2,.1,.04),(.5,.4,.2)])), k, True, B)
    for sd in (-1, 1):
        a = s*sd*.55; hip = Matrix.Translation((sd*.09, 0, .90)) @ Matrix.Rotation(a, 4, "X"); knee = max(0, -s*sd)*.8
        put(tube([(0,0,-.45,.065,.07),(0,0,0,.09,.10)]), mat(legs), k, True, W @ hip)
        shin = hip @ Matrix.Translation((0,0,-.45)) @ Matrix.Rotation(-knee, 4, "X")
        put(tube([(0,0,-.42,.045,.05),(0,0,0,.065,.07)]), mat(legs), k, True, W @ shin); put(box((0,-.05,-.43), (.09,.26,.08)), mat((.02,.02,.02)), k, False, W @ shin)
        up = extra == "umbrella" and sd == 1
        sh = Matrix.Translation((sd*.235, 0, 1.42)) @ Matrix.Rotation(-1.1 if up else -a*.9, 4, "X")
        put(tube([(0,0,-.30,.045,.045),(0,0,0,.06,.06)]), mat(top), k, True, B @ sh)
        put(tube([(0,0,-.28,.035,.035),(0,0,0,.045,.045)]), mat(top if R.random() < .6 else skin), k, True, B @ sh @ Matrix.Translation((0,0,-.30)) @ Matrix.Rotation(-1.2 if up else -.35, 4, "X"))
    if extra == "umbrella":
        c = R.choice([(.9,.05,.3),(.05,.55,.75),(.85,.6,.05),(.03,.03,.04)]); put(tube([(0,0,2.02,.62,.62),(0,0,2.16,.42,.42),(0,0,2.24,.03,.03)], 8), mat(c, .35), k, False, B @ Matrix.Translation((.12,-.18,0))); put(tube([(0,0,1.3,.012,.012),(0,0,2.2,.012,.012)], 4), mat((.02,.02,.02)), k, False, B @ Matrix.Translation((.12,-.18,0)))
    if extra == "coat": put(tube([(0,0,.55,.26,.20),(0,0,1.0,.18,.13),(0,-.01,1.33,.235,.145)], 8), mat(top), k, True, B)
    if extra == "bag": put(box((.24,.02,.92), (.12,.30,.24)), mat((.25,.08,.03)), k, False, B)
X0 = -9
def ground(): put(box((0,0,-.05), (90,90,.1)), mat((.035,.04,.05), .5), "old"); put(box((0,-3.6,.03), (40,3.4,.1)), mat((.16,.165,.17), .8), "old")
ground(); tris["old"] = 0
# House today: box, roof slab, window quads. House from modules: same footprint and height.
w, d, h = 9.0, 8.0, 9.2; brick = (.16,.055,.04)
def windows(cx, y, faces=("f",)):
    for fl in range(3 if y < 0 else 0):
        for i in range(4):
            on = R.random() < .6; put(box((cx-w/2+1.35+i*2.1, y-.02, 2.0 + 1.6 + fl*2.35 - 1.2), (.85,.03,1.25)), mat((1,.62,.28) if on else (.03,.04,.06), .3, 1.6 if on else 0), "house" if cx > 0 else "old")
def old(cx):
    put(box((cx,2,h/2), (w,d,h)), mat(brick, .85), "old"); put(box((cx,2,h+.17), (w+.9,d+.9,.34)), mat((.02,.025,.03)), "old"); windows(cx, -2.0)
def new(cx):
    H = "house"; fy = -2.0
    put(box((cx,2,h/2), (w,d,h)), mat(brick, .85), H); put(box((cx,2,h+.02), (w-.5,d-.5,.06)), mat((.05,.055,.06), .95), H)
    for sx, sy, lx, ly in ((0,-1,w+.3,.32),(0,1,w+.3,.32),(-1,0,.32,d),(1,0,.32,d)): put(box((cx+sx*w/2, 2+sy*d/2, h+.25), (lx,ly,.7)), mat((.22,.19,.16), .8), H)
    put(box((cx,fy-.12,h-.35), (w+.3,.35,.22)), mat((.26,.22,.18), .8), H); put(box((cx,fy-.08,2.75), (w+.1,.25,.25)), mat((.26,.22,.18), .8), H)
    put(box((cx,fy-.04,1.35), (w-.5,.1,2.4)), mat((.03,.035,.04), .4), H)
    for i, c in enumerate(((1,.55,.2),(.2,.8,1))): put(box((cx-2.2+i*4.4,fy-.10,1.3), (3.2,.05,1.7)), mat(c, .3, 1.2), H)
    for i, c in enumerate(((.55,.04,.06),(.04,.25,.22))):
        for s in range(6):
            bm = bmesh.new(); x = cx-2.2+i*4.4-1.8+s*.6; bm.faces.new([bm.verts.new(p) for p in ((x,fy-.05,2.95),(x+.6,fy-.05,2.95),(x+.6,fy-1.15,2.62),(x,fy-1.15,2.62))]); put(bm, mat(c if s % 2 else (.75,.72,.65)), H)
    windows(cx, fy)
    for fl in range(2):
        z = 4.55+fl*2.35; put(box((cx+2.9,fy-.5,z), (3.0,1.0,.06)), mat((.03,.03,.035), .5), H); put(box((cx+2.9,fy-.98,z+.9), (3.0,.04,.05)), mat((.03,.03,.035)), H)
        for i in range(7): put(box((cx+1.42+i*.49,fy-.98,z+.45), (.03,.03,.9)), mat((.03,.03,.035)), H)
    # Roofscape: water tank, AC units with fan, stair house with light, vents, skylight, laundry line.
    put(tube([(cx-2.6,3.6,h+1.0,.95,.95),(cx-2.6,3.6,h+2.5,.95,.95),(cx-2.6,3.6,h+3.0,.08,.08)], 12), mat((.17,.10,.06), .85), H, False)
    for a in range(4): put(box((cx-2.6+.62*math.cos(a*1.57+.8),3.6+.62*math.sin(a*1.57+.8),h+.5), (.1,.1,1.0)), mat((.05,.05,.055)), H)
    put(box((cx+2.7,4.3,h+1.05), (2.2,2.0,2.1)), mat((.12,.05,.04), .85), H); put(box((cx+2.7,3.27,h+.95), (.9,.06,1.8)), mat((.9,.5,.2), .5, .5), H)
    for i in range(3):
        put(box((cx-.2+i*1.25-1.3,.3,h+.42), (.95,.95,.75)), mat((.33,.35,.37), .5), H); put(tube([(cx-.2+i*1.25-1.3,.3,h+.80,.36,.36),(cx-.2+i*1.25-1.3,.3,h+.84,.36,.36)], 10), mat((.02,.02,.025)), H)
    put(box((cx+2.6,.6,h+.25), (1.7,1.3,.35)), mat((.35,.8,.9), .2, .7), H)
    for i in range(5): put(box((cx-1.4+i*.55,2.4,h+1.05), (.42,.03,.6)), mat(R.choice([(.6,.6,.62),(.5,.1,.12),(.1,.25,.5)])), H)
old(-9); new(9)
kinds = [None, "umbrella", "coat", "bag", None, "umbrella", "umbrella", "coat"]
tops = [(.45,.05,.08),(.05,.12,.3),(.20,.17,.12),(.5,.5,.52),(.05,.25,.2),(.6,.35,.05),(.03,.03,.035),(.3,.05,.3)]
for i in range(8): person(-3.4+i*1.0, -4.0+(i%3)*.55, (-1.57 if i%2 else 1.57)+R.uniform(-.3,.3), i*.8, tops[i], R.choice([(.03,.04,.08),(.02,.02,.02),(.15,.12,.08)]), SKIN[i%4], kinds[i], R.uniform(.92,1.05))
print("TRIS per person", tris["person"]//8, "house today", tris["old"], "house modules", tris["house"])
def light(kind, loc, e, c, size=3, tgt=(0,0,0)):
    l = bpy.data.lights.new("l", kind); l.energy = e; l.color = c
    if kind == "AREA": l.size = size
    o = bpy.data.objects.new("l", l); o.location = loc; o.rotation_euler = (Vector(tgt)-Vector(loc)).to_track_quat("-Z","Y").to_euler(); sc.collection.objects.link(o)
light("SUN", (6,-7,12), 1.7, (.72,.82,1)); light("AREA", (-9,-9,7), 700, (.1,.85,1), 4, (-3,0,0)); light("AREA", (12,-9,7), 700, (1,.2,.6), 4, (6,0,0)); light("AREA", (0,-7,5), 260, (1,.78,.5), 2, (0,-3.5,1))
wd = bpy.data.worlds.new("w"); sc.world = wd; wd.use_nodes = True; wd.node_tree.nodes["Background"].inputs[0].default_value = (.03,.045,.08,1)
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(cam); sc.camera = cam
sc.render.engine = "BLENDER_EEVEE_NEXT"; sc.eevee.taa_render_samples = 16; sc.view_settings.view_transform = "AgX"; sc.render.resolution_x = 1280; sc.render.resolution_y = 720
def shot(name, loc, tgt, fov):
    cam.location = loc; cam.rotation_euler = (Vector(tgt)-Vector(loc)).to_track_quat("-Z","Y").to_euler(); cam.data.sensor_fit = "VERTICAL"; cam.data.angle = math.radians(fov); sc.render.filepath = os.path.join(out, name); bpy.ops.render.render(write_still=True)
shot("people.png", (0,-10.5,2.6), (0,-3,1.0), 26); shot("town-game.png", (0,-15.8,24), (0,-3,0), 56); shot("house.png", (0,-24,19), (0,1,4.5), 40)
