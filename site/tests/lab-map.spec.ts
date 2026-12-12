import { expect, test } from "@playwright/test";

for (const viewport of [{ width: 390, height: 844 }, { width: 1226, height: 977 }]) {
  test(`Lab과 Map에서 첫 화면에 검색창과 지도가 보인다 (${viewport.width}px)`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/lab");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lab");
    await expect(page.getByRole("searchbox", { name: "공개 기록 검색어" })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "AI 답변 생성" })).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".wiki-ai-notice")).toContainText("OpenAI");
    await expect(page.locator(".wiki-ai-notice")).toContainText("개인·환자·직원 정보는 입력하지 마세요");
    await expect(page.locator(".experiment-row[open]")).toHaveCount(0);
    const guide = page.locator(".experiment-row").filter({ hasText: "Public Knowledge Graph" });
    await guide.locator("summary").press("Enter");
    await expect(guide.locator(".experiment-question")).toBeVisible();
    await guide.getByRole("link", { name: "Map에서 연결 보기" }).click();
    await expect(page).toHaveURL(/\/graph#knowledge-map$/);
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

test("Lab 추천 검색은 외부 요청 없이 근거를 찾고 생성 답변의 출처에서 원문을 연다", async ({ page }) => {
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
  await page.getByRole("button", { name: "자동화", exact: true }).click();
  await expect(input).toHaveValue("자동화");
  const note = page.locator(".wiki-search-result button").first();
  id = (await note.getAttribute("data-note-id"))!;
  await expect(note).toBeVisible();
  await expect(page).toHaveURL(/\/lab$/);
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
