# 사이버 오피스 설계안

**상태:** 설계 제안 — 구현은 Codex, 승인·배포·접근 설정은 사람
**결정 기록:** [ADR-0014](../adr/0014-private-cyber-office.md)
**시안 이미지:** [`docs/design-evidence/cyber-office-concept.jpg`](../design-evidence/cyber-office-concept.jpg)

![사이버 오피스 시안 — 밤 시간대 아이소메트릭 사무실](../design-evidence/cyber-office-concept.jpg)

## 1. 목적

여러 저장소에서 동시에 진행되는 Pull Request를 "지금 누구 차례인가"로 한눈에 본다. 표 대신 작은 사무실을 두고, 역할마다 캐릭터를 앉혀 실제 GitHub 신호가 바뀔 때만 움직이게 한다.

- 보는 사람: 소유자 1명 (소유자 결정, 11장)
- 대상 프로젝트: ESops(`endoscopy-os`), CoriOps(`coriops-nexus`), BATONG(`clinic-msg`), openkiki(`ccdos`)
- 하지 않는 것: 병합·승인·라벨 같은 쓰기 동작, 환자·직원·기관 데이터 표시, 공개 지식 지도와의 연결

## 2. 결정 요약

| 항목 | 결정 |
| --- | --- |
| 입장 | `/office`, Cloudflare Access 이메일 일회용 PIN (소유자 이메일만 허용) |
| 데이터 | Worker `/api/office/state` — JWT 재검증 후 GitHub REST를 읽기 전용 token으로 조회 |
| 실시간 | 브라우저 30초 폴링, Worker 30초 캐시. 이전 상태와 비교해 사건(event)을 만들고 그 사건이 애니메이션을 움직인다 |
| 렌더링 | 코드로 그리는 아이소메트릭 SVG(2단계에서 three.js 대신 채택, 아래 구현 메모). 외부 모델·이미지·CDN 없음 |
| 조작 | 보기 전용. 캐릭터를 누르면 해당 PR 목록과 GitHub 링크 |
| 접근성 | `prefers-reduced-motion`이면 정지 화면, 같은 정보를 목록 보기로 제공 |
| 공개 범위 | 내비게이션·사이트맵·지식 지도 제외, `noindex`, 번들 분리 |

## 3. 보안 설계

### 3.1 왜 "비밀 링크 + 비밀번호"를 화면에서 하면 안 되는가

이 저장소와 배포 번들은 공개다. 경로 이름과 화면 코드는 누구나 읽는다. 브라우저에서 비밀번호를 비교하면 비교 코드가 번들에 들어가고, 화면에 띄울 데이터도 이미 내려온 뒤다. **보호 대상은 화면이 아니라 데이터**이므로 문은 서버 쪽에 있어야 한다.

### 3.2 선택지

| 선택지 | 방식 | 판단 |
| --- | --- | --- |
| A. 클라이언트 비밀번호 | 번들 안에서 해시 비교 | **채택 안 함** — 보호가 되지 않음 |
| B. Worker Basic Auth | 비밀번호를 Worker secret으로, `/office*`·`/api/office/*`를 Worker가 막음 | 예비안 — 대입 방어·세션·로그아웃을 직접 만들어야 함 |
| C. Cloudflare Access | 사이트 앞단에서 이메일 PIN, Worker가 JWT 재검증 | **채택** — 저장소에 비밀번호 없음, 로그인 관리를 Cloudflare가 맡음 |

소유자가 말한 "비밀번호로 입장"은 C에서 **메일로 받는 6자리 PIN**이 된다. 소유자는 이 방식으로 정했다(2026-12-14). B는 Access를 쓸 수 없게 될 때만 쓰며, 그 경우 rate limit(분당 5회)과 실패 기록을 함께 구현한다.

### 3.3 이중 확인

```mermaid
sequenceDiagram
  participant B as 브라우저
  participant A as Cloudflare Access
  participant W as Worker (ccdos)
  participant G as GitHub REST
  B->>A: GET /office
  A-->>B: 이메일 PIN 로그인 (소유자 이메일만)
  A->>W: 요청 + Cf-Access-Jwt-Assertion
  W-->>B: /office 화면 번들
  B->>A: GET /api/office/state (30초마다)
  A->>W: 요청 + JWT
  W->>W: JWT 서명·aud·만료 검증 (실패 → 401, 데이터 없음)
  W->>G: 읽기 전용 token으로 조회 (캐시 30초, ETag)
  G-->>W: PR·check 정보
  W-->>B: 허용 필드만 담은 state JSON
```

