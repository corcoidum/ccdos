import { createElement } from "../dom";
import type { PublicProject, RouteLink } from "../main";

// 홈에만 쓰는 짧은 소개와 삽화. 노출 여부·순서·편수는 공개 산출물이 결정한다.
const illustrations = new Map([
  ["coriops-nexus", { caption: "검사 결과와 재검 대상 관리", image: "nexus" }],
  ["endoscopy-operations-system", { caption: "내시경 일정 관리", image: "calendar" }],
  ["clinic-message-app", { caption: "원내 업무 전달과 확인", image: "notes" }],
]);

function createProjectCard(project: PublicProject, link: RouteLink): HTMLLIElement {
  const item = createElement("li", "home-project");
  const title = createElement("h3");
  title.append(link("/projects", project.title, "home-project-title", `#project-${project.id}`));
  item.append(title);

  const art = illustrations.get(project.id);
  const description = art?.caption ?? project.problem;
  if (description) item.append(createElement("p", "home-project-description", description));
  if (art) {
    const image = createElement("img", "home-project-art");
    image.alt = "";
    image.src = `/assets/home/${art.image}.webp`;
    item.append(image);
  }

  const count = project.related_records.length;
  if (count) {
    const label = `관련 기록 ${count}편`;
    const records = link("/garden", label, "home-link home-project-records", `?project=${project.id}#public-notes`);
    records.setAttribute("aria-label", `${project.title} ${label}`);
    item.append(records);
  } else {
    item.append(createElement("p", "home-project-empty", "관련 기록 0편"));
  }
  return item;
}

export function createProjectPreview(projects: readonly PublicProject[], link: RouteLink): HTMLElement {
  const section = createElement("section", "home-projects");
  section.id = "home-projects";
  section.tabIndex = -1;
  const heading = createElement("header", "home-projects-header");
  const title = createElement("h2", undefined, "진행 중인 프로젝트");
  title.id = "home-projects-title";
  section.setAttribute("aria-labelledby", title.id);
  heading.append(title, link("/projects", "전체 프로젝트", "home-link", "#public-projects"));
  section.append(heading);

  const growing = projects.filter(({ project_status }) => project_status === "growing").slice(0, 3);
  if (growing.length) {
    const list = createElement("ul", "home-project-list");
    list.append(...growing.map((project) => createProjectCard(project, link)));
    section.append(list);
  } else {
    section.append(createElement("p", "section-description", "공개된 진행 중 프로젝트가 없습니다."));
  }
  return section;
}
