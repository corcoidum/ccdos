// 사이버 오피스 사건 계산 (설계 문서 4장·7장·8장). 두 번의 state를 비교해 "무슨 일이 있었는지"만 만든다.
// DOM을 만지지 않는 순수 함수라서 단위 테스트로 표의 경우를 모두 확인한다.
import type { OfficePr, OfficeState } from "./state";
import { deskProjects, planTotals, projectName } from "./view-model";

export type OfficeEventKind =
  | "pr_opened"
  | "pr_left"
  | "ci_passed"
  | "ci_failed"
  | "reviewed"
  | "needs_human"
  | "stale"
  | "note_approved"
  | "plan_proposed"
  | "plan_adopted";

export type OfficeEvent = {
  kind: OfficeEventKind;
  project: string;
  number: number;
  at: string;
  // 움직일 캐릭터(data-select 값). pr_left는 #DONE 게시판이 움직이므로 "done".
  actor: string;
  // reviewed에서 팀장이 걸어갈 자리
  target?: string;
  merged?: boolean;
  text: string;
};

// 한 번에 재생하는 사건 수. 나머지는 기록에만 남긴다(설계 문서 7장).
export const PLAY_LIMIT = 3;
export const LOG_LIMIT = 20;

const keyOf = (pr: Pick<OfficePr, "project" | "number">) => `${pr.project}#${pr.number}`;

// 새 PR이 나타나는 자리. 정원사 초안은 정원사, 사원 책상이 없는 프로젝트(openkiki 등)는 팀장 책상 옆 서류 더미다.
export function actorForPr(state: OfficeState, pr: OfficePr): string {
  if (pr.authorKind === "gardener" || pr.noteReview === "waiting" || pr.noteReview === "approved") return "gardener";
  if (pr.owner !== "staff") return pr.owner;
  return deskProjects(state).some((project) => project.key === pr.project) ? `staff:${pr.project}` : `project:${pr.project}`;
}

// 작성자 쪽 자리: codex PR은 사원, 그 밖은 팀장(소유 규칙 1번과 같다).
function authorSide(state: OfficeState, pr: OfficePr): string {
  if (pr.authorKind !== "codex") return "lead";
  return deskProjects(state).some((project) => project.key === pr.project) ? `staff:${pr.project}` : "lead";
}

function failedLists(state: OfficeState): Set<string> {
  return new Set(state.projects.filter((project) => project.listFailed).map((project) => project.key));
}

export function deriveEvents(prev: OfficeState | null, next: OfficeState): OfficeEvent[] {
  // 처음 들어왔을 때는 사건이 없다. 이미 있던 PR을 "새로 열림"으로 보이지 않는다.
  if (!prev) return [];
  const at = next.generatedAt;
  const before = new Map(prev.prs.map((pr) => [keyOf(pr), pr]));
  const after = new Map(next.prs.map((pr) => [keyOf(pr), pr]));
  const prevFailed = failedLists(prev);
  const nextFailed = failedLists(next);
  const events: OfficeEvent[] = [];
  const label = (pr: OfficePr) => `${projectName(next, pr.project)} #${pr.number}`;
  const push = (kind: OfficeEventKind, pr: OfficePr, actor: string, text: string, target?: string) =>
    events.push({ kind, project: pr.project, number: pr.number, at, actor, text, ...(target ? { target } : {}) });

  for (const pr of next.prs) {
    const old = before.get(keyOf(pr));
    if (!old) {
      // 지난번에 목록을 못 읽은 저장소라면 "새로 열림"인지 알 수 없다.
      if (!prevFailed.has(pr.project)) push("pr_opened", pr, actorForPr(next, pr), `${label(pr)} 새 PR`);
      continue;
    }
    // CI는 확실히 아는 상태끼리만 비교한다. "모름"에서 바뀐 것은 사건이 아니다.
    if (pr.ci === "success" && (old.ci === "pending" || old.ci === "failure")) {
      push("ci_passed", pr, "manager", `${label(pr)} CI 통과`);
    }
    if (pr.ci === "failure" && old.ci !== "failure" && old.ci !== "unknown") {
      push("ci_failed", pr, authorSide(next, pr), `${label(pr)} CI 실패`);
    }
    if (pr.verdict && pr.verdict !== old.verdict) {
      const verdict = pr.verdict === "READY_FOR_HUMAN" ? "리뷰 통과" : "수정 요청";
      push("reviewed", pr, "lead", `${label(pr)} ${verdict}`, authorSide(next, pr));
    }
    if (pr.owner === "boss" && old.owner !== "boss") {
      push("needs_human", pr, "boss", `${label(pr)} 사장 결재로 올라옴`);
    }
    // 소유자가 approve 라벨을 붙이면 정원사가 기뻐한다(ADR-0010).
    if (pr.noteReview === "approved" && old.noteReview === "waiting") {
      push("note_approved", pr, "gardener", `${label(pr)} 공개 노트 승인됨`);
    }
    if (pr.stale && !old.stale) {
      push("stale", pr, "boss", `${label(pr)} ${pr.ageDays}일 멈춤 · 결정 필요`);
    }
  }

  // 오늘 일지에 병합·닫힘이 있으면 그것으로 구분한다(단계 8). 없으면 예전처럼 둘을 묶어 말한다.
  const leftHow = new Map<string, "merged" | "closed">();
  for (const item of next.today?.items ?? []) {
    if (item.kind === "merged") leftHow.set(keyOf(item), item.kind);
    else if (item.kind === "closed" && !leftHow.has(keyOf(item))) leftHow.set(keyOf(item), item.kind);
  }
  for (const old of prev.prs) {
    if (after.has(keyOf(old)) || nextFailed.has(old.project)) continue;
    const how = leftHow.get(keyOf(old));
    const outcome = how === "merged" ? "병합됨" : how === "closed" ? "닫힘" : "목록에서 빠짐(병합 또는 닫힘)";
    events.push({
      kind: "pr_left",
      project: old.project,
      number: old.number,
      at,
      actor: "done",
      merged: how === "merged",
      target: authorSide(prev, old),
      text: `${projectName(prev, old.project)} #${old.number} ${outcome}`,
    });
  }
  // 기획 비서 카드(ADR-0015). 두 번 모두 읽었을 때만 비교한다. 권한이 없던 때와 비교하면 거짓 사건이 된다.
  const oldPlans = planTotals(prev);
  const newPlans = planTotals(next);
  if (oldPlans && newPlans) {
    const plan = (kind: OfficeEventKind, text: string) => events.push({ kind, project: "", number: 0, at, actor: "planner", text });
    if (newPlans.waiting > oldPlans.waiting) plan("plan_proposed", `기획 비서 새 제안 ${newPlans.waiting - oldPlans.waiting}건`);
    if (newPlans.ready > oldPlans.ready) plan("plan_adopted", `plan 카드 ${newPlans.ready - oldPlans.ready}건 채택됨(ready)`);
  }
  return events;
}

export type DayPhase = "morning" | "day" | "evening" | "night";

// 한국 시간(UTC+9, 서머타임 없음) 기준 조명 구간(설계 문서 8장).
export function phaseOf(date: Date): DayPhase {
  const hour = (date.getUTCHours() + 9) % 24;
  if (hour >= 6 && hour < 9) return "morning";
  if (hour >= 9 && hour < 17) return "day";
  if (hour >= 17 && hour < 20) return "evening";
  return "night";
}

export const PHASE_LABEL: Record<DayPhase, string> = {
  morning: "아침",
  day: "낮",
  evening: "저녁",
  night: "밤",
};
