// 사이버 오피스 3단계: 사건 계산과 한국 시간 조명 단위 테스트(설계 문서 4장 표, 8장 표). 합성 데이터만 쓴다.
import { expect, test } from "@playwright/test";

import { deriveEvents, phaseOf } from "../src/office/events";
import { formatRun, moodFor, nextRun, shiftLine, stageCounts, stageLine } from "../src/office/view-model";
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

function state(prs: OfficePr[], at = "2026-12-14T03:00:00Z", failed: string[] = [], plans: OfficeState["routines"]["plans"] = []): OfficeState {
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
    routines: { lastReviewAt: null, plans },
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

  test("pr_left: 오늘 일지에 병합·닫힘이 있으면 그것으로 구분한다", () => {
    const after = state([]);
    after.today = {
      date: "2026-12-14",
      complete: true,
      items: [
        { kind: "merged", project: "batong", number: 3, at: "2026-12-14T02:59:00Z", title: "합성", url: "https://github.com/example/batong/pull/3", authorKind: "codex" },
        { kind: "closed", project: "esops", number: 4, at: "2026-12-14T02:58:00Z", title: "합성", url: "https://github.com/example/esops/pull/4", authorKind: "codex" },
      ],
    };
    const events = deriveEvents(state([pr({ project: "batong", number: 3 }), pr({ project: "esops", number: 4 })]), after);
    expect(events.map((e) => e.text)).toEqual(["BATONG #3 병합됨", "ESops #4 닫힘"]);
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

test.describe("기획 비서 사건 (ADR-0015)", () => {
  const plans = (waiting: number, ready: number) => [{ project: "esops", waiting, ready, lastAt: "2026-12-13T11:40:00Z" }];

  test("제안이 늘면 plan_proposed, ready가 늘면 plan_adopted", () => {
    const events = deriveEvents(state([], undefined, [], plans(1, 0)), state([], "2026-12-14T03:00:30Z", [], plans(2, 1)));
    expect(events.map((event) => [event.kind, event.actor, event.text])).toEqual([
      ["plan_proposed", "planner", "기획 비서 새 제안 1건"],
      ["plan_adopted", "planner", "plan 카드 1건 채택됨(ready)"],
    ]);
  });

  test("권한이 없던 때(plans null)와는 비교하지 않는다", () => {
    expect(deriveEvents(state([], undefined, [], null), state([], "2026-12-14T03:00:30Z", [], plans(3, 0)))).toEqual([]);
    expect(deriveEvents(state([], undefined, [], plans(3, 0)), state([], "2026-12-14T03:00:30Z", [], null))).toEqual([]);
  });

  test("카드가 줄어드는 것(닫힘)은 사건이 아니다", () => {
    expect(deriveEvents(state([], undefined, [], plans(3, 1)), state([], "2026-12-14T03:00:30Z", [], plans(1, 0)))).toEqual([]);
  });
});

test.describe("근무표 시각 (한국 시간)", () => {
  // 2026-12-14는 월요일
  const kst = (day: number, hour: number, minute = 0) => new Date(Date.UTC(2026, 11, day, hour - 9, minute));

  test("팀장은 09:10과 21:10, 경계 시각 자체는 다음 근무로 넘긴다", () => {
    expect(nextRun("lead", kst(14, 8, 0))).toEqual(kst(14, 9, 10));
    expect(nextRun("lead", kst(14, 9, 10))).toEqual(kst(14, 21, 10));
    expect(nextRun("lead", kst(14, 22, 0))).toEqual(kst(15, 9, 10));
  });

  test("기획 비서는 일요일 20:40만", () => {
    expect(nextRun("planner", kst(14, 12))).toEqual(kst(20, 20, 40));
    expect(nextRun("planner", kst(20, 20, 41))).toEqual(kst(27, 20, 40));
  });

  test("한국 날짜 기준으로 오늘·내일·요일을 적는다", () => {
    const now = kst(14, 23, 30);
    expect(formatRun(kst(15, 9, 10), now)).toBe("내일 09:10");
    expect(formatRun(kst(14, 21, 10), now)).toBe("오늘 21:10");
    expect(formatRun(kst(20, 20, 40), now)).toBe("일 20:40");
    expect(formatRun(kst(1, 9, 10), now)).toBe("12/1 09:10");
  });

  test("근무표 한 줄: 마지막 흔적이 없으면 기록 없음, 정원사는 다음 시각만", () => {
    const now = kst(14, 12);
    const base = state([]);
    expect(shiftLine(base, "lead", now)).toBe("마지막 기록 없음 · 다음 오늘 21:10");
    const reviewed = { ...base, routines: { lastReviewAt: kst(14, 9, 12).toISOString(), plans: [] } };
    expect(shiftLine(reviewed, "lead", now)).toBe("마지막 오늘 09:12 · 다음 오늘 21:10");
    expect(shiftLine(base, "gardener", now)).toBe("다음 오늘 18:30");
  });
});

test.describe("책상 게이지와 표정 (단계 6)", () => {
  const prs = [
    pr({ project: "esops", number: 1, owner: "staff", ci: "failure" }),
    pr({ project: "esops", number: 2, owner: "lead" }),
    pr({ project: "esops", number: 3, owner: "lead" }),
    pr({ project: "esops", number: 4, owner: "boss" }),
    pr({ project: "coriops", number: 5, owner: "manager", ci: "pending" }),
  ];

  test("프로젝트별로 작업 → CI → 리뷰 → 결재 순서로 센다", () => {
    const s = state(prs);
    expect(stageCounts(s, "esops")).toEqual([1, 0, 2, 1]);
    expect(stageCounts(s, "batong")).toEqual([0, 0, 0, 0]);
    expect(stageLine(s, "coriops")).toBe("작업 0 → CI 1 → 리뷰 0 → 결재 0");
  });

  test("CI 실패·충돌·멈춤이면 걱정, 할 일이 있으면 집중, 없으면 낮엔 기분 좋음·밤엔 조는 중", () => {
    const s = state(prs);
    expect(moodFor(s, { kind: "staff", project: "esops" }, "day")).toBe("worried");
    expect(moodFor(s, { kind: "owner", owner: "lead" }, "day")).toBe("calm");
    expect(moodFor(s, { kind: "staff", project: "batong" }, "day")).toBe("happy");
    expect(moodFor(s, { kind: "staff", project: "batong" }, "night")).toBe("sleepy");
    const conflict = state([pr({ project: "esops", number: 9, owner: "boss", mergeable: "conflict" })]);
    expect(moodFor(conflict, { kind: "owner", owner: "boss" }, "day")).toBe("worried");
    const stale = state([pr({ project: "esops", number: 9, owner: "boss", stale: true, ageDays: 20 })]);
    expect(moodFor(stale, { kind: "owner", owner: "boss" }, "night")).toBe("worried");
  });

  test("기획 비서: 카드를 못 읽으면 걱정, 제안이 있으면 집중", () => {
    expect(moodFor(state([], undefined, [], null), { kind: "planner" }, "day")).toBe("worried");
    expect(moodFor(state([], undefined, [], [{ project: "esops", waiting: 1, ready: 0, lastAt: null }]), { kind: "planner" }, "day")).toBe("calm");
    expect(moodFor(state([]), { kind: "planner" }, "night")).toBe("sleepy");
  });
});
