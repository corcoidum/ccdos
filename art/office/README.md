# 비밀 오피스 아트

## 노을 전망실

현재 `/office`는 [배경 3종](studio-sources.md)과 역할별 Blender 동작을 [studio](../../site/src/office/studio)에 둔다. `art/`의 기존 커피 휴식 시트와 재즈는 계속 사용한다. 배경과 앞가림은 768×512, 1536×1024 두 크기다. 화면 폭과 확대율에 따라 한 크기만 불러온다. 인물 위치와 클릭 영역은 1536×1024 원본의 [기준점](../../site/src/office/studio/anchors.json)을 따른다.

저장소 루트에서 아래를 실행하면 배경을 유지한 채 인물만 갱신한다. Blender 5.3.0과 기존 `site` 개발 도구의 sharp를 사용한다.

```sh
(cd site && npm ci)
BLENDER=/Applications/Blender.app/Contents/MacOS/Blender
OUT=$(mktemp -d)
"$BLENDER" -b -t 7 --factory-startup -noaudio --python-exit-code 1 \
  -P art/office/render.py -- day "$OUT" --studio &&
  node art/office/export-studio.cjs "$OUT" --actors-only
```

- [studio_pose.py](studio_pose.py)는 8명에 대해 투명 PNG 총 232장을 만든다. [sprites.json](sprites.json)의 휴식 프레임 규격과 발 위치를 공유하며 업무 시트는 한 줄에 4칸이다.
- 0~3은 표정, 4~19는 역할별 작업이다. 사원은 20~27에 작업 완료 반응, 팀장·기획 비서·정원사는 20~35에 양방향 걸음이 있다. [studio-motion.ts](../../site/src/office/studio-motion.ts)가 이동 거리로 걸음 프레임을 정한다.
- [export-studio.cjs](export-studio.cjs)는 투명도, 크기, 프레임 경계 잘림과 파일 용량을 확인한 뒤 결과를 쓴다. 배경도 내보내려면 같은 임시 폴더에 세 원본 PNG를 넣고 `--actors-only`를 생략한다.
- `cd site && OFFICE_EVIDENCE=studio npx playwright test tests/office-page.spec.ts -g '합성 장면'`으로 낮·저녁·밤·모바일 합성 화면을 `docs/design-evidence/cyber-office-sunset-*.jpg`에 다시 기록할 수 있다.

## 이전 사무실 7a·7b 렌더

점토풍 사무실은 `render.py`, 직원은 `staff.py`에서 기본 메시와 절차 재질로 구성한다. 외부 모델·폰트·이미지·상태 데이터는 읽지 않는다. 시계에는 눈금만 있다. 이름표·말풍선 등 동적 표시는 웹 화면의 SVG다.

## 배경과 앞가림 재현 (7a)

저장소 루트에서 실행한다. 확인한 환경은 Blender 5.3.0, Node.js와 `site/package-lock.json`의 sharp 0.34.5다. sharp는 기존 개발 도구가 설치한 패키지로, 웹 번들에서 사용하지 않는다.

```sh
(cd site && npm ci)
BLENDER=/Applications/Blender.app/Contents/MacOS/Blender
OUT=$(mktemp -d)
for phase in day evening; do
  "$BLENDER" -b -t 7 --factory-startup -noaudio --python-exit-code 1 \
    -P art/office/render.py -- "$phase" "$OUT" --blend || break
done
node art/office/export.cjs "$OUT"
git status --short site/src/office/art
```

- 다른 OS에서는 `BLENDER`를 Blender 실행 파일 경로로 바꾼다. `--blend`를 빼면 편집용 장면 저장을 생략한다. 중간 PNG, 좌표, 선택한 .blend는 임시 폴더에만 생성한다.
- 내보내기는 낮·저녁 좌표 일치, RGBA 크기, 창 12칸과 주요 가림 지점, 조명 간 알파 일치, 파일별 용량을 검사한 뒤 `site/src/office/art/`의 WebP 8개와 `office-anchors.json`을 갱신한다.
- 색과 압축 크기는 Blender·코덱 버전에 따라 달라질 수 있다. 2배는 원본, 1배는 같은 PNG의 Lanczos2 축소본이다. WebP 품질은 94부터 2씩 낮춰 2배 400,000바이트, 1배 150,000바이트 이하로 맞춘다. 알파 품질은 100이다.

