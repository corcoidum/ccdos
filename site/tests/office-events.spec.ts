// 사이버 오피스 3단계: 사건 계산과 한국 시간 조명 단위 테스트(설계 문서 4장 표, 8장 표). 합성 데이터만 쓴다.
import { expect, test } from "@playwright/test";

import { deriveEvents, phaseOf } from "../src/office/events";
import type { OfficePr, OfficeState } from "../src/office/state";

function pr(overrides: Partial<OfficePr> = {}): OfficePr {
  const number = overrides.number ?? 1;
  const project = overrides.project ?? "esops";
  return {
    project,
    number,
    title: `합성 PR ${number}`,
    url: `https://github.com/example/${project}/pull/${number}`,
    draft: true,
    authorKind: "codex",
    ci: "pending",
    mergeable: "clean",
    verdict: null,
    ageDays: 1,
    owner: "manager",
    stale: false,
    noteReview: null,
    ...overrides,
  };
}

function state(prs: OfficePr[], at = "2026-12-14T03:00:00Z", failed: string[] = []): OfficeState {
  return {
    generatedAt: at,
    partial: failed.length > 0,
    projects: [
      { key: "esops", name: "ESops", color: "#2A9D8F", openPrs: 0 },
      { key: "coriops", name: "CoriOps", color: "#3C8D5A", openPrs: 0 },
      { key: "batong", name: "BATONG", color: "#E07A3F", openPrs: 0 },
      { key: "openkiki", name: "openkiki", color: "#7A6FB0", openPrs: 0 },
    ].map((project) => (failed.includes(project.key) ? { ...project, listFailed: true as const } : project)),
    prs,
  };
}

