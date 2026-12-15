// 사이버 오피스 화면 모델. state JSON을 캐릭터·패널이 쓰는 값으로 바꾼다. DOM을 만지지 않는다.
import type { CiState, DayKind, OfficeDay, OfficeDayItem, OfficePr, OfficeProject, OfficeState, Owner } from "./state";
import type { DayPhase } from "./events";

export type Selection =
  | { kind: "owner"; owner: Exclude<Owner, "staff"> }
  | { kind: "staff"; project: string }
  | { kind: "gardener" }
  | { kind: "planner" }
  | { kind: "project"; project: string };

export const OWNER_LABEL: Record<Owner, string> = {
  boss: "사장",
  lead: "팀장 · Claude",
  staff: "사원 · Codex",
  manager: "실장 · 자동화",
};

export const CI_LABEL: Record<CiState, string> = {
  success: "CI 통과",
  failure: "CI 실패",
  pending: "CI 진행 중",
  none: "CI 없음",
  unknown: "CI 모름",
};

// 사원 책상에 앉는 프로젝트. openkiki는 팀장 책상 옆 서류 더미로 보여 준다(설계 문서 5장).
export const DESK_LIMIT = 3;
export function deskProjects(state: OfficeState): OfficeProject[] {
  return state.projects.filter((project) => project.key !== "openkiki").slice(0, DESK_LIMIT);
}

export function selectionKey(selection: Selection): string {
  switch (selection.kind) {
    case "owner":
      return selection.owner;
    case "staff":
      return `staff:${selection.project}`;
    case "project":
      return `project:${selection.project}`;
    case "planner":
      return "planner";
    default:
      return "gardener";
  }
}

export function prsFor(state: OfficeState, selection: Selection): OfficePr[] {
  switch (selection.kind) {
    case "owner":
      return state.prs.filter((pr) => pr.owner === selection.owner);
    case "staff":
      return state.prs.filter((pr) => pr.owner === "staff" && pr.project === selection.project);
    case "project":
      return state.prs.filter((pr) => pr.project === selection.project);
    case "planner":
      // 기획 비서는 PR이 아니라 plan 이슈 카드를 다룬다. 카드 수는 planTotals로 본다.
      return [];
    default:
      // 정원사 자리: 정원사 초안 PR과 공개 노트 승인 PR(설계 문서 14장)
      return state.prs.filter((pr) => pr.authorKind === "gardener" || pr.noteReview === "waiting" || pr.noteReview === "approved");
  }
}

export function projectName(state: OfficeState, key: string): string {
  return state.projects.find((project) => project.key === key)?.name ?? key;
}

export function selectionTitle(state: OfficeState, selection: Selection): string {
  switch (selection.kind) {
    case "owner":
      return OWNER_LABEL[selection.owner];
    case "staff":
      return `사원 · ${projectName(state, selection.project)}`;
    case "project":
      return `${projectName(state, selection.project)} 전체`;
    case "planner":
      return "기획 비서";
    default:
      return "정원사";
  }
}

export function ownerCounts(state: OfficeState): Record<Owner, number> {
  const counts: Record<Owner, number> = { boss: 0, lead: 0, staff: 0, manager: 0 };
  for (const pr of state.prs) counts[pr.owner] += 1;
  return counts;
}

// 말풍선 문구. 숫자는 state에서만 나온다.
export function bubbleFor(state: OfficeState, selection: Selection): string {
  const prs = prsFor(state, selection);
  const n = prs.length;
  switch (selection.kind) {
    case "owner":
      if (selection.owner === "boss") return n ? `결재 ${n}건` : "여유";
      if (selection.owner === "lead") return n ? `리뷰 ${n}건` : "대기";
      return n ? `CI ${n}건 진행` : "대기";
    case "staff":
      if (!n) return "대기";
      return prs.some((pr) => pr.ci === "failure" || pr.mergeable === "conflict") ? "고치는 중" : `작업 ${n}건`;
    case "project":
      return n ? `${n}건` : "";
    case "planner": {
      const totals = planTotals(state);
      if (!totals) return "권한 필요";
      return totals.waiting ? `제안 ${totals.waiting}건` : "대기";
    }
    default: {
      const waiting = noteCounts(state).waiting;
      if (waiting) return `승인 대기 ${waiting}건`;
      return n ? `초안 ${n}건` : "";
    }
  }
}

// 정원사 숫자: 초안 PR, 승인 라벨을 기다리는 노트 PR, 라벨을 받고 병합을 기다리는 노트 PR
export function noteCounts(state: OfficeState): { drafts: number; waiting: number; approved: number } {
  const prs = state.prs ?? [];
  return {
    drafts: prs.filter((pr) => pr.authorKind === "gardener").length,
    waiting: prs.filter((pr) => pr.noteReview === "waiting").length,
    approved: prs.filter((pr) => pr.noteReview === "approved").length,
  };
}

