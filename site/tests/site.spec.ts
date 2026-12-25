import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";

import {
  boundedDailyLimit,
  extractOpenAIText,
  hasValidCitations,
  isRetryableProviderFailure,
  ProviderError,
  providerFailureLabel,
  withProviderRetry,
} from "../src/answer-policy";
import {
  connectionsForNode,
  relationLabel,
  type PublicGraph,
  type PublicGraphNode,
} from "../src/graph-view";
import {
  glossarySegments,
  isTermSegment,
  termsByNote,
  type GlossaryTerm,
  type PublicGlossary,
} from "../src/glossary";
import type { PublicProject } from "../src/main";
import { phaseDefinitions } from "../src/phase-details";
import { publicRecordNumbers, type PublicNote } from "../src/search";

const indexPath = fileURLToPath(new URL("../../content/public/index.json", import.meta.url));
const publicNotes = (
  JSON.parse(readFileSync(indexPath, "utf8")) as { notes: PublicNote[] }
).notes;
const graphPath = fileURLToPath(new URL("../../content/public/graph.json", import.meta.url));
const graphArtifact = JSON.parse(readFileSync(graphPath, "utf8")) as PublicGraph;
const recordIds = new Set(graphArtifact.nodes.filter((node) => node.type === "note").map((node) => node.id));
const publicGraph: PublicGraph = {
  ...graphArtifact,
  nodes: graphArtifact.nodes.filter((node) => recordIds.has(node.id)),
  edges: graphArtifact.edges.filter((edge) => recordIds.has(edge.source) && recordIds.has(edge.target)),
};
const glossaryPath = fileURLToPath(new URL("../../content/public/glossary.json", import.meta.url));
const publicGlossary = JSON.parse(readFileSync(glossaryPath, "utf8")) as PublicGlossary;
// 승인된 용어가 있을 때만 화면 회귀를 돌린다. 규칙 자체는 아래 순수 함수 test가 항상 검증한다.
const firstGlossaryMention = publicGlossary.mentions[0];
const syntheticTerm = (id: string, aliases: string[]): GlossaryTerm => ({
  id,
  title: `용어 ${id}`,
  summary: `${id} 설명`,
  aliases,
});
const publicNotesById = new Map(publicNotes.map((note) => [note.id, note]));
const firstPublicNote = publicNotes[0];
const testedRoutes = ["os", "projects", "garden", "garden?view=map", "lab", "graph"] as const;
const valueRoutes = [
  { path: "hope", tag: "hope", name: "H.OPE" },
  { path: "trust", tag: "trust", name: "T.RUST" },
  { path: "mercy", tag: "mercy", name: "M.ERCY" },
  { path: "love", tag: "love", name: "L.OVE" },
] as const;
const valueTitleTokens = {
  hope: "--value-hope",
  trust: "--value-trust",
  mercy: "--value-mercy",
  love: "--value-love",
} as const;

if (!firstPublicNote) {
  throw new Error("딥링크 테스트에 사용할 공개 노트가 없습니다.");
}

const connectedGraphFixture = publicGraph.nodes
  .map((source) => {
    const connection = connectionsForNode(publicGraph, publicNotesById, source.id)[0];
    const sourceNote = publicNotesById.get(source.id);
    const targetNote = connection?.node;
    return connection && sourceNote && targetNote ? { source, sourceNote, targetNote, connection } : null;
  })
  .find((fixture) => fixture !== null);
const isolatedGraphFixture = publicGraph.nodes.find(
  (node) =>
    publicNotesById.has(node.id) &&
    !graphArtifact.edges.some(({ source, target }) => source === node.id || target === node.id),
);

// 로컬 .dev.vars에 실제 키가 있으면 아래 계약 테스트가 유료 provider를 호출하므로 건너뛴다. CI에는 키가 없어 항상 실행된다.
const devVarsPath = fileURLToPath(new URL("../.dev.vars", import.meta.url));
const hasLocalOpenAIKey =
  existsSync(devVarsPath) && /^\s*OPENAI_API_KEY\s*=/m.test(readFileSync(devVarsPath, "utf8"));

test("주요 route가 SPA 안에서 이동한다", async ({ page }) => {
  await page.goto("/os");
  const navigation = page.getByRole("navigation", { name: "주요 메뉴" });
  await expect(navigation.getByRole("link")).toHaveText(["OS", "Projects", "Garden"]);
  await expect(page.locator('.footer-links a[href^="/"]')).toHaveText(["OS", "Projects", "Garden"]);
  await navigation.getByRole("link", { name: "Garden" }).click();
  await expect(page).toHaveURL(/\/garden$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Garden");
});

test("/love 직접 접속은 가치 히어로와 실제 love 기록을 보여 준다", async ({ page }) => {
  const loveNotes = publicNotes.filter((note) => note.tags.includes("love"));
  await page.goto("/love");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("L.OVE");
  await expect(page).toHaveTitle("L.OVE · 가족 · 일상 · 지속 가능성 | CORCOIDUM OS");
  await expect(page.locator(".skip-link")).toHaveAttribute("href", "#main-content");
  await expect(page.locator(".value-growth-label")).toHaveText("자라는 중");
  await expect(page.locator("#value-note-list-love .note-entry")).toHaveCount(loveNotes.length);
});

test("3D hero마다 장면과 대체 그림이 있고 홈은 2:1, 나머지는 3:2 비율을 쓴다", async ({ page }) => {
  const scenes = [
    { path: "/os", scene: "orbit" },
    ...valueRoutes.map((value) => ({ path: `/${value.path}`, scene: value.tag })),
  ];
  const descriptions: string[] = [];

  await page.setViewportSize({ width: 1280, height: 800 });
  for (const { path, scene } of scenes) {
    await page.goto(path);
    const stage = page.locator(".hero-stage");
    await expect(stage).toHaveCount(1);
    await expect(stage).toHaveAttribute("data-scene", scene);
    await expect(stage).toHaveAttribute("role", "img");
    // 3D를 못 쓰는 기기에서도 남는 정적 그림이 처음부터 DOM에 있다.
    if (scene === "orbit") {
      await expect(stage.locator("img.hero-stage-poster")).toHaveAttribute("src", "/assets/home/orbit.webp");
    } else {
      expect(await stage.locator(".hero-stage-poster > *").count()).toBeGreaterThan(0);
      await expect(page.locator(".hero-visual img")).toHaveCount(0);
    }
    const shape = await stage.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      return { ratio: bounds.width / bounds.height, touchAction: getComputedStyle(element).touchAction };
    });
    expect(shape.ratio).toBeCloseTo(scene === "orbit" ? 2 : 1.5, 2);
    expect(shape.touchAction).toBe("pan-y");
    descriptions.push((await stage.getAttribute("aria-label")) ?? "");
  }

  // 장면마다 무엇을 그렸는지 글로 다르게 설명한다.
  expect(descriptions.every((description) => description.length > 20)).toBeTruthy();
  expect(new Set(descriptions).size).toBe(scenes.length);
});

test("OS의 네 가지 약속 카드는 각각의 가치 공간으로 이동한다", async ({ page }) => {
  for (const value of valueRoutes) {
    await page.goto("/os");
    const card = page.locator(`.value-item[data-value="${value.tag}"]`);
    // 가치 이름이 그 가치의 색을 입고, 한글 약속은 흰색으로 읽혀야 한다.
    await expect(card.locator(".value-name")).toHaveText(value.name);
    const colors = await card.evaluate((element, token) => {
      const probe = document.createElement("span");
      document.body.append(probe);
      const resolve = (declaration: string): string => {
        probe.style.color = declaration;
        return getComputedStyle(probe).color;
      };
      const name = element.querySelector(".value-name");
      const title = element.querySelector("h3");
      if (!name || !title) {
        throw new Error("가치 카드에 이름 또는 약속 문구가 없습니다.");
      }
      const measured = {
        name: getComputedStyle(name).color,
        accent: resolve(`var(${token})`),
        title: getComputedStyle(title).color,
        ivory: resolve("var(--ivory-strong)"),
      };
      probe.remove();
      return measured;
    }, valueTitleTokens[value.tag]);
    expect(colors.name).toBe(colors.accent);
    expect(colors.title).toBe(colors.ivory);
    expect(colors.title).not.toBe(colors.accent);
    await card.click();
    await expect(page).toHaveURL(new RegExp(`/${value.path}$`));
    await expect(page.getByRole("heading", { level: 1 })).toContainText(value.name);
    await expect(page.locator("#page-title")).toBeFocused();
    await page.goBack();
    await expect(page).toHaveURL(/\/os$/);
    await expect(page.locator("#page-title")).toBeFocused();
  }
});

test("핵심 공간의 공통 header는 Living Values drawer를 제공한다", async ({ page }) => {
  for (const route of ["/os", "/garden", "/lab", "/projects", "/graph"] as const) {
    await page.goto(route);
    const trigger = page.getByRole("button", { name: "가치 공간 메뉴 열기" });
    const drawer = page.locator("#living-values-drawer");

    await expect(trigger).toBeVisible();
    await expect(drawer).toHaveAttribute("aria-hidden", "true");
    await trigger.click();
    await expect(drawer).toHaveClass(/is-open/);

    const hopeToggle = drawer.getByRole("button", { name: "H.OPE 글 목록" });
    await hopeToggle.click();
    await expect(hopeToggle).toHaveAttribute("aria-expanded", "true");
    await expect(
      drawer.locator("#living-values-notes-hope .living-values-note-button"),
    ).toHaveCount(publicNotes.filter((note) => note.tags.includes("hope")).length);

    if (route === "/projects") {
      const firstHopeNote = publicNotes.find((note) => note.tags.includes("hope"));
      if (!firstHopeNote) {
        throw new Error("공통 Living Values drawer 테스트에 사용할 hope 기록이 없습니다.");
      }
      await drawer.getByRole("button", { name: firstHopeNote.title }).click();
      await expect(page).toHaveURL(new RegExp(`/projects\\?note=${firstHopeNote.id}$`));
      await expect(page.getByRole("dialog")).toContainText(firstHopeNote.title);
      await page.getByRole("button", { name: "닫기" }).click();
      await expect(drawer).toHaveClass(/is-open/);
    }
  }
});

test("공통 header는 원본 브랜드 마크와 모바일 touch target을 유지한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/os");

  const logo = page.locator(".brand .brand-logo");
  await expect(logo).toHaveAttribute("src", "/assets/logo.png");
  await expect(page.locator(".brand")).toHaveAttribute("aria-label", "CORCOIDUM OS 홈");

  const geometry = await page.evaluate(() => {
    const rect = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) {
        throw new Error(`${selector} is missing`);
      }
      const bounds = element.getBoundingClientRect();
      return { left: bounds.left, width: bounds.width, height: bounds.height };
    };
    return {
      brand: rect(".brand"),
      trigger: rect(".living-values-trigger"),
    };
  });

  expect(geometry.brand.height).toBeGreaterThanOrEqual(44);
  expect(geometry.trigger.width).toBeGreaterThanOrEqual(44);
  expect(geometry.trigger.height).toBeGreaterThanOrEqual(44);
  expect(geometry.brand.left).toBeLessThan(geometry.trigger.left);
});

test("OS의 Living Values drawer는 가치 단어와 승인 기록을 바로 펼친다", async ({ page }) => {
  await page.goto("/os");
  const trigger = page.locator(".living-values-trigger");
  const drawer = page.locator("#living-values-drawer");
  await expect(trigger).toHaveAttribute("aria-label", "가치 공간 메뉴 열기");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(drawer).toHaveAttribute("aria-hidden", "true");

  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(drawer).toHaveClass(/is-open/);

  for (const value of valueRoutes) {
    const toggle = drawer.getByRole("button", { name: `${value.name} 글 목록` });
    const expectedNotes = publicNotes.filter((note) => note.tags.includes(value.tag));
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(toggle.locator(".living-values-word-tail")).toHaveCSS("opacity", "1");
    await expect(
      drawer.locator(`#living-values-notes-${value.tag} .living-values-note-button`),
    ).toHaveCount(expectedNotes.length);
  }

  const loveToggle = drawer.getByRole("button", { name: "L.OVE 글 목록" });
  await expect(loveToggle).toHaveAttribute("aria-expanded", "true");
  const firstLoveNote = publicNotes.find((note) => note.tags.includes("love"));
  if (!firstLoveNote) {
    throw new Error("Living Values drawer 테스트에 사용할 love 기록이 없습니다.");
  }
  await drawer.getByRole("button", { name: firstLoveNote.title }).click();
  await expect(page.getByRole("dialog")).toContainText(firstLoveNote.title);
  await page.getByRole("button", { name: "닫기" }).click();
  await expect(drawer).toHaveClass(/is-open/);

  await page.keyboard.press("Escape");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(trigger).toBeFocused();
});

