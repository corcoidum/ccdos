# CORCOIDUM OS Fluid Shell Design QA

## Comparison Target

- Source visual truth:
  - `docs/design-evidence/user-width-mismatch-os.jpg`
  - `docs/design-evidence/user-width-mismatch-garden.jpg`
  - `docs/design-evidence/user-width-mismatch-lab.jpg`
  - `docs/design-evidence/user-width-mismatch-projects.jpg`
- Rendered implementation:
  - `docs/design-evidence/os-fluid-shell-desktop.png`
  - `docs/design-evidence/garden-fluid-shell-desktop.png`
  - `docs/design-evidence/lab-fluid-shell-desktop.png`
  - `docs/design-evidence/projects-fluid-shell-desktop.png`
- Full-view comparison evidence: `docs/design-evidence/os-width-source-vs-fluid-shell.jpg` (left: source, right: implementation).
- Focused comparison evidence: a separate crop was not needed. The normalized `3046 × 802` comparison keeps the header, complete hero boundary, first content boundary, typography, CTA group, and both outer alignment rails readable in one image.
- Desktop viewport: requested `1536 × 1024`; browser content viewport `1521 × 1014` after the native scrollbar.
- Tablet viewport: requested `1024 × 900`; browser content viewport `1009 × 900`.
- Mobile viewport: requested `390 × 844`; browser content viewport `375 × 844`.
- State: public route default state, dark theme, no authentication, reveal transition settled for `850ms`, primary CTA idle.

## Findings

- No actionable P0, P1, or P2 findings remain.
- [P3] The desktop hero preserves each illustration's original `3:2` frame instead of cropping it to fill the full row height.
  - Location: `.hero-frame` in all four routes.
  - Evidence: the implementation leaves a small amount of dark breathing room above and below the image at wide viewports; all constellation subjects and edge details remain visible.
  - Impact: the image band is slightly less full-bleed than the source, but asset fidelity is higher and the dark edge blends into the surrounding surface.
  - Follow-up: only switch to a crop if route-specific art-directed focal points are defined.
- [P3] Korean display type still depends on locally available serif fallbacks.
  - Location: hero and section headings.
  - Impact: exact line metrics can vary slightly by operating system, while the tested layouts remain readable and overflow-free.
  - Follow-up: self-host a licensed Korean variable font if cross-platform metric parity becomes a brand requirement.

## Required Fidelity Surfaces

- Fonts and typography: passed. Existing display serif/body sans tokens were preserved. Desktop hierarchy and mobile wrapping remain coherent; no clipping or orphaned controls were observed.
- Spacing and layout rhythm: passed. Header, hero inner frame, every `.content-section`, and footer now share one `--shell-width`. At desktop the measured frame is `1360px` from `80.5px` to `1440.5px`; at mobile it is `335px` from `20px` to `355px`.
- Colors and visual tokens: passed. Forest, ivory, coral, moss, gold, and divider tokens are unchanged. Active, hover, focus, and primary-action states retain their existing contrast.
- Image quality and asset fidelity: passed. All four real `1536 × 1024` raster illustrations are retained at natural `3:2` ratio. No placeholder, CSS drawing, handcrafted SVG, stretch, or missing asset was introduced.
- Copy and content: passed. Route-specific Korean/English copy is unchanged; the redesign affects layout and interaction behavior only.
- Icons: passed. Existing raster logo and illustration-contained symbols remain unchanged; no substitute icon art was added.
- States and interactions: passed. Browser testing covered SPA navigation and the Lab same-page CTA. The CTA updates the hash, scrolls below the sticky header, and transfers focus to `#wiki-search`. Existing Playwright coverage also passes for Garden filter/modal, Lab search/modal/answer fallback, swipe/wheel route movement, and Projects legend.
- Responsiveness: passed. All four routes share the same fluid outer frame at desktop, tablet, and mobile. The hero changes from two columns to one at `1100px`; no global horizontal overflow was measured.
- Accessibility: passed. Semantic landmarks, skip link, active navigation state, alt text, focus-visible treatment, reduced-motion handling, 44px+ controls, modal focus return, and same-page CTA focus transfer remain present.

## Comparison History

### Pass 1 — blocked

- [P1] The source used three width policies: viewport-wide hero, max-width header/content, and a full-width OS journey exception. This produced the visible top/bottom width mismatch.
- [P2] The first fluid-shell implementation retained the two-column hero too close to tablet width, causing excessive title wrapping around `1024px`.
- [P2] Same-page CTA links scrolled but did not transfer keyboard focus, and `#wiki-search` lacked the sticky-header scroll offset.
- Fixes: added one responsive `--shell-width`, wrapped all heroes with `.hero-inner`, applied the shell to header/content/footer, removed the journey width exception while retaining its full-bleed color band, changed hero tracks to `minmax(0, …)`, moved the one-column transition to `1100px`, and added shared hash navigation with focus transfer.
- Post-fix evidence: `docs/design-evidence/os-fluid-shell-desktop.png`, `docs/design-evidence/os-fluid-shell-tablet.png`, `docs/design-evidence/os-fluid-shell-mobile.png`, and `docs/design-evidence/os-width-source-vs-fluid-shell.jpg`.

### Pass 2 — passed

- Browser geometry: header, hero, and first content section share identical left/right/width values at desktop, tablet, and mobile.
- Browser interactions: `OS → Garden → Lab → Projects` navigation resolved uniquely; `검색 직접 써보기` reached `/lab#wiki-search`, focused the section, used `84px` scroll margin, and placed the section below the `65px` sticky header.
- Browser console: zero warning/error entries after the primary interaction checks.
- Automated verification: TypeScript typecheck, production build, and all 15 Playwright tests passed.

## Implementation Checklist

- [x] One fluid shell token controls header, hero, body sections, and footer.
- [x] Four route heroes use the shared wrapper without duplicating route code.
- [x] Tablet and mobile layouts stack without horizontal overflow.
- [x] Same-page CTA history, scrolling, and focus behavior work.
- [x] Desktop, tablet, and mobile evidence captured.
- [x] Geometry regression test added for all four routes and three viewports.
- [x] Typecheck, build, browser interaction checks, and Playwright suite passed.

## Follow-up Polish

- P3: self-host a Korean display font if exact cross-platform line metrics become necessary.
- P3: define route-specific image focal points before considering a full-height crop treatment.

final result: passed

# Living Values Global Drawer Extension QA

## Comparison Target

- Source visual truth: `docs/design-evidence/living-values-os-source.png`.
- Rendered implementations:
  - `docs/design-evidence/living-values-garden-implementation.png`
  - `docs/design-evidence/living-values-lab-implementation.png`
  - `docs/design-evidence/living-values-projects-implementation.png`
- Full-view comparison evidence: `docs/design-evidence/living-values-primary-routes-comparison.jpg` (top-left: OS source, top-right: Garden, bottom-left: Lab, bottom-right: Projects).
- Viewport and density: `1280 × 720` CSS px, `devicePixelRatio: 1`; every individual source/implementation capture is `1280 × 720` px. The comparison sheet is an unscaled `2560 × 1440` px 2×2 composition.
- State: dark theme, Living Values drawer open, H.O.P.E expanded with three approved records, motion settled.
- Focused comparison: a separate crop was not needed because the drawer occupies `540 × 636` CSS px and its typography, spacing, icon, dividers, counts, and record rows remain readable at native size in the combined evidence.

## Findings

- No actionable P0, P1, or P2 findings remain.
- The Garden, Lab, and Projects implementations reproduce the OS source drawer at the same position, dimensions, hierarchy, colors, content, and expanded state.
- No P3 follow-up specific to this extension was identified.

## Required Fidelity Surfaces

