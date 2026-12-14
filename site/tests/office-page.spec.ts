// 사이버 오피스 2단계 (ADR-0014): 정지 화면. /api/office/state는 합성 state로 바꿔 끼운다.
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { expect, test, type Page } from "@playwright/test";

import type { OfficeState } from "../src/office/state";

const syntheticState: OfficeState = {
  generatedAt: "2026-12-14T12:40:00Z",
  partial: false,
  projects: [
    { key: "esops", name: "ESops", color: "#2A9D8F", openPrs: 2 },
    { key: "coriops", name: "CoriOps", color: "#3C8D5A", openPrs: 2 },
    { key: "batong", name: "BATONG", color: "#E07A3F", openPrs: 0 },
    { key: "openkiki", name: "openkiki", color: "#7A6FB0", openPrs: 1 },
  ],
  prs: [
    pr({ project: "esops", number: 3, owner: "boss", verdict: "READY_FOR_HUMAN", authorKind: "codex", ageDays: 2 }),
    pr({ project: "coriops", number: 17, owner: "boss", stale: true, ageDays: 20, title: "<img src=x onerror=alert(1)> 합성 제목" }),
    pr({ project: "esops", number: 4, owner: "staff", ci: "failure", authorKind: "codex" }),
    pr({ project: "coriops", number: 21, owner: "lead", authorKind: "codex", url: "https://example.invalid/not-github" }),
    pr({ project: "openkiki", number: 85, owner: "manager", ci: "pending", authorKind: "claude" }),
  ],
  routines: {
    lastReviewAt: "2026-12-14T00:12:00Z",
    plans: [
      { project: "esops", waiting: 2, ready: 1, lastAt: "2026-12-13T11:40:00Z" },
      { project: "coriops", waiting: 0, ready: 0, lastAt: null },
    ],
  },
};

function pr(overrides: Partial<OfficeState["prs"][number]>): OfficeState["prs"][number] {
  const number = overrides.number ?? 1;
  const project = overrides.project ?? "esops";
  return {
    project,
    number,
    title: `합성 PR ${number}`,
    url: `https://github.com/example/${project}/pull/${number}`,
    draft: true,
    authorKind: "claude",
    ci: "success",
    mergeable: "clean",
    verdict: null,
    ageDays: 1,
    owner: "boss",
    stale: false,
    noteReview: null,
    ...overrides,
  };
}

async function openOffice(page: Page, status = 200, body: object = syntheticState): Promise<void> {
  await page.route("**/api/office/state", (route) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }),
  );
  await page.goto("/office");
}

async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test("오피스는 검색 노출 금지 표시를 달고 있다", async ({ page }) => {
  await openOffice(page);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page).toHaveTitle("CORCOIDUM 오피스");
});

test("데이터가 401이면 사무실 대신 권한 없음만 보여 준다", async ({ page }) => {
  await openOffice(page, 401, { error: "unauthorized" });
  await expect(page.getByRole("heading", { name: "입장 권한이 없습니다" })).toBeVisible();
  await expect(page.locator(".office-scene")).toHaveCount(0);
});

test("설정 전(503)에는 준비 중 안내를 보여 준다", async ({ page }) => {
  await openOffice(page, 503, { error: "office is not configured" });
  await expect(page.getByRole("heading", { name: "아직 준비 중입니다" })).toBeVisible();
});

test("모바일: 가로 스크롤 없이 사무실과 패널을 보여 주고, 캐릭터를 누르면 패널이 바뀐다", async ({ page }) => {
  await openOffice(page);
  await expect(page.locator(".office-scene")).toBeVisible();
  await expect(page.locator(".office-chips")).toContainText("사장 결재 2");
  await expect(page.locator("#office-panel-title")).toHaveText("사장");
  await expectNoHorizontalScroll(page);

  await page.locator('[data-select="staff:esops"]').click();
  await expect(page.locator("#office-panel-title")).toHaveText("사원 · ESops");
  await expect(page.locator(".office-panel")).toContainText("ESops #4 합성 PR 4");
  await expect(page.locator('[data-select="staff:esops"]')).toHaveAttribute("aria-pressed", "true");
});

test("PR 제목은 글자로만 들어가고, GitHub가 아닌 주소는 링크가 되지 않는다", async ({ page }) => {
  await openOffice(page);
  await expect(page.locator(".office-panel")).toContainText("<img src=x onerror=alert(1)> 합성 제목");
  await expect(page.locator(".office-panel img")).toHaveCount(0);
  await expect(page.locator(".office-panel")).toContainText("20일 멈춤");

  await page.locator('[data-select="lead"]').click();
  await expect(page.locator(".office-panel a")).toHaveCount(0);
  await expect(page.locator(".office-panel")).toContainText("CoriOps #21");
});

