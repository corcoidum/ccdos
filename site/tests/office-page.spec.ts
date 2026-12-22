// 비밀 오피스 화면·역할 동작 검증. /api/office/state는 합성 state로 바꿔 끼운다.
import { readFileSync, readdirSync, statSync } from "node:fs";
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
  await expect(page.locator(".is-mine h2")).toHaveText("내가 결정할 일4");
  await expect(page.locator(".is-team h2")).toHaveText("팀이 진행 중인 일3");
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
  await page.locator('[data-tab="journal"]').click();
  await expect(page.locator(".office-log")).toContainText("들어온 뒤로 바뀐 것이 없습니다");

  await page.clock.fastForward(30_100);
  await expect(page.locator('[data-select="lead"]')).toHaveClass(/is-walk/);
  // 재생 중에는 숫자가 아직 바뀌지 않는다.
  await expect(chips).toContainText("팀장 리뷰 1");

  await page.clock.fastForward(3_600);
  await expect(page.locator(".office-handoff")).toBeVisible();
  await page.clock.fastForward(4_400);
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
  await page.locator('[data-tab="journal"]').click();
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
  await page.locator('[data-tab="journal"]').click();
  await expect(page.locator(".office-log")).toContainText("자리를 비운 동안 1건");
  await expect(page.locator(".office-chips")).toContainText("팀장 리뷰 0");
  await expect(page.locator('[data-select="lead"]')).not.toHaveClass(/is-walk/);
});

