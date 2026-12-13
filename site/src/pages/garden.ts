import { createElement } from "../dom";
import type { PublicProject, RouteLink } from "../main";
import { publicRecordNumbers, scopeNotes, searchPublicNotes, type PublicContent, type PublicNote } from "../search";
import { createGardenAnswer } from "../components/garden-answer";
import { createProjectMatches } from "../components/project-matches";
import { createTagPicker } from "../components/tag-picker";

const PAGE_SIZE = 6;

type GardenOptions = {
  content: PublicContent;
  projects: readonly PublicProject[];
  project?: PublicProject;
  link: RouteLink;
  mapView: boolean;
  createMap: (scope?: ReadonlySet<string>) => HTMLElement;
  selectProject: (id: string) => void;
  attachNoteOpener: (row: HTMLElement, note: PublicNote) => HTMLButtonElement;
};

function createProcess(): HTMLDetailsElement {
  const details = createElement("details", "garden-process");
  details.append(createElement("summary", undefined, "기록은 어떻게 공개되나요?"));
  const steps = createElement("ol");
  for (const [title, description] of [
    ["초안", "관찰과 배움을 개인의 언어로 기록합니다."],
    ["검토", "식별 정보와 맥락 손실, 공개 필요성을 확인합니다."],
    ["승인", "사람의 책임 있는 판단과 증적을 남깁니다."],
    ["공개", "승인된 내용만 웹에 공개합니다."],
  ]) {
    const item = createElement("li");
    item.append(createElement("strong", undefined, title), description);
    steps.append(item);
  }
  details.append(steps);
  return details;
}

function createViewSwitch({ project, link, mapView }: GardenOptions): HTMLElement {
  const nav = createElement("nav", "garden-views");
  nav.setAttribute("aria-label", "기록 보기 방식");
  for (const [isMap, label] of [[false, "목록"], [true, "연결 지도"]] as const) {
    const params = new URLSearchParams();
    if (project) params.set("project", project.id);
    if (isMap) params.set("view", "map");
    const item = isMap === mapView
      ? createElement("span", "garden-view", label)
      : link("/garden", label, "garden-view", params.size ? `?${params}` : "", "view");
    if (isMap === mapView) item.setAttribute("aria-current", "page");
    nav.append(item);
  }
  return nav;
}

function createProjectFilter({ projects, project, selectProject }: GardenOptions): HTMLElement {
  const field = createElement("label", "garden-project-filter");
  const select = createElement("select");
  select.setAttribute("aria-label", "프로젝트별로 보기");
  select.append(new Option("모든 프로젝트", ""));
  for (const entry of projects) {
    select.append(new Option(entry.title, entry.id, entry === project, entry === project));
  }
  select.addEventListener("change", () => selectProject(select.value));
  field.append(select);
  return field;
}

function createRecord(note: PublicNote, number: number, open: GardenOptions["attachNoteOpener"]): HTMLElement {
  const row = createElement("article", "garden-record");
  const meta = createElement("div", "garden-record-meta");
  const stamp = note.published_at ?? note.updated;
  const time = createElement("time", undefined, stamp.slice(0, 10).replaceAll("-", "."));
  time.dateTime = stamp;
  meta.append(createElement("span", "note-number", String(number).padStart(2, "0")), time);
  for (const tag of note.tags.slice(0, 2)) {
    meta.append(createElement("span", "garden-record-tag", `#${tag}`));
  }
  const heading = createElement("h3");
  heading.append(open(row, note));
  row.append(meta, heading);
  return row;
}

