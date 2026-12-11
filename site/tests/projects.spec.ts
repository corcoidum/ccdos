import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { createServer, type ViteDevServer } from "vite";

const updated = "2026-07-10T00:00:00Z";
const generated = "2026-07-16T00:00:00Z";
const records = ["recent", "linked-new", "linked-old", "old"].map((id) => ({
  id,
  title: `Synthetic record ${id}`,
  updated,
  tags: ["synthetic"],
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

test.use({ reducedMotion: "reduce" });

let server: ViteDevServer;
let origin: string;

test.beforeAll(async () => {
  // 합성 데이터는 이 테스트 서버의 모듈에만 주입한다.
  const fixtures = new Map<string, unknown>([
    ["index", { version: 2, notes: records, glossary: [] }],
    ["projects", { version: 1, generated, projects }],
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
        const name = id.match(/^\.\.\/\.\.\/content\/public\/(index|projects)\.json$/)?.[1];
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

test("프로젝트 카드, 대표 사례, 제작 과정은 순서대로 놓이고 관련 기록으로 Garden을 필터링한다", async ({ page }) => {
  await page.goto(new URL("/projects", origin).href);
  const grid = page.getByRole("region", { name: "공개 프로젝트" });
  const history = page.getByRole("region", { name: "이 사이트를 만든 과정" });
  await expect(grid.getByRole("article")).toHaveCount(5);
  await expect(grid.locator('a[href*="github.com" i]')).toHaveCount(0);
  await expect(page.locator("#case-study").getByRole("heading", { name: "CORCOIDUM OS", exact: true, level: 2 })).toBeVisible();
  await expect(page.locator("section#public-projects + section#case-study + section.site-build-history")).toBeVisible();
  await expect(history.locator(".phase-timeline")).toBeVisible();

  const first = grid.getByRole("article").first();
  await expect(first.getByRole("heading")).toHaveText("Synthetic project One");
  await expect(first.locator(".project-status")).toHaveText("growing");
  await expect(first.locator("time")).toHaveAttribute("datetime", updated);
  await expect(first.getByText("Synthetic next step.", { exact: false })).toBeVisible();
  const link = first.getByRole("link", { name: "관련 기록 2편" });
  await expect(link).toHaveAttribute("href", "/garden?project=growing-one#public-notes");
  await link.click();
  await expect(page).toHaveURL(/\/garden\?project=growing-one#public-notes$/);
  await expect(page.getByRole("heading", { name: "Synthetic project One 관련 기록" })).toBeVisible();
  const results = page.locator("#public-note-list");
  await expect(results.getByRole("button")).toHaveText(["Synthetic record linked-new", "Synthetic record linked-old"]);
  await page.reload();
  await expect(results.getByRole("button")).toHaveCount(2);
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
  await expect(now.getByRole("link")).toHaveText([
    "Synthetic project One", "Synthetic project Two", "Synthetic project Three",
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
