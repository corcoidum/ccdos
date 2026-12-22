// 사이버 오피스 1단계 (ADR-0014): 출입 확인과 state 변환. 모든 GitHub 응답은 합성 데이터다.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

import { resetJwksCache, verifyAccessJwt } from "../src/office/access";
import {
  CALL_BUDGET,
  GitHubError,
  buildOfficeState,
  ciStateOf,
  closedDayItems,
  kstDay,
  lastVerdict,
  NOTE_ONLY_PATTERN,
  noteReviewOf,
  ownerOf,
  parseRepos,
  resetOfficeCaches,
  type GitHubFetch,
} from "../src/office/state";

const TEAM = "example-team.cloudflareaccess.com";
const AUD = "synthetic-aud-tag";
const NOW_MS = Date.parse("2026-12-14T12:00:00Z");
const NOW_S = Math.floor(NOW_MS / 1000);

function b64url(bytes: Uint8Array | string): string {
  const raw = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
  let binary = "";
  raw.forEach((byte) => (binary += String.fromCharCode(byte)));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function makeKey(kid: string) {
  const pair = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid };
  return { privateKey: pair.privateKey, jwk };
}

async function sign(privateKey: CryptoKey, header: object, payload: object): Promise<string> {
  const head = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(head));
  return `${head}.${b64url(new Uint8Array(signature))}`;
}

const goodPayload = { aud: [AUD], iss: `https://${TEAM}`, sub: "synthetic-subject", exp: NOW_S + 600, iat: NOW_S };

test.describe("사이버 오피스 출입 확인", () => {
  let key: Awaited<ReturnType<typeof makeKey>>;
  let other: Awaited<ReturnType<typeof makeKey>>;
  const fetcher = async () => ({ keys: [key.jwk] });
  const config = { teamDomain: TEAM, aud: AUD };
  const options = () => ({ fetcher, nowMs: NOW_MS });

  test.beforeAll(async () => {
    key = await makeKey("kid-1");
    other = await makeKey("kid-1");
  });
  test.beforeEach(() => resetJwksCache());

  test("올바른 JWT만 통과한다", async () => {
    const token = await sign(key.privateKey, { alg: "RS256", kid: "kid-1" }, goodPayload);
    expect(await verifyAccessJwt(token, config, options())).toEqual({ ok: true, subject: "synthetic-subject" });
  });

  test("설정이 비어 있으면 닫힌다", async () => {
    const token = await sign(key.privateKey, { alg: "RS256", kid: "kid-1" }, goodPayload);
    expect(await verifyAccessJwt(token, { teamDomain: "", aud: AUD }, options())).toEqual({ ok: false, reason: "not-configured" });
    expect(await verifyAccessJwt(token, { teamDomain: TEAM, aud: "" }, options())).toEqual({ ok: false, reason: "not-configured" });
  });

  const failures: [string, () => Promise<string | null>, string][] = [
    ["토큰 없음", async () => null, "missing-token"],
    ["형식 틀림", async () => "abc.def", "malformed"],
    ["alg none", async () => `${b64url(JSON.stringify({ alg: "none", kid: "kid-1" }))}.${b64url(JSON.stringify(goodPayload))}.`, "bad-header"],
    ["다른 키로 서명", () => sign(other.privateKey, { alg: "RS256", kid: "kid-1" }, goodPayload), "bad-signature"],
    ["모르는 kid", () => sign(key.privateKey, { alg: "RS256", kid: "kid-9" }, goodPayload), "unknown-key"],
    ["aud 다름", () => sign(key.privateKey, { alg: "RS256", kid: "kid-1" }, { ...goodPayload, aud: ["other-aud"] }), "bad-audience"],
    ["iss 다름", () => sign(key.privateKey, { alg: "RS256", kid: "kid-1" }, { ...goodPayload, iss: "https://evil.example" }), "bad-issuer"],
    ["만료", () => sign(key.privateKey, { alg: "RS256", kid: "kid-1" }, { ...goodPayload, exp: NOW_S - 120 }), "expired"],
  ];
  for (const [name, make, reason] of failures) {
    test(`거부: ${name}`, async () => {
      expect(await verifyAccessJwt(await make(), config, options())).toEqual({ ok: false, reason });
    });
  }

  test("서명 부분만 바꿔도 거부한다", async () => {
    const token = await sign(key.privateKey, { alg: "RS256", kid: "kid-1" }, goodPayload);
    const forged = `${token.split(".")[0]}.${b64url(JSON.stringify({ ...goodPayload, sub: "someone-else" }))}.${token.split(".")[2]}`;
    expect(await verifyAccessJwt(forged, config, options())).toEqual({ ok: false, reason: "bad-signature" });
  });

  test("모르는 kid로는 공개키를 5분에 한 번만 다시 받는다", async () => {
    let fetches = 0;
    const counting = async () => {
      fetches += 1;
      return { keys: [key.jwk] };
    };
    const good = await sign(key.privateKey, { alg: "RS256", kid: "kid-1" }, goodPayload);
    const unknown = await sign(key.privateKey, { alg: "RS256", kid: "kid-9" }, goodPayload);
    expect((await verifyAccessJwt(good, config, { fetcher: counting, nowMs: NOW_MS })).ok).toBe(true);
    for (let i = 0; i < 5; i += 1) await verifyAccessJwt(unknown, config, { fetcher: counting, nowMs: NOW_MS + 1000 });
    expect(fetches).toBe(1);
    await verifyAccessJwt(unknown, config, { fetcher: counting, nowMs: NOW_MS + 6 * 60 * 1000 });
    expect(fetches).toBe(2);
  });

  test("공개키를 받을 수 없으면 거부한다", async () => {
    const token = await sign(key.privateKey, { alg: "RS256", kid: "kid-1" }, goodPayload);
    const broken = async () => {
      throw new Error("down");
    };
    expect(await verifyAccessJwt(token, config, { fetcher: broken, nowMs: NOW_MS })).toEqual({ ok: false, reason: "jwks-unavailable" });
  });
});

