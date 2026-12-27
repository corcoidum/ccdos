import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { createServer } from "vite";
import type { PublicGraph, PublicGraphNode } from "../src/graph-view";

const graphArtifact = JSON.parse(readFileSync(new URL("../../content/public/graph.json", import.meta.url), "utf8")) as PublicGraph;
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

test.describe("실데이터 지도 제목", () => {
  test.use({ viewport: { width: 1366, height: 900 }, isMobile: false, hasTouch: false });

  for (const kind of ["note", "all"] as const) {
    for (const zoomed of [false, true]) {
      const mode = kind === "note" ? "기록만" : "기록과 프로젝트";
      const zoom = zoomed ? "확대 2회" : "확대 전";
      test(`${mode} · ${zoom} · 제목이 다른 제목이나 기록 번호, 프로젝트를 가리지 않는다`, async ({ page }) => {
        await page.goto("/graph");
        await page.getByRole("combobox", { name: "노드 종류" }).selectOption(kind);
        const nodes = page.locator(".knowledge-map-node:not(.is-hidden)");
        await expect(nodes).toHaveCount(graphArtifact.nodes.filter((node) => kind === "all" || node.type === kind).length);
        if (zoomed) {
          const zoomIn = page.getByRole("button", { name: "지도 확대", exact: true });
          await zoomIn.click();
          await zoomIn.click();
          await expect(page.locator(".knowledge-map-svg")).toHaveClass(/is-zoomed/);
        }
        await page.evaluate(async () => { await document.fonts.ready; });

        const { forward, backward } = await nodes.evaluateAll(async (groups) => {
          const markers = groups.map((node) => ({
            id: node.getAttribute("data-node-id"),
            box: (node.querySelector(".knowledge-map-node-number") ??
              node.querySelector(".knowledge-map-node-core")!).getBoundingClientRect(),
          }));
          const inspectSelection = async (group: Element) => {
            // 확대 영역 밖의 노드도 같은 선택 경로로 검증한다. 마우스 가리키기는 별도로 검증한다.
            group.dispatchEvent(new MouseEvent("click", { bubbles: true }));
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
            const labels = groups.flatMap((node) => {
              const title = node.querySelector(".knowledge-map-node-title");
              if (!title || Number(getComputedStyle(title).opacity) <= 0) return [];
              return [{ id: node.getAttribute("data-node-id"), box: title.getBoundingClientRect() }];
            });
            const collisions = [];
            for (const [index, first] of labels.entries()) {
              for (const second of [...labels.slice(index + 1), ...markers]) {
                if (first.box.left < second.box.right && second.box.left < first.box.right &&
                    first.box.top < second.box.bottom && second.box.top < first.box.bottom) {
                  collisions.push([first.id, second.id]);
                }
              }
            }
            return {
              id: group.getAttribute("data-node-id"),
              labels: labels.map(({ id }) => id),
              collisions,
            };
          };
          const forward = [];
          const backward = [];
          for (const group of groups) forward.push(await inspectSelection(group));
          for (const group of [...groups].reverse()) backward.push(await inspectSelection(group));
          return { forward, backward: backward.reverse() };
        });

        const overlaps = forward.filter(({ collisions }) => collisions.length > 0);
        console.log(`실데이터 겹침 · ${mode} · ${zoom} · ${overlaps.length}/${forward.length}`);
        expect(overlaps).toEqual([]);
        for (const result of forward) expect(result.labels).toContain(result.id);
        expect(backward).toEqual(forward);
      });
    }
  }
});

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

async function expectTitleBoxesDoNotOverlap(titles: Locator) {
  const boxes = await visibleTitleBoxes(titles);
  for (const [index, first] of boxes.entries()) {
    for (const second of boxes.slice(index + 1)) {
      const overlap = first.left < second.right && second.left < first.right &&
        first.top < second.bottom && second.top < first.bottom;
      expect(overlap).toBe(false);
    }
  }
}