test("가치 공간에서도 drawer로 다른 가치 공간에 바로 갈 수 있다", async ({ page }) => {
  // 가치 공간의 상단 메뉴에는 다른 가치로 가는 길이 없어, drawer가 유일한 경로다.
  for (const route of ["/hope", "/trust", "/mercy", "/love"] as const) {
    await page.goto(route);
    await expect(page.getByRole("button", { name: "가치 공간 메뉴 열기" })).toBeVisible();
  }

  await page.goto("/hope");
  await page.getByRole("button", { name: "가치 공간 메뉴 열기" }).click();
  const drawer = page.locator("#living-values-drawer");

  // 지금 머무는 공간이 표시되어야 위치를 잃지 않는다.
  await expect(drawer.locator(".living-values-item.is-current")).toHaveAttribute("data-value", "hope");
  await expect(drawer.getByRole("button", { name: "H.OPE 글 목록 (현재 공간)" })).toBeVisible();

  await drawer.getByRole("button", { name: "T.RUST 글 목록" }).click();
  await drawer.getByRole("link", { name: "T.RUST 가치 공간 전체 보기" }).click();
  await expect(page).toHaveURL(/\/trust$/);

  // 이동한 뒤에는 표시도 함께 옮겨가야 한다.
  await page.getByRole("button", { name: "가치 공간 메뉴 열기" }).click();
  await expect(page.locator("#living-values-drawer .living-values-item.is-current")).toHaveAttribute(
    "data-value",
    "trust",
  );
});

test("touch 기기에서는 값 이름이 접히지 않고 처음부터 전부 보인다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/os");
  await page.getByRole("button", { name: "가치 공간 메뉴 열기" }).click();
  const drawer = page.locator("#living-values-drawer");

  // hover 예고가 없는 기기에서 "H·T·M·L" 한 글자만 남으면 의미를 알 수 없다.
  for (const name of ["H.OPE", "T.RUST", "M.ERCY", "L.OVE"]) {
    const tail = drawer.getByRole("button", { name: `${name} 글 목록` }).locator(".living-values-word-tail");
    await expect(tail).toHaveCSS("opacity", "1");
    await expect(tail).toBeVisible();
  }
});

// 이 저장소의 Playwright project는 Pixel 7 하나뿐이라 touch 규칙이 늘 적용된다.
// hover 연출은 desktop context를 따로 세워야 실제로 검증할 수 있다.
test.describe("pointer가 있는 화면", () => {
  // devices["Desktop Chrome"]를 통째로 쓰면 defaultBrowserType까지 바뀌어 describe 안에서
  // 쓸 수 없다. hover 규칙을 여는 데 필요한 context 옵션만 지정한다.
  test.use({ viewport: { width: 1440, height: 900 }, hasTouch: false, isMobile: false });

  test("머리글자에 hover하면 나머지 글자가 펼쳐진다", async ({ page }) => {
    await page.goto("/os");
    await page.getByRole("button", { name: "가치 공간 메뉴 열기" }).click();
    const drawer = page.locator("#living-values-drawer");
    const tailWidth = async (name: string): Promise<number> =>
      drawer
        .getByRole("button", { name: `${name} 글 목록` })
        .locator(".living-values-word-tail")
        .evaluate((node) => node.getBoundingClientRect().width);

    for (const [name, tail] of [
      ["H.OPE", ".OPE"],
      ["T.RUST", ".RUST"],
      ["M.ERCY", ".ERCY"],
      ["L.OVE", ".OVE"],
    ] as const) {
      const toggle = drawer.getByRole("button", { name: `${name} 글 목록` });
      const tailNode = toggle.locator(".living-values-word-tail");

      // 펼쳐지는 꼬리도 대문자여야 "H" 뒤에 ".OPE"가 이어붙는 한 낱말로 읽힌다.
      await expect(tailNode).toHaveText(tail);
      await expect(tailNode).toHaveCSS("opacity", "0");
      const collapsed = await tailWidth(name);
      expect(collapsed).toBeLessThan(1);

      await toggle.hover();
      await expect(tailNode).toHaveCSS("opacity", "1");
      // 낱말마다 제 폭까지만 열려야 하므로, 펼친 뒤 너비는 글자 수를 따라간다.
      await expect.poll(async () => tailWidth(name)).toBeGreaterThan(collapsed + 10);
    }

    // hover를 거두면 다시 머리글자만 남는다.
    await page.locator(".living-values-drawer-header").hover();
    await expect
      .poll(async () => tailWidth("H.OPE"))
      .toBeLessThan(1);
  });
});

test("Living Values drawer는 mobile tap으로 전체 단어와 한 목록만 연다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/os");
  await page.getByRole("button", { name: "가치 공간 메뉴 열기" }).click();
  const drawer = page.locator("#living-values-drawer");
  const hopeToggle = drawer.getByRole("button", { name: "H.OPE 글 목록" });
  const trustToggle = drawer.getByRole("button", { name: "T.RUST 글 목록" });

  await hopeToggle.click();
  await expect(hopeToggle.locator(".living-values-word-tail")).toHaveCSS("opacity", "1");
  await expect(hopeToggle).toHaveAttribute("aria-expanded", "true");
  await trustToggle.click();
  await expect(hopeToggle).toHaveAttribute("aria-expanded", "false");
  await expect(trustToggle).toHaveAttribute("aria-expanded", "true");
  await expect(drawer).toBeInViewport();
});

test("이전 실험 주소의 검색 링크는 Garden 검색으로 이동하고 키보드 초점을 넘긴다", async ({ page }) => {
  await page.goto("/lab#experiments");
  await page.locator(".experiment-row summary").filter({ hasText: "공개 기록 검색" }).click();
  await page.getByRole("link", { name: "검색 직접 써보기" }).click();
  await expect(page).toHaveURL(/\/garden#wiki-search$/);
  await expect(page.locator("#wiki-search")).toBeFocused();
  expect(await page.locator("#wiki-search").evaluate((element) => getComputedStyle(element).scrollMarginTop)).not.toBe(
    "0px",
  );
});

test("Garden은 여섯 편씩 추가하고 끝까지 같은 기록 번호를 유지한다", async ({ page }) => {
  const total = publicNotes.length;
  await page.goto("/garden");
  const notes = page.locator("#public-note-list .garden-record");
  const toggle = page.locator(".archive-toggle");

  await expect(notes).toHaveCount(Math.min(total, 6));
  for (let shown = 6; shown < total; shown += 6) {
    await expect(toggle).toHaveText(`기록 ${Math.min(6, total - shown)}편 더 보기`);
    await toggle.click();
    await expect(notes).toHaveCount(Math.min(total, shown + 6));
    await expect(notes.nth(shown).locator(".note-open-button")).toBeFocused();
  }
  await expect(toggle).toBeHidden();
  const numbers = await notes.locator(".note-number").allTextContents();
  expect(numbers.map(Number)).toEqual(publicNotes.map((_, index) => total - index));
});

test("Garden 목록 앵커에서 더 본 기록을 닫으면 열기 직전의 화면 위치까지 복원한다", async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/garden#public-notes");
    await page.locator(".archive-toggle").click();
    const opener = page.locator("#public-note-list .note-open-button").nth(6);
    await opener.evaluate((button) => button.scrollIntoView({ block: "center" }));
    const before = await page.evaluate(() => window.scrollY);
    await opener.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.goBack();
    await expect(opener).toBeFocused();
    await expect(opener).toBeInViewport({ ratio: 1 });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(before);
  }
});

// 여러 편이 연결된 태그로 더 보기와 모달 복귀를 함께 검증한다.
function busiestTag(): { tag: string; notes: PublicNote[] } {
  const tagCounts = new Map<string, number>();
  for (const note of publicNotes) {
    for (const tag of note.tags) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }
  }
  const [tag] = [...tagCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return { tag, notes: publicNotes.filter((note) => note.tags.includes(tag)) };
}

for (const width of [390, 1440]) {
  test(`Garden 첫 화면에 프로젝트 필터, 태그 선택, 첫 기록이 보인다 (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/garden");
    const projects = page.getByRole("combobox", { name: "프로젝트별로 보기" });
    await expect(projects).toBeInViewport();
    await expect(page.locator(".garden-record").first()).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("searchbox", { name: "기록과 프로젝트 검색" })).toBeInViewport();
    await expect.poll(() => page.locator(".garden-art").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await expect(page.locator(".garden-heading h2")).toHaveAccessibleName(width < 820 ? "전체 기록" : "최근 기록");
    const geometry = await page.evaluate(() => {
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const trigger = rect(".archive-tag-trigger");
      const heading = rect(".garden-heading");
      const neighbor = rect(".garden-project-filter select");
      return {
        height: trigger.height,
        offset: Math.abs(trigger.top - neighbor.top),
        gap: rect(".garden-record").top - heading.top,
        columns: getComputedStyle(document.querySelector(".garden-filters")!).gridTemplateColumns.split(" ").length,
      };
    });
    expect(geometry.height).toBeLessThanOrEqual(48);
    expect(geometry.offset).toBeLessThanOrEqual(1);
    expect(geometry.gap).toBeLessThanOrEqual(72);
    expect(geometry.columns).toBe(2);
    await page.locator(".garden-views a").focus();
    await page.keyboard.press("Tab");
    await expect(page.locator(".garden-search input")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(projects).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator(".archive-tag-trigger")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator(".garden-answer summary")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator(".garden-record button").first()).toBeFocused();
    await page.locator(".garden-process summary").click();
    await expect(page.locator(".garden-process li")).toHaveCount(4);
    await expect(page.locator(".garden-process ol")).toBeVisible();
  });
}

test("Garden 태그 선택과 펼친 범위는 기록을 닫아도 유지되고 초기화하면 돌아간다", async ({ page }) => {
  const initialLimit = 6;
  const { tag, notes: tagged } = busiestTag();
  expect(tagged.length, "3편 이상인 태그로 검증한다").toBeGreaterThanOrEqual(3);
  await page.goto("/garden");
  const cards = page.locator("#public-note-list .garden-record");
  const toggle = page.locator(".archive-toggle");
  const count = page.locator(".archive-filter-count");
  const trigger = page.locator(".archive-tag-trigger");
  const panel = page.getByRole("dialog", { name: "기록 태그 선택" });

  await trigger.click();
  await expect(panel).toBeVisible();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  const option = panel.locator(".archive-tag-option", { hasText: `#${tag}` });
  await expect(option.locator(".archive-tag-option-count")).toHaveText(`${tagged.length}편`);
  await option.click();

  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveText(new RegExp(`#${tag}`));
  await expect(count).toHaveText(`${tagged.length}편`);
  await expect(cards).toHaveCount(Math.min(initialLimit, tagged.length));
  for (let shown = initialLimit; shown < tagged.length; shown += initialLimit) {
    await toggle.click();
  }
  await expect(cards).toHaveCount(tagged.length);
  await expect(toggle).toBeHidden();
  const listed = await cards.locator(".note-open-button").evaluateAll((elements) =>
    elements.map((element) => element.getAttribute("data-note-id")),
  );
  expect(listed, "관련 글은 최신순으로 모두 나온다").toEqual(tagged.map((note) => note.id));

  // 카드를 열고 닫아도 선택은 그대로다.
  const opener = cards.nth(2).locator(".note-open-button");
  await opener.click();
  await expect(page.getByRole("dialog", { name: tagged[2].title })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: tagged[2].title })).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(count).toHaveText(`${tagged.length}편`);
  await expect(cards).toHaveCount(tagged.length);

  // 초기화하면 기본 목록(최신 여섯 편 + 더 보기)으로 돌아간다.
  await page.getByRole("button", { name: "초기화" }).click();
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveText(/태그 선택/);
  await expect(count).toHaveText(`${publicNotes.length}편`);
  await expect(cards).toHaveCount(Math.min(publicNotes.length, initialLimit));
  await expect(page.getByRole("button", { name: "초기화" })).toBeHidden();
  if (publicNotes.length > initialLimit) {
    await expect(toggle).toHaveText(`기록 ${Math.min(initialLimit, publicNotes.length - initialLimit)}편 더 보기`);
  }
});

test("Garden 태그 패널은 검색으로 좁히고 Esc로 닫으며 포커스를 태그 버튼에 돌려준다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/garden");
  const trigger = page.getByRole("button", { name: "태그 선택" });
  const panel = page.getByRole("dialog", { name: "기록 태그 선택" });
  const { tag, notes: tagged } = busiestTag();

  await trigger.click();
  const search = panel.getByRole("searchbox", { name: "태그 검색" });
  await expect(search).toBeFocused();
  const options = panel.locator(".archive-tag-option:visible");
  const optionNames = await options.locator(".archive-tag-option-name").allTextContents();
  expect(optionNames[0]).toBe("전체");
  const tagNames = optionNames.slice(1).map((name) => name.slice(1));
  expect(tagNames).toEqual([...tagNames].sort((a, b) => a.localeCompare(b, "en")));
  expect(new Set(tagNames)).toEqual(new Set(publicNotes.flatMap((note) => note.tags)));

  await search.fill(`#${tag}`);
  await expect(options.filter({ hasText: `#${tag}` })).toHaveCount(1);
  await expect(options.filter({ hasText: "전체" })).toHaveCount(0);
  await search.fill("zz-없는-태그");
  await expect(options).toHaveCount(0);
  await expect(panel.getByText("일치하는 태그가 없습니다.")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(page.locator("#public-note-list .garden-record")).toHaveCount(Math.min(publicNotes.length, 6));

  // 다시 열면 검색어가 비워지고, 검색 후 Enter로 첫 결과를 고른다.
  await trigger.click();
  await expect(search).toHaveValue("");
  await search.fill(tag);
  await search.press("Enter");
  await expect(panel).toBeHidden();
  await expect(page.locator("#public-note-list .garden-record")).toHaveCount(Math.min(tagged.length, 6));

  // 바깥을 누르면 닫힌다.
  await page.locator(".archive-tag-trigger").click();
  await expect(panel).toBeVisible();
  await page.getByRole("heading", { name: "Garden", exact: true }).click();
  await expect(panel).toBeHidden();
});