- Worker 검증은 `*.workers.dev`처럼 Access를 거치지 않는 주소로 들어오는 경우를 막는다. JWT가 없거나 틀리면 화면 번들은 받아도 데이터는 받지 못한다.
- JWT 검증은 WebCrypto(RS256)와 Access 공개키(`https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`)로 한다. 새 라이브러리를 넣지 않는다. 공개키는 1시간 캐시한다.
- GitHub token은 fine-grained, 대상 저장소 4개에 한정, 권한은 `Pull requests: Read`·`Checks: Read`·`Metadata: Read`만 준다.
- 응답 헤더: `Cache-Control: private, no-store`, `X-Robots-Tag: noindex`.

### 3.4 데이터 최소화

state JSON에는 아래 허용 필드만 넣는다. PR 본문·코멘트 원문·파일 diff·작성자 이메일은 넣지 않는다.

```json
{
  "generatedAt": "2026-12-14T12:40:00Z",
  "projects": [
    { "key": "esops", "name": "ESops", "color": "#2A9D8F", "openPrs": 2 }
  ],
  "prs": [
    {
      "project": "esops",
      "number": 4,
      "title": "합성 예시 — 범위 문서 정리",
      "url": "https://github.com/<owner>/<repo>/pull/4",
      "draft": true,
      "authorKind": "claude",
      "ci": "failure",
      "mergeable": "clean",
      "verdict": "READY_FOR_HUMAN",
      "ageDays": 3,
      "owner": "boss"
    }
  ]
}
```

`owner`(다음 차례)는 Worker가 정한다. 규칙은 이미 쓰고 있는 관제실 수집 규칙과 같다.

| 조건 (위에서부터 먼저 맞는 것) | 다음 차례 |
| --- | --- |
| 충돌 또는 CI 실패 | 작성자 쪽 — Codex면 사원, 그 외 팀장 |
| Codex PR인데 Claude 판정 코멘트 없음 | 팀장(Claude) |
| 마지막 판정이 `CHANGES_REQUESTED` | 사원(Codex) |
| CI 진행 중 | 실장(자동화) |
| 그 밖 (`READY_FOR_HUMAN` 포함) | 사장(사람) |
| 14일 이상 변화 없음 | 사장 + "N일 멈춤 · 병합 또는 닫기 결정" 표시 |

### 3.5 호출 예산

- 저장소 4개 × (open PR 목록 1 + PR별 check 1 + 최근 코멘트 1). PR 15개 기준 1회 갱신에 약 50회.
- Worker 캐시 30초와 ETag 조건부 요청(304는 rate limit을 소모하지 않음)으로 실제 호출은 시간당 수백 회 수준. GitHub 한도 5,000회/시간의 10% 이내를 목표로 한다.
- 브라우저 탭이 숨겨지면(`visibilitychange`) 폴링을 멈춘다.

## 4. 사건(event) 만들기

브라우저는 직전 state와 새 state를 비교해 사건 큐를 만들고, 애니메이션은 큐에서 하나씩 꺼내 재생한다. 처음 입장할 때는 사건을 만들지 않고 현재 자세만 잡는다.

| 비교 결과 | 사건 | 화면 |
| --- | --- | --- |
| 새 PR 등장 | `pr_opened` | 해당 프로젝트 사원 책상에 서류가 올라옴 |
| CI 진행 → 성공 | `ci_passed` | 서버 랙 초록 불, 실장이 엄지 |
| CI 진행 → 실패 | `ci_failed` | 서버 랙 빨간 불, 작성자 쪽 캐릭터 머리 위 "!" |
| 판정 코멘트 추가 | `reviewed` | 팀장이 사원 책상으로 걸어가 쪽지를 놓고 돌아옴 |
| `owner`가 사장으로 바뀜 | `needs_human` | 서류가 사장 결재함으로 이동, 결재 숫자 +1 |
| PR 병합 | `merged` | 도장 → #DONE 보드에 쪽지가 붙음 |
| PR 닫힘(병합 아님) | `closed` | 서류가 파쇄기로 |
| 14일 정체 | `stale` | 서류에 먼지, 회의 탁자에 "결정 대기" 포스트잇 |

