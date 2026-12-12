import { createProjectMatches } from "../components/project-matches";
import { createElement, formatDate } from "../dom";
import type { PublicProject, RouteLink } from "../main";
import { phaseDefinitionsById } from "../phase-details";
import { searchPublicNotes, type PublicContent, type PublicNote } from "../search";

type LabOptions = {
  content: PublicContent;
  projects: readonly PublicProject[];
  link: RouteLink;
  attachNoteOpener: (row: HTMLElement, note: PublicNote) => HTMLButtonElement;
  searchLink: HTMLAnchorElement;
};

type AnswerApiResponse = {
  mode: "generated" | "retrieval";
  reason?: string;
  answer: string;
  sources: Array<{ id: string; title: string }>;
  model?: string;
};

let activeAnswerRequest: AbortController | null = null;

export function cancelAnswerRequest(): void {
  activeAnswerRequest?.abort();
  activeAnswerRequest = null;
}

function createWikiSearch({ content, projects, link, attachNoteOpener }: LabOptions): HTMLElement {
  const section = createElement("section", "wiki-search-section");
  section.id = "wiki-search";
  section.tabIndex = -1;
  const heading = createElement("h2", undefined, "공개 기록 검색");
  heading.append(createElement("span", "lab-count", `${content.notes.length}편`));
  const form = createElement("form", "wiki-search-form");
  form.setAttribute("role", "search");
  const field = createElement("label", "lab-field");
  const input = createElement("input", "wiki-search-input");
  input.type = "search";
  input.placeholder = "검색어 또는 질문";
  input.maxLength = 200;
  input.autocomplete = "off";
  input.setAttribute("aria-label", "공개 기록 검색어");
  field.append(input);
  const searchButton = createElement("button", "lab-submit", "근거 검색");
  searchButton.type = "submit";
  const examples = createElement("div", "lab-examples");
  examples.append(createElement("span", undefined, "추천 검색어"));
  for (const query of ["내시경 일정", "공개 승인", "자동화"]) {
    const button = createElement("button", undefined, query);
    button.type = "button";
    button.addEventListener("click", () => {
      input.value = query;
      updateQuery();
      showResults();
    });
    examples.append(button);
  }

  const ai = createElement("div", "lab-ai");
  const answerButton = createElement("button", "lab-generate", "AI 답변 생성");
  answerButton.type = "button";
  const privacyNotice = createElement(
    "p",
    "wiki-ai-notice",
    "검색은 이 브라우저에서만 실행됩니다. AI 답변 생성을 누르면 질문과 관련 공개 기록이 OpenAI로 전송됩니다.",
  );
  privacyNotice.id = "lab-privacy";
  privacyNotice.append(createElement("strong", undefined,
    "개인·환자·직원 정보는 입력하지 마세요. 답변은 의료 판단을 대신할 수 없습니다."));
  answerButton.setAttribute("aria-describedby", privacyNotice.id);
  input.setAttribute("aria-describedby", privacyNotice.id);
  ai.append(privacyNotice, answerButton);
  form.append(field, searchButton, examples, ai);

  const results = createElement("div", "wiki-search-results");
  results.setAttribute("aria-live", "polite");
  const answerPanel = createElement("section", "wiki-answer-panel");
  answerPanel.setAttribute("aria-live", "polite");

  const renderResults = (): number => {
    results.replaceChildren();
    if (!input.value.trim()) return 0;
    // 프로젝트명 일치는 탐색용이며 AI 답변을 뒷받침하는 근거에 포함하지 않는다.
    const matches = createProjectMatches(projects, input.value, link);
    if (matches) results.append(matches);
    const ranked = searchPublicNotes(content, input.value, 5);
    if (!ranked.length) {
      results.append(createElement("p", "wiki-search-empty", matches
        ? "프로젝트명만 일치합니다. 위 링크에서 관련 기록을 확인하세요."
        : "일치하는 공개 기록이 없습니다. 더 짧은 검색어로 다시 시도해 보세요."));
      return 0;
    }
    results.append(createElement("h3", "lab-results-heading", `검색 근거 ${ranked.length}편`));
    for (const { note, excerpt } of ranked) {
      const item = createElement("article", "wiki-search-result");
      const stamp = note.published_at ?? note.updated;
      const time = createElement("time", undefined, formatDate(stamp));
      time.dateTime = stamp;
      const meta = createElement("div", "lab-result-meta");
      meta.append(time);
      for (const tag of note.tags) meta.append(createElement("span", "tag", `#${tag}`));
      const title = createElement("h4");
      title.append(attachNoteOpener(item, note));
      item.append(meta, title, createElement("p", "wiki-search-excerpt", excerpt));
      results.append(item);
    }
    results.append(link("/garden", "Garden에서 전체 기록 보기", "text-link", "#public-notes"));
    return ranked.length;
  };

  const renderAnswer = (payload: AnswerApiResponse): void => {
    const heading = payload.mode === "generated" ? "승인된 근거로 생성한 답변" : "생성하지 않고 근거만 표시합니다";
    const sources = createElement("ol", "wiki-answer-sources");
    const copy = createElement("p", "wiki-answer-copy");
    // 응답 속 출처 ID는 현재 공개 목록에서 찾을 수 있을 때만 원문 버튼으로 연결한다.
    const citations = new Map<string, number>();
    for (const source of payload.sources) {
      const note = content.notes.find(({ id }) => id === source.id);
      if (!note || citations.has(note.id)) continue;
      citations.set(note.id, citations.size + 1);
      const item = createElement("li");
      item.append(attachNoteOpener(item, note));
      sources.append(item);
    }
    copy.textContent = payload.answer.replace(/\[([^\]]+)\]/g, (text, id: string) =>
      citations.has(id) ? `[${citations.get(id)}]` : text);
    answerPanel.replaceChildren(createElement("h3", undefined, heading), copy, sources);
  };

  function showResults(): void {
    // 직접 검색한 경우에만 결과로 이동한다. 입력 중에는 키보드 초점을 뺏지 않는다.
    if (!input.value.trim()) {
      input.focus();
      return;
    }
    results.tabIndex = -1;
    results.focus({ preventScroll: true });
    results.firstElementChild?.scrollIntoView({ block: "nearest" });
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    renderResults();
    showResults();
  });
  const setPending = (pending: boolean): void => {
    answerPanel.setAttribute("aria-busy", String(pending));
    answerButton.disabled = pending;
    answerButton.textContent = pending ? "생성 중…" : "AI 답변 생성";
  };
  const updateQuery = (): void => {
    cancelAnswerRequest();
    setPending(false);
    answerPanel.replaceChildren();
    renderResults();
  };
  input.addEventListener("input", updateQuery);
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
          "답변을 불러올 수 없습니다. 아래 검색 결과에서 원문을 확인하세요.",
        ),
      );
    } finally {
      if (activeAnswerRequest === request) {
        activeAnswerRequest = null;
        setPending(false);
      }
    }
  });
  section.append(heading, form, answerPanel, results);
  return section;
}