test("모바일 태그 패널은 아래에서 열리고 패널을 스크롤해도 뒤의 글 목록이 움직이지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/garden");
  const trigger = page.getByRole("button", { name: "태그 선택" });
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  const panel = page.getByRole("dialog", { name: "기록 태그 선택" });
  await expect(panel).toBeVisible();
  // 키보드가 목록을 가리지 않도록 검색창에 자동으로 포커스를 주지 않는다.
  await expect(panel.getByRole("searchbox", { name: "태그 검색" })).not.toBeFocused();

  const box = await panel.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { bottom: rect.bottom, height: rect.height, viewport: window.innerHeight, position: getComputedStyle(element).position };
  });
  expect(box.position).toBe("fixed");
  expect(Math.abs(box.bottom - box.viewport)).toBeLessThanOrEqual(1);
  expect(box.height).toBeLessThanOrEqual(box.viewport * 0.67);

  const before = await page.evaluate(() => window.scrollY);
  const list = panel.locator(".archive-tag-options");
  const listBox = await list.boundingBox();
  expect(listBox).not.toBeNull();
  await page.mouse.move(listBox!.x + listBox!.width / 2, listBox!.y + listBox!.height / 2);
  for (let index = 0; index < 6; index += 1) {
    await page.mouse.wheel(0, 600);
  }
  await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(before);

  // 닫기 버튼으로 닫으면 스크롤 잠금이 풀리고 포커스가 태그 버튼으로 돌아온다.
  await panel.getByRole("button", { name: "닫기" }).click();
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe("");
});

test("Garden 기록을 클릭하면 URL과 전문 모달이 열리고 Esc로 포커스와 함께 닫힌다", async ({ page }) => {
  await page.goto("/garden");
  const opener = page.locator("#public-note-list .note-open-button").first();
  const title = (await opener.textContent()) ?? "";
  await opener.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  expect(new URL(page.url()).searchParams.get("note")).toBe(firstPublicNote.id);
  await expect(dialog.getByRole("heading", { name: title })).toBeVisible();
  expect(await dialog.locator(".note-modal-body p").count()).toBeGreaterThan(0);

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/\/garden$/);
  await expect(opener).toBeFocused();
});

test("승인된 기록 아래에 승인 시각으로 그린 타임라인을 보여 준다", async ({ page }) => {
  const note = publicNotes.find(({ timeline }) => timeline?.created && timeline?.approved);
  test.skip(!note, "승인 시각이 기록된 공개 노트가 아직 없다");
  await page.goto(`/garden?note=${note.id}`);

  const dialog = page.getByRole("dialog");
  const timeline = dialog.locator(".note-timeline");
  await timeline.scrollIntoViewIfNeeded();
  await expect(timeline.getByRole("heading", { name: "이 글이 걸어온 길" })).toBeVisible();
  const steps = timeline.locator(".note-timeline-step");
  expect(await steps.count()).toBeGreaterThanOrEqual(2);
  await expect(steps.first().locator(".note-timeline-label")).toHaveText("초안");
  await expect(steps.first().locator("time")).toHaveAttribute("datetime", note.timeline!.created!);
  await expect(timeline).toHaveClass(/is-visible/);

  const width = await dialog.locator(".note-modal-scroll").evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  }));
  expect(width.scrollWidth).toBeLessThanOrEqual(width.clientWidth);
});

test("노트 딥링크로 직접 접속하면 해당 전문 모달을 연다", async ({ page }) => {
  await page.goto(`/garden?note=${firstPublicNote.id}`);

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: firstPublicNote.title })).toBeVisible();
  expect(new URL(page.url()).searchParams.get("note")).toBe(firstPublicNote.id);
});

test("Garden 본문은 승인된 최소 Markdown 구조를 안전한 DOM으로 렌더링한다", async ({ page }) => {
  const note = publicNotes.find(({ id }) => id === "proving-grounded-answers");
  test.skip(!note, "Markdown 구조를 확인할 공개 노트가 아직 없다");
  await page.goto(`/garden?note=${note.id}`);

  const body = page.locator(".note-modal-body");
  await expect(body.getByRole("heading", { level: 3, name: "어떻게 측정했나" })).toBeVisible();
  await expect(body.locator(".note-body-list > li")).toHaveCount(4);
  await expect(body.locator("strong").first()).toHaveText("확신에 찬 틀린 안내");
  await expect(body.locator("code").filter({ hasText: "--min-pass 1.0" })).toBeVisible();

  const sourceLink = body.getByRole("link", { name: "building_evals" });
  await expect(sourceLink).toHaveAttribute(
    "href",
    "https://github.com/anthropics/claude-cookbooks/blob/main/misc/building_evals.ipynb",
  );
  await expect(sourceLink).toHaveAttribute("target", "_blank");
  await expect(sourceLink).toHaveAttribute("rel", "noopener noreferrer");
  await expect(body).not.toContainText("](https://");
});

