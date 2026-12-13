import { createExperiments } from "../components/experiments";
import { projectImages } from "../components/project-images";
import { createElement, formatDate } from "../dom";
import type { PublicProject, RouteLink } from "../main";
import type { PublicNote } from "../search";

type ProjectsOptions = {
  projects: readonly PublicProject[];
  notes: readonly PublicNote[];
  link: RouteLink;
  selectProject: (id: string) => void;
  attachNoteOpener: (row: HTMLElement, note: PublicNote) => HTMLButtonElement;
  history: DocumentFragment;
};

const statusLabels = {
  seed: "준비 중",
  growing: "진행 중",
  paused: "잠시 멈춤",
  shipped: "출시",
};

// 공개된 프로젝트와 기록에서 요약한 소개 문구. 노출 여부와 상태, 다음 단계는 공개 산출물을 따른다.
const introductions = new Map([
  ["coriops-nexus", {
    problem: "검사 결과 확인과 재검 일정 추적",
    approach: "장부의 검사 기록과 후속 업무를 연결",
  }],
  ["endoscopy-operations-system", {
    problem: "종이 스케줄표로 관리하던 내시경 일정",
    approach: "예약과 일정 변경을 전산으로 관리",
  }],
  ["clinic-message-app", {
    problem: "여러 창에 흩어져 순서를 알기 어려운 메시지",
    approach: "원내 메시지를 모아 당일 처리할 업무를 확인",
  }],
  ["corcoidum-os", {
    caption: "프로젝트와 지식 관리",
    problem: "여러 도구에 흩어진 기록과 프로젝트",
    approach: "검토한 공개 기록을 프로젝트와 연결",
  }],
]);

function illustration(project: PublicProject, large = false): HTMLImageElement | null {
  const image = projectImages.get(project.id)?.image;
  if (!image) return null;
  const img = createElement("img", large ? "project-art" : "project-icon");
  img.alt = "";
  img.dataset.image = image;
  img.src = large && image === "calendar" ? "/assets/projects-calendar.webp" : `/assets/home/${image}.webp`;
  return img;
}

function createIndex({ projects, link, selectProject }: ProjectsOptions, active?: PublicProject): HTMLElement {
  const index = createElement("div", "project-index");
  const title = createElement("h1", undefined, "Projects");
  title.id = "page-title";
  title.tabIndex = -1;
  index.append(title);
  if (!active) return index;

  const nav = createElement("nav", "project-nav");
  const label = createElement("h2", undefined, "프로젝트 선택");
  label.id = "project-nav-title";
  nav.setAttribute("aria-labelledby", label.id);
  nav.append(label);

  const picker = createElement("label", "project-picker");
  const select = createElement("select");
  select.setAttribute("aria-label", "프로젝트 선택");
  for (const project of projects) {
    const item = link("/projects", "", "project-choice", `#project-${project.id}`);
    const icon = illustration(project);
    if (icon) item.append(icon);
    item.append(createElement("span", undefined, project.title));
    if (project === active) item.setAttribute("aria-current", "page");
    nav.append(item);
    select.append(new Option(project.title, project.id, project === active, project === active));
  }
  select.addEventListener("change", () => selectProject(select.value));
  const icon = illustration(active);
  if (icon) picker.append(icon);
  picker.append(select);
  index.append(nav, picker);
  return index;
}

function createOverview(project: PublicProject): HTMLElement {
  const intro = introductions.get(project.id);
  const header = createElement("header", "project-overview");
  const copy = createElement("div", "project-intro");
  const status = createElement("p", "project-status", statusLabels[project.project_status]);
  status.dataset.status = project.project_status;
  const heading = createElement("h2", undefined, project.title);
  heading.id = "project-title";
  if (project.title.length > 10) heading.className = "long-title";
  copy.append(status, heading);
  const caption = projectImages.get(project.id)?.caption ?? intro?.caption;
  if (caption) copy.append(createElement("p", "project-caption", caption));
  header.append(copy);
  const art = illustration(project, true);
  if (art?.dataset.image === "calendar") {
    const picture = createElement("picture", "project-calendar");
    const compact = createElement("source");
    compact.media = "(max-width: 820px)";
    compact.srcset = "/assets/home/calendar.webp";
    picture.append(compact, art);
    header.append(picture);
  } else if (art) {
    header.append(art);
  }

  const overview = createElement("div");
  overview.append(header);
  const facts = createElement("dl", "project-facts");
  for (const [label, value] of [
    ["해결할 문제", intro?.problem ?? project.problem],
    ["접근 방식", intro?.approach],
    ["다음 단계", project.next_step],
  ] as const) {
    if (!value) continue;
    const row = createElement("div");
    row.append(createElement("dt", undefined, label), createElement("dd", undefined, value));
    facts.append(row);
  }
  if (facts.childElementCount) overview.append(facts);
  return overview;
}