사건은 화면 오른쪽 "방금 일어난 일" 목록에도 시간과 함께 남는다. 목록은 브라우저 메모리에만 있고 저장하지 않는다.

## 5. 공간 구성

시안 이미지를 기준으로 한 방 하나, 구역은 아래와 같다.

| 구역 | 놓인 것 | 의미 |
| --- | --- | --- |
| 사원 책상 ×3 | 모니터, 프로젝트 깃발(ESops 청록 `#2A9D8F`, CoriOps 초록 `#3C8D5A`, BATONG 주황 `#E07A3F`) | 프로젝트별 구현 작업 |
| 팀장 책상 | 듀얼 모니터, 클립보드 | 리뷰·설계 게이트 |
| 사장 책상 | 결재함 3단, 스탠드 | 사람의 승인·병합 판단 |
| 서버 랙 | LED 줄 | CI·자동화 상태 |
| 회의 탁자 | 포스트잇 | 사람이 정할 QUESTION, 정체 PR |
| #DONE 보드 | 코르크 보드 쪽지 | 최근 병합 |
| 창문 | 도시 실루엣, 하늘 | 한국 시간에 따라 아침·낮·저녁·밤 |
| 화분 선반 | 화분, 물뿌리개 | 정원사(공개 기록 초안 에이전트) 자리 |

openkiki(`ccdos`) PR은 별도 책상 없이 팀장 책상 옆 서류 더미로 표시한다. 프로젝트가 늘면 사원 책상을 한 줄 추가한다(최대 6).

## 6. 캐릭터

머리가 큰 2.5등신, 둥근 몸통, 점 눈과 볼 터치. 얼굴 표정 대신 자세와 소품으로 상태를 보여 준다. 실존 인물을 닮게 만들지 않는다.

| 역할 | 실제 주체 | 생김새 | 평소 동작 | 바쁠 때 |
| --- | --- | --- | --- | --- |
| 사장 | 소유자(사람) | 테라코타 니트, 머그컵 | 서류 넘기기 | 결재 숫자 배지가 커지고 머리 위 말풍선 "결재 N건" |
| 팀장 · Claude | Claude 세션 | 둥근 안경, 클립보드 | 자리에서 메모 | 사원 책상으로 걸어감 |
| 사원 · Codex ×3 | Codex 세션 | 프로젝트 색 상의 | 타이핑 | 빠른 타이핑, 모니터에 코드 줄 흐름 |
| 실장 · 자동화 | CI·예약 작업 | 작은 로봇, 초록 눈 | 둥실 떠 있음 | 서버 랙 앞으로 이동, 눈 색이 CI 결과 |
| 정원사 | 공개 기록 초안 에이전트 | 밀짚모자, 물뿌리개 | 화분에 물 주기 | 새 초안 PR이 있으면 서류를 들고 사장에게 |

캐릭터 이름표는 역할과 프로젝트만 쓴다(예: "사원 · CoriOps"). 사람 이름은 쓰지 않는다.

## 7. 애니메이션 규칙

- **신호가 있을 때만 크게 움직인다.** 평소에는 2~4초 주기의 작은 동작(숨쉬기, 깜빡임)만.
- 한 번에 사건 하나. 큐가 길면 3개까지만 재생하고 나머지는 목록에만 남긴다.
- 이동은 책상 사이 고정 경로(격자 칸 단위)로만 하고, 걷기 1.2초 이내.
- 숫자는 애니메이션이 끝난 뒤에 바뀐다. 숫자와 말풍선이 서로 다른 값을 보여 주는 순간을 만들지 않는다.
- `prefers-reduced-motion: reduce`이면 이동·흔들림을 끄고 자세와 숫자만 바꾼다.
- 탭이 숨겨진 동안 쌓인 사건은 돌아왔을 때 한 줄 요약("자리를 비운 동안 3건")으로 보여 준다.

## 8. 분위기

| 한국 시간 | 창밖 | 실내 조명 |
| --- | --- | --- |
| 06–09 | 옅은 주황 하늘 | 창가 쪽 밝게 |
| 09–17 | 푸른 하늘, 구름 천천히 | 전체 고르게 |
| 17–20 | 노을 | 따뜻한 색 온도 |
| 20–06 | 밤, 도시 불빛, 달 | 스탠드와 모니터 불빛 위주, 서버 LED 강조 |