- Fonts and typography: passed. The same heading, body, count, and record-date typography is reused through the shared component and style tokens.
- Spacing and layout rhythm: passed. Every route measured the drawer at `540 × 636` CSS px, anchored at `x: 38.390625`, `y: 64`; header alignment and internal row rhythm match the OS source.
- Colors and visual tokens: passed. Forest, ivory, coral, moss, gold, opacity, dividers, and focus/expanded tokens are unchanged.
- Image quality and asset fidelity: passed. The official menu icon asset and existing route hero assets remain unchanged; no placeholder or code-drawn replacement was introduced.
- Copy and content: passed. Drawer heading, hint, H.O.P.E label, three approved note titles, dates, counts, and value-space link match the source.
- Interaction and accessibility: passed. All four primary routes expose the labelled trigger; accordion state, note counts, modal opening, modal close return, Esc focus restoration, `aria-expanded`, `aria-hidden`, and `inert` behavior are covered by browser and Playwright checks.
- Responsiveness: passed. Desktop captures showed no horizontal overflow; the existing `390 × 844` mobile drawer test continues to pass.

## Comparison History

### Pass 1 — passed

- The shared drawer code and existing style tokens produced no visible route-specific drift.
- Garden, Lab, and Projects each kept their active top-navigation indicator and route-specific hero while the overlay remained visually identical to OS.
- Browser console: zero warning/error entries after the Projects interaction check.
- Primary interactions checked: drawer open, H.O.P.E expand, three-note list rendering, and route-preserving note modal behavior.

## Implementation Checklist

- [x] Reuse one global drawer implementation across OS, Garden, Lab, and Projects.
- [x] Preserve the existing value-space routes without adding the drawer there.
- [x] Add route-level regression coverage for trigger, drawer, accordion, note count, and Projects modal return.
- [x] Scope Garden note-modal locators to visible page content now that identical notes also exist in the header drawer.
- [x] Run typecheck, production build, full Playwright suite, visual comparison, overflow check, and console check.

## Follow-up Polish

- None required for this extension.

final result: passed

# OS Constellation Map — Design QA

## 검수 대상

- Desktop reference: `docs/design-evidence/os-constellation-map-reference.jpg`
- Mobile reference: `docs/design-evidence/os-mobile-links-reference.jpg`
- Source asset: `site/public/assets/constellation-os.jpg`
- Implementation: `http://127.0.0.1:4176/os`
- Desktop evidence: `docs/design-evidence/os-constellation-map-final.jpg`
- Mobile evidence: `docs/design-evidence/os-mobile-links-final.png`
- Full-view comparison: `docs/design-evidence/os-constellation-map-comparison.jpg`
- Focused mobile comparison: `docs/design-evidence/os-mobile-links-comparison.png`

## 비교 조건

- Reference dimensions: 1140 × 950 px (제공된 cropped composition)
- Desktop implementation map: 1352 × 903 px at 1440 × 900 viewport
- Mobile reference: 702 × 1402 px device screenshot, approximately 343 CSS px at DPR 2
- Mobile implementation map and navigation: 301 × 274 px at 343 × 800 CSS viewport, DPR 1
- Density normalization: reference focused crop displayed at 50%; implementation captured with Playwright `scale: css`
- State: `/os` constellation figure visible; desktop overlay links and mobile single-row navigation
- Focus region: constellation image and OS/Garden/Lab/Projects navigation

## Fidelity surfaces

| Surface | Result | Evidence |
| --- | --- | --- |
| Typography | Passed | 기존 serif hierarchy를 유지하고 desktop에서 reference에 가까운 link scale을 적용했다. |
| Spacing / layout | Passed | Intro band 아래에 full-width 3:2 map을 배치하고 기존 page shell 및 borders를 유지했다. |
| Colors / tokens | Passed | 기존 ivory, orange, green-black, line tokens만 사용했다. |
| Image quality / asset fidelity | Passed | 기존 1536 × 1024 source asset을 늘이거나 재생성하지 않고 `object-fit: contain`으로 표시했다. |
| Copy / content | Passed | 기존 OS copy, CTA, route label을 변경하지 않았다. |
| Responsiveness / accessibility | Passed | 1440, 1024, 768 px의 비례 overlay와 430, 390, 360, 320 px의 단일행 nav에서 no-crop, no overflow, 44 px target을 확인했다. |

## Comparison history

1. Pass 1 — P2: overlay link text가 reference보다 작았다. Fluid `clamp()` scale로 확대했다.
2. Pass 1 — P2: touch viewport에서 decorative floating animation이 click 위치를 흔들 수 있었다. 1100 px 이하에서는 animation을 제거했다.
3. Pass 1 — P2: intro copy가 map의 첫 노출을 늦췄다. Desktop intro band를 압축하고 map을 다음 full-width row로 이동했다.
4. Pass 2 — P2: 기존 mobile nav에서 Projects가 두 번째 행으로 내려갔다. Mobile nav를 `repeat(4, minmax(0, 1fr))` grid와 compact fluid type으로 변경했다.
5. Final pass: desktop에서는 네 link가 별자리의 비례 좌표를 유지하고, mobile에서는 네 link가 한 행에서 동일한 44 px touch target을 유지한다. Post-fix evidence는 `docs/design-evidence/os-mobile-links-comparison.png`이다.

## Intentional difference

Desktop reference는 1140 × 950 비율로 원본 좌우·하단 일부가 잘린 composition이다. 구현은 사용자의 “브라우저가 변경되어도 그림이 잘리지 않게” 요구에 따라 1536 × 1024 원본의 3:2 비율 전체를 유지한다. Mobile에서는 비례 좌표 overlay 대신 사용자가 요청한 4개 링크 단일 행을 지도 아래에 배치한다.

## Automated evidence

- Playwright: 43 passed
- Python unittest: 67 passed
- `npm run typecheck`: passed
- `npm run build`: passed
- Architecture, privacy, public content, public graph gates: passed
- Actual mobile Projects link navigation: `/os` → `/projects` passed
- Browser console: 0 errors, 0 warnings on `/os`

final result: passed

---

# OS Desktop Hero Composition Restoration — Design QA

## 검수 대상

- 사용자 문제 화면: `C:/yTemp/codex-clipboard-9adb5209-1ca6-4162-a6a2-84304a21135e.png`
- Source visual truth: `docs/design-evidence/os-fluid-shell-desktop.png`
- Implementation: `http://127.0.0.1:4173/os`
- Desktop implementation screenshot: `docs/design-evidence/os-hero-restored-desktop.png`
- Mobile regression screenshot: `docs/design-evidence/os-hero-restored-mobile.png`

## 비교 조건

- Source pixels: 1536 × 1024 px
- Implementation pixels: 1536 × 1024 px
- Desktop CSS viewport: 1521 × 1024 px (15 px vertical scrollbar 제외), DPR 1
- Mobile CSS viewport: 375 × 844 px (390 px override에서 scrollbar 제외), DPR 1
- State: `/os` initial route, reveal transition settled
- Full-view comparison: 이전 승인 desktop screenshot과 복원된 desktop screenshot을 같은 1536 × 1024 입력에서 비교
- Focused comparison: desktop hero의 copy/image 비율과 mobile 4-link navigation geometry. 별도 crop 없이 원본 screenshot에서 충분히 판독 가능했다.

## Fidelity surfaces