test.describe("다음 차례 규칙", () => {
  const base = { authorKind: "codex" as const, conflict: false, ci: "success" as const, verdict: "READY_FOR_HUMAN" as const, ageDays: 1 };

  test("충돌·CI 실패는 작성자 쪽", () => {
    expect(ownerOf({ ...base, conflict: true }).owner).toBe("staff");
    expect(ownerOf({ ...base, authorKind: "claude", ci: "failure" }).owner).toBe("lead");
  });
  test("Codex PR에 판정이 없으면 팀장", () => {
    expect(ownerOf({ ...base, verdict: null }).owner).toBe("lead");
  });
  test("CHANGES_REQUESTED면 사원", () => {
    expect(ownerOf({ ...base, verdict: "CHANGES_REQUESTED" }).owner).toBe("staff");
  });
  test("CI 진행 중이면 실장", () => {
    expect(ownerOf({ ...base, ci: "pending" }).owner).toBe("manager");
  });
  test("그 밖은 사장", () => {
    expect(ownerOf(base).owner).toBe("boss");
    expect(ownerOf({ ...base, authorKind: "human", verdict: null }).owner).toBe("boss");
  });
  test("14일 멈춤은 사장 + stale", () => {
    expect(ownerOf({ ...base, verdict: "CHANGES_REQUESTED", ageDays: 14 })).toEqual({ owner: "boss", stale: true });
    expect(ownerOf({ ...base, ageDays: 13 }).stale).toBe(false);
  });

  test("CI 상태와 판정 읽기", () => {
    expect(ciStateOf(null)).toBe("unknown");
    expect(ciStateOf([])).toBe("none");
    expect(ciStateOf([{ status: "in_progress" }])).toBe("pending");
    expect(ciStateOf([{ status: "completed", conclusion: "success" }, { status: "completed", conclusion: "timed_out" }])).toBe("failure");
    expect(ciStateOf([{ status: "completed", conclusion: "skipped" }])).toBe("success");
    const comments = [
      { body: "[Claude → Codex] Round 1\nVERDICT: CHANGES_REQUESTED", created_at: "2026-12-10T00:00:00Z" },
      { body: "[Claude → Codex] Round 2\nVERDICT: READY_FOR_HUMAN", created_at: "2026-12-12T00:00:00Z" },
    ];
    expect(lastVerdict(comments, "2026-12-11T00:00:00Z")).toBe("READY_FOR_HUMAN");
    expect(lastVerdict(comments, "2026-12-13T00:00:00Z")).toBeNull();
  });

  test("OFFICE_REPOS 형식", () => {
    expect(parseRepos("esops:example/repo-a, bad entry ,batong:example/repo-b")).toEqual([
      { key: "esops", owner: "example", repo: "repo-a" },
      { key: "batong", owner: "example", repo: "repo-b" },
    ]);
    expect(parseRepos(undefined)).toEqual([]);
  });
});

