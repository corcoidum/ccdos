import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { createServer } from "vite";
import type { PublicGraph, PublicGraphNode } from "../src/graph-view";

const updated = "2026-07-10T00:00:00Z";
const records = Array.from({ length: 9 }, (_, index) => ({
  id: `record-${String(index + 1).padStart(2, "0")}`,
  title: `Synthetic record ${index + 1}`,
  updated,
  state: "approved" as const,
  tags: ["hope"],
  body: "Synthetic record body.",
}));
const recordNodes: PublicGraphNode[] = records.map(({ id, title, state, tags }) => ({
  id,
  type: "note",
  label: title,
  url: `/garden?note=${id}`,
  tags,
  state,
  updated,
  published_at: null,
  backlinks: [],
  related_notes: [],
}));
const projectId = "project-example";
const projectRecords = records.slice(0, 8);
const recordsOnly: PublicGraph = {
  version: 3,
  nodes: recordNodes,
  edges: [{ source: records[0].id, target: records[1].id, type: "supports" }],
};
const withProject: PublicGraph = {
  version: 3,
  nodes: [
    {
      id: projectId,
      type: "project",
      label: "Synthetic project",
      url: `/garden?project=${projectId}#public-notes`,
      tags: ["hope"],
      state: "approved",
      updated,
      published_at: null,
      backlinks: [],
      related_notes: projectRecords.map(({ id }) => id),
    },
    ...recordNodes,
  ],
  edges: [
    ...recordsOnly.edges,
    ...projectRecords.map(({ id }, index) => index === 0 || index === 4
      ? { source: id, target: projectId, type: "supports" as const }
      : { source: projectId, target: id, type: "related_to" as const }),
  ],
};

async function startFixture(graph: PublicGraph) {
  const fixtures = new Map<string, unknown>([
    ["index", { version: 2, notes: records, glossary: [] }],
    ["graph", graph],
    ["glossary", { version: 1, terms: [], mentions: [] }],
    ["projects", { version: 1, generated: updated, projects: [] }],
  ]);
  const prefix = "\0map-followups:";
  const server = await createServer({
    configFile: false,
    root: fileURLToPath(new URL("../", import.meta.url)),
    server: { host: "127.0.0.1", port: 0 },
    plugins: [{
      name: "synthetic-map-variants",
      enforce: "pre",
      resolveId(id) {
        const artifact = id.match(/^\.\.\/\.\.\/content\/public\/(\w+)\.json$/)?.[1];
        return artifact && fixtures.has(artifact) ? prefix + artifact : null;
      },
      load(id) {
        if (id.startsWith(prefix)) return `export default ${JSON.stringify(fixtures.get(id.slice(prefix.length)))};`;
        return null;
      },
    }],
  });
  await server.listen();
  const origin = server.resolvedUrls?.local[0];
  if (!origin) {
    await server.close();
    throw new Error("Synthetic map fixture server did not start");
  }
  return { url: new URL("/graph", origin).href, close: () => server.close() };
}

function recordGeometry(page: Page) {
  return page.locator(".knowledge-map-node:not(.is-hidden)").evaluateAll((groups) =>
    groups.map((group) => ({
      id: group.getAttribute("data-node-id"),
      position: group.getAttribute("transform"),
      radius: group.querySelector("circle.knowledge-map-node-core")?.getAttribute("r"),
    })),
  );
}

test.use({ reducedMotion: "reduce" });

test("기록 지도 배치와 크기는 숨은 프로젝트에 영향을 받지 않고 재현된다", async ({ page }) => {
  const baseline = await startFixture(recordsOnly);
  const expanded = await startFixture(withProject);
  try {
    await page.setViewportSize({ width: 1366, height: 900 });
    const kind = page.getByRole("combobox", { name: "노드 종류" });
    await page.goto(baseline.url);
    await expect(kind).toHaveValue("note");
    const expected = await recordGeometry(page);
    expect(expected).toHaveLength(records.length);

    await page.goto(expanded.url);
    await expect(kind).toHaveValue("note");
    expect(await recordGeometry(page)).toEqual(expected);

    await kind.selectOption("all");
    const project = page.getByRole("button", { name: "프로젝트: Synthetic project" }).and(page.locator("svg g"));
    await expect(project).toHaveAttribute("transform", /^translate\(/);
    await kind.selectOption("note");
    expect(await recordGeometry(page)).toEqual(expected);

    await page.reload();
    expect(await recordGeometry(page)).toEqual(expected);
  } finally {
    await Promise.all([baseline.close(), expanded.close()]);
  }
});

function visibleTitleBoxes(titles: Locator) {
  return titles.evaluateAll((elements) => elements
    .filter((element) => Number(getComputedStyle(element).opacity) > 0)
    .map((element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return { left, right, top, bottom };
    }));
}

test("연결이 많은 프로젝트의 SVG 제목이 겹치지 않고 모바일에서 가로로 넘치지 않는다", async ({ page }) => {
  const fixture = await startFixture(withProject);
  const selectProject = async () => {
    await page.getByRole("combobox", { name: "노드 종류" }).selectOption("all");
    await page.getByRole("region", { name: "공개 프로젝트 목록" })
      .getByRole("button", { name: "프로젝트: Synthetic project" }).click();
  };
  try {
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.goto(fixture.url);
    await selectProject();
    const titles = page.locator(".knowledge-map-node.is-connected .knowledge-map-node-title");
    const selectedTitle = page.locator(".knowledge-map-node.is-selected .knowledge-map-node-title");
    const related = page.locator(".knowledge-map-connections .knowledge-map-connection-button");
    await expect(related).toHaveCount(8);
    await expect(titles).toHaveCount(8);
    await expect(selectedTitle).toHaveCSS("opacity", "1");
    await expect.poll(() => visibleTitleBoxes(titles)).toHaveLength(0);

    const zoom = page.getByRole("button", { name: "지도 확대", exact: true });
    await zoom.click();
    await zoom.click();
    await expect(page.locator(".knowledge-map-svg")).toHaveClass(/is-zoomed/);
    await expect.poll(() => visibleTitleBoxes(titles)).toHaveLength(0);

    await page.getByRole("button", { name: "지도를 처음 크기로 맞춤" }).click();
    await page.getByRole("combobox", { name: "Relation type 필터" }).selectOption("supports");
    await expect.poll(() => visibleTitleBoxes(titles)).toHaveLength(2);
    const [first, second] = await visibleTitleBoxes(titles);
    const overlap = first.left < second.right && second.left < first.right &&
      first.top < second.bottom && second.top < first.bottom;
    expect(overlap).toBe(false);

    await page.setViewportSize({ width: 375, height: 812 });
    await page.reload();
    await selectProject();
    await expect(related).toHaveCount(8);
    await expect.poll(() => page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement;
      return scrollWidth - clientWidth;
    })).toBe(0);
  } finally {
    await fixture.close();
  }
});
