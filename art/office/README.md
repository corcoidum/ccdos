# 사이버 오피스 7a 렌더

선정된 점토풍 사무실을 `render.py`에서 기본 메시와 절차 재질로 구성한다. 외부 모델·폰트·이미지·상태 데이터는 읽지 않는다. 시계에는 눈금만 있다. 직원과 동적 표시는 웹 화면의 SVG다.

## 재현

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

## 카메라와 레이어

- 620 × 500, 벽 230. 1단위는 1cm다. 정투영 카메라 방향은 (−1, 1, −1)이며 바닥 축의 화면 기울기는 ±30°다. 2020 × 1580 RGBA, Cycles 24 samples, denoise, AgX High Contrast, 재질 난수 seed 17을 쓴다.
- `bg`는 완전한 방이다. 창 유리와 방 밖은 비운다. `fg`에서는 사장 책상·회의 탁자와 의자·화분 선반 외의 메시를 카메라에서만 숨겨 간접광과 그림자를 유지한다. 회의 탁자의 동적 쪽지 영역은 SVG에서 앞가림을 잘라 낸다.
- `project(x, y, z)`가 1배 SVG 좌표를 만든다. 2배 픽셀은 `((xSVG - 110) * 2, (ySVG + 100) * 2)`이다. 인물은 의자 밑 또는 발 중앙, 서류는 더미 밑면 중앙, 깃발은 받침 위, 사각형은 왼쪽 위부터 시계 방향이다. 3D 자리 수정 시 렌더와 JSON을 같이 갱신한다.

## 화면 확인

```sh
cd site
npm run typecheck
npm run build
npx playwright test --trace off
# 합성 장면의 증거 JPG 3장을 다시 만들 때만 실행
OFFICE_EVIDENCE=1 npx playwright test tests/office-page.spec.ts --trace off
```

실제 API 응답은 캡처하지 않는다. 합성 테스트가 `/api/office/state`를 가로채고 시간을 고정한다. 장면은 1배 SVG로 역변환한 버튼 중심 오차와 기준점의 실제 클릭 대상을 함께 검사한다.