test("재즈는 요청한 뒤 한 곡만 반복하고 갱신·목록·일시정지 뒤에도 그대로 이어진다", async ({ page }) => {
  // 실제 브라우저 디코더와 재생 노드를 사용하고, 생성된 노드만 관찰한다.
  await page.addInitScript(() => {
    const sources: AudioBufferSourceNode[] = [];
    Object.assign(window, { sources });
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      sources.push(this);
      start.apply(this, args);
    };
  });
  let requests = 0;
  page.on("request", (request) => {
    if (request.url().endsWith(".mp3")) requests++;
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openOfficeSequence(page, [beforeReview, afterReview]);
  const play = page.getByRole("button", { name: "재즈 재생" });
  const pause = page.getByRole("button", { name: "일시정지" });
  const volume = page.getByRole("slider", { name: "재즈 음량" });
  await expect(play).toBeVisible();
  expect(requests).toBe(0);
  await play.click();
  await expect(pause).toBeVisible();
  const source = await page.evaluateHandle(() => (window as Window & { sources: AudioBufferSourceNode[] }).sources[0]);
  expect(await source.evaluate((s) => s.loop)).toBe(true);
  expect(await source.evaluate((s) => s.buffer!.duration)).toBeCloseTo(96, 1);
  await volume.press("ArrowRight");
  await expect(volume).toHaveValue("36");
  await page.locator('[data-select="lead"]').click();
  await page.getByRole("button", { name: "목록 보기" }).click();
  await page.clock.fastForward(31_000);
  await expect(page.locator(".office-chips")).toContainText("팀장 리뷰 0");
  await expect(volume).toHaveValue("36");
  await pause.click();
  await expect(play).toBeVisible();
  expect(await source.evaluate((s) => s.context.state)).toBe("suspended");
  await play.click();
  await expect(pause).toBeVisible();
  expect(await source.evaluate((s) => s.context.state)).toBe("running");
  expect(await page.evaluate(() => (window as Window & { sources: AudioBufferSourceNode[] }).sources.length)).toBe(1);
  expect(requests).toBe(1);

  await page.route("**/api/office/state", (route) => route.fulfill({ status: 403 }));
  await page.clock.fastForward(31_000);
  await expect(page.locator(".office-jazz")).toHaveCount(0);
  expect(await source.evaluate((s) => s.context.state)).toBe("closed");
});

test("음원 오류 뒤 재시도할 수 있고 로딩 중 취소해도 사무실은 동작한다", async ({ page }) => {
  await openOffice(page);
  await page.route("**/*.mp3", (route) => route.fulfill({ status: 404 }), { times: 1 });
  await page.getByRole("button", { name: "재즈 재생" }).click();
  const retry = page.getByRole("button", { name: "재즈 재시도" });
  await expect(retry).toBeVisible();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/*.mp3", async (route) => {
    await gate;
    await route.continue();
  }, { times: 1 });
  const pending = page.waitForRequest("**/*.mp3");
  await retry.click();
  await pending;
  await page.getByRole("button", { name: "로딩 취소" }).click();
  release();
  await page.getByRole("button", { name: "재즈 재생" }).click();
  await expect(page.getByRole("button", { name: "일시정지" })).toBeVisible();
  await page.locator('[data-select="lead"]').click();
  await expect(page.locator("#office-panel-title")).toHaveText("팀장 · Claude");
});

test("커피 코너에서는 화면 갱신 뒤에도 업무 표시를 접어 두고 키보드로 복귀한다", async ({ page }) => {
  await openOfficeSequence(page, [beforeReview, afterReview]);
  await page.getByRole("button", { name: "커피 한잔", exact: true }).press("Enter");
  const back = page.getByRole("button", { name: "전체 보기", exact: true });
  await expect(back).toBeFocused();
  await page.clock.fastForward(31_000);
  await expect(page.locator(".office-chips")).toContainText("팀장 리뷰 0");
  await expect(back).toBeFocused();
  await expect(page.locator(".office-indicators")).toBeHidden();
  await expect(page.locator('[data-select="lead"]')).toBeHidden();
  await back.press("Enter");
  await expect(page.locator('[data-select="lead"]')).toBeVisible();
  await expect(page.locator(".office-indicators")).toBeVisible();
});

async function waitForCoffee(page: Page) {
  await page.clock.install({ time: new Date("2026-12-15T03:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-15T03:00:01Z"));
  await openOffice(page);
  await expect(page.locator(".office-bg")).toBeVisible();
  await page.clock.fastForward(20_100);
}

test("직원이 일어나 걸어가 잔을 들고, 클릭과 상태 갱신 뒤에도 자기 자리로 돌아온다", async ({ page }) => {
  const sheets: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("office-break-")) sheets.push(request.url());
  });
  await waitForCoffee(page);
  const actor = page.locator('[data-select="staff:batong"]');
  const moving = page.locator("[data-break]");
  await expect(actor).toHaveAttribute("data-break", "stand");
  await expect(moving).toHaveCount(1);
  await expect(actor.locator(".office-figure")).toBeHidden();
  const hit = actor.locator(".office-hit");
  const home = await hit.boundingBox();
  await page.clock.fastForward(3400);
  await expect(actor).toHaveAttribute("data-break", "walk");
  expect((await hit.boundingBox())!.x).toBeGreaterThan(home!.x);
  await actor.press("Enter");
  await expect(page.locator("#office-panel-title")).toHaveText("사원 · BATONG");
  await expect(actor).toBeFocused();
  await expect(actor).toHaveAttribute("data-break", "walk");
  await page.clock.fastForward(5600);
  await expect(actor).toHaveAttribute("data-break", "sip");
  await expect(actor.locator(".office-break")).toHaveAttribute("viewBox", "1288 1456 184 208");
  await expect(page.locator(".office-steam")).toBeHidden();
  await page.getByRole("button", { name: "커피 한잔", exact: true }).click();
  await expect(actor).toBeVisible();
  if (process.env.OFFICE_EVIDENCE === "break") {
    await page.locator(".office-bg").evaluate((node) => (node as SVGImageElement).decode());
    await page.locator(".office-scene").screenshot({
      path: fileURLToPath(new URL("../../docs/design-evidence/cyber-office-coffee-sip.jpg", import.meta.url)), quality: 93,
    });
  }
  const refreshed = page.waitForResponse("**/api/office/state");
  await page.clock.fastForward(1750);
  await refreshed;
  await expect(actor).toHaveAttribute("data-break", "place");
  await page.getByRole("button", { name: "전체 보기", exact: true }).click();
  await page.clock.fastForward(3500);
  await expect(actor).toHaveAttribute("data-break", "back");
  await expect(page.locator(".office-steam")).toBeVisible();
  await page.clock.fastForward(5700);
  await expect(moving).toHaveCount(0);
  await expect(actor).not.toHaveAttribute("transform", /./);
  await expect(actor.locator(".office-portrait")).toBeVisible();
  await expect(actor).toHaveAttribute("aria-pressed", "true");
  expect(sheets).toHaveLength(1);
  expect(sheets[0]).toContain("office-break-staff-2-day-");

  // 가장 긴 대기 시간을 지나도 동시에 방문하는 직원은 한 명이다.
  await page.clock.fastForward(151_000);
  await expect(page.locator('[data-select="staff:coriops"]')).toHaveAttribute("data-break", "stand");
  await expect(moving).toHaveCount(1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(moving).toHaveCount(0);
  await expect(page.locator(".office-portrait:visible")).toHaveCount(8);
});

test("동작 로딩 중 장면이 갱신돼도 사원 세 명과 팀장이 한 명씩 왕복한다", async ({ page }) => {
  let resume!: () => void;
  const gate = new Promise<void>((resolve) => { resume = resolve; });
  const requested = page.waitForRequest("**/office-break-*.webp");
  await page.route("**/office-break-*.webp", async (route) => {
    await gate;
    await route.continue();
  }, { times: 1 });
  await waitForCoffee(page);
  await requested;
  const refreshed = page.waitForResponse("**/api/office/state");
  await page.clock.fastForward(10_000);
  await refreshed;
  await page.locator('[data-select="lead"]').press("Enter");
  resume();
  const moving = page.locator("[data-break]");
  for (const [index, key] of ["staff:batong", "staff:coriops", "staff:esops", "lead"].entries()) {
    if (index) await page.clock.fastForward(151_000);
    await expect(moving).toHaveCount(1);
    await expect(moving).toHaveAttribute("data-select", key);
    await page.clock.fastForward([9000, 10150, 11350, 5500][index]);
    await expect(moving).toHaveAttribute("data-break", "sip");
    await page.clock.fastForward(16_000);
    await expect(moving).toHaveCount(0);
    await expect(page.locator(".office-break")).toHaveCount(0);
    await expect(page.locator(".office-portrait:visible")).toHaveCount(8);
  }
});

