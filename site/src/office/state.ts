// 사이버 오피스 state (ADR-0014, docs/architecture/cyber-office-design.md 3.4~3.5).
// GitHub REST를 읽기 전용 token으로 읽고, 허용 필드만 담아 돌려준다.
// PR 본문·코멘트 원문·diff·작성자 계정 정보는 응답에 넣지 않는다.

export type Owner = "boss" | "lead" | "staff" | "manager";
export type AuthorKind = "codex" | "claude" | "gardener" | "human";
export type CiState = "success" | "failure" | "pending" | "none" | "unknown";
export type Verdict = "READY_FOR_HUMAN" | "CHANGES_REQUESTED" | null;
// 공개 노트만 바꾸는 PR의 승인 상태(ADR-0010 라벨 승인). 노트 PR이 아니거나 모르면 null.
export type NoteReview = "waiting" | "approved" | null;

// listFailed: 이번에 이 저장소 PR 목록을 읽지 못했다. 화면은 이 프로젝트의 PR이 "사라졌다"고 보지 않는다.
export type OfficeProject = { key: string; name: string; color: string; openPrs: number; listFailed?: true };

export type OfficePr = {
  project: string;
  number: number;
  title: string;
  url: string;
  draft: boolean;
  authorKind: AuthorKind;
  ci: CiState;
  mergeable: "clean" | "conflict" | "unknown";
  verdict: Verdict;
  ageDays: number;
  owner: Owner;
  stale: boolean;
  noteReview: NoteReview;
};

// 기획 비서 카드(ADR-0015): 저장소별 plan 이슈 수. waiting = 사람이 아직 채택하지 않음, ready = 채택됨
export type OfficePlan = { project: string; waiting: number; ready: number; lastAt: string | null };

// 예약 근무의 흔적. 새 저장소 없이 GitHub에 남은 기록에서 읽는다.
// plans가 null이면 이슈를 읽지 못했다(대개 token에 Issues 읽기 권한이 없음).
export type OfficeRoutines = { lastReviewAt: string | null; plans: OfficePlan[] | null };

// 오늘 업무 일지(설계 문서 10장 단계 8). 저장소를 새로 두지 않고 GitHub에 남은 시각에서 다시 만든다.
// reviewed_*: 열린 Codex PR에 오늘 남은 팀장 판정. plan_proposed: 오늘 열린 plan 이슈(제목은 싣지 않는다).
export type DayKind = "opened" | "merged" | "closed" | "reviewed_ready" | "reviewed_changes" | "plan_proposed";
export type OfficeDayItem = {
  kind: DayKind;
  project: string;
  number: number;
  at: string;
  title: string | null;
  url: string;
  authorKind: AuthorKind | null;
};
// date: 한국 날짜(YYYY-MM-DD). complete가 false면 일부 기록을 읽지 못해 빠졌을 수 있다.
export type OfficeDay = { date: string; items: OfficeDayItem[]; complete: boolean };

export type OfficeState = {
  generatedAt: string;
  partial: boolean; // 호출 예산을 넘어 일부 PR의 세부 상태를 못 읽었으면 true
  projects: OfficeProject[];
  prs: OfficePr[];
  routines: OfficeRoutines;
  // 단계 8부터 서버는 늘 채운다. 화면은 이 필드가 없는 예전 응답도 그린다.
  today?: OfficeDay;
};

export type RepoConfig = { key: string; owner: string; repo: string };

// 표시 이름과 색은 공개 시안과 같은 값. 표에 없는 key는 key 그대로 쓴다.
const PROJECT_LOOK: Record<string, { name: string; color: string }> = {
  esops: { name: "ESops", color: "#2A9D8F" },
  coriops: { name: "CoriOps", color: "#3C8D5A" },
  batong: { name: "BATONG", color: "#E07A3F" },
  openkiki: { name: "openkiki", color: "#7A6FB0" },
};