| Surface | Result | Evidence |
| --- | --- | --- |
| Typography | Passed | OS title을 최대 3rem으로 유지해 source와 같은 3줄 hierarchy와 hero 높이를 회복했다. |
| Spacing / layout | Passed | 0.9fr / 1.1fr desktop split, 606 px hero 높이, 오른쪽 3:2 image frame이 source 구도와 일치한다. |
| Colors / tokens | Passed | 기존 night, ivory, coral, line token을 변경하지 않았다. |
| Image quality / asset fidelity | Passed | 기존 `constellation-os.jpg`를 재생성·stretch·crop하지 않고 contain으로 유지했다. |
| Copy / content | Passed | 현재 승인된 copy와 CTA를 변경하지 않았다. Source의 이전 영문 credo와 다른 점은 기존 제품 copy 변경이며 이번 구도 복원 범위 밖이다. |
| Responsiveness / accessibility | Passed | Desktop 1440/1280/1120 두 열, mobile 430/390/360/320의 4개 링크 단일 행, 44 px target, no overflow를 확인했다. |

## Comparison history

1. Initial — P1: desktop에서 intro band 아래 full-width map이 첫 화면을 과도하게 점유해 copy와 image의 관계가 끊겼다.
2. Pass 1 — P2: 단순 직전 CSS 복원만으로는 0.82fr copy column에서 title이 6줄, hero가 약 790 px로 길어져 이전 승인 화면보다 밀도가 높았다.
3. Fix — OS desktop만 0.9fr / 1.1fr로 조정하고 title을 최대 3rem으로 제한했다. Mobile 4-link navigation은 유지했다.
4. Final — source와 implementation 모두 1536 × 1024에서 copy/image split, 3줄 title, 3:2 map 위치가 실질적으로 일치했다. Console error·warning은 0건이다.

## Automated evidence

- Playwright full regression: 43 passed (desktop/mobile hero targeted checks 4 passed)
- `npm run typecheck`: passed
- `npm run build`: passed
- Browser console: 0 errors, 0 warnings on desktop and mobile `/os`
- Desktop horizontal overflow: 0 px
- Mobile horizontal overflow: 0 px

## Follow-up polish

- 현재 요청 범위에서 남은 P0/P1/P2는 없다.
- 필요하면 별도 iteration에서 desktop hero의 copy와 image 비율을 2–3% 단위로 미세 조정할 수 있다.

final result: passed

---

# ZIP Editorial Redesign — Design QA

## 검수 대상

- 사용자 제공 source: `C:/Users/user/Downloads/CCDOS 사이트 리디자인.zip`
- Source visual truth: ZIP 내부 `.thumbnail` WebP
- 로컬 검수 사본: `C:/Users/user/.codex/visualizations/2026/07/24/019f920c-1f2b-7d43-bc42-890d87c872b4/ccdos-redesign-reference/reference-thumbnail.webp`
- Implementation: `http://127.0.0.1:4173/os`
- 기준 viewport: source thumbnail과 같은 640px 폭, 구현 확인용 desktop 1440 × 900 및 mobile 390 × 844
- State: `/os` initial route, drawer closed, motion idle

## 반영 범위

- ZIP의 dark editorial, warm ivory, gold accent, pill CTA, rounded constellation panel, raised evidence card 언어를 기존 Vite/TypeScript 제품에 이식했다.
- 기존 `logo.png` 브랜드 마크, 실제 constellation asset, 공개 note/Phase source-of-truth, route/history/dialog 접근성 로직은 유지했다.
- ZIP의 custom runtime, 외부 Babel/React loader, hard-coded Phase 상태, 복제 note 데이터는 가져오지 않았다.

## 자동 검증

- 브랜드 마크 source: `/assets/logo.png`
- Mobile brand 및 Living Values trigger: 44px 이상
- Desktop hero: 30–73px column gap, 48–56% visual 비율, 18px 이상 panel radius
- 320–1536px 대표 viewport: global horizontal overflow 없음
- Playwright full regression: 46 passed
- TypeScript typecheck: passed
- Production build: passed

## 차단된 시각 비교

- Codex in-app browser에서 `terminal.local:4173`은 `ERR_NAME_NOT_RESOLVED`, `127.0.0.1:4173`은 격리된 browser namespace에서 접근할 수 없었다.
- 따라서 source thumbnail과 현재 implementation screenshot을 같은 viewport로 결합하는 mandatory visual comparison은 완료하지 못했다.
- P0/P1/P2가 없다고 시각적으로 확정하거나 screenshot evidence를 새로 기록하지 않는다. 사용자가 로컬 preview를 확인한 뒤 시각 승인 또는 조정 의견을 주면 같은 source와 viewport로 최종 pass를 갱신한다.

final result: blocked

---

# OS Value Card Alignment — Design QA

## 검수 대상

- 사용자 문제 화면: `C:/yTemp/codex-clipboard-045827aa-c11a-4059-901f-da79bb2c66bb.png`
- Implementation: `http://127.0.0.1:4173/os#values`
- 수정 전 screenshot: `docs/design-evidence/value-cards-alignment-before.png`
- 수정 후 screenshot: `docs/design-evidence/value-cards-alignment-after.png`
- 동일 크기 비교: `docs/design-evidence/value-cards-alignment-comparison.png`

## 비교 조건

- Source pixels: 1420 × 416 px
- Implementation viewport: 1420 × 620 CSS px, DPR 1
- Focused implementation crop: 1420 × 416 px
- Comparison pixels: 2840 × 416 px (왼쪽 source, 오른쪽 implementation)
- State: `/os#values`, reveal transition settled, pointer idle

## 원인과 수정

- P2 — 두 번째 카드부터 적용되던 legacy sibling selector `.value-item + .value-item`의 specificity가 `.value-item-link`보다 높아 `padding-left: 0`이 T.R.U.S.T, M.E.R.C.Y, L.O.V.E에만 남아 있었다.
- 공통 padding을 base `.value-item`에 두고 legacy sibling/nth-child reset을 제거했다.
- 모든 카드를 column flex layout으로 통일하고 action에 `margin-top: auto`를 적용해 copy 길이와 무관하게 CTA 기준선을 맞췄다.

## Fidelity surfaces

| Surface | Result | Evidence |
| --- | --- | --- |
| Typography / copy | Passed | label, title, body, CTA copy와 type token을 변경하지 않았다. |
| Spacing / layout | Passed | Desktop 네 카드 모두 실제 왼쪽 inset 25 px, CTA bottom 386.64 px로 일치한다. |
| Colors / assets | Passed | 기존 night, ivory, gold token과 브랜드 마크·constellation asset을 변경하지 않았다. |
| Tablet responsiveness | Passed | 1024 px에서 네 카드 inset 25 px, 각 행의 CTA bottom이 일치한다. |
| Mobile responsiveness | Passed | 390 px에서 네 카드 inset 23 px, horizontal overflow 0 px를 확인했다. |
| Interaction / console | Passed | T.R.U.S.T 카드의 `/trust` 이동이 동작하며 console error·warning은 0건이다. |

## Comparison history

1. Initial — P2: H.O.P.E만 정상 inset이고 나머지 세 카드는 text와 CTA가 왼쪽 border에 붙었다.
2. Fix — 공통 card padding과 column flex layout을 base selector에 적용하고 충돌 selector를 제거했다.
3. Final — desktop, tablet, mobile에서 네 카드의 inset과 CTA 정렬이 일치하며 남은 P0/P1/P2는 없다.

final result: passed

---

# Knowledge Map Progressive List and Value Colors — Design QA

## 검수 대상

- 공개 기록 목록 source: `C:/yTemp/codex-clipboard-9b61b10a-aec9-4692-afa0-2b0e46e7b14c.png`
- node 선택 source: `C:/yTemp/codex-clipboard-193469da-0e26-4f0b-ae08-6eedc1608410.png`
- Living Values color source: `C:/yTemp/codex-clipboard-c103b1e1-5eba-409f-af35-dd74089a0026.png`
- Implementation: `http://127.0.0.1:4173/graph`
- 목록 implementation: `docs/design-evidence/graph-progressive-list-initial.png`
- node color implementation: `docs/design-evidence/graph-node-value-colors.png`
- mobile implementation: `docs/design-evidence/graph-progressive-list-mobile.png`