for (const mobile of [false, true]) {
  test.describe(mobile ? "모바일" : "PC", () => {
    test.use({
      isMobile: mobile,
      hasTouch: mobile,
      viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 900 },
    });

    test("기본 제목 위치가 모두 막혀도 선택한 제목은 지도 안의 빈자리에 표시된다", async ({ page }) => {
      const fixture = await startFixture(withProject);
      try {
        await page.goto(fixture.url);
        await page.getByRole("combobox", { name: "노드 종류" }).selectOption("all");
        const svg = page.locator(".knowledge-map-svg");
        const target = svg.locator(`[data-node-id="${records[8].id}"]`);
        const title = target.locator(".knowledge-map-node-title");
        // 두 번 확대하면 왼쪽 경계에 가까워지는 기록의 위아래와 양옆을 번호로 막는다.
        await svg.evaluate(async (element, ids) => {
          await document.fonts.ready;
          const { width, height } = (element as SVGSVGElement).viewBox.baseVal;
          const offsets = [
            [0, -22], [0, 22], [-48, -10], [-48, 10], [48, -10], [48, 10],
            [260, 120], [130, 120], [0, 0], [0, -140],
          ];
          ids.forEach((id, index) => {
            const [x, y] = offsets[index];
            const group = element.querySelector(`[data-node-id="${id}"]`)!;
            group.setAttribute("transform", `translate(${width * 0.23 + x} ${height / 2 + y})`);
          });
        }, [...records.map(({ id }) => id), projectId]);
        const select = (node: Locator) => node.locator(".knowledge-map-node-core")[mobile ? "tap" : "click"]();
        await select(target);
        await expect(target).toHaveAttribute("aria-pressed", "true");
        await expect(page.locator(".knowledge-map-detail-title")).toHaveText(records[8].title);
        const expectClearTitle = async () => {
          await expect(target).toHaveAttribute("aria-pressed", "true");
          await expect(title).toHaveText(records[8].title);
          await expect(title).toHaveCSS("opacity", "1");
          await expect.poll(() => title.evaluate((label) => {
            const map = label.closest("svg")!;
            const bounds = map.getBoundingClientRect();
            const box = label.getBoundingClientRect();
            const markers = map.querySelectorAll(".knowledge-map-node-number, polygon.knowledge-map-node-core");
            const clear = Array.from(markers).every((marker) => {
              const other = marker.getBoundingClientRect();
              return box.left >= other.right || box.right <= other.left || box.top >= other.bottom || box.bottom <= other.top;
            });
            return clear && box.width > 0 && box.height > 0 && box.left >= bounds.left && box.right <= bounds.right &&
              box.top >= bounds.top && box.bottom <= bounds.bottom;
          })).toBe(true);
          await expectTitleBoxesDoNotOverlap(svg.locator(".knowledge-map-node-title"));
        };
        if (!mobile) await expectClearTitle();
        const zoom = page.getByRole("button", { name: "지도 확대", exact: true });
        await zoom.click();
        await zoom.click();
        await expect(svg).toHaveClass(/is-zoomed/);
        await expectClearTitle();
        const position = await title.getAttribute("transform");
        await select(svg.locator(`[data-node-id="${records[6].id}"]`));
        await expect(target).toHaveAttribute("aria-pressed", "false");
        await select(target);
        await expect(title).toHaveAttribute("transform", position!);
        await expectClearTitle();
      } finally {
        await fixture.close();
      }
    });
  });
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
    const titles = page.locator(".knowledge-map-node:not(.is-hidden) .knowledge-map-node-title");
    const neighborTitles = page.locator(".knowledge-map-node.is-connected .knowledge-map-node-title");
    const selectedTitle = page.locator(".knowledge-map-node.is-selected .knowledge-map-node-title");
    const related = page.locator(".knowledge-map-connections .knowledge-map-connection-button");
    await expect(related).toHaveCount(8);
    await expect(neighborTitles).toHaveCount(8);
    await expect(selectedTitle).toHaveCSS("opacity", "1");
    await expect.poll(async () => (await visibleTitleBoxes(neighborTitles)).length).toBeGreaterThan(0);
    await expectTitleBoxesDoNotOverlap(titles);

    const zoom = page.getByRole("button", { name: "지도 확대", exact: true });
    await zoom.click();
    await zoom.click();
    await expect(page.locator(".knowledge-map-svg")).toHaveClass(/is-zoomed/);
    await expect.poll(async () => (await visibleTitleBoxes(titles)).length).toBeGreaterThan(1);
    await expectTitleBoxesDoNotOverlap(titles);

    await page.getByRole("button", { name: "지도를 처음 크기로 맞춤" }).click();
    await page.getByRole("combobox", { name: "Relation type 필터" }).selectOption("supports");
    await expect.poll(() => visibleTitleBoxes(neighborTitles)).toHaveLength(2);
    await expectTitleBoxesDoNotOverlap(titles);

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

test("다른 노드를 가리킬 때 그 노드에 가까운 이웃 제목을 먼저 표시한다", async ({ page }) => {
  const hoveredId = records[8].id;
  const leftId = records[2].id;
  const rightId = records[3].id;
  const fixture = await startFixture({
    ...withProject,
    edges: [
      ...withProject.edges,
      { source: hoveredId, target: leftId, type: "supports" },
      { source: hoveredId, target: rightId, type: "supports" },
    ],
  });
  try {
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.goto(fixture.url);
    await page.getByRole("combobox", { name: "노드 종류" }).selectOption("all");
    await page.getByRole("region", { name: "공개 프로젝트 목록" })
      .getByRole("button", { name: "프로젝트: Synthetic project" }).click();
    await page.mouse.move(0, 0);

    // 제목 두 개를 겹쳐 두고 프로젝트와 가리킬 기록을 서로 반대편에 놓는다.
    const otherPositions = Object.fromEntries(records
      .filter(({ id }) => id !== hoveredId && id !== leftId && id !== rightId)
      .map(({ id }, index) => [id, `${100 + index * 130} 550`]));
    await page.locator(".knowledge-map-svg").evaluate((svg, positions) => {
      for (const [id, position] of Object.entries(positions)) {
        svg.querySelector(`[data-node-id="${id}"]`)?.setAttribute("transform", `translate(${position})`);
      }
    }, {
      ...otherPositions,
      [projectId]: "130 180",
      [hoveredId]: "805 180",
      [leftId]: "390 400",
      [rightId]: "415 400",
    });
    const node = (id: string) => page.locator(`.knowledge-map-node[data-node-id="${id}"]`);
    const title = (id: string) => node(id).locator(".knowledge-map-node-title");
    await node(hoveredId).locator(".knowledge-map-node-core").hover();
    await expect(node(hoveredId)).toHaveClass(/is-hovered/);
    await expect(node(projectId)).toHaveClass(/is-selected/);
    await expect(title(projectId)).toHaveCSS("opacity", "1");
    await expect(title(hoveredId)).toHaveCSS("opacity", "1");
    await expect(title(rightId)).toHaveCSS("opacity", "1");
    await expect(title(leftId)).toHaveCSS("opacity", "0");
    await expect(page.locator(".knowledge-map-connections .knowledge-map-connection-button")).toHaveCount(8);

    await page.mouse.move(0, 0);
    await expect(node(hoveredId)).not.toHaveClass(/is-hovered/);
    await expect(title(leftId)).toHaveCSS("opacity", "1");
    await expect(title(rightId)).toHaveCSS("opacity", "0");
  } finally {
    await fixture.close();
  }
});
