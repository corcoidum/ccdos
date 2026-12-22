"""점토 인형을 7a의 자리와 조명에서 한 명씩 렌더한다. render.py --sprites로 실행."""

import json
from math import cos, pi, radians, sin
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

INK = "261B23"
SKIN = "FFCCA4"
CREAM = "FFF4DC"
NAVY = "293650"
GOLD = "FCB443"
TEAL = "318D90"


def xyz(x, front, z):
    return Vector((x, -front, z))


class Model:
    """인형의 오른쪽·정면·위쪽을 기준으로 부품을 붙인다. 길이 단위는 cm."""

    def __init__(self, frame, paint):
        self.frame = frame
        self.paint = paint

    def local(self, pos, tilt=0, roll=0):
        frame = self.frame @ Matrix.Translation(xyz(*pos))
        return Model(frame @ Matrix.Rotation(radians(-tilt), 4, "X") @ Matrix.Rotation(radians(roll), 4, "Y"), self.paint)

    def attach(self, obj, pos, color):
        obj.matrix_world = self.frame @ Matrix.Translation(xyz(*pos))
        obj.data.materials.append(self.paint(color))

    def oval(self, pos, radii, color):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20)
        obj = bpy.context.object
        obj.data.transform(Matrix.Diagonal(Vector((*radii, 1))))
        for poly in obj.data.polygons:
            poly.use_smooth = True
        self.attach(obj, pos, color)

    def solid(self, pos, size, color, bevel, round_base=False):
        if round_base:
            bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.5, depth=1)
        else:
            bpy.ops.mesh.primitive_cube_add(size=1)
        obj = bpy.context.object
        obj.data.transform(Matrix.Diagonal(Vector((*size, 1))))
        edge = obj.modifiers.new("Clay", "BEVEL")
        edge.width = bevel
        edge.segments = 6
        edge.harden_normals = True
        obj.modifiers.new("Smooth", "WEIGHTED_NORMAL")
        self.attach(obj, pos, color)

    def line(self, points, radius, color):
        data = bpy.data.curves.new("Cord", "CURVE")
        data.dimensions = "3D"
        data.bevel_depth = radius
        data.bevel_resolution = 3
        data.use_fill_caps = True
        spline = data.splines.new("POLY")
        spline.points.add(len(points) - 1)
        for point, pos in zip(spline.points, points, strict=True):
            point.co = (*xyz(*pos), 1)
        obj = bpy.data.objects.new("Cord", data)
        bpy.context.scene.collection.objects.link(obj)
        self.attach(obj, (0, 0, 0), color)

    def arc(self, pos, width, height, radius, color=INK):
        x, y, z = pos
        self.line([(x + width * cos(i * pi / 16), y, z + height * sin(i * pi / 16)) for i in range(17)], radius, color)


def face(head, role, mood, hair):
    head.oval((0, -3, 3.5), (16.7, 14.8, 14.5), hair)
    head.oval((0, 0, 0), (15.5, 13.2, 14.2), SKIN)
    for s in (-1, 1):
        head.oval((15 * s, 0, -2), (2.8, 3, 3.5), SKIN)
        head.oval((9 * s, 9.7, -4), (2.7, 1.2, 1.55), "F78675")
        x = 5.6 * s
        if mood in ("happy", "sleepy"):
            head.arc((x, 12.9, -1), 2.6, 2.1 if mood == "happy" else -0.85, 0.88)
        else:
            head.oval((x, 12.2, -0.8), (1.95, 1.25, 2.55), INK)
            head.oval((x - 0.5, 13.37, 0.2), (0.55, 0.35, 0.55), CREAM)
        if mood == "worried":
            brow = 6.5 if role == "lead" else 4.8
            head.line([(x - s * 2.3, 12.8, brow), (x + s * 2.6, 11.7, brow - 1.9)], 0.86, hair)
        if role == "lead":
            head.line([(x + 4.3 * cos(t * pi / 20), 14, 4.3 * sin(t * pi / 20)) for t in range(41)], 0.79, NAVY)
            head.line([(s * 9.9, 14, 0), (s * 16, 0, 0)], 0.75, NAVY)
    if role == "lead":
        head.line([(-1.5, 14, 0), (1.5, 14, 0)], 0.79, NAVY)
    if mood == "sleepy":
        head.oval((0, 12, -5.8), (1.2, 0.95, 1.45), "6F3734")
    else:
        width, curve = {"happy": (3.8, -2.4), "calm": (2.4, -0.3), "worried": (3.3, 1.8)}[mood]
        mouth = -6 if mood == "worried" else -5
        head.arc((0, 12.6, mouth - (1.2 if role == "lead" else 0)), width, curve, 0.82, "632D2B")

    if role == "gardener":
        head.solid((0, 0, 11), (42, 38, 2.8), "F5C56A", 1.2, True)
        head.solid((0, 0, 14.2), (29, 28, 9), "E8AB51", 3.4, True)
        head.solid((0, 0, 13.4), (30, 29, 2.8), TEAL, 0.5, True)
    elif role in ("staff-1", "lead"):
        for i in range(-2, 3):
            head.oval((i * 5.4, 8, (12.5 if role == "lead" else 11) - abs(i) * 1.6), (5.2, 4, 4.7), hair)
    else:
        head.local((-5, 8, 10), roll=-23).oval((0, 0, 0), (10.8, 4.9, 4.5), hair)
        head.local((9.7, 7, 8), roll=43).oval((0, 0, 0), (7.5, 4.5, 4), hair)
        if role == "planner":
            head.oval((-10, -6, 14), (7.8, 7, 7), hair)
        if role == "staff-2":
            for s in (-1, 1):
                head.oval((s * 15.6, -4, 3), (5.4, 6.2, 6.7), hair)