export function gardenerSummary(state: OfficeState): string {
  const { drafts, waiting, approved } = noteCounts(state);
  return `초안 ${drafts}건 · 승인 대기 ${waiting}건 · 병합 대기 ${approved}건`;
}

export function staleCount(state: OfficeState): number {
  return state.prs.filter((pr) => pr.stale).length;
}

// GitHub로 가는 링크만 허용한다.
export function safePrUrl(url: string): string | null {
  return /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/.test(url) ? url : null;
}

export function formatKst(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "--:--";
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

// ---- 예약 근무표 (ADR-0015, docs/runbooks/staff-automation-loop.md 하루 흐름과 같은 값) ----
// 예약 작업 시각을 바꾸면 여기도 함께 바꾼다.
export type RoutineRole = "lead" | "planner" | "gardener";
type Slot = { hour: number; minute: number; weekday?: number }; // weekday: 0=일요일(KST)
export const ROUTINE_SLOTS: Record<RoutineRole, Slot[]> = {
  lead: [{ hour: 9, minute: 10 }, { hour: 21, minute: 10 }],
  planner: [{ hour: 20, minute: 40, weekday: 0 }],
  gardener: [{ hour: 18, minute: 30 }],
};

const KST_MS = 9 * 3600_000;
const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];

// now 이후 가장 가까운 근무 시각(UTC Date)
export function nextRun(role: RoutineRole, now: Date): Date {
  const kstNow = new Date(now.getTime() + KST_MS);
  let best: number | null = null;
  for (let day = 0; day <= 7; day += 1) {
    for (const slot of ROUTINE_SLOTS[role]) {
      const kst = Date.UTC(kstNow.getUTCFullYear(), kstNow.getUTCMonth(), kstNow.getUTCDate() + day, slot.hour, slot.minute);
      if (slot.weekday !== undefined && new Date(kst).getUTCDay() !== slot.weekday) continue;
      const utc = kst - KST_MS;
      if (utc > now.getTime() && (best === null || utc < best)) best = utc;
    }
  }
  return new Date(best ?? now.getTime());
}

// "오늘 21:10" · "내일 09:10" · "어제 21:10" · "일 20:40" · 일주일 넘으면 "12/1 09:10"
export function formatRun(at: Date, now: Date): string {
  const kst = new Date(at.getTime() + KST_MS);
  const today = new Date(now.getTime() + KST_MS);
  const dayDiff = Math.round(
    (Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate()) -
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())) / 86_400_000,
  );
  const hm = `${String(kst.getUTCHours()).padStart(2, "0")}:${String(kst.getUTCMinutes()).padStart(2, "0")}`;
  if (dayDiff === 0) return `오늘 ${hm}`;
  if (dayDiff === 1) return `내일 ${hm}`;
  if (dayDiff === -1) return `어제 ${hm}`;
  if (Math.abs(dayDiff) > 6) return `${kst.getUTCMonth() + 1}/${kst.getUTCDate()} ${hm}`;
  return `${WEEKDAY[kst.getUTCDay()]} ${hm}`;
}

export function planTotals(state: OfficeState): { waiting: number; ready: number; lastAt: string | null } | null {
  const plans = state.routines?.plans;
  if (!plans) return null;
  let lastAt: string | null = null;
  for (const plan of plans) if (plan.lastAt && (!lastAt || plan.lastAt > lastAt)) lastAt = plan.lastAt;
  return {
    waiting: plans.reduce((sum, plan) => sum + plan.waiting, 0),
    ready: plans.reduce((sum, plan) => sum + plan.ready, 0),
    lastAt,
  };
}

// 마지막 근무 흔적. 팀장은 마지막 리뷰 코멘트, 기획 비서는 마지막 카드. 정원사는 흔적을 따로 읽지 않는다.
export function lastRun(state: OfficeState, role: RoutineRole): string | null {
  if (role === "lead") return state.routines?.lastReviewAt ?? null;
  if (role === "planner") return planTotals(state)?.lastAt ?? null;
  return null;
}

export function shiftLine(state: OfficeState, role: RoutineRole, now: Date): string {
  // 정원사는 마지막 근무 흔적을 읽지 않으므로 다음 시각만 보인다.
  if (role === "gardener") return `다음 ${formatRun(nextRun(role, now), now)}`;
  const last = lastRun(state, role);
  const lastText = last ? formatRun(new Date(last), now) : "기록 없음";
  return `마지막 ${lastText} · 다음 ${formatRun(nextRun(role, now), now)}`;
}

// ---- 책상 진행 게이지와 표정 (설계 문서 10장 단계 6) ----