## 비교 조건

- 목록 source: 1280 × 850 px, browser chrome를 제외한 1280 × 770 px region 비교
- 목록 implementation: 1280 × 900 CSS px viewport, DPR 1. 저장 PNG는 browser viewport crop 뒤 1265 × 889 px이며, 같은 폭의 1280 × 770 px region으로 비교
- 목록 combined comparison: `docs/design-evidence/graph-progressive-list-comparison.png` (왼쪽 source, 오른쪽 implementation)
- node source: 798 × 510 px
- node implementation: 1280 × 900 CSS px에서 canvas 805 × 515 px crop을 798 × 510 px로 정규화
- node combined comparison: `docs/design-evidence/graph-node-color-comparison.png` (왼쪽 source, 오른쪽 implementation)
- mobile implementation: 390 × 844 CSS px viewport, DPR 1. 저장 PNG는 browser viewport crop 뒤 375 × 812 px
- State: `/graph`, 모든 가치·모든 관계, 최신 기록 4개 노출; node color 비교는 T.R.U.S.T 기록 15 선택

## Findings

- Initial P2 — 공개 기록 16개가 한 번에 노출되어 graph와 상세 panel보다 목록의 시각 밀도가 높았다.
- Initial P2 — 선택 node와 active edge가 note의 가치와 무관하게 coral로 고정되어, T.R.U.S.T 기록 15·03·07도 서로 다른 의미색처럼 보였다.
- Final — 최신 4개만 먼저 보이고 `다음 4개 기록 보기`로 4 → 8 → 12 → 16 순서가 유지된다.
- Final — generic active edge·focus·관계 방향은 gold로 통일하고, selected/connected node는 H.O.P.E·T.R.U.S.T·M.E.R.C.Y·L.O.V.E token을 사용한다. L.O.V.E의 coral은 value 의미색으로만 유지하며 임의 선택 효과에는 사용하지 않는다.
- 남은 P0/P1/P2는 없다.

## Fidelity surfaces

| Surface | Result | Evidence |
| --- | --- | --- |
| Typography | Passed | 기존 serif/sans hierarchy와 기록 제목의 크기·행간을 변경하지 않았다. |
| Spacing / layout | Passed | Desktop은 2열 4개, mobile은 1열 4개를 먼저 표시하고 progress와 48px reveal button을 분리했다. |
| Colors / tokens | Passed | 번호는 `--gold-soft`; edge·focus는 gold; active node는 `--value-hope`, `--value-trust`, `--value-mercy`, `--value-love`를 drawer와 공유한다. |
| Image quality / assets | Passed | 브랜드 마크, constellation image와 graph 배경 asset을 변경하거나 재생성하지 않았다. |
| Copy / content | Passed | 공개 기록 제목·번호·상세 copy는 유지하고, 남은 기록 수와 다음 batch 크기만 명시했다. |
| Interaction / accessibility | Passed | 4→8→12→16 reveal, 가치 filter 시 4개 reset, `aria-controls`, live progress, mobile 48px target, horizontal overflow 0을 확인했다. |

## Comparison history

1. Pass 1 — 전체 16개 목록과 임의 coral 선택 상태를 source에서 확인했다.
2. Fix — map node visibility와 목록 pagination state를 분리하고, value tag를 각 SVG node의 `data-value`에 연결했다.
3. Pass 2 — combined comparison에서 최신 4개 hierarchy와 T.R.U.S.T 15·03·07의 동일 ivory-gold 상태를 확인했다.
4. Responsive pass — 390 px에서 4개 초기 노출, 48 px reveal control, overflow 0을 확인했다.

## Verification evidence

- `npm run typecheck`: passed
- `npm run build`: passed
- In-app browser reveal counts: 4, 8, 12, 16
- T.R.U.S.T filter: 4 / 6 initial, next batch 2
- active edge stroke: `rgb(216, 189, 131)` (`--gold-soft`)
- selected/connected T.R.U.S.T: `rgb(215, 201, 170)` (`--value-trust`)
- selected node contrast: H 9.21:1, T 11.69:1, M 8.70:1, L 7.84:1
- gold list number contrast: 9.43:1
- Browser console: 0 errors, 0 warnings

final result: passed

---

# OS Value Card Title Colors — Design QA

## 검수 대상

- Source palette: `C:/yTemp/codex-clipboard-6c517ec7-dbb0-4039-8721-71c5d716b5bc.png`
- Source card layout: `C:/yTemp/codex-clipboard-6eaf0892-6994-490c-91e4-0495c36fbb5c.png`
- Implementation: `http://127.0.0.1:4173/os#values`
- Desktop evidence: `docs/design-evidence/os-value-title-colors-desktop.png`
- Mobile evidence: `docs/design-evidence/os-value-title-colors-mobile.png`
- Combined comparison: `docs/design-evidence/os-value-title-colors-comparison.png`

## 비교 조건

- Source palette: 473 × 377 px
- Desktop implementation: 1470 × 900 CSS px, DPR 1
- Mobile implementation: 390 × 844 CSS px, DPR 1
- State: `/os`의 `FOUR HUMAN PROMISES` section, 기본 상태

## Findings

- Initial P2 — 네 카드의 큰 제목이 모두 ivory여서 Living Values drawer의 H/T/M/L 의미색과 연결되지 않았다.
- Final — H.O.P.E는 gold, T.R.U.S.T는 ivory, M.E.R.C.Y는 moss, L.O.V.E는 coral token을 사용한다.
- 카드 grid, 본문, CTA, hover state와 공개 문구는 변경하지 않았다.
- 남은 P0/P1/P2는 없다.

## Fidelity surfaces

| Surface | Result | Evidence |
| --- | --- | --- |
| Fonts / typography | Passed | 기존 serif family, 1.28rem size, 600 weight, 1.45 line-height를 유지했다. |
| Spacing / layout | Passed | Desktop 4열과 mobile 1열, card padding·높이·간격을 변경하지 않았다. |
| Colors / tokens | Passed | 기존 `--value-hope`, `--value-trust`, `--value-mercy`, `--value-love`를 재사용해 drawer·graph와 같은 의미색을 공유한다. |
| Image quality / assets | Passed | 브랜드 마크와 기존 image asset을 변경하거나 대체하지 않았다. |
| Copy / content | Passed | 카드 제목·본문·CTA 문구를 그대로 유지했다. |

## Verification evidence

- `npm run typecheck`: passed
- `npm run build`: passed
- `npm test -- --grep "OS의 네 가지 약속 카드"`: 1 passed
- Computed title colors: H `rgb(201, 178, 116)`, T `rgb(215, 201, 170)`, M `rgb(167, 182, 108)`, L `rgb(240, 139, 105)`
- Contrast on card surface: H 8.26:1, T 10.49:1, M 7.81:1, L 7.03:1
- Mobile horizontal overflow: 0 px
- Browser console: 0 errors, 0 warnings

final result: passed

---

# OS Value Names and Living Values Letter Reveal — Design QA

## 검수 대상

- Implementation: `http://127.0.0.1:4173/os#values`, Living Values drawer
- Desktop card evidence: `docs/design-evidence/os-value-name-colors-desktop.png`
- Mobile card evidence: `docs/design-evidence/os-value-name-colors-mobile.png`
- Drawer 접힌 상태: `docs/design-evidence/living-values-collapsed-desktop.png`
- Hover 상태: `docs/design-evidence/living-values-hover-hope.png`, `living-values-hover-trust.png`, `living-values-hover-mercy.png`, `living-values-hover-love.png`

## 비교 조건

