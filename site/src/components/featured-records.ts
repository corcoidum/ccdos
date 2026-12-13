import { createElement } from "../dom";
import type { PublicProject, RouteLink } from "../main";
import type { PublicNote } from "../search";

export function createFeaturedRecords(
  notes: readonly PublicNote[],
  projects: readonly PublicProject[],
  link: RouteLink,
): HTMLElement {
  // 승인된 현장 사례를 프로젝트마다 한 편씩 선정한다. 해당 글이 빠지면 같은 프로젝트의 다른 글을 쓴다.
  const cases = [
    ["coriops-nexus", "moving-recheck-dates-out-of-memory"],
    ["endoscopy-operations-system", "before-replacing-the-paper-schedule"],
    ["clinic-message-app", "before-building-the-message-app"],
  ];
  const featured: PublicNote[] = [];
  for (const [projectId, noteId] of cases) {
    const project = projects.find(({ id }) => id === projectId);
    const candidates = notes.filter((note) => project?.related_records.includes(note.id) && !featured.includes(note));
    const record = candidates.find(({ id }) => id === noteId) ?? candidates[0];
    if (record) featured.push(record);
  }
  const section = createElement("section", "home-recent");
  section.id = "recent-records";
  section.tabIndex = -1;
  const title = createElement("h2", undefined, featured.length ? "현장의 기록" : "최근 기록");
  title.id = "recent-records-title";
  section.setAttribute("aria-labelledby", title.id);
  section.append(title);
  if (notes.length) {
    const list = createElement("ul", "home-record-list");
    for (const note of featured.length ? featured : notes.slice(0, 3)) {
      const item = createElement("li");
      item.append(link("/garden", note.title, "home-link", `?note=${note.id}`));
      list.append(item);
    }
    section.append(list);
  } else {
    section.append(createElement("p", "section-description", "공개된 기록이 없습니다."));
  }
  return section;
}
