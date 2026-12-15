// 사이버 오피스 화면 (ADR-0014, 설계 문서 9장). 읽기 전용: PR 링크 말고는 아무것도 바꾸지 않는다.
import "./office.css";
import { ANCHORS } from "./anchors";
import { coffeeBreaks } from "./coffee-breaks";
import { createJazzPlayer } from "./jazz";
import { HOME, MAX_ZOOM, clampCamera, panBy, pinchCamera, viewBoxAttr, viewBoxOf, zoomAt, type Camera, type Pinch } from "./camera";
import { LOG_LIMIT, PLAY_LIMIT, deriveEvents, phaseOf, type OfficeEvent } from "./events";
import { updateSceneArt } from "./office-art";
import { buildScene } from "./scene";
import type { OfficePr, OfficeState } from "./state";
import {
  CI_LABEL,
  OWNER_LABEL,
  bubbleFor,
  dayHeading,
  dayItemText,
  daySummary,
  formatKst,
  gardenerSummary,
  MOOD_LABEL,
  moodFor,
  noteCounts,
  ownerCounts,
  planTotals,
  projectName,
  prsFor,
  safeDayUrl,
  safePrUrl,
  selectionKey,
  selectionTitle,
  shiftLine,
  stageLine,
  todayOf,
  type RoutineRole,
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
  // 확대·이동 상태. 30초 갱신으로 장면을 다시 그려도 유지한다.
  camera: Camera;
};

const app: AppState = {
  data: null,
  lastSuccess: null,
  error: null,
  errorDetail: "",
  selection: { kind: "owner", owner: "boss" },
  view: "office",
  log: [],
  camera: HOME,
};

// 탭이 숨겨진 사이에 쌓인 변화는 재생하지 않고 한 줄로 요약한다.
let wasAway = false;
// 두 손가락을 한 번 써 보면 안내를 더 보이지 않는다.
let pinched = false;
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
  if (key === "planner") return { kind: "planner" };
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
  if (pr.noteReview === "waiting") tags.push("노트 승인 대기");
  if (pr.noteReview === "approved") tags.push("승인됨 · 병합 대기");
  tags.push(pr.stale ? `${pr.ageDays}일 멈춤 · 병합 또는 닫기 결정` : `${pr.ageDays}일 전`);
  return h("li", { class: "office-pr" }, [
    link,
    h("div", { class: "office-pr-tags" }, tags.map((tag) => h("span", { class: tag.includes("실패") || tag === "충돌" || tag.includes("멈춤") ? "is-alert" : "" }, [tag]))),
  ]);
}

// 예약 근무가 있는 자리(ADR-0015)
function routineRoleOf(selection: Selection): RoutineRole | null {
  if (selection.kind === "planner" || selection.kind === "gardener") return selection.kind;
  if (selection.kind === "owner" && selection.owner === "lead") return "lead";
  return null;
}

// 기획 비서 자리: 프로젝트별 plan 카드 수. 이슈 내용은 받지 않고 숫자만 보인다.
function planList(state: OfficeState): HTMLElement {
  const plans = state.routines?.plans ?? null;
  if (!plans) return h("p", { class: "office-empty" }, ["Issues 읽기 권한이 필요합니다(토큰 설정). 권한을 더하면 카드 수가 보입니다."]);
  return h(
    "ul",
    { class: "office-plan-list" },
    plans.map((plan) => h("li", {}, [h("span", {}, [projectName(state, plan.project)]), h("span", {}, [`제안 ${plan.waiting} · 채택 ${plan.ready}`])])),
  );
}

function panel(state: OfficeState): HTMLElement {
  const selection = app.selection;
  const prs = prsFor(state, selection);
  const heading = h("h2", { id: "office-panel-title" }, [selectionTitle(state, selection)]);
  const summaryText = selection.kind === "gardener"
    ? gardenerSummary(state)
    : selection.kind === "planner"
      ? planSummary(state)
      : bubbleFor(state, selection) || "표시할 PR이 없습니다";
  const summary = h("p", { class: "office-panel-summary" }, [summaryText]);
  const role = routineRoleOf(selection);
  const shift = role ? h("p", { class: "office-shift-line" }, [`근무표 · ${shiftLine(state, role, new Date())}`]) : null;
  // 책상 게이지와 같은 숫자(설계 문서 10장 단계 6)
  const stages = selection.kind === "staff" || selection.kind === "project"
    ? h("p", { class: "office-stage-line" }, [`진행 · ${stageLine(state, selection.project)}`])
    : null;
  const mood = selection.kind === "project" ? null : h("p", { class: "office-mood-line" }, [`표정 · ${MOOD_LABEL[moodFor(state, selection, phaseOf(new Date()))]}`]);
  const list = selection.kind === "planner"
    ? planList(state)
    : prs.length
      ? h("ul", { class: "office-pr-list" }, prs.map((pr) => prItem(state, pr)))
      : h("p", { class: "office-empty" }, ["지금 이 자리에 걸린 PR이 없습니다."]);
  return h("aside", { class: "office-panel", "aria-labelledby": "office-panel-title", "aria-live": "polite" }, [heading, summary, stages, shift, mood, list, eventLog(), dayJournal(state, DAY_PANEL_LIMIT)]);
}