test("휴식 도중 목록으로 전환하면 잔과 자리를 복원하고 숨은 탭에서는 새로 출발하지 않는다", async ({ page }) => {
  await waitForCoffee(page);
  await expect(page.locator("[data-break]")).toHaveCount(1);
  await page.clock.fastForward(9000);
  await expect(page.locator(".office-steam")).toBeHidden();
  await page.getByRole("button", { name: "목록 보기" }).click();
  await page.getByRole("button", { name: "사무실 보기" }).click();
  await expect(page.locator(".office-steam")).toBeVisible();
  await expect(page.locator(".office-portrait:visible")).toHaveCount(8);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.clock.fastForward(23_000);
  await expect(page.locator("[data-break]")).toHaveCount(0);
});

test("움직임 줄이기 설정에서는 휴식 타이머와 동작 이미지 요청이 없다", async ({ page }) => {
  let requests = 0;
  page.on("request", (request) => { if (request.url().includes("office-break-")) requests++; });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await waitForCoffee(page);
  await page.clock.fastForward(180_000);
  await expect(page.locator("[data-break]")).toHaveCount(0);
  expect(requests).toBe(0);
});

test("휴식 동작 이미지가 없어도 기존 직원이 그대로 앉아 있고 선택할 수 있다", async ({ page }) => {
  const failed = page.waitForResponse("**/office-break-*.webp");
  await page.route("**/office-break-*.webp", (route) => route.fulfill({ status: 404 }));
  await waitForCoffee(page);
  expect((await failed).status()).toBe(404);
  await page.clock.fastForward(5000);
  await expect(page.locator("[data-break]")).toHaveCount(0);
  const actor = page.locator('[data-select="staff:batong"]');
  await expect(actor.locator(".office-portrait")).toBeVisible();
  await actor.click();
  await expect(actor).toHaveAttribute("aria-pressed", "true");
});

// 4단계: 확대·이동과 정원사 자리
test("확대 버튼으로 커지고, 30초 갱신 뒤에도 확대가 유지되며, 원래 크기로 돌아간다", async ({ page }) => {
  await openOfficeSequence(page, [beforeReview, beforeReview]);
  const scene = page.locator(".office-scene");
  await expect(scene).toHaveAttribute("viewBox", "0 0 1536 1024");
  await page.getByRole("button", { name: "확대", exact: true }).click();
  const zoomed = await scene.getAttribute("viewBox");
  expect(Number(zoomed?.split(" ")[2])).toBeLessThan(1536);
  await page.clock.fastForward(31_000);
  await expect(page.locator(".office-scene")).toHaveAttribute("viewBox", zoomed ?? "");
  await page.getByRole("button", { name: "원래 크기" }).click();
  await expect(page.locator(".office-scene")).toHaveAttribute("viewBox", "0 0 1536 1024");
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
  expect(width).toBeCloseTo(768, 0);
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

// 7a·7b: 스크린샷도 openOffice의 합성 state만 쓴다. 실제 API 요청은 보내지 않는다.
const anchors = JSON.parse(
  readFileSync(new URL("../src/office/studio/anchors.json", import.meta.url), "utf8"),
) as typeof import("../src/office/studio/anchors.json");
const seats = {
  boss: anchors.boss,
  manager: anchors.manager,
  lead: anchors.lead,
  planner: anchors.planner,
  gardener: anchors.gardener,
  "staff:esops": anchors["staff-0"],
  "staff:coriops": anchors["staff-1"],
  "staff:batong": anchors["staff-2"],
  "project:openkiki": anchors["pile-openkiki"],
};

for (const layer of ["bg", "fg"]) {
  test(`3D ${layer}가 404이면 원래 SVG 가구와 버튼으로 함께 복구한다`, async ({ page }) => {
    let blocked = 0;
    await page.route(`**/office-${layer}-*.webp`, (route) => {
      blocked++;
      return route.fulfill({ status: 404, body: "" });
    });
    await openOffice(page);
    const svg = page.locator(".office-scene");
    await expect(svg).toHaveAttribute("data-render", "svg");
    expect(blocked).toBeGreaterThan(0);
    await expect(svg.locator("image")).toHaveCount(0);
    await expect(page.locator(".office-coffee")).toBeHidden();
    await expect(svg.locator(".office-steam")).toHaveCount(0);
    await expect(svg.locator(".office-sky")).toBeVisible();
    await expect(svg.locator(".office-rack-led")).toHaveCount(6);
    await expect(svg.locator(".office-gauge")).toHaveCount(3);
    await expect(svg.locator("[data-select]")).toHaveCount(9);
    const lead = svg.locator('[data-select="lead"]');
    await expect(lead).toHaveAttribute("data-x", "694");
    await lead.click();
    await expect(page.locator("#office-panel-title")).toHaveText("팀장 · Claude");
    await expect(svg).toHaveAttribute("data-render", "svg");
  });
}

test.describe("3D 해상도 전환", () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });

  test("resize가 연달아 와도 한 프레임에 한 번만 장면 폭을 읽는다", async ({ page }) => {
    await openOffice(page);
    const reads = await page.locator(".office-scene").evaluate(async (svg) => {
      const width = svg.clientWidth;
      let count = 0;
      Object.defineProperty(svg, "clientWidth", { configurable: true, get: () => { count++; return width; } });
      const result = [];
      for (let frame = 0; frame < 2; frame++) {
        for (let i = 0; i < 8; i++) window.dispatchEvent(new Event("resize"));
        result.push(count);
        await new Promise<number>(requestAnimationFrame);
        result.push(count);
      }
      Reflect.deleteProperty(svg, "clientWidth");
      return result;
    });
    expect(reads).toEqual([0, 1, 1, 2]);
  });

  test("작은 화면도 3배 확대하면 두 층 모두 2x를 쓰고 초기화와 너비 변경을 따른다", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-14T08:30:00Z"));
    await openOffice(page);
    const check = async (scale: number) => {
      for (const layer of ["bg", "fg"]) {
        await expect(page.locator(`.office-${layer}`)).toHaveAttribute("href", new RegExp(`office-${layer}-evening@${scale}x-`));
      }
    };
    await check(1);
    for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "확대", exact: true }).click();
    await check(2);
    await page.getByRole("button", { name: "원래 크기" }).click();
    await check(1);
    await page.setViewportSize({ width: 1440, height: 900 });
    await check(2);
  });
});