// PR이 지나가는 순서: 사원 작업 → 실장 CI → 팀장 리뷰 → 사장 결재
export const STAGE_ORDER: Owner[] = ["staff", "manager", "lead", "boss"];
export const STAGE_LABEL: Record<Owner, string> = { staff: "작업", manager: "CI", lead: "리뷰", boss: "결재" };

// 한 프로젝트의 열린 PR을 단계별로 센다. 순서는 STAGE_ORDER와 같다.
export function stageCounts(state: OfficeState, project: string): number[] {
  const prs = state.prs.filter((pr) => pr.project === project);
  return STAGE_ORDER.map((owner) => prs.filter((pr) => pr.owner === owner).length);
}

export function stageLine(state: OfficeState, project: string): string {
  const counts = stageCounts(state, project);
  return STAGE_ORDER.map((owner, i) => `${STAGE_LABEL[owner]} ${counts[i]}`).join(" → ");
}

export type Mood = "happy" | "calm" | "worried" | "sleepy";
export const MOOD_LABEL: Record<Mood, string> = { happy: "기분 좋음", calm: "집중", worried: "걱정", sleepy: "조는 중" };

// 표정은 숫자를 다시 보여 주는 장식이다. 판단 근거는 늘 패널의 PR 목록이다.
// 걱정: 내 자리의 PR에 CI 실패·충돌·14일 멈춤이 있거나, 기획 비서가 카드를 못 읽을 때
// 집중: 할 일이 있을 때 / 기분 좋음: 할 일이 없을 때 / 조는 중: 밤인데 할 일이 없을 때
export function moodFor(state: OfficeState, selection: Selection, phase: DayPhase): Mood {
  if (selection.kind === "planner") {
    const totals = planTotals(state);
    if (!totals) return "worried";
    if (totals.waiting) return "calm";
    return phase === "night" ? "sleepy" : "happy";
  }
  const prs = prsFor(state, selection);
  if (prs.some((pr) => pr.ci === "failure" || pr.mergeable === "conflict" || pr.stale)) return "worried";
  if (prs.length) return "calm";
  return phase === "night" ? "sleepy" : "happy";
}

// ---- 오늘 업무 일지 (설계 문서 10장 단계 8) ----

export const DAY_KIND_LABEL: Record<DayKind, string> = {
  opened: "새 PR",
  merged: "병합",
  closed: "닫힘",
  reviewed_ready: "리뷰 통과",
  reviewed_changes: "수정 요청",
  plan_proposed: "기획 비서 제안",
};

// 일지 링크는 PR과 plan 이슈만 허용한다.
export function safeDayUrl(url: string): string | null {
  return /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(pull|issues)\/\d+$/.test(url) ? url : null;
}

export function todayOf(state: OfficeState): OfficeDay | null {
  return state.today ?? null;
}

export type DayTotals = { merged: number; opened: number; reviewed: number; plans: number; closed: number };

export function dayTotals(day: OfficeDay | null): DayTotals {
  const totals: DayTotals = { merged: 0, opened: 0, reviewed: 0, plans: 0, closed: 0 };
  for (const item of day?.items ?? []) {
    if (item.kind === "merged") totals.merged += 1;
    else if (item.kind === "opened") totals.opened += 1;
    else if (item.kind === "closed") totals.closed += 1;
    else if (item.kind === "plan_proposed") totals.plans += 1;
    else totals.reviewed += 1;
  }
  return totals;
}

// 한 줄 요약. 0인 항목은 뺀다.
export function daySummary(day: OfficeDay | null): string {
  if (!day) return "오늘 기록을 읽지 못했습니다";
  const totals = dayTotals(day);
  const parts = [
    totals.merged ? `병합 ${totals.merged}` : "",
    totals.opened ? `새 PR ${totals.opened}` : "",
    totals.reviewed ? `리뷰 ${totals.reviewed}` : "",
    totals.plans ? `제안 ${totals.plans}` : "",
    totals.closed ? `닫힘 ${totals.closed}` : "",
  ].filter(Boolean);
  const body = parts.length ? parts.join(" · ") : "아직 기록이 없습니다";
  return day.complete ? body : `${body} · 일부 기록을 읽지 못함`;
}

// 저녁·밤에는 같은 일지를 "마감 요약"으로 부른다.
export function dayHeading(phase: DayPhase): string {
  return phase === "evening" || phase === "night" ? "오늘 마감 요약" : "오늘 업무 일지";
}

export function dayItemText(state: OfficeState, item: OfficeDayItem): string {
  const label = `${projectName(state, item.project)} #${item.number}`;
  const title = item.title ? ` ${item.title}` : "";
  return `${DAY_KIND_LABEL[item.kind]} · ${label}${title}`;
}
