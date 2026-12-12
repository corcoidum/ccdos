import content from "../../content/public/index.json";
import glossaryArtifact from "../../content/public/glossary.json";
import graph from "../../content/public/graph.json";
import projectsArtifact from "../../content/public/projects.json";
import {
  glossarySegments,
  isTermSegment,
  termsByNote,
  type GlossaryMention,
  type GlossaryTerm,
  type PublicGlossary,
} from "./glossary";
import {
  connectionsForNode,
  createKnowledgeMap,
  relationLabel,
  type PublicGraph,
  type PublicGraphNode,
} from "./graph-view";
import {
  phaseDefinitions,
  phaseDefinitionsById,
  type PhaseDefinition,
  type PhaseEvidence,
} from "./phase-details";
import {
  publicRecordNumbers,
  type PublicContent,
  type PublicNote,
  searchPublicNotes,
  tokenize,
} from "./search";
import "./style.css";

type PrimaryRoute = "/os" | "/garden" | "/lab" | "/projects" | "/graph";
type ValueRoute = "/hope" | "/trust" | "/mercy" | "/love";
type Route = PrimaryRoute | ValueRoute;
type ValueTag = "hope" | "trust" | "mercy" | "love";

type PublicProject = {
  id: string;
  title: string;
  project_status: "seed" | "growing" | "paused" | "shipped";
  updated: string;
  problem?: string;
  boundary?: string;
  next_step?: string;
  related_records: string[];
};

type HeroAction = {
  label: string;
  href: string;
  style: "primary" | "secondary";
};

type HeroScene = "orbit" | "garden" | "lab" | "projects" | "graph" | ValueTag;

type HeroConfig = {
  routeName: string;
  kicker: string;
  title: string;
  description: string;
  // hero 오른쪽의 마우스 반응형 3D 장식과, 그것을 글로 설명하는 대체 텍스트.
  scene: HeroScene;
  imageAlt: string;
  actions: HeroAction[];
  note: string;
  showCredo?: boolean;
};

type RouteDefinition = {
  path: Route;
  label: string;
  title: string;
};

type ValueSpaceConfig = {
  path: ValueRoute;
  tag: ValueTag;
  name: string;
  meaning: string;
  description: string;
  imageAlt: string;
};

type AnswerApiResponse = {
  mode: "generated" | "retrieval";
  reason?: string;
  answer: string;
  sources: Array<{ id: string; title: string }>;
  model?: string;
};

type RenderOptions = {
  announce?: boolean;
  restoreHistory?: boolean;
};

type NoteModalCloseOptions = {
  restoreFocus?: boolean;
  syncHistory?: boolean;
};

type NoteModalHistoryMode = "push" | "replace" | "none";

type PhaseModalCloseOptions = {
  restoreFocus?: boolean;
  syncHistory?: boolean;
};

type PhaseModalHistoryMode = "push" | "none";

type NavigationDirection = "backward" | "forward" | "none";

type ViewTransition = {
  finished: Promise<void>;
};

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => ViewTransition;
};

const publicContent = content as PublicContent;
const publicGraph = graph as PublicGraph;
const publicGraphNodesById = new Map(publicGraph.nodes.map((node) => [node.id, node]));
const publicProjects = projectsArtifact as { generated: string | null; projects: PublicProject[] };
const projectsById = new Map(publicProjects.projects.map((project) => [project.id, project]));
const publicNotesById = new Map(publicContent.notes.map((note) => [note.id, note]));
const publicGlossary = glossaryArtifact as PublicGlossary;
const glossaryTermsById = new Map(publicGlossary.terms.map((term) => [term.id, term]));
const glossaryTermNotesById = new Map(
  publicContent.glossary.map((term) => [term.id, term as PublicNote]),
);
const glossaryMentionsByNote = termsByNote(publicGlossary);
// 용어는 Garden 목록에 섞이지 않지만 modal과 ?note= deep link로는 읽을 수 있어야 한다.
const readableNotesById = new Map<string, PublicNote>([
  ...publicNotesById,
  ...glossaryTermNotesById,
]);
const NOTE_MODAL_HISTORY_KEY = "corcoidumNoteModal";
const PHASE_MODAL_HISTORY_KEY = "corcoidumPhaseModal";
const primaryRouteDefinitions: RouteDefinition[] = [
  { path: "/os", label: "OS", title: "세계관과 시스템" },
  { path: "/garden", label: "Garden", title: "검토된 기록" },
  { path: "/lab", label: "Lab", title: "작은 실험" },
  { path: "/projects", label: "Projects", title: "결과와 증거" },
  { path: "/graph", label: "Map", title: "읽기 전용 지식 연결 지도" },
];
const valueSpaces: readonly ValueSpaceConfig[] = [
  {
    path: "/hope",
    tag: "hope",
    name: "H.OPE",
    meaning: "성장 · 재시작 · 학습",
    description:
      "배움의 공백과 실패를 끝으로 보지 않습니다. 다시 시작한 학습과 새 기술, 다시 시도한 기록을 다음 성장의 발판으로 남깁니다.",
    imageAlt: "빛의 점들이 나선을 그리며 위로 감아 오르는 H.OPE 장식. 마우스를 올리면 꼭대기의 빛까지 길이 열린다.",
  },
  {
    path: "/trust",
    tag: "trust",
    name: "T.RUST",
    meaning: "명확한 사고 · 시스템 · 기술",
    description:
      "설명할 수 있고 다시 검증할 수 있는 시스템을 만듭니다. 구축과 검증, 디버깅의 근거를 남겨 기술 위에 신뢰를 쌓습니다.",
    imageAlt: "반듯한 결정 격자가 천천히 도는 T.RUST 장식. 마우스로 건드리면 흔들렸다가 제자리로 돌아온다.",
  },
  {
    path: "/mercy",
    tag: "mercy",
    name: "M.ERCY",
    meaning: "사람의 부담을 줄이는 기술",
    description:
      "현장의 마찰을 먼저 보고 반복 업무와 불필요한 부담을 줄이는 자동화를 만듭니다. 기능 수보다 사람이 되찾은 여유를 성과로 봅니다.",
    imageAlt: "잔잔한 수면을 그린 M.ERCY 장식. 마우스가 닿은 자리에서 파문이 부드럽게 번진다.",
  },
  {
    path: "/love",
    tag: "love",
    name: "L.OVE",
    meaning: "가족 · 일상 · 지속 가능성",
    description:
      "가족과 일상, 건강을 희생하지 않아도 이어 갈 수 있는 기술을 선택합니다. 일과 삶을 함께 지키는 지속 가능한 리듬을 기록합니다.",
    imageAlt: "두 개의 빛이 서로를 도는 L.OVE 장식. 마우스를 올리면 둘이 가까워지며 사이가 따뜻해진다.",
  },
];
const valueRouteDefinitions: RouteDefinition[] = valueSpaces.map(({ path, name, meaning }) => ({
  path,
  label: name,
  title: `${name} · ${meaning}`,
}));
const routeDefinitions: RouteDefinition[] = [
  ...primaryRouteDefinitions,
  ...valueRouteDefinitions,
];
const routes = routeDefinitions.map(({ path }) => path);
// Knowledge Map 내부 조작 영역은 data-swipe-ignore로 보호하고, 페이지 자체는 swipe 순환에 포함한다.
const gestureRoutes: Route[] = ["/os", "/garden", "/lab", "/projects", "/graph"];
const app = document.querySelector<HTMLDivElement>("#app");

if (!app) {
  throw new Error("Application root is missing.");
}

const appRoot: HTMLDivElement = app;

function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) {
    element.className = className;
  }
  if (text !== undefined) {
    element.textContent = text;
  }
  return element;
}

function currentRoute(): Route {
  const normalizedPath = window.location.pathname.replace(/\/$/, "") || "/os";
  return routes.includes(normalizedPath as Route) ? (normalizedPath as Route) : "/os";
}

function gardenProject(): PublicProject | undefined {
  const id = new URLSearchParams(window.location.search).get("project");
  return id ? projectsById.get(id) : undefined;
}

function hasNoteQuery(): boolean {
  return new URLSearchParams(window.location.search).has("note");
}

function noteIdFromLocation(): string | null {
  return new URLSearchParams(window.location.search).get("note");
}

function currentHistoryTracksNote(): boolean {
  const state = window.history.state;
  return Boolean(
    state &&
      typeof state === "object" &&
      !Array.isArray(state) &&
      typeof state[NOTE_MODAL_HISTORY_KEY] === "string",
  );
}

function noteHistoryState(noteId: string | null, trackNote: boolean): Record<string, unknown> {
  const currentState = window.history.state;
  const state =
    currentState && typeof currentState === "object" && !Array.isArray(currentState)
      ? { ...currentState }
      : {};
  if (noteId === null || !trackNote) {
    delete state[NOTE_MODAL_HISTORY_KEY];
  } else {
    state[NOTE_MODAL_HISTORY_KEY] = noteId;
    delete state[PHASE_MODAL_HISTORY_KEY];
  }
  return state;
}

function updateNoteQuery(noteId: string | null, mode: "push" | "replace"): void {
  const url = new URL(window.location.href);
  if (noteId === null) {
    url.searchParams.delete("note");
  } else {
    url.searchParams.set("note", noteId);
    url.searchParams.delete("phase");
  }
  const relativeUrl = `${url.pathname}${url.search}${url.hash}`;
  const state = noteHistoryState(noteId, mode === "push" || currentHistoryTracksNote());
  if (mode === "push") {
    window.history.pushState(state, "", relativeUrl);
  } else {
    window.history.replaceState(state, "", relativeUrl);
  }
}

function currentHistoryOwnsNote(noteId: string): boolean {
  const state = window.history.state;
  return Boolean(
    state &&
      typeof state === "object" &&
      !Array.isArray(state) &&
      state[NOTE_MODAL_HISTORY_KEY] === noteId,
  );
}

function hasPhaseQuery(): boolean {
  return new URLSearchParams(window.location.search).has("phase");
}

function phaseIdFromLocation(): string | null {
  return new URLSearchParams(window.location.search).get("phase");
}

function currentHistoryTracksPhase(): boolean {
  const state = window.history.state;
  return Boolean(
    state &&
      typeof state === "object" &&
      !Array.isArray(state) &&
      typeof state[PHASE_MODAL_HISTORY_KEY] === "string",
  );
}

function phaseHistoryState(phaseId: string | null, trackPhase: boolean): Record<string, unknown> {
  const currentState = window.history.state;
  const state =
    currentState && typeof currentState === "object" && !Array.isArray(currentState)
      ? { ...currentState }
      : {};
  if (phaseId === null || !trackPhase) {
    delete state[PHASE_MODAL_HISTORY_KEY];
  } else {
    state[PHASE_MODAL_HISTORY_KEY] = phaseId;
    delete state[NOTE_MODAL_HISTORY_KEY];
  }
  return state;
}

function updatePhaseQuery(phaseId: string | null, mode: "push" | "replace"): void {
  const url = new URL(window.location.href);
  if (phaseId === null) {
    url.searchParams.delete("phase");
  } else {
    url.searchParams.set("phase", phaseId);
    url.searchParams.delete("note");
    url.hash = "roadmap";
  }
  const relativeUrl = `${url.pathname}${url.search}${url.hash}`;
  const state = phaseHistoryState(phaseId, mode === "push" || currentHistoryTracksPhase());
  if (mode === "push") {
    window.history.pushState(state, "", relativeUrl);
  } else {
    window.history.replaceState(state, "", relativeUrl);
  }
}

function currentHistoryOwnsPhase(phaseId: string): boolean {
  const state = window.history.state;
  return Boolean(
    state &&
      typeof state === "object" &&
      !Array.isArray(state) &&
      state[PHASE_MODAL_HISTORY_KEY] === phaseId,
  );
}

function isPlainLeftClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function supportsScrollDrivenAnimations(): boolean {
  return typeof CSS !== "undefined" && CSS.supports("animation-timeline", "view()");
}

function routeDirection(from: Route, to: Route): NavigationDirection {
  const fromIndex = gestureRoutes.indexOf(from);
  const toIndex = gestureRoutes.indexOf(to);
  if (fromIndex < 0 || toIndex < 0) {
    return "none";
  }
  const difference = toIndex - fromIndex;
  return difference > 0 ? "forward" : difference < 0 ? "backward" : "none";
}

function renderWithTransition(options: RenderOptions, direction: NavigationDirection = "none"): void {
  const transitionDocument = document as ViewTransitionDocument;
  if (!prefersReducedMotion() && typeof transitionDocument.startViewTransition === "function") {
    document.documentElement.dataset.navigationDirection = direction;
    const transition = transitionDocument.startViewTransition(() => render(options));
    void transition.finished.finally(() => {
      delete document.documentElement.dataset.navigationDirection;
    });
    return;
  }
  render(options);
}

function navigate(route: Route, direction?: NavigationDirection, suffix = ""): void {
  const from = currentRoute();
  const destination = route + suffix;
  if (window.location.pathname === route && !suffix) {
    const hasProjectFilter = route === "/garden" && new URLSearchParams(window.location.search).has("project");
    closeActiveNoteModal?.({ syncHistory: false });
    closeActivePhaseModal?.({ syncHistory: false });
    if (window.location.search || window.location.hash) {
      window.history.replaceState({}, "", destination);
    }
    if (hasProjectFilter) {
      render({ announce: true });
      return;
    }
    window.scrollTo({ top: 0, behavior: "auto" });
    return;
  }
  window.history.pushState({}, "", destination);
  renderWithTransition({ announce: true }, direction ?? routeDirection(from, route));
}

function createRouteLink(route: Route, label: string, className: string, suffix = ""): HTMLAnchorElement {
  const link = createElement("a", className, label);
  link.href = route + suffix;
  link.addEventListener("click", (event) => {
    if (!isPlainLeftClick(event)) {
      return;
    }
    event.preventDefault();
    navigate(route, undefined, suffix);
  });
  return link;
}

function createProjectGraphLink(node: PublicGraphNode, label: string, className: string): HTMLAnchorElement {
  return createRouteLink("/garden", label, className, node.url.slice("/garden".length));
}