test.describe("3D 고밀도 모바일", () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });

  test("기본 확대율에서도 물리 픽셀 폭이 768을 넘으면 2배본을 고른다", async ({ page }) => {
    await openOffice(page);
    await expect(page.locator(".office-bg")).toHaveAttribute("href", /@2x-/);
    await expect(page.locator(".office-fg")).toHaveAttribute("href", /@2x-/);
  });
});

const spriteRoles = {
  boss: "boss", lead: "lead", manager: "manager", planner: "planner", gardener: "gardener",
  "staff:esops": "staff-0", "staff:coriops": "staff-1", "staff:batong": "staff-2",
};
const { breaks: frame, moods } = JSON.parse(
  readFileSync(new URL("../../art/office/sprites.json", import.meta.url), "utf8"),
) as typeof import("../../art/office/sprites.json");

test("역할별 업무 시트 8장에 정지 표정과 동작이 들어가고 총 800 KB 이하다", () => {
  const dir = new URL("../dist/assets/", import.meta.url);
  const files = readdirSync(dir).filter((name) => name.startsWith("office-work-") && name.endsWith(".webp"));
  expect(files).toHaveLength(8);
  for (const role of Object.values(spriteRoles)) {
    const matches = files.filter((name) => name.startsWith(`office-work-${role}-`));
    expect(matches).toHaveLength(1);
    const bytes = readFileSync(new URL(matches[0], dir));
    expect(bytes.toString("ascii", 12, 16)).toBe("VP8X");
    expect(bytes.readUIntLE(24, 3) + 1).toBe(4 * frame.width);
    const rows = ["planner", "lead", "gardener"].includes(role) ? 9 : role.startsWith("staff-") ? 7 : 5;
    expect(bytes.readUIntLE(27, 3) + 1).toBe(rows * frame.height);
  }
  expect(files.reduce((bytes, name) => bytes + statSync(new URL(name, dir)).size, 0)).toBeLessThanOrEqual(800_000);
});

for (const mood of ["happy", "calm", "worried", "sleepy"]) {
  test(`3D 직원 8명의 ${mood} 표정과 이미지 주소가 일치한다`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const busy = mood === "calm" || mood === "worried";
    const night = mood === "sleepy";
    await page.clock.setFixedTime(new Date(`2026-12-14T${night ? "14" : "03"}:00:00Z`));
    const tasks = [
      pr({ owner: "boss", project: "openkiki", authorKind: "gardener" }),
      pr({ owner: "lead", number: 2 }), pr({ owner: "manager", number: 3 }),
      ...["esops", "coriops", "batong"].map((project, i) => pr({ owner: "staff", project, number: 4 + i })),
    ];
    const requests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("office-work-")) requests.push(request.url());
    });
    await openOffice(page, 200, {
      ...syntheticState,
      prs: busy ? tasks.map((item) => ({ ...item, ci: mood === "worried" ? "failure" : "success" })) : [],
      routines: { lastReviewAt: null, plans: mood === "worried" ? null : busy ? syntheticState.routines.plans : [] },
    });
    for (const [key, role] of Object.entries(spriteRoles)) {
      const actor = page.locator(`[data-select="${key}"]`);
      await expect(actor).toHaveAttribute("data-mood", mood);
      await expect(actor.locator(".office-figure image")).toHaveAttribute(
        "href", new RegExp(`office-work-${role}-[\\w-]+\\.webp$`),
      );
      await expect(actor.locator(".office-pose")).toHaveAttribute("viewBox", `${moods.indexOf(mood) * frame.width} 0 ${frame.width} ${frame.height}`);
      await expect(actor.locator(".office-sweat")).toHaveCount(mood === "worried" ? 1 : 0);
      await expect(actor.locator(".office-zzz")).toHaveCount(night ? 1 : 0);
    }
    expect(requests).toHaveLength(8);
  });
}

