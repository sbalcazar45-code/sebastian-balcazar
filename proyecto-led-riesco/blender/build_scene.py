"""Ground support para pantalla LED 26 x 6 m - Expo Center Espacio Riesco.

Modelo 3D nativo de Blender (bpy 5.x). Unidades en metros, Z arriba.
Uso:
  python3 build_scene.py --hz 8.65 --out ../render --blend ../blender/ground_support_led.blend --glb ../web/modelo.glb
  --hz: altura del eje del header (8.65 = posición final de trim)
  --cams: lista de cámaras a renderizar (hero,front,side,rear,detail,lift)
"""
import argparse
import math
import os
import sys

import bpy  # noqa: I001  (bpy debe importarse antes que bmesh)
import bmesh
from mathutils import Matrix, Vector

ap = argparse.ArgumentParser()
ap.add_argument("--hz", type=float, default=8.65)
ap.add_argument("--out", default="")
ap.add_argument("--blend", default="")
ap.add_argument("--glb", default="")
ap.add_argument("--cams", default="")
ap.add_argument("--samples", type=int, default=96)
ap.add_argument("--res", default="1920x1080")
ap.add_argument("--tex", default=os.path.join(os.path.dirname(__file__), "led_atardeceres.png"))
args = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:])

# ---------------------------------------------------------------- geometría base
TX = [-13.75, -8.25, -2.75, 2.75, 8.25, 13.75]   # ejes de torres (m)
HY = -0.58                                       # eje del header / plano LED (frente a torres)
HZ = args.hz                                     # eje del header
TOWER_TOP = 10.5                                 # tope de truss (base 0.5 + 3+3+3+1)
LED_W, LED_H = 26.0, 6.0
LED_TOP = HZ - 0.65                              # LED cuelga 0.40 m bajo el cordón inferior
LED_BOTTOM = max(LED_TOP - LED_H, 0.25)
CH = 0.225                                       # semiseparación de cordones (truss 50x50)
CHAIN_Y = -0.42

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def col(name, parent=None):
    c = bpy.data.collections.new(name)
    (parent or scene.collection).children.link(c)
    return c


C_STRUCT = col("ESTRUCTURA")
C_HALL = col("SALON")


