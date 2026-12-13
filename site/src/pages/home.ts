import { createElement, formatDate } from "../dom";
import type { PublicProject, RouteLink, ValueSpaceConfig } from "../main";
import type { PublicNote } from "../search";
import { createProjectPreview } from "../components/project-preview";
import { createFeaturedRecords } from "../components/featured-records";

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

type HomeOptions = {
  hero: HTMLElement;
  projects: { generated: string | null; projects: PublicProject[] };
  notes: readonly PublicNote[];
  valueSpaces: readonly ValueSpaceConfig[];
  createRouteLink: RouteLink;
};

export function renderHome({ hero, projects, notes, valueSpaces, createRouteLink }: HomeOptions): HTMLElement {
  const page = createElement("div", "page page--os");
  const now = createElement("section", "content-section home-now");
  now.setAttribute("aria-label", "NOW");
  now.append(createProjectPreview(projects.projects, createRouteLink), createFeaturedRecords(notes, projects.projects, createRouteLink));
  if (projects.generated) {
    const date = createElement("p", "home-date", "기준일 ");
    const time = createElement("time", undefined, formatDate(projects.generated));
    time.dateTime = projects.generated;
    date.append(time);
    now.append(date);
  }
  page.append(hero, now);

  const journey = createElement("section", "content-section journey-section");
  journey.id = "journey";
  journey.tabIndex = -1;
  journey.append(createElement("h2", undefined, "도구를 만드는 과정"), createJourneySteps());

  const principles = createElement("details", "experiment-principles");
  principles.append(createElement("summary", undefined, "실험 원칙"));
  for (const [label, text] of [
    ["합성 데이터", "실제 환자·직원 정보 없이 합성 예시와 승인된 공개 기록을 사용합니다."],
    ["근거 확인", "테스트와 변경 이력, 출처를 함께 확인합니다."],
    ["사람의 승인", "공개 여부와 중요한 결정은 사람이 판단합니다."],
  ]) {
    const item = createElement("p", undefined, text);
    item.prepend(createElement("strong", undefined, label));
    principles.append(item);
  }
  if (projects.projects.some(({ id }) => id === "corcoidum-os")) {
    principles.append(createRouteLink("/projects", "실험 기록 보기", "text-link", "#experiments"));
  }
  journey.append(principles);

  const values = createElement("section", "content-section values-section");
  values.id = "values";
  values.tabIndex = -1;
  values.append(createElement("h2", undefined, "내가 지키려는 네 가지 약속"));
  const valueList = createElement("div", "value-list");
  for (const value of valueSpaces) {
    const item = createRouteLink(value.path, "", "value-item value-item-link");
    item.dataset.value = value.tag;
    item.setAttribute("aria-label", `${value.name} 가치 공간: ${value.meaning}`);
    item.append(
      createElement("p", "value-name", value.name),
      createElement("h3", undefined, value.meaning),
      createElement("span", "value-action", "가치 공간 보기"),
    );
    valueList.append(item);
  }
  values.append(valueList);

  const portals = createElement("section", "content-section portal-section");
  portals.append(createElement("h2", undefined, "더 둘러보기"));
  const portalList = createElement("div", "portal-list");
  for (const [index, route, title, description] of [
    ["01", "/projects", "Projects", "현장에서 만든 도구와 제작 과정 살펴보기"],
    ["02", "/garden", "Garden", "기록을 검색하고 연결 지도로 탐색하기"],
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
