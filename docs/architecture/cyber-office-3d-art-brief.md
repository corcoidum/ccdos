# 사이버 오피스 3D 배경 제작 의뢰서 (이미지 담당용)

**쓰임:** [사이버 오피스 설계안](cyber-office-design.md) 10장 단계 7의 배경 이미지를 이미지 생성 담당(이미지 특화 Codex 등)에 맡길 때 그대로 붙여 넣는 의뢰서다.
**결과물을 받는 사람:** 소유자. 시안 중 하나를 고른 뒤 단계 7 연결 작업(Codex)으로 넘긴다.

## 지켜야 할 것 (한국어 요약)

- 사람·글자·숫자·로고·간판·화면 내용이 하나도 없어야 한다. 의원·병원을 떠올리게 하는 물건도 넣지 않는다. 캐릭터와 글자는 화면 코드가 위에 그린다.
- 진짜 등각(30°) 투영, 원근 없음. 캔버스 2020×1580. 방 모서리 픽셀 위치를 지킨다(아래 영어 의뢰문).
- 창유리와 방 바깥은 투명. 창 너머 하늘은 화면 코드가 시간대별로 그린다.
- 캐릭터가 설 바닥 자리를 비워 둔다(아래 "자리 표").
- 사진 같은 실사가 아니라 부드러운 스타일 3D(점토·장난감 느낌). 지금의 평면 캐릭터와 어울려야 한다.

## 의뢰문 (영어 그대로 붙여 넣기)

```text
Create a background illustration for a web dashboard: a single-room isometric office, rendered as soft stylized 3D (clay/toy-like, rounded edges, matte materials, gentle global illumination, soft contact shadows). Not photorealistic. Warm, calm palette: plaster white walls, light oak floor, terracotta and sage accents.

CAMERA / GEOMETRY (strict)
- True isometric projection, 30° (2:1 pixel-art isometric is NOT acceptable), no perspective, no lens distortion.
- Canvas 2020 x 1580 px. The room is a cut-away box with two walls (back-left and back-right) and the floor; no front walls, no ceiling.
- Room corners in pixels: back corner floor (900,500), back corner wall top (900,40), left floor corner (34,1000), right floor corner (1974,1120), front floor corner (1108,1620) — the front tip may run slightly past the bottom edge.
- Walls are thin with a visible top cap, like an architectural cut-away model.

LAYOUT (room is 620 x 500 units deep, walls 230 high; positions relative to the back corner)
- Left wall: a large cork bulletin board (empty, no notes) and a round wall clock.
- Right/back wall: a wide window strip with mullions. Window glass must be fully TRANSPARENT (alpha) — nothing visible through it.
- Back area near the left wall: one tall dark server rack (no lights, no screens lit).
- Back center: team-lead desk with one monitor (screen dark/blank).
- Middle row: three identical work desks side by side, each with one monitor (blank screens) and an empty flag pole holder on the right edge. Leave the floor directly in front of each desk EMPTY (a person will be drawn there).
- Right of the desks: a wooden meeting table, no chairs on its front side.
- Front center: a larger dark-wood executive desk with an empty paper tray. Leave the floor in front of it empty.
- Front-left: a large terracotta-tinted rug with a floor lamp at its right side; keep the left half of the rug empty.
- Front-right corner: a plant shelf with 2-3 potted plants; keep floor space to its left empty.
- Chairs: tuck all chairs under desks so they don't block the floor in front.

MUST NOT
- No people, no animals, no text, no letters, no numbers, no logos, no brand names, no signage, no screen content, no hospital/clinic imagery.
- No objects floating outside the room. Transparent background outside the room.

DELIVERABLES
1. office-bg@2x.webp — 2020x1580, transparent outside the room and in the window glass.
2. office-bg@1x.webp — 1010x790 downscale of the same image.
3. A second variant with identical geometry but evening lighting (warm lamp glow, no sun shafts), same file names with -evening.
4. A short note listing the approximate pixel center of: each of the 3 desk fronts, the lead desk front, the executive desk front, the empty rug spot, the plant-shelf side spot, the server rack base, the bulletin board.
Keep both files under 400 KB if possible.
```

## 자리 표 (현재 화면 기준, 2배 캔버스 픽셀)

이미지가 이 자리를 정확히 맞추지 못해도 된다. 연결 작업에서 실제 이미지에 맞춰 다시 잰다(단계 7 "보정").

| 자리 | 현재 SVG 좌표 | 2배 캔버스 픽셀 |
| --- | --- | --- |
| 사원 1 (책상 앞) | (391, 352) | (562, 904) |
| 사원 2 | (530, 432) | (840, 1064) |
| 사원 3 | (668, 512) | (1116, 1224) |
| 팀장 | (694, 367) | (1168, 934) |
| 실장 로봇 (서버 랙 앞) | (577, 250) | (934, 700) |
| 기획 비서 (러그) | (356, 520) | (492, 1240) |
| 사장 (결재 책상 앞) | (586, 605) | (952, 1410) |
| 정원사 (화분 선반 옆) | (967, 505) | (1714, 1210) |

변환식: 픽셀 = ((x − 110) × 2, (y + 100) × 2). viewBox `110 -100 1010 790` 기준이다.