# ---------------------------------------------------------------- materiales
def mat(name, color, metal=0.0, rough=0.5, emit=None, emit_str=0.0, alpha=1.0, trans=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if trans:
        b.inputs["Transmission Weight"].default_value = trans
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = emit_str
    return m


M_ALU = mat("Aluminio truss", (0.80, 0.82, 0.85), 1.0, 0.28)
M_ALU_DARK = mat("Aluminio cubo", (0.62, 0.64, 0.67), 1.0, 0.35)
M_STEEL = mat("Acero carro", (0.18, 0.19, 0.21), 0.9, 0.4)
M_MOTOR = mat("Motor negro", (0.03, 0.03, 0.035), 0.3, 0.45)
M_CHAIN = mat("Cadena", (0.25, 0.25, 0.26), 1.0, 0.35)
M_SLING = mat("Eslinga redonda", (0.02, 0.02, 0.02), 0.0, 0.8)
M_STRAP = mat("Eslinga viento", (1.0, 0.42, 0.0), 0.0, 0.6)
M_RATCHET = mat("Trinquete", (0.95, 0.75, 0.05), 0.6, 0.4)
M_IBC = mat("IBC estanque", (0.92, 0.93, 0.94), 0.0, 0.25, trans=0.35)
M_WATER = mat("Agua", (0.35, 0.6, 0.85), 0.0, 0.05, trans=0.6)
M_CAGE = mat("Jaula IBC", (0.55, 0.57, 0.6), 1.0, 0.35)
M_PALLET = mat("Pallet", (0.08, 0.08, 0.09), 0.0, 0.7)
M_RUBBER = mat("Goma", (0.02, 0.02, 0.02), 0.0, 0.95)
M_LED_BODY = mat("Gabinete LED", (0.02, 0.02, 0.025), 0.4, 0.5)
M_WOOD = mat("Placa reparto", (0.55, 0.42, 0.28), 0.0, 0.7)
M_PERSON = mat("Escala humana", (0.25, 0.27, 0.3), 0.0, 0.6)

M_LED = bpy.data.materials.new("LED pantalla")
M_LED.use_nodes = True
nt = M_LED.node_tree
bsdf = nt.nodes["Principled BSDF"]
bsdf.inputs["Base Color"].default_value = (0.01, 0.01, 0.01, 1)
bsdf.inputs["Roughness"].default_value = 0.25
if os.path.exists(args.tex):
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(args.tex)
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
else:
    bsdf.inputs["Emission Color"].default_value = (0.2, 0.4, 1, 1)
bsdf.inputs["Emission Strength"].default_value = 6.0

M_FLOOR = bpy.data.materials.new("Piso hormigon")
M_FLOOR.use_nodes = True
fn = M_FLOOR.node_tree
fb = fn.nodes["Principled BSDF"]
noise = fn.nodes.new("ShaderNodeTexNoise")
noise.inputs["Scale"].default_value = 0.6
noise.inputs["Detail"].default_value = 8
ramp = fn.nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].color = (0.16, 0.16, 0.17, 1)
ramp.color_ramp.elements[1].color = (0.30, 0.30, 0.31, 1)
fn.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
fn.links.new(ramp.outputs["Color"], fb.inputs["Base Color"])
rr = fn.nodes.new("ShaderNodeMapRange")
rr.inputs["To Min"].default_value = 0.18
rr.inputs["To Max"].default_value = 0.45
fn.links.new(noise.outputs["Fac"], rr.inputs["Value"])
fn.links.new(rr.outputs["Result"], fb.inputs["Roughness"])

M_WALL = mat("Muro salon", (0.07, 0.075, 0.08), 0.0, 0.9)
M_ROOF = mat("Cercha techo", (0.12, 0.12, 0.13), 0.8, 0.5)


# ---------------------------------------------------------------- utilidades bmesh
class Builder:
    """Acumula tubos/cajas en un bmesh y lo crea como un solo objeto."""

    def __init__(self, name, material, collection, smooth=True):
        self.bm = bmesh.new()
        self.name, self.mat, self.col, self.smooth = name, material, collection, smooth

    def tube(self, a, b, r, seg=8, cap=False):
        a, b = Vector(a), Vector(b)
        d = b - a
        L = d.length
        if L < 1e-6:
            return
        z = d.normalized()
        x = z.orthogonal().normalized()
        y = z.cross(x)
        ring_a, ring_b = [], []
        for i in range(seg):
            t = 2 * math.pi * i / seg
            off = (x * math.cos(t) + y * math.sin(t)) * r
            ring_a.append(self.bm.verts.new(a + off))
            ring_b.append(self.bm.verts.new(b + off))
        for i in range(seg):
            j = (i + 1) % seg
            f = self.bm.faces.new((ring_a[i], ring_a[j], ring_b[j], ring_b[i]))
            f.smooth = self.smooth
        if cap:
            self.bm.faces.new(list(reversed(ring_a)))
            self.bm.faces.new(ring_b)

    def box(self, center, size, rot_z=0.0):
        cx, cy, cz = center
        sx, sy, sz = (s / 2 for s in size)
        rz = Matrix.Rotation(rot_z, 3, "Z")
        vs = []
        for dx, dy, dz in [(-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1),
                           (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)]:
            vs.append(self.bm.verts.new(Vector((cx, cy, cz)) + rz @ Vector((dx * sx, dy * sy, dz * sz))))
        for f in [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]:
            self.bm.faces.new([vs[i] for i in f])

    def done(self, parent=None, origin=None):
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        ob = bpy.data.objects.new(self.name, me)
        me.materials.append(self.mat)
        self.col.objects.link(ob)
        if origin is not None:
            o = Vector(origin)
            me.transform(Matrix.Translation(-o))
            ob.location = o
        if parent is not None:
            ob.parent = parent
        return ob