- Desktop: 1440 × 900 CSS px, DPR 1, `hover: hover` / `pointer: fine`
- Mobile: 390 × 844 CSS px, DPR 1, `hover: none` / `pointer: coarse`
- State: 카드는 기본 상태, drawer는 열린 뒤 각 머리글자에 hover

## Findings

- Initial P2 — 네 카드의 영문 이름이 모두 moss 한 색이어서 카드마다의 의미색을 이름이 아닌 한글 문구가 지고 있었다.
- Final — 영문 이름이 `--value-*` 의미색을 입고, 한글 약속은 `--ivory-strong`으로 통일했다.
- Final — 표기를 `H.O.P.E`에서 `H.OPE`로 바꿔 머리글자 하나와 나머지 낱말이라는 구조를 드러냈다. `T.RUST`, `M.ERCY`, `L.OVE`도 같다.
- Initial P2 — 펼침 연출이 `max-width: 7em` 추정값이라 짧은 낱말이 먼저 도착해 네 줄의 속도가 어긋났다.
- Final — `grid-template-columns: 0fr → 1fr`로 바꿔 낱말마다 제 폭까지만 정확히 열린다. drawer 목록의 기존 `grid-template-rows` 연출과 같은 방식이다.
- Initial P2 — 머리글자 정렬용 `min-width: 0.78em`이 펼친 뒤에도 남아 좁은 T와 L에서 `T .rust`처럼 벌어져 보였다.
- Final — 펼칠 때 그 여백을 함께 닫아 한 낱말로 읽힌다. 접힌 상태의 H/T/M/L 정렬은 그대로다.
- 소문자 꼬리의 descender(`.ope`의 p, `.ercy`의 y)가 `line-height: 1`에서 잘리지 않도록 아래 여유를 주고 음수 margin으로 줄 높이를 되돌렸다.
- 남은 P0/P1은 없다. P2로 `T.RUST`의 `--value-trust`(#d7c9aa)와 한글 문구의 `--ivory-strong`(#fff0dc)이 가까워, 네 카드 중 이름과 문구의 색 대비가 가장 약하다.

## Fidelity surfaces

| Surface | Result | Evidence |
| --- | --- | --- |
| Fonts / typography | Passed | 카드 이름의 0.84rem·800 weight·0.14em letter-spacing과 drawer의 serif 1.85rem을 유지했다. |
| Spacing / layout | Passed | 카드 grid와 drawer row의 min-height 72px, padding을 변경하지 않았다. 머리글자 여백은 펼친 상태에서만 닫힌다. |
| Colors / tokens | Passed | 새 색을 만들지 않고 기존 `--value-*`와 `--ivory-strong` token만 재배치했다. |
| Image quality / assets | Passed | image asset을 변경하지 않았다. |
| Copy / content | Passed | 영문 표기만 `H.OPE` 형태로 바꿨다. 한글 약속·본문·CTA와 공개 기록 문구는 그대로다. |
| Motion | Passed | 460ms `cubic-bezier(0.22, 1, 0.36, 1)`로 기존 drawer 연출과 곡선을 맞췄다. `prefers-reduced-motion`과 touch 규칙은 기존 동작을 유지한다. |

## Verification evidence

- `npm run typecheck`: passed
- `npm run build`: passed
- `npx playwright test`: 48 passed
- `npx playwright test --grep "hover하면|약속 카드|touch 기기"`: 3 passed
- Computed 이름 색: H `rgb(201, 178, 116)`, T `rgb(215, 201, 170)`, M `rgb(167, 182, 108)`, L `rgb(240, 139, 105)`
- Computed 한글 문구 색: 네 카드 모두 `rgb(255, 240, 220)`
- Contrast on card surface: H 8.26:1, T 10.49:1, M 7.81:1, L 7.03:1, 한글 문구 15.33:1
- Contrast on drawer hover surface: H 7.94:1, T 10.08:1, M 7.50:1, L 6.76:1
- Browser console: 0 errors, 0 warnings

final result: passed

---

# Living Values Drawer Uppercase Word Reveal — Design QA

## 검수 대상

- Implementation: `http://127.0.0.1:4173/os` Living Values drawer
- Drawer 접힌 상태: `docs/design-evidence/living-values-uppercase-collapsed-desktop.png`
- Hover 상태: `docs/design-evidence/living-values-uppercase-hover-hope.png`, `living-values-uppercase-hover-trust.png`, `living-values-uppercase-hover-mercy.png`, `living-values-uppercase-hover-love.png`
- Touch 상태: `docs/design-evidence/living-values-uppercase-mobile.png`

## 비교 조건

- Desktop: 1440 × 900 CSS px, DPR 1, `hover: hover` / `pointer: fine`
- Mobile: 390 × 844 CSS px, DPR 1, `hover: none` / `pointer: coarse`
- State: drawer를 연 뒤 각 머리글자에 hover, 연출이 멎은 시점
- 직전 pass(`OS Value Names and Living Values Letter Reveal`)의 소문자 꼬리 evidence는 이력으로 남기고 새 파일명으로 기록했다

## Findings

- Initial P2 — 펼쳐지는 꼬리만 소문자라 drawer의 `H.ope`가 카드·문서의 `H.OPE` 표기와 어긋났다. 같은 이름이 자리마다 다르게 보였다.
- Final — 꼬리도 `value.name`의 대문자를 그대로 써 `H.OPE`, `T.RUST`, `M.ERCY`, `L.OVE`로 읽힌다. 데이터의 이름과 `aria-label`이 이미 대문자였으므로 표기가 한 곳으로 모였다.
- 슬라이드 연출은 그대로다. `grid-template-columns: 0fr → 1fr`이 낱말의 실제 폭을 따라가므로, 대문자가 넓어져도 460ms `cubic-bezier(0.22, 1, 0.36, 1)` 안에서 네 줄이 같은 속도로 열린다.
- 소문자 descender를 위한 아래쪽 여유는 대문자 cap height 기준의 상하 대칭 여유로 바꿨다. `line-height: 1`에서 글자가 잘리지 않고 줄 높이도 그대로다.
- 남은 P0/P1/P2는 없다.

## Fidelity surfaces

| Surface | Result | Evidence |
| --- | --- | --- |
| Fonts / typography | Passed | serif 1.85rem, 600 weight, 0.05em letter-spacing을 유지했다. 대소문자 표기만 바뀌었다. |
| Spacing / layout | Passed | row min-height 72px와 padding은 그대로다. 접힌 상태의 H/T/M/L 정렬 여백(`min-width: 0.78em`)도 유지된다. |
| Colors / tokens | Passed | 새 색을 만들지 않았다. 네 낱말은 기존 `--value-*` 의미색을 그대로 쓴다. |
| Image quality / assets | Passed | image asset을 변경하지 않았다. |
| Copy / content | Passed | 표기 대소문자 외에 공개 문구·기록 제목·날짜·count를 변경하지 않았다. |
| Motion | Passed | 460ms 곡선과 hover·focus·펼침 trigger를 유지했다. touch 규칙과 `prefers-reduced-motion` 동작도 그대로다. |
| Accessibility | Passed | `aria-label`은 이전부터 `H.OPE 글 목록` 형태였다. 화면 표기가 이제 label과 일치한다. |

## Verification evidence

- `npm run typecheck`: passed
- `npx playwright test`: 49 passed (이 문서 작성 시점 48개, 이후 Lab 원장 회귀 테스트 1개 추가)
- `npx playwright test --grep "hover하면|touch 기기|mobile tap"`: 3 passed
- Desktop hover 후 꼬리 text: `.OPE`, `.RUST`, `.ERCY`, `.OVE`
- 접힌 상태 꼬리 폭: 1px 미만 (네 낱말 모두)
- Touch viewport: 네 낱말 모두 처음부터 `opacity: 1`로 노출

final result: passed

---

# 프로젝트 중심 홈 화면 검수

## 비교 대상과 조건

[시안 1과 구현 화면 비교](docs/design-evidence/home-01-comparison.jpg)의 위쪽은 기준 시안, 아래쪽은 로컬 Worker의 `/os`를 Chromium에서 촬영한 화면이다. 양쪽 모두 1672×941px로 맞췄다. 왼쪽 1294×941px와 오른쪽 368×941px 사이에는 구분선 10px가 있다. 브라우저의 CSS 뷰포트도 각각 1294×941, 368×941이며 `deviceScaleFactor`는 1이다. 정지 화면은 동작 줄이기를 켜고, 상호작용은 다시 끄고 확인했다.

- [PC 전체 페이지](docs/design-evidence/home-01-desktop.jpg)는 1294×2577px이다.
- [모바일 전체 페이지](docs/design-evidence/home-01-mobile.jpg)는 390×844 뷰포트에서 촬영한 390×3478px이다. 첫 카드가 위에서 592px에 시작하고 관련 기록 링크가 729px 안에 들어온다.
- [궤도 확대 비교](docs/design-evidence/home-01-orbit.jpg)의 위쪽은 시안과 초기 CSS로 재현한 문제 화면이고, 아래쪽은 수정 후 기본 화면과 실제 마우스 반응이다.

## 수정 이력

| 우선순위 | 확인한 문제와 영향 | 조치와 재확인 |
| --- | --- | --- |
| P1 | 첫 구현에서 궤도 뒤에 검은 사각형이 생겨 본문과 분리돼 보였다. | 무대 배경을 본문과 일치시키고 그림에 `screen` 혼합을 적용했다. 확대 비교의 왼쪽 아래에서 경계가 사라진 것을 확인했다. |
| P2 | 모바일에서 가치별 상세 설명이 반복돼 368px 폭 기준 전체 높이가 4517px에 달했다. | 상세 설명은 각 가치 화면에 두고 홈에는 이름과 의미, 이동 링크를 남겼다. 같은 폭에서 3470px로 줄었고, 모바일 전체 페이지에서 네 가지 링크와 다섯 단계가 모두 보인다. |
| P2 | 901px 폭에서 첫 카드의 제목이 두 줄이 되면서 설명이 다른 두 카드보다 20px 낮았다. | 카드 제목을 열 너비에 맞춰 조절했다. 901px에서 설명 세 개가 모두 위에서 507px에 시작한다. PC 전체 화면에서도 한 줄 정렬을 유지한다. |

## 시안과 구현의 차이

| 항목 | 확인 결과 |
| --- | --- |
| 글꼴 | 한글 제목에 명조 계열, 설명에 고딕 계열을 썼다. 시안처럼 큰 제목을 두 줄로 나눴다. 제목 크기는 PC 52.7px, 모바일 30.3px이다. 설치 글꼴에 따른 작은 자간 차이는 허용했다. |
| 폭과 여백 | PC에서 시안과 구현 모두 첫 카드의 시작점은 577px이다. 모바일에서는 시안 573px, 구현 574px이다. PC의 세 카드는 동일한 너비로 맞췄다. |
| 색 | 배경 `#041817`, 카드 `#071f1d`, 제목 `#fff0dc`는 기존 색을 유지했다. 링크는 `#ebc46c`로 구분했다. |
| 삽화 | 궤도와 세 카드의 금색 삽화를 각각 WebP로 준비했다. 별의 위치와 펜의 세부 선은 시안과 다르다. 배경과 겹치는 경계, 텍스트와 삽화의 간격, WebGL이 없을 때의 대체 그림을 확인했다. 화살표는 Heroicons 2.2.0을 사용했다. |
| 문구와 데이터 | 시안의 두 버튼과 카드 설명을 반영했다. 모바일 시안의 ESops OS 1편은 실제 공개 산출물 기준 8편으로 표시한다. PC도 같은 데이터를 사용한다. 최근 기록은 최신 3편이므로 뷰포트에 따라 두 번째 제목까지 보인다. |

## 동작 검증

- Chromium에서 320, 368, 390, 430, 768, 901, 1024, 1280, 1294, 1440, 1920px 폭을 검사했다. 가로 넘침과 콘솔 오류는 없었다.
- PC와 모바일에서 키보드로 프로젝트 목록에 포커스를 옮기고 세 카드의 관련 기록 링크를 각각 열었다. 각 프로젝트에 맞는 Garden 목록과 최근 기록 모달, 뒤로가기 복귀를 확인했다.
- 기본 화면의 별가루와 중심광, 마우스와 터치로 열리는 3D 궤도, 조작 후 기본 화면으로 돌아오는 동작을 확인했다.
- 홈 개편 브랜치에서 타입 검사와 빌드, Playwright 92개가 통과했다. 실제 모바일 기기와 다른 브라우저 엔진은 이번 검수에서 다루지 않았다.

final result: passed

---

# Garden 프로젝트 탐색과 기록 목록 검수

## 비교 대상과 조건

[시안 2와 구현 화면](docs/design-evidence/garden-02-comparison.jpg)의 위쪽은 기준 시안, 아래쪽은 로컬 Worker의 `/garden`이다. 두 화면 모두 왼쪽에 PC 1226×978px, 오른쪽에 모바일 372×978px을 배치했다. Chromium에서 화면 배율 1, 동작 줄이기를 사용했고 아무 필터도 선택하지 않은 첫 화면을 비교했다.

- [모바일 개편 전후](docs/design-evidence/garden-02-before-after.jpg)의 왼쪽은 `282318b`, 오른쪽은 개편한 Garden이다. 같은 390×844px 화면에서 첫 두 기록의 제목을 스크롤 없이 읽을 수 있다.
- [검색창과 프로젝트 바로가기 확대 비교](docs/design-evidence/garden-02-focus.jpg)는 왼쪽부터 시안, 첫 구현, 수정 후 화면이다. 372px 폭에서 같은 영역을 잘라 비교했다.
- [모바일 전체 페이지](docs/design-evidence/garden-02-mobile.jpg)는 372×1875px이다. 여섯 번째 기록 아래에 더 보기와 공개 절차 안내가 이어진다.

첫 기록이 시작되는 위치는 페이지 맨 위에서 `#public-note-list` 안의 첫 `article`과 제목 버튼까지의 거리를 각각 CSS 픽셀로 측정했다.

| 화면 | 개편 전 첫 행 | 개편 후 첫 행 | 개편 전 제목 | 개편 후 제목 |
| --- | ---: | ---: | ---: | ---: |
| 모바일 390×844 | 2431 | 540 | 2533 | 587 |
| PC 1226×978 | 1736 | 252 | 1801 | 297 |

## 수정 이력

| 우선순위 | 확인한 문제와 영향 | 조치와 재확인 |
| --- | --- | --- |
| P1 | 모바일에서 Tab 키로 검색창을 지나면 태그 버튼과 기록을 건너뛰고 하단 링크로 이동했다. | 검색창, 프로젝트, 태그, 기록 순으로 문서 구조를 정리했다. PC와 모바일에서 키보드 이동을 재현해 검사하고 회귀 테스트에 추가했다. |
| P1 | 프로젝트의 일곱 번째 기록을 닫으면 포커스만 돌아오고 화면은 목록 위로 이동했다. | 기록을 열기 직전의 스크롤 위치를 저장했다. 390px와 1280px에서 뒤로 간 뒤 같은 위치에 제목이 보이는지 확인하고 회귀 테스트에 추가했다. |
| P2 | 프로젝트명만 일치할 때 같은 제목 아래에 검색 결과 0편과 관련 기록 8편이 함께 표시됐다. | 프로젝트 바로가기를 기록 검색 결과 위로 분리했다. ESops OS와 하루쪽지로 검색해 각각 8편과 1편의 연결 목록을 확인했다. |
| P2 | 372px 폭에서 CoriOps Nexus가 두 줄로 갈라지고 궤도 아이콘이 작아 다른 프로젝트와 구분하기 어려웠다. | 열 간격과 그림 크기를 조정했다. 확대 비교의 오른쪽에서 첫 프로젝트명이 한 줄로 보이고 궤도 모양을 확인할 수 있다. |

## 시안과 구현의 차이

| 항목 | 확인 결과 |
| --- | --- |
| 글꼴 | Garden과 기록 제목에는 명조 계열, 검색창과 날짜·태그에는 고딕 계열을 썼다. 첫 기록 제목 크기는 PC 25.5px, 모바일 20.5px이다. 모바일 첫 제목은 시안처럼 두 줄이다. |
| 폭과 여백 | 첫 행은 시안의 PC 약 251px, 모바일 약 530px에 대응해 구현에서는 각각 252px, 534px에 시작한다. PC에서는 왼쪽에 프로젝트를 세로로 배치하고 모바일에서는 두 열에 나눴다. |
| 색 | 기존 배경 `#041817`과 제목 `#fff0dc`를 유지했다. 선택된 전체 기록과 글 번호는 `#ebc46c`, 태그는 `#a7b66c`를 사용한다. |
| 삽화 | 새 물뿌리개 그림과 홈의 프로젝트 그림을 사용했다. 물방울 배치와 궤도의 세부 선은 시안과 차이가 있다. 검색과 펼치기 아이콘은 기존 Heroicons 2.2.0 세트에 맞췄다. |
| 문구와 데이터 | 공개 기록 34편의 제목과 태그, 프로젝트별 연결 편수는 공개 산출물을 따른다. 목록에는 실제 태그 중 앞의 두 개를 표시하고 전체 태그는 필터에서 제공한다. 시안과 일부 태그와 제목의 줄바꿈이 다르다. |

## 동작 검증

- Chromium에서 320, 372, 390, 393, 430, 640, 641, 768, 820, 821, 1024, 1226, 1440, 1920px 폭을 확인했다. 393px은 화면 배율 2로 검사했다. 가로 넘침과 콘솔 오류는 없었다.
- PC와 모바일에서 네 프로젝트를 각각 검색했다. 관련 기록을 끝까지 펼쳐 총 7편, 8편, 1편, 19편의 ID가 프로젝트별 연결 목록과 일치하는지 확인했다. 마지막 기록을 열고 뒤로 가면 펼친 범위가 남고 다시 뒤로 가면 검색어가 복원됐다.
- 태그 검색, 키보드 조작, 모바일 태그 패널, 필터 초기화와 프로젝트 범위 유지를 확인했다. Lab에서 프로젝트 이름만 일치하면 답변 API가 호출되지 않는지 별도 테스트로 검증했다.
- 검수 범위는 Chromium과 모바일 에뮬레이션이다. 실제 모바일 기기와 다른 브라우저 엔진은 확인하지 않았다.

final result: passed

---

# Projects 목록과 상세 화면 검수

## 비교 대상과 조건

[시안 2와 실제 화면](docs/design-evidence/projects-02-comparison.jpg)의 위쪽은 기준 시안, 아래쪽은 로컬 Worker의 `/projects`를 Chromium으로 촬영한 화면이다. 둘 다 1609×977px이며, 왼쪽 PC 1226×977px과 오른쪽 모바일 373×977px 사이에 10px 간격을 뒀다. CSS 1px을 이미지 1px로 맞추고 동작 줄이기를 사용했다. 기본 선택은 ESops OS이며 제작 과정은 접혀 있다.

- [모바일 개편 전후](docs/design-evidence/projects-02-before-after.jpg)는 390×844px에서 왼쪽이 `3e86a95`, 오른쪽이 개편한 화면이다. 개편 후에는 프로젝트 선택부터 두 번째 기록, Garden 링크까지 첫 화면에 들어온다.
- [모바일 상단 확대](docs/design-evidence/projects-02-focus.jpg)는 같은 영역을 왼쪽부터 시안, 첫 구현, 수정 후 순서로 나란히 놓았다.
- [긴 프로젝트명 확대](docs/design-evidence/projects-02-title.jpg)의 위쪽은 첫 구현, 아래쪽은 수정 후다. PC에서 같은 프로젝트를 고른 상태를 비교했다.

아래 수치는 페이지 맨 위부터 처음 표시하는 프로젝트의 제목과 Garden 링크 상단까지의 거리다. 단위는 CSS 픽셀이다. 기존 목록 첫 항목은 CoriOps Nexus였고 새 화면의 기본 프로젝트는 시안에 맞춘 ESops OS다.

| 화면 | 개편 전 첫 제목 | 개편 후 첫 제목 | 개편 전 Garden 링크 | 개편 후 Garden 링크 |
| --- | ---: | ---: | ---: | ---: |
| 모바일 390×844 | 1172 | 289 | 1355 | 787 |
| PC 1226×977 | 889 | 157 | 1072 | 821 |

## 수정 이력

| 우선순위 | 확인한 문제와 영향 | 조치와 재확인 |
| --- | --- | --- |
| P1 | 프로젝트 고유 주소에서 Phase 상세를 닫으면 모바일에서 열었던 버튼의 키보드 초점이 사라졌다. | 닫기와 뒤로가기가 같은 시점에 위치와 초점을 복원하도록 맞췄다. 버튼이 다시 화면에 보이고 초점이 돌아오는지 회귀 테스트에 추가했다. |
| P2 | PC에서 CORCOIDUM이 단어 중간에서 끊겨 제목을 읽기 어려웠다. | 제목 영역 폭에 따라 긴 이름의 글자 크기를 줄였다. 확대 비교의 아래쪽처럼 CORCOIDUM과 OS 사이에서 줄이 바뀐다. |
| P2 | 373px에서 펜이 달력을 가리고 ESops OS 제목은 약 29px로 시안보다 작았다. | 모바일은 펜 없는 달력을 쓰고 제목을 약 35px로 키웠다. 모바일 상단 확대에서 달력 크기와 제목 높이를 비교했다. |
| P2 | 390×844px에서 Garden 링크가 836px 부근부터 시작해 일부만 보였다. | 높이가 880px 이하인 작은 화면에서 소개와 요약 행 사이 간격을 줄였다. 링크는 787~835px에 표시되며 터치 영역 높이는 48px이다. |

## 시안과 구현의 차이

| 항목 | 확인 결과 |
| --- | --- |
| 배치 | PC 구분선은 왼쪽에서 약 392px, 상세 본문은 440px에서 시작한다. 요약 표는 시안의 위에서 약 385px, 실제 화면은 384px에 시작한다. 모바일은 각각 약 400px과 403px이다. |
| 글꼴과 색 | 프로젝트명과 기록 제목은 명조 계열, 상태와 표는 고딕 계열을 사용했다. 배경은 `#041817`, 제목은 `#fff0dc`, 선택과 링크는 `#ebc46c`, 진행 중 표시는 `#c5d66b`다. |
| 그림 | PC에는 새 달력과 펜 그림을 사용했다. 모바일과 목록에는 홈의 프로젝트 그림을 재사용했다. 시안과 달력 고리, 펜의 각도, 그림자의 세부 표현이 다르다. 화살표와 펼치기 표시는 기존 Heroicons 세트를 사용했다. |
| 콘텐츠 | 프로젝트 소개는 공개 자료를 요약했다. 상태, 다음 단계, 관련 기록은 공개 산출물을 따른다. 목록에서 긴 제목의 대시 뒤 부제는 생략하고 접근성 이름과 본문 창에 전체 제목을 유지했다. 기존 설명과 범위, 갱신일은 제작 과정에서 확인할 수 있다. |

## 동작 검증

- Chromium에서 320, 373, 390, 393, 430, 680, 681, 768, 820, 821, 1024, 1226, 1440, 1920px 너비를 확인했다. 393px은 배율 2로 검사했다. 가로 넘침과 콘솔 오류가 없었다.
- 390×844px과 1226×977px에서 홈의 하루쪽지 링크로 진입한 뒤 네 프로젝트를 차례로 선택했다. 각 프로젝트에서 최신 기록을 열고 닫은 뒤 Garden 목록을 끝까지 펼쳤다. CoriOps Nexus 7편, ESops OS 8편, 하루쪽지 1편, CORCOIDUM OS 19편의 기록 ID가 공개 데이터와 일치했다.
- 두 화면에서 Phase 9 상세를 열고 뒤로 가면 스크롤 위치 변화가 0px이었다. 앞으로 가기와 Esc로 다시 열고 닫은 뒤에도 원래 버튼이 화면에 보였고 초점이 복원됐다. 기록이 없는 경우와 예전 제작 과정 링크는 자동화 테스트로 확인했다.
- 시안 대비 주요 미해결 사항은 없다. 모바일 검수는 Chromium 에뮬레이션에서 진행했으며 실제 기기와 다른 브라우저 엔진은 확인하지 않았다.

final result: passed

---

# Lab 검색과 Map 연결 지도 검수

## 비교 대상과 조건

기존 `main`의 `3e86a95`와 Projects 개편 위에 Lab과 Map을 적용한 빌드를 비교했다. Chromium에서 동작 줄이기를 켜고 글꼴 로딩이 끝난 뒤 페이지 맨 위에서 측정했다. 아래 수치는 화면 위쪽에서 각 요소의 시작 지점까지의 거리이며 단위는 CSS px이다.

| 요소 | 모바일 390×844 변경 전 | 변경 후 | PC 1226×977 변경 전 | 변경 후 |
| --- | ---: | ---: | ---: | ---: |
| Lab 검색 입력란 | 4,374 | 298 | 2,856 | 173 |
| Map 지도 | 1,732 | 235 | 1,056 | 193 |
| Map 선택한 기록의 상세 영역 | 2,560 | 630 | 1,056 | 193 |

- [Lab 변경 전후](docs/design-evidence/lab-05-comparison.jpg)와 [Map 변경 전후](docs/design-evidence/map-05-comparison.jpg)는 위에 기존 화면, 아래에 변경한 화면을 배치했다. 각 줄의 왼쪽은 PC, 오른쪽은 모바일이다.
- [모바일 사용 흐름](docs/design-evidence/lab-map-05-mobile.jpg)에는 Lab 첫 화면, ‘자동화’ 검색 후 로컬 Worker가 돌려준 근거 세 건, Map 첫 화면을 담았다.

## 수정 이력

| 발견한 문제 | 반영한 내용 |
| --- | --- |
| 실험 기록 일곱 건을 지나야 검색창에 도달했다. | 검색과 추천 검색어를 위로 옮겼다. 실험 기록은 제목으로 훑고 필요한 항목을 펼칠 수 있다. |
| 출처를 읽고 돌아오면 검색 결과를 다시 찾아야 했다. | 답변의 출처 번호와 공개 기록을 연결했다. 원문을 닫을 때 스크롤 위치와 초점을 복원한다. |
| 모바일에서 지도와 선택한 기록 사이에 긴 목록이 있었다. | 선택한 기록을 지도 바로 아래로 옮겼다. 390×844에서 ‘전문 읽기’는 위에서 778~828px에 보인다. PC에서는 지도 옆에 상세 영역이 나온다. |
| 최신 글에 연결이 없으면 처음부터 ‘직접 연결’이 비어 있었다. | 다른 기록과 연결된 최신 글을 먼저 선택한다. 연결이 없는 글도 지도와 목록에서 선택할 수 있다. |
| 작은 지도에서 제목이 이웃 번호를 가렸다. | 기본 배율에서는 번호를 크게 보여주고 전체 제목은 아래에 표시한다. 확대하면 지도 안에도 제목이 나타난다. |
| PC에서도 제목이 다른 기록의 번호 위에 놓일 수 있었다. | 기록 번호와 프로젝트 도형을 먼저 측정한다. 선택한 글의 제목은 주변의 빈자리를 찾고, 자리가 부족하면 지도 밖의 상세 영역에서 제목을 읽을 수 있다. |
| 새로고침해도 이전 관계 필터가 남았다. | 뒤로 가기와 앞으로 가기에서만 지도 상태를 복원한다. 필터 초기화 버튼도 추가했다. |

## 동작 검증

- Chromium에서 320, 360, 373, 390, 393, 430, 600, 680, 681, 760, 768, 820, 821, 920, 921, 1024, 1226, 1440, 1920px 너비로 두 화면을 확인했다. 393px은 배율 2로 검사했다. 프로젝트를 포함하고 관계를 좁혀 본 경우에도 가로 넘침과 콘솔 오류가 없었다.
- 추천 검색어를 누르거나 근거가 없는 질문을 입력할 때 답변 요청이 나가지 않음을 검사했다. 생성 답변의 출처 번호와 원문 연결은 모의 응답으로, 생성이 불가능할 때의 출처 목록은 키가 없는 로컬 Worker로 확인했다.
- 키보드로 실험 기록을 펼치고 Map으로 이동했다. 필터 초기화, 확대와 맞춤, 목록에서 기록 선택, 원문 닫기, Garden에서 돌아온 뒤 프로젝트 선택 복원을 검증했다.
- 1366×900에서 기록만 표시한 34개 항목과 프로젝트를 포함한 38개 항목을 순서대로 선택하고 역순으로 다시 선택했다. 기본 배율과 두 번 확대했을 때 모두 제목이 다른 제목이나 번호, 프로젝트 도형을 가린 경우는 없었다.
- 모바일 검수는 Chromium 에뮬레이션으로 진행했다. 실기기, 다른 브라우저 엔진, 실제 OpenAI 생성은 검증 범위에 포함하지 않았다.

final result: passed

## OS, Projects, Garden으로 메뉴 통합

![모바일의 OS 현장 사례, Projects 실험 기록, Garden 목록과 연결 지도](docs/design-evidence/three-sections-mobile.jpg)

- Chromium에서 Garden 목록과 연결 지도를 320, 360, 390, 680, 681, 760, 820, 821, 920, 921, 1226, 1440, 1920px로 열었다. 가로 넘침과 콘솔 오류가 없었다. 320, 390, 1226px에서는 현장 사례, 실험 기록, AI 입력 안내도 확인했다.
- 모바일에서는 검색어 입력란이 한 줄을 모두 사용하고 프로젝트와 태그를 다음 줄에 나란히 배치한다. 연결 지도에서 선택한 기록의 제목과 전문 읽기 버튼을 지도 아래에 둔다.
- OS의 현장 사례 세 편과 실험 원칙에서 Projects의 실험 기록으로 이동하는 경로를 확인했다. 이전 `/lab`, `/lab#experiments`, `/graph` 링크와 원문 링크를 열고 닫아 도착 화면을 검사했다.
- 내시경 프로젝트, `#hope` 태그와 검색어를 함께 적용해 목록과 지도에 같은 기록이 나타나는지 확인했다. 검색어와 태그는 주소에 포함되지 않았다. 답변 생성을 직접 요청한 뒤 키가 없는 로컬 Worker가 돌려준 출처 ID가 검색 결과 순서와 일치했다.
- 검수에는 로컬 빌드와 Chromium 모바일 에뮬레이션을 사용했다.
