"""사이버 오피스 7a·7b. Blender 내부에서 실행한다. 명령은 같은 폴더의 README 참고."""

import argparse
import json
import random
import sys
from math import cos, pi, sin, sqrt
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

parser = argparse.ArgumentParser()
parser.add_argument("phase", choices=["day", "evening"])
parser.add_argument("output", type=Path)
parser.add_argument("--blend", action="store_true", help="전체 장면을 .blend로도 저장")
modes = parser.add_mutually_exclusive_group()
modes.add_argument("--breaks", action="store_true", help="커피 휴식 동작과 빈 잔받침을 렌더")
modes.add_argument("--studio", action="store_true", help="노을 전망실의 역할별 자세와 보행 렌더")
modes.add_argument("--sprites", action="store_true", help="배경 대신 각 자리에서 직원만 렌더")
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
evening = args.phase == "evening"
output = args.output.resolve()
output.mkdir(parents=True, exist_ok=True)


# 장면 좌표(1단위 = 1cm) → 1배 viewBox. iso(0,0) = (560,150).
# Blender 세계 좌표에서만 y축의 부호가 바뀐다.
def project(x: float, y: float, z: float = 0) -> dict[str, float]:
    return {"x": round(560 + (x - y) * sqrt(3) / 2, 1), "y": round(150 + (x + y) / 2 - z, 1)}


anchors = {}
seats = {}
foreground = set()
in_front = False

random.seed(17)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 24
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 5
scene.cycles.diffuse_bounces = 3
scene.cycles.glossy_bounces = 2
scene.cycles.sample_clamp_indirect = 3
scene.cycles.use_adaptive_sampling = False
scene.render.film_transparent = True
scene.render.resolution_x = 2020
scene.render.resolution_y = 1580
scene.render.resolution_percentage = 100
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.file_format = "PNG"
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - High Contrast"
scene.world = bpy.data.worlds.new("Soft sky")
world = scene.world.node_tree.nodes.get("Background")
world.inputs[0].default_value = (0.45, 0.53, 0.8, 1) if evening else (0.94, 0.94, 1, 1)
world.inputs[1].default_value = 0.18 if evening else 0.43


def vec(x, y, z):
    return Vector((x * 0.01, -y * 0.01, z * 0.01))


def seat_at(key, x, y, z=0):
    anchors[key] = project(x, y, z)
    seats[key] = vec(x, y, z)


# 30도 축 정투영. 화면 중앙에서 방 뒷모서리까지의 차이는 (-110, -290)px.
cam = bpy.data.cameras.new("30 degree axonometric")
camera = bpy.data.objects.new("Camera", cam)
scene.collection.objects.link(camera)
scene.camera = camera
cam.type = "ORTHO"
cam.ortho_scale = 20.2 / sqrt(6)
d = Vector((1, -1, 1)).normalized()
camera.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
camera.location = 20 * d + camera.rotation_euler.to_matrix() @ Vector((1.10 / sqrt(6), -2.90 / sqrt(6), 0))


def color(h):
    return (*tuple(((int(h[i:i + 2], 16) / 255 + 0.055) / 1.055) ** 2.4 for i in [0, 2, 4]), 1)


def material(n, h, rough=0.62, met=0, tex=None, emit=None):
    m = bpy.data.materials.new(n)
    nt = m.node_tree
    p = nt.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = color(h)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = met
    if emit:
        p.inputs["Emission Color"].default_value = color(emit[0])
        p.inputs["Emission Strength"].default_value = emit[1]
    if tex:
        (scale, contrast, strength) = tex
        coord = nt.nodes.new("ShaderNodeTexCoord")
        multiply = nt.nodes.new("ShaderNodeVectorMath")
        multiply.operation = "MULTIPLY"
        multiply.inputs[1].default_value = scale
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 1
        noise.inputs["Detail"].default_value = 2.4
        noise.inputs["Distortion"].default_value = 0.35
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        for i in range(2):
            el = ramp.color_ramp.elements[i]
            el.position = 0.25 + 0.5 * i
            el.color = (*tuple(k * (1 + contrast * (2 * i - 1)) for k in color(h)[:3]), 1)
        link = nt.links.new
        link(coord.outputs["Object"], multiply.inputs[0])
        link(multiply.outputs[0], noise.inputs[0])
        link(noise.outputs[0], ramp.inputs[0])
        link(ramp.outputs[0], p.inputs["Base Color"])
        if strength:
            bump = nt.nodes.new("ShaderNodeBump")
            bump.inputs["Strength"].default_value = strength
            bump.inputs["Distance"].default_value = 0.003
            link(noise.outputs[0], bump.inputs["Height"])
            link(bump.outputs[0], p.inputs["Normal"])
    return m