function createActionLink(action: HeroAction): HTMLAnchorElement {
  const link = createElement("a", `action-link action-link--${action.style}`, action.label);
  link.href = action.href;
  if (routes.includes(action.href as Route)) {
    link.addEventListener("click", (event) => {
      if (!isPlainLeftClick(event)) {
        return;
      }
      event.preventDefault();
      navigate(action.href as Route);
    });
  } else if (action.href.startsWith("#")) {
    link.addEventListener("click", (event) => {
      if (!isPlainLeftClick(event)) {
        return;
      }
      const target = document.querySelector<HTMLElement>(action.href);
      if (!target) {
        return;
      }
      event.preventDefault();
      window.history.pushState({}, "", `${window.location.pathname}${action.href}`);
      target.scrollIntoView({
        block: "start",
        behavior: prefersReducedMotion() ? "auto" : "smooth",
      });
      target.focus({ preventScroll: true });
    });
  }
  return link;
}

function createExternalLink(href: string, label: string, className: string): HTMLAnchorElement {
  const link = createElement("a", className, label);
  link.href = href;
  link.target = "_blank";
  link.rel = "noreferrer";
  return link;
}

function formatDate(timestamp: string): string {
  return new Intl.DateTimeFormat("ko-KR", { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(timestamp),
  );
}

function createSectionHeading(
  eyebrow: string, title: string, description: string, level: "h2" | "h3" = "h2",
): HTMLElement {
  const heading = createElement("header", "section-heading");
  heading.append(
    createElement("p", "eyebrow", eyebrow),
    createElement(level, undefined, title),
    createElement("p", "section-description", description),
  );
  return heading;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const orbitValues: ReadonlyArray<{ key: ValueTag; name: string; meaning: string; radius: number; angle: number }> = [
  { key: "hope", name: "H.OPE", meaning: "성장", radius: 110, angle: 0.4 },
  { key: "trust", name: "T.RUST", meaning: "명확한 사고", radius: 157, angle: 2.2 },
  { key: "mercy", name: "M.ERCY", meaning: "위로", radius: 203, angle: 3.9 },
  { key: "love", name: "L.OVE", meaning: "일상", radius: 250, angle: 5.3 },
];
let heroSceneCleanup: (() => void) | null = null;
let heroSceneToken = 0;

function createOrbitPoster(poster: SVGSVGElement): void {
  const flatten = 0.47;
  for (const value of orbitValues) {
    const ring = document.createElementNS(SVG_NS, "ellipse");
    ring.setAttribute("class", `orbit-ring orbit-ring--${value.key}`);
    ring.setAttribute("cx", "300");
    ring.setAttribute("cy", "200");
    ring.setAttribute("rx", String(value.radius));
    ring.setAttribute("ry", (value.radius * flatten).toFixed(1));
    const moon = document.createElementNS(SVG_NS, "circle");
    moon.setAttribute("class", `orbit-moon orbit-moon--${value.key}`);
    moon.setAttribute("cx", (300 + Math.cos(value.angle) * value.radius).toFixed(1));
    moon.setAttribute("cy", (200 - Math.sin(value.angle) * value.radius * flatten).toFixed(1));
    moon.setAttribute("r", "5");
    poster.append(ring, moon);
  }
  const spark = document.createElementNS(SVG_NS, "circle");
  spark.setAttribute("class", "orbit-spark");
  spark.setAttribute("cx", "300");
  spark.setAttribute("cy", "200");
  spark.setAttribute("r", "7");
  poster.append(spark);
}

/** 3D를 쓸 수 없을 때 남는 정적 별가루. 자리는 수식으로 정해 언제나 같은 모양이다. */
function createDustPoster(poster: SVGSVGElement): void {
  for (let index = 0; index < 64; index += 1) {
    const angle = index * 2.399963;
    const radius = 18 + Math.sqrt(index) * 23;
    const dot = document.createElementNS(SVG_NS, "circle");
    dot.setAttribute("class", index % 4 === 0 ? "scene-dust scene-dust--accent" : "scene-dust");
    dot.setAttribute("cx", (300 + Math.cos(angle) * radius * 1.35).toFixed(1));
    dot.setAttribute("cy", (200 + Math.sin(angle) * radius * 0.9).toFixed(1));
    dot.setAttribute("r", index % 7 === 0 ? "2.6" : "1.5");
    poster.append(dot);
  }
}

function createHeroStage(scene: HeroScene, description: string): HTMLElement {
  const stage = createElement("div", "hero-stage");
  stage.dataset.scene = scene;
  stage.setAttribute("role", "img");
  stage.setAttribute("aria-label", description);
  stage.dataset.swipeIgnore = "";

  // 3D가 준비되기 전, 그리고 WebGL을 쓸 수 없는 기기에서 보이는 정적 그림.
  const poster = document.createElementNS(SVG_NS, "svg");
  poster.setAttribute("class", "hero-stage-poster");
  poster.setAttribute("viewBox", "0 0 600 400");
  poster.setAttribute("aria-hidden", "true");
  stage.append(poster);

  let labels: Record<ValueTag, HTMLElement> | undefined;
  if (scene === "orbit") {
    createOrbitPoster(poster);
    labels = {} as Record<ValueTag, HTMLElement>;
    for (const value of orbitValues) {
      const label = createElement("span", `orbit-label orbit-label--${value.key}`, value.name);
      label.setAttribute("aria-hidden", "true");
      label.append(createElement("small", undefined, value.meaning));
      labels[value.key] = label;
      stage.append(label);
    }
  } else {
    createDustPoster(poster);
  }
  const hint = createElement("p", "hero-stage-hint", "마우스를 올려 보세요");
  hint.setAttribute("aria-hidden", "true");
  stage.append(hint);

  // 3D 코드는 화면이 그려진 뒤에 따로 불러온다. 그 사이 route가 바뀌면 붙이지 않는다.
  const token = ++heroSceneToken;
  void import("./hero-scene")
    .then(({ mountHeroScene }) => {
      if (token !== heroSceneToken || !stage.isConnected) {
        return;
      }
      heroSceneCleanup = mountHeroScene(scene, stage, labels);
    })
    .catch(() => {
      // 불러오지 못하면 정적 그림을 그대로 둔다.
    });
  return stage;
}

function createHero(config: HeroConfig): HTMLElement {
  const hero = createElement("section", `hero hero--${config.routeName}`);
  const inner = createElement("div", "hero-inner");
  const copy = createElement("div", "hero-copy");
  copy.append(createElement("p", "eyebrow", config.kicker));
  if (config.showCredo) {
    copy.append(
      createElement(
        "p",
        "hero-credo",
        "Where hearts and codes coexist, the future of technology is human.",
      ),
    );
  }
  const title = createElement("h1", undefined, config.title);
  title.id = "page-title";
  title.tabIndex = -1;
  copy.append(title, createElement("p", "hero-description", config.description));

  const actions = createElement("div", "hero-actions");
  config.actions.forEach((action) => actions.append(createActionLink(action)));
  copy.append(actions, createElement("p", "hero-note", config.note));

  const visual = createElement("figure", "hero-visual");
  const frame = createElement("div", "hero-frame");
  visual.classList.add("hero-visual--scene");
  frame.append(createHeroStage(config.scene, config.imageAlt));
  visual.append(frame);

  inner.append(copy, visual);
  hero.append(inner);
  return hero;
}

function createJourneySteps(): HTMLOListElement {
  const steps = [
    ["01", "관찰", "사람과 현장의 맥락을 먼저 듣고, 줄여야 할 마찰을 발견합니다."],
    ["02", "지식", "검토와 학습을 통해 다시 사용할 수 있는 언어로 정리합니다."],
    ["03", "실험", "작은 가설을 세우고 합성 데이터로 빠르게 검증합니다."],
    ["04", "검토", "보안과 윤리, 사람에게 미칠 영향을 다시 확인합니다."],
    ["05", "공개", "가치와 근거가 확인된 결과만 책임 있게 연결합니다."],
  ] as const;
  const list = createElement("ol", "journey-steps");
  for (const [index, title, description] of steps) {
    const item = createElement("li", "journey-step");
    item.append(
      createElement("span", "step-index", index),
      createElement("h3", undefined, title),
      createElement("p", undefined, description),
    );
    list.append(item);
  }
  return list;
}

function createNowSection(): HTMLElement {
  const section = createElement("section", "content-section now-section");
  const heading = createElement("header", "section-heading");
  const title = createElement("h2", undefined, "NOW");
  title.id = "now-title";
  section.setAttribute("aria-labelledby", title.id);
  heading.append(title);
  if (publicProjects.generated) {
    const time = createElement("time", undefined, formatDate(publicProjects.generated));
    time.dateTime = publicProjects.generated;
    const date = createElement("p", "section-description", "기준일 ");
    date.append(time);
    heading.append(date);
  }

  const columns = createElement("div", "now-columns");
  const growing = createElement("div");
  const projects = publicProjects.projects.filter(({ project_status }) => project_status === "growing").slice(0, 3);
  growing.append(createElement("h3", undefined, "진행 중인 프로젝트"));
  if (projects.length) {
    const list = createElement("ul", "now-list");
    for (const project of projects) {
      const item = createElement("li");
      item.append(createRouteLink("/projects", project.title, "text-link", `#project-${project.id}`));
      list.append(item);
    }
    growing.append(list);
  } else {
    growing.append(createElement("p", "section-description", "공개된 진행 중 프로젝트가 없습니다."));
  }

  const recent = createElement("div");
  recent.append(createElement("h3", undefined, "최신 공개 기록"));
  if (publicContent.notes.length) {
    const list = createElement("ul", "now-list");
    for (const note of publicContent.notes.slice(0, 3)) {
      const item = createElement("li");
      item.append(createRouteLink("/garden", note.title, "text-link", `?note=${note.id}`));
      list.append(item);
    }
    recent.append(list);
  } else {
    recent.append(createElement("p", "section-description", "공개된 기록이 없습니다."));
  }
  columns.append(growing, recent);
  section.append(heading, columns);
  return section;
}

function renderOs(): HTMLElement {
  const page = createElement("div", "page page--os");
  page.append(
    createHero({
      routeName: "os",
      kicker: "CORCOIDUM OS · CREDO",
      title: "사람의 마음을 잃지 않은\n기술로, 복잡한 삶과 일을\n더 나은 흐름으로 바꾼다.",
      description:
        "늦게 다시 시작하더라도 배움을 멈추지 않고, 일과 가족, 기술과 인간다움이 함께 살아갈 수 있는 미래를 만듭니다.",
      scene: "orbit",
      imageAlt:
        "작은 빛을 중심으로 H.OPE, T.RUST, M.ERCY, L.OVE 네 가치가 궤도를 도는 장식. 마우스를 올리면 별가루가 흐르고 가까운 궤도가 밝아진다.",
      actions: [
        { label: "OS 여정 시작하기", href: "#journey", style: "primary" },
        { label: "Projects 보기", href: "/projects", style: "secondary" },
      ],
      note: "안전과 privacy review는 모든 여정의 기반입니다. 필요한 사람에게만, 필요한 만큼.",
      showCredo: true,
    }),
    createNowSection(),
  );

  const journey = createElement("section", "content-section journey-section");
  journey.id = "journey";
  journey.tabIndex = -1;
  journey.append(
    createSectionHeading(
      "HOW THE SYSTEM FLOWS",
      "나의 시스템은 이렇게 흐릅니다.",
      "관찰에서 시작해 지식으로 쌓고, 작게 실험한 뒤 사람의 검토를 거쳐 세상과 연결합니다.",
    ),
    createJourneySteps(),
  );

  const values = createElement("section", "content-section values-section");
  values.id = "values";
  values.tabIndex = -1;
  values.append(
    createSectionHeading(
      "FOUR HUMAN PROMISES",
      "내가 지키려는 네 가지 약속",
      "기술의 속도보다 어떤 삶을 지키려는지 먼저 묻는 CORCOIDUM의 기준입니다.",
    ),
  );
  const valueList = createElement("div", "value-list");
  for (const value of valueSpaces) {
    const item = createRouteLink(value.path, "", "value-item value-item-link");
    item.dataset.value = value.tag;
    item.setAttribute("aria-label", `${value.name} 가치 공간: ${value.meaning}`);
    item.append(
      createElement("p", "value-name", value.name),
      createElement("h3", undefined, value.meaning),
      createElement("p", "value-description", value.description),
      createElement("span", "value-action", "가치 공간 보기"),
    );
    valueList.append(item);
  }
  values.append(valueList, createElement("p", "dur-note", "Ditch · Upgrade · Repeat — 버리고, 개선하고, 계절처럼 다시 시작합니다."));

  const portals = createElement("section", "content-section portal-section");
  portals.append(
    createSectionHeading(
      "EXPLORE THE LIVING OS",
      "생각에서 실험으로, 실험에서 증거로",
      "세 공간은 서로 분리된 메뉴가 아니라 한 사람의 배움이 자라는 연속된 여정입니다.",
    ),
  );
  const portalList = createElement("div", "portal-list");
  for (const [index, route, title, description] of [
    ["01", "/garden", "Garden", "사람의 검토를 통과한 생각과 기록이 자라는 곳"],
    ["02", "/lab", "Lab", "작은 가설을 만들고 실패와 배움을 정직하게 남기는 곳"],
    ["03", "/projects", "Projects", "검증된 결과와 구현의 증거를 세상과 연결하는 곳"],
  ] as const) {
    const link = createRouteLink(route, "", "portal-row");
    link.setAttribute("aria-label", `${title}: ${description}`);
    link.append(
      createElement("span", "portal-index", index),
      createElement("strong", undefined, title),
      createElement("span", "portal-description", description),
      createElement("span", "portal-action", "들어가기"),
    );
    portalList.append(link);
  }
  portals.append(portalList);

  page.append(journey, values, portals);
  return page;
}

function renderValueSpace(value: ValueSpaceConfig): HTMLElement {
  const notes = publicContent.notes.filter((note) => note.tags.includes(value.tag));
  const page = createElement("div", `page page--value page--${value.tag}`);
  page.append(
    createHero({
      routeName: value.tag,
      kicker: `살아 있는 가치 · ${value.name}`,
      title: `${value.name}\n${value.meaning}`,
      description: value.description,
      scene: value.tag,
      imageAlt: value.imageAlt,
      actions: [
        { label: `${value.name} 기록 보기`, href: "#value-records", style: "primary" },
        { label: "Garden 전체 기록", href: "/garden", style: "secondary" },
      ],
      note: "가치는 선언으로 끝나지 않습니다. 승인된 공개 기록이 쌓이는 동안 이 공간도 계속 자랍니다.",
    }),
  );

  const records = createElement("section", "content-section value-records-section");
  records.id = "value-records";
  records.tabIndex = -1;
  records.append(
    createSectionHeading(
      `#${value.tag} · 승인된 공개 기록`,
      `${value.meaning}에서 자란 기록`,
      `${value.name}의 의미를 실제 배움과 선택으로 남긴 공개 기록만 모았습니다.`,
    ),
  );

  const growthState = createElement("aside", "value-growth-state");
  const growthCopy = createElement("div", "value-growth-copy");
  growthCopy.append(
    createElement("p", "eyebrow", "기록 상태"),
    createElement("strong", "value-growth-label", "자라는 중"),
  );
  growthState.append(
    growthCopy,
    createElement(
      "p",
      undefined,
      `현재 ${notes.length}편의 승인된 기록이 연결되어 있습니다. 기록이 더 쌓인 뒤에도 사람의 검토를 거쳐 다음 상태를 결정합니다.`,
    ),
  );
  records.append(growthState);

  if (notes.length > 0) {
    const noteList = createElement("div", "note-list value-note-list");
    noteList.id = `value-note-list-${value.tag}`;
    noteList.append(
      ...notes.map((note) =>
        createNoteCard(
          note,
          publicContent.notes.length - publicContent.notes.findIndex(({ id }) => id === note.id),
        ),
      ),
    );
    records.append(noteList);
  } else {
    const empty = createElement("div", "value-empty-state");
    empty.append(
      createElement("p", "eyebrow", "첫 기록을 기다립니다"),
      createElement("h3", undefined, "비어 있기보다, 자라는 중입니다."),
      createElement(
        "p",
        undefined,
        "검토와 승인을 마친 기록만 이곳에 놓입니다. 아직 없는 내용을 채우기 위해 약속을 낮추지 않습니다.",
      ),
    );
    records.append(empty);
  }

  page.append(records);
  return page;
}

function createLifecycle(): HTMLElement {
  const section = createElement("section", "content-section lifecycle-section");
  section.append(
    createSectionHeading(
      "A GARDEN WITH A GATE",
      "생각은 돌봄과 검토를 거쳐 자랍니다.",
      "빠르게 많이 공개하는 대신, 공개할 이유와 안전 경계를 확인한 기록만 이곳에 심습니다.",
    ),
  );
  const list = createElement("ol", "lifecycle-list");
  for (const [index, title, description] of [
    ["01", "초안", "관찰과 배움을 개인의 언어로 기록합니다."],
    ["02", "검토", "식별 정보와 맥락 손실, 공개 필요성을 확인합니다."],
    ["03", "승인", "사람의 책임 있는 판단과 증적을 남깁니다."],
    ["04", "공개", "승인된 내용만 정적 index와 웹으로 전달합니다."],
  ]) {
    const item = createElement("li");
    item.append(
      createElement("span", "step-index", index),
      createElement("h3", undefined, title),
      createElement("p", undefined, description),
    );
    list.append(item);
  }
  section.append(list);
  return section;
}

type NoteBodyBlock =
  | { kind: "heading"; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "paragraph"; text: string };

function noteBodyBlocks(body: string): NoteBodyBlock[] {
  return body
    .split(/\n\s*\n/)
    .map((rawBlock): NoteBodyBlock | null => {
      const lines = rawBlock
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      if (lines.length === 0) {
        return null;
      }

      const heading = lines.length === 1 ? lines[0].match(/^#{1,6}\s+(.+)$/) : null;
      if (heading) {
        return { kind: "heading", text: heading[1].trim() };
      }

      const listItems = lines.map((line) => line.match(/^[-*]\s+(.+)$/)?.[1]?.trim());
      if (listItems.every((item): item is string => Boolean(item))) {
        return { kind: "list", items: listItems };
      }

      return { kind: "paragraph", text: lines.join(" ").replace(/^#+\s*/, "").trim() };
    })
    .filter((block): block is NoteBodyBlock => block !== null);
}

function noteParagraphs(body: string): string[] {
  return noteBodyBlocks(body).flatMap((block) =>
    block.kind === "list" ? block.items : [block.text],
  );
}

let closeActiveGlossaryPopup: (() => void) | null = null;

// 짧은 설명 안에 이동 control이 들어가므로 role="tooltip"이 아니라 disclosure로 구현한다.
// hover와 focus 양쪽에서 열리고, 포인터가 설명 위로 이동해도 유지되며, Esc로만 닫힌다.
function createGlossaryAnchor(
  text: string,
  term: GlossaryTerm,
  onOpenTerm: (term: GlossaryTerm, trigger: HTMLElement) => void,
): HTMLElement {
  const anchor = createElement("span", "glossary-anchor");
  const trigger = createElement("button", "glossary-term", text);
  trigger.type = "button";
  trigger.setAttribute("aria-expanded", "false");
  const popupId = `glossary-popup-${term.id}-${(glossaryAnchorSequence += 1)}`;
  trigger.setAttribute("aria-controls", popupId);

  const popup = createElement("span", "glossary-popup");
  popup.id = popupId;
  popup.hidden = true;
  const title = createElement("span", "glossary-popup-title", term.title);
  const summary = createElement("span", "glossary-popup-summary", term.summary);
  const more = createElement("button", "glossary-popup-more", "자세히 읽기");
  more.type = "button";
  popup.append(title, summary, more);
  anchor.append(trigger, popup);

  // 본문 오른쪽 끝의 용어에서 설명이 modal 밖으로 잘리지 않도록 열릴 때마다 가둔다.
  const clampToReadingArea = (): void => {
    popup.style.left = "0px";
    popup.classList.remove("glossary-popup-above");
    const container = anchor.closest(".note-modal-scroll") ?? document.documentElement;
    const bounds = container.getBoundingClientRect();
    const rect = popup.getBoundingClientRect();
    const margin = 16;

    let shift = 0;
    if (rect.right > bounds.right - margin) {
      shift = bounds.right - margin - rect.right;
    }
    if (rect.left + shift < bounds.left + margin) {
      shift = bounds.left + margin - rect.left;
    }
    popup.style.left = `${Math.round(shift)}px`;

    const triggerRect = trigger.getBoundingClientRect();
    const spaceBelow = bounds.bottom - triggerRect.bottom;
    if (rect.height > spaceBelow && triggerRect.top - bounds.top > spaceBelow) {
      popup.classList.add("glossary-popup-above");
    }
  };

  const open = (): void => {
    if (!popup.hidden) {
      return;
    }
    if (closeActiveGlossaryPopup !== close) {
      closeActiveGlossaryPopup?.();
    }
    popup.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    clampToReadingArea();
    closeActiveGlossaryPopup = close;
  };

  function close(): void {
    if (popup.hidden) {
      return;
    }
    popup.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    if (closeActiveGlossaryPopup === close) {
      closeActiveGlossaryPopup = null;
    }
  }

  anchor.addEventListener("mouseenter", open);
  anchor.addEventListener("mouseleave", close);
  trigger.addEventListener("focus", open);
  // 탭은 mouseenter(열기) 다음에 click이 오므로 toggle이면 열자마자 닫힌다. click은 열기만 한다.
  // 닫기는 Esc, 포인터 이탈, 포커스 이동이 담당한다.
  trigger.addEventListener("click", open);
  anchor.addEventListener("focusout", (event) => {
    const next = event.relatedTarget;
    if (!(next instanceof Node) || !anchor.contains(next)) {
      close();
    }
  });
  more.addEventListener("click", () => {
    close();
    onOpenTerm(term, trigger);
  });
  return anchor;
}

let glossaryAnchorSequence = 0;

function appendGlossaryAwareText(
  container: HTMLElement,
  text: string,
  mentions: readonly GlossaryMention[],
  consumed: Set<string>,
  onOpenTerm?: (term: GlossaryTerm, trigger: HTMLElement) => void,
): void {
  if (!onOpenTerm || mentions.length === 0) {
    container.append(document.createTextNode(text));
    return;
  }

  for (const segment of glossarySegments(text, mentions, glossaryTermsById, consumed)) {
    if (isTermSegment(segment)) {
      container.append(createGlossaryAnchor(segment.text, segment.term, onOpenTerm));
    } else {
      container.append(document.createTextNode(segment.text));
    }
  }
}

function appendNoteInlineContent(
  container: HTMLElement,
  text: string,
  mentions: readonly GlossaryMention[],
  consumed: Set<string>,
  onOpenTerm?: (term: GlossaryTerm, trigger: HTMLElement) => void,
): void {
  const inlinePattern =
    /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*\n]+)\*\*|`([^`\n]+)`/g;
  let cursor = 0;

  for (const match of text.matchAll(inlinePattern)) {
    const index = match.index;
    appendGlossaryAwareText(container, text.slice(cursor, index), mentions, consumed, onOpenTerm);

    if (match[1] && match[2]) {
      const link = createElement("a", "note-inline-link");
      link.href = match[2];
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      appendNoteInlineContent(link, match[1], mentions, consumed, onOpenTerm);
      container.append(link);
    } else if (match[3]) {
      const strong = createElement("strong");
      appendGlossaryAwareText(strong, match[3], mentions, consumed, onOpenTerm);
      container.append(strong);
    } else if (match[4]) {
      container.append(createElement("code", undefined, match[4]));
    }
    cursor = index + match[0].length;
  }

  appendGlossaryAwareText(container, text.slice(cursor), mentions, consumed, onOpenTerm);
}

function appendNoteBody(
  container: HTMLElement,
  note: PublicNote,
  onOpenTerm?: (term: GlossaryTerm, trigger: HTMLElement) => void,
): void {
  const mentions = onOpenTerm ? (glossaryMentionsByNote.get(note.id) ?? []) : [];
  const consumed = new Set<string>();
  for (const block of noteBodyBlocks(note.body)) {
    if (block.kind === "list") {
      const list = createElement("ul", "note-body-list");
      for (const item of block.items) {
        const listItem = createElement("li");
        appendNoteInlineContent(listItem, item, mentions, consumed, onOpenTerm);
        list.append(listItem);
      }
      container.append(list);
      continue;
    }

    const element =
      block.kind === "heading"
        ? createElement("h3", "note-body-heading")
        : createElement("p");
    appendNoteInlineContent(element, block.text, mentions, consumed, onOpenTerm);
    container.append(element);
  }
}

function noteExcerpt(note: PublicNote, limit = 180): string {
  const first = noteParagraphs(note.body)[0] ?? "";
  const normalized = first.split(/\s+/).join(" ");
  return normalized.length > limit ? `${normalized.slice(0, limit).trimEnd()}…` : normalized;
}

function createNoteConnectionsSection(
  note: PublicNote,
  selectNote: (target: PublicNote) => void,
): HTMLElement | null {
  const connections = connectionsForNode(publicGraph, publicGraphNodesById, note.id);
  if (connections.length === 0) {
    return null;
  }

  const section = createElement("section", "note-relations");
  const headingId = `note-relations-title-${note.id}`;
  section.setAttribute("aria-labelledby", headingId);
  const eyebrow = createElement("p", "eyebrow note-relations-eyebrow", "지식의 연결");
  const hasProject = connections.some(({ node }) => node.type === "project");
  const heading = createElement("h3", "note-relations-title", hasProject ? "이어지는 기록과 프로젝트" : "이어지는 기록");
  heading.id = headingId;
  const list = createElement("ul", "note-relations-list");

  for (const { node, type, direction } of connections) {
    const item = createElement("li", "note-relation-item");
    const target = publicNotesById.get(node.id);
    const title = node.type === "project" ? `프로젝트: ${node.label}` : node.label;
    const opener = node.type === "project"
      ? createProjectGraphLink(node, "", "note-relation-button")
      : createElement("button", "note-relation-button");
    if (opener instanceof HTMLButtonElement && target) {
      opener.type = "button";
      opener.dataset.noteId = node.id;
      opener.addEventListener("click", () => selectNote(target));
    }
    opener.append(
      createElement("span", "note-relation-title", title),
      createElement(
        "span",
        "note-relation-type",
        relationLabel(type, direction, "note", node.type),
      ),
    );
    item.append(opener);
    list.append(item);
  }

  section.append(eyebrow, heading, list);
  return section;
}

const NOTE_TIMELINE_STEPS = [
  { key: "created", label: "초안", detail: "기록을 쓰기 시작함" },
  { key: "reviewed", label: "검토", detail: "개인정보 검토 통과" },
  { key: "approved", label: "승인", detail: "사람이 승인함" },
  { key: "published", label: "게시", detail: "정식 게시" },
] as const;

function formatShortDate(timestamp: string): string {
  return new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", timeZone: "UTC" }).format(
    new Date(timestamp),
  );
}

// 이 글이 걸어온 길: 저장소에 기록된 시각만으로 그린다. 두 단계 미만이면 그리지 않는다.
function createNoteTimelineSection(note: PublicNote): HTMLElement | null {
  const timeline = note.timeline;
  if (!timeline) {
    return null;
  }
  const steps = NOTE_TIMELINE_STEPS.flatMap((step) => {
    const value = timeline[step.key];
    return value && !Number.isNaN(Date.parse(value)) ? [{ ...step, value }] : [];
  });
  if (steps.length < 2) {
    return null;
  }

  const section = createElement("section", "note-timeline");
  const headingId = `note-timeline-title-${note.id}`;
  section.setAttribute("aria-labelledby", headingId);
  const eyebrow = createElement("p", "eyebrow note-timeline-eyebrow", "승인 기록");
  const heading = createElement("h3", "note-timeline-title", "이 글이 걸어온 길");
  heading.id = headingId;
  const list = createElement("ol", "note-timeline-list");
  list.style.setProperty("--timeline-steps", String(steps.length));

  steps.forEach((step, index) => {
    const item = createElement("li", "note-timeline-step");
    item.style.setProperty("--step", String(index));
    const time = createElement("time", "note-timeline-date", formatShortDate(step.value));
    time.dateTime = step.value;
    item.append(
      createElement("span", "note-timeline-dot"),
      createElement("span", "note-timeline-label", step.label),
      time,
      createElement("span", "note-timeline-detail", step.detail),
    );
    list.append(item);
  });

  section.append(eyebrow, heading, list);

  // 화면에 들어올 때 점과 선이 차례로 켜진다. 관찰자를 쓸 수 없으면 바로 완성된 그림을 보여 준다.
  if (prefersReducedMotion() || typeof IntersectionObserver === "undefined") {
    section.classList.add("is-visible");
  } else {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          section.classList.add("is-visible");
          observer.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    observer.observe(section);
  }
  return section;
}

let activeNoteModalId: string | null = null;
let closeActiveNoteModal: ((options?: NoteModalCloseOptions) => void) | null = null;
let showActiveNoteModal: ((note: PublicNote, historyMode: NoteModalHistoryMode) => void) | null = null;
let activeNoteModalReturnFocus: HTMLElement | null = null;

// Lab 검색 결과와 Garden 카드가 함께 쓰는 전문 읽기 모달. 데이터는 이미 클라이언트에 있어 추가 요청이 없다.
function openNoteModal(
  note: PublicNote,
  trigger: HTMLElement | null,
  historyMode: NoteModalHistoryMode = "push",
): void {
  const previousFocus =
    activeNoteModalReturnFocus ?? trigger ?? (document.activeElement as HTMLElement | null);
  closeActivePhaseModal?.({ restoreFocus: false, syncHistory: false });
  closeActiveNoteModal?.({ restoreFocus: false, syncHistory: false });

  const overlay = createElement("div", "note-modal-overlay");
  overlay.dataset.swipeIgnore = "";
  const dialog = createElement("div", "note-modal");
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");

  const closeButton = createElement("button", "note-modal-close", "✕");
  closeButton.type = "button";
  closeButton.setAttribute("aria-label", "닫기");

  const scroll = createElement("div", "note-modal-scroll");
  dialog.append(closeButton, scroll);
  overlay.append(dialog);
  document.body.append(overlay);

  const scrollLock = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  appRoot.setAttribute("aria-hidden", "true");
  appRoot.inert = true;

  // 용어 상세로 들어온 경로를 기억해, 닫기와 Esc가 읽던 기록으로 되돌아오게 한다.
  const noteTrail: string[] = [];
  const syncCloseButtonLabel = (): void => {
    const returning = noteTrail.length > 0;
    closeButton.setAttribute("aria-label", returning ? "읽던 기록으로 돌아가기" : "닫기");
    closeButton.textContent = returning ? "←" : "✕";
  };

  const showNote = (
    nextNote: PublicNote,
    nextHistoryMode: NoteModalHistoryMode,
    focusHeading = false,
  ): void => {
    if (nextHistoryMode !== "none") {
      updateNoteQuery(nextNote.id, nextHistoryMode);
    }
    activeNoteModalId = nextNote.id;
    const titleId = `note-modal-title-${nextNote.id}`;
    dialog.setAttribute("aria-labelledby", titleId);

    const meta = createElement("p", "note-meta");
    const displayDate = nextNote.published_at ?? nextNote.updated;
    const time = createElement("time", undefined, formatDate(displayDate));
    time.dateTime = displayDate;
    meta.append(time, document.createTextNode(` · ${nextNote.state}`));
    const heading = createElement("h2", "note-modal-title", nextNote.title);
    heading.id = titleId;
    const tags = createElement("div", "tag-list");
    for (const tag of nextNote.tags) {
      tags.append(createElement("span", "tag", `#${tag}`));
    }
    const body = createElement("div", "note-modal-body");
    // 이전 본문의 anchor가 사라지므로 열려 있던 설명 참조도 함께 버린다.
    closeActiveGlossaryPopup = null;
    // ADR-0009: 최초 도입 범위는 /garden 본문이다.
    const glossaryEnabled = currentRoute() === "/garden";
    appendNoteBody(body, nextNote, glossaryEnabled ? openTermNote : undefined);
    const connections = createNoteConnectionsSection(nextNote, (target) =>
      showNote(target, "replace", true),
    );
    scroll.replaceChildren(meta, heading, tags, body);
    const timelineSection = createNoteTimelineSection(nextNote);
    if (timelineSection) {
      scroll.append(timelineSection);
    }
    if (connections) {
      scroll.append(connections);
    }
    scroll.scrollTop = 0;
    if (focusHeading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  };

  // 용어 상세는 새 history 항목으로 쌓는다. 닫기 버튼과 브라우저 뒤로가기가 같은 곳으로 간다.
  function openTermNote(term: GlossaryTerm): void {
    const termNote = glossaryTermNotesById.get(term.id);
    if (!termNote || activeNoteModalId === null || activeNoteModalId === termNote.id) {
      return;
    }
    noteTrail.push(activeNoteModalId);
    showNote(termNote, "push", true);
    syncCloseButtonLabel();
  }

  const closeOrReturn = (): void => {
    if (noteTrail.length > 0 || (activeNoteModalId && currentHistoryOwnsNote(activeNoteModalId))) {
      // 닫기와 브라우저 뒤로가기가 같은 popstate에서 목록과 포커스를 복원한다.
      window.history.back();
      return;
    }
    close();
  };

  const close = ({ restoreFocus = true, syncHistory = true }: NoteModalCloseOptions = {}): void => {
    if (closeActiveNoteModal !== close) {
      return;
    }
    const closingNoteId = activeNoteModalId;
    closeActiveNoteModal = null;
    showActiveNoteModal = null;
    activeNoteModalId = null;
    activeNoteModalReturnFocus = null;
    document.removeEventListener("keydown", onKeydown, true);
    overlay.remove();
    closeActiveGlossaryPopup = null;
    document.body.style.overflow = scrollLock;
    appRoot.removeAttribute("aria-hidden");
    appRoot.inert = false;
    if (restoreFocus) {
      // 브라우저가 #public-notes로 이동한 다음 실제로 읽던 기록에 포커스를 돌린다.
      window.requestAnimationFrame(() => {
        if (previousFocus?.isConnected && !appRoot.inert) {
          previousFocus.focus({ preventScroll: true });
        }
      });
    }
    if (syncHistory && closingNoteId && noteIdFromLocation() === closingNoteId) {
      updateNoteQuery(null, "replace");
    }
  };

  const focusable = (): HTMLElement[] =>
    Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input, textarea, select, [tabindex]:not([tabindex="-1"])',
      ),
    );

  const onKeydown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      // 용어에 focus를 두고 연 설명은 Esc로 설명만 닫아 읽던 기록을 잃지 않게 한다.
      // 포인터가 우연히 용어 위에 놓여 열린 설명은 기록과 함께 닫는다. 두 경우 모두
      // Esc 한 번으로 설명이 사라지므로 hover 콘텐츠는 dismissible로 남는다.
      const focusInsideTerm =
        document.activeElement instanceof Element &&
        document.activeElement.closest(".glossary-anchor") !== null;
      if (closeActiveGlossaryPopup) {
        closeActiveGlossaryPopup();
        if (focusInsideTerm) {
          return;
        }
      }
      closeOrReturn();
      return;
    }
    if (event.key !== "Tab") {
      return;
    }
    const items = focusable();
    if (items.length === 0) {
      event.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  closeButton.addEventListener("click", () => closeOrReturn());
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) {
      closeOrReturn();
    }
  });
  document.addEventListener("keydown", onKeydown, true);
  activeNoteModalReturnFocus = previousFocus;
  showActiveNoteModal = (nextNote, nextHistoryMode) => {
    // 뒤로가기로 돌아온 기록이 방금 떠나온 곳이면 경로에서 지우고 제목으로 focus를 옮긴다.
    const returning = noteTrail[noteTrail.length - 1] === nextNote.id;
    if (returning) {
      noteTrail.pop();
    }
    showNote(nextNote, nextHistoryMode, returning);
    syncCloseButtonLabel();
  };
  closeActiveNoteModal = close;
  showNote(note, historyMode);
  window.requestAnimationFrame(() => closeButton.focus({ preventScroll: true }));
}