## 직원 재현 (7b)

위와 같은 `BLENDER`, `OUT`과 `site`의 sharp를 사용한다. 직원만 다시 만들 때는 배경 렌더를 생략할 수 있다.

```sh
for phase in day evening; do
  "$BLENDER" -b -t 7 --factory-startup -noaudio --python-exit-code 1 \
    -P art/office/render.py -- "$phase" "$OUT" --sprites || break
done
node art/office/export.cjs "$OUT" --sprites
```

Windows에서는 별도 가상환경의 Python 3.13과 `bpy==5.3.0`으로도 렌더할 수 있다. 아래는 PowerShell에서 확인한 경로다. 가상환경과 중간 PNG는 저장소 밖에 둔다.

```powershell
$outDir = Join-Path $env:TEMP ("office-" + [guid]::NewGuid())
python -m venv "$outDir\venv"
$python = "$outDir\venv\Scripts\python.exe"
& $python -m pip install bpy==5.3.0
& $python art/office/render.py -- day $outDir --sprites
& $python art/office/render.py -- evening $outDir --sprites
node art/office/export.cjs $outDir --sprites
```

- `seat_at()`이 기록한 각 자리의 3D 위치에서 7a의 카메라 방향·픽셀 크기와 낮·저녁 조명을 유지한다. 방의 메시를 뺀 뒤 인형 하나씩 투명 배경으로 렌더한다. 저녁에는 방의 반사광이 빠지는 만큼 노출을 0.65 EV 높인다.
- [sprites.json](sprites.json)의 공통 프레임은 2배 152×192px, 왼쪽 위부터 발 중앙까지 (76, 168)px다. 화면에서는 크기와 오프셋을 모두 2로 나눠 1배 좌표에 맞춘다.
- 사장·팀장·사원 셋은 무릎을 굽혀 앉고, 기획 비서·정원사·실장 로봇은 선다. `staff-0..2`는 사원의 옷 색을 구별하는 키다. 프로젝트 순서가 바뀌어도 해당 프로젝트의 색으로 고른다.
- 내보내기는 RGBA 크기, 가장자리 잘림, 빈 프레임, 역할·조명별 표정 중복과 총량 600,000바이트를 검사하고 `site/src/office/art/office-sprite-{역할}-{표정}-{조명}.webp` 64장을 갱신한다. WebP 품질은 94, 알파 품질은 100이다.

## 카메라와 레이어

- 620 × 500, 벽 230. 1단위는 1cm다. 정투영 카메라 방향은 (−1, 1, −1)이며 바닥 축의 화면 기울기는 ±30°다. 2020 × 1580 RGBA, Cycles 24 samples, denoise, AgX High Contrast, 재질 난수 seed 17을 쓴다.
- `bg`는 완전한 방이다. 창 유리와 방 밖은 비운다. `fg`에서는 사장 책상·회의 탁자와 의자·화분 선반 외의 메시를 카메라에서만 숨겨 간접광과 그림자를 유지한다. 회의 탁자의 동적 쪽지 영역은 SVG에서 앞가림을 잘라 낸다.
- `project(x, y, z)`가 1배 SVG 좌표를 만든다. 2배 픽셀은 `((xSVG - 110) * 2, (ySVG + 100) * 2)`이다. 인물은 의자 밑 또는 발 중앙, 서류는 더미 밑면 중앙, 깃발은 받침 위, 사각형은 왼쪽 위부터 시계 방향이다. 3D 자리 수정 시 렌더와 JSON을 같이 갱신한다.

## 창가 커피 코너와 재즈