// 합성 GitHub API. 응답에 허용 필드 밖의 값(본문, 사용자 정보)을 일부러 섞는다.
// withToday: 오늘(한국 시간 12/14) 남은 plan 이슈와 리뷰 코멘트를 더한다. 기존 테스트의 기대값은 그대로 둔다.
function syntheticGitHub(prCount = 2, failing: Record<string, number> = {}, withToday = false) {
  const calls: { url: string; ifNoneMatch?: string }[] = [];
  const pulls = Array.from({ length: prCount }, (_, i) => ({
    number: i + 1,
    title: `합성 PR ${i + 1}`,
    html_url: `https://github.com/example/repo-a/pull/${i + 1}`,
    draft: i === 0,
    // #1은 오늘(한국 시간 12/14) 열렸고, 나머지는 전에 열렸다.
    created_at: i === 0 ? "2026-12-14T01:00:00Z" : "2026-12-10T00:00:00Z",
    updated_at: "2026-12-13T00:00:00Z",
    head: { ref: i === 0 ? "codex/feature" : "claude/docs", sha: `sha${i + 1}` },
    labels: i === 1 ? [{ name: "approve", description: "SECRET-LABEL" }] : [],
    body: "SECRET-BODY 본문은 응답에 나가면 안 된다",
    user: { login: "synthetic-user", email: "nobody@example.invalid" },
  }));
  // 닫힌 PR: 오늘 병합 1, 오늘 열고 오늘 닫음 1, 어제 병합 1(일지에 안 나옴)
  const closedPulls = [
    { number: 50, title: "합성 병합 PR", html_url: "https://github.com/example/repo-a/pull/50", created_at: "2026-12-12T00:00:00Z", updated_at: "2026-12-14T03:00:00Z", closed_at: "2026-12-14T03:00:00Z", merged_at: "2026-12-14T03:00:00Z", head: { ref: "codex/a" }, body: "SECRET-BODY" },
    { number: 51, title: "합성 닫힘 PR", html_url: "https://github.com/example/repo-a/pull/51", created_at: "2026-12-14T02:00:00Z", updated_at: "2026-12-14T02:30:00Z", closed_at: "2026-12-14T02:30:00Z", merged_at: null, head: { ref: "garden/b" } },
    { number: 49, title: "합성 어제 PR", html_url: "https://github.com/example/repo-a/pull/49", created_at: "2026-12-11T00:00:00Z", updated_at: "2026-12-13T14:59:00Z", closed_at: "2026-12-13T14:59:00Z", merged_at: "2026-12-13T14:59:00Z", head: { ref: "codex/c" } },
  ];
  const fetchImpl: GitHubFetch = async (url, init) => {
    const headers = (init.headers ?? {}) as Record<string, string>;
    calls.push({ url, ifNoneMatch: headers["If-None-Match"] });
    expect(headers.Authorization).toBe("Bearer synthetic-token");
    if (headers["If-None-Match"]) return new Response(null, { status: 304 });
    const path = new URL(url).pathname;
    for (const [pattern, status] of Object.entries(failing)) {
      if (new RegExp(pattern).test(path)) return Response.json({ message: "SECRET-ERROR-BODY" }, { status });
    }
    let body: unknown;
    if (path.endsWith("/pulls") && url.includes("state=closed")) body = closedPulls;
    else if (path.endsWith("/pulls")) body = pulls;
    else if (/\/pulls\/\d+$/.test(path)) body = { mergeable_state: "clean", body: "SECRET-BODY" };
    else if (path.endsWith("/check-runs")) body = { check_runs: [{ status: "completed", conclusion: "failure", output: { text: "SECRET-LOG" } }] };
    else if (/\/pulls\/\d+\/commits$/.test(path)) body = [{ sha: "old", commit: { committer: { date: "2026-12-01T00:00:00Z" } } }, { sha: path.includes("/pulls/1/") ? "sha1" : "x", commit: { committer: { date: "2026-12-12T00:00:00Z" } } }];
    else if (path.endsWith("/files")) body = [{ filename: "vaults/CORCOIDUM-Public/00_Drafts/synthetic.md", patch: "SECRET-PATCH" }, { filename: "content/public/index.json" }];
    else if (path.endsWith("/issues")) body = [
      { number: 7, title: "SECRET-ISSUE-TITLE", body: "SECRET-BODY", html_url: "https://github.com/example/repo-a/issues/7", created_at: "2026-12-13T11:40:00Z", labels: [{ name: "plan" }] },
      { number: 8, title: "SECRET-ISSUE-TITLE", created_at: "2026-12-06T11:40:00Z", labels: [{ name: "plan" }, { name: "ready" }] },
      { number: 9, created_at: "2026-12-14T00:00:00Z", labels: [{ name: "plan" }], pull_request: { url: "x" } },
      ...(withToday ? [{ number: 10, title: "SECRET-ISSUE-TITLE", html_url: "https://github.com/example/repo-a/issues/10", created_at: "2026-12-14T11:40:00Z", labels: [{ name: "plan" }] }] : []),
    ];
    else if (path.endsWith("/comments")) body = [
      { body: "[Claude → Codex] Round 1\nVERDICT: READY_FOR_HUMAN", created_at: "2026-12-12T01:00:00Z" },
      ...(withToday ? [{ body: "[Claude → Codex] Round 2 SECRET-COMMENT\nVERDICT: CHANGES_REQUESTED", created_at: "2026-12-14T04:00:00Z" }] : []),
    ];
    else return new Response("{}", { status: 404 });
    return Response.json(body, { headers: { ETag: `"${path}"` } });
  };
  return { fetchImpl, calls };
}