function createExperiments({ searchLink, link }: LabOptions): HTMLElement {
  const livingValuesPhase = phaseDefinitionsById.get("9");
  const fieldCaseStudyPhase = phaseDefinitionsById.get("10");
  const experiments = createElement("section", "experiments-section");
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
      action: searchLink,
      title: "Public Wiki Retrieval",
      question: "승인된 공개 지식만 검색하고 출처를 함께 보여 줄 수 있는가?",
      result: "이 페이지의 검색창에서 승인된 공개 기록과 원문을 확인할 수 있습니다. 기본 검색은 브라우저에서 실행됩니다.",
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
      action: link("/graph", "Map에서 연결 보기", "text-link", "#knowledge-map"),
      title: "Public Knowledge Graph",
      question: "자동 추론 없이, 사람이 선언한 관계만으로 지식 지도가 쓸모 있는가?",
      result:
        "사람이 직접 지정한 관계만 선으로 표시합니다. Map은 공개 데이터를 읽기만 하고, 연결이 없는 기록도 보여 줍니다.",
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
  heading.append(createElement("span", "lab-count", `${ledger.childElementCount}건`));
  experiments.append(heading, ledger);
  return experiments;
}

export function renderLab(options: LabOptions): HTMLElement {
  const page = createElement("div", "page page--lab");
  const layout = createElement("div", "content-section lab-layout");
  const intro = createElement("header", "lab-intro");
  const title = createElement("h1", undefined, "Lab");
  title.id = "page-title";
  title.tabIndex = -1;
  const art = createElement("img", "lab-art");
  art.alt = "";
  art.src = "/assets/lab-flask.webp";
  art.width = 720;
  art.height = 576;
  intro.append(title, createElement("p", undefined, "공개 기록에서 답의 근거를 직접 확인하세요."), art);
  const principles = createElement("details", "lab-principles");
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
  const work = createElement("div", "lab-work");
  work.append(createWikiSearch(options), createExperiments(options));
  layout.append(intro, work, principles);
  page.append(layout);
  return page;
}