def oak(h):
    return material("Honey oak", h, tex=((2, 42, 37), 0.17, 0.085))


wall = material("Chalk", "f8f0e4")
cap = material("Porcelain", "fff9ee")
trim = material("Linen", "e6d6c3")
light = oak("deae76")
wood = oak("ce905e")
amber = oak("ac6842")
dark = oak("734632")
walnut = oak("895138")
sand = material("Biscuit", "efdac1")
sage = material("Sage enamel", "779d80")
pine = material("Juniper", "527668")
green = material("Sage felt", "749977", tex=((120, 120, 120), 0.12, 0.15))
terra = material("Clay", "c56548")
brass = material("Brushed brass", "da9b56", 0.35, 0.53)
cork = material("Cork", "c18348", tex=((125, 125, 125), 0.56, 0.5))
ink = material("Graphite", "30353b", 0.46)
black = material("Charcoal", "1a1e25", 0.55)
screen = material("Off glass", "202932", 0.39)
grey = material("Pewter", "4b5359", 0.48)


def finish(o, m, b=0, seg=4):
    if in_front:
        foreground.add(o)
    o.data.materials.append(m)
    o.name = m.name
    if b:
        mod = o.modifiers.new("Soft edges", "BEVEL")
        mod.width = 0.01 * b
        mod.segments = seg
        mod.limit_method = "ANGLE"
        mod.harden_normals = True
        mod = o.modifiers.new("Normals", "WEIGHTED_NORMAL")
        mod.keep_sharp = True
    return o


def mesh(pos, verts, faces, m, b=0):
    data = bpy.data.meshes.new(m.name)
    data.from_pydata(verts, [], faces)
    data.update()
    o = bpy.data.objects.new(m.name, data)
    scene.collection.objects.link(o)
    o.location = vec(*pos)
    return finish(o, m, b)


def box(x, y, z, w, length, h, m, b=1, r=0, axis="z"):
    if axis == "x":
        w, length, h = length, h, w
    if axis == "y":
        w, length, h = w, h, length
    if not r:
        points = [(-w / 2, -length / 2), (w / 2, -length / 2), (w / 2, length / 2), (-w / 2, length / 2)]
    else:
        r = min(r, w / 2 - 0.01, length / 2 - 0.01)
        points = [
            (i * (w / 2 - r) + r * cos(a), j * (length / 2 - r) + r * sin(a))
            for k, (i, j) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)])
            for a in [(k + t / 10) * pi / 2 for t in range(11)]
        ]
    N = len(points)
    verts = [(0.01 * u, 0.01 * v, 0.01 * t) for t in [-h / 2, h / 2] for u, v in points]
    faces = [list(reversed(range(N))), list(range(N, 2 * N))] + [
        (k, (k + 1) % N, (k + 1) % N + N, k + N) for k in range(N)
    ]
    o = mesh((x, y, z), verts, faces, m, b)
    if axis == "x":
        o.rotation_euler = Matrix(((0, 0, 1), (1, 0, 0), (0, 1, 0))).to_euler()
    if axis == "y":
        o.rotation_euler.x = pi / 2
    if r:
        for f in list(o.data.polygons)[2:]:
            f.use_smooth = True
    return o


def tube(a, c, r, m, b=0.35, top=None, n=48):
    u, v = vec(*a), vec(*c)
    bpy.ops.mesh.primitive_cone_add(
        vertices=n,
        radius1=0.01 * r,
        radius2=0.01 * (top if top is not None else r),
        depth=(u - v).length,
        location=(u + v) / 2,
    )
    o = bpy.context.object
    o.rotation_euler = (v - u).to_track_quat("Z", "Y").to_euler()
    for f in o.data.polygons:
        f.use_smooth = len(f.vertices) == 4
    return finish(o, m, b)


