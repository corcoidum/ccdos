"""노을 전망실. 얼굴·조명은 staff.py와 공유하고 손과 시선, 소품을 같은 3D 자세에서 렌더한다."""
import json
from math import cos, pi, radians, sin
from pathlib import Path

import bpy
from mathutils import Matrix, Vector
from staff import CREAM, GOLD, NAVY, SKIN, TEAL, Model, face, robot


def rotate(model, angle):
    return Model(model.frame @ Matrix.Rotation(radians(angle), 4, "Z"), model.paint)


def sheet(body, point, tilt, mark=False):
    paper = body.local(point, tilt=tilt)
    paper.solid((0, 0, 0), (18, 1.1, 20), CREAM, .48)
    paper.solid((0, .55, 6), (15, .6, 3), "79B4CD", .2)
    for y in (1, -2, -5):
        paper.solid((-2, .6, y), (10, .5, .8), "AC958B", .2)
    if mark:
        paper.oval((4, .8, -5), (3.2, .6, 3.2), "D24C40")


def hands(body, side, target, shirt):
    shoulder = (side * 10, 0, 6)
    elbow = (side * 14, target[1] * .46, target[2] * .7 - 3)
    body.line([shoulder, elbow, target], 4.1, shirt)
    body.oval(elbow, (4.2, 4.2, 4.2), shirt)
    body.oval(shoulder, (4.25, 4.25, 4.25), shirt)
    body.oval(target, (3.7, 3.9, 3.7), SKIN)