function syncNoteModalFromLocation(): void {
  if (!hasNoteQuery()) {
    closeActiveNoteModal?.({ syncHistory: false });
    return;
  }
  const noteId = noteIdFromLocation() ?? "";
  const note = readableNotesById.get(noteId);
  if (!note) {
    closeActiveNoteModal?.({ syncHistory: false });
    updateNoteQuery(null, "replace");
    return;
  }
  if (activeNoteModalId === note.id) {
    return;
  }
  if (showActiveNoteModal) {
    showActiveNoteModal(note, "none");
    return;
  }
  const trigger = document.querySelector<HTMLElement>(`[data-note-id="${note.id}"]`);
  openNoteModal(note, trigger, "none");
}

let activePhaseModalId: string | null = null;
let phaseHistoryBackPending = false;
let closeActivePhaseModal: ((options?: PhaseModalCloseOptions) => void) | null = null;
let activePhaseModalReturnFocus: HTMLElement | null = null;

function createPhaseListSection(title: string, items: readonly string[]): HTMLElement {
  const section = createElement("section", "phase-modal-section");
  section.append(createElement("h3", undefined, title));
  const list = createElement("ul", "phase-modal-list");
  for (const item of items) {
    list.append(createElement("li", undefined, item));
  }
  section.append(list);
  return section;
}