const PR_KEYS = ["ageDays", "authorKind", "ci", "draft", "mergeable", "noteReview", "number", "owner", "project", "stale", "title", "url", "verdict"];

test.describe("office state", () => {
  test.beforeEach(() => resetOfficeCaches());

  test("허용 필드만 내보낸다", async () => {
    const { fetchImpl } = syntheticGitHub();
    const state = await buildOfficeState(parseRepos("esops:example/repo-a"), "synthetic-token", { fetchImpl, nowMs: NOW_MS });
    expect(Object.keys(state).sort()).toEqual(["generatedAt", "partial", "projects", "prs", "routines", "today"]);
    // 이슈 제목·본문은 내보내지 않고 숫자와 시각만. PR(#9)은 카드로 세지 않는다.
    expect(state.routines).toEqual({
      lastReviewAt: "2026-12-12T01:00:00Z",
      plans: [{ project: "esops", waiting: 1, ready: 1, lastAt: "2026-12-13T11:40:00Z" }],
    });
    expect(state.projects).toEqual([{ key: "esops", name: "ESops", color: "#2A9D8F", openPrs: 2 }]);
    for (const pr of state.prs) expect(Object.keys(pr).sort()).toEqual(PR_KEYS);
    const text = JSON.stringify(state);
    for (const leaked of ["SECRET", "synthetic-user", "example.invalid", "sha1"]) expect(text).not.toContain(leaked);
    // codex PR은 CI 실패라 사원 차례, claude PR은 팀장 차례
    expect(state.prs.map((pr) => [pr.number, pr.owner, pr.verdict])).toEqual([
      [2, "lead", null],
      [1, "staff", "READY_FOR_HUMAN"],
    ]);
    expect(state.partial).toBe(false);
  });

  test("노트 저장소에서는 노트만 바꾼 PR과 approve 라벨을 읽는다", async () => {
    const { fetchImpl, calls } = syntheticGitHub();
    const state = await buildOfficeState(parseRepos("openkiki:example/repo-a"), "synthetic-token", { fetchImpl, nowMs: NOW_MS });
    // codex PR(#1)은 파일 목록을 읽지 않는다. claude PR(#2)은 노트 PR이고 approve 라벨이 있다.
    expect(state.prs.map((pr) => [pr.number, pr.noteReview])).toEqual([
      [2, "approved"],
      [1, null],
    ]);
    expect(calls.filter((call) => call.url.includes("/files")).map((call) => new URL(call.url).pathname)).toEqual(["/repos/example/repo-a/pulls/2/files"]);
    expect(JSON.stringify(state)).not.toContain("SECRET");
    expect(state.partial).toBe(false);
  });

  test("일부 호출이 권한 오류여도 나머지는 보여 주고 partial로 표시한다", async () => {
    const { fetchImpl } = syntheticGitHub(2, { "/check-runs$": 403, "/pulls/\\d+/commits$": 403 });
    const state = await buildOfficeState(parseRepos("esops:example/repo-a"), "synthetic-token", { fetchImpl, nowMs: NOW_MS });
    expect(state.partial).toBe(true);
    expect(state.prs).toHaveLength(2);
    expect(state.prs.every((pr) => pr.ci === "unknown")).toBe(true);
    expect(JSON.stringify(state)).not.toContain("SECRET");
  });

  test("plan 이슈를 읽을 권한이 없으면 plans만 null이고 partial은 아니다", async () => {
    const { fetchImpl } = syntheticGitHub(2, { "/issues$": 403 });
    const state = await buildOfficeState(parseRepos("esops:example/repo-a"), "synthetic-token", { fetchImpl, nowMs: NOW_MS });
    expect(state.routines.plans).toBeNull();
    expect(state.partial).toBe(false);
    expect(state.prs).toHaveLength(2);
  });

  test("plan 이슈는 PR 세부 상태보다 먼저 읽어 호출 예산에 밀리지 않는다", async () => {
    const { fetchImpl } = syntheticGitHub(40);
    const state = await buildOfficeState(parseRepos("esops:example/repo-a"), "synthetic-token", { fetchImpl, nowMs: NOW_MS });
    expect(state.partial).toBe(true);
    expect(state.routines.plans).toEqual([{ project: "esops", waiting: 1, ready: 1, lastAt: "2026-12-13T11:40:00Z" }]);
  });

  test("한 저장소 목록만 실패하면 다른 저장소는 보여 준다", async () => {
    const { fetchImpl } = syntheticGitHub(1, { "/repo-b/pulls$": 404 });
    const state = await buildOfficeState(parseRepos("esops:example/repo-a,batong:example/repo-b"), "synthetic-token", { fetchImpl, nowMs: NOW_MS });
    expect(state.partial).toBe(true);
    expect(state.projects.map((p) => [p.key, p.openPrs])).toEqual([["esops", 1], ["batong", 0]]);
  });

  test("모든 저장소 목록이 실패하면 상태 코드와 호출 종류를 담은 오류를 던진다", async () => {
    const { fetchImpl } = syntheticGitHub(1, { "/pulls$": 401 });
    const error = await buildOfficeState(parseRepos("esops:example/repo-a"), "synthetic-token", { fetchImpl, nowMs: NOW_MS }).catch((e) => e);
    expect(error).toBeInstanceOf(GitHubError);
    expect([error.status, error.kind]).toEqual([401, "list"]);
    expect(String(error.message)).not.toContain("SECRET");
  });

  test("30초 안에는 다시 부르지 않고, 그 뒤에는 ETag로 조건부 요청한다", async () => {
    const { fetchImpl, calls } = syntheticGitHub(1);
    const repos = parseRepos("esops:example/repo-a");
    const first = await buildOfficeState(repos, "synthetic-token", { fetchImpl, nowMs: NOW_MS });
    const firstCalls = calls.length;
    await buildOfficeState(repos, "synthetic-token", { fetchImpl, nowMs: NOW_MS + 10_000 });
    expect(calls.length).toBe(firstCalls);
    const later = await buildOfficeState(repos, "synthetic-token", { fetchImpl, nowMs: NOW_MS + 31_000 });
    expect(calls.slice(firstCalls).every((call) => call.ifNoneMatch)).toBe(true);
    expect(later.prs).toEqual(first.prs);
  });

  test("호출 예산을 넘기면 멈추고 partial로 표시한다", async () => {
    const { fetchImpl, calls } = syntheticGitHub(40);
    const state = await buildOfficeState(parseRepos("esops:example/repo-a"), "synthetic-token", { fetchImpl, nowMs: NOW_MS });
    expect(calls.length).toBe(CALL_BUDGET);
    expect(state.partial).toBe(true);
    expect(state.prs).toHaveLength(40);
    expect(state.prs.some((pr) => pr.ci === "unknown")).toBe(true);
  });
});