test("키보드로 캐릭터를 고르고, 목록 보기로 전환할 수 있다", async ({ page }) => {
  await openOffice(page);
  await page.locator('[data-select="manager"]').focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#office-panel-title")).toHaveText("실장 · 자동화");

  await page.getByRole("button", { name: "목록 보기" }).click();
  await expect(page.locator(".office-list-section")).toHaveCount(4);
  await expect(page.locator(".office-scene")).toHaveCount(0);
  await page.getByRole("button", { name: "사무실 보기" }).click();
  await expect(page.locator(".office-scene")).toBeVisible();
});

test.describe("데스크톱", () => {
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

  test("사무실과 오른쪽 패널이 나란히 놓이고 가로 스크롤이 없다", async ({ page }) => {
    await openOffice(page);
    const stage = await page.locator(".office-stage").boundingBox();
    const panel = await page.locator(".office-panel").boundingBox();
    expect(stage && panel && panel.x > stage.x + stage.width - 1).toBeTruthy();
    await expectNoHorizontalScroll(page);
    await page.locator('[data-select="project:openkiki"]').click();
    await expect(page.locator("#office-panel-title")).toHaveText("openkiki 전체");
  });
});

test("공개 첫 화면 번들에는 오피스 코드가 없다", async () => {
  const dist = fileURLToPath(new URL("../dist/", import.meta.url));
  const indexHtml = readFileSync(`${dist}index.html`, "utf8");
  expect(indexHtml).not.toContain("office");
  const referenced = [...indexHtml.matchAll(/(?:src|href)="\/assets\/([^"]+\.js)"/g)].map((match) => match[1]);
  expect(referenced.length).toBeGreaterThan(0);
  for (const file of referenced) {
    expect(readFileSync(`${dist}assets/${file}`, "utf8")).not.toContain("/api/office/state");
  }
  // 오피스 chunk는 따로 존재한다.
  expect(readdirSync(`${dist}assets`).some((file) => file.startsWith("office-") && file.endsWith(".js"))).toBe(true);
});

// 3단계: 사건 재생. 첫 응답과 30초 뒤 응답을 다르게 주고, 시계를 앞으로 돌려 확인한다.
const beforeReview: OfficeState = {
  ...syntheticState,
  generatedAt: "2026-12-14T03:00:00Z",
  prs: [pr({ project: "esops", number: 4, owner: "lead", ci: "success", authorKind: "codex" })],
};
const afterReview: OfficeState = {
  ...syntheticState,
  generatedAt: "2026-12-14T03:00:30Z",
  prs: [pr({ project: "esops", number: 4, owner: "staff", ci: "success", authorKind: "codex", verdict: "CHANGES_REQUESTED" })],
};

