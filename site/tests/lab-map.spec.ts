import { expect, test } from "@playwright/test";

for (const viewport of [{ width: 390, height: 844 }, { width: 1226, height: 977 }]) {
  test(`이전 Lab·Map 공유 주소에서 Garden 검색과 지도가 열린다 (${viewport.width}px)`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/lab");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Garden");
    await expect(page).toHaveURL(/\/garden$/);
    await expect(page.getByRole("searchbox", { name: "기록과 프로젝트 검색" })).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".garden-answer summary")).toBeInViewport({ ratio: 1 });
    await page.locator(".garden-answer summary").click();
    await expect(page.getByRole("button", { name: "AI 답변 생성" })).toBeVisible();
    await expect(page.locator(".wiki-ai-notice")).toContainText("OpenAI");
    await expect(page.locator(".wiki-ai-notice")).toContainText("개인·환자·직원 정보는 입력하지 마세요");
    await page.goto("/lab#experiments");
    await expect(page).toHaveURL(/\/projects#experiments$/);
    await expect(page.locator("#project-title")).toHaveText("CORCOIDUM OS");
    await expect(page.locator(".experiment-row")).toHaveCount(7);
    await expect(page.locator(".experiment-row[open]")).toHaveCount(0);
    const guide = page.locator(".experiment-row").filter({ hasText: "Public Knowledge Graph" });
    await guide.locator("summary").press("Enter");
    await expect(guide.locator(".experiment-question")).toBeVisible();
    await guide.getByRole("link", { name: "연결 지도 보기" }).click();
    await expect(page).toHaveURL(/\/garden\?view=map$/);
    const canvas = page.locator(".knowledge-map-canvas");
    const details = page.locator(".knowledge-map-details");
    await expect(canvas).toBeInViewport({ ratio: 1 });
    await expect(details.locator("h2")).toBeInViewport({ ratio: 1 });
    await expect(details.locator(".knowledge-map-connection-button").first()).toBeVisible();
    const bounds = await canvas.boundingBox();
    const selected = await details.boundingBox();
    const list = await page.locator("#knowledge-map-index-list").boundingBox();
    if (!bounds || !selected || !list) throw new Error("지도, 선택한 기록, 목록이 모두 표시되어야 합니다.");
    if (viewport.width === 390) {
      expect(selected.y).toBeGreaterThanOrEqual(bounds.y + bounds.height);
      expect(list.y).toBeGreaterThan(selected.y + selected.height);
      const title = canvas.locator(".is-selected .knowledge-map-node-title");
      await expect(title).toHaveCSS("opacity", "0");
      await page.getByRole("button", { name: "지도 확대", exact: true }).click({ clickCount: 2 });
      await expect(title).toHaveCSS("opacity", "1");
      await page.getByRole("button", { name: "지도를 처음 크기로 맞춤" }).click();
      await expect(title).toHaveCSS("opacity", "0");
    } else {
      expect(selected.x).toBeGreaterThan(bounds.x + bounds.width);
    }
  });
}

test("Garden 추천 검색은 외부 요청 없이 근거를 찾고 생성 답변의 출처에서 원문을 연다", async ({ page }) => {
  const queries: string[] = [];
  let id = "";
  await page.route("**/api/answer", async (route) => {
    queries.push(route.request().postDataJSON().query);
    await route.fulfill({ json: {
      mode: "generated",
      answer: `검색한 기록입니다. [${id}]`,
      sources: [{ id, title: "출처" }],
    } });
  });
  await page.goto("/lab");
  const input = page.getByRole("searchbox");
  await page.locator(".garden-answer summary").click();
  await page.getByRole("button", { name: "자동화", exact: true }).click();
  await expect(input).toHaveValue("자동화");
  const note = page.locator(".garden-record button").first();
  id = (await note.getAttribute("data-note-id"))!;
  await expect(note).toBeVisible();
  await expect(page).toHaveURL(/\/garden$/);
  expect(queries).toEqual([]);
  await page.getByRole("button", { name: "AI 답변 생성" }).click();
  const source = page.locator(".wiki-answer-sources button");
  await expect(source).toHaveText(await note.innerText());
  await expect(page.locator(".wiki-answer-copy")).toHaveText("검색한 기록입니다. [1]");
  await source.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(new URL(page.url()).searchParams.get("note")).toBe(id);
  await page.goBack();
  await expect(source).toBeFocused();
  await expect(source).toBeInViewport();
  await expect(input).toHaveValue("자동화");
  await input.fill("no_such_public_record_823910");
  await expect(page.locator(".wiki-answer-panel")).toBeEmpty();
  await page.getByRole("button", { name: "AI 답변 생성" }).click();
  await expect(page.locator(".wiki-answer-panel")).toContainText("먼저 근거가 있는 검색어");
  expect(queries).toEqual(["자동화"]);
});