test.describe("사건 계산", () => {
  test("처음 들어오면 사건이 없다", () => {
    expect(deriveEvents(null, state([pr(), pr({ number: 2, owner: "boss" })]))).toEqual([]);
  });

  test("같은 state면 사건이 없다", () => {
    const same = state([pr()]);
    expect(deriveEvents(same, state([pr()]))).toEqual([]);
  });

  test("pr_opened: 새 PR은 놓인 자리에서 나타난다", () => {
    const events = deriveEvents(state([]), state([pr({ owner: "staff", ci: "failure" }), pr({ project: "openkiki", number: 9, owner: "staff" }), pr({ number: 5, authorKind: "gardener", owner: "boss" })]));
    expect(events.map((e) => [e.kind, e.actor])).toEqual([
      ["pr_opened", "staff:esops"],
      ["pr_opened", "project:openkiki"],
      ["pr_opened", "gardener"],
    ]);
    expect(events[0].text).toBe("ESops #1 새 PR");
    expect(events[0].at).toBe("2026-12-14T03:00:00Z");
  });

  test("ci_passed: 진행 중에서 통과로 바뀌면 실장이 움직인다", () => {
    const events = deriveEvents(state([pr({ ci: "pending" })]), state([pr({ ci: "success" })]));
    expect(events).toEqual([expect.objectContaining({ kind: "ci_passed", actor: "manager", text: "ESops #1 CI 통과" })]);
  });

  test("ci_failed: 작성자 쪽에 느낌표가 뜬다", () => {
    const codex = deriveEvents(state([pr({ ci: "pending" })]), state([pr({ ci: "failure", owner: "staff" })]));
    expect(codex.map((e) => [e.kind, e.actor])).toEqual([["ci_failed", "staff:esops"]]);
    const claude = deriveEvents(state([pr({ authorKind: "claude", ci: "success", owner: "boss" })]), state([pr({ authorKind: "claude", ci: "failure", owner: "lead" })]));
    expect(claude.map((e) => [e.kind, e.actor])).toEqual([["ci_failed", "lead"]]);
  });

  test("CI '모름'에서 바뀐 것은 사건이 아니다", () => {
    expect(deriveEvents(state([pr({ ci: "unknown" })]), state([pr({ ci: "success" })]))).toEqual([]);
    expect(deriveEvents(state([pr({ ci: "unknown" })]), state([pr({ ci: "failure" })]))).toEqual([]);
  });

  test("reviewed: 팀장이 작성자 자리로 간다", () => {
    const events = deriveEvents(state([pr({ owner: "lead", ci: "success" })]), state([pr({ owner: "staff", ci: "success", verdict: "CHANGES_REQUESTED" })]));
    expect(events).toEqual([expect.objectContaining({ kind: "reviewed", actor: "lead", target: "staff:esops", text: "ESops #1 수정 요청" })]);
  });

  test("needs_human: 사장 결재로 올라오면 사장이 움직인다", () => {
    const events = deriveEvents(
      state([pr({ owner: "lead", ci: "success", verdict: "CHANGES_REQUESTED" })]),
      state([pr({ owner: "boss", ci: "success", verdict: "READY_FOR_HUMAN" })]),
    );
    expect(events.map((e) => [e.kind, e.actor])).toEqual([
      ["reviewed", "lead"],
      ["needs_human", "boss"],
    ]);
    expect(events[0].text).toBe("ESops #1 리뷰 통과");
  });

  test("stale: 14일 멈춤이 되면 결정 필요로 남는다", () => {
    const events = deriveEvents(state([pr({ owner: "boss", ci: "success", ageDays: 13 })]), state([pr({ owner: "boss", ci: "success", ageDays: 14, stale: true })]));
    expect(events).toEqual([expect.objectContaining({ kind: "stale", actor: "boss", text: "ESops #1 14일 멈춤 · 결정 필요" })]);
  });

  test("note_approved: approve 라벨이 붙으면 정원사가 기뻐한다", () => {
    const note = { project: "openkiki", number: 7, authorKind: "gardener" as const, owner: "boss" as const, ci: "success" as const };
    const events = deriveEvents(state([pr({ ...note, noteReview: "waiting" })]), state([pr({ ...note, noteReview: "approved" })]));
    expect(events).toEqual([expect.objectContaining({ kind: "note_approved", actor: "gardener", text: "openkiki #7 공개 노트 승인됨" })]);
    const opened = deriveEvents(state([]), state([pr({ ...note, authorKind: "human", noteReview: "waiting" })]));
    expect(opened.map((e) => [e.kind, e.actor])).toEqual([["pr_opened", "gardener"]]);
  });

  test("pr_left: 목록에서 빠진 PR은 병합과 닫힘을 구분하지 않고 #DONE에 남는다", () => {
    const events = deriveEvents(state([pr({ project: "batong", number: 3 })]), state([]));
    expect(events).toEqual([expect.objectContaining({ kind: "pr_left", actor: "done", text: "BATONG #3 목록에서 빠짐(병합 또는 닫힘)" })]);
  });

  test("목록을 못 읽은 저장소의 PR은 빠졌다고 보지 않고, 회복돼도 새 PR로 보지 않는다", () => {
    const before = state([pr({ project: "batong", number: 3 })]);
    const failed = state([], "2026-12-14T03:00:30Z", ["batong"]);
    expect(deriveEvents(before, failed)).toEqual([]);
    expect(deriveEvents(failed, state([pr({ project: "batong", number: 3 })]))).toEqual([]);
  });
});

test.describe("한국 시간 조명", () => {
  const at = (kstHour: number) => new Date(Date.UTC(2026, 11, 14, (kstHour + 24 - 9) % 24, 30));

  test("구간 경계를 한국 시간으로 나눈다", () => {
    expect(phaseOf(at(5))).toBe("night");
    expect(phaseOf(at(6))).toBe("morning");
    expect(phaseOf(at(8))).toBe("morning");
    expect(phaseOf(at(9))).toBe("day");
    expect(phaseOf(at(16))).toBe("day");
    expect(phaseOf(at(17))).toBe("evening");
    expect(phaseOf(at(19))).toBe("evening");
    expect(phaseOf(at(20))).toBe("night");
    expect(phaseOf(at(0))).toBe("night");
  });
});