function createRecords(project: PublicProject, { notes, link, attachNoteOpener }: ProjectsOptions): HTMLElement {
  const section = createElement("section", "project-records");
  const heading = createElement("h3", undefined, "관련 기록");
  heading.id = "project-records-title";
  section.setAttribute("aria-labelledby", heading.id);
  const ids = new Set(project.related_records);
  const related = notes.filter((note) => ids.has(note.id));
  heading.append(createElement("span", undefined, `${related.length}편`));
  section.append(heading);
  if (!related.length) {
    section.append(createElement("p", "project-empty", "아직 연결된 공개 기록이 없습니다."));
    return section;
  }
  for (const note of related.slice(0, 2)) {
    const row = createElement("div", "project-record");
    const button = attachNoteOpener(row, note);
    // 부제까지 포함한 원래 제목은 접근성 이름과 전문 모달에 유지한다.
    if (note.title.includes(" — ")) {
      button.setAttribute("aria-label", note.title);
      button.textContent = note.title.split(" — ")[0];
    }
    row.append(button);
    section.append(row);
  }
  section.append(link("/garden", `Garden에서 ${related.length}편 모두 보기`, "project-garden-link",
    `?project=${project.id}#public-notes`));
  return section;
}

function createHistory(history: DocumentFragment, link: RouteLink, project?: PublicProject): HTMLElement {
  const section = createElement("div", "project-history");
  section.id = "project-history";
  section.tabIndex = -1;
  if (project) {
    const source = createElement("section", "content-section project-source");
    source.append(createElement("h2", undefined, project.title));
    if (project.problem) source.append(createElement("p", undefined, project.problem));
    if (project.boundary) source.append(createElement("p", undefined, `범위 · ${project.boundary}`));
    const updated = createElement("time", undefined, `마지막 갱신 ${formatDate(project.updated)}`);
    updated.dateTime = project.updated;
    source.append(updated);
    section.append(source);
  }
  if (project?.id === "corcoidum-os") section.append(createExperiments(link));
  section.append(history);
  return section;
}

export function renderProjects(options: ProjectsOptions): HTMLElement {
  const { projects } = options;
  const active = projects.find(({ id }) => location.hash === `#project-${id}` || (location.hash === "#experiments" && id === "corcoidum-os"))
    ?? projects.find(({ id }) => id === "endoscopy-operations-system")
    ?? projects[0];

  const page = createElement("div", "page page--projects");
  const layout = createElement("section", "content-section projects-layout");
  layout.id = "public-projects";
  layout.tabIndex = -1;
  layout.setAttribute("aria-label", "공개 프로젝트");
  layout.append(createIndex(options, active));
  if (active) {
    const panel = createElement("article", "project-panel");
    panel.id = `project-${active.id}`;
    panel.tabIndex = -1;
    panel.setAttribute("aria-labelledby", "project-title");
    panel.append(createOverview(active), createRecords(active, options));
    layout.append(panel);
  } else {
    layout.append(createElement("p", "project-empty", "공개된 프로젝트가 없습니다."));
  }

  const history = createHistory(options.history, options.link, active);
  const toggle = createElement("button", "project-history-toggle", "제작 과정");
  if (active?.id === "corcoidum-os") toggle.append(createElement("span", "project-history-caption", "실험 기록 포함"));
  toggle.type = "button";
  toggle.setAttribute("aria-controls", history.id);
  const historyAnchor = ["#roadmap", "#case-study", "#project-history", "#experiments"].includes(location.hash);
  function setExpanded(expanded: boolean): void {
    history.hidden = !expanded;
    toggle.setAttribute("aria-expanded", String(expanded));
  }
  setExpanded(historyAnchor || new URLSearchParams(location.search).has("phase"));
  toggle.addEventListener("click", () => {
    setExpanded(history.hidden);
    if (!history.hidden) {
      history.scrollIntoView({ block: "start" });
      history.focus({ preventScroll: true });
    } else if (historyAnchor) {
      const anchor = location.hash === "#experiments" && active ? `#project-${active.id}` : "";
      window.history.replaceState(window.history.state, "", location.pathname + location.search + anchor);
    }
  });
  layout.append(toggle);
  page.append(layout, history);
  return page;
}