- 팔레트: 공개 사이트의 플라스터 `#F4EDE3`·테라코타 계열을 바닥과 벽에, 밤에는 배경 `#161B27`.
- 글꼴: 공개 사이트와 같은 IBM Plex Sans KR.
- 소리는 없다(소유자 결정, 11장).

## 9. 화면과 상호작용

- **데스크톱:** 왼쪽 사무실, 오른쪽 380px 패널(선택한 캐릭터의 PR 목록, "방금 일어난 일"). 상단 칩에 역할별 숫자.
- **모바일(폭 720px 미만):** 사무실을 위, 패널을 아래 시트로. 두 손가락 확대·이동은 지식 지도와 같은 방식.
- 캐릭터·책상을 누르면 패널이 그 역할의 PR로 바뀐다. PR 항목은 GitHub로 가는 링크 하나뿐이다.
- 목록 보기 버튼: 사무실 없이 역할별 표. 스크린 리더는 이 목록을 읽는다.
- 마지막 갱신 시각과 "30초마다 갱신 · 읽기 전용"을 항상 보인다. 갱신 실패 시 화면을 지우지 않고 "마지막 성공 HH:MM" 경고만 띄운다.

## 10. 구현 단계 (Codex 작업지시서)

각 단계는 별도 `codex/*` 브랜치·PR이다. Claude가 리뷰 라운드를 돌리고, 병합은 사람이 한다.

### 단계 1 — 문(gate)과 데이터

- `site/src/office/access.ts`: Access JWT 검증 (WebCrypto RS256, JWKS 1시간 캐시, `aud`·`exp`·`iss` 확인).
- `site/src/office/state.ts`: GitHub REST 조회, 허용 필드 변환, `owner` 규칙, 30초 캐시·ETag.
- `worker.ts`: `/api/office/state` 라우팅. 그 외 `/api/office/*`는 404.
- `wrangler.jsonc`: `secrets.required`에 `OFFICE_GITHUB_TOKEN`, `vars`에 `OFFICE_ACCESS_AUD`·`OFFICE_ACCESS_TEAM_DOMAIN`·`OFFICE_REPOS`.

수용 기준

- JWT 없음·서명 틀림·`aud` 다름·만료 → 모두 `401`, 본문에 PR 정보 없음 (단위 테스트)
- 허용 필드 외 키가 응답에 없음 (스냅샷 테스트, 합성 GitHub 응답 사용)
- `owner` 규칙 표의 6개 경우 각각 테스트
- 응답 헤더 `Cache-Control: private, no-store`, `X-Robots-Tag: noindex`
- 기존 `npm run build`·테스트 통과, 공개 `/api/answer` 동작 변화 없음

구현 메모 (단계 1, 2026-12-14)

- `OFFICE_GITHUB_TOKEN`은 `secrets.required`에 넣지 않았다. 넣으면 secret 등록 전 배포와 로컬 테스트 서버가 막힌다. 대신 token이 없으면 `503`을 돌려준다.
- 한 번 갱신에 쓰는 GitHub 호출은 최대 45회(`CALL_BUDGET`)다. Workers 무료 요금제의 요청당 subrequest 한도(50) 안에 머물기 위해서다. 넘으면 남은 PR은 `ci: "unknown"`으로 두고 응답에 `partial: true`를 붙인다.
- PR별 호출은 상세·check 2회, Codex PR은 판정 확인용 커밋·코멘트 2회를 더한다.

### 단계 2 — 정지 화면

- `/office` 라우트, 별도 chunk로 lazy-load (`import()`), 공개 내비게이션·사이트맵·지식 지도에 없음.
- 사무실 장면(방·가구·캐릭터)을 코드로 생성. 시안 이미지의 구도와 색을 따른다.
- 패널, 상단 칩, 목록 보기, 갱신 시각.

수용 기준

- 공개 첫 화면 번들 크기 변화 없음 (빌드 결과 비교)
- 데이터 `401`이면 사무실 대신 "입장 권한이 없습니다"만 표시
- Playwright: 데스크톱 1440×900, 모바일 390×844에서 가로 스크롤 없음, 캐릭터 클릭 시 패널 변경
- `<meta name="robots" content="noindex">` 존재

구현 메모 (단계 2, 2026-12-14)