test("노트 모달을 연 뒤 브라우저 뒤로가기를 하면 모달과 query가 함께 닫힌다", async ({ page }) => {
  await page.goto("/garden");
  const opener = page.locator(
    `#public-note-list [data-note-id="${firstPublicNote.id}"]`,
  );
  await opener.click();
  await expect(page).toHaveURL(new RegExp(`/garden\\?note=${firstPublicNote.id}$`));

  await page.goBack();

  await expect(page).toHaveURL(/\/garden$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("노트 모달이 열린 상태에서 SPA route를 이동하면 모달과 query를 정리한다", async ({ page }) => {
  await page.goto("/garden");
  await page
    .locator(`#public-note-list [data-note-id="${firstPublicNote.id}"]`)
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();

  await page.locator('.site-nav a[href="/projects"]').evaluate((link) => {
    link.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0 }));
  });

  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("존재하지 않는 노트 딥링크는 모달 없이 query를 조용히 제거한다", async ({ page }) => {
  await page.goto("/garden?note=not-a-public-note");

  await expect(page).toHaveURL(/\/garden$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("공통 graph model은 방향과 같은 node 사이의 복수 관계를 보존한다", () => {
  const note = (id: string, title: string): PublicNote => ({
    id,
    title,
    updated: "2026-07-22T00:00:00Z",
    published_at: "2026-07-22T00:00:00Z",
    tags: ["trust"],
    state: "published",
    body: `${title} 본문`,
  });
  const graphNode = (id: string, label: string): PublicGraphNode => ({
    id,
    type: "note",
    label,
    url: `/garden?note=${id}`,
    tags: ["trust"],
    state: "published",
    updated: "2026-07-22T00:00:00Z",
    published_at: "2026-07-22T00:00:00Z",
    backlinks: [],
    related_notes: [],
  });
  const notes = [note("branch", "이어진 기록"), note("base", "기반 기록"), note("peer", "관련 기록")];
  const notesById = new Map(notes.map((entry) => [entry.id, entry]));
  const syntheticGraph: PublicGraph = {
    version: 3,
    nodes: notes.map((entry) => graphNode(entry.id, entry.title)),
    edges: [
      { source: "branch", target: "base", type: "builds_on" },
      { source: "branch", target: "base", type: "supports" },
      { source: "branch", target: "peer", type: "related_to" },
    ],
  };

  const outgoing = connectionsForNode(syntheticGraph, notesById, "branch");
  expect(outgoing.filter(({ node: target }) => target.id === "base")).toHaveLength(2);
  expect(outgoing.find(({ type }) => type === "builds_on")?.direction).toBe("outgoing");
  expect(relationLabel("builds_on", "outgoing")).toBe("이 기록의 기반");
  expect(connectionsForNode(syntheticGraph, notesById, "base")[0].direction).toBe("incoming");
  expect(relationLabel("builds_on", "incoming")).toBe("이 기록에서 이어짐");
  expect(connectionsForNode(syntheticGraph, notesById, "peer")[0].direction).toBe("undirected");
});

test("프로젝트로 들어오는 관계는 문맥에 맞는 조사를 쓴다", () => {
  const types = ["demonstrates", "implemented_by", "supports"] as const;
  const labels = types.map((type) => relationLabel(type, "incoming", "project", "note"));

  expect(labels).toEqual([
    "이 프로젝트를 보여 주는 사례",
    "이 프로젝트가 구현한 개념",
    "이 프로젝트를 뒷받침함",
  ]);
  expect(labels.join("\n")).not.toMatch(/프로젝트을|프로젝트이/);
});

test("/graph는 승인된 공개 node와 edge를 읽기 전용으로 탐색한다", async ({ page }) => {
  await page.goto("/graph");

  await expect(page).toHaveTitle("연결 지도 · Garden | CORCOIDUM OS");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Garden");
  const guide = page.locator(".map-guide");
  await guide.locator("summary").click();
  await expect(guide).toContainText("사람이 직접 연결한 공개 기록과 프로젝트만 표시하는 읽기 전용 지도");
  await expect(guide.getByText(/자동으로 관계를 추론하지 않습니다/)).toBeVisible();
  await guide.locator("summary").click();
  await expect(page.locator(".knowledge-map-node:not(.is-hidden)")).toHaveCount(publicGraph.nodes.length);
  await expect(page.locator(".knowledge-map-edge:not(.is-hidden)")).toHaveCount(
    publicGraph.edges.length,
  );
  await expect(page.locator(".knowledge-map-status")).toContainText(
    `기록 ${publicGraph.nodes.length}편 · 연결 ${publicGraph.edges.length}개`,
  );

  const firstEdge = publicGraph.edges[0];
  if (!firstEdge) {
    throw new Error("Knowledge Map 필터 테스트에 사용할 공개 edge가 없습니다.");
  }
  await page.getByRole("combobox", { name: "Relation type 필터" }).selectOption(firstEdge.type);
  await expect(page.locator(".knowledge-map-edge:not(.is-hidden)")).toHaveCount(
    publicGraph.edges.filter((edge) => edge.type === firstEdge.type).length,
  );

  await page.getByRole("combobox", { name: "Living Value 필터" }).selectOption("trust");
  const trustCount = publicGraph.nodes.filter((node) => node.tags.includes("trust")).length;
  await expect(page.locator(".knowledge-map-index li:not([hidden])")).toHaveCount(
    Math.min(4, trustCount),
  );
  // 목록은 4개씩 펼쳐진다. 기록이 늘어도 깨지지 않도록 "더 보기"가 사라질 때까지 누른 뒤 전체를 확인한다.
  const indexMoreButton = page.locator(".knowledge-map-index-more");
  for (let click = 0; click < 50 && (await indexMoreButton.isVisible()); click += 1) {
    await indexMoreButton.click();
  }
  await expect(indexMoreButton).toBeHidden();
  await expect(page.locator(".knowledge-map-index li:not([hidden])")).toHaveCount(trustCount);

  const selected = page.locator(".knowledge-map-index li:not([hidden]) button").first();
  const selectedId = await selected.getAttribute("data-node-id");
  if (!selectedId) {
    throw new Error("Knowledge Map에서 선택할 공개 node가 없습니다.");
  }
  await selected.click();
  await page.getByRole("button", { name: "전문 읽기" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(new URL(page.url()).searchParams.get("note")).toBe(selectedId);
});

test("Map 목록과 node는 Garden의 최신 기록 순서와 번호를 공유한다", async ({ page }) => {
  const graphNodeIds = new Set(publicGraph.nodes.map((node) => node.id));
  const expectedNotes = publicNotes.filter((note) => graphNodeIds.has(note.id));
  const recordNumbers = publicRecordNumbers(publicNotes);
  const expectedNumbers = expectedNotes.map((note) =>
    String(recordNumbers.get(note.id)).padStart(2, "0"),
  );

  await page.goto("/graph");

  const indexButtons = page.locator("#knowledge-map-index-list .knowledge-map-index-button");
  const indexNoteIds = await indexButtons.evaluateAll((buttons) =>
    buttons.map((button) => button.getAttribute("data-node-id")),
  );
  expect(indexNoteIds).toEqual(expectedNotes.map((note) => note.id));
  expect(await page.locator(".knowledge-map-index-number").allTextContents()).toEqual(expectedNumbers);
  expect(await page.locator(".knowledge-map-node-number").allTextContents()).toEqual(expectedNumbers);

  const visibleNoteIds = () =>
    page.locator(".knowledge-map-index li:not([hidden]) .knowledge-map-index-button").evaluateAll(
      (buttons) => buttons.map((button) => button.getAttribute("data-node-id")),
    );
  let visibleCount = Math.min(4, expectedNotes.length);
  expect(await visibleNoteIds()).toEqual(
    expectedNotes.slice(0, visibleCount).map((note) => note.id),
  );

  const moreButton = page.locator(".knowledge-map-index-more");
  while (visibleCount < expectedNotes.length) {
    const nextCount = Math.min(4, expectedNotes.length - visibleCount);
    await expect(moreButton).toHaveAccessibleName(
      new RegExp(`공개 기록 ${nextCount}개 더 보기`),
    );
    await moreButton.click();
    visibleCount += nextCount;
    expect(await visibleNoteIds()).toEqual(
      expectedNotes.slice(0, visibleCount).map((note) => note.id),
    );
  }
  await expect(moreButton).toBeHidden();

  const numberColors = await page.evaluate(() => {
    const number = document.querySelector<HTMLElement>(".knowledge-map-index-number");
    if (!number) {
      throw new Error("Knowledge Map 공개 기록 번호가 없습니다.");
    }
    const probe = document.createElement("span");
    probe.style.color = "var(--gold-soft)";
    document.body.append(probe);
    const colors = {
      number: getComputedStyle(number).color,
      gold: getComputedStyle(probe).color,
    };
    probe.remove();
    return colors;
  });
  expect(numberColors.number).toBe(numberColors.gold);
});

test("Map node는 선택 시 해당 Living Value 색과 gold 관계선을 사용한다", async ({ page }) => {
  const valueTokens = {
    hope: "--value-hope",
    trust: "--value-trust",
    mercy: "--value-mercy",
    love: "--value-love",
  } as const;
  const valueTags = Object.keys(valueTokens) as Array<keyof typeof valueTokens>;

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/graph");

  for (const graphNode of publicGraph.nodes) {
    const expectedValue = valueTags.find((value) => graphNode.tags.includes(value));
    if (!expectedValue) {
      throw new Error(`${graphNode.id}에 Living Value tag가 없습니다.`);
    }
    await expect(
      page.locator(`.knowledge-map-node[data-node-id="${graphNode.id}"]`),
    ).toHaveAttribute("data-value", expectedValue);
  }

  for (const value of valueTags) {
    // 여러 가치 tag를 가진 node는 첫 번째 가치 색을 쓰므로, 그 가치가 대표인 node를 고른다.
    const graphNode = publicGraph.nodes.find(
      (node) => valueTags.find((tag) => node.tags.includes(tag)) === value,
    );
    if (!graphNode) {
      throw new Error(`${value} 색상 테스트에 사용할 graph node가 없습니다.`);
    }
    const node = page.locator(`.knowledge-map-node[data-node-id="${graphNode.id}"]`);
    await node.locator(".knowledge-map-node-core").click();
    await expect(node).toHaveClass(/is-selected/);
    await expect
      .poll(async () =>
        node.locator(".knowledge-map-node-core").evaluate(
          (core, token) => {
            const probe = document.createElement("span");
            probe.style.color = `var(${token})`;
            document.body.append(probe);
            const matches = getComputedStyle(core).fill === getComputedStyle(probe).color;
            probe.remove();
            return matches;
          },
          valueTokens[value],
        ),
      )
      .toBe(true);
  }

  const firstEdge = publicGraph.edges[0];
  if (!firstEdge) {
    throw new Error("활성 관계선 색상 테스트에 사용할 edge가 없습니다.");
  }
  const sourceNode = page.locator(
    `.knowledge-map-node[data-node-id="${firstEdge.source}"]`,
  );
  await sourceNode.locator(".knowledge-map-node-core").click();
  await expect
    .poll(async () =>
      page.locator(".knowledge-map-edge.is-active").first().evaluate((edge) => {
        const probe = document.createElement("span");
        probe.style.color = "var(--gold-soft)";
        document.body.append(probe);
        const matches = getComputedStyle(edge).stroke === getComputedStyle(probe).color;
        probe.remove();
        return matches;
      }),
    )
    .toBe(true);

  const targetNode = publicGraph.nodes.find((node) => node.id === firstEdge.target);
  const targetValue = targetNode
    ? valueTags.find((value) => targetNode.tags.includes(value))
    : undefined;
  if (!targetNode || !targetValue) {
    throw new Error("연결 node의 Living Value를 확인할 수 없습니다.");
  }
  await expect
    .poll(async () =>
      page
        .locator(`.knowledge-map-node[data-node-id="${targetNode.id}"] .knowledge-map-node-core`)
        .evaluate(
          (core, token) => {
            const probe = document.createElement("span");
            probe.style.color = `var(${token})`;
            document.body.append(probe);
            const matches = getComputedStyle(core).stroke === getComputedStyle(probe).color;
            probe.remove();
            return matches;
          },
          valueTokens[targetValue],
        ),
    )
    .toBe(true);
});

test("Map은 연결이 많은 기록을 크게 그리고 서로 겹치지 않게 놓는다", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/graph");

  const degrees = new Map<string, number>();
  for (const edge of publicGraph.edges) {
    degrees.set(edge.source, (degrees.get(edge.source) ?? 0) + 1);
    degrees.set(edge.target, (degrees.get(edge.target) ?? 0) + 1);
  }
  const placed = await page.locator(".knowledge-map-node:not(.is-hidden)").evaluateAll((groups) =>
    groups.map((group) => {
      const [x, y] = (group.getAttribute("transform") ?? "")
        .replace(/[^0-9. -]/g, "")
        .trim()
        .split(/\s+/)
        .map(Number);
      return {
        id: group.getAttribute("data-node-id") ?? "",
        x,
        y,
        radius: Number(group.querySelector(".knowledge-map-node-core")?.getAttribute("r")),
      };
    }),
  );
  expect(placed).toHaveLength(publicGraph.nodes.length);
  for (const node of placed) {
    // 지도 안에 있고, 크기는 연결 수의 순서를 따른다.
    expect(node.x - node.radius).toBeGreaterThanOrEqual(0);
    expect(node.x + node.radius).toBeLessThanOrEqual(1000);
    expect(node.y - node.radius).toBeGreaterThanOrEqual(0);
    expect(node.y + node.radius).toBeLessThanOrEqual(680);
  }
  const byDegree = [...placed].sort(
    (left, right) => (degrees.get(left.id) ?? 0) - (degrees.get(right.id) ?? 0),
  );
  for (let index = 1; index < byDegree.length; index += 1) {
    expect(byDegree[index].radius).toBeGreaterThanOrEqual(byDegree[index - 1].radius);
  }
  for (let i = 0; i < placed.length; i += 1) {
    for (let j = i + 1; j < placed.length; j += 1) {
      const distance = Math.hypot(placed[i].x - placed[j].x, placed[i].y - placed[j].y);
      expect(distance, `${placed[i].id} / ${placed[j].id}`).toBeGreaterThan(
        placed[i].radius + placed[j].radius,
      );
    }
  }

  // 같은 graph.json은 다시 열어도 같은 자리에 놓인다.
  await page.reload();
  const again = await page.locator(".knowledge-map-node:not(.is-hidden)").evaluateAll((groups) =>
    groups.map((group) => group.getAttribute("transform")),
  );
  expect(again).toEqual(
    placed.map((node) => `translate(${node.x.toFixed(1)} ${node.y.toFixed(1)})`),
  );
});

test("Map은 가리킨 기록의 이웃만 남기고, 버튼으로 확대하고 되돌린다", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/graph");

  const firstEdge = publicGraph.edges[0];
  if (!firstEdge) {
    throw new Error("Map hover 테스트에 사용할 edge가 없습니다.");
  }
  const neighbours = new Set<string>([firstEdge.source]);
  for (const edge of publicGraph.edges) {
    if (edge.source === firstEdge.source) neighbours.add(edge.target);
    if (edge.target === firstEdge.source) neighbours.add(edge.source);
  }
  const selectedBefore = await page
    .locator(".knowledge-map-node.is-selected")
    .getAttribute("data-node-id");
  if (selectedBefore) {
    neighbours.add(selectedBefore);
  }

  // 가리키기 전에는 아무것도 흐려지지 않는다.
  await expect(page.locator(".knowledge-map-node.is-muted")).toHaveCount(0);
  const source = page.locator(`.knowledge-map-node[data-node-id="${firstEdge.source}"]`);
  await source.locator(".knowledge-map-node-core").hover();
  await expect(source).toHaveClass(/is-hovered/);
  await expect(page.locator(".knowledge-map-node.is-muted")).toHaveCount(
    publicGraph.nodes.length - neighbours.size,
  );
  await expect(source.locator(".knowledge-map-node-title")).toHaveCSS("opacity", "1");
  // 가리키는 것만으로는 선택이 바뀌지 않는다.
  if (selectedBefore) {
    await expect(
      page.locator(`.knowledge-map-node[data-node-id="${selectedBefore}"]`),
    ).toHaveClass(/is-selected/);
  }
  await page.locator(".knowledge-map-status").hover();
  await expect(page.locator(".knowledge-map-node.is-muted")).toHaveCount(0);

  const viewport = page.locator(".knowledge-map-viewport");
  const reset = page.getByRole("button", { name: "지도를 처음 크기로 맞춤" });
  await expect(reset).toBeDisabled();
  await page.getByRole("button", { name: "지도 확대" }).click();
  await page.getByRole("button", { name: "지도 확대" }).click();
  await expect(viewport).toHaveAttribute("transform", /scale\(1\.690\)/);
  await expect(page.locator(".knowledge-map-svg")).toHaveClass(/is-zoomed/);
  await reset.click();
  await expect(viewport).toHaveAttribute("transform", "translate(0.0 0.0) scale(1.000)");
  await expect(reset).toBeDisabled();
});

test("모바일 Map은 두 손가락으로 벌리고 오므려 확대·축소하고 함께 끌어 옮긴다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/graph");
  const svg = page.locator(".knowledge-map-svg");
  await svg.scrollIntoViewIfNeeded();
  const box = await svg.boundingBox();
  if (!box) {
    throw new Error("Knowledge Map SVG가 보이지 않습니다.");
  }
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  const viewport = page.locator(".knowledge-map-viewport");
  const scaleOf = async () =>
    Number(/scale\(([0-9.]+)\)/.exec((await viewport.getAttribute("transform")) ?? "")?.[1]);
  const translateOf = async () =>
    (/translate\(([-0-9.]+) ([-0-9.]+)\)/.exec((await viewport.getAttribute("transform")) ?? "") ?? [])
      .slice(1)
      .map(Number);

  const client = await page.context().newCDPSession(page);
  const touch = async (type: "touchStart" | "touchMove" | "touchEnd", gap: number, shiftX = 0) =>
    client.send("Input.dispatchTouchEvent", {
      type,
      touchPoints:
        type === "touchEnd"
          ? []
          : [
              { x: centerX - gap + shiftX, y: centerY, id: 1 },
              { x: centerX + gap + shiftX, y: centerY, id: 2 },
            ],
    });
  const pinch = async (from: number, to: number, shiftX = 0) => {
    await touch("touchStart", from);
    for (let step = 1; step <= 6; step += 1) {
      await touch("touchMove", from + ((to - from) * step) / 6, (shiftX * step) / 6);
    }
    await touch("touchEnd", to);
  };

  expect(await scaleOf()).toBeCloseTo(1, 3);
  // 벌리면 확대된다. 페이지 자체는 확대되지 않는다.
  await pinch(40, 100);
  expect(await scaleOf()).toBeGreaterThan(2);
  await expect(page.locator(".knowledge-map-canvas")).toHaveClass(/has-pinched/);
  // 오므리면 다시 축소된다.
  const zoomed = await scaleOf();
  await pinch(100, 50);
  expect(await scaleOf()).toBeLessThan(zoomed);
  // 두 손가락을 함께 끌면 확대 배율은 그대로 두고 지도만 옮긴다.
  const beforeScale = await scaleOf();
  const [beforeX] = await translateOf();
  await pinch(60, 60, 80);
  expect(await scaleOf()).toBeCloseTo(beforeScale, 2);
  const [afterX] = await translateOf();
  expect(afterX).toBeGreaterThan(beforeX + 40);
  expect(await page.evaluate(() => window.visualViewport?.scale ?? 1)).toBeCloseTo(1, 2);

  await page.getByRole("button", { name: "지도를 처음 크기로 맞춤" }).click();
  await expect(viewport).toHaveAttribute("transform", "translate(0.0 0.0) scale(1.000)");
});

test.describe("PC 마우스", () => {
  test.use({ isMobile: false, hasTouch: false, viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });

  test("PC Map은 마우스 휠로 커서 위치를 중심으로 확대·축소하고 끝에서는 페이지 스크롤을 돌려준다", async ({ page }) => {
    await page.goto("/graph");
    const svg = page.locator(".knowledge-map-svg");
    await svg.scrollIntoViewIfNeeded();
    const hint = page.locator(".knowledge-map-wheel-hint");
    await expect(hint).toBeVisible();
    await expect(page.locator(".knowledge-map-touch-hint")).toBeHidden();
    const box = await svg.boundingBox();
    if (!box) {
      throw new Error("Knowledge Map SVG가 보이지 않습니다.");
    }
    const viewport = page.locator(".knowledge-map-viewport");
    const scaleOf = async () =>
      Number(/scale\(([0-9.]+)\)/.exec((await viewport.getAttribute("transform")) ?? "")?.[1]);
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.4);
    const scrollBefore = await page.evaluate(() => window.scrollY);

    // 휠을 위로 굴리면 확대되고, 페이지는 스크롤되지 않는다.
    await page.mouse.wheel(0, -200);
    await expect.poll(scaleOf).toBeGreaterThan(1.2);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
    await expect(hint).toBeHidden();
    const zoomed = await scaleOf();
    await page.mouse.wheel(0, 100);
    await expect.poll(scaleOf).toBeLessThan(zoomed);

    // 가장 작게 줄이면 0.6배에서 멈춘다.
    for (let step = 0; step < 6; step += 1) {
      await page.mouse.wheel(0, 400);
    }
    await expect.poll(scaleOf).toBeCloseTo(0.6, 2);

    // 가장 크게 키운 뒤에는 휠이 지도에 갇히지 않고 다시 페이지를 스크롤한다.
    // 한계에 닿은 뒤의 휠은 바로 페이지로 넘어가므로, 3배에 닿는 순간 멈춘다.
    for (let step = 0; step < 8 && (await scaleOf()) < 2.999; step += 1) {
      await page.mouse.wheel(0, -400);
      await page.waitForTimeout(50);
    }
    await expect.poll(scaleOf).toBeCloseTo(3, 2);
    const scrollAtLimit = await page.evaluate(() => window.scrollY);
    expect(scrollAtLimit).toBeGreaterThan(0);
    await page.mouse.wheel(0, -300);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(scrollAtLimit);

    await page.getByRole("button", { name: "지도를 처음 크기로 맞춤" }).click();
    await expect(viewport).toHaveAttribute("transform", "translate(0.0 0.0) scale(1.000)");
  });
});

for (const { width, height, action } of [
  { width: 1280, height: 900, action: "click" },
  { width: 390, height: 844, action: "tap" },
] as const) {
  test.describe(`Map (${width}px, ${action})`, () => {
    test.use({ viewport: { width, height }, isMobile: action === "tap", hasTouch: action === "tap" });

    test("Map 뒤의 은하수는 장식으로만 깔리고 지도 조작을 가로막지 않는다", async ({ page }) => {
      await page.goto("/graph");
      const galaxy = page.locator(".knowledge-map-galaxy");
      await expect(galaxy).toHaveCount(1);
      await expect(galaxy).toHaveAttribute("aria-hidden", "true");
      await expect(galaxy).toHaveCSS("pointer-events", "none");

      // 선택 후에도 같은 기록을 확인하도록 보이는 원의 ID를 먼저 고정한다.
      const selected = page.locator(".knowledge-map-node.is-selected");
      await expect(selected).toHaveAttribute("aria-pressed", "true");
      const selectedId = await selected.getAttribute("data-node-id");
      const candidate = page.locator(
        '.knowledge-map-node:not(.is-hidden)[aria-pressed="false"]:has(circle.knowledge-map-node-core:visible)',
      ).first();
      const targetId = await candidate.getAttribute("data-node-id");
      const target = targetId && publicNotesById.get(targetId);
      if (!target || target.id === selectedId) {
        throw new Error("지도에서 선택을 바꿀 다른 기록이 없습니다.");
      }
      const node = page.locator(`.knowledge-map-node[data-node-id="${target.id}"]`);
      await expect(node).not.toHaveClass(/is-selected/);
      await expect(node).toHaveAttribute("aria-pressed", "false");
      // 제목까지 포함한 SVG 그룹 중앙은 원 밖일 수 있다.
      await node.locator("circle.knowledge-map-node-core")[action]();
      await expect(node).toHaveClass(/is-selected/);
      await expect(node).toHaveAttribute("aria-pressed", "true");
      await expect(selected).toHaveAttribute("data-node-id", target.id);
      await expect(page.locator(".knowledge-map-detail-title")).toHaveText(target.title);
    });
  });
}

test("모바일 Knowledge Map은 제목 목록을 4개씩 펼친다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/graph");

  // 좁은 화면에서도 지도는 보이고, 제목 전체를 읽는 목록이 그 아래에 그대로 있다.
  await expect(page.locator(".knowledge-map-canvas")).toBeVisible();
  const mapShape = await page.locator(".knowledge-map-svg").evaluate((svg) => {
    const bounds = svg.getBoundingClientRect();
    return { ratio: bounds.width / bounds.height, viewBox: svg.getAttribute("viewBox") };
  });
  expect(mapShape.viewBox).toBe("0 0 680 680");
  expect(mapShape.ratio).toBeCloseTo(1, 2);
  for (const name of ["지도 확대", "지도 축소", "지도를 처음 크기로 맞춤"]) {
    const bounds = await page.getByRole("button", { name }).boundingBox();
    expect(bounds?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(bounds?.width ?? 0).toBeGreaterThanOrEqual(44);
  }
  await expect(page.locator("#knowledge-map-index-list")).toBeVisible();
  await expect(page.locator("#knowledge-map-index-list .knowledge-map-index-button")).toHaveCount(publicGraph.nodes.length);
  await expect(page.locator(".knowledge-map-index li:not([hidden])")).toHaveCount(
    Math.min(4, publicGraph.nodes.length),
  );

  const moreButton = page.locator(".knowledge-map-index-more");
  if (publicGraph.nodes.length > 4) {
    const bounds = await moreButton.boundingBox();
    expect(bounds?.height ?? 0).toBeGreaterThanOrEqual(44);
    await moreButton.focus();
    await moreButton.press("Enter");
    await expect(page.locator(".knowledge-map-index li:not([hidden])")).toHaveCount(
      Math.min(8, publicGraph.nodes.length),
    );
  }

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});

test("그래프 연결이 있는 노트는 이어지는 기록에서 같은 모달로 이동한다", async ({ page }) => {
  test.skip(!connectedGraphFixture, "graph.json에 연결된 공개 노트가 없습니다.");
  if (!connectedGraphFixture) {
    return;
  }

  await page.goto(connectedGraphFixture.source.url);
  const dialog = page.getByRole("dialog");
  const relations = dialog.locator(".note-relations");
  await expect(relations.getByRole("heading", { name: /^이어지는 기록/ })).toBeVisible();
  await expect(relations.locator("button.note-relation-button")).toHaveCount(
    connectionsForNode(publicGraph, publicNotesById, connectedGraphFixture.source.id).length,
  );

  const relation = relations.locator(`[data-note-id="${connectedGraphFixture.targetNote.id}"]`);
  await expect(relation).toContainText(connectedGraphFixture.targetNote.title);
  await expect(relation).toContainText(
    relationLabel(
      connectedGraphFixture.connection.type,
      connectedGraphFixture.connection.direction,
    ),
  );
  await relation.click();

  await expect(page.getByRole("dialog")).toHaveCount(1);
  const targetHeading = dialog.getByRole("heading", {
    level: 2,
    name: connectedGraphFixture.targetNote.title,
  });
  await expect(targetHeading).toBeVisible();
  await expect(targetHeading).toBeFocused();
  expect(new URL(page.url()).searchParams.get("note")).toBe(connectedGraphFixture.targetNote.id);
  const modalWidth = await dialog.locator(".note-modal-scroll").evaluate((element) => ({
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth,
  }));
  expect(modalWidth.scrollWidth).toBeLessThanOrEqual(modalWidth.clientWidth);
});

test("그래프 연결이 없는 노트에는 이어지는 기록 섹션을 렌더링하지 않는다", async ({ page }) => {
  test.skip(!isolatedGraphFixture, "graph.json에 연결이 없는 공개 노트가 없습니다.");
  if (!isolatedGraphFixture) {
    return;
  }

  await page.goto(isolatedGraphFixture.url);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".note-relations")).toHaveCount(0);
  await expect(dialog.getByRole("heading", { name: "이어지는 기록" })).toHaveCount(0);
});