function createPhaseEvidenceItem(entry: PhaseEvidence): HTMLLIElement {
  const item = createElement("li", "phase-modal-evidence-item");
  const source = createElement("span", "phase-modal-evidence-source", `출처 · ${entry.sourceLabel}`);
  const title = createElement("h4", "phase-modal-evidence-title", entry.label);
  const summary = createElement("p", "phase-modal-evidence-summary", entry.summary);
  const link = createElement(
    "a",
    "phase-modal-evidence-link",
    entry.sourceLabel === "GitHub" ? "GitHub 원문 보기 →" : `${entry.sourceLabel}에서 보기 →`,
  );
  link.href = entry.href;
  link.setAttribute(
    "aria-label",
    `${entry.label}: ${entry.sourceLabel}에서 현재 탭으로 이동해 확인`,
  );
  item.append(source, title, summary, link);
  return item;
}

// 모든 Phase가 같은 dialog 구조와 keyboard·history 규칙을 공유한다.
function openPhaseModal(
  phase: PhaseDefinition,
  trigger: HTMLElement | null,
  historyMode: PhaseModalHistoryMode = "push",
): void {
  const previousFocus =
    activePhaseModalReturnFocus ?? trigger ?? (document.activeElement as HTMLElement | null);
  closeActiveNoteModal?.({ restoreFocus: false, syncHistory: false });
  closeActivePhaseModal?.({ restoreFocus: false, syncHistory: false });
  if (historyMode === "push") {
    updatePhaseQuery(phase.id, "push");
  }

  const overlay = createElement("div", "note-modal-overlay phase-modal-overlay");
  overlay.dataset.swipeIgnore = "";
  const dialog = createElement("div", "note-modal phase-modal");
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  const titleId = `phase-modal-title-${phase.id}`;
  dialog.setAttribute("aria-labelledby", titleId);

  const closeButton = createElement("button", "note-modal-close", "✕");
  closeButton.type = "button";
  closeButton.setAttribute("aria-label", "닫기");
  const scroll = createElement("div", "note-modal-scroll phase-modal-scroll");

  const meta = createElement("div", "phase-modal-meta");
  meta.append(
    createElement("span", "phase-number", `PHASE ${phase.id}`),
    createElement("span", "phase-status", phase.status),
  );
  const heading = createElement("h2", "note-modal-title phase-modal-title", phase.title);
  heading.id = titleId;
  const summary = createElement("p", "phase-modal-summary", phase.summary);

  const purpose = createElement("section", "phase-modal-section");
  purpose.append(
    createElement("h3", undefined, "목적"),
    createElement("p", undefined, phase.purpose),
  );

  const evidence = createElement("section", "phase-modal-section");
  evidence.append(createElement("h3", undefined, "검증과 증거"));
  const evidenceList = createElement("ul", "phase-modal-evidence-list");
  for (const entry of phase.evidence) {
    evidenceList.append(createPhaseEvidenceItem(entry));
  }
  evidence.append(evidenceList);

  const outcome = createElement("section", "phase-modal-section phase-modal-outcome");
  outcome.append(
    createElement("h3", undefined, "결과"),
    createElement("p", undefined, phase.outcome),
  );

  scroll.append(
    meta,
    heading,
    summary,
    purpose,
    createPhaseListSection("구현", phase.delivered),
    createPhaseListSection("안전 경계", phase.boundaries),
    evidence,
    outcome,
  );
  dialog.append(closeButton, scroll);
  overlay.append(dialog);
  document.body.append(overlay);

  const scrollLock = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  appRoot.setAttribute("aria-hidden", "true");
  appRoot.inert = true;
  activePhaseModalId = phase.id;
  activePhaseModalReturnFocus = previousFocus;

  const close = ({ restoreFocus = true, syncHistory = true }: PhaseModalCloseOptions = {}): void => {
    if (closeActivePhaseModal !== close) {
      return;
    }
    const closingPhaseId = activePhaseModalId;
    closeActivePhaseModal = null;
    activePhaseModalId = null;
    activePhaseModalReturnFocus = null;
    document.removeEventListener("keydown", onKeydown, true);
    overlay.remove();
    document.body.style.overflow = scrollLock;
    appRoot.removeAttribute("aria-hidden");
    appRoot.inert = false;
    if (restoreFocus) {
      previousFocus?.focus?.({ preventScroll: true });
    }
    if (syncHistory && closingPhaseId && phaseIdFromLocation() === closingPhaseId) {
      if (currentHistoryOwnsPhase(closingPhaseId)) {
        phaseHistoryBackPending = true;
        window.history.back();
      } else {
        updatePhaseQuery(null, "replace");
      }
    }
  };

  const focusable = (): HTMLElement[] =>
    Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    );
  const onKeydown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== "Tab") {
      return;
    }
    const items = focusable();
    if (items.length === 0) {
      event.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  closeButton.addEventListener("click", () => close());
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) {
      close();
    }
  });
  document.addEventListener("keydown", onKeydown, true);
  closeActivePhaseModal = close;
  window.requestAnimationFrame(() => closeButton.focus({ preventScroll: true }));
}