def cyl(x, y, z, r, h, m, b=0.35, top=None, n=48):
    return tube((x, y, z - h / 2), (x, y, z + h / 2), r, m, b, top, n)


def ball(x, y, z, w, length, h, m):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20, location=vec(x, y, z))
    o = bpy.context.object
    o.scale = (0.005 * w, 0.005 * length, 0.005 * h)
    for p in o.data.polygons:
        p.use_smooth = True
    return finish(o, m)


def lathe(x, y, z, profile, m, N=72):
    verts = [
        (0.01 * r * cos(t * 2 * pi / N), 0.01 * r * sin(t * 2 * pi / N), 0.01 * h) for r, h in profile for t in range(N)
    ]
    faces = [
        (i * N + j, i * N + (j + 1) % N, (i + 1) * N + (j + 1) % N, (i + 1) * N + j)
        for i in range(len(profile) - 1)
        for j in range(N)
    ]
    o = mesh((x, y, z), verts, faces, m)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


# Floor, cap and shell
box(305, 245, -14, 630, 510, 20, light, 2)
box(305, 245, -20, 629, 509, 8, wood, 1.8)
boards = [oak(h) for h in ["e1bd98", "deba94", "e6c099", "e8c59f", "eacaab", "eac7a2", "ddb895"]]
for j in range(20):
    x = 0
    while x < 620:
        end = x + random.uniform(145, 225) if x else random.uniform(52, 209)
        if end > 575:
            end = 620
        box((end + x) / 2, 12.5 + j * 25, -2.25, end - x - 0.14, 24.86, 4.5, random.choice(boards), 0.56)
        x = end
box(-5, 245, 112, 10, 510, 234, wall, 0.9)
box(-5, 245, 228.5, 11, 510, 3, cap, 0.65)
box(310, -5, 228.5, 620, 11, 3, cap, 0.65)
# 유리 면 없이 창틀만 모델링한다. 투명 구멍보다 넓은 SVG 하늘 영역.
anchors["window"] = [project(x, 0, z) for x, z in [(73, 218), (566, 218), (566, 65), (73, 65)]]
anchors["outline"] = [
    project(*p)
    for p in [(-10, 500, -24), (-10, 500, 230), (-10, -10, 230), (620, -10, 230), (620, -10, -24), (620, 500, -24)]
]
for x, w, z, h in [(310, 620, 33, 76), (310, 620, 215, 26), (39, 78, 136.5, 131), (585, 70, 136.5, 131)]:
    box(x, -5, z, w, 10, h, wall, 0)
box(314, -4, 201, 478, 15, 6, light, 0.9)
box(314, -4, 73, 478, 15, 6, light, 0.9)
for i in range(7):
    box(79.5 + i * 469 / 6, -4, 137, 6 if i in (0, 6) else 4.5, 14, 124, light, 0.7)
box(314, -4, 167, 470, 13, 4.2, light, 0.65)
box(314, 1, 70, 489, 25, 5.5, light, 1.6, 3.5)
box(1.4, 250, 6, 3, 500, 12, trim, 0.75)
box(310, 1.4, 6, 620, 3, 12, trim, 0.75)
# 게시판 안쪽 평면과 눈금만 있는 시계
anchors["done-board"] = [project(11, y, z) for y, z in [(450, 184), (246, 184), (246, 90), (450, 90)]]
box(4, 348, 137, 8, 236, 122, wood, 1.6, 11, "x")
box(8.3, 348, 137, 3, 232, 118, light, 1.2, 10, "x")
box(10, 348, 137, 1.4, 219, 105, amber, 0.45, 6, "x")
box(10.6, 348, 137, 1.1, 216, 102, cork, 0.45, 5, "x")
tube((0.5, 174, 157), (9, 174, 157), 34, pine, 1.7, n=96)
tube((9, 174, 157), (10, 174, 157), 30, brass, 0.4, n=96)
tube((10, 174, 157), (11, 174, 157), 28.5, cap, 0.45, n=96)
for i in range(12):
    a = i * pi / 6
    tube(
        (11.3, 174 + 22 * cos(a), 157 + 22 * sin(a)),
        (11.3, 174 + 25.4 * cos(a), 157 + 25.4 * sin(a)),
        0.78,
        wood,
        0.3,
        n=12,
    )
