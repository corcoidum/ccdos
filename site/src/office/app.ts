// 사이버 오피스 화면 (ADR-0014, 설계 문서 9장). 읽기 전용: PR 링크 말고는 아무것도 바꾸지 않는다.
import "./office.css";
import { LOG_LIMIT, PLAY_LIMIT, deriveEvents, phaseOf, type OfficeEvent } from "./events";
import { buildScene } from "./scene";
import type { OfficePr, OfficeState } from "./state";
import {
  CI_LABEL,
  OWNER_LABEL,
  bubbleFor,
  formatKst,
  ownerCounts,
  projectName,
  prsFor,
  safePrUrl,
  selectionKey,
  selectionTitle,
  type Selection,
} from "./view-model";

const POLL_MS = 30_000;
const STATE_URL = "/api/office/state";
// 사건 하나의 재생 시간과 다음 사건까지의 쉼(설계 문서 7장: 이동은 1.2초 안)
const EVENT_MS = 1200;
const EVENT_GAP_MS = 200;

type ViewMode = "office" | "list";

type AppState = {
  data: OfficeState | null;
  lastSuccess: string | null;
  error: "unauthorized" | "not-configured" | "failed" | null;
  errorDetail: string;
  selection: Selection;
  view: ViewMode;
  // 이 탭이 열려 있는 동안만 기억하는 사건 기록(새로고침하면 사라진다)
  log: { at: string; text: string }[];
};

const app: AppState = {
  data: null,
  lastSuccess: null,
  error: null,
  errorDetail: "",
  selection: { kind: "owner", owner: "boss" },
  view: "office",
  log: [],
};

// 탭이 숨겨진 사이에 쌓인 변화는 재생하지 않고 한 줄로 요약한다.
let wasAway = false;
let loading = false;

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  children: (Node | string | null)[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  for (const child of children) if (child !== null) node.append(child);
  return node;
}

function parseSelection(key: string): Selection {
  if (key === "boss" || key === "lead" || key === "manager") return { kind: "owner", owner: key };
  if (key.startsWith("staff:")) return { kind: "staff", project: key.slice(6) };
  if (key.startsWith("project:")) return { kind: "project", project: key.slice(8) };
  return { kind: "gardener" };
}

function prItem(state: OfficeState, pr: OfficePr): HTMLLIElement {
  const url = safePrUrl(pr.url);
  const title = `${projectName(state, pr.project)} #${pr.number} ${pr.title}`;
  const link = url ? h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, [title]) : h("span", {}, [title]);
  const tags: string[] = [CI_LABEL[pr.ci]];
  if (pr.mergeable === "conflict") tags.push("충돌");
  if (pr.draft) tags.push("draft");
  if (pr.verdict) tags.push(pr.verdict === "READY_FOR_HUMAN" ? "리뷰 통과" : "수정 요청");
  tags.push(pr.stale ? `${pr.ageDays}일 멈춤 · 병합 또는 닫기 결정` : `${pr.ageDays}일 전`);
  return h("li", { class: "office-pr" }, [
    link,
    h("div", { class: "office-pr-tags" }, tags.map((tag) => h("span", { class: tag.includes("실패") || tag === "충돌" || tag.includes("멈춤") ? "is-alert" : "" }, [tag]))),
  ]);
}

function panel(state: OfficeState): HTMLElement {
  const prs = prsFor(state, app.selection);
  const heading = h("h2", { id: "office-panel-title" }, [selectionTitle(state, app.selection)]);
  const summary = h("p", { class: "office-panel-summary" }, [bubbleFor(state, app.selection) || "표시할 PR이 없습니다"]);
  const list = prs.length
    ? h("ul", { class: "office-pr-list" }, prs.map((pr) => prItem(state, pr)))
    : h("p", { class: "office-empty" }, ["지금 이 자리에 걸린 PR이 없습니다."]);
  return h("aside", { class: "office-panel", "aria-labelledby": "office-panel-title", "aria-live": "polite" }, [heading, summary, list, eventLog()]);
}

function eventLog(): HTMLElement {
  const items = app.log.length
    ? h("ol", { class: "office-log-list" }, app.log.map((entry) => h("li", {}, [h("time", { datetime: entry.at }, [formatKst(entry.at)]), ` ${entry.text}`])))
    : h("p", { class: "office-empty" }, ["들어온 뒤로 바뀐 것이 없습니다."]);
  return h("section", { class: "office-log", "aria-label": "방금 일어난 일" }, [h("h3", {}, ["방금 일어난 일"]), items]);
}

