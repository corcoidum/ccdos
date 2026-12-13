import { createElement } from "../dom";
import type { PublicProject, RouteLink } from "../main";

function normalizeName(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/[\s_-]+/g, "");
}

// 프로젝트명은 기록 본문과 별도로 검색한다. 답변 생성에 쓰는 근거 목록에는 넣지 않는다.
export function createProjectMatches(projects: readonly PublicProject[], query: string, link: RouteLink) {
  const name = normalizeName(query);
  if (!name) return null;
  const matches = projects.filter((project) => normalizeName(project.title).includes(name));
  if (!matches.length) return null;

  const nav = createElement("nav", "project-matches");
  nav.setAttribute("aria-label", "프로젝트 바로가기");
  nav.append(createElement("strong", undefined, "프로젝트 바로가기"));
  for (const project of matches) {
    const count = project.related_records.length;
    nav.append(count
      ? link("/garden", `${project.title} 관련 기록 ${count}편`, "text-link", `?project=${project.id}#public-notes`)
      : link("/projects", `${project.title} 상세 보기`, "text-link", `#project-${project.id}`));
  }
  return nav;
}