function planSummary(state: OfficeState): string {
  const totals = planTotals(state);
  if (!totals) return "plan 카드를 읽지 못했습니다";
  return `제안 ${totals.waiting}건 · 채택 대기 ${totals.ready}건 · 채택은 사람이 ready 라벨로`;
}

// 오늘 업무 일지(설계 문서 10장 단계 8). 패널에는 최근 limit건, 목록 보기에는 전부 보인다.
const DAY_PANEL_LIMIT = 8;
function dayJournal(state: OfficeState, limit?: number): HTMLElement {
  const day = todayOf(state);
  const items = (day?.items ?? []).slice(0, limit ?? Infinity);
  const heading = dayHeading(phaseOf(new Date()));
  const list = items.length
    ? h("ol", { class: "office-day-list" }, items.map((item) => {
        const url = safeDayUrl(item.url);
        const text = dayItemText(state, item);
        return h("li", { "data-day-kind": item.kind }, [
          h("time", { datetime: item.at }, [formatKst(item.at)]),
          " ",
          url ? h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, [text]) : h("span", {}, [text]),
        ]);
      }))
    : null;
  const more = limit !== undefined && (day?.items.length ?? 0) > limit
    ? h("p", { class: "office-empty" }, [`나머지 ${(day?.items.length ?? 0) - limit}건은 목록 보기에서`])
    : null;
  return h("section", { class: "office-day", "aria-label": heading }, [
    h("h3", {}, [heading]),
    h("p", { class: "office-day-summary" }, [daySummary(day)]),
    list,
    more,
  ]);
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
  return h("div", { class: "office-list" }, [dayJournal(state), ...sections]);
}

const jazz = createJazzPlayer();
// 커피잔 위로 여백을 조금 더 둔다. 직접 이동·축소하면 일반 카메라로 돌아간다.
const coffeeView = clampCamera({ cx: ANCHORS.coffee.x, cy: ANCHORS.coffee.y - 10, scale: MAX_ZOOM });

function header(state: OfficeState | null): HTMLElement {
  const counts = state ? ownerCounts(state) : null;
  const chips = counts
    ? h("ul", { class: "office-chips", "aria-label": "역할별 PR 수" }, [
        h("li", {}, [`사장 결재 ${counts.boss}`]),
        h("li", {}, [`팀장 리뷰 ${counts.lead}`]),
        h("li", {}, [`사원 작업 ${counts.staff}`]),
        h("li", {}, [`실장 CI ${counts.manager}`]),
        h("li", {}, [`노트 승인 ${noteCounts(state!).waiting}`]),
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
    toggle ? h("div", { class: "office-actions" }, [jazz.element, toggle]) : null,
    warning,
    state?.partial ? h("p", { class: "office-warning" }, ["일부 상태를 읽지 못했습니다(GitHub 권한 또는 호출 한도). 읽은 것만 보여 줍니다."]) : null,
  ]);
}

function message(title: string, body: string): HTMLElement {
  return h("div", { class: "office-message", role: "alert" }, [h("h1", {}, [title]), h("p", {}, [body])]);
}

let breaks: ReturnType<typeof coffeeBreaks>;

function render(root: HTMLElement): void {
  const focus = document.activeElement?.getAttribute("data-select");
  draw(root);
  breaks.sync();
  if (focus) root.querySelector<SVGElement>(`[data-select="${CSS.escape(focus)}"]`)?.focus();
}

