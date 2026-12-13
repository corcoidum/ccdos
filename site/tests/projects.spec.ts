import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { createServer, type ViteDevServer } from "vite";
import type { PublicGraph } from "../src/graph-view";

const updated = "2026-07-10T00:00:00Z";
const generated = "2026-07-16T00:00:00Z";
// 프로젝트 범위 태그 집계를 검증하도록, 프로젝트 밖 기록에만 붙은 태그를 하나 둔다.
const recordTags: Record<string, string[]> = {
  recent: ["synthetic", "outside"],
  "linked-new": ["synthetic", "linked"],
  "linked-old": ["synthetic", "linked", "older"],
  old: ["synthetic", "outside"],
};
const records = ["recent", "linked-new", "linked-old", "old"].map((id) => ({
  id,
  title: `Synthetic record ${id}`,
  updated,
  tags: recordTags[id],
  state: "approved",
  body: "Synthetic record body.",
}));
const projects = [
  {
    id: "growing-one",
    title: "Synthetic project One",
    project_status: "growing",
    updated,
    next_step: "Synthetic next step.",
    // 예전 형식의 산출물을 읽어도 카드에 저장소 링크를 노출하지 않는다.
    repo_url: "https://github.com/corcoidum/synthetic-fixture",
    related_records: ["linked-new", "linked-old"],
  },
  ...["Two", "Three", "Four", "Seed"].map((name) => ({
    id: name.toLowerCase(),
    title: `Synthetic project ${name}`,
    project_status: name === "Seed" ? "seed" : "growing",
    updated,
    related_records: [],
  })),
];

const projectId = "growing-one";
const projectPath = "/garden?project=growing-one#public-notes";
const graph: PublicGraph = {
  version: 3,
  nodes: [
    {
      id: projectId,
      type: "project",
      label: "Synthetic graph project",
      url: projectPath,
      tags: ["synthetic"],
      state: "approved",
      updated,
      published_at: null,
      backlinks: [{ source: "linked-new", type: "demonstrates" }],
      related_notes: ["linked-new", "linked-old"],
    },
    ...records.map((record) => ({
      id: record.id,
      type: "note" as const,
      label: record.title,
      url: `/garden?note=${record.id}`,
      tags: record.tags,
      state: "approved" as const,
      updated,
      published_at: null,
      backlinks: record.id === "linked-old" ? [{ source: projectId, type: "related_to" as const }] : [],
      related_notes: [],
    })).sort((left, right) => left.id.localeCompare(right.id)),
  ],
  edges: [
    { source: projectId, target: "linked-old", type: "related_to" },
    { source: "linked-new", target: projectId, type: "demonstrates" },
  ],
};

test.use({ reducedMotion: "reduce" });

let server: ViteDevServer;
let origin: string;

test.beforeAll(async () => {
  // 합성 데이터는 이 테스트 서버의 모듈에만 주입한다.
  const fixtures = new Map<string, unknown>([
    ["index", { version: 2, notes: records, glossary: [] }],
    ["projects", { version: 1, generated, projects }],
    ["graph", graph],
  ]);
  const prefix = "\0project-fixture:";
  server = await createServer({
    configFile: false,
    root: fileURLToPath(new URL("../", import.meta.url)),
    server: { host: "127.0.0.1", port: 0 },
    plugins: [{
      name: "synthetic-project-data",
      enforce: "pre",
      resolveId(id) {
        const name = id.match(/^\.\.\/\.\.\/content\/public\/(index|projects|graph)\.json$/)?.[1];
        return name ? prefix + name : null;
      },
      load(id) {
        if (id.startsWith(prefix)) {
          return `export default ${JSON.stringify(fixtures.get(id.slice(prefix.length)))};`;
        }
        return null;
      },
    }],
  });
  await server.listen();
  const address = server.resolvedUrls?.local[0];
  if (!address) {
    throw new Error("Synthetic project fixture server did not start");
  }
  origin = address;
});

test.afterAll(async () => {
  await server?.close();
});

