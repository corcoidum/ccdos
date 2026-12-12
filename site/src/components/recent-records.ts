import { createElement } from "../dom";
import type { RouteLink } from "../main";
import type { PublicNote } from "../search";

export function createRecentRecords(notes: readonly PublicNote[], link: RouteLink): HTMLElement {
  const section = createElement("section", "home-recent");
  section.id = "recent-records";
  section.tabIndex = -1;
  const title = createElement("h2", undefined, "최근 기록");
  title.id = "recent-records-title";
  section.setAttribute("aria-labelledby", title.id);
  section.append(title);
  if (notes.length) {
    const list = createElement("ul", "home-record-list");
    for (const note of notes.slice(0, 3)) {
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