- 렌더링은 three.js 대신 **코드로 만드는 SVG**로 했다. 장면이 정지된 아이소메트릭 도형뿐이라 WebGL이 필요 없고, 캐릭터를 버튼(`role="button"`, 키보드 Enter)으로 만들기 쉽고, 오피스 번들이 15KB(gzip 6KB)로 작다. 3단계 애니메이션도 CSS·SVG transform으로 충분하다고 보고, 부족하면 그때 다시 정한다.
- `/office`는 별도 HTML entry(`site/office.html`, `site/vite.config.ts`)다. Cloudflare 정적 자산의 기본 HTML 처리로 `/office` 요청에 `office.html`이 나간다. 공개 `index.html` 번들에는 오피스 코드가 없다(테스트로 확인).
- 검색 노출 금지는 `<meta name="robots">`와 `public/_headers`의 `X-Robots-Tag` 두 겹이다.
- 시안 대비 화면: [데스크톱](../design-evidence/cyber-office-stage2-desktop.jpg) · [모바일](../design-evidence/cyber-office-stage2-mobile.jpg) (합성 데이터).

### 단계 3 — 사건과 애니메이션

- state 비교 → 사건 큐, 7장 규칙대로 재생.
- 한국 시간 조명 4단계.
- `prefers-reduced-motion`, 탭 숨김 시 폴링 중지.

수용 기준

- 사건 생성 함수 단위 테스트: 4장 표의 8개 경우
- 처음 입장 시 사건 0개
- reduced-motion 에뮬레이션에서 위치 이동 없음

구현 메모 (2026-12-14)

- 사건 계산은 DOM을 만지지 않는 `site/src/office/events.ts`의 `deriveEvents(prev, next)`에 둔다. 재생은 `app.ts`가 **바뀌기 전 장면**에 class를 붙였다 떼는 방식이고, 재생이 끝난 뒤에 새 state로 다시 그린다. 그래서 숫자는 움직임이 끝난 뒤에 바뀐다.
- `merged`와 `closed`는 하나의 `pr_left`("목록에서 빠짐(병합 또는 닫힘)")로 합쳤다. Worker는 열린 PR 목록만 읽으므로 둘을 구분하려면 PR마다 호출이 더 필요하고, 호출 예산(45)을 쓴다. 화면은 #DONE 보드에 새 쪽지가 잠깐 붙는 것 하나다. 파쇄기는 만들지 않았다.
- 4장 표의 8개 경우는 7개 사건으로 테스트한다(`pr_left`가 2개 경우를 맡는다). 단위 테스트: `site/tests/office-events.spec.ts`.
- 거짓 사건을 막는 규칙
  - 저장소 목록을 못 읽은 때(state의 `listFailed`)에는 그 저장소 PR이 "빠졌다"고 보지 않고, 다음에 회복돼도 "새 PR"로 보지 않는다.
  - CI가 "모름"(checks 호출 실패)에서 바뀐 것은 사건이 아니다.
- 위치 이동은 팀장 걷기 하나뿐이다(작성자 자리 쪽으로 80%까지 갔다가 1.2초 안에 돌아옴). 나머지는 제자리 점프·흔들림·느낌표·랙 불빛·포스트잇 깜빡임이다.
- 한 번에 최대 3개를 재생하고 나머지는 기록에만 남긴다. 탭이 숨겨진 사이의 변화는 재생하지 않고 "자리를 비운 동안 N건" 한 줄로 남긴다. 움직임 줄이기 설정에서는 재생하지 않고 기록과 숫자만 바꾼다.
- 한국 시간 조명은 창밖 색(하늘·건물·해/달), 방 윤곽 덧칠, 스탠드 불빛 세기로 나타낸다. 밤에는 건물 창에 불이 켜진다. 구간은 30초 갱신 때 다시 계산한다.
- 시안 대비 화면: [시간대 4단계](../design-evidence/cyber-office-stage3-phases.jpg) (왼쪽 위부터 아침·낮·저녁·밤, 합성 데이터).

### 단계 4 — 확대·이동과 정원사 자리

처음 설계에는 없던 단계로, 소유자가 9장에서 아직 안 만든 확대·이동과 14장의 "정원사 초안 PR 수와 공개 노트 승인 대기 수 표시"를 골랐다(2026-12-14).