export const STALE_DAYS = 14;
// 공개 노트가 있는 저장소의 key. 이 저장소 PR만 바뀐 파일을 읽어 노트 PR인지 본다.
export const NOTES_REPO_KEY = "openkiki";
// approval-evidence.yml의 NOTE_ONLY_PATTERN과 같은 규칙이다. 둘을 바꿀 때는 함께 바꾼다.
export const NOTE_ONLY_PATTERN = /^(vaults\/CORCOIDUM-Public\/.+\.md|content\/public\/(index|graph|glossary|projects)\.json)$/;
export const APPROVE_LABEL = "approve";
const STATE_TTL_MS = 30 * 1000;
// Worker 한 번 실행에서 쓸 GitHub 호출 상한. 무료 요금제 subrequest 한도(50) 안에 머문다.
export const CALL_BUDGET = 45;
const ETAG_CACHE_LIMIT = 500;

const REPO_PATTERN = /^([a-z0-9-]+):([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)$/;

// "esops:owner/repo,coriops:owner/repo" 형식. 틀린 항목은 버린다.
export function parseRepos(value: string | undefined): RepoConfig[] {
  if (!value) return [];
  return value
    .split(",")
    .map((item) => item.trim().match(REPO_PATTERN))
    .filter((match): match is RegExpMatchArray => match !== null)
    .map(([, key, owner, repo]) => ({ key, owner, repo }));
}

export function authorKindOf(ref: string): AuthorKind {
  if (ref.startsWith("codex/")) return "codex";
  if (ref.startsWith("claude/") || ref.startsWith("ccr-")) return "claude";
  if (ref.startsWith("garden/")) return "gardener";
  return "human";
}

type CheckRun = { status?: string; conclusion?: string | null };

export function ciStateOf(runs: CheckRun[] | null): CiState {
  if (runs === null) return "unknown";
  if (runs.length === 0) return "none";
  if (runs.some((run) => run.status !== "completed")) return "pending";
  const bad = new Set(["failure", "timed_out", "cancelled", "action_required"]);
  return runs.some((run) => bad.has(run.conclusion ?? "")) ? "failure" : "success";
}

type IssueComment = { body?: string | null; created_at?: string };

// 팀장 리뷰 코멘트 중 가장 최근 시각
export function lastReviewAt(comments: IssueComment[]): string | null {
  let latest: string | null = null;
  for (const comment of comments) {
    if (!(comment.body ?? "").includes("[Claude → Codex]") || !comment.created_at) continue;
    if (!latest || comment.created_at > latest) latest = comment.created_at;
  }
  return latest;
}

// 한국 시간(UTC+9, 서머타임 없음) 하루의 시작 시각(UTC ms)과 날짜 문자열
const KST_OFFSET_MS = 9 * 3_600_000;
export function kstDay(nowMs: number): { start: number; date: string } {
  const shifted = nowMs + KST_OFFSET_MS;
  const start = shifted - (((shifted % 86_400_000) + 86_400_000) % 86_400_000) - KST_OFFSET_MS;
  return { start, date: new Date(start + KST_OFFSET_MS).toISOString().slice(0, 10) };
}

const isToday = (value: string | null | undefined, start: number) => Boolean(value) && Date.parse(value!) >= start;

// 일지에 남는 항목 수 상한. 화면은 최근 것부터 보인다.
export const DAY_ITEM_LIMIT = 40;
// 닫힌 PR 목록은 저장소당 한 번, 최근 수정 순으로 이만큼만 읽는다.
export const CLOSED_PAGE = 30;

type ClosedPr = {
  number: number;
  title: string;
  html_url: string;
  created_at?: string;
  updated_at?: string;
  closed_at?: string | null;
  merged_at?: string | null;
  head: { ref: string };
};

// 닫힌 PR 목록 → 오늘 열림·병합·닫힘 항목. 오늘 열고 오늘 병합한 PR은 두 줄이 된다.
export function closedDayItems(project: string, items: ClosedPr[], start: number): OfficeDayItem[] {
  const out: OfficeDayItem[] = [];
  for (const pr of items) {
    const base = { project, number: pr.number, title: String(pr.title).slice(0, 200), url: pr.html_url, authorKind: authorKindOf(pr.head.ref) };
    if (isToday(pr.created_at, start)) out.push({ ...base, kind: "opened", at: pr.created_at! });
    if (isToday(pr.merged_at, start)) out.push({ ...base, kind: "merged", at: pr.merged_at! });
    else if (isToday(pr.closed_at, start)) out.push({ ...base, kind: "closed", at: pr.closed_at! });
  }
  return out;
}

// 목록이 한 쪽을 꽉 채웠고 마지막 항목도 오늘 수정됐으면, 더 오래된 쪽에 오늘 기록이 남아 있을 수 있다.
export function closedPageMayContinue(items: ClosedPr[], start: number): boolean {
  return items.length >= CLOSED_PAGE && isToday(items.at(-1)?.updated_at, start);
}

// 팀장 리뷰 코멘트 중 오늘 남은 판정
export function reviewDayItems(pr: Pick<OfficePr, "project" | "number" | "title" | "url" | "authorKind">, comments: IssueComment[], start: number): OfficeDayItem[] {
  const out: OfficeDayItem[] = [];
  for (const comment of comments) {
    const body = comment.body ?? "";
    if (!body.includes("[Claude → Codex]") || !body.includes("VERDICT:") || !isToday(comment.created_at, start)) continue;
    const ready = (body.split("VERDICT:").pop() ?? "").includes("READY_FOR_HUMAN");
    out.push({ kind: ready ? "reviewed_ready" : "reviewed_changes", project: pr.project, number: pr.number, at: comment.created_at!, title: pr.title, url: pr.url, authorKind: pr.authorKind });
  }
  return out;
}

export const PLAN_LABEL = "plan";
export const READY_LABEL = "ready";

type ListedIssue = { number?: number; html_url?: string; created_at?: string; labels?: { name?: string }[]; pull_request?: unknown };

// 오늘 열린 plan 이슈. 이슈 제목·본문은 싣지 않고 번호와 링크만 남긴다.
export function planDayItems(project: string, issues: ListedIssue[], start: number): OfficeDayItem[] {
  return issues
    .filter((issue) => !issue.pull_request && typeof issue.number === "number" && typeof issue.html_url === "string")
    .filter((issue) => (issue.labels ?? []).some((label) => label.name === PLAN_LABEL) && isToday(issue.created_at, start))
    .map((issue) => ({ kind: "plan_proposed" as const, project, number: issue.number!, at: issue.created_at!, title: null, url: issue.html_url!, authorKind: null }));
}

// plan 이슈 목록 → 채택 전/채택 수. PR은 issues API에도 나오므로 뺀다.
export function planCountOf(project: string, issues: ListedIssue[]): OfficePlan {
  let waiting = 0;
  let ready = 0;
  let lastAt: string | null = null;
  for (const issue of issues) {
    if (issue.pull_request) continue;
    const names = (issue.labels ?? []).map((label) => label.name);
    if (!names.includes(PLAN_LABEL)) continue;
    if (names.includes(READY_LABEL)) ready += 1;
    else waiting += 1;
    if (issue.created_at && (!lastAt || issue.created_at > lastAt)) lastAt = issue.created_at;
  }
  return { project, waiting, ready, lastAt };
}

// 마지막 커밋 이후 남은 Claude 리뷰 판정만 유효하다.
export function lastVerdict(comments: IssueComment[], headTime: string): Verdict {
  let verdict: Verdict = null;
  for (const comment of comments) {
    const body = comment.body ?? "";
    if (!body.includes("[Claude → Codex]") || !body.includes("VERDICT:")) continue;
    if (!comment.created_at || comment.created_at < headTime) continue;
    const tail = body.split("VERDICT:").pop() ?? "";
    verdict = tail.includes("READY_FOR_HUMAN") ? "READY_FOR_HUMAN" : "CHANGES_REQUESTED";
  }
  return verdict;
}

export type OwnerInput = {
  authorKind: AuthorKind;
  conflict: boolean;
  ci: CiState;
  verdict: Verdict;
  ageDays: number;
};

// 다음 차례 규칙. 위에서부터 먼저 맞는 것이 이긴다 (설계 문서 3.4 표).
export function ownerOf(input: OwnerInput): { owner: Owner; stale: boolean } {
  const authorSide: Owner = input.authorKind === "codex" ? "staff" : "lead";
  let owner: Owner;
  if (input.conflict || input.ci === "failure") owner = authorSide;
  else if (input.authorKind === "codex" && input.verdict === null) owner = "lead";
  else if (input.verdict === "CHANGES_REQUESTED") owner = "staff";
  else if (input.ci === "pending") owner = "manager";
  else owner = "boss";
  // 14일 넘게 멈춘 PR은 사장이 병합 또는 닫기를 정한다.
  const stale = input.ageDays >= STALE_DAYS;
  return { owner: stale ? "boss" : owner, stale };
}

// ---- GitHub 호출 ----

type EtagEntry = { etag: string; data: unknown };
const etagCache = new Map<string, EtagEntry>();
let stateCache: { key: string; at: number; state: OfficeState } | null = null;

export function resetOfficeCaches(): void {
  etagCache.clear();
  stateCache = null;
}

export type GitHubFetch = (url: string, init: RequestInit) => Promise<Response>;

// GitHub 오류. 응답 본문은 담지 않고 상태 코드와 호출 종류만 남긴다.
export class GitHubError extends Error {
  constructor(
    readonly status: number,
    readonly kind: string,
  ) {
    super(`github ${status} ${kind}`);
  }
}

function kindOf(path: string): string {
  if (/\/pulls\?/.test(path)) return "list";
  if (/\/pulls\/\d+\/commits/.test(path)) return "commits";
  if (/\/pulls\/\d+$/.test(path)) return "detail";
  if (/\/check-runs/.test(path)) return "checks";
  if (/\/comments/.test(path)) return "comments";
  if (/\/issues\?/.test(path)) return "issues";
  if (/\/pulls\/\d+\/files/.test(path)) return "files";
  return "other";
}

class GitHubReader {
  calls = 0;
  constructor(
    private token: string,
    private fetchImpl: GitHubFetch,
  ) {}

  get exhausted(): boolean {
    return this.calls >= CALL_BUDGET;
  }

  // 예산을 넘으면 null. 304면 지난번 본문을 다시 쓴다(조건부 요청은 GitHub 한도를 쓰지 않는다).
  async get<T>(path: string): Promise<T | null> {
    if (this.exhausted) return null;
    this.calls += 1;
    const url = `https://api.github.com/${path}`;
    const cached = etagCache.get(url);
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${this.token}`,
      "User-Agent": "ccdos-office",
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (cached) headers["If-None-Match"] = cached.etag;
    const response = await this.fetchImpl(url, { headers });
    if (response.status === 304 && cached) return cached.data as T;
    if (!response.ok) throw new GitHubError(response.status, kindOf(path));
    const data = (await response.json()) as T;
    const etag = response.headers.get("ETag");
    if (etag) {
      if (etagCache.size >= ETAG_CACHE_LIMIT) etagCache.clear();
      etagCache.set(url, { etag, data });
    }
    return data;
  }
}

type ListedPr = {
  number: number;
  title: string;
  html_url: string;
  draft?: boolean;
  created_at?: string;
  updated_at: string;
  head: { ref: string; sha: string };
  labels?: { name?: string }[];
};

// 바뀐 파일이 모두 공개 노트(와 그 산출물)이고 노트를 하나 이상 바꾸면 노트 PR이다.
export function noteReviewOf(files: { filename: string }[] | null, labels: ListedPr["labels"]): NoteReview {
  if (!files || files.length === 0) return null;
  const notesOnly = files.every((file) => NOTE_ONLY_PATTERN.test(file.filename));
  const touchesNote = files.some((file) => file.filename.startsWith("vaults/CORCOIDUM-Public/"));
  if (!notesOnly || !touchesNote) return null;
  return (labels ?? []).some((label) => label.name === APPROVE_LABEL) ? "approved" : "waiting";
}

const OWNER_ORDER: Record<Owner, number> = { boss: 0, lead: 1, staff: 2, manager: 3 };

export async function buildOfficeState(
  repos: RepoConfig[],
  token: string,
  options: { fetchImpl?: GitHubFetch; nowMs?: number } = {},
): Promise<OfficeState> {
  const nowMs = options.nowMs ?? Date.now();
  const day = kstDay(nowMs);
  const cacheKey = repos.map((r) => `${r.key}:${r.owner}/${r.repo}`).join(",");
  if (stateCache && stateCache.key === cacheKey && nowMs - stateCache.at < STATE_TTL_MS) {
    return stateCache.state;
  }

  const gh = new GitHubReader(token, options.fetchImpl ?? ((url, init) => fetch(url, init)));
  const projects: OfficeProject[] = [];
  const prs: OfficePr[] = [];
  let partial = false;

  // 목록을 먼저 모두 읽고, 남은 예산으로 PR 세부 상태를 읽는다.
  const listed: { repo: RepoConfig; items: ListedPr[] }[] = [];
  let lastError: GitHubError | null = null;
  // 한 호출의 실패가 전체 응답을 막지 않게 한다. 실패한 자리는 partial로 표시한다.
  const tryGet = async <T,>(path: string): Promise<T | null> => {
    try {
      return await gh.get<T>(path);
    } catch (error) {
      if (!(error instanceof GitHubError)) throw error;
      lastError = error;
      partial = true;
      return null;
    }
  };

  let listFailures = 0;
  for (const repo of repos) {
    const items = await tryGet<ListedPr[]>(`repos/${repo.owner}/${repo.repo}/pulls?state=open&per_page=50`);
    if (items === null) listFailures += 1;
    listed.push({ repo, items: items ?? [] });
    const look = PROJECT_LOOK[repo.key] ?? { name: repo.key, color: "#8A8A8A" };
    projects.push({
      key: repo.key,
      name: look.name,
      color: look.color,
      openPrs: (items ?? []).length,
      ...(items === null ? { listFailed: true as const } : {}),
    });
  }

  // 저장소 목록을 하나도 못 읽었으면 보여 줄 것이 없으므로 오류로 돌려준다.
  if (repos.length > 0 && listFailures === repos.length && lastError) throw lastError;

  // 기획 비서 카드 수(저장소당 1회). PR 세부 상태보다 먼저 읽어 호출 예산에 밀리지 않게 한다.
  // 권한이 없어 못 읽는 것은 화면 경고(partial) 대신 plans: null로만 알린다.
  let plans: OfficePlan[] | null = [];
  const dayItems: OfficeDayItem[] = [];
  for (const repo of repos) {
    let issues: ListedIssue[] | null = null;
    try {
      issues = await gh.get<ListedIssue[]>(`repos/${repo.owner}/${repo.repo}/issues?state=open&labels=${PLAN_LABEL}&per_page=100`);
    } catch (error) {
      if (!(error instanceof GitHubError)) throw error;
    }
    if (issues === null) {
      plans = null;
      break;
    }
    plans.push(planCountOf(repo.key, issues));
    dayItems.push(...planDayItems(repo.key, issues, day.start));
  }

  // 오늘 병합·닫힘(저장소당 1회). 일지는 보조 정보라서 실패해도 partial로 올리지 않고 complete만 내린다.
  let dayComplete = true;
  for (const repo of repos) {
    let closed: ClosedPr[] | null = null;
    try {
      closed = await gh.get<ClosedPr[]>(`repos/${repo.owner}/${repo.repo}/pulls?state=closed&sort=updated&direction=desc&per_page=${CLOSED_PAGE}`);
    } catch (error) {
      if (!(error instanceof GitHubError)) throw error;
    }
    if (closed === null) {
      dayComplete = false;
      continue;
    }
    if (closedPageMayContinue(closed, day.start)) dayComplete = false;
    dayItems.push(...closedDayItems(repo.key, closed, day.start));
  }

  let latestReview: string | null = null;
  for (const { repo, items } of listed) {
    const base = `repos/${repo.owner}/${repo.repo}`;
    for (const item of items) {
      const authorKind = authorKindOf(item.head.ref);
      if (isToday(item.created_at, day.start)) {
        dayItems.push({ kind: "opened", project: repo.key, number: item.number, at: item.created_at!, title: String(item.title).slice(0, 200), url: item.html_url, authorKind });
      }
      const full = await tryGet<{ mergeable_state?: string }>(`${base}/pulls/${item.number}`);
      const checks = await tryGet<{ check_runs: CheckRun[] }>(`${base}/commits/${item.head.sha}/check-runs?per_page=100`);
      let verdict: Verdict = null;
      if (authorKind === "codex") {
        // 머리 커밋 시각은 PR 커밋 목록에서 읽는다(Pull requests 읽기 권한만으로 된다).
        const commits = await tryGet<{ sha: string; commit: { committer: { date: string } } }[]>(
          `${base}/pulls/${item.number}/commits?per_page=100`,
        );
        const head = commits?.find((entry) => entry.sha === item.head.sha) ?? commits?.at(-1);
        const comments = head ? await tryGet<IssueComment[]>(`${base}/issues/${item.number}/comments?per_page=100`) : null;
        if (head && comments) verdict = lastVerdict(comments, head.commit.committer.date);
        if (comments) dayItems.push(...reviewDayItems({ project: repo.key, number: item.number, title: String(item.title).slice(0, 200), url: item.html_url, authorKind }, comments, day.start));
        const reviewed = comments ? lastReviewAt(comments) : null;
        if (reviewed && (!latestReview || reviewed > latestReview)) latestReview = reviewed;
      }
      // 노트 저장소의 codex가 아닌 PR만 파일 목록을 읽는다(호출 예산 절약).
      const files = repo.key === NOTES_REPO_KEY && authorKind !== "codex"
        ? await tryGet<{ filename: string }[]>(`${base}/pulls/${item.number}/files?per_page=100`)
        : null;
      if (full === null || checks === null) partial = true;

      const ci = ciStateOf(checks ? checks.check_runs ?? [] : null);
      const mergeable = full === null ? "unknown" : full.mergeable_state === "dirty" ? "conflict" : "clean";
      const ageDays = Math.max(0, Math.floor((nowMs - Date.parse(item.updated_at)) / 86_400_000));
      const { owner, stale } = ownerOf({ authorKind, conflict: mergeable === "conflict", ci, verdict, ageDays });

      // 허용 필드만 명시적으로 옮긴다.
      prs.push({
        project: repo.key,
        number: item.number,
        title: String(item.title).slice(0, 200),
        url: item.html_url,
        draft: Boolean(item.draft),
        authorKind,
        ci,
        mergeable,
        verdict,
        ageDays,
        owner,
        stale,
        noteReview: noteReviewOf(files, item.labels),
      });
    }
  }

  prs.sort((a, b) => OWNER_ORDER[a.owner] - OWNER_ORDER[b.owner] || b.ageDays - a.ageDays || a.number - b.number);
  const state: OfficeState = {
    generatedAt: new Date(nowMs).toISOString(),
    partial,
    projects,
    prs,
    routines: { lastReviewAt: latestReview, plans },
    today: {
      date: day.date,
      items: dayItems.sort((a, b) => b.at.localeCompare(a.at) || a.number - b.number).slice(0, DAY_ITEM_LIMIT),
      // 세부 상태를 못 읽은 Codex PR의 리뷰 판정은 빠졌을 수 있다. plans가 null이면 제안도 모른다.
      complete: dayComplete && !partial && plans !== null,
    },
  };
  stateCache = { key: cacheKey, at: nowMs, state };
  return state;
}
