// 사이버 오피스 화면 모델. state JSON을 캐릭터·패널이 쓰는 값으로 바꾼다. DOM을 만지지 않는다.
import type { CiState, OfficePr, OfficeProject, OfficeState, Owner } from "./state";

export type Selection =
  | { kind: "owner"; owner: Exclude<Owner, "staff"> }
  | { kind: "staff"; project: string }
  | { kind: "gardener" }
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