- 확대·이동
  - `site/src/office/camera.ts`가 SVG `viewBox`만 바꾼다. 배율 1~3배, 장면 밖으로 나가지 않는다.
  - 30초 갱신으로 장면을 다시 그려도 확대 상태를 유지한다.
  - 모바일: 두 손가락으로 확대·이동. 한 손가락은 페이지 스크롤과 캐릭터 선택에 둔다(지식 지도와 같은 방식).
  - PC: 휠로 확대. 확대한 상태에서 마우스로 끌어 이동하고, 끈 뒤의 클릭은 캐릭터 선택으로 보지 않는다.
  - 오른쪽 위 확대·축소·원래 크기 버튼(44px)은 키보드로도 쓸 수 있다.
- 정원사 자리
  - Worker는 공개 노트 저장소(key `openkiki`)의 codex가 아닌 PR만 바뀐 파일 목록을 읽는다(PR당 호출 1개, Pull requests 읽기 권한으로 충분).
  - 노트 PR인지는 `approval-evidence.yml`의 `NOTE_ONLY_PATTERN`과 같은 규칙으로 본다. 두 패턴이 같은지 테스트가 확인한다.
  - PR마다 `noteReview`를 내보낸다: `waiting`(approve 라벨 전), `approved`(라벨 받음, 병합 대기), 노트 PR이 아니면 `null`. 파일 이름과 라벨 원문은 응답에 넣지 않는다.
  - 정원사를 누르면 "초안 N건 · 승인 대기 N건 · 병합 대기 N건"과 해당 PR이 나온다. 상단 칩에 "노트 승인 N"을 더했다.
  - approve 라벨이 붙으면 `note_approved` 사건으로 정원사가 점프한다.
  - 승인 판단은 그대로 사람이 한다. 오피스는 읽기만 하고 라벨을 붙이거나 떼지 않는다.
- 시안 대비 화면: [데스크톱 확대](../design-evidence/cyber-office-stage4-desktop.jpg) · [모바일](../design-evidence/cyber-office-stage4-mobile.jpg) (합성 데이터).

### 단계 5 — 근무표와 기획 비서 자리

[ADR-0015](../adr/0015-staff-automation-loop.md)로 예약 직원(팀장 리뷰·기획 비서)이 생기면서 더한 단계다(2026-12-14). 새 저장소나 기록 없이 GitHub에 이미 남는 흔적만 읽는다.

- 근무표
  - 팀장·기획 비서·정원사 이름표 아래에 "다음 오늘 21:10"처럼 다음 근무 시각을 단다. 패널에는 "근무표 · 마지막 X · 다음 Y"가 나온다.
  - 시각은 화면 상수(`ROUTINE_SLOTS`)이고 [직원 자동화 루프 런북](../runbooks/staff-automation-loop.md) 하루 흐름과 같은 값이다. 예약 작업 시각을 바꾸면 둘 다 고친다.
  - 팀장의 "마지막"은 열린 PR에 남은 가장 최근 `[Claude → Codex]` 코멘트 시각이다. 닫힌 PR의 리뷰는 보지 않으므로 근사값이다. 정원사는 마지막 흔적을 읽지 않고 다음 시각만 보인다.
- 기획 비서 자리
  - 앞쪽 러그 위에 카드를 든 캐릭터를 둔다. 말풍선은 "제안 N건".
  - Worker는 저장소마다 `plan` 라벨이 붙은 열린 이슈 목록을 한 번 읽는다(저장소당 호출 1개). PR 세부 상태보다 먼저 읽어 호출 예산에 밀리지 않게 한다.
  - 응답에는 프로젝트별 숫자만 넣는다: `waiting`(ready 전), `ready`(사람이 채택), 마지막 카드 시각. 이슈 제목·본문·작성자는 넣지 않는다.
  - token에 `Issues` 읽기 권한이 없으면 `routines.plans`가 `null`이고 화면은 "권한 필요"로 보인다. PR 화면에는 영향이 없으므로 partial 경고는 띄우지 않는다.
  - 제안이 늘면 `plan_proposed`(기획 비서 점프), `ready`가 늘면 `plan_adopted`(기획 비서 환호). 앞뒤 중 한쪽이라도 `null`이면 비교하지 않는다.
  - 채택은 그대로 사람이 `ready` 라벨로 한다. 오피스는 라벨을 바꾸지 않는다.
- 시안 대비 화면: [데스크톱](../design-evidence/cyber-office-stage5-desktop.jpg) · [모바일](../design-evidence/cyber-office-stage5-mobile.jpg) (합성 데이터).