test("스프라이트 404는 그 자리만 SVG로 복구하고 다른 직원과 선택을 유지한다", async ({ page }) => {
  await page.route("**/office-work-staff-0-*.webp", (route) => route.fulfill({ status: 404, body: "" }));
  await openOffice(page);
  const staff = page.locator('[data-select="staff:esops"]');
  await expect(staff.locator(".office-mouth")).toHaveCount(1);
  await expect(staff.locator(".office-sweat")).toHaveCount(1);
  await expect(staff).toHaveAttribute("data-x", String(anchors["staff-0"].x));
  await expect(page.locator(".office-scene")).toHaveAttribute("data-render", "3d");
  await expect(page.locator(".office-sprite")).toHaveCount(7);
  await staff.click();
  await expect(staff).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#office-panel-title")).toHaveText("사원 · ESops");
  await expect(page.locator('[data-action="preview"]')).toBeHidden();
});

test("자리 순서 대신 프로젝트 색으로 인형을 고르고 미지원 색만 SVG로 그린다", async ({ page }) => {
  const [a, b, c] = syntheticState.projects;
  await openOffice(page, 200, {
    ...syntheticState, projects: [{ ...c, color: c.color.toLowerCase() }, { ...a, color: "#8A8A8A" }, b],
  });
  await expect(page.locator('[data-select="staff:batong"] image')).toHaveAttribute("href", /office-work-staff-2-/);
  await expect(page.locator('[data-select="staff:coriops"] image')).toHaveAttribute("href", /office-work-staff-1-/);
  const unknown = page.locator('[data-select="staff:esops"]');
  await expect(unknown.locator("image")).toHaveCount(0);
  await expect(unknown.locator('.office-figure rect[fill="#8A8A8A"]')).toHaveCount(1);
  await expect(page.locator(".office-sprite")).toHaveCount(7);
});