def accessory(body, role):
    prop = body.local((14, 11, 0), tilt=19, roll=10)
    if role in ("planner", "lead"):
        if role == "lead":
            prop.solid((0, 0, 0), (14, 2, 17), "80462E", 0.9)
            prop.solid((0, 1, 0), (11, 0.8, 14), CREAM, 0.38)
            prop.solid((0, 1.7, 7), (6, 1.5, 3.6), GOLD, 0.65)
        else:
            prop.solid((0, 0, 0), (14, 1.5, 16), CREAM, 0.7)
            prop.solid((0, 0.8, 5.4), (13.5, 0.6, 3.5), "77BDEA", 0.25)
            prop.oval((-3, 0.8, 0), (2, 0.5, 2), GOLD)
    if role == "boss":
        prop.solid((0, 0, 0), (11, 11, 11), TEAL, 1.4, True)
        prop.solid((0, 0, 5.5), (9, 9, 0.5), "532D24", 0.2, True)
        prop.line([(5 + 4 * sin(i * pi / 16), 0, 3.5 * cos(i * pi / 16)) for i in range(17)], 1.4, TEAL)
    if role == "gardener":
        prop = body.local((11, 11, 0), tilt=15, roll=5)
        prop.solid((0, 0, -2), (15, 11, 12), "59B4DE", 2.6, True)
        prop.arc((0, 0, 3), 5.5, 6, 1.4, TEAL)
        prop.line([(5, 0, -4), (13, 0, 6)], 1.8, "59B4DE")
        prop.local((13, 0, 6), roll=42).solid((0, 0, 0), (6.5, 6.5, 3), TEAL, 0.8, True)
    body.oval((9, 15, -4), (3.6, 3.3, 3.8), SKIN)


def person(model, role, look, mood):
    seated = role.startswith("staff-") or role in ("lead", "boss")
    # 앉은 인형은 무릎을 앞으로 굽히되 두 발 사이의 바닥 원점은 그대로 둔다.
    hip = -15 if seated else 0
    body = model.local((0, hip, 23 if seated else 30))
    shirt = look["body"][1:]
    body.solid((0, 0, 0), (23, 18, 25), shirt, 8)
    body.solid((0, 0, 10), (16, 15, 5), CREAM, 2.2, True)
    for s in (-1, 1):
        leg = s * (7 if seated else 6)
        model.oval((leg, 0, 4), (5.1, 7.5, 4), "563B35")
        if seated:
            model.solid((leg, -2, 9), (9, 9, 12), NAVY, 4)
            model.solid((leg, -8, 14), (10.4, 22, 10), NAVY, 4.9)
        else:
            model.solid((leg, -1, 11), (8.8, 9, 19), NAVY, 4)
        body.local((12 * s, 4, 0), tilt=57 if seated else 38).oval((0, 0, 0), (4.7, 4.7, 9.5), shirt)
        if s < 0 or role.startswith("staff-"):
            body.oval((11 * s, 12 if seated else 9, -4 if seated else -6), (3.8, 3.9, 3.8), SKIN)
        if role == "gardener":
            body.solid((5 * s, 8.6, 0), (3, 1.2, 17), "275E57", 0.5)
            body.oval((5 * s, 9.4, -2), (1.25, 0.8, 1.25), GOLD)
    if not role.startswith("staff-"):
        accessory(body, role)
    head = body.local((0, 1, 20 if seated else 22), tilt=25)
    face(head, role, mood, look["hair"][1:])