# 서버 상태는 SVG가 표시한다.
seat_at("manager", 69, 127)
anchors["server-led"] = [project(71, 61, 22 + j * 17.8) for j in range(1, 7)]
x, y = 36, 80
box(x, y, 4, 51, 62, 8, black, 2)
box(x, y, 84, 60, 71, 158, ink, 3.6)
box(66, y, 84, 3, 64, 148, black, 1.2)
for j in range(8):
    z = 22 + j * 17.8
    box(68, y, z, 3, 59, 15.5, grey, 1)
    box(69.7, y + 2, z, 1.7, 44, 10, black, 0.6)
    for t in [-3, 0, 3]:
        box(70.6, y + 2, z + t, 0.8, 42, 0.95, ink, 0.18)
    for i in [-1, 1]:
        box(70.3, y + 26 * i, z, 2.7, 2.6, 9, ink, 0.9)
for i in range(6):
    box(x, y + 35.5, 130 + 3.4 * i, 37, 1, 1.55, black, 0.4)


def chair(x, y, m=green):
    cyl(x, y, 15, 3, 23, ink)
    for j in range(5):
        a = 2 * pi * j / 5
        dx, dy = 15 * cos(a), 15 * sin(a)
        tube((x, y, 8), (x + dx, y + dy, 4.9), 1.7, grey, 0.6)
        ball(x + dx, y + dy, 2.8, 5.8, 5.8, 5.8, ink)
    box(x, y, 29, 42, 35, 9, m, 3.7, 8)
    box(x, y + 15, 39, 39, 8, 24, m, 3.4, 7, "y")


def monitor(x, y, z):
    box(x, y, z + 1.3, 26, 16, 2.6, grey, 1, 3)
    box(x, y - 2, z + 12, 7, 4, 22, grey, 1.5)
    box(x, y, z + 30, 62, 5, 39, ink, 1.4, 3.2, "y")
    box(x, y + 2.52, z + 30.5, 58, 0.52, 34.5, screen, 0.21, 1.65, "y")
    box(x - 1, y + 22, z + 0.93, 37, 12, 1.86, sand, 0.64, 1.9)
    for i in range(3):
        box(x - 1, y + 18 + i * 2.4, z + 1.96, 33, 1.48, 0.53, cap, 0.24)
    box(x - 1, y + 25.5, z + 1.96, 16, 1.7, 0.53, cap, 0.24)
    ball(x + 25, y + 22, z + 1.4, 6, 9, 4, cap)


def desk(x, y, seat):
    lead = seat == "lead"
    w = 148 if lead else 122
    z = 59
    box(x, y, z - 3.4, w, 61, 6.8, light, 2, 5)
    box(x, y - 20, 40, w - 13, 5, 24, wood, 1)
    for side in [-1, 1]:
        xx = x + side * (w / 2 - 19)
        if side == 1 or lead:
            box(xx, y, 3, 24, 45, 6, wood, 1)
            box(xx, y, 28, 28, 49, 48, wood, 1.8)
            for t, h in [(16, 20), (33, 12), (46, 11)]:
                box(xx, y + 25, t, 26, 3, h, light, 1.1)
                box(xx, y + 27, t + 1, 11, 2, 2.5, amber, 0.85)
        else:
            for dy in (-21, 21):
                tube((xx - 10, y + dy, 0), (xx - 7, y + dy * 0.85, 54), 3.2, wood, 0.9, 4.4)
    # 등받이를 앞변 근처로 당겨 앉는 위치가 보이게 한다.
    chair(x, y + 26)
    seat_at(seat, x, y + 26)
    monitor(x, y - 11, z)
    if lead:
        anchors["pile-openkiki"] = project(x + 54, y, 59)
    else:
        index = seat.split("-")[1]
        anchors[f"gauge-{index}"] = [
            project(x + 56, y + offset, h) for offset, h in [(22, 36), (-22, 36), (-22, 21), (22, 21)]
        ]
        xx = x + 50
        anchors[f"flag-{index}"] = project(xx, y + 16, z + 9.2)
        cyl(xx, y + 16, z + 1.3, 6.3, 2.6, brass, 0.75)
        cyl(xx, y + 16, z + 5, 3.45, 8.2, brass, 0.58)
        cyl(xx, y + 16, z + 9.12, 2.26, 0.16, dark, 0.06)
        cyl(xx, y + 16, z + 9.2, 1.77, 0.12, black, 0.04)