test.describe("오늘 업무 일지 (단계 8)", () => {
  test.beforeEach(() => resetOfficeCaches());

  test("한국 날짜의 시작은 전날 15:00 UTC다", () => {
    expect(kstDay(Date.parse("2026-12-14T12:00:00Z"))).toEqual({ start: Date.parse("2026-12-13T15:00:00Z"), date: "2026-12-14" });
    expect(kstDay(Date.parse("2026-12-13T15:00:00Z")).date).toBe("2026-12-14");
    expect(kstDay(Date.parse("2026-12-13T14:59:59Z")).date).toBe("2026-12-13");
  });

  test("열림·병합·닫힘·리뷰·제안을 시각 역순으로 담고, 이슈 제목과 코멘트 원문은 싣지 않는다", async () => {
    const { fetchImpl } = syntheticGitHub(2, {}, true);
    const state = await buildOfficeState(parseRepos("esops:example/repo-a"), "synthetic-token", { fetchImpl, nowMs: NOW_MS });
    expect(state.today?.date).toBe("2026-12-14");
    expect(state.today?.complete).toBe(true);
    expect(state.today?.items.map((item) => [item.kind, item.number, item.at])).toEqual([
      ["plan_proposed", 10, "2026-12-14T11:40:00Z"],
      ["reviewed_changes", 1, "2026-12-14T04:00:00Z"],
      ["merged", 50, "2026-12-14T03:00:00Z"],
      ["closed", 51, "2026-12-14T02:30:00Z"],
      ["opened", 51, "2026-12-14T02:00:00Z"],
      ["opened", 1, "2026-12-14T01:00:00Z"],
    ]);
    const plan = state.today!.items[0];
    expect([plan.title, plan.url, plan.authorKind]).toEqual([null, "https://github.com/example/repo-a/issues/10", null]);
    for (const item of state.today!.items) {
      expect(Object.keys(item).sort()).toEqual(["at", "authorKind", "kind", "number", "project", "title", "url"]);
    }
    const text = JSON.stringify(state);
    for (const leaked of ["SECRET", "synthetic-user", "합성 어제 PR"]) expect(text).not.toContain(leaked);
  });

  test("닫힌 목록을 못 읽으면 일지만 complete: false이고 화면 경고(partial)는 올리지 않는다", async () => {
    const { fetchImpl } = syntheticGitHub(2, {}, true);
    const failing: GitHubFetch = (url, init) =>
      url.includes("state=closed") ? Promise.resolve(Response.json({ message: "SECRET" }, { status: 403 })) : fetchImpl(url, init);
    const state = await buildOfficeState(parseRepos("esops:example/repo-a"), "synthetic-token", { fetchImpl: failing, nowMs: NOW_MS });
    expect(state.partial).toBe(false);
    expect(state.today?.complete).toBe(false);
    expect(state.today?.items.some((item) => item.kind === "merged")).toBe(false);
    expect(state.prs).toHaveLength(2);
  });

  test("닫힌 목록이 한 쪽을 꽉 채우고 끝까지 오늘이면 더 있을 수 있어 complete: false", async () => {
    const page = Array.from({ length: 30 }, (_, i) => ({
      number: 100 + i,
      title: `합성 ${i}`,
      html_url: `https://github.com/example/repo-a/pull/${100 + i}`,
      updated_at: "2026-12-14T05:00:00Z",
      closed_at: "2026-12-14T05:00:00Z",
      merged_at: "2026-12-14T05:00:00Z",
      head: { ref: "codex/x" },
    }));
    const { fetchImpl } = syntheticGitHub(0);
    const full: GitHubFetch = (url, init) => (url.includes("state=closed") ? Promise.resolve(Response.json(page)) : fetchImpl(url, init));
    const state = await buildOfficeState(parseRepos("esops:example/repo-a"), "synthetic-token", { fetchImpl: full, nowMs: NOW_MS });
    expect(state.today?.complete).toBe(false);
    expect(state.today?.items.filter((item) => item.kind === "merged")).toHaveLength(30);
  });

  test("병합 PR은 닫힘으로 두 번 세지 않는다", () => {
    const start = Date.parse("2026-12-13T15:00:00Z");
    const items = closedDayItems("esops", [
      { number: 1, title: "a", html_url: "https://github.com/example/r/pull/1", closed_at: "2026-12-14T01:00:00Z", merged_at: "2026-12-14T01:00:00Z", head: { ref: "codex/a" } },
    ], start);
    expect(items.map((item) => item.kind)).toEqual(["merged"]);
  });
});