test("Map은 필터 초기화 후에도 목록에서 고른 글로 이동해 읽을 수 있다", async ({ page }) => {
  await page.goto("/graph");
  const status = page.locator(".knowledge-map-status");
  const original = await status.innerText();
  const kind = page.getByRole("combobox", { name: "노드 종류" });
  const value = page.getByRole("combobox", { name: "Living Value 필터" });
  const relation = page.getByRole("combobox", { name: "Relation type 필터" });
  await kind.selectOption("all");
  await value.selectOption("trust");
  await relation.selectOption("supports");
  await page.getByRole("button", { name: "지도 필터 초기화" }).click();
  await expect(kind).toBeFocused();
  await expect(kind).toHaveValue("note");
  await expect(value).toHaveValue("all");
  await expect(relation).toHaveValue("all");
  await expect(status).toHaveText(original);
  const row = page.locator("#knowledge-map-index-list button").first();
  await row.press("Enter");
  const title = page.locator(".knowledge-map-detail-title");
  await expect(title).toHaveText(await row.locator(".knowledge-map-index-label").innerText());
  await expect(title).toBeInViewport();
  await expect(row).toHaveAttribute("aria-pressed", "true");
  const read = page.getByRole("button", { name: "전문 읽기" });
  await read.click();
  await page.getByRole("dialog").waitFor();
  await page.keyboard.press("Escape");
  await expect(read).toBeFocused();
  await expect(read).toBeInViewport();
});

test("OS 현장 사례와 실험 원칙에서 해당 기록과 Projects 제작 과정으로 이동한다", async ({ page }) => {
  await page.goto("/os");
  await expect(page.locator(".home-recent h2")).toHaveText("현장의 기록");
  const ids = ["moving-recheck-dates-out-of-memory", "before-replacing-the-paper-schedule", "before-building-the-message-app"];
  const cards = page.locator(".home-record-list a");
  await expect(cards).toHaveCount(ids.length);
  for (const [index, id] of ids.entries()) {
    await expect(cards.nth(index)).toHaveAttribute("href", `/garden?note=${id}`);
  }
  await page.locator(".experiment-principles summary").click();
  await page.getByRole("link", { name: "실험 기록 보기" }).click();
  await expect(page).toHaveURL(/\/projects#experiments$/);
  await expect(page.locator(".experiment-row").first()).toBeInViewport();
  await page.locator(".project-history-toggle").click();
  await expect(page).toHaveURL(/\/projects#project-corcoidum-os$/);
  await page.reload();
  await expect(page.locator("#project-title")).toHaveText("CORCOIDUM OS");
  await expect(page.locator("#experiments")).toBeHidden();
  await page.locator(".project-history-toggle").click();
  await expect(page.locator("#experiments")).toBeVisible();
});

test("Garden 기록에서 선택한 기록의 연결을 보고 뒤로가면 원문으로 돌아온다", async ({ page }) => {
  await page.goto("/garden");
  const opener = page.locator(".garden-record .note-open-button").first();
  const id = await opener.getAttribute("data-note-id");
  await opener.click();
  await page.getByRole("link", { name: "이 기록의 연결 보기" }).click();
  await expect(page).toHaveURL(`/garden?view=map&focus=${id}`);
  await expect(page.locator(".knowledge-map-node.is-selected")).toHaveAttribute("data-node-id", id!);
  await page.goBack();
  await expect(page).toHaveURL(`/garden?note=${id}`);
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/garden$/);
  await expect(page.locator(".garden-record").first()).toBeVisible();
});

test("이전 Lab·Map 기록 공유 주소의 원문과 닫은 뒤의 보기 방식이 유지된다", async ({ page }) => {
  const id = "before-replacing-the-paper-schedule";
  for (const [path, target] of [["/lab", "/garden"], ["/graph", "/garden?view=map"]]) {
    await page.goto(`${path}?note=${id}`);
    await expect(page.getByRole("dialog")).toContainText("종이 스케줄표를 바꾸기 전에");
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(target);
    await expect(page.locator(".garden-views [aria-current]")).toHaveText(path === "/lab" ? "목록" : "연결 지도");
  }
});

test("Garden 검색 결과가 없을 때 빈 지도를 안내하고 전체 지도로 돌아갈 수 있다", async ({ page }) => {
  await page.goto("/garden");
  await page.locator(".garden-search input").fill("zzmissingrecord704");
  await expect(page.locator("#public-note-list .garden-empty")).toBeVisible();
  await page.locator(".garden-views a").click();
  await expect(page).toHaveURL(/\/garden\?view=map$/);
  await expect(page.locator(".garden-empty")).toContainText("조건에 맞는 공개 기록이 없습니다");
  await expect(page.locator(".knowledge-map-node")).toHaveCount(0);
  await page.getByRole("link", { name: "전체 지도 보기" }).click();
  await expect(page.locator(".knowledge-map-node").first()).toBeVisible();
  await expect(page.locator(".garden-scope")).toHaveCount(0);
});