def empty(name, collection, loc=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    e.location = loc
    collection.objects.link(e)
    return e


def frame(axis):
    """Vectores perpendiculares (v, w) para un truss en dirección axis."""
    axis = Vector(axis).normalized()
    if abs(axis.z) > 0.9:
        return Vector((1, 0, 0)), Vector((0, 1, 0))
    v = Vector((0, 0, 1)).cross(axis).normalized()
    return v, axis.cross(v)


def truss(bld, p0, axis, length, pitch=0.5):
    """Truss cuadrado 50x50: 4 cordones Ø50x3 + diagonales Ø25 + marcos extremos."""
    p0, u = Vector(p0), Vector(axis).normalized()
    v, w = frame(u)
    corners = [v * CH + w * CH, -v * CH + w * CH, -v * CH - w * CH, v * CH - w * CH]
    for c in corners:
        bld.tube(p0 + c, p0 + c + u * length, 0.025, 12)
    n = max(1, round(length / pitch))
    step = length / n
    for k in range(4):
        ca, cb = corners[k], corners[(k + 1) % 4]
        for i in range(n):
            s0, s1 = p0 + u * (i * step), p0 + u * ((i + 1) * step)
            if (i + k) % 2 == 0:
                bld.tube(s0 + ca, s1 + cb, 0.0125, 6)
            else:
                bld.tube(s0 + cb, s1 + ca, 0.0125, 6)
    for e in (p0 + u * 0.03, p0 + u * (length - 0.03)):
        for k in range(4):
            bld.tube(e + corners[k], e + corners[(k + 1) % 4], 0.014, 6)


def cube_block(bld, center):
    """Cubo 50x50: 12 aristas + cruces en caras."""
    c = Vector(center)
    h = CH
    pts = [Vector((sx * h, sy * h, sz * h)) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    for i, a in enumerate(pts):
        for b in pts[i + 1:]:
            if sum(1 for k in range(3) if abs(a[k] - b[k]) > 1e-6) == 1:
                bld.tube(c + a, c + b, 0.03, 12)
    for ax in range(3):
        for sgn in (-1, 1):
            q = [p for p in pts if abs(p[ax] - sgn * h) < 1e-6]
            bld.tube(c + q[0], c + q[3], 0.012, 6)
            bld.tube(c + q[1], c + q[2], 0.012, 6)


# ---------------------------------------------------------------- objetos agrupados
G_BASE = empty("G_BASES", C_STRUCT)
G_TOWER = empty("G_TORRES", C_STRUCT)
G_HEAD = empty("G_CABEZALES_MOTORES", C_STRUCT)
G_MOVE = empty("G_HEADER_MOVIL", C_STRUCT, (0, 0, 0))
G_GUY = empty("G_VIENTOS_IBC", C_STRUCT)

base_truss = Builder("Bases_outriggers", M_ALU, C_STRUCT)
base_cubes = Builder("Bases_cubos", M_ALU_DARK, C_STRUCT)
plates = Builder("Placas_reparto", M_WOOD, C_STRUCT, smooth=False)
feet = Builder("Niveladores", M_STEEL, C_STRUCT)
towers = Builder("Torres_truss", M_ALU, C_STRUCT)
heads = Builder("Soportes_porta_motor", M_STEEL, C_STRUCT, smooth=False)
motors = Builder("Motores_2t", M_MOTOR, C_STRUCT)
chainbags = Builder("Bolsas_cadena", M_SLING, C_STRUCT)
sleeves = Builder("Carros_truss", M_STEEL, C_STRUCT, smooth=False)
hcubes = Builder("Header_cubos", M_ALU_DARK, C_STRUCT)
header = Builder("Header_truss", M_ALU, C_STRUCT)
bumpers = Builder("LED_bumpers", M_MOTOR, C_STRUCT, smooth=False)
slings = Builder("LED_eslingas", M_SLING, C_STRUCT)

for x in TX:
    # Base: cubo + outriggers (2 m adelante/atrás, 1 m lados) + placas de reparto
    cube_block(base_cubes, (x, 0, 0.25))
    for (dx, dy, L) in [(0, -1, 2.0), (0, 1, 2.0), (-1, 0, 1.0), (1, 0, 1.0)]:
        truss(base_truss, (x + dx * 0.25, dy * 0.25, 0.25), (dx, dy, 0), L)
        ex, ey = x + dx * (0.25 + L - 0.15), dy * (0.25 + L - 0.15)
        feet.tube((ex, ey, 0.0), (ex, ey, 0.05), 0.06, 12, cap=True)
    plates.box((x, 0, 0.009), (1.2, 1.2, 0.018))
    # Torre 3+3+3+1
    z = 0.5
    for L in (3, 3, 3, 1):
        truss(towers, (x, 0, z), (0, 0, 1), L)
        z += L
    # Soporte porta motor (cabezal) con brazo frontal
    heads.box((x, 0, TOWER_TOP + 0.015), (0.62, 0.62, 0.03))
    heads.box((x, -0.30, TOWER_TOP + 0.08), (0.12, 0.70, 0.10))
    heads.box((x - 0.07, -0.42, TOWER_TOP - 0.02), (0.015, 0.12, 0.12))
    heads.box((x + 0.07, -0.42, TOWER_TOP - 0.02), (0.015, 0.12, 0.12))
    # Motor 2 t (gancho arriba)
    motors.tube((x, CHAIN_Y, TOWER_TOP - 0.05), (x, CHAIN_Y, TOWER_TOP - 0.16), 0.03, 8)
    motors.box((x, CHAIN_Y, TOWER_TOP - 0.40), (0.30, 0.26, 0.46))
    motors.tube((x - 0.18, CHAIN_Y, TOWER_TOP - 0.40), (x + 0.18, CHAIN_Y, TOWER_TOP - 0.40), 0.11, 16, cap=True)
    chainbags.tube((x + 0.26, CHAIN_Y, TOWER_TOP - 0.55), (x + 0.26, CHAIN_Y, TOWER_TOP - 1.05), 0.09, 12, cap=True)

# Partes móviles (carro + cubo + header + LED) referidas a HZ
for x in TX:
    s = 0.33
    for sy in (-1, 1):
        for sx in (-1, 1):
            sleeves.box((x + sx * s, sy * s, HZ), (0.06, 0.06, 0.60))
    for zz in (HZ - 0.27, HZ + 0.27):
        sleeves.box((x, -s, zz), (0.72, 0.06, 0.06))
        sleeves.box((x, s, zz), (0.72, 0.06, 0.06))
        sleeves.box((x - s, 0, zz), (0.06, 0.72, 0.06))
        sleeves.box((x + s, 0, zz), (0.06, 0.72, 0.06))
    sleeves.box((x, -s - 0.005, HZ), (0.62, 0.02, 0.56))          # placa frontal de conexión
    sleeves.box((x, CHAIN_Y + 0.03, HZ + 0.34), (0.02, 0.14, 0.10))  # oreja de izaje
    cube_block(hcubes, (x, HY, HZ))

for a, b in zip(TX[:-1], TX[1:]):
    truss(header, (a + 0.25, HY, HZ), (1, 0, 0), 3.0)
    truss(header, (a + 3.25, HY, HZ), (1, 0, 0), 2.0)

n_bump = 26
for i in range(n_bump):
    cx = -LED_W / 2 + 0.5 + i
    bumpers.box((cx, HY, LED_TOP + 0.04), (0.98, 0.08, 0.08))
    for off in (-0.3, 0.3):
        slings.tube((cx + off, HY, LED_TOP + 0.08), (cx + off, HY - CH, HZ - CH - 0.02), 0.012, 6)
        slings.tube((cx + off, HY, LED_TOP + 0.08), (cx + off, HY + CH, HZ - CH - 0.02), 0.012, 6)

for b, p in [(base_truss, G_BASE), (base_cubes, G_BASE), (plates, G_BASE), (feet, G_BASE),
             (towers, G_TOWER), (heads, G_HEAD), (motors, G_HEAD), (chainbags, G_HEAD),
             (sleeves, G_MOVE), (hcubes, G_MOVE), (header, G_MOVE), (bumpers, G_MOVE), (slings, G_MOVE)]:
    b.done(parent=p)

# Cadenas: un objeto por motor, origen arriba (se escala en Z en el visor)
for i, x in enumerate(TX):
    top = TOWER_TOP - 0.63
    bot = HZ + 0.39
    cb = Builder(f"Cadena_{i + 1}", M_CHAIN, C_STRUCT)
    cb.tube((x, CHAIN_Y, top), (x, CHAIN_Y, bot), 0.008, 6)
    cb.box((x, CHAIN_Y, bot - 0.06), (0.05, 0.03, 0.12))
    cb.done(parent=G_HEAD, origin=(x, CHAIN_Y, top))

# Pantalla LED (origen en el borde superior, para escalar mientras se cuelga)
led_h = LED_TOP - LED_BOTTOM
led_body = Builder("LED_gabinetes", M_LED_BODY, C_STRUCT, smooth=False)
led_body.box((0, HY + 0.02, LED_TOP - led_h / 2), (LED_W, 0.09, led_h))
led_body.done(parent=G_MOVE, origin=(0, HY, LED_TOP))
me = bpy.data.meshes.new("LED_frente")
bm = bmesh.new()
y = HY - 0.04
v = [bm.verts.new(p) for p in [(-LED_W / 2, y, LED_TOP - led_h), (LED_W / 2, y, LED_TOP - led_h),
                               (LED_W / 2, y, LED_TOP), (-LED_W / 2, y, LED_TOP)]]
f = bm.faces.new(v)
uv = bm.loops.layers.uv.new()
vis = led_h / LED_H
for loop, (uu, vv) in zip(f.loops, [(0, 1 - vis), (1, 1 - vis), (1, 1), (0, 1)]):
    loop[uv].uv = (uu, vv)
bm.to_mesh(me)
bm.free()
me.materials.append(M_LED)
led = bpy.data.objects.new("LED_frente", me)
C_STRUCT.objects.link(led)
me.transform(Matrix.Translation(-Vector((0, HY, LED_TOP))))
led.location = (0, HY, LED_TOP)
led.parent = G_MOVE

# ---------------------------------------------------------------- vientos + IBC
GUY_Z = TOWER_TOP - 0.3
guys = []
for x in TX[1:-1]:
    guys.append(((x, 0.25, GUY_Z), Vector((0, 1, 0))))
for x in (TX[0], TX[-1]):
    s = 1 if x > 0 else -1
    guys.append(((x + s * 0.25, 0.25, GUY_Z), Vector((s, 1, 0)).normalized()))
    guys.append(((x + s * 0.25, -0.25, GUY_Z), Vector((s, -1, 0)).normalized()))

straps = Builder("Vientos_eslinga", M_STRAP, C_STRUCT)
ratchets = Builder("Trinquetes", M_RATCHET, C_STRUCT, smooth=False)
tanks = Builder("IBC_estanques", M_IBC, C_STRUCT, smooth=False)
water = Builder("IBC_agua", M_WATER, C_STRUCT, smooth=False)
cages = Builder("IBC_jaulas", M_CAGE, C_STRUCT)
pallets = Builder("IBC_pallets", M_PALLET, C_STRUCT, smooth=False)
rubber = Builder("IBC_goma", M_RUBBER, C_STRUCT, smooth=False)
for top, d in guys:
    top = Vector(top)
    anchor = Vector((top.x, top.y, 0.12)) + d * 8.0
    ibc = anchor + d * 0.62
    ang = math.atan2(d.y, d.x) + math.pi / 2
    straps.tube(top, anchor, 0.014, 6)
    r = top.lerp(anchor, 0.86)
    ratchets.box(r, (0.10, 0.10, 0.10), ang)
    rubber.box((ibc.x, ibc.y, 0.005), (1.35, 1.15, 0.01), ang)
    pallets.box((ibc.x, ibc.y, 0.085), (1.2, 1.0, 0.15), ang)
    tanks.box((ibc.x, ibc.y, 0.68), (1.12, 0.92, 1.02), ang)
    water.box((ibc.x, ibc.y, 0.61), (1.08, 0.88, 0.86), ang)
    rz = Matrix.Rotation(ang, 3, "Z")
    c0 = Vector((ibc.x, ibc.y, 0))
    for gx in range(-3, 4):
        for sy in (-1, 1):
            p = c0 + rz @ Vector((gx * 0.19, sy * 0.48, 0))
            cages.tube((p.x, p.y, 0.16), (p.x, p.y, 1.2), 0.008, 6)
    for gy in range(-2, 3):
        for sx in (-1, 1):
            p = c0 + rz @ Vector((sx * 0.58, gy * 0.24, 0))
            cages.tube((p.x, p.y, 0.16), (p.x, p.y, 1.2), 0.008, 6)
    for hz in (0.18, 0.5, 0.85, 1.19):
        q = [c0 + rz @ Vector(v) for v in [(-0.58, -0.48, 0), (0.58, -0.48, 0), (0.58, 0.48, 0), (-0.58, 0.48, 0)]]
        for i in range(4):
            cages.tube((q[i].x, q[i].y, hz), (q[(i + 1) % 4].x, q[(i + 1) % 4].y, hz), 0.009, 6)
for b in (straps, ratchets, tanks, water, cages, pallets, rubber):
    b.done(parent=G_GUY)

# ---------------------------------------------------------------- salón (solo render)
fl = Builder("Piso", M_FLOOR, C_HALL, smooth=False)
fl.box((0, 0, -0.05), (140, 100, 0.1))
fl.done()
wl = Builder("Muros", M_WALL, C_HALL, smooth=False)
wl.box((0, 30, 8), (140, 0.4, 16))
wl.box((-60, 0, 8), (0.4, 100, 16))
wl.box((60, 0, 8), (0.4, 100, 16))
wl.done()
rf = Builder("Cerchas_techo", M_ROOF, C_HALL)
for yy in range(-40, 31, 8):
    rf.tube((-60, yy, 14.5), (60, yy, 14.5), 0.18, 8)
for xx in range(-56, 57, 8):
    rf.tube((xx, -45, 14.8), (xx, 30, 14.8), 0.10, 6)
rf.done()
person = Builder("Escala_1_75m", M_PERSON, C_HALL)
for px_, py_ in [(-5.5, -4.0), (4.0, -5.5)]:
    person.tube((px_, py_, 0.0), (px_, py_, 1.45), 0.19, 12, cap=True)
    person.tube((px_, py_, 1.55), (px_, py_, 1.76), 0.11, 12, cap=True)
person.done()

# ---------------------------------------------------------------- luz y cámaras
world = bpy.data.worlds.new("Mundo")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.010, 0.011, 0.014, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0


def light(name, kind, loc, energy, size=1.0, rot=(0, 0, 0), color=(1, 1, 1)):
    ld = bpy.data.lights.new(name, kind)
    ld.energy = energy
    ld.color = color
    if kind == "AREA":
        ld.size = size
    ob = bpy.data.objects.new(name, ld)
    ob.location = loc
    ob.rotation_euler = rot
    C_HALL.objects.link(ob)
    return ob


for xx in range(-48, 49, 16):
    for yy in (-24, -8, 8, 22):
        light(f"Techo_{xx}_{yy}", "AREA", (xx, yy, 14.0), 220, 2.5, color=(1.0, 0.96, 0.9))
light("Key", "AREA", (-14, -18, 12), 2600, 8, rot=(math.radians(55), 0, math.radians(-35)))
light("Rim", "AREA", (10, 16, 13), 2200, 6, rot=(math.radians(-50), 0, math.radians(150)), color=(0.8, 0.88, 1.0))


def cam(name, loc, target, lens=35, ortho=None):
    cd = bpy.data.cameras.new(name)
    if ortho:
        cd.type = "ORTHO"
        cd.ortho_scale = ortho
    else:
        cd.lens = lens
    cd.clip_end = 400
    ob = bpy.data.objects.new(name, cd)
    ob.location = loc
    d = Vector(target) - Vector(loc)
    ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    C_HALL.objects.link(ob)
    return ob


CAMS = {
    "hero": cam("CAM_hero", (-21, -27, 2.4), (0.5, 0, 5.2), 30),
    "front": cam("CAM_frente", (0, -60, 5.6), (0, 0, 5.6), ortho=33),
    "side": cam("CAM_lateral", (50, -1.0, 5.4), (0, -1.0, 5.4), ortho=24),
    "rear": cam("CAM_trasera", (22, 26, 8.5), (0, 1.5, 4.0), 28),
    "detail": cam("CAM_detalle", (-17.2, -5.5, 10.4), (-13.75, -0.3, 9.25), 32),
    "lift": cam("CAM_izaje", (-19, -24, 3.0), (0.5, 0, 4.5), 30),
}

# ---------------------------------------------------------------- render
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = args.samples
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 6
w, h = (int(v) for v in args.res.split("x"))
scene.render.resolution_x, scene.render.resolution_y = w, h
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.render.image_settings.file_format = "PNG"
scene.unit_settings.system = "METRIC"

if args.blend:
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(args.blend))
    print("blend ->", args.blend)

if args.glb:
    for ob in bpy.data.objects:
        ob.select_set(False)
    for ob in C_STRUCT.all_objects:
        ob.select_set(True)
    glb = os.path.splitext(os.path.abspath(args.glb))[0] + ".glb"
    bpy.ops.export_scene.gltf(filepath=glb, use_selection=True,
                              export_format="GLB", export_apply=True, export_yup=True,
                              export_materials="EXPORT", export_image_format="NONE")
    if not args.glb.endswith(".glb"):
        # glTF embebido en un .json (el visor web no puede servir .glb)
        import base64
        import json
        import struct
        data = open(glb, "rb").read()
        jlen = struct.unpack_from("<I", data, 12)[0]
        gltf = json.loads(data[20:20 + jlen])
        bin_chunk = data[20 + jlen + 8:]
        gltf["buffers"][0]["uri"] = "data:application/octet-stream;base64," + base64.b64encode(bin_chunk).decode()
        json.dump(gltf, open(os.path.abspath(args.glb), "w"), separators=(",", ":"))
        os.remove(glb)
    print("gltf ->", args.glb)

if args.out and args.cams:
    os.makedirs(args.out, exist_ok=True)
    for key in args.cams.split(","):
        if key == "side":
            scene.render.resolution_x, scene.render.resolution_y = 1600, 1200
        else:
            scene.render.resolution_x, scene.render.resolution_y = w, h
        scene.camera = CAMS[key]
        scene.render.filepath = os.path.join(os.path.abspath(args.out), f"{key}.png")
        bpy.ops.render.render(write_still=True)
        print("render ->", scene.render.filepath)