async function openOfficeSequence(page: Page, states: OfficeState[]): Promise<void> {
  // 한국 시간 낮 12시
  await page.clock.install({ time: new Date("2026-12-14T03:00:00Z") });
  let call = 0;
  await page.route("**/api/office/state", (route) => {
    const body = states[Math.min(call, states.length - 1)];
    call += 1;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.goto("/office");
}

test("새 state가 오면 팀장이 걸어갔다 온 뒤에 숫자가 바뀌고, 기록에 남는다", async ({ page }) => {
  await openOfficeSequence(page, [beforeReview, afterReview]);
  const chips = page.locator(".office-chips");
  await expect(chips).toContainText("팀장 리뷰 1");
  await expect(page.locator(".office-scene")).toHaveAttribute("data-phase", "day");
  await expect(page.locator(".office-log")).toContainText("들어온 뒤로 바뀐 것이 없습니다");

  await page.clock.runFor(30_000);
  await expect(page.locator('[data-select="lead"]')).toHaveClass(/is-walk/);
  // 재생 중에는 숫자가 아직 바뀌지 않는다.
  await expect(chips).toContainText("팀장 리뷰 1");

  await page.clock.runFor(2_000);
  await expect(chips).toContainText("팀장 리뷰 0");
  await expect(chips).toContainText("사원 작업 1");
  await expect(page.locator(".office-log")).toContainText("ESops #4 수정 요청");
  await expect(page.locator('[data-select="lead"]')).not.toHaveClass(/is-walk/);
});

test("움직임 줄이기 설정에서는 위치가 움직이지 않고 기록과 숫자만 바뀐다", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openOfficeSequence(page, [beforeReview, afterReview]);
  await expect(page.locator(".office-chips")).toContainText("팀장 리뷰 1");
  const idle = await page.locator('[data-select="lead"] .office-figure').evaluate((node) => getComputedStyle(node).animationName);
  expect(idle).toBe("none");

  await page.clock.runFor(30_000);
  await expect(page.locator(".office-chips")).toContainText("팀장 리뷰 0");
  await expect(page.locator(".office-log")).toContainText("ESops #4 수정 요청");
  const lead = page.locator('[data-select="lead"]');
  await expect(lead).not.toHaveClass(/is-walk/);
  expect(await lead.evaluate((node) => getComputedStyle(node).transform)).toBe("none");
});

test("탭을 비운 사이의 변화는 재생하지 않고 한 줄로 요약한다", async ({ page }) => {
  await openOfficeSequence(page, [beforeReview, afterReview]);
  await expect(page.locator(".office-chips")).toContainText("팀장 리뷰 1");
  await page.evaluate(() => {
    let hidden = true;
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
    document.dispatchEvent(new Event("visibilitychange"));
    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.locator(".office-log")).toContainText("자리를 비운 동안 1건");
  await expect(page.locator(".office-chips")).toContainText("팀장 리뷰 0");
  await expect(page.locator('[data-select="lead"]')).not.toHaveClass(/is-walk/);
});

// 4단계: 확대·이동과 정원사 자리
test("확대 버튼으로 커지고, 30초 갱신 뒤에도 확대가 유지되며, 원래 크기로 돌아간다", async ({ page }) => {
  await openOfficeSequence(page, [beforeReview, beforeReview]);
  const scene = page.locator(".office-scene");
  await expect(scene).toHaveAttribute("viewBox", "110 -100 1010 790");
  await page.getByRole("button", { name: "확대", exact: true }).click();
  const zoomed = await scene.getAttribute("viewBox");
  expect(Number(zoomed?.split(" ")[2])).toBeLessThan(1010);
  await page.clock.runFor(31_000);
  await expect(page.locator(".office-scene")).toHaveAttribute("viewBox", zoomed ?? "");
  await page.getByRole("button", { name: "원래 크기" }).click();
  await expect(page.locator(".office-scene")).toHaveAttribute("viewBox", "110 -100 1010 790");
});

test("모바일: 두 손가락을 벌리면 사무실이 커진다", async ({ page }) => {
  await openOffice(page);
  const scene = page.locator(".office-scene");
  await expect(scene).toBeVisible();
  await expect(page.locator(".office-touch-hint")).toBeVisible();
  await scene.evaluate((svg) => {
    const rect = svg.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const touches = (gap: number) => [
      new Touch({ identifier: 1, target: svg, clientX: cx - gap, clientY: cy }),
      new Touch({ identifier: 2, target: svg, clientX: cx + gap, clientY: cy }),
    ];
    const fire = (type: string, list: Touch[]) =>
      svg.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: list, targetTouches: list, changedTouches: list }));
    fire("touchstart", touches(20));
    fire("touchmove", touches(40));
    fire("touchend", []);
  });
  const width = Number((await scene.getAttribute("viewBox"))?.split(" ")[2]);
  expect(width).toBeCloseTo(505, 0);
  await expect(page.locator(".office-touch-hint")).toBeHidden();
  await expectNoHorizontalScroll(page);
});

test("정원사를 누르면 초안·승인 대기·병합 대기 노트 PR이 보인다", async ({ page }) => {
  const withNotes: OfficeState = {
    ...syntheticState,
    prs: [
      ...syntheticState.prs,
      pr({ project: "openkiki", number: 90, owner: "boss", authorKind: "gardener", noteReview: "waiting" }),
      pr({ project: "openkiki", number: 91, owner: "boss", authorKind: "human", noteReview: "approved" }),
    ],
  };
  await openOffice(page, 200, withNotes);
  await expect(page.locator(".office-chips")).toContainText("노트 승인 1");
  await expect(page.locator('[data-select="gardener"]')).toHaveAttribute("aria-label", /승인 대기 1건/);
  await page.locator('[data-select="gardener"]').click();
  await expect(page.locator(".office-panel-summary")).toHaveText("초안 1건 · 승인 대기 1건 · 병합 대기 1건");
  await expect(page.locator(".office-panel")).toContainText("노트 승인 대기");
  await expect(page.locator(".office-panel")).toContainText("승인됨 · 병합 대기");
});

