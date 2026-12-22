# 노을 전망실 배경 원본

시안에 사용한 3:2 그림에서 고정된 인물을 지우고, 빈 방을 기준으로 두 조명을 더 만들었다. 세 편집 모두 내장 ImageGen을 사용했다. 실제 오피스 화면과 업무 데이터는 생성 입력에 포함하지 않았다. 인물·애니메이션은 [studio_pose.py](studio_pose.py)에서 Blender로 렌더한다.

게임 화면에서 쓰는 파일은 [studio](../../site/src/office/studio)의 `office-{bg,fg}-{day,evening,night}@{1,2}x.webp`다. 배경 원본 PNG는 따로 보관한다. 프롬프트를 다시 실행하면 가구 위치가 달라질 수 있다. 기존 원본을 재사용할 때는 아래 해시를 확인하고 새 그림으로 교체할 때는 [기준점](../../site/src/office/studio/anchors.json)과 [가림 영역](export-studio.cjs)을 다시 맞춘다.

| PNG | SHA-256 |
| --- | --- |
| sky-studio.png (선택한 시안) | `8b081be8348e1f7fabd558a14d0308cd491778135d3ab771803f911f655c033b` |
| evening.png | `966d045182a8bc38d335388ac4ae568325edb7b3ebe83e85edf317b8ceab731b` |
| day.png | `c01e00c451e133f7f807ea1c4ff62b57be41718f8c92f12e071f2bd23991b7e4` |
| night.png | `4e42c64c145424450ea1453b6520bedd4fde0a4360a10ab60e355e2eb34d72df` |

## 시안 → evening.png

> Precise, minimal inpainting for an interactive game background plate. Remove ONLY the four people, including their hands, hair, bodies, and the sheet held in the boss's hands, from this EXACT supplied picture. Leave all FOUR now-empty chairs in the exact same positions and same sizes at their desks. Retain the three small teal office chairs and the terracotta executive chair, retain all three desks computers, screens, keyboards and mugs, the large executive desk, server, planners rug, plants, empty floor, compass rose, and all decorations and reflections as-is. No people, no extra changes. Keep the identical isometric perspective and placement of every single object to allow later character registration by pixel coordinates. Do NOT recompose, change lighting, zoom or crop. Keep the image 1536 x 1024 horizontal 3:2, same sunny orange pink purple sunset, original colors, same modest miniature proportions. No text UI or watermarks.

## evening.png → day.png

> EDIT just the lighting in this empty isometric game background, a matched time-of-day variation. Preserve the exact composition pixel-for-pixel at 1536 by 1024 with the same camera, contrast, materials, styling and floor. Keep the entire layout registered EXACTLY for game characters to be added later. The outside scene changes from sunset to a gorgeous clear late afternoon blue sky, bright turquoise and deep blue harbor, tiny dreamy coral and gold clouds, a warm soft sunny glow from upper right. Sun high outside of the frame. Maintain very warm golden daylight spilling across wood floor, bright amber cove trim on furniture, vibrant colors, magical and lush atmosphere. Don't change furniture, chairs, compass, pinboard, server, architecture, or any other details. No people, no words, no UI, no crop or extra objects.

## evening.png → night.png

> Edit this exact empty isometric game room as a matched light variant. Change ONLY lighting to late NIGHT. Lock composition PIXEL FOR PIXEL: identical 1536x1024 camera, framing, all furniture positions, paper tray, chair outlines, plants, compass, computers, pin board, lamps, backdrop city geometry and scale; no people or new objects. Replace the yellow sun with a small white crescent moon at the same spot. Rich indigo-purple blue night sky and sea with twinkling lights on the bridge and glowing skyscraper windows. The interior is cozy and bright from warm apricot practical lighting and cool blue reflected light and screen glow, readable open light wood floor, bright jewel tones, lovely cinematic 3D miniature. Do not change any object shape or placement or add characters. No typography, no labels, no watermarks.