### 단계 6 — 책상 진행 게이지와 표정

소유자가 고른 화면 개선이다(2026-12-14). 서버 응답은 바꾸지 않고 이미 있는 PR 숫자로만 그린다.

- 책상 진행 게이지
  - 사원 책상 오른쪽 옆면에 4칸: 작업(사원) → CI(실장) → 리뷰(팀장) → 결재(사장). 그 프로젝트의 열린 PR이 있는 칸만 프로젝트 색으로 켜고, 2건 이상이면 숫자를 적는다.
  - 사원이나 서류 더미를 누르면 패널에 "진행 · 작업 1 → CI 0 → 리뷰 0 → 결재 1"이 나온다.
- 표정
  - 걱정(땀방울): 내 자리 PR에 CI 실패·충돌·14일 멈춤이 있거나, 기획 비서가 plan 카드를 못 읽을 때.
  - 집중: 할 일이 있을 때. 기분 좋음: 할 일이 없을 때. 조는 중(감은 눈과 "z"): 밤(KST)인데 할 일이 없을 때.
  - 실장 로봇은 눈 색으로 낸다(걱정이면 빨강, 조는 중이면 가는 선).
  - 표정은 숫자를 다시 보여 주는 장식이다. 판단 근거는 늘 패널의 PR 목록이다.
- 시안 대비 화면: [낮 확대](../design-evidence/cyber-office-stage6-day.jpg) · [밤 확대](../design-evidence/cyber-office-stage6-night.jpg) (합성 데이터).

## 11. 결정과 남은 질문

소유자 결정 (2026-12-14)

| 항목 | 결정 |
| --- | --- |
| 입장 방식 | 이메일 일회용 PIN (Cloudflare Access) |
| 들어올 수 있는 사람 | 소유자만 |
| 소리 | 없음 |

남은 질문 (정하기 전까지 권장안으로 구현)

| QUESTION | 선택지 | 권장 |
| --- | --- | --- |
| 사건 기록 보존 | ① 브라우저 메모리만 ② 하루치 Worker 저장 | ① (3단계는 ①로 구현, 최근 20건) |
| 대상 저장소 | 4개 고정 또는 변수로 추가 가능 | 변수 `OFFICE_REPOS` |

## 12. 사람이 할 일 (설정)

1. Cloudflare Zero Trust → Access → Applications → Self-hosted: 도메인의 `/office`와 `/api/office/*` 두 경로. 정책 Allow, Include: Emails = 소유자 이메일. 로그인 방법 One-time PIN.
2. 생성된 Application Audience(AUD) 값과 팀 도메인을 `wrangler.jsonc` vars에 넣는 PR을 Codex에게 요청(둘 다 비밀 아님).
3. GitHub → Fine-grained token: 대상 저장소 4개만, `Pull requests`·`Checks`·`Issues`·`Metadata` 읽기. 만료 90일. (`Issues`는 단계 5 기획 비서 카드 수용. 이미 만든 token은 권한만 더하면 되고 Secret을 다시 넣지 않는다.)
4. `npx wrangler secret put OFFICE_GITHUB_TOKEN` (값은 채팅·PR·커밋에 붙여 넣지 않는다).
5. 배포 뒤 시크릿 창에서 `/office` → PIN 요구, `*.workers.dev/api/office/state` → `401` 확인.

## 13. 위험

| 위험 | 대응 |
| --- | --- |
| Access 정책 누락 상태로 배포 | Worker JWT 검증이 데이터 응답을 막음 (단계 1 수용 기준) |
| token 유출 | 읽기 전용·저장소 4개 한정·90일 만료, secret으로만 보관 |
| 비공개 PR 제목에 민감한 말 | 대상 저장소 규칙상 실데이터 금지. 오피스는 본문·코멘트 원문을 가져오지 않음 |
| 공개 번들 비대화 | `/office` chunk 분리, 첫 화면 번들 크기 비교를 수용 기준에 넣음 |
| 애니메이션이 정보를 가림 | 숫자·목록이 항상 보이고, 목록 보기와 reduced-motion 제공 |
| GitHub 한도 소진 | 30초 캐시 + ETag, 탭 숨김 시 폴링 중지 |

## 14. 나중에

- GitHub webhook → Durable Object → SSE로 30초 지연을 수 초로 줄이기 (실측 필요 시 별도 ADR)
- 프로젝트별 방(층) 분리