def robot(model, mood, shell, scan=0):
    model.solid((0, 0, 26), (24, 19, 26), shell, 8)
    model.oval((0, 9.4, 26), (4, 1.6, 4), TEAL)
    head = model.local((0, 0, 50), tilt=24 - 10 * scan, roll=6 * scan)
    head.solid((0, 0, 0), (37, 25, 28), shell, 9)
    head.solid((0, 10, 0), (32, 8, 20), "14273B", 3.9)
    head.line([(0, 0, 13), (0, 0, 20)], 1.25, NAVY)
    head.oval((0, 0, 20), (3.6, 3.6, 3.6), GOLD)
    led = "FF3421" if mood == "worried" else "3DFF98"
    for s in (-1, 1):
        model.solid((s * 6, 0, 11), (7, 7, 13), NAVY, 3)
        model.solid((s * 6, 0, 5), (11, 14, 10), shell, 4.7)
        model.oval((s * 15, 4 * scan, 26 + 8 * scan), (4, 5, 8), TEAL)
        head.oval((s * 18, 0, 0), (3, 6, 6), TEAL)
        if mood == "happy":
            head.arc((s * 7, 14.3, -1), 3.4, 3.4, 1.5, led)
        elif mood == "sleepy":
            head.line([(s * 7 - 3, 14.3, 0), (s * 7 + 3, 14.3, 0)], 0.8, led)
        else:
            head.oval((s * 7, 14, 0), (2.6, 1.4, 3.7), led)


def render_sprites(scene, seats, phase, output, material, breaks=False):
    spec = json.loads(Path(__file__).with_name("sprites.json").read_text(encoding="utf-8"))
    frame = spec["breaks" if breaks else "frame"]
    width, height = frame["width"], frame["height"]
    # 7a와 동일한 정투영 방향과 픽셀 크기로 각 자리 주변만 담는다.
    camera = scene.camera
    pixel = camera.data.ortho_scale / scene.render.resolution_x
    camera.data.ortho_scale = pixel * max(width, height)
    scene.render.resolution_x, scene.render.resolution_y = width, height
    # 방 메시의 반사광이 빠진 저녁 인형은 밤 그늘 아래에서도 눈과 입이 보이도록 노출을 보정한다.
    if phase == "evening":
        scene.view_settings.exposure += 0.65
    offset = Vector(((width / 2 - frame["footX"]) * pixel, (frame["footY"] - height / 2) * pixel, 20))
    paints = {}

    def paint(color):
        if color not in paints:
            emit = (color, 1.4) if color in ("FF3421", "3DFF98") else None
            paints[color] = material(color, color, emit=emit)
        return paints[color]

    if breaks:
        from coffee_pose import render_breaks

        render_breaks(scene, seats, phase, output, spec, offset, paint)
        return

    # 가구와 이전 인형을 제거하고 7a의 조명·월드·카메라만 남긴다.
    for role, look in spec["roles"].items():
        origin = seats[role]
        camera.location = origin + camera.rotation_euler.to_matrix() @ offset
        turn = Matrix.Rotation(radians(45 + look["turn"]), 4, "Z")
        model = Model(Matrix.Translation(origin) @ turn @ Matrix.Scale(0.01, 4), paint)
        for mood in spec["moods"]:
            bpy.data.batch_remove(ids=[obj for obj in scene.objects if obj.type in ("MESH", "CURVE")])
            if role == "manager":
                robot(model, mood, look["body"][1:])
            else:
                person(model, role, look, mood)
            scene.render.filepath = str(output / f"office-sprite-{role}-{mood}-{phase}.png")
            bpy.ops.render.render(write_still=True)