function draw(root: HTMLElement): void {
  const coffeeFocused = document.activeElement?.matches(".office-coffee");
  const jazzFocus = jazz.element.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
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
  jazzFocus?.focus({ preventScroll: true });
  if (app.view === "list") {
    root.append(listView(state));
    return;
  }
  const svg = buildScene(state, selectionKey(app.selection), phaseOf(new Date()));
  const coffee = h("button", { type: "button", class: "office-coffee", "data-action": "coffee" }, [
    h("span", { "aria-hidden": "true" }, ["☕︎"]),
    h("span", { class: "office-coffee-label" }),
  ]);
  const zoom = h("div", { class: "office-zoom", role: "group", "aria-label": "사무실 확대" }, [
    h("button", { type: "button", "data-action": "zoom-in", "aria-label": "확대" }, ["+"]),
    h("button", { type: "button", "data-action": "zoom-out", "aria-label": "축소" }, ["−"]),
    h("button", { type: "button", "data-action": "zoom-reset", "aria-label": "원래 크기" }, ["↺"]),
  ]);
  const hint = h("p", { class: "office-touch-hint", "aria-hidden": "true" }, ["두 손가락으로 확대·이동"]);
  const scene = h("div", { class: `office-stage${pinched ? " has-pinched" : ""}` }, [svg, coffee, zoom, hint]);
  root.append(h("div", { class: "office-layout" }, [scene, panel(state)]));
  setCamera(root, app.camera);
  if (coffeeFocused) coffee.focus({ preventScroll: true });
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
    // 이동 중인 인형의 위치는 휴식 동작이 관리한다. 사건 기록과 숫자는 항상 갱신한다.
    if (!node || node.hasAttribute("data-break")) return;
    node.classList.add(name);
    marks.push([node, name]);
    // 인물과 앞가림 위의 이름표·느낌표가 한 동작으로 보이게 한다.
    const key = node.getAttribute("data-select");
    const caption = key && svg.querySelector(`[data-caption="${CSS.escape(key)}"]`);
    if (caption) {
      caption.classList.add(name);
      marks.push([caption, name]);
    }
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
        // 두 레이어에서 동일한 이동 거리를 상속한다.
        svg.style.setProperty("--office-dx", `${Math.round(dx * 0.8)}px`);
        svg.style.setProperty("--office-dy", `${Math.round(dy * 0.8)}px`);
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
    case "note_approved":
    case "plan_adopted":
      mark(actor(event.actor), "is-cheer");
      break;
    case "plan_proposed":
      mark(actor("planner"), "is-bounce");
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
    const canPlay = !away && !reducedMotion() && app.view === "office" && app.camera !== coffeeView && root.querySelector(".office-scene");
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
      jazz.stop();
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

// ---- 확대·이동 ----
function sceneOf(root: HTMLElement): SVGSVGElement | null {
  return root.querySelector<SVGSVGElement>(".office-scene");
}

function setCamera(root: HTMLElement, camera: Camera): void {
  app.camera = camera;
  const svg = sceneOf(root);
  if (svg) {
    svg.setAttribute("viewBox", viewBoxAttr(camera));
    svg.setAttribute("aria-label", camera === coffeeView ? "창가 커피 코너" : "아이소메트릭 사무실. 캐릭터를 누르면 오른쪽에 그 차례의 PR 목록이 나온다.");
    updateSceneArt(svg, camera.scale);
  }
  const stage = root.querySelector(".office-stage");
  stage?.classList.toggle("is-zoomed", camera.scale > 1);
  stage?.classList.toggle("is-coffee", camera === coffeeView);
  const label = stage?.querySelector(".office-coffee-label");
  const name = camera === coffeeView ? "전체 보기" : "커피 한잔";
  if (label && label.textContent !== name) label.textContent = name;
}

// 화면 좌표 → 장면 안의 비율(0~1)
function fractionOf(svg: SVGSVGElement, clientX: number, clientY: number): { x: number; y: number } {
  const rect = svg.getBoundingClientRect();
  return { x: (clientX - rect.left) / Math.max(rect.width, 1), y: (clientY - rect.top) / Math.max(rect.height, 1) };
}

function scenePoint(svg: SVGSVGElement, clientX: number, clientY: number): { x: number; y: number } {
  const box = viewBoxOf(app.camera);
  const f = fractionOf(svg, clientX, clientY);
  return { x: box.x + f.x * box.width, y: box.y + f.y * box.height };
}

function attachCamera(root: HTMLElement): { consumeDrag: () => boolean } {
  const center = () => {
    const box = viewBoxOf(app.camera);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  root.addEventListener("click", (event) => {
    const action = (event.target as Element).closest("[data-action]")?.getAttribute("data-action");
    if (action === "coffee") setCamera(root, app.camera === coffeeView ? HOME : coffeeView);
    else if (action === "zoom-in" && app.camera.scale < MAX_ZOOM) setCamera(root, zoomAt(app.camera, center(), 1.4));
    else if (action === "zoom-out") setCamera(root, zoomAt(app.camera, center(), 1 / 1.4));
    else if (action === "zoom-reset") setCamera(root, HOME);
  });

  // PC 휠: 커서가 가리킨 곳을 중심으로 확대. 끝에 닿으면 휠을 가로채지 않아 페이지가 스크롤된다.
  root.addEventListener(
    "wheel",
    (event) => {
      const svg = (event.target as Element).closest?.(".office-scene") as SVGSVGElement | null;
      if (!svg || event.deltaY === 0) return;
      const factor = Math.exp(-event.deltaY * (event.ctrlKey || event.metaKey ? 0.01 : 0.0015));
      const next = zoomAt(app.camera, scenePoint(svg, event.clientX, event.clientY), factor);
      if (next.scale === app.camera.scale) return;
      event.preventDefault();
      setCamera(root, next);
    },
    { passive: false },
  );

  // 두 손가락: 벌리고 오므려 확대, 함께 끌어 이동. 한 손가락은 페이지 스크롤과 캐릭터 선택에 둔다.
  let pinch: Pinch | null = null;
  const touchInfo = (svg: SVGSVGElement, touches: TouchList) => {
    const a = fractionOf(svg, touches[0].clientX, touches[0].clientY);
    const b = fractionOf(svg, touches[1].clientX, touches[1].clientY);
    const rect = svg.getBoundingClientRect();
    return {
      center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      distance: Math.hypot((b.x - a.x) * rect.width, (b.y - a.y) * rect.height),
    };
  };
  root.addEventListener(
    "touchstart",
    (event) => {
      const svg = (event.target as Element).closest?.(".office-scene") as SVGSVGElement | null;
      if (!svg || event.touches.length < 2) return;
      event.preventDefault();
      const { center: c, distance } = touchInfo(svg, event.touches);
      pinch = { camera: app.camera, center: c, distance };
      pinched = true;
      root.querySelector(".office-stage")?.classList.add("has-pinched");
    },
    { passive: false },
  );
  root.addEventListener(
    "touchmove",
    (event) => {
      const svg = sceneOf(root);
      if (!pinch || !svg || event.touches.length < 2) return;
      event.preventDefault();
      const { center: c, distance } = touchInfo(svg, event.touches);
      setCamera(root, pinchCamera(pinch, c, distance));
    },
    { passive: false },
  );
  const endTouch = (event: TouchEvent) => {
    const svg = sceneOf(root);
    if (svg && event.touches.length >= 2) {
      const { center: c, distance } = touchInfo(svg, event.touches);
      pinch = { camera: app.camera, center: c, distance };
    } else {
      pinch = null;
    }
  };
  root.addEventListener("touchend", endTouch);
  root.addEventListener("touchcancel", endTouch);

  // 마우스: 확대한 상태에서 끌어 이동. 끈 뒤의 클릭은 캐릭터 선택으로 보지 않는다.
  let drag: { id: number; x: number; y: number; moved: boolean } | null = null;
  let suppressClick = false;
  root.addEventListener("pointerdown", (event) => {
    const svg = (event.target as Element).closest?.(".office-scene");
    if (!svg || event.pointerType !== "mouse" || event.button !== 0 || app.camera.scale <= 1) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  });
  root.addEventListener("pointermove", (event) => {
    const svg = sceneOf(root);
    if (!drag || !svg || drag.id !== event.pointerId) return;
    const dxPx = event.clientX - drag.x;
    const dyPx = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dxPx, dyPx) < 4) return;
    drag.moved = true;
    const rect = svg.getBoundingClientRect();
    const box = viewBoxOf(app.camera);
    setCamera(root, panBy(app.camera, (dxPx / rect.width) * box.width, (dyPx / rect.height) * box.height));
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  const endDrag = (event: PointerEvent) => {
    if (drag?.id !== event.pointerId) return;
    suppressClick = drag.moved;
    drag = null;
  };
  root.addEventListener("pointerup", endDrag);
  root.addEventListener("pointercancel", endDrag);
  return {
    consumeDrag: () => {
      const was = suppressClick;
      suppressClick = false;
      return was;
    },
  };
}

function select(root: HTMLElement, key: string): void {
  app.selection = parseSelection(key);
  render(root);
}

export function startOffice(root: HTMLElement): void {
  breaks = coffeeBreaks(root);
  const camera = attachCamera(root);
  let resizePending = false;
  window.addEventListener("resize", () => {
    if (resizePending) return;
    resizePending = true;
    window.requestAnimationFrame(() => {
      resizePending = false;
      const svg = sceneOf(root);
      if (svg) updateSceneArt(svg, app.camera.scale);
    });
  });
  root.addEventListener("click", (event) => {
    const target = event.target as Element;
    if (camera.consumeDrag()) return;
    if (target.closest("[data-action='toggle-view']")) {
      app.view = app.view === "office" ? "list" : "office";
      render(root);
      return;
    }
    const key = target.closest("[data-select]")?.getAttribute("data-select")
      ?? target.closest("[data-caption]")?.getAttribute("data-caption");
    if (key) select(root, key);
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