test.describe("Worker 경로", () => {
  test("JWT 없이 /api/office/state를 부르면 데이터 없이 401", async ({ request }) => {
    const response = await request.get("/api/office/state");
    expect(response.status()).toBe(401);
    expect(response.headers()["cache-control"]).toBe("private, no-store");
    expect(response.headers()["x-robots-tag"]).toContain("noindex");
    expect(await response.json()).toEqual({ error: "unauthorized" });
  });

  test("가짜 JWT 헤더도 401", async ({ request }) => {
    const response = await request.get("/api/office/state", { headers: { "Cf-Access-Jwt-Assertion": "a.b.c" } });
    expect(response.status()).toBe(401);
  });

  test("정의되지 않은 /api/office/* 는 404", async ({ request }) => {
    const response = await request.get("/api/office/other");
    expect(response.status()).toBe(404);
  });
});

test.describe("노트 PR 판별 (approval-evidence.yml NOTE_ONLY_PATTERN과 같은 규칙)", () => {
  const note = { filename: "vaults/CORCOIDUM-Public/00_Drafts/a.md" };
  test("노트와 공개 산출물만 바꾸면 노트 PR", () => {
    expect(noteReviewOf([note, { filename: "content/public/graph.json" }], [])).toBe("waiting");
    expect(noteReviewOf([note], [{ name: "approve" }])).toBe("approved");
  });
  test("코드나 다른 파일이 섞이거나 노트가 없으면 노트 PR이 아니다", () => {
    expect(noteReviewOf([note, { filename: "site/src/main.ts" }], [{ name: "approve" }])).toBeNull();
    expect(noteReviewOf([{ filename: "content/public/index.json" }], [])).toBeNull();
    expect(noteReviewOf([{ filename: "vaults/CORCOIDUM-Core/x.md" }], [])).toBeNull();
    expect(noteReviewOf([], [])).toBeNull();
    expect(noteReviewOf(null, [])).toBeNull();
  });
  test("워크플로의 패턴과 같다", () => {
    const workflow = readFileSync(fileURLToPath(new URL("../../.github/workflows/approval-evidence.yml", import.meta.url)), "utf8");
    const match = workflow.match(/NOTE_ONLY_PATTERN: '([^']+)'/);
    expect(match?.[1]).toBe(NOTE_ONLY_PATTERN.source.replace(/\\\//g, "/"));
  });
});