test("이전 Lab 주소의 검색 결과도 Garden 모달로 전문을 읽고 닫기 버튼으로 닫는다", async ({ page }) => {
  await page.goto("/lab");
  await page.getByRole("searchbox", { name: "기록과 프로젝트 검색" }).fill("automation");
  const opener = page.locator(".garden-record .note-open-button").first();
  await expect(opener).toBeVisible();
  await opener.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  expect(await dialog.locator(".note-modal-body p").count()).toBeGreaterThan(0);

  await dialog.getByRole("button", { name: "닫기" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("touch swipe와 trackpad wheel은 세 메뉴 순서로 이동하고 가치 공간은 제외한다", async ({ page }) => {
  for (const [from, to, startX, endX] of [
    ["os", "projects", 330, 180],
    ["projects", "garden", 330, 180],
    ["garden", "projects", 180, 330],
    ["projects", "os", 180, 330],
    ["graph", "projects", 180, 330],
  ] as const) {
    await page.goto(`/${from}`);
    await page.evaluate(({ startX, endX }) => {
      document.querySelector(".site-main")?.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          clientX: startX,
          clientY: 420,
          isPrimary: true,
          pointerId: 1,
          pointerType: "touch",
        }),
      );
      window.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          clientX: endX,
          clientY: 425,
          isPrimary: true,
          pointerId: 1,
          pointerType: "touch",
        }),
      );
    }, { startX, endX });
    await expect(page).toHaveURL(new RegExp(`/${to}$`));
  }

  await page.goto("/projects");
  await page.evaluate(() => {
    window.dispatchEvent(new WheelEvent("wheel", { cancelable: true, deltaX: 170, deltaY: 5 }));
  });
  await expect(page).toHaveURL(/\/garden$/);

  await page.goto("/love");
  await page.evaluate(() => {
    window.dispatchEvent(new WheelEvent("wheel", { cancelable: true, deltaX: 170, deltaY: 5 }));
  });
  await expect(page).toHaveURL(/\/love$/);
});

test("Projects 실험 원장은 로드맵의 최신 Phase까지 따라간다", async ({ page }) => {
  // 원장이 Phase 8B에서 멈춰 Projects와 다른 진도를 말한 적이 있다.
  // 최신 Phase가 원장에 없거나 상태가 어긋나면 실패해야 한다.
  //
  // 실험마다 Phase를 지정하지만 이 테스트는 마지막 Phase를 본다. 이 어긋남은
  // 의도한 것이다. 원장의 질문 문구는 Phase마다 고유해서 새 Phase에 자동으로 옮겨 붙일 수
  // 없다. 다음 Phase가 생기면 이 테스트가 실패하고, 사람이 새 문구를 쓰게 된다.
  // 코드를 "마지막 Phase"로 바꿔 이 실패를 없애지 말 것 — 그러면 새 Phase 제목에
  // 옛 질문이 조용히 붙는다.
  const latestPhase = phaseDefinitions[phaseDefinitions.length - 1];
  await page.goto("/lab#experiments");
  const rows = page.locator(".experiment-row");
  const latestRow = rows.filter({ hasText: `PHASE ${latestPhase.id}` });
  await expect(latestRow).toHaveCount(1);
  await expect(latestRow.locator(".experiment-status")).toHaveText(latestPhase.status);
  await expect(latestRow.locator("h3")).toHaveText(latestPhase.title);

  // 읽기 전용 지식 지도도 검증한 실험으로 기록되어야 한다.
  await expect(rows.filter({ hasText: "KNOWLEDGE MAP" })).toHaveCount(1);

  // 각 행은 질문과 결과를 함께 남긴다는 Lab의 서술 규칙을 지킨다.
  const count = await rows.count();
  for (let index = 0; index < count; index += 1) {
    await expect(rows.nth(index).locator(".experiment-question")).not.toBeEmpty();
    await expect(rows.nth(index).locator(".experiment-result")).not.toBeEmpty();
  }
});