desk(178, 47, "lead")
before_row = set(scene.objects)
for index, x in enumerate((94, 233, 372)):
    desk(x, 237, f"staff-{index}")


work_row = set(scene.objects) - before_row


# 창가 휴게 공간. 직원들보다 뒤에 있어 배경에만 그린다.
def coffee_corner():
    coffee = material("Espresso", "341b0d")
    velvet = material("Apricot velvet", "d4724b", tex=((110, 110, 110), 0.09, 0.13))
    caramel = material("Caramel", "ed9962")
    opal = material("Milk glass", "fff0cb", emit=("ffb95e", 3.8 if evening else 0.15))

    # 서랍장과 원두 통, 에스프레소 머신
    box(359, 26, 5, 125, 34, 10, dark, 2, 4)
    box(359, 26, 31, 136, 40, 48, walnut, 2, 4)
    for x in [315, 359, 403]:
        box(x, 46, 31, 42, 3, 44, amber, 1.2, 3, "y")
        tube((x, 47, 43), (x, 50, 43), 2.1, brass)
    box(359, 26, 56, 142, 46, 7, light, 2, 6)
    for x, y, h, m in [(306, 22, 19, sand), (311, 36, 13, terra)]:
        cyl(x, y, 60 + h / 2, 7, h, m, 1.5)
        cyl(x, y, 61 + h, 7, 3, dark, 1)
        ball(x, y, 63 + h, 4, 4, 3, brass)
    box(347, 21, 82, 44, 21, 45, pine, 3, 5)
    box(347, 28, 63, 45, 36, 7, sage, 2, 5)
    box(347, 38, 66, 36, 13, 2, ink, 0.8, 2)
    box(347, 28, 97, 46, 35, 19, sage, 4, 6)
    box(347, 25, 107, 39, 26, 2, brass, 0.7, 3)
    for x in (333, 361):
        tube((x, 45, 97), (x, 48, 97), 3.6, brass)
    tube((347, 45, 97), (347, 46, 97), 6, ink)
    tube((347, 46, 97), (347, 47, 97), 4.6, cap)
    cyl(347, 38, 86, 6.2, 5, brass, 1)
    tube((351, 40, 85), (366, 46, 85), 2.1, black, 0.7)
    cyl(347, 38, 72, 4.4, 10, cap, 1, 6)
    for x in (338, 355):
        cyl(x, 25, 113, 6, 10, cap, 1, 4.5)

    # 작은 버섯등
    cyl(405, 24, 62, 10, 5, brass, 1.8)
    cyl(405, 24, 76, 2, 28, brass)
    lathe(
        405, 24, 87,
        [(0.01, 0), (16, 0), (17, 1)] + [(17 * cos(i * pi / 36), 1 + 16 * sin(i * pi / 36)) for i in range(1, 19)],
        opal,
    )
    cyl(405, 24, 104, 2.6, 2.5, brass, 1)

    # 둥근 러그와 옆으로 열린 안락의자
    for i, m in enumerate([pine, sage, green]):
        box(355, 115, 1 + 0.1 * i, 176 - 8 * i, 107 - 8 * i, 2, m, 0.64, 52)
    for x in (291, 335):
        for y in (91, 135):
            tube((x, y, 2), (x, y, 19), 3.3, walnut, 0.6, 4.6)
    box(313, 113, 21, 71, 76, 19, velvet, 7, 14)
    box(318, 113, 33, 59, 55, 17, caramel, 7, 10)
    box(283, 113, 49, 21, 75, 66, velvet, 9, 19, "x")
    for y in (81, 145):
        box(311, y, 39, 70, 15, 35, velvet, 7, 13, "y")
    box(299, 111, 54, 16, 38, 33, sand, 7, 9, "x").rotation_euler.rotate_axis("X", -0.18)

    # 커피잔의 표면을 김과 카메라의 공통 기준점으로 쓴다.
    x, y = 393, 113
    cyl(x, y, 5, 18, 6, walnut, 2)
    cyl(x, y, 25, 5.5, 37, brass, 1, 4)
    cyl(x, y, 45, 33, 7, walnut, 2.5)
    cyl(x, y, 49, 32, 3, light, 1.4)
    # 의자 쪽 가장자리로 잔을 당겨 손이 닿게 둔다.
    x, y = 381, 128
    seat_at("coffee", x, y, 66)
    seat_at("coffee-stop", 369, 147, 2)
    cyl(x, y, 51.5, 14, 2.4, cap, 1)
    if args.breaks:
        return
    lathe(x, y, 52.5, [(0.01, 0), (5, 0), (7, 1), (9, 5), (10, 14), (9, 14.5), (8, 14), (7, 4)], cap)
    cyl(x, y, 65, 8, 1, coffee, 0.3)
    bpy.ops.mesh.primitive_torus_add(location=vec(x + 10, y, 60.5), rotation=(pi / 2, 0, 0), major_radius=0.05, minor_radius=0.015)
    finish(bpy.context.object, cap)