function syncPhaseModalFromLocation(): void {
  if (currentRoute() !== "/projects" || hasNoteQuery()) {
    closeActivePhaseModal?.({ syncHistory: false });
    if (hasPhaseQuery()) {
      updatePhaseQuery(null, "replace");
    }
    return;
  }
  if (!hasPhaseQuery()) {
    closeActivePhaseModal?.({ syncHistory: false });
    return;
  }
  const phaseId = phaseIdFromLocation() ?? "";
  const phase = phaseDefinitionsById.get(phaseId);
  if (!phase) {
    closeActivePhaseModal?.({ syncHistory: false });
    updatePhaseQuery(null, "replace");
    return;
  }
  if (activePhaseModalId === phase.id) {
    return;
  }
  const trigger = document.querySelector<HTMLElement>(`[data-phase-id="${phase.id}"]`);
  openPhaseModal(phase, trigger, "none");
}

function attachNoteOpener(card: HTMLElement, note: PublicNote): HTMLButtonElement {
  const openButton = createElement("button", "note-open-button", note.title);
  openButton.type = "button";
  openButton.dataset.noteId = note.id;
  openButton.setAttribute("aria-haspopup", "dialog");
  openButton.addEventListener("click", () => openNoteModal(note, openButton));
  // 카드 어디를 눌러도 열리게 하되, 태그·링크 등 다른 인터랙션은 방해하지 않는다.
  card.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("button, a")) {
      return;
    }
    openNoteModal(note, openButton);
  });
  return openButton;
}

function createNoteCard(note: PublicNote, recordNumber: number): HTMLElement {
  const article = createElement("article", "note-entry");
  const meta = createElement("p", "note-meta");
  const displayDate = note.published_at ?? note.updated;
  const time = createElement("time", undefined, formatDate(displayDate));
  time.dateTime = displayDate;
  meta.append(time, document.createTextNode(` · ${note.state}`));
  const title = createElement("h3");
  const openButton = attachNoteOpener(article, note);
  title.append(createElement("span", "note-number", String(recordNumber).padStart(2, "0")), openButton);
  article.append(meta, title);

  const tags = createElement("div", "tag-list");
  for (const tag of note.tags) {
    tags.append(createElement("span", "tag", `#${tag}`));
  }
  article.append(tags, createElement("p", "note-excerpt", noteExcerpt(note)));
  return article;
}

// 태그 패널이 열린 채 다른 화면으로 넘어가도 스크롤 잠금이 남지 않게 render()에서 닫는다.
let archiveTagPanelCleanup: (() => void) | null = null;

function createPublicArchive(): HTMLElement {
  const initialLimit = 2;
  const section = createElement("section", "content-section archive-section");
  section.id = "public-notes";
  section.tabIndex = -1;
  const project = gardenProject();
  section.append(
    createSectionHeading(
      "APPROVED PUBLIC RECORDS",
      project ? `${project.title} 관련 기록` : "공개된 기록",
      project
        ? `관련 기록 ${project.related_records.length}편`
        : "승인 증적을 가진 공개 콘텐츠만 표시됩니다. 아직 자라지 않은 생각을 채우기 위해 가짜 기록을 만들지 않습니다.",
    ),
  );
  if (project) {
    section.append(createRouteLink("/garden", "프로젝트 필터 해제", "text-link project-filter-clear", "#public-notes"));
  }
  const relatedIds = new Set(project?.related_records);
  const archiveNotes = project ? publicContent.notes.filter((note) => relatedIds.has(note.id)) : publicContent.notes;
  if (project && archiveNotes.length === 0) {
    section.append(createElement("p", "section-description", "이 프로젝트에 연결된 공개 기록이 없습니다."));
    return section;
  }

  if (publicContent.notes.length === 0) {
    const empty = createElement("div", "seed-state");
    const signal = createElement("div", "seed-signal");
    signal.append(createElement("span", "seed-count", "0"), createElement("span", undefined, "approved records"));
    const copy = createElement("div", "seed-copy");
    copy.append(
      createElement("p", "eyebrow", "SEED STATE"),
      createElement("h3", undefined, "첫 씨앗은 아직 공개되지 않았습니다."),
      createElement(
        "p",
        undefined,
        "기록이 비어 있는 것은 실패가 아니라 약속입니다. 검토와 승인이 끝난 콘텐츠만 이 정원에 나타납니다.",
      ),
      createRouteLink("/lab", "Lab의 진행 중 실험 보기", "text-link"),
    );
    empty.append(signal, copy);
    section.append(empty);
    return section;
  }

  // 기록이 늘어나거나 태그 필터를 걸어도 번호가 바뀌지 않도록, 가장 오래된 기록을 01번으로 고정한다.
  const recordNumbers = publicRecordNumbers(publicContent.notes);
  // 프로젝트에서 들어온 경우에도 집계는 archiveNotes 범위 안에서만 한다.
  const tagCounts = new Map<string, number>();
  for (const note of archiveNotes) {
    for (const tag of note.tags) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }
  }
  const tags = sortTagsForPicker([...tagCounts.keys()]);

  const filterBar = createElement("div", "archive-filter-bar");
  filterBar.dataset.swipeIgnore = "";
  const trigger = createElement("button", "archive-tag-trigger");
  trigger.type = "button";
  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-controls", "archive-tag-panel");
  const triggerLabel = createElement("span", "archive-tag-trigger-label");
  const triggerCaret = createElement("span", "archive-tag-trigger-caret", "▾");
  triggerCaret.setAttribute("aria-hidden", "true");
  trigger.append(triggerLabel, triggerCaret);
  const count = createElement("span", "archive-filter-count");
  count.setAttribute("aria-live", "polite");
  const reset = createElement("button", "archive-filter-reset", "초기화");
  reset.type = "button";

  const panel = createElement("div", "archive-tag-panel");
  panel.id = "archive-tag-panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "기록 태그 선택");
  panel.tabIndex = -1;
  panel.hidden = true;
  const panelHeader = createElement("div", "archive-tag-panel-header");
  const panelClose = createElement("button", "archive-tag-panel-close", "닫기");
  panelClose.type = "button";
  panelHeader.append(createElement("p", "archive-tag-panel-title", "태그 선택"), panelClose);
  const search = createElement("input", "archive-tag-search");
  search.type = "search";
  search.placeholder = "태그 검색";
  search.setAttribute("aria-label", "태그 검색");
  search.autocomplete = "off";
  search.spellcheck = false;
  const options = createElement("ul", "archive-tag-options");
  options.setAttribute("aria-label", "태그 목록");
  const emptyOptions = createElement("p", "archive-tag-empty", "일치하는 태그가 없습니다.");
  emptyOptions.hidden = true;
  panel.append(panelHeader, search, options, emptyOptions);
  const backdrop = createElement("div", "archive-tag-backdrop");
  backdrop.hidden = true;
  backdrop.dataset.swipeIgnore = "";
  filterBar.append(trigger, count, reset, backdrop, panel);

  const results = createElement("div", "note-list");
  results.id = "public-note-list";
  results.setAttribute("aria-live", "polite");
  const toggle = createElement("button", "archive-toggle");
  toggle.type = "button";
  toggle.setAttribute("aria-controls", results.id);
  let activeTag = "all";
  let expanded = Boolean(project);

  const optionButtons: HTMLButtonElement[] = [];
  for (const tag of ["all", ...tags]) {
    const item = createElement("li");
    const button = createElement("button", "archive-tag-option");
    button.type = "button";
    button.dataset.tag = tag;
    button.append(
      createElement("span", "archive-tag-option-name", tag === "all" ? "전체" : `#${tag}`),
      createElement(
        "span",
        "archive-tag-option-count",
        `${tag === "all" ? archiveNotes.length : (tagCounts.get(tag) ?? 0)}편`,
      ),
    );
    button.addEventListener("click", () => selectTag(tag));
    item.append(button);
    options.append(item);
    optionButtons.push(button);
  }

  const renderResults = (): void => {
    const filteredNotes =
      activeTag === "all" ? archiveNotes : archiveNotes.filter((note) => note.tags.includes(activeTag));
    // 태그를 고르면 관련 글을 한 번에 모두 보여 준다. 접기는 기본 목록에만 적용한다.
    const showAll = expanded || activeTag !== "all";
    const visibleNotes = showAll ? filteredNotes : filteredNotes.slice(0, initialLimit);
    results.replaceChildren(
      ...visibleNotes.map((note) => createNoteCard(note, recordNumbers.get(note.id) ?? 0)),
    );
    const remaining = Math.max(filteredNotes.length - initialLimit, 0);
    toggle.hidden = activeTag !== "all" || remaining === 0;
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.textContent = expanded ? "기록 접기" : `기록 ${remaining}개 더 보기`;
    triggerLabel.textContent = activeTag === "all" ? "태그 선택" : `#${activeTag}`;
    trigger.setAttribute(
      "aria-label",
      activeTag === "all" ? "태그 선택" : `선택한 태그 #${activeTag}, 태그 바꾸기`,
    );
    trigger.dataset.active = String(activeTag !== "all");
    count.textContent =
      activeTag === "all" ? `전체 ${archiveNotes.length}편` : `관련 글 ${filteredNotes.length}편`;
    reset.hidden = activeTag === "all";
    for (const button of optionButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.tag === activeTag));
    }
  };

  const sheetQuery = window.matchMedia("(max-width: 640px)");
  let scrollLock: string | null = null;
  const syncSheetToViewport = (): void => {
    // 모바일 검색 키보드가 올라오면 보이는 영역(visualViewport) 바로 위에 패널을 붙인다.
    const viewport = window.visualViewport;
    if (!viewport) {
      return;
    }
    const hiddenBelow = Math.max(window.innerHeight - viewport.height - viewport.offsetTop, 0);
    panel.style.setProperty("--archive-sheet-bottom", `${Math.round(hiddenBelow)}px`);
    panel.style.setProperty("--archive-sheet-viewport", `${Math.round(viewport.height)}px`);
  };

  // 바깥을 누르면 닫는다. 모바일 배경막은 click에서 닫아야 아래 카드가 함께 눌리지 않는다.
  const isOutside = (target: EventTarget | null): boolean =>
    target instanceof Node && !panel.contains(target) && !trigger.contains(target) && target !== backdrop;
  const onDocumentPointerDown = (event: PointerEvent): void => {
    if (isOutside(event.target)) {
      closePanel({ restoreFocus: false });
    }
  };
  const onPanelFocusOut = (event: FocusEvent): void => {
    if (isOutside(event.relatedTarget)) {
      closePanel({ restoreFocus: false });
    }
  };
  const onPanelKeydown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closePanel();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
      return;
    }
    const visible = optionButtons.filter((button) => !button.parentElement?.hidden);
    if (visible.length === 0) {
      return;
    }
    event.preventDefault();
    const index = visible.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next =
      index < 0 ? (step > 0 ? visible[0] : visible[visible.length - 1]) : visible[(index + step + visible.length) % visible.length];
    next.focus();
  };

  function openPanel(): void {
    if (!panel.hidden) {
      return;
    }
    archiveTagPanelCleanup?.();
    search.value = "";
    filterOptions();
    panel.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    panel.addEventListener("keydown", onPanelKeydown);
    panel.addEventListener("focusout", onPanelFocusOut);
    document.addEventListener("pointerdown", onDocumentPointerDown, true);
    if (sheetQuery.matches) {
      backdrop.hidden = false;
      // 패널 안을 스크롤할 때 뒤의 기록 목록이 따라 움직이지 않게 잠근다.
      scrollLock = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      syncSheetToViewport();
      window.visualViewport?.addEventListener("resize", syncSheetToViewport);
      window.visualViewport?.addEventListener("scroll", syncSheetToViewport);
    }
    archiveTagPanelCleanup = () => closePanel({ restoreFocus: false });
    const selected = optionButtons.find((button) => button.dataset.tag === activeTag);
    selected?.scrollIntoView({ block: "nearest" });
    // 모바일에서는 키보드가 목록을 가리지 않도록 검색창 대신 패널에 포커스를 둔다.
    (sheetQuery.matches ? panel : search).focus({ preventScroll: true });
  }

  function closePanel({ restoreFocus = true }: { restoreFocus?: boolean } = {}): void {
    if (panel.hidden) {
      return;
    }
    panel.hidden = true;
    backdrop.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    panel.removeEventListener("keydown", onPanelKeydown);
    panel.removeEventListener("focusout", onPanelFocusOut);
    document.removeEventListener("pointerdown", onDocumentPointerDown, true);
    window.visualViewport?.removeEventListener("resize", syncSheetToViewport);
    window.visualViewport?.removeEventListener("scroll", syncSheetToViewport);
    if (scrollLock !== null) {
      document.body.style.overflow = scrollLock;
      scrollLock = null;
    }
    archiveTagPanelCleanup = null;
    if (restoreFocus) {
      trigger.focus({ preventScroll: true });
    }
  }

  function filterOptions(): void {
    const query = search.value.trim().replace(/^#/, "").toLocaleLowerCase("ko");
    let shown = 0;
    for (const button of optionButtons) {
      const tag = button.dataset.tag ?? "";
      const match = query === "" || (tag !== "all" && tag.toLocaleLowerCase("ko").includes(query));
      (button.parentElement as HTMLElement).hidden = !match;
      shown += match ? 1 : 0;
    }
    emptyOptions.hidden = shown > 0;
  }

  function selectTag(tag: string): void {
    activeTag = tag;
    expanded = Boolean(project);
    renderResults();
    closePanel();
  }

  trigger.addEventListener("click", () => (panel.hidden ? openPanel() : closePanel()));
  panelClose.addEventListener("click", () => closePanel());
  backdrop.addEventListener("click", () => closePanel());
  search.addEventListener("input", filterOptions);
  search.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      const first = optionButtons.find((button) => !button.parentElement?.hidden);
      if (first) {
        selectTag(first.dataset.tag ?? "all");
      }
    }
  });
  reset.addEventListener("click", () => {
    activeTag = "all";
    expanded = Boolean(project);
    renderResults();
    trigger.focus({ preventScroll: true });
  });
  toggle.addEventListener("click", () => {
    expanded = !expanded;
    renderResults();
  });
  section.append(filterBar, results, toggle);
  renderResults();
  return section;
}