def pose(base, role, look, index, moods):
    # 0~3 정지 표정, 4~19 업무 동작. 서류를 전하는 세 사람은 20~35에 왕복 한 걸음씩 추가한다.
    mood = moods[index] if index < 4 else "calm"
    t = (index - 4) / 16 if 4 <= index < 20 else 0
    lift = sin(pi * t) ** 2
    cheering = role.startswith("staff-") and index >= 20
    walking = index >= 20 and not cheering
    step = (index - 20) * pi / 4 if walking else 0
    if role == "manager":
        robot(rotate(base, 12 - 78 * lift), mood, look["body"][1:], lift)
        return
    staff = role.startswith("staff-")
    seated = staff or role == "boss"
    turn = 86 if staff else {"boss": -28, "lead": -12, "planner": 12, "gardener": -18}[role]
    if walking:
        outward = -52 if role == "lead" else 124
        turn = outward if index < 28 else outward + 180
    model = rotate(base, turn)
    shirt = look["body"][1:]
    for s in (-1, 1):
        # 사장 다리는 항상 책상 아래에 있어 상판 위로 투영하지 않는다.
        if role == "boss":
            continue
        x = s * 6.2
        advance = s * 10 * cos(step) if walking else 0
        z = 4 + (max(0, -s * sin(step)) * 6 if walking else 0)
        knee = (x, 15 if seated else advance * .5, 19 if seated else 13 + z * .4)
        foot = (x, 16 if seated else advance, z)
        model.line([(x, 0, 19), knee, foot], 4.6, NAVY)
        model.oval(knee, (4.7, 4.7, 4.7), NAVY)
        model.oval(foot, (5.2, 7.4, 4), "513737")
    body = model.local((0, 0, 31 + 1.75 * sin(step) ** 2), tilt=-4 * lift, roll=2 * sin(step))
    body.solid((0, 0, 0), (24, 19, 26), shirt, 8.5)
    body.solid((0, 0, 10), (17, 16, 5), CREAM, 2, True)
    gaze = 0
    if cheering:
        up = sin(pi * (index - 19) / 9)
        gaze = -32 - 33 * up
        mood = "happy"
        for s in (-1, 1):
            hands(body, s, (s * (8 + 11 * up), 19 - 14 * up, 1 + 19 * up), shirt)
    elif staff:
        # 양손이 번갈아 키를 치고 마지막에 모니터 쪽으로 시선을 올린다.
        for s in (-1, 1):
            tap = 3.9 * max(0, s * sin(t * 6 * pi))
            hands(body, s, (s * 7.7 + 2 * sin(2 * pi * t), 19 + tap * .38, .8 + tap), shirt)
        gaze = -32 + 20 * lift
    elif role == "boss":
        # 문서를 들고 읽고 내려놓은 다음 손목과 도장을 함께 내린다.
        press = max(0, 1 - abs(t - .625) * 9)
        flat = min(1, lift * 1.55)
        sheet(body, (-2, 18, 7 - 7 * flat), 18 + 72 * flat, t >= .625)
        hands(body, -1, (-11, 18, 6 - 6 * flat), shirt)
        tool = (10 - 8 * flat, 17, 8 + 6 * lift - 8 * press)
        hands(body, 1, tool, shirt)
        stamp = body.local(tool)
        stamp.solid((0, 0, -4.7), (8, 8, 3), "AC3939", .7, True)
        stamp.oval((0, 0, 2), (3.5, 3.5, 5.4), "7A392E")
        gaze = -9 * flat
    elif role == "gardener" and not walking:
        for s in (-1, 1):
            body.solid((5 * s, 8.6, 0), (3, 1.2, 17), "275E57", .5)
        hands(body, 1, (12, 8, -5), shirt)
        grip = (-10 - 4 * lift, 12, 1 + 6 * lift)
        hands(body, -1, grip, shirt)
        can = body.local(grip, roll=-57 * lift)
        can.solid((0, 0, -6), (15, 12, 12), "59B4DE", 2.4, True)
        can.arc((0, 0, -1), 5.5, 6, 1.4, TEAL)
        can.line([(-5, 0, -8), (-16, 0, 3)], 2, "59B4DE")
        can.local((-16, 0, 3), roll=-42).solid((0, 0, 0), (7, 7, 3), TEAL, .9, True)
        gaze = -15 * lift
    else:
        # 팀장은 검토지에 메모하고, 비서는 묶음에서 제안서를 뽑아 든다.
        writing = role == "lead" and not walking
        y = 13 + 5 * lift
        z = (3 if writing else -3) + (3 if writing else 12) * lift
        if not writing and not walking:
            sheet(body, (-5, 11, -4), 16)
        sheet(body, (1, y, z), 14 + 18 * lift)
        hands(body, -1, (-9, y, z - 2), shirt)
        hand = (10 - 10 * lift if writing else 10, y + 2, z + 2 * sin(6 * pi * t))
        hands(body, 1, hand, shirt)
        if writing:
            body.local(hand, roll=31).solid((0, 0, 2), (2, 2, 16), GOLD, .7, True)
    head = body.local((0, 1, 22), tilt=(13 if staff else 20) - 13 * lift + (6 if walking else 0))
    face(rotate(head, gaze), role, mood, look["hair"][1:])


def render_studio(scene, seats, output, material):
    spec = json.loads(Path(__file__).with_name("sprites.json").read_text())
    frame = spec["breaks"]
    camera = scene.camera
    pixel = camera.data.ortho_scale / scene.render.resolution_x
    camera.data.ortho_scale = pixel * frame["height"]
    scene.render.resolution_x, scene.render.resolution_y = frame["width"], frame["height"]
    scene.cycles.samples = 12
    offset = Vector((0, (frame["footY"] - frame["height"] / 2) * pixel, 20))
    paints = {}

    def paint(color):
        if color not in paints:
            paints[color] = material(color, color)
        return paints[color]

    for role, look in spec["roles"].items():
        origin = seats[role]
        camera.location = origin + camera.rotation_euler.to_matrix() @ offset
        base = Model(Matrix.Translation(origin) @ Matrix.Rotation(radians(45), 4, "Z") @ Matrix.Scale(.01, 4), paint)
        count = 36 if role in ("lead", "planner", "gardener") else 28 if role.startswith("staff-") else 20
        for i in range(count):
            bpy.data.batch_remove(ids=[o for o in scene.objects if o.type in ("MESH", "CURVE")])
            pose(base, role, look, i, spec["moods"])
            scene.render.filepath = str(output / f"{role}-{i}.png")
            bpy.ops.render.render(write_still=True)