coffee_corner()

# 회의 탁자와 의자, 사장 책상, 화분 선반만 별도 앞가림 패스에 포함한다.
in_front = True
x, y = 524, 111
anchors["sticky"] = project(x, y, 61.5)
for dy in [-46, 46]:
    cyl(x, y + dy, 27, 17, 54, wood, 2, 15)
    cyl(x, y + dy, 3.5, 24, 7, wood, 2)
box(x, y, 54, 87, 164, 6, wood, 2, 26)
box(x, y, 58, 94, 171, 7, light, 2.4, 29)
for yy in [73, 149]:
    xx = 471
    box(xx + 8, yy, 31, 34, 43, 8, green, 3.6, 8)
    box(xx - 8, yy, 57, 8, 43, 54, green, 3.5, 12, "x")
    for dx in [-5, 21]:
        for dy in [-15, 15]:
            tube((xx + dx, yy + dy, 0), (xx + dx, yy + dy, 30), 2.25, wood, 0.65, 3)
# 사장 의자는 책상 뒤에 둔다. 앞가림에 의자가 섞이면 얼굴이 가려진다.
in_front = False
x, y = 380, 442
chair(x, y - 81, pine)
seat_at("boss", x, y - 81)
in_front = True
box(x, y, 59, 180, 75, 9, walnut, 2.6, 9)
box(x, y, 53, 174, 68, 5, dark, 1.4, 6)
box(x, y - 22, 33, 150, 6, 42, dark, 1.2)
for dx in [-63, 63]:
    xx = x + dx
    box(xx, y, 4, 34, 54, 8, dark, 1)
    box(xx, y, 28, 40, 60, 48, dark, 2, 4.5)
    for j in range(3):
        box(xx, y + 30, 13.5 + 15 * j, 37, 3, 14, walnut, 1.1)
        box(xx, y + 32.4, 15 + 15 * j, 13, 2, 2.5, brass, 0.8)
box(x - 11, y + 2, 64, 72, 38, 1.2, pine, 0.5, 4)
xx, yy = x + 58, y - 4
box(xx, yy, 65, 32, 40, 3, wood, 1, 3)
box(xx, yy, 66.45, 28, 36, 0.8, amber, 0.3, 2)
for dx in [-15, 15]:
    box(xx + dx, yy, 69, 2.5, 40, 8, light, 0.95)
box(xx, yy - 19, 69, 30, 2, 8, light, 0.9)
for dx in [-10, 10]:
    box(xx + dx, yy + 19, 68, 10, 2, 6, light, 0.9)
in_front = False
seat_at("planner", 79, 441, 2)
# Rug
rug = material("Wool", "c45f41", tex=((130, 130, 130), 0.18, 0.24))
border = material("Wool trim", "e79874", tex=((130, 130, 130), 0.15, 0.21))
for i, (v, m) in enumerate([(0, rug), (7, border), (9, rug), (12, border), (13, rug)]):
    box(120, 399, 1 + i * 0.095, 200 - 2 * v, 160 - 2 * v, 2, m, 0.62, 27 - v)