// 태그 고르기 목록은 가나다순 다음 알파벳순으로 보여 준다.
function sortTagsForPicker(tags: string[]): string[] {
  const hangul = /^[가-힣ㄱ-ㆎ]/;
  return [...tags].sort((a, b) => {
    const aHangul = hangul.test(a);
    if (aHangul !== hangul.test(b)) {
      return aHangul ? -1 : 1;
    }
    return a.localeCompare(b, aHangul ? "ko" : "en");
  });
}

function renderGarden(): HTMLElement {
  const page = createElement("div", "page page--garden");
  page.append(
    createHero({
      routeName: "garden",
      kicker: "CORCOIDUM GARDEN",
      title: "돌봄으로 자라는\n지식의 정원",
      description:
        "완성된 정답보다 사람의 검토를 거친 생각이 자라는 곳입니다. 기록은 속도가 아니라 책임으로 공개됩니다.",
      scene: "garden",
      imageAlt: "씨앗에서 빛의 가지가 뻗어 자라는 Garden 장식. 마우스를 올리면 가지 끝까지 자라 꽃눈이 켜진다.",
      actions: [
        { label: "공개 기록 보기", href: "#public-notes", style: "primary" },
        { label: "Lab으로 이어가기", href: "/lab", style: "secondary" },
      ],
      note: "Garden에는 approved 또는 published 상태의 비식별 콘텐츠만 나타납니다.",
    }),
    createLifecycle(),
    createPublicArchive(),
  );
  return page;
}

let activeAnswerRequest: AbortController | null = null;

function cancelAnswerRequest(): void {
  activeAnswerRequest?.abort();
  activeAnswerRequest = null;
}

function createWikiSearch(): HTMLElement {
  const section = createElement("section", "content-section wiki-search-section");
  section.id = "wiki-search";
  section.tabIndex = -1;
  section.append(
    createSectionHeading(
      "TRY THE LIVE EXPERIMENT",
      "공개 위키 검색, 직접 써보세요",
      "기본 검색은 브라우저 안에서만 실행됩니다. AI 답변 생성을 직접 선택한 경우에만 질문과 관련 승인 공개 출처가 OpenAI로 전송되며, 근거가 없으면 생성하지 않습니다.",
    ),
  );

  const form = createElement("form", "wiki-search-form");
  const input = createElement("input", "wiki-search-input");
  input.type = "search";
  input.placeholder = "예: 403, 자동화, 정원";
  input.maxLength = 200;
  input.setAttribute("aria-label", "공개 기록 검색어");
  const searchButton = createElement("button", "action-link action-link--primary", "근거 검색");
  searchButton.type = "submit";
  const answerButton = createElement("button", "action-link action-link--secondary", "AI 답변 생성");
  answerButton.type = "button";
  form.append(input, searchButton, answerButton);

  const privacyNotice = createElement(
    "p",
    "wiki-ai-notice",
    "AI 답변에는 개인·환자·직원 정보를 입력하지 마세요. 이 기능은 공개 승인 기록의 운영·학습 내용을 요약하며 의료 판단을 대신하지 않습니다.",
  );

  const results = createElement("div", "wiki-search-results");
  results.setAttribute("aria-live", "polite");
  const answerPanel = createElement("section", "wiki-answer-panel");
  answerPanel.setAttribute("aria-live", "polite");

  const renderResults = (): number => {
    const queryTokens = tokenize(input.value);
    results.replaceChildren();
    if (queryTokens.length === 0) {
      return 0;
    }
    const ranked = searchPublicNotes(publicContent, input.value, 5);
    if (ranked.length === 0) {
      results.append(
        createElement(
          "p",
          "wiki-search-empty",
          "일치하는 승인된 공개 출처가 없습니다. 이 검색은 추측하지 않고 근거만 보여 줍니다.",
        ),
      );
      return 0;
    }
    for (const { note, excerpt } of ranked) {
      const item = createElement("article", "wiki-search-result");
      const meta = createElement("p", "note-meta");
      const displayDate = note.published_at ?? note.updated;
      const time = createElement("time", undefined, formatDate(displayDate));
      time.dateTime = displayDate;
      meta.append(time, document.createTextNode(` · ${note.state}`));
      const title = createElement("h3");
      title.append(attachNoteOpener(item, note));
      item.append(meta, title, createElement("p", "wiki-search-excerpt", excerpt));
      const tagList = createElement("div", "tag-list");
      for (const tag of note.tags) {
        tagList.append(createElement("span", "tag", `#${tag}`));
      }
      item.append(tagList);
      results.append(item);
    }
    results.append(createRouteLink("/garden", "Garden에서 전체 기록 보기", "text-link"));
    return ranked.length;
  };

  const renderAnswer = (payload: AnswerApiResponse): void => {
    const label = payload.mode === "generated" ? "GROUNDED AI ANSWER" : "SAFE RETRIEVAL FALLBACK";
    const heading = payload.mode === "generated" ? "승인된 근거로 생성한 답변" : "생성하지 않고 근거만 표시합니다";
    const sourceList = createElement("ul", "wiki-answer-sources");
    for (const source of payload.sources) {
      sourceList.append(createElement("li", undefined, `${source.title} [${source.id}]`));
    }
    answerPanel.replaceChildren(
      createElement("p", "eyebrow", label),
      createElement("h3", undefined, heading),
      createElement("p", "wiki-answer-copy", payload.answer),
      sourceList,
    );
  };

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    renderResults();
  });
  const setPending = (pending: boolean): void => {
    answerButton.disabled = pending;
    answerButton.textContent = pending ? "생성 중…" : "AI 답변 생성";
  };
  input.addEventListener("input", () => {
    cancelAnswerRequest();
    setPending(false);
    answerPanel.replaceChildren();
    renderResults();
  });
  answerButton.addEventListener("click", async () => {
    const query = input.value.trim();
    answerPanel.replaceChildren();
    if (!query || renderResults() === 0) {
      answerPanel.append(createElement("p", "wiki-search-empty", "먼저 근거가 있는 검색어를 입력해 주세요."));
      return;
    }
    const request = new AbortController();
    activeAnswerRequest = request;
    setPending(true);
    try {
      const response = await fetch("/api/answer", {
        signal: request.signal,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      });
      if (!response.ok) {
        throw new Error(`answer API returned ${response.status}`);
      }
      const answer = (await response.json()) as AnswerApiResponse;
      if (activeAnswerRequest === request) renderAnswer(answer);
    } catch {
      if (activeAnswerRequest !== request) return;
      answerPanel.append(
        createElement(
          "p",
          "wiki-search-empty",
          "생성 계층에 연결할 수 없습니다. 위의 retrieval 검색 결과는 계속 확인할 수 있습니다.",
        ),
      );
    } finally {
      if (activeAnswerRequest === request) {
        activeAnswerRequest = null;
        setPending(false);
      }
    }
  });
  section.append(form, privacyNotice, results, answerPanel);
  return section;
}

function renderLab(): HTMLElement {
  // 실험 원장이 로드맵보다 뒤처지지 않도록, 최신 Phase의 상태는 Projects와 같은 정의에서 읽는다.
  // 정의를 찾지 못하면 그 행만 빠지고 나머지 원장은 계속 읽힌다. 공개 route 하나를
  // 통째로 잃는 것보다 낫고, 누락 자체는 회귀 테스트가 배포 전에 잡는다.
  const livingValuesPhase = phaseDefinitionsById.get("9");
  const fieldCaseStudyPhase = phaseDefinitionsById.get("10");
  const page = createElement("div", "page page--lab");
  page.append(
    createHero({
      routeName: "lab",
      kicker: "CORCOIDUM LAB",
      title: "작게 만들고,\n정직하게 검증하며\n계속 배운다.",
      description:
        "완벽해진 뒤 시작하지 않습니다. 합성 데이터와 작은 가설로 실험하고, 실패와 변경의 이유까지 다음 배움으로 남깁니다.",
      scene: "lab",
      imageAlt: "물결이 퍼지는 점의 장을 그린 Lab 장식. 마우스가 둘째 물결을 만들면 두 물결이 만나 간섭 무늬가 생긴다.",
      actions: [
        { label: "현재 실험 보기", href: "#experiments", style: "primary" },
        { label: "검색 직접 써보기", href: "#wiki-search", style: "secondary" },
      ],
      note: "실제 환자·직원 데이터 없이, 합성 예시와 공개 승인 데이터만 사용합니다.",
    }),
  );

  const experiments = createElement("section", "content-section experiments-section");
  experiments.id = "experiments";
  experiments.tabIndex = -1;
  experiments.append(
    createSectionHeading(
      "LEARNING IN PUBLIC, SAFELY",
      "지금 검증하는 것",
      "각 실험은 기능 목록보다 질문, 검증 방법, 배운 점을 중심으로 기록합니다.",
    ),
  );
  const ledger = createElement("div", "experiment-ledger");
  for (const experiment of [
    {
      phase: "PHASE 3–4",
      status: "VALIDATED",
      title: "Publishing Gate",
      question: "승인되지 않은 기록이 공개 빌드로 넘어가지 않게 할 수 있는가?",
      result: "metadata·민감 패턴·review 증적을 검사하고 승인된 index만 정적 사이트에 전달합니다.",
    },
    {
      phase: "PHASE 6",
      status: "VERIFIED",
      title: "Automation & Discord",
      question: "배포와 운영 상태를 민감 정보 없이 전달할 수 있는가?",
      result: "비식별 상태 보고와 선택적 Discord 알림을 실제 workflow에서 검증했습니다.",
    },
    {
      phase: "PHASE 7 · 8A",
      status: "LIVE",
      title: "Public Wiki Retrieval",
      question: "승인된 공개 지식만 검색하고 출처를 함께 보여 줄 수 있는가?",
      result: "외부 LLM 호출 없이 정적 public index를 검색하는 retrieval-only 검색을 이 페이지 아래에서 직접 쓸 수 있습니다.",
    },
    {
      phase: "PHASE 8B",
      status: "LIVE",
      title: "Grounded Answer Layer",
      question: "어떤 provider와 비용·외부 전송 경계가 이 세계관에 맞는가?",
      result: "ADR-0003에 따라 승인된 공개 근거와 질문만 OpenAI Responses API에 전달하며, 비용·남용 방어와 인용 검증을 코드로 강제합니다.",
    },
    {
      phase: "KNOWLEDGE MAP",
      status: "LIVE",
      title: "Public Knowledge Graph",
      question: "자동 추론 없이, 사람이 선언한 관계만으로 지식 지도가 쓸모 있는가?",
      result:
        "ADR-0004·0007에 따라 frontmatter에 사람이 직접 선언한 관계만 edge가 됩니다. Map은 결정론적 graph.json을 읽기만 하며, 연결이 없는 기록도 숨기지 않습니다.",
    },
    ...(livingValuesPhase
      ? [
          {
            phase: `PHASE ${livingValuesPhase.id}`,
            status: livingValuesPhase.status,
            title: livingValuesPhase.title,
            question: "가치를 슬로건이 아니라 승인된 기록으로 증명할 수 있는가?",
            result:
              "네 가치 모두 승인·발행 증적을 갖춘 기록이 최소 기준인 3편 이상 쌓인 것을 확인했습니다. Garden의 가치 태그와 각 가치 공간에서 직접 열람할 수 있습니다.",
          },
        ]
      : []),
    ...(fieldCaseStudyPhase
      ? [
          {
            phase: `PHASE ${fieldCaseStudyPhase.id}`,
            status: fieldCaseStudyPhase.status,
            title: fieldCaseStudyPhase.title,
            question: "현장에서 관찰한 부담을, 환자 정보 없이 공개할 수 있는 사례로 만들 수 있는가?",
            result:
              "관찰·경계·검증·연결 네 단계를 각각 승인 기록으로 남기는 중입니다. 공개물은 합성 데이터만 쓰고 실제 데이터는 로컬 경계 안에 둡니다.",
          },
        ]
      : []),
  ]) {
    const row = createElement("article", "experiment-row");
    const meta = createElement("div", "experiment-meta");
    meta.append(
      createElement("span", "experiment-phase", experiment.phase),
      createElement("span", "experiment-status", experiment.status),
    );
    const copy = createElement("div", "experiment-copy");
    copy.append(
      createElement("h3", undefined, experiment.title),
      createElement("p", "experiment-question", experiment.question),
      createElement("p", "experiment-result", experiment.result),
    );
    row.append(meta, copy);
    ledger.append(row);
  }
  experiments.append(ledger);

  const principles = createElement("section", "content-section lab-principles");
  principles.append(
    createSectionHeading(
      "THE LAB DISCIPLINE",
      "실험을 대하는 세 가지 태도",
      "작은 기술일수록 왜 만들었고 무엇을 확인했는지 분명하게 남깁니다.",
    ),
  );
  const principleList = createElement("div", "principle-list");
  for (const [index, title, body] of [
    ["01", "Synthetic first", "민감한 현실 데이터를 가져오기 전에 합성 예시로 경계를 검증합니다."],
    ["02", "Evidence over confidence", "느낌보다 테스트, 변경 이력, 출처가 판단을 뒷받침하게 합니다."],
    ["03", "Human approval", "자동화가 제안할 수는 있어도 공개와 중요한 결정은 사람이 책임집니다."],
  ]) {
    const item = createElement("article", "principle-item");
    item.append(createElement("span", "step-index", index), createElement("h3", undefined, title), createElement("p", undefined, body));
    principleList.append(item);
  }
  principles.append(principleList);
  page.append(experiments, createWikiSearch(), principles);
  return page;
}