for (const { mode, hour, width, density, light } of [
  { mode: "day", hour: "03", width: 1440, density: 1, light: "day" },
  { mode: "evening", hour: "09", width: 1440, density: 1, light: "evening" },
  { mode: "night", hour: "14", width: 1440, density: 1, light: "night" },
  { mode: "mobile", hour: "22", width: 390, density: 2, light: "day" },
]) {
  test.describe(`3D 사무실 ${mode}`, () => {
    const mobile = width === 390;
    test.use({
      viewport: { width, height: mobile ? 844 : 900 },
      isMobile: mobile, hasTouch: mobile, deviceScaleFactor: density,
    });

    test("합성 장면의 레이어 순서와 의자·바닥 대비 클릭 중심 오차를 확인한다", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      const generatedAt = `2026-12-14T${hour}:00:00Z`;
      await page.clock.setFixedTime(new Date(generatedAt));
      await openOffice(page, 200, {
        ...syntheticState,
        today: withDay.today,
        generatedAt,
        prs: syntheticState.prs.map((pr) => ({
          ...pr,
          title: ({ 3: "검색 조건 저장 방식 결정", 17: "내보내기 범위 검토", 4: "필터 초기화 오류 수정", 21: "변경 이력 화면 검토", 85: "정원 노트 검사" } as Record<number, string>)[pr.number],
        })),
      });
      const scene = page.locator(".office-scene");
      await expect(scene).toHaveAttribute("data-phase", mobile ? "morning" : mode);
      for (const layer of ["bg", "fg"]) {
        const image = scene.locator(`.office-${layer}`);
        await expect(image).toHaveAttribute("href", new RegExp(`office-${layer}-${light}@${mobile ? 1 : 2}x-`));
        await image.evaluate((node) => (node as SVGImageElement).decode());
      }
      expect(await scene.evaluate((svg) => {
        const order = [".office-bg", ".office-indicators", ".office-figure", ".office-fg"];
        order.push(".office-captions", ".office-bubble");
        const nodes = order.map((selector) => svg.querySelector(selector)!);
        return nodes.every((node, i) => !i || (nodes[i - 1].compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING));
      })).toBeTruthy();
      await expect(scene.locator(".office-shift")).toHaveCount(3);
      await expect(scene.locator(".office-tag:visible")).toHaveCount(1);
      await page.locator('[data-action="names"]').click();
      await expect(scene.locator(".office-tag:visible")).toHaveCount(10);
      await page.locator('[data-action="names"]').click();
      expect(await scene.evaluate((svg) => svg.getAnimations({ subtree: true }).length)).toBe(0);
      await expectNoHorizontalScroll(page);
      await expect(scene.locator("[data-select]")).toHaveCount(Object.keys(seats).length);
      const sprites = scene.locator(".office-portrait");
      await expect(sprites).toHaveCount(8);
      const footErrors = await sprites.evaluateAll((nodes, frame) => Promise.all(nodes.map(async (node) => {
        const image = node as SVGRectElement;
        await node.parentElement!.querySelector("image")!.decode();
        const actor = image.closest<SVGGElement>("[data-select]")!;
        const x = image.x.baseVal.value + frame.footX * image.width.baseVal.value / frame.width;
        const y = image.y.baseVal.value + frame.footY * image.height.baseVal.value / frame.height;
        return Math.hypot(x - Number(actor.dataset.x), y - Number(actor.dataset.y));
      })), frame);
      expect(Math.max(...footErrors)).toBeLessThan(0.001);
      let maxError = 0;
      for (const [key, anchor] of Object.entries(seats)) {
        const actor = scene.locator(`[data-select="${key}"]`);
        const result = await actor.evaluate((node, anchor) => {
          const matrix = (node as SVGGElement).ownerSVGElement!.getScreenCTM()!;
          // 클릭·포커스 중심은 투명한 발 아래가 아니라 상체 중앙에 둔다.
          const y = anchor.y - (node.getAttribute("data-select")?.startsWith("project:") ? 0 : 67);
          const point = new DOMPoint(anchor.x, y).matrixTransform(matrix);
          const hit = document.elementFromPoint(point.x, point.y)?.closest("[data-select]")?.getAttribute("data-select");
          const rect = node.getBoundingClientRect();
          const center = new DOMPoint(rect.x + rect.width / 2, rect.y + rect.height / 2).matrixTransform(matrix.inverse());
          return { hit, error: Math.hypot(center.x - anchor.x, center.y - y) };
        }, anchor);
        expect(result.hit, key).toBe(key);
        expect(result.error, key).toBeLessThanOrEqual(12);
        maxError = Math.max(result.error, maxError);
      }
      if (process.env.OFFICE_EVIDENCE === "1") {
        console.log(`${mode}: max center error ${maxError.toFixed(3)}px`);
        await page.screenshot({
          path: fileURLToPath(new URL(`../../docs/design-evidence/cyber-office-stage7b-${mode}.jpg`, import.meta.url)),
          quality: 92, fullPage: true,
        });
      }
      if (process.env.OFFICE_EVIDENCE === "studio") {
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await expect(page.locator('[data-action="preview"]')).toBeVisible();
        await page.screenshot({
          path: fileURLToPath(new URL(`../../docs/design-evidence/cyber-office-sunset-${mode}.jpg`, import.meta.url)),
          quality: 92, fullPage: true,
        });
        await page.emulateMedia({ reducedMotion: "reduce" });
      }
      const evidence = process.env.OFFICE_EVIDENCE === "coffee";
      if (evidence) {
        await page.screenshot({
          path: fileURLToPath(new URL(`../../docs/design-evidence/cyber-office-coffee-${mode}.jpg`, import.meta.url)),
          quality: 92, fullPage: true,
        });
      }
      const cup = anchors.coffee;
      await expect(scene.locator(".office-steam")).toHaveAttribute("transform", `translate(${cup.x} ${cup.y})`);
      await page.getByRole("button", { name: "커피 한잔", exact: true }).click();
      await expect(scene.locator(".office-captions")).toBeHidden();
      await expect(scene.locator(".office-steam")).toBeVisible();
      const [x, y, w, h] = (await scene.getAttribute("viewBox"))!.split(" ").map(Number);
      expect(w).toBeCloseTo(1536 / 3, 0);
      expect(x + w / 2).toBeCloseTo(cup.x, 0);
      expect(Math.abs(y + h / 2 - cup.y)).toBeLessThan(15);
      await expect(scene).toHaveAttribute("data-density", "2");
      if (evidence && mode === "night") {
        await scene.locator(".office-bg").evaluate((node) => (node as SVGImageElement).decode());
        await scene.screenshot({
          path: fileURLToPath(new URL("../../docs/design-evidence/cyber-office-coffee-close.jpg", import.meta.url)),
          quality: 92,
        });
      }
      await page.getByRole("button", { name: "전체 보기", exact: true }).click();
      await expect(scene).toHaveAttribute("viewBox", "0 0 1536 1024");
      await expect(scene.locator(".office-captions")).toBeVisible();
      await scene.locator('[data-select="lead"]').press("Space");
      await expect(page.locator("#office-panel-title")).toHaveText("팀장 · Claude");
      await page.getByRole("button", { name: "목록 보기" }).click();
      await expect(page.locator(".office-list-section")).toHaveCount(4);
    });
  });
}

// 8단계: 오늘 업무 일지
function dayItem(kind: NonNullable<OfficeState["today"]>["items"][number]["kind"], number: number, minute: number, url?: string) {
  return {
    kind,
    project: number % 2 ? "esops" : "coriops",
    number,
    at: `2026-12-14T02:${String(minute).padStart(2, "0")}:00Z`,
    title: kind === "plan_proposed" ? null : `합성 일지 ${number}`,
    url: url ?? `https://github.com/example/repo/${kind === "plan_proposed" ? "issues" : "pull"}/${number}`,
    authorKind: kind === "plan_proposed" ? null : ("codex" as const),
  };
}

const withDay: OfficeState = {
  ...syntheticState,
  today: {
    date: "2026-12-14",
    complete: true,
    items: [
      dayItem("merged", 31, 50),
      dayItem("plan_proposed", 30, 45),
      dayItem("reviewed_ready", 29, 40, "https://example.invalid/not-github"),
      dayItem("merged", 28, 35),
      dayItem("opened", 27, 30),
      dayItem("opened", 26, 25),
      dayItem("closed", 25, 20),
      dayItem("reviewed_changes", 24, 15),
      dayItem("opened", 23, 10),
      dayItem("opened", 22, 5),
    ],
  },
};