# Lamp
x, y = 161, 448
cyl(x, y, 4.6, 18, 5, wood, 1.5)
cyl(x, y, 7, 15, 2.5, light, 1.1)
cyl(x, y, 64, 2.15, 114, brass, 0.5)
cyl(x, y, 13, 4.1, 10, brass, 0.8)
shade = material("Opal", "fff0d6", emit=("ffb352", 4.6 if evening else 0.12))
lathe(
    x,
    y,
    113,
    [(0.01, 0), (26, 0), (28, 0.4), (28.8, 1.5), (28.8, 4)]
    + [(28.8 * cos(i * pi / 36), 4 + 25 * sin(i * pi / 36)) for i in range(1, 19)],
    shade,
)
cyl(x, y, 112, 9, 3, brass, 0.8)
cyl(x, y, 142.4, 3.9, 2.5, brass, 0.95)
tube((x + 13, y + 2, 113), (x + 13, y + 2, 98), 0.46, brass, 0.1)
ball(x + 13, y + 2, 97, 3.1, 3.1, 4, wood)
in_front = True
seat_at("gardener", 514, 392)
# Plant shelf
x, y = 580, 316
for i in [-1, 1]:
    for j in [-1, 1]:
        cyl(x + 14 * i, y + 57 * j, 4, 3.2, 8, wood, 0.8)
for h in [9, 43]:
    box(x, y, h, 42, 140, 6, light, 1.7, 4)
for dy in [-66, -22, 22, 66]:
    box(x, y + dy, 26, 41, 5, 30, wood, 1)
box(x - 18, y, 26, 4, 133, 31, wood, 1)
soil = material("Soil", "503426")
leaves = [material("Leaf", h) for h in ("437968", "588858", "91b45e", "78a67b", "346855", "9fb866")]


def plant(x, y, z, r, m, k):
    h = r * 1.5
    cyl(x, y, z + h / 2, r * 0.77, h, m, 1.6, r)
    cyl(x, y, z + h - 2, r * 1.055, 4.3, m, 1.45)
    cyl(x, y, z + h, r * 0.9, 1.1, soil, 0.3)
    z += h
    if k == 2:
        for aidx, (dx, dy, dz) in enumerate(
            [
                (8, -9, 32),
                (-9, -13, 24),
                (-9, 5, 37),
                (12, 8, 21),
                (3, 16, 24),
                (-13, 14, 18),
                (-16, -3, 17),
                (16, -1, 14),
                (-2, 0, 44),
            ]
        ):
            tube((x, y, z), (x + dx, y + dy, z + dz), 0.8, pine, 0.15, 0.55, n=12)
            for j in range(5):
                a = j * pi * 0.4 + aidx * 1.7
                o = ball(x + dx + 5.8 * cos(a), y + dy + 5.8 * sin(a), z + dz + 2, 10, 15, 5.1, leaves[(aidx + j) % 6])
                o.rotation_euler = (0.48, 0.1, pi / 2 - a)
        return
    for j in range(12):
        a = 2 * pi * j * 0.382 + k
        q = j / 12
        u = (0.65 + q) * r
        high = (2.15 - q) * r
        if k == 1:
            u *= 0.68
            high *= 1.85
        if k == 0:
            high *= 0.78
            u *= 1.17
        w = r * (0.65 if k == 1 else 0.82)
        end = vec(x + u * cos(a), y + u * sin(a), z + high)
        base = vec(x + 0.18 * u * cos(a), y + 0.18 * u * sin(a), z)
        handle = base.lerp(end, 0.29)
        tube(
            (base.x * 100, -base.y * 100, base.z * 100),
            (handle.x * 100, -handle.y * 100, handle.z * 100),
            0.55,
            pine,
            0.1,
            n=10,
        )
        verts = []
        faces = []
        for i in range(13):
            t = i / 12
            wave = sin(pi * t)
            mid = base.lerp(end, 0.24 + 0.76 * t)
            mid.z += 0.01 * r * wave * (0.14 if k == 1 else 0.51)
            for v in range(-3, 4):
                lateral = 0.005 * w * v / 3 * (0.025 + wave**0.54)
                verts.append(mid + Vector((lateral * sin(a), lateral * cos(a), 0.01 * (v * v / 9) * wave * 1.1)))
            if i:
                for v in range(6):
                    p = 7 * (i - 1) + v
                    faces.append((p, p + 7, p + 8, p + 1))
        o = mesh((0, 0, 0), verts, faces, leaves[(j + k * 2) % 6])
        for f in o.data.polygons:
            f.use_smooth = True
        o.modifiers.new("Thickness", "SOLIDIFY").thickness = 0.012
        mod = o.modifiers.new("Round", "BEVEL")
        mod.width = 0.005
        mod.segments = 3