function renderGraph(): HTMLElement {
  const page = createElement("div", "page page--graph");
  page.append(
    createHero({
      routeName: "graph",
      kicker: "PUBLIC KNOWLEDGE MAP",
      title: "사람이 검토한 연결을\n읽기 전용 지도로 봅니다.",
      description:
        "승인된 공개 기록과 프로젝트를 사람이 선언한 관계로 탐색합니다. 자동 추론이나 비공개 지식은 이 지도에 들어오지 않습니다.",
      scene: "graph",
      imageAlt: "빛나는 점들이 선으로 이어진 연결망을 그린 Map 장식. 마우스를 올리면 선이 밝아지고 빛이 선을 따라 흐른다.",
      actions: [
        { label: "연결 지도 보기", href: "#knowledge-map", style: "primary" },
        { label: "Garden 기록 보기", href: "/garden", style: "secondary" },
      ],
      note: "이 화면은 content/public/graph.json을 읽을 뿐이며 관계를 추가하거나 수정하지 않습니다.",
    }),
  );

  const mapSection = createElement("section", "content-section knowledge-map-section");
  mapSection.id = "knowledge-map";
  mapSection.tabIndex = -1;
  mapSection.append(
    createSectionHeading(
      "APPROVED CONNECTIONS ONLY",
      "공개 기록이 어떤 생각에서 이어졌는지 살펴보세요.",
      "화살표는 사람이 선언한 관계의 방향을 보존합니다. related_to만 양방향 의미로 읽으며, 연결이 없는 기록도 숨기지 않습니다.",
    ),
    createKnowledgeMap({
      graph: publicGraph,
      notes: publicContent.notes,
      onOpenNote: (note, trigger) => openNoteModal(note, trigger),
      createProjectLink: createProjectGraphLink,
    }),
  );
  page.append(mapSection);
  return page;
}

function createProjectGrid(): HTMLElement {
  const section = createElement("section", "content-section project-section");
  section.id = "public-projects";
  section.tabIndex = -1;
  const heading = createElement("header", "section-heading");
  const title = createElement("h2", undefined, "공개 프로젝트");
  title.id = "public-projects-title";
  section.setAttribute("aria-labelledby", title.id);
  heading.append(title);
  section.append(heading);
  if (!publicProjects.projects.length) {
    section.append(createElement("p", "section-description", "공개된 프로젝트가 없습니다."));
    return section;
  }

  const grid = createElement("div", "project-grid");
  for (const project of publicProjects.projects) {
    const card = createElement("article", "project-card");
    card.id = `project-${project.id}`;
    card.tabIndex = -1;
    const status = createElement("span", "project-status", project.project_status);
    status.dataset.status = project.project_status;
    const updated = createElement("time", undefined, formatDate(project.updated));
    updated.dateTime = project.updated;
    const date = createElement("span", undefined, "마지막 갱신 ");
    date.append(updated);
    const meta = createElement("p", "project-meta");
    meta.append(status, date);
    card.append(meta, createElement("h3", undefined, project.title));
    for (const [label, value] of [["문제", project.problem], ["범위", project.boundary], ["다음 단계", project.next_step]]) {
      if (value) {
        const line = createElement("p", "project-detail");
        line.append(createElement("strong", undefined, label), document.createTextNode(` ${value}`));
        card.append(line);
      }
    }
    const links = createElement("div", "project-links");
    links.append(createRouteLink(
      "/garden", `관련 기록 ${project.related_records.length}편`, "text-link", `?project=${project.id}#public-notes`,
    ));
    card.append(links);
    grid.append(card);
  }
  section.append(grid);
  return section;
}

function renderProjects(): HTMLElement {
  const page = createElement("div", "page page--projects");
  page.append(
    createHero({
      routeName: "projects",
      kicker: "CORCOIDUM PROJECTS",
      title: "사람을 위한\n시스템을 증거와 함께\n세상에 연결한다.",
      description:
        "기술 자체보다 누구의 어떤 부담을 줄였는지, 어떤 안전 경계를 지켰는지, 무엇으로 검증했는지를 보여 줍니다.",
      scene: "projects",
      imageAlt: "흩어져 떠다니는 점들을 그린 Projects 장식. 마우스를 올리면 점들이 제자리를 찾아 계단 모양의 구조로 정렬된다.",
      actions: [
        { label: "공개 프로젝트 보기", href: "#public-projects", style: "primary" },
        { label: "Phase 여정 보기", href: "#roadmap", style: "secondary" },
      ],
      note: "공개 가능한 코드·문서·검증 결과만 포트폴리오 증거로 사용합니다.",
    }),
    createProjectGrid(),
  );

  const caseStudy = createElement("section", "content-section case-study");
  caseStudy.id = "case-study";
  caseStudy.tabIndex = -1;
  caseStudy.append(
    createSectionHeading(
      "FEATURED CASE STUDY",
      "CORCOIDUM OS",
      "현장의 경험과 다시 시작한 배움을, 안전한 지식·작은 자동화·공개 가능한 소프트웨어로 연결하는 1인용 운영체제입니다.",
    ),
  );
  const story = createElement("div", "case-story");
  for (const [label, title, body] of [
    ["THE FRICTION", "복잡한 도구와 흩어진 맥락", "지식, 개발, 자동화, 공개가 서로 다른 곳에 흩어지면 사람은 연결보다 도구 관리에 더 많은 에너지를 씁니다."],
    ["THE SYSTEM", "관찰에서 공개까지 하나의 흐름", "Vault 경계, metadata, review gate, 정적 UI, Discord 운영 보고, retrieval-only 검색을 단계적으로 연결했습니다."],
    ["THE HUMAN OUTCOME", "안전하게 다시 쓰이는 경험", "민감한 현장 정보는 로컬에 남기고, 검토된 통찰과 구현 증거만 재사용할 수 있는 구조를 만들었습니다."],
  ]) {
    const item = createElement("article", "case-story-item");
    item.append(
      createElement("p", "eyebrow", label),
      createElement("h3", undefined, title),
      createElement("p", undefined, body),
    );
    story.append(item);
  }
  const evidence = createElement("div", "evidence-links");
  evidence.append(
    createExternalLink("https://github.com/corcoidum/ccdos", "GitHub 저장소", "action-link action-link--primary"),
    createExternalLink(
      "https://github.com/corcoidum/ccdos/tree/main/docs/architecture",
      "Architecture 문서",
      "action-link action-link--secondary",
    ),
  );
  caseStudy.append(story, evidence);

  const buildHistory = createElement("section", "site-build-history");
  const historyHeading = createElement("header", "content-section section-heading");
  const historyTitle = createElement("h2", undefined, "이 사이트를 만든 과정");
  historyTitle.id = "site-build-history-title";
  historyHeading.append(historyTitle);
  buildHistory.setAttribute("aria-labelledby", historyTitle.id);

  const roadmap = createElement("section", "content-section roadmap-section");
  roadmap.id = "roadmap";
  roadmap.tabIndex = -1;
  roadmap.append(
    createSectionHeading(
      "BUILDING IN PHASES",
      "작게 세우고, 검증하며 확장한 여정",
      "완료한 단계와 아직 결정하지 않은 다음 단계를 같은 언어로 투명하게 보여 줍니다.",
      "h3",
    ),
  );
  const timeline = createElement("ol", "phase-timeline");
  for (const phase of phaseDefinitions) {
    const item = createElement("li", "phase-item");
    item.dataset.phaseId = phase.id;
    const footer = createElement("div", "phase-item-footer");
    const detailButton = createElement("button", "phase-detail-button", "자세히 보기");
    detailButton.type = "button";
    detailButton.dataset.phaseId = phase.id;
    detailButton.setAttribute("aria-label", `Phase ${phase.id} ${phase.title} 자세히 보기`);
    detailButton.setAttribute("aria-haspopup", "dialog");
    detailButton.addEventListener("click", () => openPhaseModal(phase, detailButton));
    footer.append(createElement("span", "phase-status", phase.status), detailButton);
    item.append(
      createElement("span", "phase-number", `PHASE ${phase.id}`),
      createElement("h3", undefined, phase.title),
      createElement("p", undefined, phase.summary),
      footer,
    );
    timeline.append(item);
  }
  roadmap.append(timeline, createPhaseLegend());
  buildHistory.append(historyHeading, roadmap);
  page.append(caseStudy, buildHistory);
  return page;
}

function createPhaseLegend(): HTMLElement {
  const legend = createElement("aside", "phase-legend");
  legend.setAttribute("aria-label", "Phase 상태 범례");
  legend.append(
    createElement("p", "phase-legend-title", "STATUS LEGEND · 검증의 깊이"),
    createElement(
      "p",
      "phase-legend-intro",
      "상태는 완료 여부가 아니라 어디까지 확인했는지를 보여 줍니다. 오른쪽으로 갈수록 검증이 깊어집니다.",
    ),
  );
  const list = createElement("dl", "phase-legend-grid");
  for (const [label, depth, description] of [
    ["GROWING", 0, "지금 진행 중입니다. 검증은 기록이 쌓인 뒤에 옵니다."],
    ["PASSED", 1, "규칙과 문서가 검사를 통과했습니다."],
    ["VALIDATED", 2, "자동화가 그 규칙을 강제하는지 테스트로 확인했습니다."],
    ["VERIFIED", 3, "실제 운영 환경에서 동작을 확인했습니다."],
    ["LIVE", 4, "지금도 서비스로 운영되고 있습니다."],
  ] as const) {
    const item = createElement("div", "phase-legend-item");
    const term = createElement("dt");
    const meter = createElement("span", "legend-depth");
    meter.setAttribute("aria-hidden", "true");
    for (let step = 1; step <= 4; step += 1) {
      meter.append(createElement("span", step <= depth ? "depth-step is-filled" : "depth-step"));
    }
    term.append(meter, createElement("span", "legend-label", label));
    item.append(term, createElement("dd", undefined, description));
    list.append(item);
  }
  legend.append(list);
  return legend;
}

function pageFor(route: Route): HTMLElement {
  const pages: Record<Route, () => HTMLElement> = {
    "/os": renderOs,
    "/garden": renderGarden,
    "/lab": renderLab,
    "/projects": renderProjects,
    "/graph": renderGraph,
    "/hope": () => renderValueSpace(valueSpaces[0]),
    "/trust": () => renderValueSpace(valueSpaces[1]),
    "/mercy": () => renderValueSpace(valueSpaces[2]),
    "/love": () => renderValueSpace(valueSpaces[3]),
  };
  return pages[route]();
}

function createBrandLogo(size: number): HTMLImageElement {
  const logo = createElement("img", "brand-logo");
  logo.src = "/assets/logo.png";
  logo.alt = "";
  logo.width = size;
  logo.height = size;
  return logo;
}

let livingValuesDrawerCleanup: (() => void) | null = null;