function listView(state: OfficeState): HTMLElement {
  const sections = (["boss", "lead", "staff", "manager"] as const).map((owner) => {
    const prs = state.prs.filter((pr) => pr.owner === owner);
    return h("section", { class: "office-list-section" }, [
      h("h2", {}, [`${OWNER_LABEL[owner]} · ${prs.length}건`]),
      prs.length ? h("ul", { class: "office-pr-list" }, prs.map((pr) => prItem(state, pr))) : h("p", { class: "office-empty" }, ["없음"]),
    ]);
  });
  return h("div", { class: "office-list" }, sections);
}

function header(state: OfficeState | null): HTMLElement {
  const counts = state ? ownerCounts(state) : null;
  const chips = counts
    ? h("ul", { class: "office-chips", "aria-label": "역할별 PR 수" }, [
        h("li", {}, [`사장 결재 ${counts.boss}`]),
        h("li", {}, [`팀장 리뷰 ${counts.lead}`]),
        h("li", {}, [`사원 작업 ${counts.staff}`]),
        h("li", {}, [`실장 CI ${counts.manager}`]),
      ])
    : null;
  const status = app.lastSuccess ? `${formatKst(app.lastSuccess)} 갱신 · 30초마다 · 읽기 전용` : "불러오는 중";
  const warning = app.error === "failed" && app.lastSuccess
    ? h("p", { class: "office-warning", role: "status" }, [`갱신 실패(${app.errorDetail || "원인 모름"}) · 마지막 성공 ${formatKst(app.lastSuccess)}`])
    : null;
  const toggle = state
    ? h("button", { type: "button", class: "office-toggle", "data-action": "toggle-view", "aria-pressed": app.view === "list" ? "true" : "false" }, [
        app.view === "list" ? "사무실 보기" : "목록 보기",
      ])
    : null;
  return h("header", { class: "office-header" }, [
    h("div", { class: "office-title" }, [h("h1", {}, ["CORCOIDUM 오피스"]), h("p", { class: "office-status" }, [status])]),
    chips,
    toggle,
    warning,
    state?.partial ? h("p", { class: "office-warning" }, ["일부 상태를 읽지 못했습니다(GitHub 권한 또는 호출 한도). 읽은 것만 보여 줍니다."]) : null,
  ]);
}

function message(title: string, body: string): HTMLElement {
  return h("div", { class: "office-message", role: "alert" }, [h("h1", {}, [title]), h("p", {}, [body])]);
}

function render(root: HTMLElement): void {
  const focusedKey = (document.activeElement as Element | null)?.getAttribute?.("data-select") ?? null;
  root.replaceChildren();
  if (app.error === "unauthorized") {
    root.append(message("입장 권한이 없습니다", "이 공간은 소유자만 들어올 수 있습니다."));
    return;
  }
  if (app.error === "not-configured" && !app.data) {
    root.append(message("아직 준비 중입니다", "오피스 데이터 연결이 설정되지 않았습니다."));
    return;
  }
  if (!app.data) {
    root.append(header(null));
    if (app.error === "failed") {
      root.append(message("불러오지 못했습니다", `잠시 뒤 다시 시도합니다. (${app.errorDetail || "원인 모름"})`));
    }
    return;
  }
  const state = app.data;
  root.append(header(state));
  if (app.view === "list") {
    root.append(listView(state));
    return;
  }
  const scene = h("div", { class: "office-stage" }, [buildScene(state, selectionKey(app.selection), phaseOf(new Date()))]);
  root.append(h("div", { class: "office-layout" }, [scene, panel(state)]));
  if (focusedKey) (root.querySelector(`[data-select="${CSS.escape(focusedKey)}"]`) as SVGElement | null)?.focus();
}

// 원인을 짐작할 수 있게 상태 코드만 보여 준다. 응답 본문 원문은 쓰지 않는다.
async function describeFailure(response: Response): Promise<string> {
  const parts = [`HTTP ${response.status}`];
  try {
    const body = (await response.json()) as { githubStatus?: unknown; call?: unknown };
    if (typeof body.githubStatus === "number") parts.push(`GitHub ${body.githubStatus}`);
    if (typeof body.call === "string" && /^[a-z]+$/.test(body.call)) parts.push(body.call);
  } catch {
    // JSON이 아니면 상태 코드만 쓴다.
  }
  return parts.join(" · ");
}

function reducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