test("Projects는 선택한 프로젝트의 기록과 제작 과정을 보여 주고 Garden을 필터링한다", async ({ page }) => {
  await page.goto(new URL("/projects", origin).href);
  const projectsView = page.getByRole("region", { name: "공개 프로젝트" });
  const picker = projectsView.getByRole("combobox", { name: "프로젝트 선택" });
  await expect(picker.locator("option")).toHaveText(projects.map(({ title }) => title));
  await expect(projectsView.locator('a[href*="github.com" i]')).toHaveCount(0);
  const toggle = projectsView.getByRole("button", { name: "제작 과정" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#case-study")).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#case-study").getByRole("heading", { name: "CORCOIDUM OS", exact: true, level: 2 })).toBeVisible();
  const history = page.getByRole("region", { name: "이 사이트를 만든 과정" });
  await expect(history.locator(".phase-timeline")).toBeVisible();
  await expect(page.locator(".project-source time")).toHaveAttribute("datetime", updated);
  await toggle.click();
  await expect(history).toBeHidden();

  const first = projectsView.getByRole("article", { name: "Synthetic project One" });
  await expect(first.locator(".project-status")).toHaveText("진행 중");
  await expect(first.getByText("Synthetic next step.", { exact: false })).toBeVisible();
  await expect(first.locator(".project-record button")).toHaveText([
    "Synthetic record linked-new", "Synthetic record linked-old",
  ]);
  const link = first.getByRole("link", { name: "Garden에서 2편 모두 보기" });
  await expect(link).toHaveAttribute("href", "/garden?project=growing-one#public-notes");
  await link.click();
  await expect(page).toHaveURL(/\/garden\?project=growing-one#public-notes$/);
  await expect(page.getByRole("heading", { name: "Synthetic project One 관련 기록" })).toBeVisible();
  const results = page.locator("#public-note-list");
  await expect(results.getByRole("button")).toHaveText(["Synthetic record linked-new", "Synthetic record linked-old"]);
  await page.reload();
  await expect(results.getByRole("button")).toHaveCount(2);

  // 프로젝트 안에서는 그 프로젝트의 태그와 글만 집계하고, 초기화해도 프로젝트 범위를 유지한다.
  await page.getByRole("button", { name: "태그 선택" }).click();
  const tagPanel = page.getByRole("dialog", { name: "기록 태그 선택" });
  await expect(tagPanel.locator(".archive-tag-option")).toHaveText(["전체2편", "#linked2편", "#older1편", "#synthetic2편"]);
  await tagPanel.locator(".archive-tag-option", { hasText: "#older" }).click();
  await expect(results.getByRole("button")).toHaveText(["Synthetic record linked-old"]);
  await page.getByRole("button", { name: "초기화" }).click();
  await expect(page).toHaveURL(/\/garden\?project=growing-one#public-notes$/);
  await expect(page.getByRole("heading", { name: "Synthetic project One 관련 기록" })).toBeVisible();
  await expect(results.getByRole("button")).toHaveText(["Synthetic record linked-new", "Synthetic record linked-old"]);

  await page.getByRole("link", { name: "프로젝트 필터 해제" }).click();
  await expect(page).toHaveURL(/\/garden#public-notes$/);
  await expect(results.getByRole("button", { name: "Synthetic record recent" })).toBeVisible();
  await page.goBack();
  await expect(results.getByRole("button")).toHaveText(["Synthetic record linked-new", "Synthetic record linked-old"]);
});

test("NOW는 기준일과 진행 중인 프로젝트 및 최신 기록을 각각 세 개씩 보여 준다", async ({ page }) => {
  await page.goto(new URL("/os", origin).href);
  const now = page.getByRole("region", { name: "NOW" });
  await expect(now).toBeVisible();
  expect(await now.evaluate((section) => section.previousElementSibling?.classList.contains("hero"))).toBe(true);
  await expect(now.locator("time")).toHaveAttribute("datetime", generated);
  const preview = now.getByRole("region", { name: "진행 중인 프로젝트" });
  await expect(preview.getByRole("heading", { level: 3 })).toHaveText([
    "Synthetic project One", "Synthetic project Two", "Synthetic project Three",
  ]);
  await expect(preview.getByText("관련 기록 0편")).toHaveCount(2);
  await expect(preview.getByRole("link", { name: /관련 기록 0편/ })).toHaveCount(0);
  await expect(now.getByRole("region", { name: "최근 기록" }).getByRole("link")).toHaveText([
    "Synthetic record recent", "Synthetic record linked-new", "Synthetic record linked-old",
  ]);
  await now.getByRole("link", { name: "Synthetic project Two" }).click();
  await expect(page).toHaveURL(/\/projects#project-two$/);
  await expect(page.locator("#project-two")).toBeFocused();
  await page.goBack();
  await now.getByRole("link", { name: "Synthetic record recent" }).click();
  await expect(page).toHaveURL(/\/garden\?note=recent$/);
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("홈은 PC에서 프로젝트 세 개를 한 줄로, 모바일에서 한 열로 배치한다", async ({ page }) => {
  await page.goto(new URL("/os", origin).href);
  for (const width of [1294, 1024, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const cards = await page.locator(".home-project").evaluateAll((elements) =>
      elements.map((element) => element.getBoundingClientRect().toJSON()),
    );
    expect(cards).toHaveLength(3);
    for (let index = 1; index < cards.length; index += 1) {
      if (width >= 1024) {
        expect(cards[index].top).toBe(cards[0].top);
        expect(cards[index].left).toBeGreaterThan(cards[index - 1].right);
      } else {
        expect(cards[index].left).toBe(cards[0].left);
        expect(cards[index].top).toBeGreaterThan(cards[index - 1].bottom);
      }
    }
    expect(cards[0].top).toBeLessThan(844);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test("홈에서 프로젝트와 최근 기록으로 이동하고 관련 기록만 골라 읽을 수 있다", async ({ page }) => {
  await page.goto(new URL("/os", origin).href);
  await page.getByRole("link", { name: "기록 읽기" }).click();
  await expect(page.locator("#recent-records")).toBeFocused();
  await expect(page).toHaveURL(/\/os#recent-records$/);
  await page.getByRole("link", { name: "프로젝트 보기", exact: true }).click();
  await expect(page.locator("#home-projects")).toBeFocused();
  await expect(page).toHaveURL(/\/os#home-projects$/);
  await page.getByRole("link", { name: "Synthetic project One 관련 기록 2편" }).click();
  await expect(page).toHaveURL(/\/garden\?project=growing-one#public-notes$/);
  await expect(page.locator("#public-note-list").getByRole("button")).toHaveText([
    "Synthetic record linked-new", "Synthetic record linked-old",
  ]);
  await page.goBack();
  await page.getByRole("link", { name: "전체 프로젝트" }).click();
  await expect(page).toHaveURL(/\/projects#public-projects$/);
  await expect(page.locator("#public-projects")).toBeFocused();
});

test("지도의 프로젝트는 종류 필터, 도형, 별도 목록으로 구분되고 연결 기록을 연다", async ({ page }) => {
  await page.goto(new URL("/graph", origin).href);
  const filter = page.getByRole("combobox", { name: "노드 종류" });
  const map = page.getByRole("group", { name: "공개 지식 지도" });
  const project = map.getByRole("button", { name: "프로젝트: Synthetic graph project", exact: true });
  const projectList = page.getByRole("region", { name: "공개 프로젝트 목록" });
  await expect(filter).toHaveValue("note");
  await expect(project).toBeHidden();
  await expect(projectList).toBeHidden();
  await expect(map.locator(".knowledge-map-edge:not(.is-hidden)")).toHaveCount(0);

  await filter.selectOption("all");
  await expect(project).toBeVisible();
  await expect(project.locator("polygon.knowledge-map-node-core")).toBeVisible();
  await expect(project.locator(".knowledge-map-node-number")).toHaveCount(0);
  await expect(map.locator("circle.knowledge-map-node-core")).toHaveCount(records.length);
  await expect(map.locator(".knowledge-map-edge:not(.is-hidden)")).toHaveCount(2);
  await expect(map.locator('[data-source="linked-new"][data-target="growing-one"]')).toHaveAttribute("marker-end", /arrow/);

  const listed = projectList.getByRole("button", { name: "프로젝트: Synthetic graph project", exact: true });
  await expect(listed).toBeVisible();
  await expect(listed.locator(".knowledge-map-index-number")).toHaveCount(0);
  await expect(page.locator("#knowledge-map-index-list").getByText("Synthetic graph project")).toHaveCount(0);
  await listed.click();
  const detail = page.locator(".knowledge-map-details");
  await expect(detail.getByRole("heading", { name: "Synthetic graph project" })).toBeVisible();
  await expect(detail.locator(".knowledge-map-connection-note")).toHaveText([
    "Synthetic record linked-new", "Synthetic record linked-old",
  ]);
  await filter.selectOption("note");
  await expect(project).toBeHidden();
  await expect(detail.getByRole("heading", { name: "Synthetic graph project" })).toHaveCount(0);

  await filter.selectOption("all");
  await project.press("Enter");
  const open = detail.getByRole("link", { name: "연결된 기록 보기" });
  await expect(open).toHaveAttribute("href", projectPath);
  await page.getByRole("combobox", { name: "Relation type 필터" }).selectOption("related_to");
  await open.click();
  await expect(page).toHaveURL(new URL(projectPath, origin).href);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Synthetic project One 관련 기록" })).toBeVisible();
  await page.goBack();
  await expect(filter).toHaveValue("all");
  await expect(page.getByRole("combobox", { name: "Relation type 필터" })).toHaveValue("related_to");
  await expect(detail.getByRole("heading", { name: "Synthetic graph project" })).toBeVisible();
  await expect(project).toHaveAttribute("aria-pressed", "true");
});

test("기록 모달에서 두 방향으로 연결된 프로젝트를 열 수 있다", async ({ page }) => {
  for (const id of ["linked-new", "linked-old"]) {
    await page.goto(new URL(`/garden?note=${id}`, origin).href);
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "이어지는 기록과 프로젝트" })).toBeVisible();
    const link = dialog.getByRole("link", { name: /프로젝트: Synthetic graph project/ });
    await expect(link).toHaveAttribute("href", projectPath);
    await link.click();
    await expect(page).toHaveURL(new URL(projectPath, origin).href);
    await expect(dialog).toHaveCount(0);
    await page.goBack();
    await expect(page.getByRole("dialog", { name: `Synthetic record ${id}` })).toBeVisible();
    await expect(page.locator("#public-notes h2 .garden-total")).toHaveText("전체 기록");
    await page.goForward();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator("#public-notes h2")).toHaveText("Synthetic project One 관련 기록");
    await page.goBack();
    await dialog.getByRole("button", { name: "닫기" }).click();
    await expect(page).toHaveURL(new URL("/garden", origin).href);
    await expect(page.getByRole("link", { name: "프로젝트 필터 해제" })).toHaveCount(0);
    await expect(page.locator("#public-note-list button")).toHaveText(records.map(({ title }) => title));
  }
});

test("같은 프로젝트의 기록을 닫으면 선택한 태그와 읽던 위치가 유지된다", async ({ page }) => {
  await page.goto(new URL(projectPath, origin).href);
  await page.getByRole("button", { name: "태그 선택" }).click();
  await page.locator('[data-tag="older"]').click();
  const opener = page.getByRole("button", { name: "Synthetic record linked-old" });
  await opener.scrollIntoViewIfNeeded();
  const scrollY = await page.evaluate(() => window.scrollY);
  await opener.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goBack();
  await expect(page.locator("#public-note-list button")).toHaveCount(1);
  await expect(opener).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrollY);
});

test("Garden은 프로젝트명과 기록을 검색하고 뒤로 가면 이전 검색어를 복원한다", async ({ page }) => {
  await page.goto(new URL("/garden", origin).href);
  const search = page.getByRole("searchbox", { name: "기록과 프로젝트 검색" });
  const shortcuts = page.getByRole("navigation", { name: "프로젝트 바로가기" });
  const list = page.locator("#public-note-list");
  await search.fill("PROJECT_one");
  await expect(list.getByRole("button")).toHaveCount(0);
  await expect(page).toHaveURL(new URL("/garden", origin).href);
  const match = shortcuts.getByRole("link", { name: "Synthetic project One 관련 기록 2편" });
  await match.click();
  await expect(page).toHaveURL(new URL(projectPath, origin).href);
  await expect(list.getByRole("button")).toHaveCount(2);
  await expect(search).toHaveValue("");
  await page.goBack();
  await expect(search).toHaveValue("PROJECT_one");
  await expect(match).toBeVisible();
  await expect(page.getByRole("combobox", { name: "프로젝트별로 보기" }).locator("option")).toHaveCount(projects.length + 1);
  await search.fill("project two");
  await expect(shortcuts.getByRole("link")).toHaveAttribute("href", "/projects#project-two");
  await search.fill("unknown");
  await expect(shortcuts).toHaveCount(0);
  await expect(list).toHaveText("조건에 맞는 공개 기록이 없습니다.");
  await page.getByRole("button", { name: "초기화" }).click();
  await expect(search).toBeFocused();
  await expect(list.getByRole("button")).toHaveCount(records.length);
});

test("Garden의 검색어, 프로젝트, 태그 조건은 함께 적용되고 초기화해도 프로젝트는 유지된다", async ({ page }) => {
  await page.goto(new URL("/garden", origin).href);
  await page.getByRole("combobox", { name: "프로젝트별로 보기" }).selectOption("growing-one");
  await expect(page).toHaveURL(new URL(projectPath, origin).href);
  const search = page.getByRole("searchbox", { name: "기록과 프로젝트 검색" });
  const buttons = page.locator("#public-note-list button");
  await search.fill("old");
  await expect(buttons).toHaveText(["Synthetic record linked-old"]);
  await page.getByRole("button", { name: "태그 선택" }).click();
  await page.locator('[data-tag="older"]').click();
  await search.fill("new");
  await expect(buttons).toHaveCount(0);
  await search.fill("old");
  await buttons.click();
  await expect(page.getByRole("dialog", { name: "Synthetic record linked-old" })).toBeVisible();
  await page.goBack();
  await expect(buttons).toBeFocused();
  await expect(search).toHaveValue("old");
  await expect(page.locator(".archive-tag-trigger")).toHaveText("#older");
  await page.getByRole("button", { name: "초기화" }).click();
  await expect(buttons).toHaveText(["Synthetic record linked-new", "Synthetic record linked-old"]);
  await expect(page.getByRole("combobox", { name: "프로젝트별로 보기" })).toHaveValue("growing-one");
});

test("Garden은 프로젝트만 일치하면 바로가기를 제공하고 AI 답변을 요청하지 않는다", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/answer", (route) => {
    calls += 1;
    return route.abort();
  });
  await page.goto(new URL("/lab", origin).href);
  await page.getByRole("searchbox", { name: "기록과 프로젝트 검색" }).fill("projectone");
  await page.locator(".garden-answer summary").click();
  const shortcuts = page.getByRole("navigation", { name: "프로젝트 바로가기" });
  await expect(shortcuts.getByRole("link")).toHaveAttribute("href", projectPath);
  await expect(page.locator(".garden-record")).toHaveCount(0);
  await page.getByRole("button", { name: "AI 답변 생성" }).click();
  await expect(page.getByText("먼저 근거가 있는 검색어를 입력해 주세요.")).toBeVisible();
  expect(calls).toBe(0);
});

for (const width of [390, 1226]) {
  test(`Projects는 프로젝트 선택과 기록 모달의 방문 이력을 복원한다 (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(new URL("/projects", origin).href);
    const picker = page.getByRole("combobox", { name: "프로젝트 선택" });
    const nav = page.getByRole("navigation", { name: "프로젝트 선택" });
    const panel = page.locator(".project-panel");
    const choose = async (id: string) => {
      if (width < 820) {
        await picker.selectOption(id);
      } else {
        await nav.locator(`[href="/projects#project-${id}"]`).press("Enter");
      }
      await expect(page).toHaveURL(new URL(`/projects#project-${id}`, origin).href);
      await expect(panel).toHaveAttribute("id", `project-${id}`);
    };
    if (width < 820) {
      await expect(nav).toBeHidden();
      await expect(picker).toBeVisible();
    } else {
      await expect(picker).toBeHidden();
      await expect(nav.getByRole("link")).toHaveText(projects.map(({ title }) => title));
    }
    await choose("seed");
    await expect(panel.locator(".project-status")).toHaveText("준비 중");
    await expect(panel.getByText("아직 연결된 공개 기록이 없습니다.")).toBeVisible();
    await expect(panel.getByRole("link")).toHaveCount(0);
    await choose("growing-one");
    await page.reload();
    await expect(panel).toHaveAccessibleName("Synthetic project One");
    const opener = panel.getByRole("button", { name: "Synthetic record linked-old" });
    await opener.click();
    await expect(page).toHaveURL(new URL("/projects?note=linked-old#project-growing-one", origin).href);
    await expect(page.getByRole("dialog", { name: "Synthetic record linked-old" })).toBeVisible();
    await page.goBack();
    await expect(opener).toBeFocused();
    await page.goBack();
    await expect(panel).toHaveAccessibleName("Synthetic project Seed");
    if (width < 820) {
      await expect(picker).toHaveValue("seed");
    } else {
      await expect(nav.locator('[aria-current="page"]')).toHaveText("Synthetic project Seed");
    }
    await page.goForward();
    await expect(panel).toHaveAccessibleName("Synthetic project One");
    await panel.getByRole("link", { name: "Garden에서 2편 모두 보기" }).click();
    await expect(page).toHaveURL(new URL(projectPath, origin).href);
    await page.goBack();
    await expect(panel).toHaveAccessibleName("Synthetic project One");
  });
}

test("프로젝트 고유 링크에서 제작 과정을 열고 Phase를 닫아도 선택이 유지된다", async ({ page }) => {
  await page.goto(new URL("/projects#project-two", origin).href);
  await page.getByRole("button", { name: "제작 과정" }).click();
  const phase = page.getByRole("button", { name: "Phase 0 Architecture Charter 자세히 보기" });
  await phase.click();
  await expect(page).toHaveURL(new URL("/projects?phase=0#project-two", origin).href);
  await page.keyboard.press("Escape");
  await expect(phase).toBeFocused();
  await expect(phase).toBeInViewport();
  await expect(page).toHaveURL(new URL("/projects#project-two", origin).href);
  await expect(page.locator(".project-panel")).toHaveAccessibleName("Synthetic project Two");
  await expect(page.locator("#project-history")).toBeVisible();

  await page.goto(new URL("/projects#case-study", origin).href);
  await expect(page.locator("#case-study")).toBeVisible();
  await expect(page.locator(".project-history-toggle")).toHaveAttribute("aria-expanded", "true");
});

test("Projects에서 곧바로 다음 링크에 초점을 옮기면 이전 프로젝트가 가로채지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 1226, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(new URL("/projects", origin).href);
  // 첫 선택 직후, 다음 화면 갱신 전에 키보드 초점이 두 번째 링크로 넘어가는 상황을 재현한다.
  await page.locator('.project-choice[href="/projects#project-seed"]').evaluate(async (link) => {
    (link as HTMLAnchorElement).click();
    document.querySelector<HTMLAnchorElement>('.project-choice[href="/projects#project-growing-one"]')!.focus();
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
  await expect(page.locator('.project-choice[href="/projects#project-growing-one"]')).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".project-panel")).toHaveAttribute("id", "project-growing-one");
});