function createLivingValuesDrawer(route: Route): { trigger: HTMLButtonElement; drawer: HTMLElement } {
  const trigger = createElement("button", "living-values-trigger");
  trigger.type = "button";
  trigger.setAttribute("aria-controls", "living-values-drawer");
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-label", "가치 공간 메뉴 열기");

  const drawer = createElement("aside", "living-values-drawer");
  drawer.id = "living-values-drawer";
  drawer.setAttribute("aria-hidden", "true");
  drawer.setAttribute("aria-labelledby", "living-values-drawer-title");
  drawer.inert = true;

  const header = createElement("div", "living-values-drawer-header");
  const headingGroup = createElement("div");
  const heading = createElement("h2", undefined, "가치의 문을 열어 기록으로 들어갑니다.");
  heading.id = "living-values-drawer-title";
  headingGroup.append(
    createElement("p", "eyebrow", "LIVING VALUES"),
    heading,
  );
  header.append(
    headingGroup,
    createElement("p", "living-values-drawer-hint", "글자를 선택하면 승인된 기록이 펼쳐집니다."),
  );

  const valueList = createElement("ul", "living-values-list");
  const entries: Array<{
    tag: string;
    toggle: HTMLButtonElement;
    panel: HTMLElement;
  }> = [];
  let expandedTag: string | null = null;

  const setExpandedTag = (nextTag: string | null): void => {
    expandedTag = nextTag;
    for (const entry of entries) {
      const expanded = entry.tag === expandedTag;
      entry.toggle.setAttribute("aria-expanded", String(expanded));
      entry.panel.classList.toggle("is-open", expanded);
      entry.panel.setAttribute("aria-hidden", String(!expanded));
      entry.panel.inert = !expanded;
    }
  };

  valueSpaces.forEach((value, valueIndex) => {
    const notes = publicContent.notes.filter((note) => note.tags.includes(value.tag));
    const item = createElement("li", "living-values-item");
    item.dataset.value = value.tag;
    item.style.setProperty("--value-order", String(valueIndex));
    // 가치 공간 안에서 메뉴를 열었을 때 지금 어디에 있는지 알 수 있어야 한다.
    const isCurrentSpace = value.path === route;
    if (isCurrentSpace) {
      item.classList.add("is-current");
    }

    const toggle = createElement("button", "living-values-toggle");
    toggle.type = "button";
    toggle.setAttribute("aria-controls", `living-values-notes-${value.tag}`);
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute(
      "aria-label",
      isCurrentSpace ? `${value.name} 글 목록 (현재 공간)` : `${value.name} 글 목록`,
    );
    // 접힌 상태에서는 머리글자만 남고, hover·focus·펼침에서 나머지가 밀려 나온다.
    // 꼬리도 대문자로 두어 "H" 뒤에 ".OPE"가 이어붙는 한 낱말로 읽히게 한다.
    // 안쪽 span은 자기 폭을 유지해, 바깥 span이 0fr에서 1fr로 자라는 동안 글자가
    // 눌리지 않고 왼쪽부터 차례로 드러난다.
    const wordTail = createElement("span", "living-values-word-tail");
    wordTail.append(createElement("span", "living-values-word-tail-inner", value.name.slice(1)));
    const word = createElement("span", "living-values-word");
    word.append(createElement("span", "living-values-initial", value.name.charAt(0)), wordTail);
    toggle.append(word, createElement("span", "living-values-count", `${notes.length} records`));

    const panel = createElement("div", "living-values-notes");
    panel.id = `living-values-notes-${value.tag}`;
    panel.setAttribute("aria-hidden", "true");
    panel.inert = true;
    const panelInner = createElement("div", "living-values-notes-inner");
    const noteList = createElement("ul", "living-values-note-list");
    for (const note of notes) {
      const noteItem = createElement("li");
      const noteButton = createElement("button", "living-values-note-button");
      noteButton.type = "button";
      noteButton.dataset.noteId = note.id;
      noteButton.setAttribute("aria-haspopup", "dialog");
      const displayDate = note.published_at ?? note.updated;
      const time = createElement("time", undefined, formatDate(displayDate));
      time.dateTime = displayDate;
      noteButton.append(createElement("span", undefined, note.title), time);
      noteButton.addEventListener("click", () => openNoteModal(note, noteButton));
      noteItem.append(noteButton);
      noteList.append(noteItem);
    }
    const spaceLink = createRouteLink(
      value.path,
      isCurrentSpace ? `${value.name} 가치 공간 처음으로` : `${value.name} 가치 공간 전체 보기`,
      "living-values-space-link",
    );
    if (isCurrentSpace) {
      spaceLink.setAttribute("aria-current", "page");
    }
    panelInner.append(noteList, spaceLink);
    panel.append(panelInner);

    toggle.addEventListener("click", () => {
      setExpandedTag(expandedTag === value.tag ? null : value.tag);
    });
    entries.push({ tag: value.tag, toggle, panel });
    item.append(toggle, panel);
    valueList.append(item);
  });

  drawer.append(header, valueList);
  const controller = new AbortController();
  let drawerOpen = false;
  const setDrawerOpen = (open: boolean, restoreFocus = false): void => {
    drawerOpen = open;
    trigger.setAttribute("aria-expanded", String(open));
    trigger.setAttribute("aria-label", open ? "가치 공간 메뉴 닫기" : "가치 공간 메뉴 열기");
    drawer.classList.toggle("is-open", open);
    drawer.setAttribute("aria-hidden", String(!open));
    drawer.inert = !open;
    if (!open) {
      setExpandedTag(null);
    }
    if (restoreFocus) {
      trigger.focus({ preventScroll: true });
    }
  };

  trigger.addEventListener("click", () => setDrawerOpen(!drawerOpen));
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (
        drawerOpen &&
        activeNoteModalId === null &&
        event.target instanceof Node &&
        !drawer.contains(event.target) &&
        !trigger.contains(event.target)
      ) {
        setDrawerOpen(false);
      }
    },
    { signal: controller.signal },
  );
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" && drawerOpen && activeNoteModalId === null) {
        event.preventDefault();
        setDrawerOpen(false, true);
      }
    },
    { signal: controller.signal },
  );

  livingValuesDrawerCleanup = () => controller.abort();
  return { trigger, drawer };
}

function createHeader(route: Route): HTMLElement {
  const header = createElement("header", "site-header");
  const inner = createElement("div", "header-inner");
  const brand = createRouteLink("/os", "", "brand");
  brand.setAttribute("aria-label", "CORCOIDUM OS 홈");
  brand.append(createBrandLogo(28), createElement("span", undefined, "CORCOIDUM OS"));

  // 가치 공간에는 상단 메뉴에 다른 가치로 가는 길이 없으므로, drawer는 모든
  // route에서 제공한다. 여기가 가치 공간 사이를 오가는 유일한 경로다.
  const { trigger, drawer } = createLivingValuesDrawer(route);

  const nav = createElement("nav", "site-nav");
  nav.setAttribute("aria-label", "주요 메뉴");
  for (const item of primaryRouteDefinitions) {
    const link = createRouteLink(item.path, item.label, "nav-link");
    if (item.path === route) {
      link.classList.add("active");
      link.setAttribute("aria-current", "page");
    }
    nav.append(link);
  }
  const actions = createElement("div", "header-actions");
  actions.append(nav, trigger);
  inner.append(brand, actions);
  header.append(inner, drawer);
  return header;
}

function createFooter(): HTMLElement {
  const footer = createElement("footer", "site-footer");
  const inner = createElement("div", "footer-inner");
  const identity = createElement("div", "footer-identity");
  const footerBrand = createElement("div", "footer-brand");
  footerBrand.append(createBrandLogo(22), createElement("strong", undefined, "CORCOIDUM"));
  identity.append(
    footerBrand,
    createElement(
      "p",
      undefined,
      "Where hearts and codes coexist, the future of technology is human.",
    ),
  );
  const links = createElement("div", "footer-links");
  links.append(
    createRouteLink("/garden", "Garden", "footer-link"),
    createRouteLink("/lab", "Lab", "footer-link"),
    createRouteLink("/projects", "Projects", "footer-link"),
    createRouteLink("/graph", "Map", "footer-link"),
    createExternalLink("https://github.com/corcoidum/ccdos", "GitHub", "footer-link"),
    createExternalLink("https://www.threads.com/@openkiki.os", "Threads", "footer-link"),
  );
  inner.append(identity, links);
  footer.append(inner, createElement("p", "footer-note", "© 2026 CORCOIDUM OS · Built with care, reviewed by humans."));
  return footer;
}

const REVEAL_SELECTORS = [
  ".hero-copy",
  ".section-heading",
  ".journey-step",
  ".value-item",
  ".portal-row",
  ".lifecycle-list li",
  ".experiment-row",
  ".wiki-search-form",
  ".principle-item",
  ".case-story-item",
  ".phase-item",
  ".phase-legend",
  ".note-entry",
  ".seed-state",
  ".evidence-links",
  ".dur-note",
  ".knowledge-map-interface",
].join(", ");

let revealCleanup: (() => void) | null = null;

function setupReveals(root: HTMLElement): void {
  revealCleanup?.();
  revealCleanup = null;
  if (prefersReducedMotion()) {
    return;
  }

  const scrollDriven = supportsScrollDrivenAnimations();
  const groupCounts = new Map<HTMLElement | null, number>();
  const targets: HTMLElement[] = [];
  root.querySelectorAll<HTMLElement>(REVEAL_SELECTORS).forEach((element) => {
    if (scrollDriven && element.classList.contains("phase-item")) {
      // The CSS scroll-driven roadmap animation owns this element's entrance.
      return;
    }
    const parent = element.parentElement;
    const index = groupCounts.get(parent) ?? 0;
    groupCounts.set(parent, index + 1);
    element.classList.add("reveal");
    element.style.setProperty("--reveal-delay", `${Math.min(index * 70, 350)}ms`);
    targets.push(element);
  });

  if (targets.length === 0 || typeof IntersectionObserver !== "function") {
    // 관찰이 불가능한 환경에서는 콘텐츠가 숨겨진 채 남지 않도록 즉시 공개한다.
    targets.forEach((element) => element.classList.add("is-visible"));
    return;
  }

  let remaining = targets.length;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) {
          continue;
        }
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
        remaining -= 1;
      }
      if (remaining === 0) {
        revealCleanup?.();
        revealCleanup = null;
      }
    },
    // 이전 폴링 구현의 "viewport 상단 92% 안에 들어오면 공개" 기준을 rootMargin으로 유지한다.
    { rootMargin: "0px 0px -8% 0px" },
  );
  targets.forEach((element) => observer.observe(element));
  revealCleanup = () => observer.disconnect();
}

let renderedRoute: Route | null = null;
let renderedProject: PublicProject | undefined;

function render({ announce = false, restoreHistory = false }: RenderOptions = {}): void {
  cancelAnswerRequest();
  closeActiveNoteModal?.({ syncHistory: false });
  closeActivePhaseModal?.({ syncHistory: false });
  archiveTagPanelCleanup?.();
  livingValuesDrawerCleanup?.();
  livingValuesDrawerCleanup = null;
  heroSceneCleanup?.();
  heroSceneCleanup = null;
  heroSceneToken += 1;
  const route = currentRoute();
  if (window.location.pathname !== route) {
    const url = new URL(window.location.href);
    url.pathname = route;
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }
  const routeDefinition = routeDefinitions.find(({ path }) => path === route);
  document.title = `${routeDefinition?.title ?? "세계관과 시스템"} | CORCOIDUM OS`;

  const skipLink = createElement("a", "skip-link", "본문으로 건너뛰기");
  skipLink.href = "#main-content";
  const main = createElement("main", "site-main");
  main.id = "main-content";
  main.append(pageFor(route));
  appRoot.replaceChildren(skipLink, createHeader(route), main, createFooter());
  setupReveals(main);
  renderedRoute = route;
  renderedProject = route === "/garden" ? gardenProject() : undefined;
  syncNoteModalFromLocation();
  syncPhaseModalFromLocation();

  if (announce) {
    window.requestAnimationFrame(() => {
      if (activeNoteModalId !== null || activePhaseModalId !== null) {
        return;
      }
      const hashTarget = window.location.hash
        ? document.getElementById(window.location.hash.slice(1))
        : null;
      if (hashTarget) {
        hashTarget.scrollIntoView({ block: "start", behavior: "auto" });
        hashTarget.focus({ preventScroll: true });
        return;
      }
      if (!restoreHistory) {
        window.scrollTo({ top: 0, behavior: "auto" });
      }
      document.querySelector<HTMLElement>("#page-title")?.focus({ preventScroll: true });
    });
  }
}

const SWIPE_DISTANCE_PX = 72;
const SWIPE_MAX_DURATION_MS = 700;
const SWIPE_AXIS_RATIO = 1.3;
const WHEEL_THRESHOLD_PX = 150;
const WHEEL_SEQUENCE_GAP_MS = 180;
const WHEEL_COOLDOWN_MS = 850;

function gestureTargetIsBlocked(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  return Boolean(
    target.closest(
      "a, button, input, textarea, select, [contenteditable='true'], [data-swipe-ignore]",
    ),
  );
}

function navigateAdjacentRoute(direction: "backward" | "forward"): boolean {
  const index = gestureRoutes.indexOf(currentRoute());
  if (index < 0) {
    return false;
  }
  const nextIndex = index + (direction === "forward" ? 1 : -1);
  const route = gestureRoutes[nextIndex];
  if (!route) {
    return false;
  }
  navigate(route, direction);
  return true;
}

function setupRouteGestures(): void {
  let pointerStart: { id: number; x: number; y: number; time: number } | null = null;
  let wheelTotal = 0;
  let lastWheelAt = 0;
  let wheelLockedUntil = 0;

  window.addEventListener(
    "pointerdown",
    (event) => {
      if (event.pointerType !== "touch" || !event.isPrimary || gestureTargetIsBlocked(event.target)) {
        pointerStart = null;
        return;
      }
      pointerStart = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp };
    },
    { passive: true },
  );

  window.addEventListener(
    "pointerup",
    (event) => {
      if (!pointerStart || event.pointerId !== pointerStart.id) {
        return;
      }
      const start = pointerStart;
      pointerStart = null;
      const deltaX = event.clientX - start.x;
      const deltaY = event.clientY - start.y;
      const duration = event.timeStamp - start.time;
      const horizontal =
        Math.abs(deltaX) >= SWIPE_DISTANCE_PX &&
        Math.abs(deltaX) > Math.abs(deltaY) * SWIPE_AXIS_RATIO;
      if (horizontal && duration <= SWIPE_MAX_DURATION_MS && window.getSelection()?.type !== "Range") {
        navigateAdjacentRoute(deltaX < 0 ? "forward" : "backward");
      }
    },
    { passive: true },
  );
  window.addEventListener("pointercancel", () => {
    pointerStart = null;
  });

  window.addEventListener(
    "wheel",
    (event) => {
      const now = event.timeStamp;
      const scale =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 16
          : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? window.innerWidth
            : 1;
      const deltaX = event.deltaX * scale;
      const deltaY = event.deltaY * scale;
      if (
        now < wheelLockedUntil ||
        gestureTargetIsBlocked(event.target) ||
        Math.abs(deltaX) < 2 ||
        Math.abs(deltaX) <= Math.abs(deltaY) * SWIPE_AXIS_RATIO
      ) {
        if (now - lastWheelAt > WHEEL_SEQUENCE_GAP_MS) {
          wheelTotal = 0;
        }
        return;
      }

      // 앱 내부 route gesture로 판정된 수평 wheel은 브라우저 history gesture와 경쟁하지 않게 막는다.
      event.preventDefault();
      if (now - lastWheelAt > WHEEL_SEQUENCE_GAP_MS || Math.sign(wheelTotal) !== Math.sign(deltaX)) {
        wheelTotal = 0;
      }
      wheelTotal += deltaX;
      lastWheelAt = now;
      if (Math.abs(wheelTotal) >= WHEEL_THRESHOLD_PX) {
        navigateAdjacentRoute(wheelTotal > 0 ? "forward" : "backward");
        wheelTotal = 0;
        wheelLockedUntil = now + WHEEL_COOLDOWN_MS;
      }
    },
    { passive: false },
  );
}

window.addEventListener("popstate", () => {
  const route = currentRoute();
  // 같은 Garden 주소라도 프로젝트가 바뀌면 모달 뒤의 목록부터 다시 그려야 한다.
  const samePage = renderedRoute === route && (route !== "/garden" || renderedProject === gardenProject());
  const modalChange = phaseHistoryBackPending || activeNoteModalId !== null || hasNoteQuery()
    || activePhaseModalId !== null || hasPhaseQuery();
  phaseHistoryBackPending = false;
  if (samePage && modalChange) {
    syncNoteModalFromLocation();
    syncPhaseModalFromLocation();
    return;
  }
  renderWithTransition({ announce: true, restoreHistory: true });
});
setupRouteGestures();
render();