- 에스프레소 바·안락의자·원형 테이블은 `render.py`의 `coffee_corner()`가 만든다. `office-anchors.json`의 `coffee`는 잔 표면 중앙이다. 같은 점을 SVG 김과 카메라 확대에 쓴다. 버섯등은 저녁 배경에만 빛을 더한다.
- [창가 자리](../../site/src/office/art/coffee-jazz.mp3)는 이 장면을 위해 만든 80 BPM, 32마디, 96초짜리 스테레오 연주곡이다. [jazz.py](jazz.py)에 코드 진행과 선율이 있다. 전자피아노, 말렛, 베이스, 브러시 소리를 직접 합성하고 마지막 잔향은 첫 마디에 이어 붙인다. 외부 곡이나 녹음 샘플을 쓰지 않는다.
- 음원 제작에만 Python 3.14, NumPy, SciPy, FFmpeg 9.0.2의 libmp3lame을 사용했다. 사이트 빌드와 실행에는 추가 패키지가 필요 없다. 아래 명령은 저장소 루트에서 실행하고, 결과는 임시 폴더에서 들어본 뒤 필요한 경우에만 교체한다.

```sh
AUDIO=$(mktemp -d)
python3.14 -m venv "$AUDIO/venv"
"$AUDIO/venv/bin/python" -m pip install numpy==2.5.5 scipy==1.18.1
"$AUDIO/venv/bin/python" art/office/jazz.py "$AUDIO/jazz.wav"
ffmpeg -i "$AUDIO/jazz.wav" -map_metadata -1 -codec:a libmp3lame -b:a 112k "$AUDIO/coffee-jazz.mp3"
```

## 커피 휴식 동작

방을 렌더할 때 잔을 안락의자 쪽으로 당겨 놓고 `coffee`(잔 표면)와 `coffee-stop`(발 중앙)을 함께 내보낸다. 기존 직원 좌표는 유지한다. 위 배경 렌더와 같은 `BLENDER`, `OUT`으로 다음을 실행한다.

```sh
for phase in day evening; do
  "$BLENDER" -b -t 7 --factory-startup -noaudio --python-exit-code 1 \
    -P art/office/render.py -- "$phase" "$OUT" --breaks || break
done
node art/office/export.cjs "$OUT" --breaks
```

- [coffee_pose.py](coffee_pose.py)는 [staff.py](staff.py)의 인형과 카메라를 사용한다. 사원 셋과 팀장 각각 낮·저녁에 64장씩 총 512장을 렌더한다. 동작은 Cycles 10 samples, 배경과 앞가림은 24 samples다.
- [sprites.json](sprites.json)의 `breaks`는 184×208px 프레임과 발 중앙 (92, 184), 한 벌당 8행 8열을 정의한다. 내보내기는 프레임 크기·알파·경계 잘림과 한 벌당 300,000바이트 상한을 검사한다.
- 동작 순서는 기립 0–5, 네 방향 보행 6–37, 방향 전환 38–41, 잔을 향해 손 내밀기 42–46, 들어 올리기 47–54, 마시기 55–63이다. 잔을 놓고 앉을 때는 해당 동작을 거꾸로 재생한다.
- `office-row-*`는 직원이 책상 뒤를 지나갈 때 쓰는 앞가림이다. `office-saucer-*`는 잔이 손에 있는 동안만 탁자 위 잔과 김을 대신한다. 브라우저는 출발할 때 해당 직원과 조명에 맞는 동작 한 벌, 앞가림과 잔받침을 불러온다.

## 화면 확인

```sh
cd site
npm run typecheck
npm run build
npx playwright test --trace off
# 7b 합성 장면의 증거 JPG 3장을 다시 만들 때만 실행
OFFICE_EVIDENCE=1 npx playwright test tests/office-page.spec.ts --trace off
# 창가 커피 코너를 포함한 낮·밤·모바일·확대 화면을 기록할 때
OFFICE_EVIDENCE=coffee npx playwright test tests/office-page.spec.ts --trace off
# 잔을 든 합성 화면을 기록하고 왕복 경로를 검증할 때
OFFICE_EVIDENCE=break npx playwright test tests/office-page.spec.ts tests/office-motion.spec.ts --trace off
```

실제 API 응답은 캡처하지 않는다. 합성 테스트가 `/api/office/state`를 가로채고 시간을 고정한다. 장면은 1배 SVG로 역변환한 버튼 중심 오차와 기준점의 실제 클릭 대상을 함께 검사한다.