test("오늘 업무 일지: 패널은 요약과 최근 8건, 목록 보기는 전부, #DONE 위에 오늘 병합 수", async ({ page }) => {
  // 한국 시간 낮 12시
  await page.clock.install({ time: new Date("2026-12-14T03:00:00Z") });
  await openOffice(page, 200, withDay);
  await page.locator('[data-tab="journal"]').click();
  const day = page.locator(".office-panel .office-day");
  await expect(day.locator("h3")).toHaveText("오늘 업무 일지");
  await expect(day.locator(".office-day-summary")).toHaveText("병합 2 · 새 PR 4 · 리뷰 2 · 제안 1 · 닫힘 1");
  await expect(day.locator("li")).toHaveCount(8);
  await expect(day).toContainText("나머지 2건은 목록 보기에서");
  await expect(day.locator("li").first()).toContainText("병합 · ESops #31 합성 일지 31");
  // plan 이슈는 제목 없이 번호와 이슈 링크만, GitHub가 아닌 주소는 링크가 되지 않는다.
  await expect(day.locator('li[data-day-kind="plan_proposed"] a')).toHaveAttribute("href", "https://github.com/example/repo/issues/30");
  await expect(day.locator('li[data-day-kind="plan_proposed"]')).toContainText("기획 비서 제안 · CoriOps #30");
  await expect(day.locator('li[data-day-kind="reviewed_ready"] a')).toHaveCount(0);
  await expect(page.locator('[data-caption="done"]')).toContainText("오늘 완료 2");
  await expectNoHorizontalScroll(page);

  await page.getByRole("button", { name: "목록 보기" }).click();
  await expect(page.locator(".office-list .office-day li")).toHaveCount(10);
  await expect(page.locator(".office-list-section")).toHaveCount(4);
  await expectNoHorizontalScroll(page);
});

test("저녁에는 같은 일지를 마감 요약으로 부르고, 못 읽은 기록이 있으면 알린다", async ({ page }) => {
  // 한국 시간 저녁 7시
  await page.clock.install({ time: new Date("2026-12-14T10:00:00Z") });
  await openOffice(page, 200, { ...withDay, today: { ...withDay.today!, complete: false } });
  await page.locator('[data-tab="journal"]').click();
  const day = page.locator(".office-panel .office-day");
  await expect(day.locator("h3")).toHaveText("오늘 마감 요약");
  await expect(day.locator(".office-day-summary")).toContainText("일부 기록을 읽지 못함");
});

test("today가 없는 예전 응답과 병합 0건이면 #DONE 숫자를 붙이지 않는다", async ({ page }) => {
  await openOffice(page);
  await page.locator('[data-tab="journal"]').click();
  await expect(page.locator(".office-panel .office-day-summary")).toHaveText("오늘 기록을 읽지 못했습니다");
  await expect(page.locator('[data-caption="done"]')).toHaveCount(0);
  await page.unroute("**/api/office/state");
  await openOffice(page, 200, { ...syntheticState, today: { date: "2026-12-14", complete: true, items: [] } });
  await page.locator('[data-tab="journal"]').click();
  await expect(page.locator(".office-panel .office-day-summary")).toHaveText("아직 기록이 없습니다");
  await expect(page.locator('[data-caption="done"]')).toHaveCount(0);
});