plant(x, y - 45, 46, 15, terra, 1)
plant(x, y, 46, 12, sage, 0)
plant(x, y + 46, 46, 15, cap, 2)
in_front = False


def area(pos, target, power, size, col, shape="DISK", sy=None):
    light_data = bpy.data.lights.new("Softbox", "AREA")
    light_data.energy = power
    light_data.color = color(col)[:3]
    light_data.shape = shape
    light_data.size = size
    if sy:
        light_data.size_y = sy
    o = bpy.data.objects.new("Softbox", light_data)
    scene.collection.objects.link(o)
    o.location = vec(*pos)
    o.rotation_euler = (vec(*target) - o.location).to_track_quat("-Z", "Y").to_euler()


def point(pos, power, r, col):
    light_data = bpy.data.lights.new("Glow", "POINT")
    light_data.energy = power
    light_data.color = color(col)[:3]
    light_data.shadow_soft_size = r
    o = bpy.data.objects.new("Glow", light_data)
    scene.collection.objects.link(o)
    o.location = vec(*pos)


if evening:
    area((310, -110, 270), (320, 280, 10), 184, 4.5, "759fff", "RECTANGLE", 2)
    area((530, 480, 540), (300, 190, 0), 117, 5, "ffca9e")
    area((100, 170, 430), (245, 110, 0), 75, 4, "ffbc86")
    if not args.sprites:
        point((405, 34, 84), 24, 0.24, "ffbb68")
    point((161, 448, 101), 63, 0.39, "ffac54")
    point((161, 448, 158), 33, 0.4, "ffa257")
else:
    area((340, -150, 305), (300, 250, 40), 560, 4.6, "fff3e1", "RECTANGLE", 2.6)
    area((120, 300, 660), (210, 150, 20), 515, 3.8, "fff0db")
    area((630, 620, 430), (300, 150, 30), 293, 5.2, "fffcf4")
scene.render.dither_intensity = 0.5

# .blend에는 가구 전체가 보이는 상태로 보관한다.
if args.blend:
    bpy.ops.wm.save_as_mainfile(filepath=str(output / f"office-{args.phase}.blend"), compress=True)

if args.breaks:
    # 잔을 든 동안만 배경에서 해당 영역을 빈 잔받침으로 덮는다.
    cup = anchors["coffee"]
    cx, cy = round(cup["x"] - 110), round(cup["y"] + 106)
    render = scene.render
    render.use_border = render.use_crop_to_border = True
    render.border_min_x, render.border_max_x = (cx - 22) / 1010, (cx + 22) / 1010
    render.border_min_y, render.border_max_y = 1 - (cy + 20) / 790, 1 - (cy - 20) / 790
    render.filepath = str(output / f"office-saucer-{args.phase}.png")
    bpy.ops.render.render(write_still=True)
    render.use_border = render.use_crop_to_border = False
    # 직원이 책상 뒤로 이동했을 때 몸 앞에 놓일 책상과 모니터를 뽑는다.
    for obj in scene.objects:
        if obj.type == "MESH" and obj not in work_row:
            obj.visible_camera = False
    render.filepath = str(output / f"office-row-{args.phase}.png")
    bpy.ops.render.render(write_still=True)

if args.studio:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from studio_pose import render_studio

    render_studio(scene, seats, output, material)
elif args.sprites or args.breaks:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from staff import render_sprites

    render_sprites(scene, seats, args.phase, output, material, args.breaks)
else:
    # 카메라에 보이는 물체만 좁힌다. 그림자와 간접광에는 같은 장면을 쓴다.
    for layer in ("bg", "fg"):
        if layer == "fg":
            for obj in scene.objects:
                if obj.type == "MESH" and obj not in foreground:
                    obj.visible_camera = False
        scene.render.filepath = str(output / f"office-{layer}-{args.phase}.png")
        bpy.ops.render.render(write_still=True)

    with (output / f"anchors-{args.phase}.json").open("w", encoding="utf-8") as file:
        json.dump(anchors, file, sort_keys=True)
