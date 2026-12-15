"""커피 휴식용 동작 64장. 카메라와 재질은 staff.py에서 이어받는다."""

from math import atan2, cos, degrees, hypot, pi, radians, sin

import bpy
from mathutils import Matrix
from staff import CREAM, NAVY, SKIN, Model, face


def ease(t):
    t = max(0, min(1, t))
    return t * t * (3 - 2 * t)


def mug(model, center, tilt):
    cup = model.local(center, tilt=tilt)
    cup.solid((0, 0, 0), (18.8, 18.8, 14), "FFFAEF", 3.2, True)
    cup.solid((0, 0, 6.7), (15.7, 15.7, 0.8), "4E2B19", 0.35, True)
    cup.line([(-8 - 6 * sin(pi * i / 16), 0, 5 * cos(pi * i / 16)) for i in range(17)], 1.5, CREAM)


def pose(model, role, look, frame, reach):
    # 0~5 기립, 6~37 네 방향의 보행, 38~41 제자리 회전, 42~63 잔 잡기·들기·마시기.
    up = ease(frame / 5)
    walking = 6 <= frame < 38
    step = (frame - 6) * pi / 4 if walking else 0
    stride = cos(step) if walking else 0
    grasp = ease((frame - 42) / 5)
    lift = ease((frame - 47) / 8)
    sip = ease((frame - 55) / 8)
    stretch = grasp * (1 - lift)
    shirt = look["body"][1:]
    hip = -15 * (1 - up)
    z = 23 + 7 * up + 3 * stretch + (1.6 * sin(step) ** 2 if walking else 0)
    tilt = -16 * sin(pi * up) - 3 * stretch
    body = model.local((0, hip, z), tilt=tilt, roll=2 * sin(step) if walking else 0)
    body.solid((0, 0, 0), (23, 18, 25), shirt, 8)
    body.solid((0, 0, 10), (16, 15, 5), CREAM, 2.2, True)

    # 잔을 잡은 뒤 탁자 위로 들어 올려 가슴 쪽으로 당기고, 양손으로 기울인다.
    distance = reach + (18 - reach) * lift + 7 * sip
    height = 57.5 - 22 * lift + 17 * sin(pi * lift) + 16 * sip
    if frame >= 47:
        mug(model, (0, distance, height), 30 * sip)
    for side in (-1, 1):
        # 지지발은 바닥을 밀고 반대발은 무릎을 접어 앞으로 내민다.
        leg = side * (7 - up)
        forward = 9 * stride * side
        raised = max(0, -side * sin(step)) if walking else 0
        ankle = (leg, forward, 4 + 5 * raised)
        knee = (leg, -2 * (1 - up) + forward / 2 + 4 * raised, 13 + 3 * raised)
        model.line([(leg, hip, z - 10), knee, ankle], 4.4, NAVY)
        model.oval(knee, (4.5, 4.5, 4.5), NAVY)
        model.local(ankle, tilt=-14 * raised).oval((0, 0, 0), (5.1, 7.5, 4), "563B35")

        shoulder = (11 * side, hip, z + 6)
        hand_y = hip + 12 - 8 * up - forward
        hand_z = z - 5 - 3 * up + 3 * abs(stride)
        hand = (
            (12 + up - 2 * grasp) * side,
            hand_y + (distance - hand_y) * grasp,
            hand_z + (height - 1 - hand_z) * grasp,
        )
        elbow = (14 * side, (hip + hand[1]) / 2 - 2, (z + 6 + hand[2]) / 2 - 4 * grasp)
        model.line([shoulder, elbow, hand], 4, shirt)
        model.oval(shoulder, (4.65, 4.6, 4.65), shirt)
        model.oval(elbow, (4.35, 4.3, 4.35), shirt)
        model.oval(hand, (4.1, 4, 4.1), SKIN)

    head = body.local((0, 1, 20 + 2 * up), tilt=25 - 9 * stretch + 8 * sip)
    face(head, role, "happy" if frame >= 58 else "calm", look["hair"][1:])


def render_breaks(scene, seats, phase, output, spec, offset, paint):
    # 잔과 발 사이의 평면 거리로 쟁반을 향하는 각도를 정한다.
    dx, dy, _ = (seats["coffee"] - seats["coffee-stop"]) * 100
    facing = 45 + degrees(atan2(dy, dx))
    scene.cycles.samples = 10
    for role in ("staff-0", "staff-1", "staff-2", "lead"):
        look = spec["roles"][role]
        for frame in range(64):
            bpy.data.batch_remove(ids=[obj for obj in scene.objects if obj.type in ("MESH", "CURVE")])
            if frame < 6:
                turn = look["turn"] * (1 - ease(frame / 5))
            elif frame < 38:
                turn = (-45, 45, 135, -135)[(frame - 6) // 8]
            elif frame < 42:
                turn = 90 * (frame - 38)
            else:
                turn = facing + (32 - facing) * ease((frame - 47) / 8)
            origin = seats["coffee-stop" if frame >= 42 else role]
            scene.camera.location = origin + scene.camera.rotation_euler.to_matrix() @ offset
            rotation = Matrix.Rotation(radians(45 + turn), 4, "Z")
            model = Model(Matrix.Translation(origin) @ rotation @ Matrix.Scale(0.01, 4), paint)
            pose(model, role, look, frame, hypot(dx, dy))
            scene.render.filepath = str(output / f"{role}-{phase}-{frame}.png")
            bpy.ops.render.render(write_still=True)