test("할 일은 결정·팀으로 나뉘며 선택한 PR과 기획 제안을 열고 완료에는 병합만 표시한다", async ({ page }) => {
  await openOffice(page, 200, withDay);
  const tasks = page.locator('[data-tab="tasks"]');
  await expect(tasks).toHaveText("할 일7");
  await expect(page.locator(".is-mine .office-task").first()).toHaveAttribute("data-pr", "coriops#17");
  await page.locator('[data-pr="esops#3"]').click();
  await expect(page.locator('[data-select="boss"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".office-pr").first()).toContainText("#3 합성 PR 3");
  await tasks.click();
  await page.locator('[data-task="planner"]').click();
  await expect(page.locator(".office-plan-list")).toContainText("제안 2 · 채택 1");
  await tasks.click();
  await page.locator('.is-team [data-pr="esops#4"]').click();
  await expect(page.locator("#office-panel-title")).toHaveText("사원 · ESops");
  await page.locator('[data-tab="done"]').click();
  await expect(page.locator(".office-finished .office-task")).toHaveCount(2);
  await expect(page.locator(".office-finished")).toContainText("#31 합성 일지 31");
  await expect(page.locator(".office-finished")).not.toContainText("#25");
  await expectNoHorizontalScroll(page);
});

for (const [key, motion, handoffAt] of [
  ["boss", "stamp", 0], ["lead", "deliver", 2900], ["manager", "scan", 0],
  ["planner", "deliver", 2970], ["gardener", "deliver", 5000],
  ["staff:esops", "type", 0], ["staff:coriops", "type", 0], ["staff:batong", "type", 0],
] as const) {
  test(`노을 전망실 · ${key} 미리보기는 실제 프레임을 바꾸고 원래 위치로 돌아온다`, async ({ page }) => {
    await page.clock.install({ time: new Date("2026-12-14T09:00:00Z") });
    await page.clock.pauseAt(new Date("2026-12-14T09:00:01Z"));
    await openOffice(page);
    const actor = page.locator(`.office-actor[data-select="${key}"]`);
    await actor.click();
    const preview = page.locator('[data-action="preview"]');
    await expect(preview).toHaveAttribute("data-person", key);
    await preview.click();
    await expect(actor).toHaveAttribute("data-motion", motion);
    await expect(preview).toHaveAttribute("aria-pressed", "true");
    const pose = actor.locator(".office-pose");
    const first = await pose.getAttribute("viewBox");
    await page.clock.fastForward(1100);
    await expect(pose).not.toHaveAttribute("viewBox", first!);
    if (key === "gardener") await expect(actor.locator(".office-water")).toBeVisible();
    if (key === "manager") await expect(actor).toHaveAttribute("transform", /translate\(-/);
    if (handoffAt) {
      await page.clock.fastForward(handoffAt - 1100);
      await expect(page.locator(".office-handoff")).toBeVisible();
      await expect(actor).toHaveAttribute("transform", /translate/);
    } else if (motion === "type") {
      await page.clock.fastForward(820);
      expect(Number(await pose.getAttribute("data-frame"))).toBeGreaterThanOrEqual(20);
    }
    await page.clock.fastForward(8500);
    await expect(preview).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("[data-motion], [data-demo], .office-handoff")).toHaveCount(0);
    expect(await actor.getAttribute("transform")).toBeNull();
    await expect(page.locator('[data-tab="tasks"]')).toHaveText("할 일7");
    await expectNoHorizontalScroll(page);
  });
}

test("미리보기 정지와 움직임 줄이기 설정은 이동과 물줄기를 즉시 멈춘다", async ({ page }) => {
  await openOffice(page);
  await page.locator('[data-select="gardener"]').click();
  const preview = page.locator('[data-action="preview"]');
  await preview.click();
  await preview.click();
  await expect(page.locator("[data-motion], [data-demo]")).toHaveCount(0);
  await preview.click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator("[data-motion], [data-demo], [data-working]")).toHaveCount(0);
  await expect(preview).toBeHidden();
  await expect(page.locator(".office-water")).toBeHidden();
});

for (const kind of ["merged", "closed"] as const) {
  test(`오늘 일지 ${kind} · 실제 병합이 확인돼야 도장과 작성자 축하 동작을 재생한다`, async ({ page }) => {
    await openOfficeSequence(page, [beforeReview, {
      ...beforeReview, prs: [], generatedAt: "2026-12-14T03:00:30Z",
      today: { date: "2026-12-14", complete: true, items: [{ ...dayItem(kind, 4, 55), project: "esops" }] },
    }]);
    await expect(page.locator('[data-tab="tasks"]')).toBeVisible();
    await page.clock.fastForward(30_100);
    await expect(page.locator("#office")).toHaveClass(/is-playing/);
    if (kind === "merged") {
      await expect(page.locator('[data-select="boss"]')).toHaveAttribute("data-motion", "stamp");
      await expect(page.locator('[data-select="staff:esops"]')).toHaveAttribute("data-motion", "complete");
      await page.clock.fastForward(1850);
      const frame = page.locator('[data-select="staff:esops"] .office-pose');
      expect(Number(await frame.getAttribute("data-frame"))).toBeGreaterThanOrEqual(20);
    } else {
      await expect(page.locator("[data-motion]")).toHaveCount(0);
    }
  });
}

test("30초 갱신 중에도 직접 시작한 리뷰 전달이 끊기지 않는다", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-14T03:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-14T03:00:01Z"));
  await openOffice(page);
  await expect(page.locator(".office-scene")).toBeVisible();
  await page.clock.fastForward(28_000);
  await page.locator('[data-action="preview"]').click();
  const poll = page.waitForResponse("**/api/office/state");
  await page.clock.fastForward(2150);
  await poll;
  await page.clock.fastForward(730);
  await expect(page.locator(".office-handoff")).toBeVisible();
  await expect(page.locator(".office-scene")).toHaveAttribute("data-demo", "lead");
  await page.clock.fastForward(3500);
  await expect(page.locator("[data-motion], [data-demo], .office-handoff")).toHaveCount(0);
});

for (const [kind, key, motion] of [
  ["ci_failed", "manager", "scan"],
  ["plan_proposed", "planner", "deliver"],
  ["pr_opened", "gardener", "deliver"],
] as const) {
  test(`상태 변화 ${kind}가 ${key} 업무 동작을 시작한다`, async ({ page }) => {
    const next = structuredClone(beforeReview);
    next.generatedAt = "2026-12-14T03:00:30Z";
    if (kind === "ci_failed") next.prs[0].ci = "failure";
    if (kind === "plan_proposed") next.routines.plans![0].waiting++;
    if (kind === "pr_opened") next.prs.push(pr({ project: "openkiki", number: 91, authorKind: "gardener" }));
    await openOfficeSequence(page, [beforeReview, next]);
    await expect(page.locator(".office-scene")).toBeVisible();
    await page.clock.fastForward(30_100);
    await expect(page.locator(`[data-select="${key}"]`)).toHaveAttribute("data-motion", motion);
    await expect(page.locator("[data-demo]")).toHaveCount(0);
    await expect(page.locator('[data-action="preview"]')).toBeHidden();
  });
}
