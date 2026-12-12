import { createElement } from "../dom";
import type { PublicProject, RouteLink } from "../main";
import { publicRecordNumbers, searchPublicNotes, type PublicContent, type PublicNote } from "../search";
import { projectImages } from "../components/project-images";
import { createProjectMatches } from "../components/project-matches";
import { createTagPicker } from "../components/tag-picker";

const PAGE_SIZE = 6;

type GardenOptions = {
  content: PublicContent;
  projects: readonly PublicProject[];
  project?: PublicProject;
  link: RouteLink;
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

function createProjectNav({ content, projects, project, link }: GardenOptions): HTMLElement {
  const nav = createElement("nav", "garden-projects");
  nav.setAttribute("aria-label", "프로젝트별로 보기");
  nav.append(createElement("h2", undefined, "프로젝트별로 보기"));
  const all = link("/garden", "전체 기록", "garden-all", "#public-notes");
  all.append(createElement("span", undefined, `${content.notes.length}편`));
  if (!project) all.setAttribute("aria-current", "page");
  nav.append(all);

  for (const entry of projects) {
    const item = entry.related_records.length
      ? link("/garden", "", "garden-project", `?project=${entry.id}#public-notes`)
      : link("/projects", "", "garden-project", `#project-${entry.id}`);
    if (entry === project) item.setAttribute("aria-current", "page");
    const image = projectImages.get(entry.id)?.image;
    if (image) {
      const icon = createElement("img", "garden-project-icon");
      if (image === "orbit") icon.classList.add("garden-project-icon--orbit");
      icon.alt = "";
      icon.src = `/assets/home/${image}.webp`;
      item.append(icon);
    }
    item.append(
      createElement("span", "garden-project-name", entry.title),
      createElement("span", "garden-project-count", `${entry.related_records.length}편`),
    );
    nav.append(item);
  }

  return nav;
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
  const layout = createElement("div", "content-section garden-layout");
  const heading = createElement("h1", undefined, "Garden");
  heading.id = "page-title";
  heading.tabIndex = -1;
  const art = createElement("img", "garden-art");
  art.src = "/assets/garden-can.webp";
  art.alt = "";
  art.width = 800;
  art.height = 562;
  const search = createElement("label", "garden-search");
  const input = createElement("input");
  input.type = "search";
  input.placeholder = "기록과 프로젝트 검색";
  input.setAttribute("aria-label", input.placeholder);
  input.maxLength = 200;
  input.autocomplete = "off";
  search.append(input);

  const section = createElement("section", "garden-archive");
  section.id = "public-notes";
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
  const related = new Set(project?.related_records);
  const notes = project ? content.notes.filter((note) => related.has(note.id)) : content.notes;
  const saved: { tag: string; limit: number; query: string } | undefined = window.history.state?.garden;
  let tag = saved?.tag ?? "all";
  let limit = saved?.limit ?? PAGE_SIZE;
  let filtered = notes;
  input.value = saved?.query ?? "";
  const picker = createTagPicker(notes, (selected) => {
    tag = selected;
    refresh();
    remember();
  });
  picker.setTag(tag);
  header.append(title, count, picker.filterBar);
  const controls = createElement("div", "garden-controls");
  if (project) {
    controls.append(link("/garden", "프로젝트 필터 해제", "text-link", "#public-notes"));
  }
  controls.append(reset);
  section.append(matches, header, controls, results, more);
  layout.append(heading, search, createProjectNav(options), art, section, createProcess());
  page.append(layout);

  // 검색어는 URL에 싣지 않고 현재 방문 항목에만 보관해 뒤로가기를 지원한다.
  function remember(): void {
    window.history.replaceState({ ...window.history.state, garden: { query: input.value, tag, limit } }, "");
  }

  function refresh(): void {
    limit = PAGE_SIZE;
    renderList();
  }

  function appendRecords(start: number): void {
    const rows = filtered.slice(start, limit).map((note) =>
      createRecord(note, numbers.get(note.id)!, attachNoteOpener),
    );
    results.append(...rows);
    const remaining = filtered.length - limit;
    more.hidden = remaining <= 0;
    if (remaining > 0) more.textContent = `기록 ${Math.min(remaining, PAGE_SIZE)}편 더 보기`;
    if (start > 0) rows[0]?.querySelector("button")?.focus({ preventScroll: true });
  }

  function renderList(): void {
    const query = input.value.trim();
    const scoped = tag === "all" ? notes : notes.filter((note) => note.tags.includes(tag));
    filtered = query
      ? searchPublicNotes({ ...content, notes: scoped }, query, scoped.length).map(({ note }) => note)
      : scoped;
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

  input.addEventListener("input", refresh);
  input.addEventListener("change", remember);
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
