import { createElement } from "../dom";
import type { RouteLink } from "../main";
import { phaseDefinitionsById } from "../phase-details";

export function createExperiments(link: RouteLink): HTMLElement {
  const livingValuesPhase = phaseDefinitionsById.get("9");
  const fieldCaseStudyPhase = phaseDefinitionsById.get("10");
  const experiments = createElement("section", "content-section experiments-section");
  experiments.id = "experiments";
  experiments.tabIndex = -1;
  const heading = createElement("h2", undefined, "실험 기록");
  const ledger = createElement("div", "experiment-ledger");
  for (const experiment of [
    {
      phase: "PHASE 3–4",
      status: "VALIDATED",
      label: "기록 공개 전 승인 확인",
      title: "Publishing Gate",
      question: "승인되지 않은 기록이 공개 빌드로 넘어가지 않게 할 수 있는가?",
      result: "기록의 메타데이터와 민감 정보 패턴, 검토 이력을 검사해 승인된 기록만 사이트에 전달합니다.",
    },
    {
      phase: "PHASE 6",
      status: "VERIFIED",
      label: "배포와 운영 알림 자동화",
      title: "Automation & Discord",
      question: "배포와 운영 상태를 민감 정보 없이 전달할 수 있는가?",
      result: "실제 배포 과정에서 식별 정보를 뺀 상태 보고와 선택적 Discord 알림을 검증했습니다.",
    },
    {
      phase: "PHASE 7 · 8A",
      status: "LIVE",
      label: "공개 기록 검색",
      action: link("/garden", "검색 직접 써보기", "text-link", "#wiki-search"),
      title: "Public Wiki Retrieval",
      question: "승인된 공개 지식만 검색하고 출처를 함께 보여 줄 수 있는가?",
      result: "Garden 검색창에서 승인된 공개 기록과 원문을 확인할 수 있습니다. 기본 검색은 브라우저에서 실행됩니다.",
    },
    {
      phase: "PHASE 8B",
      status: "LIVE",
      label: "출처를 밝히는 AI 답변",
      title: "Grounded Answer Layer",
      question: "어떤 정보가 외부로 전송되고, 비용과 인용은 어떻게 관리하는가?",
      result: "질문과 승인된 공개 근거만 OpenAI에 전달합니다. 요청 횟수와 일일 비용을 제한하고, 답변의 출처가 제공한 기록과 일치하는지 검사합니다.",
    },
    {
      phase: "KNOWLEDGE MAP",
      status: "LIVE",
      label: "기록과 프로젝트의 연결 지도",
      action: link("/garden", "연결 지도 보기", "text-link", "?view=map"),
      title: "Public Knowledge Graph",
      question: "자동 추론 없이, 사람이 선언한 관계만으로 지식 지도가 쓸모 있는가?",
      result:
        "사람이 직접 지정한 관계만 선으로 표시합니다. 지도는 공개 데이터를 읽기만 하고, 연결이 없는 기록도 보여 줍니다.",
    },
    ...(livingValuesPhase
      ? [
          {
            phase: `PHASE ${livingValuesPhase.id}`,
            status: livingValuesPhase.status,
            label: "네 가지 가치와 기록",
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
            label: "현장의 문제를 공개 사례로",
            title: fieldCaseStudyPhase.title,
            question: "현장에서 관찰한 부담을, 환자 정보 없이 공개할 수 있는 사례로 만들 수 있는가?",
            result:
              "관찰·경계·검증·연결 네 단계를 각각 승인 기록으로 남기는 중입니다. 공개물은 합성 데이터만 쓰고 실제 데이터는 로컬 경계 안에 둡니다.",
          },
        ]
      : []),
  ]) {
    const row = createElement("details", "experiment-row");
    const summary = createElement("summary");
    summary.append(
      createElement("span", "experiment-phase", experiment.phase),
      createElement("span", "experiment-label", experiment.label),
      createElement("span", "experiment-status", experiment.status),
    );
    row.append(
      summary,
      createElement("h3", undefined, experiment.title),
      createElement("p", "experiment-question", experiment.question),
      createElement("p", "experiment-result", experiment.result),
    );
    if ("action" in experiment && experiment.action) row.append(experiment.action);
    ledger.append(row);
  }
  heading.append(createElement("span", "experiment-count", `${ledger.childElementCount}건`));
  const intro = createElement("div", "experiment-intro");
  const art = createElement("img");
  art.alt = "";
  art.src = "/assets/lab-flask.webp";
  art.loading = "lazy";
  art.width = 100;
  art.height = 80;
  intro.append(heading, art);
  experiments.append(intro, ledger);
  return experiments;
}