test("Projects 첫 화면에서 프로젝트를 선택하고 최신 기록과 Garden 링크를 확인할 수 있다", async ({ page }) => {
  const path = new URL("../../content/public/projects.json", import.meta.url);
  const { projects } = JSON.parse(readFileSync(path, "utf8")) as { projects: PublicProject[] };
  const project = projects.find(({ id }) => id === "endoscopy-operations-system") ?? projects[0];
  test.skip(!project, "공개 프로젝트가 있을 때만 첫 화면을 검증한다.");
  const related = publicNotes.filter(({ id }) => project.related_records.includes(id));
  for (const viewport of [{ width: 390, height: 844 }, { width: 1226, height: 977 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/projects");
    const panel = page.locator(".project-panel");
    await expect(panel).toHaveAccessibleName(project.title);
    await expect(panel.getByRole("heading", { name: project.title })).toBeInViewport({ ratio: 1 });
    await expect(page.locator("#project-history")).toBeHidden();
    if (viewport.width === 390) {
      await expect(page.getByRole("combobox", { name: "프로젝트 선택" })).toHaveValue(project.id);
    } else {
      await expect(page.locator('.project-nav [aria-current="page"]')).toHaveText(project.title);
    }
    if (project.id === "endoscopy-operations-system") {
      await expect.poll(() => panel.locator("img").evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
    }
    await expect(panel.locator(".project-record")).toHaveCount(Math.min(2, related.length));
    for (const note of related.slice(0, 2)) {
      await expect(panel.getByRole("button", { name: note.title, exact: true })).toBeVisible();
    }
    if (related.length) {
      await expect(panel.getByRole("link", { name: `Garden에서 ${related.length}편 모두 보기` }))
        .toHaveAttribute("href", `/garden?project=${project.id}#public-notes`);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
  }
});

test("Projects 로드맵은 다섯 가지 상태의 뜻을 범례로 설명한다", async ({ page }) => {
  await page.goto("/projects");
  await page.getByRole("button", { name: "제작 과정", exact: true }).click();
  const legend = page.locator(".phase-legend");
  await expect(legend).toBeVisible();
  await expect(legend.locator(".legend-label")).toHaveText([
    "GROWING",
    "PASSED",
    "VALIDATED",
    "VERIFIED",
    "LIVE",
  ]);
  await expect(legend.locator(".phase-legend-item dd")).toHaveCount(5);
  // 검증 깊이 게이지는 단계마다 한 칸씩 더 차오른다.
  const filled = legend.locator(".phase-legend-item");
  for (const [index, expected] of [0, 1, 2, 3, 4].entries()) {
    await expect(filled.nth(index).locator(".depth-step.is-filled")).toHaveCount(expected);
  }
});

test("Phase 0–10 상세 데이터는 공개 증거와 필수 설명을 모두 가진다", () => {
  expect(phaseDefinitions.map(({ id }) => id)).toEqual([
    "0",
    "1",
    "2",
    "3",
    "4",
    "5",
    "6",
    "7",
    "8",
    "9",
    "10",
  ]);
  for (const phase of phaseDefinitions) {
    expect(phase.purpose.length).toBeGreaterThan(20);
    expect(phase.delivered.length).toBeGreaterThanOrEqual(2);
    expect(phase.boundaries.length).toBeGreaterThanOrEqual(2);
    expect(phase.evidence.length).toBeGreaterThanOrEqual(2);
    expect(
      phase.evidence.every(
        ({ href, label, sourceLabel, summary }) =>
          href.startsWith("https://") &&
          label.trim().length > 0 &&
          sourceLabel.trim().length > 0 &&
          summary.trim().length > 20,
      ),
    ).toBeTruthy();
    expect(phase.outcome.length).toBeGreaterThan(20);
  }
});

test("Projects Phase 카드는 하나의 공통 상세 dialog와 focus 복원을 사용한다", async ({
  page,
}) => {
  await page.goto("/projects");
  await page.getByRole("button", { name: "제작 과정", exact: true }).click();
  await expect(page.locator(".phase-item")).toHaveCount(phaseDefinitions.length);
  await expect(page.locator(".phase-detail-button")).toHaveCount(phaseDefinitions.length);
  await expect(page.locator('[data-phase-id="3"] h3')).toHaveText("Public Content CI Gate");
  await expect(page.locator('[data-phase-id="4"] h3')).toHaveText(
    "Approved Publishing Pipeline",
  );

  const trigger = page.getByRole("button", {
    name: "Phase 0 Architecture Charter 자세히 보기",
  });
  await trigger.click();
  await expect(page).toHaveURL(/\/projects\?phase=0#roadmap$/);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { level: 2 })).toHaveText("Architecture Charter");
  await expect(dialog.getByRole("heading", { name: "목적" })).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "구현" })).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "안전 경계" })).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "검증과 증거" })).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "결과" })).toBeVisible();
  const evidenceItems = dialog.locator(".phase-modal-evidence-item");
  await expect(evidenceItems).toHaveCount(2);
  await expect(evidenceItems.first().locator(".phase-modal-evidence-source")).toHaveText(
    "출처 · GitHub",
  );
  await expect(evidenceItems.first().locator(".phase-modal-evidence-summary")).toContainText(
    "restricted data의 외부 전송 금지",
  );
  const evidenceLink = evidenceItems.first().locator(".phase-modal-evidence-link");
  await expect(evidenceLink).toHaveText("GitHub 원문 보기 →");
  await expect(evidenceLink).not.toHaveAttribute("target", "_blank");
  await expect(evidenceLink).toHaveAttribute(
    "href",
    "https://github.com/corcoidum/ccdos/blob/main/docs/architecture/phase-0-completion-report.md",
  );
  await expect(page.locator(".evidence-links a").first()).toHaveAttribute("target", "_blank");

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/projects$/);
  await expect(trigger).toBeFocused();
});

test("Phase evidence 원문은 새 탭 없이 이동하고 뒤로가기로 dialog에 복귀한다", async ({
  page,
}) => {
  await page.route("https://github.com/**", async (route) => {
    await route.fulfill({
      contentType: "text/html",
      body: "<title>GitHub evidence fixture</title><main>Public evidence document</main>",
    });
  });
  await page.goto("/projects?phase=0#roadmap");

  const pageCount = page.context().pages().length;
  await page.getByRole("link", { name: /Phase 0 완료 보고서/ }).click();
  await expect(page).toHaveURL(
    "https://github.com/corcoidum/ccdos/blob/main/docs/architecture/phase-0-completion-report.md",
  );
  expect(page.context().pages()).toHaveLength(pageCount);

  await page.goBack();
  await expect(page).toHaveURL(/\/projects\?phase=0#roadmap$/);
  await expect(page.getByRole("dialog")).toContainText("Architecture Charter");
});

test("Phase deep link와 브라우저 뒤로가기는 dialog 상태를 URL과 동기화한다", async ({
  page,
}) => {
  await page.goto("/projects?phase=8#roadmap");
  await expect(page.getByRole("dialog")).toContainText("Grounded Answer Layer");
  await page.getByRole("button", { name: "닫기" }).click();
  await expect(page).toHaveURL(/\/projects#roadmap$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const trigger = page.getByRole("button", {
    name: "Phase 9 Living Values 자세히 보기",
  });
  await trigger.click();
  await expect(page).toHaveURL(/phase=9/);
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/\/projects#roadmap$/);

  await page.goto("/projects?phase=unknown#roadmap");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/\/projects#roadmap$/);
});

test("모바일 Phase 상세는 전체 화면에서 가로 overflow 없이 읽힌다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/projects?phase=9#roadmap");

  const dialog = page.locator(".phase-modal");
  await expect(dialog).toBeVisible();
  const geometry = await page.evaluate(() => {
    const modal = document.querySelector<HTMLElement>(".phase-modal");
    if (!modal) throw new Error("Phase modal is missing");
    const rect = modal.getBoundingClientRect();
    return {
      width: rect.width,
      height: rect.height,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
    };
  });
  expect(geometry.width).toBe(geometry.viewportWidth);
  expect(geometry.height).toBe(geometry.viewportHeight);
  expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.viewportWidth);
  await expect(dialog).toContainText("PASSED");
  await expect(dialog).toContainText("네 가치 모두 승인·발행 기록 3편 이상");
  await expect(dialog.locator(".phase-modal-evidence-summary").first()).toBeVisible();
  const evidenceLink = dialog.locator(".phase-modal-evidence-link").first();
  const linkBox = await evidenceLink.boundingBox();
  expect(linkBox?.height ?? 0).toBeGreaterThanOrEqual(44);
});

test("모든 route가 모바일 viewport에서 전역 수평 overflow를 만들지 않는다", async ({ page }) => {
  for (const route of [...testedRoutes, ...valueRoutes.map(({ path }) => path)]) {
    await page.goto(`/${route}`);
    const widths = await page.evaluate(() => ({
      client: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth,
    }));
    expect(widths.scroll).toBeLessThanOrEqual(widths.client);
  }
});

test("상단 영역과 본문은 모든 대표 viewport에서 같은 fluid shell을 사용한다", async ({ page }) => {
  const routes = [...testedRoutes, ...valueRoutes.map(({ path }) => path)];
  const viewports = [
    { width: 1536, height: 1024 },
    { width: 1024, height: 900 },
    { width: 390, height: 844 },
  ];

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    for (const route of routes) {
      await page.goto(`/${route}`);
      const geometry = await page.evaluate(() => {
        const rectOf = (selector: string) => {
          const rect = document.querySelector<HTMLElement>(selector)?.getBoundingClientRect();
          if (!rect) {
            throw new Error(`${selector} is missing`);
          }
          return { left: rect.left, right: rect.right, width: rect.width };
        };
        return {
          header: rectOf(".header-inner"),
          hero: rectOf(".hero-inner, .garden-layout, .projects-layout, .knowledge-map-section"),
          content: rectOf(".content-section"),
          viewportWidth: document.documentElement.clientWidth,
          scrollWidth: document.documentElement.scrollWidth,
        };
      });

      for (const frame of [geometry.header, geometry.content]) {
        expect(Math.abs(frame.left - geometry.hero.left)).toBeLessThanOrEqual(1);
        expect(Math.abs(frame.right - geometry.hero.right)).toBeLessThanOrEqual(1);
        expect(Math.abs(frame.width - geometry.hero.width)).toBeLessThanOrEqual(1);
      }
      expect(geometry.hero.width).toBeLessThan(geometry.viewportWidth);
      expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.viewportWidth);
    }
  }
});

test("움직임 줄이기 설정에서도 hero 무대는 제자리에 그려진다", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const path of ["/os", "/mercy"]) {
    await page.goto(path);
    const stage = page.locator(".hero-stage");
    await expect(stage).toBeVisible();
    const before = await stage.boundingBox();
    await stage.hover();
    await stage.click();
    const after = await stage.boundingBox();
    expect(after).toEqual(before);
    await expect(page.locator(".hero-stage canvas")).toHaveCount(
      await page.locator(".hero-stage.is-live").count(),
    );
  }
});

test("OS desktop hero는 메시지와 궤도 장식을 균형 잡힌 두 열로 보여 준다", async ({ page }) => {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1280, height: 800 },
    { width: 1120, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/os");
    const geometry = await page.evaluate(() => {
      const bounds = (selector: string) => {
        const element = document.querySelector<HTMLElement>(selector);
        if (!element) {
          throw new Error(`${selector} is missing`);
        }
        const rect = element.getBoundingClientRect();
        return { top: rect.top, left: rect.left, width: rect.width, height: rect.height };
      };
      return {
        hero: bounds(".hero--os .hero-inner"),
        copy: bounds(".hero--os .hero-copy"),
        visual: bounds(".hero--os .hero-visual"),
        frame: bounds(".hero--os .hero-frame"),
        stage: bounds(".hero--os .hero-stage"),
        images: document.querySelectorAll(".hero--os .hero-visual img").length,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      };
    });

    expect(Math.abs(geometry.copy.left - geometry.hero.left)).toBeLessThanOrEqual(1);
    const columnGap = geometry.visual.left - (geometry.copy.left + geometry.copy.width);
    expect(columnGap).toBeGreaterThanOrEqual(30);
    expect(columnGap).toBeLessThanOrEqual(73);
    expect(geometry.visual.width).toBeGreaterThan(geometry.hero.width * 0.48);
    expect(geometry.visual.width).toBeLessThan(geometry.hero.width * 0.56);
    expect(
      Math.abs(geometry.copy.width + columnGap + geometry.visual.width - geometry.hero.width),
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(
        geometry.visual.top +
          geometry.visual.height / 2 -
          (geometry.hero.top + geometry.hero.height / 2),
      ),
    ).toBeLessThanOrEqual(1);
    expect(geometry.frame.width / geometry.frame.height).toBeCloseTo(2, 2);
    for (const edge of ["top", "left", "width", "height"] as const) {
      expect(Math.abs(geometry.stage[edge] - geometry.frame[edge])).toBeLessThanOrEqual(1);
    }
    expect(geometry.images).toBe(1);
    expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.clientWidth);
  }
});

test("OS 궤도 장식은 네 가치를 담고 3D 없이도 정적 궤도로 읽힌다", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
      apply(target, canvas, args) {
        return args[0].startsWith("webgl") ? null : Reflect.apply(target, canvas, args);
      },
    });
  });
  await page.goto("/os");
  const stage = page.locator(".hero--os .hero-stage");
  await expect(stage).toHaveAttribute("role", "img");
  await expect(stage).toHaveAttribute("aria-label", /H\.OPE.*T\.RUST.*M\.ERCY.*L\.OVE/);
  const poster = stage.locator("img.hero-stage-poster");
  await expect(poster).toHaveCSS("opacity", "1");
  await expect.poll(() => poster.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(stage.locator("canvas")).toHaveCount(0);
  await expect(stage.locator(".orbit-label")).toHaveText([
    "H.OPE성장",
    "T.RUST명확한 사고",
    "M.ERCY위로",
    "L.OVE일상",
  ]);
});

