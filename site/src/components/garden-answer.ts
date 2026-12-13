import { createElement } from "../dom";
import type { PublicNote } from "../search";

type AnswerOptions = {
  input: HTMLInputElement;
  project?: string;
  getTag: () => string;
  getResults: () => readonly PublicNote[];
  attachNoteOpener: (row: HTMLElement, note: PublicNote) => HTMLButtonElement;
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

export function createGardenAnswer({ input, project, getTag, getResults, attachNoteOpener }: AnswerOptions) {
  const section = createElement("details", "garden-answer");
  const summary = createElement("summary", undefined, "AI에게 질문하기");
  const answerPanel = createElement("section", "wiki-answer-panel");
  answerPanel.setAttribute("aria-live", "polite");
  const examples = createElement("div", "answer-examples");
  examples.append(createElement("span", undefined, "추천 검색어"));
  for (const query of ["내시경 일정", "공개 승인", "자동화"]) {
    const button = createElement("button", undefined, query);
    button.type = "button";
    button.addEventListener("click", () => {
      input.value = query;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.focus();
    });
    examples.append(button);
  }

  const ai = createElement("div", "answer-controls");
  const answerButton = createElement("button", "answer-generate", "AI 답변 생성");
  answerButton.type = "button";
  const privacyNotice = createElement(
    "p",
    "wiki-ai-notice",
    "위 검색창에 질문을 입력하세요. 검색은 이 브라우저에서만 실행됩니다. AI 답변 생성을 누르면 질문과 관련 공개 기록이 OpenAI로 전송됩니다.",
  );
  privacyNotice.id = "garden-privacy";
  privacyNotice.append(createElement("strong", undefined,
    "개인·환자·직원 정보는 입력하지 마세요. 답변은 의료 판단을 대신할 수 없습니다."));
  answerButton.setAttribute("aria-describedby", privacyNotice.id);
  input.setAttribute("aria-describedby", privacyNotice.id);
  ai.append(privacyNotice, answerButton);
  const renderAnswer = (payload: AnswerApiResponse): void => {
    const heading = payload.mode === "generated" ? "승인된 근거로 생성한 답변" : "생성하지 않고 근거만 표시합니다";
    const sources = createElement("ol", "wiki-answer-sources");
    const copy = createElement("p", "wiki-answer-copy");
    // 응답 속 출처 ID는 현재 공개 목록에서 찾을 수 있을 때만 원문 버튼으로 연결한다.
    const citations = new Map<string, number>();
    for (const source of payload.sources) {
      const note = getResults().find(({ id }) => id === source.id);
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

  const setPending = (pending: boolean): void => {
    answerPanel.setAttribute("aria-busy", String(pending));
    answerButton.disabled = pending;
    answerButton.textContent = pending ? "생성 중…" : "AI 답변 생성";
  };
  const clear = (): void => {
    cancelAnswerRequest();
    setPending(false);
    answerPanel.replaceChildren();
  };
  answerButton.addEventListener("click", async () => {
    const query = input.value.trim();
    answerPanel.replaceChildren();
    if (!query || getResults().length === 0) {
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
        body: JSON.stringify({ query, project, tag: getTag() === "all" ? undefined : getTag() }),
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
  section.append(summary, examples, ai, answerPanel);
  return { section, clear };
}