// 5단계: 근무표와 기획 비서 (ADR-0015)
test("기획 비서를 누르면 프로젝트별 plan 카드 수와 근무표가 보인다", async ({ page }) => {
  // 한국 시간 월요일 12:00
  await page.clock.install({ time: new Date("2026-12-14T03:00:00Z") });
  await openOffice(page);
  await expect(page.locator('[data-select="lead"] .office-shift')).toHaveText("다음 오늘 21:10");
  await expect(page.locator('[data-select="gardener"] .office-shift')).toHaveText("다음 오늘 18:30");
  const planner = page.locator('[data-select="planner"]');
  await expect(planner.locator(".office-shift")).toHaveText("다음 일 20:40");
  await expect(planner).toHaveAttribute("aria-label", /제안 2건/);
  await planner.click();
  await expect(page.locator("#office-panel-title")).toHaveText("기획 비서");
  await expect(page.locator(".office-panel-summary")).toHaveText("제안 2건 · 채택 대기 1건 · 채택은 사람이 ready 라벨로");
  await expect(page.locator(".office-shift-line")).toHaveText("근무표 · 마지막 어제 20:40 · 다음 일 20:40");
  await expect(page.locator(".office-plan-list li")).toHaveText([/ESops\s*제안 2 · 채택 1/, /CoriOps\s*제안 0 · 채택 0/]);
  await page.locator('[data-select="lead"]').click();
  await expect(page.locator(".office-shift-line")).toHaveText("근무표 · 마지막 오늘 09:12 · 다음 오늘 21:10");
  await expectNoHorizontalScroll(page);
});

test("Issues 읽기 권한이 없으면 기획 비서는 권한 필요로 보이고 경고 띠는 뜨지 않는다", async ({ page }) => {
  await openOffice(page, 200, { ...syntheticState, routines: { lastReviewAt: null, plans: null } });
  const planner = page.locator('[data-select="planner"]');
  await expect(planner).toHaveAttribute("aria-label", /권한 필요/);
  await planner.click();
  await expect(page.locator(".office-panel")).toContainText("Issues 읽기 권한이 필요합니다");
  await expect(page.locator(".office-warning")).toHaveCount(0);
});

test("routines가 없는 예전 응답도 화면을 그린다", async ({ page }) => {
  const { routines: _omit, ...legacy } = syntheticState;
  await openOffice(page, 200, legacy);
  await expect(page.locator('[data-select="planner"]')).toHaveAttribute("aria-label", /권한 필요/);
});

// 6단계: 책상 진행 게이지와 표정
test("책상 게이지는 프로젝트 PR을 단계별로 켜고, 표정은 차례 상태를 따른다", async ({ page }) => {
  // 한국 시간 낮 12시
  await page.clock.install({ time: new Date("2026-12-14T03:00:00Z") });
  await openOffice(page);
  await expect(page.locator('[data-gauge="esops"]')).toHaveAttribute("data-stages", "1,0,0,1");
  await expect(page.locator('[data-gauge="coriops"]')).toHaveAttribute("data-stages", "0,0,1,1");
  await expect(page.locator('[data-gauge="esops"] .office-gauge-cell.is-lit')).toHaveCount(2);
  await expect(page.locator('[data-gauge="openkiki"]')).toHaveCount(0);
  await expect(page.locator('[data-select="staff:esops"]')).toHaveAttribute("data-mood", "worried");
  await expect(page.locator('[data-select="boss"]')).toHaveAttribute("data-mood", "worried");
  await expect(page.locator('[data-select="lead"]')).toHaveAttribute("data-mood", "calm");
  await expect(page.locator('[data-select="staff:batong"]')).toHaveAttribute("data-mood", "happy");
  await page.locator('[data-select="staff:esops"]').click();
  await expect(page.locator(".office-stage-line")).toHaveText("진행 · 작업 1 → CI 0 → 리뷰 0 → 결재 1");
  await expect(page.locator(".office-mood-line")).toHaveText("표정 · 걱정");
});

test("밤에 할 일이 없는 자리는 졸고 있다", async ({ page }) => {
  // 한국 시간 밤 11시
  await page.clock.install({ time: new Date("2026-12-14T14:00:00Z") });
  await openOffice(page);
  await expect(page.locator('[data-select="staff:batong"]')).toHaveAttribute("data-mood", "sleepy");
  await expect(page.locator('[data-select="staff:batong"] .office-zzz')).toHaveCount(1);
  await expect(page.locator('[data-select="staff:esops"]')).toHaveAttribute("data-mood", "worried");
});
