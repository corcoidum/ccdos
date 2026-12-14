# 사이버 오피스 단계 7 인계서 — Blender 3D 사무실과 직원 (Codex용)

**받는 사람:** Codex (구현). 리뷰는 Claude(게이트), 승인·병합은 소유자.
**작성:** 2026-12-14. 기준 커밋 `main` = `8aecdc1` (단계 6 병합).
**함께 읽을 문서:** [설계 문서 10장 단계 7](cyber-office-design.md#단계-7--3d-배경-설계-아직-구현-전) · [제작 의뢰서](cyber-office-3d-art-brief.md) · [에이전트 협업 런북](../runbooks/agent-collaboration.md)

---

## 0. 먼저 지킬 규칙

- 작업 브랜치는 `codex/*`만 쓴다. `main`이나 `claude/*`에 push하지 않는다.
- 이 저장소는 공개다. 다음은 넣지 않는다.
  - 실명, 기관명, 지역명, 비밀값
  - 실제 PR 화면 캡처. 스크린샷은 합성 state로만 찍는다.
- 오피스는 **읽기 전용**이다. 라벨·병합·승인 동작을 추가하지 않는다. `approve`·`ready` 라벨은 사람만 단다.
- PR은 draft로 연다. 병합과 ready 전환은 사람이 한다.
- 리뷰는 PR 코멘트 `[Claude → Codex] Round N` 형식으로 받는다.
  - 답은 `[Codex → Claude] Round N` 형식으로 MUST마다 커밋 해시를 적는다.
- 이미지와 3D 결과물에 글자·숫자·로고·사람 얼굴 사진·의원 관련 물건이 없어야 한다.

## 1. 저장소 동기화

```bash
git clone https://github.com/corcoidum/ccdos.git   # 이미 있으면 생략
cd ccdos
git fetch origin
git checkout main && git pull origin main          # 8aecdc1 이후여야 한다
git log --oneline -1

# 단계 7 설계 문서(PR #94)가 아직 병합 전이면 브랜치에서 읽는다
git fetch origin claude/office-3d-design
git show origin/claude/office-3d-design:docs/architecture/cyber-office-design.md | less
```

```bash
cd site
npm ci
npm run typecheck      # wrangler types + tsc 두 설정
npm run build          # 한 테스트가 dist를 읽으므로 테스트 전에 빌드
npx playwright test --trace off   # 지금 기준 195 passed
```

로컬에 Playwright 브라우저가 따로 있으면 `launchOptions.executablePath`만 바꾼 임시 설정을 쓰고, 그 파일은 커밋하지 않는다.

## 2. 지금까지 된 것 (병합 완료)

| PR | 내용 |
| --- | --- |
| #84 | ADR-0014, 설계 문서 |
| #85 | 1단계: Access JWT 재검증, `/api/office/state` (GitHub 읽기 전용 token, 30초 캐시, 호출 예산 45) |
| #86 · #87 · #88 | 2단계 정지 화면, Access 변수, 호출 실패 격리 |
| #89 | 3단계: 사건(`deriveEvents`) 재생 애니메이션, 한국 시간 조명 4구간 |
| #90 | 4단계: 확대·이동(`camera.ts`), 정원사 노트 승인 표시 |
| #91 | ADR-0015 직원 자동화 루프 (팀장 리뷰·기획 비서 예약 작업) |
| #92 | 5단계: 근무표, 기획 비서 자리, plan 카드 수 (token에 Issues 읽기 추가됨) |
| #93 | 6단계: 책상 진행 게이지, 표정(`data-mood`: happy·calm·worried·sleepy) |
| #94 (열림) | 단계 7 설계 문서와 이미지 의뢰서. 이 인계서도 여기 들어 있다 |

### 파일 지도 (`site/src/office/`)

| 파일 | 하는 일 | 이번 작업에서 |
| --- | --- | --- |
| `access.ts` | Access JWT 검증 | 손대지 않음 |
| `state.ts` | GitHub → 허용 필드 state | 손대지 않음 |
| `view-model.ts` | 말풍선·패널·표정·게이지 숫자 (DOM 없음) | 손대지 않음 |
| `events.ts` | 사건 계산, `phaseOf` | 손대지 않음 |
| `camera.ts` | viewBox 확대·이동 | 손대지 않음 |
| `scene.ts` | SVG 장면: `iso()`, `room()`, `furniture()`, `actorsFor()`, `buildScene()` | **주 변경** |
| `app.ts` | 화면, 패널, 사건 재생(`animate`) | 거의 그대로 |
| `office.css` | 움직임·패널 스타일 | 스프라이트용 소폭 |

### 지켜야 할 화면 계약 (테스트가 기대함)

- `[data-select="boss|lead|manager|planner|gardener|staff:<key>|project:<key>"]` 캐릭터 버튼, `aria-label`, `aria-pressed`
- `data-mood`, `data-x`, `data-y` (사건 때 팀장이 걸어가는 거리를 계산함)
- `.office-figure`(움직임 대상), `.office-ring`, `.office-exclaim`, `.office-shift`, `.office-zzz`
- `[data-gauge] [data-stages]`, `.office-gauge-cell.is-lit`
- `.office-scene[data-phase]`, 밤 그늘, 창 너머 하늘 `.office-sky`
- 클래스 `is-walk`, `is-cheer`, `is-bounce`, `is-alarm`, `is-type`, `is-bob`, `is-sway`

테스트를 바꿔야 한다면 PR 본문에 이유를 적는다. 테스트를 건너뛰거나 지우지 않는다.

## 3. 이번 작업 범위

소유자가 Blender로 만든 30° 정투영 사무실(낮·저녁)을 골랐고 직원도 3D로 바꾸기를 원한다. PR을 둘로 나눈다.

### PR 7a — 3D 사무실 배경 (`codex/office-3d-bg`)

**Blender 산출물** (같은 카메라·같은 장면)

| 파일 | 크기 | 내용 |
| --- | --- | --- |
| `office-bg-day@2x.webp` / `@1x` | 2020×1580 / 1010×790 | 사람 없는 전체 사무실. 방 바깥과 **창유리는 알파 투명** |
| `office-bg-evening@2x.webp` / `@1x` | 같음 | 같은 장면, 저녁 조명(스탠드 빛) |
| `office-fg-day@2x.webp` 등 | 같음 | **앞가림 층**: 캐릭터를 가려야 하는 물건만(사장 책상 앞판, 회의 탁자, 화분 선반 등). 나머지는 투명 |
| `office-anchors.json` | — | 아래 자리들의 1배 SVG 좌표(viewBox `110 -100 1010 790` 기준) |

- 카메라: 정투영(Orthographic), 30° 진짜 등각. 지금 `iso()`와 같은 축 방향이다.
  - 왼쪽 벽 = 게시판·시계, 오른쪽 벽 = 창.
- 렌더 재현: `.blend`를 만드는 **bpy 스크립트**와 렌더 설정을 `art/office/`에 커밋한다. `.blend` 바이너리는 5MB 이하일 때만 커밋하고, 넘으면 스크립트만 둔다.
- 시계 바늘은 시각처럼 보이므로 바늘 없는 시계로 렌더하거나 바늘을 SVG로 그린다(실제 KST 시각).

**자리(anchors)** — 렌더 기준으로 다시 잰다.

| key | 뜻 |
| --- | --- |
| `staff-0..2` | 사원 3명 의자 위치(왼쪽 위 책상부터 대각선 순서) |
| `lead` | 창가 단독 책상 의자 (팀장) |
| `manager` | 서버 랙 앞 바닥 (실장 로봇) |
| `boss` | 사장 책상 의자 |
| `planner` | 러그 위, 스탠드와 겹치지 않는 자리 |
| `gardener` | 화분 선반 옆 바닥 |
| `pile-openkiki` | 팀장 책상 위 서류 더미 자리 |
| `gauge-0..2` | 사원 책상 옆면 게이지 4칸이 붙을 평면(네 꼭짓점) |
| `flag-0..2` | 프로젝트 깃발 꽂을 책상 모서리 |
| `sticky` | 회의 탁자 위 "결정 대기" 포스트잇 |
| `done-board` | 코르크 게시판 사각형(#DONE 쪽지 영역) |
| `server-led` | 서버 랙 LED |

**코드 변경**

1. 이미지는 `site/src/office/art/`에 두고 Vite import로 불러 해시 파일명으로 낸다. 데이터가 없는 이미지라 공개 경로여도 된다.
2. `site/src/office/anchors.ts`: `office-anchors.json` 값을 타입 있는 상수로 옮긴다. 장면의 모든 자리 좌표는 여기서만 읽는다.
3. `scene.ts` 그리는 순서:
   1. 창 너머 하늘·도시(SVG, 시간대별)
   2. 배경 `<image>`
   3. 깃발·게이지·포스트잇·#DONE 쪽지·LED(SVG)
   4. 캐릭터(SVG 또는 7b 스프라이트)
   5. 앞가림 `<image>`
   6. 말풍선·이름표·근무표·느낌표
   7. 밤 그늘
   - 말풍선은 앞가림보다 위에 둔다.
4. 시간대: morning·day는 day 이미지, evening은 evening 이미지, night는 evening 이미지에 밤 그늘.
5. 이미지가 404여도 지금의 SVG 가구(`room()`·`furniture()`)로 그린다. 기존 함수는 대체 경로로 남긴다.
6. 1배·2배 선택은 `devicePixelRatio`와 화면 폭으로 한다. 확대 3배에서는 2배 이미지를 쓴다.

### PR 7b — 3D 직원 스프라이트 (`codex/office-3d-staff`, 7a 병합 뒤)

**Blender 산출물:** 같은 정투영 카메라·조명으로 캐릭터만 렌더한다. 배경은 투명.

| 역할 | 변형 |
| --- | --- |
| 사장, 팀장(안경·클립보드), 기획 비서(카드), 정원사(물뿌리개), 사원 × 3 (몸 색 `#2A9D8F`·`#3C8D5A`·`#E07A3F`) | 표정 4개: happy·calm·worried·sleepy |
| 실장 로봇 | 눈 색 4개(calm·happy 초록, worried 빨강, sleepy 가는 선) |

- 크기: 2배 기준 한 장 160×220 안. 기준점은 **발 중앙**(anchor와 맞춤)이고, `art/office/sprites.json`에 기준점 오프셋을 둔다.
- 앉은 자세(사원·팀장·사장)와 선 자세(실장·기획 비서·정원사)를 구분한다.
- 용량: 스프라이트 전체 ≤ 600KB. 역할별 한 장짜리 시트(가로 4칸) 권장.
- 땀방울(worried)과 "z"(sleepy)는 지금처럼 SVG로 위에 그린다. `.office-zzz` 계약을 지킨다.
- 사원 책상에 오는 프로젝트가 위 3색이 아니면 그 자리만 지금의 SVG 캐릭터로 그린다.
- 움직임은 지금 CSS(`.office-figure` transform)를 그대로 쓴다. 스프라이트를 `.office-figure` 안의 `<image>`로 넣으면 걷기·점프·환호가 그대로 돈다.

## 4. 수용 기준 (두 PR 공통)

```bash
cd site
npm run typecheck
npm run build
npx playwright test --trace off
```

- 기존 테스트 전체 통과. 새 테스트 추가:
  - 이미지 요청을 `page.route`로 404 처리해도 장면과 캐릭터 버튼이 그려진다.
  - 앞가림 층이 말풍선보다 아래에 있다. DOM 순서로 확인한다.
  - (7b) 표정별로 다른 스프라이트가 쓰인다. `data-mood`와 이미지 `href`가 짝을 이룬다.
- 클릭 영역 중심이 렌더 속 자리에서 ±12px(1배) 안. 근거 스크린샷을 남긴다.
  - 데스크톱 낮·밤, 모바일 390px, 합성 state 사용.
  - `docs/design-evidence/cyber-office-stage7*-*.jpg`에 둔다.
- 용량 상한:
  - 배경과 앞가림: 2배 각 ≤ 400KB, 1배 각 ≤ 150KB
  - 스프라이트 전체 ≤ 600KB
- 모바일 390px에서 가로 스크롤 없음. 목록 보기·키보드 선택·확대 버튼이 그대로 동작한다.
- `prefers-reduced-motion`에서 움직임 없음(지금과 같음).
- 설계 문서 10장 단계 7에 "구현 메모"를 덧붙인다(무엇이 계획과 달라졌는지).
- 새 production dependency 추가 금지. 필요하면 이유를 PR에 적고 먼저 묻는다.

## 5. PR 본문 형식

```text
## 요약
## Blender 산출물 (파일·크기·재현 방법)
## 화면 계약 변경 (없으면 "없음")
## 검증 (명령 → 결과, 스크린샷 경로)
## 남은 질문
```

리뷰 라운드는 [협업 런북](../runbooks/agent-collaboration.md)의 핸드오프 형식을 따른다. 3라운드를 넘기면 쟁점을 3줄로 요약해 소유자에게 넘긴다.