test("홈에서 Garden으로 이동하면 3D 무대를 정리하고 돌아오면 다시 그린다", async ({ page }) => {
  await page.goto("/os");
  await page.locator(".site-nav").getByRole("link", { name: "Garden" }).click();
  await expect(page.locator(".hero-stage")).toHaveCount(0);
  await expect(page.locator(".garden-art")).toBeVisible();
  await page.locator(".site-nav").getByRole("link", { name: "OS" }).click();
  await expect(page.locator(".hero-stage")).toHaveCount(1);
  await expect(page.locator(".hero-stage")).toHaveAttribute("data-scene", "orbit");
  await expect(page.locator(".hero-stage canvas")).toHaveCount(
    await page.locator(".hero-stage.is-live").count(),
  );
});

test("모바일 OS 궤도 장식은 2:1 무대를 지키고 화면을 넘치지 않는다", async ({ page }) => {
  for (const viewport of [
    { width: 430, height: 900 },
    { width: 390, height: 844 },
    { width: 360, height: 800 },
    { width: 320, height: 720 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/os");
    const geometry = await page.evaluate(() => {
      const stage = document.querySelector<HTMLElement>(".hero--os .hero-stage")!;
      const rect = stage.getBoundingClientRect();
      return {
        left: rect.left,
        right: rect.right,
        width: rect.width,
        height: rect.height,
        touchAction: getComputedStyle(stage).touchAction,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      };
    });

    expect(geometry.width / geometry.height).toBeCloseTo(2, 2);
    expect(geometry.left).toBeGreaterThanOrEqual(0);
    expect(geometry.right).toBeLessThanOrEqual(viewport.width);
    // 장식 위에서도 세로 스크롤은 막지 않는다.
    expect(geometry.touchAction).toBe("pan-y");
    expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.clientWidth);
  }
});

test("근거 답변 API는 Secret이 없을 때 retrieval-only로 폴백한다", async ({ request }) => {
  test.skip(hasLocalOpenAIKey, "로컬 .dev.vars에 OPENAI_API_KEY가 있어 not_configured 계약을 검증할 수 없다");
  const response = await request.post("/api/answer", { data: { query: "automation" } });
  expect(response.ok()).toBeTruthy();
  const payload = await response.json();
  expect(payload.mode).toBe("retrieval");
  expect(payload.reason).toBe("not_configured");
  expect(payload.sources.length).toBeGreaterThan(0);
});

test("Garden 검색어 변경과 화면 이동은 대기 중인 답변을 취소하고 최신 결과만 남긴다", async ({ page }) => {
  await page.goto("/lab");
  const input = page.getByRole("searchbox", { name: "기록과 프로젝트 검색" });
  await page.locator(".garden-answer summary").click();
  const generate = page.locator(".answer-generate");
  const panel = page.locator(".wiki-answer-panel");
  // 전송 취소와 응답 도착이 엇갈릴 때를 재현한다. 취소된 요청도 늦게 완료시킬 수 있게 한다.
  await page.evaluate(() => {
    const originalFetch = window.fetch;
    window.fetch = (url, options) => {
      if (url !== "/api/answer") return originalFetch(url, options);
      const { query } = JSON.parse(String(options?.body));
      options?.signal?.addEventListener("abort", () => {
        document.body.dataset.cancelled = query;
      });
      return new Promise<Response>((resolve) => {
        window.addEventListener(`reply-${query}`, () => {
          resolve(Response.json({ mode: "generated", answer: query, sources: [] }));
        }, { once: true });
      });
    };
  });
  await input.fill("automation");
  await generate.click();
  await expect(generate).toBeDisabled();
  await input.fill("자동화");
  await expect(page.locator("body")).toHaveAttribute("data-cancelled", "automation");
  await expect(generate).toBeEnabled();
  await generate.click();
  await page.evaluate(() => window.dispatchEvent(new Event("reply-automation")));
  await expect(panel).toBeEmpty();
  await expect(generate).toBeDisabled();
  await page.evaluate(() => window.dispatchEvent(new Event("reply-자동화")));
  await expect(panel.locator(".wiki-answer-copy")).toHaveText("자동화");
  await expect(generate).toBeEnabled();
  await generate.click();
  await page.getByRole("navigation", { name: "주요 메뉴" }).getByText("Projects").click();
  await expect(page.locator("body")).toHaveAttribute("data-cancelled", "자동화");
});

test("Garden의 AI 답변 버튼도 안전 폴백 상태를 사용자에게 보여 준다", async ({ page }) => {
  test.skip(hasLocalOpenAIKey, "로컬 .dev.vars에 OPENAI_API_KEY가 있어 실제 provider 호출을 피하기 위해 건너뛴다");
  await page.goto("/lab");
  await page.getByRole("searchbox", { name: "기록과 프로젝트 검색" }).fill("automation");
  await page.locator(".garden-answer summary").click();
  await page.getByRole("button", { name: "AI 답변 생성" }).click();
  await expect(page.getByRole("heading", { name: "생성하지 않고 근거만 표시합니다" })).toBeVisible();
  await expect(page.locator(".wiki-answer-sources li")).not.toHaveCount(0);
});

test("정의되지 않은 /api 경로는 SPA HTML 대신 JSON 404를 돌려준다", async ({ request }) => {
  const response = await request.get("/api/unknown");
  expect(response.status()).toBe(404);
  expect(response.headers()["content-type"]).toContain("application/json");
});

test("근거가 없는 질문은 provider 호출 없이 거부한다", async ({ request }) => {
  const response = await request.post("/api/answer", { data: { query: "존재하지않는완전무관검색어" } });
  expect(response.ok()).toBeTruthy();
  const payload = await response.json();
  expect(payload.mode).toBe("retrieval");
  expect(payload.reason).toBe("no_sources");
  expect(payload.sources).toEqual([]);
});

test("생성 정책은 허용된 source ID 인용과 안전한 일일 상한만 통과시킨다", () => {
  const sources = [{ id: "approved-source" }];
  expect(hasValidCitations("근거가 있는 답변입니다. [approved-source]", sources)).toBeTruthy();
  expect(hasValidCitations("인용이 없는 답변입니다.", sources)).toBeFalsy();
  expect(hasValidCitations("허용되지 않은 인용입니다. [private-source]", sources)).toBeFalsy();
  expect(hasValidCitations("허용 인용과 위조 인용이 섞였습니다. [approved-source] [가짜출처]", sources)).toBeFalsy();
  expect(hasValidCitations("빈 인용도 위조로 봅니다. [approved-source] []", sources)).toBeFalsy();
  expect(boundedDailyLimit("250")).toBe(250);
  expect(boundedDailyLimit("0")).toBe(200);
  expect(boundedDailyLimit("not-a-number")).toBe(200);
});

test("provider 실패는 질문·키 없이 진단 가능한 유형으로만 요약된다", () => {
  expect(providerFailureLabel(new ProviderError("http", 404))).toBe("http_404");
  expect(providerFailureLabel(new ProviderError("http", 401))).toBe("http_401");
  expect(providerFailureLabel(new ProviderError("network"))).toBe("network");

  const timeout = new Error("The operation timed out");
  timeout.name = "TimeoutError";
  expect(providerFailureLabel(timeout)).toBe("timeout");

  const aborted = new Error("aborted");
  aborted.name = "AbortError";
  expect(providerFailureLabel(aborted)).toBe("timeout");

  // 예상 못 한 오류의 메시지가 그대로 새어 나가지 않아야 한다.
  expect(providerFailureLabel(new Error("sk-secret-key-leaked"))).toBe("unknown");
  expect(providerFailureLabel("문자열 오류")).toBe("unknown");
});

test("일시적 provider 실패만 재시도하고 429·본문 오류는 즉시 폴백한다", () => {
  // egress 위치에 따라 오는 403과 provider 과부하는 다시 시도할 가치가 있다.
  expect(isRetryableProviderFailure(new ProviderError("http", 403))).toBeTruthy();
  expect(isRetryableProviderFailure(new ProviderError("http", 503))).toBeTruthy();
  expect(isRetryableProviderFailure(new ProviderError("network"))).toBeTruthy();

  // 재시도가 상황을 악화시키거나 결과가 같은 실패는 즉시 폴백한다.
  expect(isRetryableProviderFailure(new ProviderError("http", 429))).toBeFalsy();
  expect(isRetryableProviderFailure(new ProviderError("http", 401))).toBeFalsy();
  expect(isRetryableProviderFailure(new ProviderError("http", 400))).toBeFalsy();
  expect(isRetryableProviderFailure(new Error("unexpected"))).toBeFalsy();
});

test("실제 fetch network·timeout 예외를 재시도 가능한 ProviderError로 분류한다", async () => {
  const retryOptions = {
    attempts: 3,
    attemptTimeoutMs: 200,
    deadlineMs: 1_000,
    retryDelayMs: 0,
  };
  let networkAttempts = 0;
  const networkResult = await withProviderRetry(async () => {
    networkAttempts += 1;
    if (networkAttempts === 1) {
      throw new TypeError("fetch failed");
    }
    return "network recovered";
  }, retryOptions);
  expect(networkResult).toBe("network recovered");
  expect(networkAttempts).toBe(2);

  let timeoutAttempts = 0;
  const timeoutResult = await withProviderRetry(async () => {
    timeoutAttempts += 1;
    if (timeoutAttempts === 1) {
      throw new DOMException("timed out", "TimeoutError");
    }
    return "timeout recovered";
  }, retryOptions);
  expect(timeoutResult).toBe("timeout recovered");
  expect(timeoutAttempts).toBe(2);
});

test("provider retry 전체 시도는 하나의 deadline을 넘지 않는다", async () => {
  const startedAt = Date.now();
  const result = withProviderRetry(
    (signal) =>
      new Promise<string>((_resolve, reject) => {
        const rejectOnAbort = () => reject(signal.reason);
        if (signal.aborted) {
          rejectOnAbort();
        } else {
          signal.addEventListener("abort", rejectOnAbort, { once: true });
        }
      }),
    {
      attempts: 3,
      attemptTimeoutMs: 1_000,
      deadlineMs: 40,
      retryDelayMs: 0,
    },
  );

  await expect(result).rejects.toMatchObject({ kind: "timeout" });
  expect(Date.now() - startedAt).toBeLessThan(500);
});

test("OpenAI Responses API의 message output만 안전하게 추출한다", () => {
  expect(
    extractOpenAIText({
      output: [
        { type: "reasoning", content: [] },
        {
          type: "message",
          content: [
            { type: "output_text", text: " 승인된 근거입니다. [approved-source] " },
            { type: "refusal" },
          ],
        },
      ],
    }),
  ).toBe("승인된 근거입니다. [approved-source]");
  expect(extractOpenAIText({ output: [{ type: "message", content: [{ type: "refusal" }] }] })).toBe("");
});

test("용어 표시는 조사를 구간 밖에 남기고 alias까지만 덮는다", () => {
  const terms = new Map([["t-fallback", syntheticTerm("t-fallback", ["폴백"])]]);
  const mentions = [{ note: "r", term: "t-fallback", alias: "폴백", context: "[폴백]이" }];
  const segments = glossarySegments("폴백이 정상인지 확인했다.", mentions, terms, new Set());

  expect(segments.map((segment) => segment.text)).toEqual(["폴백", "이 정상인지 확인했다."]);
  expect(segments.filter(isTermSegment)).toHaveLength(1);
});

test("한 기록 안에서 같은 용어는 한 번만 표시한다", () => {
  const terms = new Map([["t-fallback", syntheticTerm("t-fallback", ["폴백"])]]);
  const mentions = [{ note: "r", term: "t-fallback", alias: "폴백", context: "[폴백]" }];
  const consumed = new Set<string>();

  const first = glossarySegments("폴백을 만들었다.", mentions, terms, consumed);
  const second = glossarySegments("폴백은 눈을 가린다.", mentions, terms, consumed);

  expect(first.filter(isTermSegment)).toHaveLength(1);
  expect(second.filter(isTermSegment)).toHaveLength(0);
  expect(second.map((segment) => segment.text)).toEqual(["폴백은 눈을 가린다."]);
});

test("긴 용어가 먼저 구간을 차지하고 짧은 용어는 겹치지 않는 다음 등장을 쓴다", () => {
  const terms = new Map([
    ["t-build", syntheticTerm("t-build", ["결정론적 빌드"])],
    ["t-short", syntheticTerm("t-short", ["빌드"])],
  ]);
  const mentions = [
    { note: "r", term: "t-build", alias: "결정론적 빌드", context: "[결정론적 빌드]" },
    { note: "r", term: "t-short", alias: "빌드", context: "[빌드]" },
  ];
  const segments = glossarySegments("결정론적 빌드는 재현된다. 빌드 로그를 본다.", mentions, terms, new Set());
  const highlighted = segments.filter(isTermSegment);

  expect(highlighted.map((segment) => segment.text)).toEqual(["결정론적 빌드", "빌드"]);
  expect(highlighted[0].term.id).toBe("t-build");
  expect(highlighted[1].term.id).toBe("t-short");
});

test("본문에 없는 용어는 문단을 통째로 그대로 남긴다", () => {
  const terms = new Map([["t-fallback", syntheticTerm("t-fallback", ["폴백"])]]);
  const mentions = [{ note: "r", term: "t-fallback", alias: "폴백", context: "[폴백]" }];
  const segments = glossarySegments("관련 없는 문장이다.", mentions, terms, new Set());

  expect(segments).toEqual([{ text: "관련 없는 문장이다." }]);
  expect(segments.filter(isTermSegment)).toHaveLength(0);
});

test("mention은 기록별로 묶여 해당 기록에만 적용된다", () => {
  const grouped = termsByNote({
    version: 1,
    terms: [],
    mentions: [
      { note: "r-one", term: "t-a", alias: "가나", context: "[가나]" },
      { note: "r-two", term: "t-a", alias: "가나", context: "[가나]" },
      { note: "r-one", term: "t-b", alias: "다라", context: "[다라]" },
    ],
  });

  expect(grouped.get("r-one")?.map((mention) => mention.term)).toEqual(["t-a", "t-b"]);
  expect(grouped.get("r-two")?.map((mention) => mention.term)).toEqual(["t-a"]);
  expect(grouped.get("r-three")).toBeUndefined();
});

test("Garden 본문의 용어는 hover와 keyboard focus 양쪽에서 설명을 연다", async ({ page }) => {
  test.skip(!firstGlossaryMention, "승인된 용어가 아직 없다");
  await page.goto(`/garden?note=${firstGlossaryMention.note}`);
  const term = page.locator(".glossary-term").first();
  const popup = page.locator(".glossary-popup").first();

  await expect(term).toHaveAttribute("aria-expanded", "false");
  await expect(popup).toBeHidden();

  await term.hover();
  await expect(popup).toBeVisible();
  await expect(term).toHaveAttribute("aria-expanded", "true");

  await page.mouse.move(0, 0);
  await expect(popup).toBeHidden();

  await term.focus();
  await expect(popup).toBeVisible();
});

test("용어 설명은 저절로 사라지지 않고 Esc는 설명만 닫는다", async ({ page }) => {
  test.skip(!firstGlossaryMention, "승인된 용어가 아직 없다");
  await page.goto(`/garden?note=${firstGlossaryMention.note}`);
  const term = page.locator(".glossary-term").first();
  const popup = page.locator(".glossary-popup").first();

  await term.focus();
  await expect(popup).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(popup).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(popup).toBeHidden();
  await expect(page.getByRole("dialog")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("포인터만 얹혀 열린 설명은 Esc 한 번에 기록과 함께 닫힌다", async ({ page }) => {
  test.skip(!firstGlossaryMention, "승인된 용어가 아직 없다");
  await page.goto(`/garden?note=${firstGlossaryMention.note}`);
  const term = page.locator(".glossary-term").first();
  const popup = page.locator(".glossary-popup").first();

  // 기록을 읽던 중 커서가 용어 위에 놓인 상태. focus는 용어에 없다.
  await term.hover();
  await expect(popup).toBeVisible();
  await page.locator(".note-modal-close").focus();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("포인터 없이 탭만으로 설명을 열고 상세 기록까지 들어간다", async ({ page }) => {
  test.skip(!firstGlossaryMention, "승인된 용어가 아직 없다");
  await page.goto(`/garden?note=${firstGlossaryMention.note}`);
  const term = page.locator(".glossary-term").first();

  await term.click();
  const more = page.locator(".glossary-popup-more").first();
  await expect(more).toBeVisible();
  await more.click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { level: 2 })).toContainText(
    publicGlossary.terms.find((term) => term.id === firstGlossaryMention.term)?.title ?? "",
  );
  expect(new URL(page.url()).searchParams.get("note")).toBe(firstGlossaryMention.term);
});

test("용어 기록은 Garden 목록과 지식 지도에 섞이지 않는다", async ({ page }) => {
  await page.goto("/garden");
  const listedIds = await page
    .locator("#public-note-list [data-note-id]")
    .evaluateAll((elements) => elements.map((element) => element.getAttribute("data-note-id")));

  for (const term of publicGlossary.terms) {
    expect(listedIds).not.toContain(term.id);
    expect(graphArtifact.nodes.map((node) => node.id)).not.toContain(term.id);
  }
});

test("용어 상세에서 닫기를 누르면 읽던 기록으로 돌아온다", async ({ page }) => {
  test.skip(!firstGlossaryMention, "승인된 용어가 아직 없다");
  const origin = firstGlossaryMention.note;
  await page.goto(`/garden?note=${origin}`);
  await expect(page.getByRole("dialog")).toBeVisible();

  await page.locator(".glossary-term").first().click();
  await page.locator(".glossary-popup-more").first().click();
  expect(new URL(page.url()).searchParams.get("note")).toBe(firstGlossaryMention.term);

  // 용어 상세에서는 닫기 버튼이 되돌아가기가 된다.
  const closeButton = page.locator(".note-modal-close");
  await expect(closeButton).toHaveAttribute("aria-label", "읽던 기록으로 돌아가기");
  await closeButton.click();

  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`note=${origin}`));
  await expect(page.locator(".note-modal-title")).toHaveText(
    publicNotes.find((note) => note.id === origin)?.title ?? "",
  );
  await expect(closeButton).toHaveAttribute("aria-label", "닫기");

  // 읽던 기록으로 돌아온 뒤 한 번 더 누르면 그때 모달이 닫힌다.
  await closeButton.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("용어 상세에서 브라우저 뒤로가기도 읽던 기록으로 돌아온다", async ({ page }) => {
  test.skip(!firstGlossaryMention, "승인된 용어가 아직 없다");
  const origin = firstGlossaryMention.note;
  await page.goto(`/garden?note=${origin}`);
  await page.locator(".glossary-term").first().click();
  await page.locator(".glossary-popup-more").first().click();
  expect(new URL(page.url()).searchParams.get("note")).toBe(firstGlossaryMention.term);

  await page.goBack();

  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`note=${origin}`));
});

test("용어 상세에서 Esc도 읽던 기록으로 돌아온다", async ({ page }) => {
  test.skip(!firstGlossaryMention, "승인된 용어가 아직 없다");
  const origin = firstGlossaryMention.note;
  await page.goto(`/garden?note=${origin}`);
  await page.locator(".glossary-term").first().click();
  await page.locator(".glossary-popup-more").first().click();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`note=${origin}`));

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

// 기본 project는 Pixel 7(touch)이라 CSS :hover가 적용되지 않고, 기록 카드의 2열 grid도
// 680px 초과에서만 생긴다. 테두리 회귀는 포인터에서만 재현되므로 desktop 조건을 따로 준다.
test.describe("데스크톱 포인터", () => {
  test.use({
    viewport: { width: 1280, height: 900 },
    isMobile: false,
    hasTouch: false,
    reducedMotion: "reduce",
  });

  const borderSides = [
    "borderTopColor",
    "borderRightColor",
    "borderBottomColor",
    "borderLeftColor",
  ] as const;

  // 기준색은 팔레트에서 직접 뽑는다. 다른 카드에서 읽으면 transition 도중 값을 집을 수 있다.
  const goldOnAllSides = (page: import("@playwright/test").Page) =>
    page.evaluate(() => {
      const probe = document.createElement("span");
      probe.style.color = getComputedStyle(document.documentElement)
        .getPropertyValue("--gold-soft")
        .trim();
      document.body.append(probe);
      const resolved = getComputedStyle(probe).color;
      probe.remove();
      return [resolved, resolved, resolved, resolved].join("|");
    });

  const expectHoverBorder = async (
    page: import("@playwright/test").Page,
    cards: import("@playwright/test").Locator,
    label: string,
  ) => {
    const allGold = await goldOnAllSides(page);
    const sidesOf = (index: number) =>
      cards.nth(index).evaluate((element, keys) => {
        const style = getComputedStyle(element);
        return keys.map((key) => style[key as keyof CSSStyleDeclaration] as string).join("|");
      }, borderSides);

    // 홀수·짝수 자리를 모두 확인한다. 예전에는 짝수 자리 카드의 왼쪽 변만 어둡게 남았다.
    for (const index of [0, 1]) {
      const card = cards.nth(index);
      await card.scrollIntoViewIfNeeded();
      expect(new Set((await sidesOf(index)).split("|")).size, `${label} ${index} 기본 테두리`).toBe(1);

      await card.hover();
      await expect
        .poll(() => sidesOf(index), { message: `${label} ${index}의 hover 테두리는 네 변 모두 금색` })
        .toBe(allGold);
      await expect(card, `${label} ${index}에 hover glow가 있어야 한다`).not.toHaveCSS(
        "box-shadow",
        "none",
      );
    }
  };

  test("기록 카드 hover 테두리는 열 위치와 무관하게 네 변이 모두 금색이 된다", async ({ page }) => {
    await page.goto("/trust");
    const cards = page.locator("#value-note-list-trust .note-entry");
    expect(await cards.count()).toBeGreaterThan(1);
    const columns = await cards.first().evaluate((element) =>
      getComputedStyle(element.parentElement as HTMLElement).gridTemplateColumns.split(" ").length,
    );
    expect(columns, "이 회귀는 2열 배치에서만 재현된다").toBe(2);
    await expectHoverBorder(page, cards, "기록 카드");
  });

  test("Phase 카드 hover 테두리는 순서와 무관하게 네 변이 모두 금색이 된다", async ({ page }) => {
    await page.goto("/projects");
    await page.getByRole("button", { name: "제작 과정", exact: true }).click();
    const phases = page.locator(".phase-timeline .phase-item");
    // Phase 0이 nth-child(1)이므로 Phase 1·3·5·7·9가 짝수 자리였다.
    expect(await phases.count()).toBeGreaterThan(1);
    await expectHoverBorder(page, phases, "Phase 카드");
  });
});

test("Garden 프로젝트와 태그로 좁힌 목록이 연결 지도와 답변 근거에도 적용된다", async ({ page }) => {
  test.skip(hasLocalOpenAIKey, "실제 provider 호출을 피한다");
  const project = "endoscopy-operations-system";
  const query = "내시경";
  let requests = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/answer") requests++;
  });
  await page.goto("/garden");
  const input = page.getByRole("searchbox", { name: "기록과 프로젝트 검색" });
  await input.fill(query);
  const select = page.getByRole("combobox", { name: "프로젝트별로 보기" });
  await select.selectOption(project);
  await expect(page).toHaveURL(`/garden?project=${project}#public-notes`);
  await expect(input).toHaveValue(query);
  await page.locator(".archive-tag-trigger").click();
  await page.locator('.archive-tag-option[data-tag="hope"]').click();
  const records = page.locator(".garden-record .note-open-button");
  const listIds = () => records.evaluateAll((buttons) => buttons.map((button) => button.dataset.noteId));
  const ids = await listIds();
  expect(ids.length).toBeGreaterThan(0);
  await expect(page.locator(".archive-toggle")).toBeHidden();
  await page.locator(".garden-views a").click();
  await expect(page).toHaveURL(`/garden?project=${project}&view=map`);
  await expect(page.locator(".garden-scope")).toContainText("#hope");
  await expect(page.locator(".garden-scope")).toContainText(query);
  const nodes = page.locator(".knowledge-map-node:not(.is-hidden)");
  await expect(nodes).toHaveCount(ids.length);
  expect(await nodes.evaluateAll((items) => items.map((item) => item.getAttribute("data-node-id")).sort())).toEqual([...ids].sort());
  await page.getByRole("link", { name: "목록", exact: true }).click();
  await expect(input).toHaveValue(query);
  await expect(select).toHaveValue(project);
  await expect(page.locator(".archive-tag-trigger")).toHaveText("#hope");
  expect(await listIds()).toEqual(ids);
  await page.locator(".garden-answer summary").click();
  expect(requests).toBe(0);
  const response = page.waitForResponse("**/api/answer");
  await page.locator(".answer-generate").click();
  const answer = await response;
  expect(answer.request().postDataJSON()).toEqual({ query, project, tag: "hope" });
  const { sources } = await answer.json();
  expect(sources.map(({ id }: { id: string }) => id)).toEqual(ids.slice(0, 3));
  await expect(page.locator(".wiki-answer-sources button")).toHaveCount(sources.length);
  await page.getByRole("link", { name: "프로젝트 필터 해제" }).click();
  await expect(select).toHaveValue("");
  await expect(input).toHaveValue(query);
  await expect(page.locator(".wiki-answer-panel")).toBeEmpty();
  expect(requests).toBe(1);
});

test("Garden 답변 API는 잘못된 필터를 전체 기록 검색으로 바꾸지 않는다", async ({ request }) => {
  for (const filter of [{ project: "missing-project" }, { tag: [] }, { tag: " " }]) {
    const response = await request.post("/api/answer", { data: { query: "automation", ...filter } });
    expect(response.status()).toBe(400);
  }
  const none = await request.post("/api/answer", { data: { query: "automation", tag: "missing-tag" } });
  expect(await none.json()).toMatchObject({ mode: "retrieval", reason: "no_sources", sources: [] });
});