export function renderGarden(options: GardenOptions): HTMLElement {
  const { content, projects, project, link, attachNoteOpener } = options;
  const page = createElement("div", "page page--garden");
  const layout = createElement("div", "content-section");
  const intro = createElement("header", "garden-intro");
  const heading = createElement("h1", undefined, "Garden");
  heading.id = "page-title";
  heading.tabIndex = -1;
  const art = createElement("img", "garden-art");
  art.src = "/assets/garden-can.webp";
  art.alt = "";
  art.width = 800;
  art.height = 562;
  intro.append(heading, art, createViewSwitch(options));
  page.append(layout);
  layout.append(intro);
  const saved: { tag: string; limit: number; query: string; aiOpen: boolean } | undefined = history.state?.garden;
  const notes = scopeNotes(content.notes, project?.related_records);
  let tag = saved?.tag && notes.some((note) => note.tags.includes(saved.tag)) ? saved.tag : "all";
  let limit = saved?.limit ?? PAGE_SIZE;
  let filtered = notes;
  const excerpts = new Map<string, string>();

  function filterRecords(query: string): void {
    const scoped = tag === "all" ? notes : scopeNotes(notes, undefined, tag);
    excerpts.clear();
    filtered = query
      ? searchPublicNotes({ ...content, notes: scoped }, query, scoped.length).map(({ note, excerpt }) => {
          excerpts.set(note.id, excerpt);
          return note;
        })
      : scoped;
  }

  if (options.mapView) {
    layout.classList.add("knowledge-map-section");
    layout.id = "knowledge-map";
    layout.tabIndex = -1;
    const query = saved?.query.trim() ?? "";
    const conditions = [project?.title, tag === "all" ? "" : `#${tag}`, query && `“${query}”`].filter(Boolean);
    let scope: Set<string> | undefined;
    if (conditions.length) {
      filterRecords(query);
      scope = new Set(filtered.map(({ id }) => id));
      const summary = createElement("div", "garden-scope");
      summary.append(
        createElement("span", undefined, conditions.join(" · ")),
        link("/garden", "전체 지도 보기", "text-link", "?view=map"),
      );
      layout.append(summary);
    }
    if (scope?.size === 0) {
      layout.append(createElement("p", "garden-empty", "조건에 맞는 공개 기록이 없습니다. 목록에서 검색 조건을 바꿔 보세요."));
    } else {
      layout.append(options.createMap(scope));
    }
    return page;
  }

  layout.classList.add("garden-layout");
  layout.id = "public-notes";
  layout.tabIndex = -1;
  const tools = createElement("div", "garden-tools");
  tools.id = "wiki-search";
  tools.tabIndex = -1;
  const search = createElement("label", "garden-search");
  const input = createElement("input");
  input.type = "search";
  input.placeholder = "기록과 프로젝트 검색";
  input.setAttribute("aria-label", input.placeholder);
  input.maxLength = 200;
  input.autocomplete = "off";
  input.value = saved?.query ?? "";
  search.append(input);

  const section = createElement("section", "garden-archive");
  section.tabIndex = -1;
  const header = createElement("header", "garden-heading");
  const title = createElement("h2");
  title.id = "garden-list-title";
  section.setAttribute("aria-labelledby", title.id);
  const count = createElement("span", "archive-filter-count");
  count.setAttribute("role", "status");
  const reset = createElement("button", "archive-filter-reset", "초기화");
  reset.type = "button";
  const matches = createElement("div", "garden-matches");
  const results = createElement("div", "garden-records");
  results.id = "public-note-list";
  const more = createElement("button", "archive-toggle");
  more.type = "button";
  more.setAttribute("aria-controls", results.id);

  // 전체 공개 순서로 부여한 번호는 프로젝트와 태그를 좁혀도 그대로 둔다.
  const numbers = publicRecordNumbers(content.notes);
  const answer = createGardenAnswer({
    input, project: project?.id, getTag: () => tag, getResults: () => filtered, attachNoteOpener,
  });
  answer.section.open = saved?.aiOpen ?? false;
  answer.section.addEventListener("toggle", () => {
    if (answer.section.isConnected && !new URLSearchParams(location.search).has("note")) remember();
  });
  const picker = createTagPicker(notes, (selected) => {
    tag = selected;
    refresh();
    remember();
  });
  picker.setTag(tag);
  header.append(title, count);
  const filters = createElement("div", "garden-filters");
  filters.append(createProjectFilter(options), picker.filterBar);
  tools.append(search, filters, answer.section);
  const controls = createElement("div", "garden-controls");
  if (project) {
    controls.append(link("/garden", "프로젝트 필터 해제", "text-link", "#public-notes", "project"));
  }
  controls.append(reset);
  section.append(matches, header, controls, results, more);
  layout.append(tools, section, createProcess());

  // 검색어는 URL에 싣지 않고 현재 방문 항목에만 보관해 뒤로가기를 지원한다.
  function remember(): void {
    const garden = { query: input.value, tag, limit, aiOpen: answer.section.open };
    history.replaceState({ ...history.state, garden }, "");
  }

  function refresh(): void {
    answer.clear();
    history.replaceState({ ...history.state, map: undefined }, "");
    limit = PAGE_SIZE;
    renderList();
  }

  function appendRecords(start: number): void {
    const rows = filtered.slice(start, limit).map((note) => {
      const row = createRecord(note, numbers.get(note.id)!, attachNoteOpener);
      const excerpt = excerpts.get(note.id);
      if (excerpt) row.append(createElement("p", "garden-excerpt", excerpt));
      return row;
    });
    results.append(...rows);
    const remaining = filtered.length - limit;
    more.hidden = remaining <= 0;
    if (remaining > 0) more.textContent = `기록 ${Math.min(remaining, PAGE_SIZE)}편 더 보기`;
    if (start > 0) rows[0]?.querySelector("button")?.focus({ preventScroll: true });
  }

  function renderList(): void {
    const query = input.value.trim();
    filterRecords(query);
    const shortcuts = createProjectMatches(projects, query, link);
    matches.replaceChildren();
    if (shortcuts) matches.append(shortcuts);

    if (project) {
      title.textContent = `${project.title} 관련 기록`;
    } else if (query || tag !== "all") {
      title.textContent = query ? "기록 검색 결과" : "관련 기록";
    } else {
      title.replaceChildren(
        createElement("span", "garden-latest", "최근 기록"),
        createElement("span", "garden-total", "전체 기록"),
      );
    }
    count.textContent = `${filtered.length}편`;
    count.classList.toggle("garden-idle-count", !query && tag === "all" && !project);
    reset.hidden = !query && tag === "all";
    controls.hidden = !project && reset.hidden;
    results.replaceChildren();
    appendRecords(0);
    if (!filtered.length) {
      let message = project ? "이 프로젝트에 연결된 공개 기록이 없습니다." : "아직 공개된 기록이 없습니다.";
      if (query || tag !== "all") {
        message = shortcuts && !project && tag === "all"
          ? "검색어가 포함된 기록은 없습니다. 위의 프로젝트에서 관련 기록을 확인하세요."
          : "조건에 맞는 공개 기록이 없습니다.";
      }
      results.append(createElement("p", "garden-empty", message));
    }
  }

  input.addEventListener("input", () => {
    refresh();
    remember();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing || !input.value.trim()) return;
    section.focus({ preventScroll: true });
    section.scrollIntoView({ block: "nearest" });
  });
  reset.addEventListener("click", () => {
    const focus = input.value ? input : picker.trigger;
    input.value = "";
    tag = "all";
    picker.setTag(tag);
    refresh();
    remember();
    focus.focus({ preventScroll: true });
  });
  more.addEventListener("click", () => {
    const firstNew = limit;
    limit += PAGE_SIZE;
    appendRecords(firstNew);
    remember();
  });

  renderList();
  return page;
}