// 지금 화면(바뀌기 전 장면)에 사건 하나의 움직임 class를 붙인다. 되돌리는 함수를 돌려준다.
function animate(root: HTMLElement, event: OfficeEvent): () => void {
  const svg = root.querySelector<SVGSVGElement>(".office-scene");
  if (!svg) return () => undefined;
  const actor = (key: string) => svg.querySelector<SVGGElement>(`[data-select="${CSS.escape(key)}"]`);
  const marks: [Element, string][] = [];
  const mark = (node: Element | null, name: string) => {
    if (!node) return;
    node.classList.add(name);
    marks.push([node, name]);
  };
  switch (event.kind) {
    case "pr_opened":
      mark(actor(event.actor), "is-arrive");
      break;
    case "ci_passed":
      mark(svg, "is-ci-pass");
      mark(actor("manager"), "is-cheer");
      break;
    case "ci_failed":
      mark(svg, "is-ci-fail");
      mark(actor(event.actor), "is-alarm");
      break;
    case "reviewed": {
      // 팀장이 정해진 길로 작성자 자리까지 갔다가 돌아온다.
      const lead = actor("lead");
      const target = event.target ? actor(event.target) : null;
      if (lead && target && target !== lead) {
        const dx = Number(target.dataset.x) - Number(lead.dataset.x);
        const dy = Number(target.dataset.y) - Number(lead.dataset.y);
        lead.style.setProperty("--office-dx", `${Math.round(dx * 0.8)}px`);
        lead.style.setProperty("--office-dy", `${Math.round(dy * 0.8)}px`);
        mark(lead, "is-walk");
      } else {
        mark(lead, "is-cheer");
      }
      break;
    }
    case "needs_human":
      mark(actor("boss"), "is-bounce");
      break;
    case "stale":
      mark(svg, "is-stale");
      mark(actor("boss"), "is-alarm");
      break;
    case "pr_left":
      mark(svg, "is-done");
      break;
  }
  return () => {
    for (const [node, name] of marks) node.classList.remove(name);
  };
}

async function play(root: HTMLElement, events: OfficeEvent[]): Promise<void> {
  root.classList.add("is-playing");
  for (const event of events) {
    const undo = animate(root, event);
    await wait(EVENT_MS);
    undo();
    await wait(EVENT_GAP_MS);
  }
  root.classList.remove("is-playing");
}

function remember(entries: { at: string; text: string }[]): void {
  app.log = [...entries.slice().reverse(), ...app.log].slice(0, LOG_LIMIT);
}

// 새 state를 받으면 사건을 계산하고, 바뀌기 전 장면에서 재생한 뒤에 숫자를 바꾼다(설계 문서 7장).
async function absorb(root: HTMLElement, next: OfficeState): Promise<void> {
  const events = deriveEvents(app.data, next);
  const away = wasAway;
  wasAway = false;
  if (events.length > 0) {
    if (away) remember([{ at: next.generatedAt, text: `자리를 비운 동안 ${events.length}건` }]);
    else remember(events);
    const canPlay = !away && !reducedMotion() && app.view === "office" && root.querySelector(".office-scene");
    if (canPlay) await play(root, events.slice(0, PLAY_LIMIT));
  }
  app.data = next;
}

async function load(root: HTMLElement): Promise<void> {
  // 재생 중에 또 불러오지 않는다. 다음 폴링에서 다시 읽는다.
  if (loading) return;
  loading = true;
  try {
    const response = await fetch(STATE_URL, { headers: { Accept: "application/json" }, credentials: "same-origin" });
    if (response.status === 401 || response.status === 403) {
      app.error = "unauthorized";
      app.data = null;
    } else if (response.status === 503) {
      app.error = "not-configured";
    } else if (!response.ok) {
      app.error = "failed";
      app.errorDetail = await describeFailure(response);
    } else {
      const next = (await response.json()) as OfficeState;
      await absorb(root, next);
      app.lastSuccess = next.generatedAt;
      app.error = null;
      app.errorDetail = "";
    }
  } catch {
    app.error = "failed";
    app.errorDetail = "응답을 읽지 못함";
  } finally {
    loading = false;
  }
  render(root);
}

function select(root: HTMLElement, key: string): void {
  app.selection = parseSelection(key);
  render(root);
}

export function startOffice(root: HTMLElement): void {
  root.addEventListener("click", (event) => {
    const target = event.target as Element;
    if (target.closest("[data-action='toggle-view']")) {
      app.view = app.view === "office" ? "list" : "office";
      render(root);
      return;
    }
    const actor = target.closest("[data-select]");
    if (actor) select(root, actor.getAttribute("data-select") ?? "boss");
  });
  root.addEventListener("keydown", (event) => {
    const actor = (event.target as Element).closest?.("[data-select]");
    if (actor && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      select(root, actor.getAttribute("data-select") ?? "boss");
    }
  });

  let timer: number | undefined;
  const schedule = () => {
    window.clearTimeout(timer);
    if (document.visibilityState === "visible" && app.error !== "unauthorized") {
      timer = window.setTimeout(async () => {
        await load(root);
        schedule();
      }, POLL_MS);
    }
  };
  // 탭이 숨겨지면 폴링을 멈추고, 돌아오면 바로 한 번 갱신한다.
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState === "visible") {
      await load(root);
    } else if (app.data) {
      wasAway = true;
    }
    schedule();
  });
  render(root);
  void load(root).then(schedule);
}

const root = document.getElementById("office");
if (root) startOffice(root);
