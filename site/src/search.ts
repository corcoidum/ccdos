export type NoteTimeline = {
  created?: string | null;
  reviewed?: string | null;
  approved?: string | null;
  published?: string | null;
};

export type PublicNote = {
  id: string;
  title: string;
  updated: string;
  published_at?: string | null;
  // 승인 워크플로가 frontmatter에 남긴 시각 (예전 글은 없을 수 있다)
  timeline?: NoteTimeline;
  tags: string[];
  state: "approved" | "published";
  body: string;
};

export type GlossaryNote = PublicNote & { aliases: string[] };

export type PublicContent = {
  version: number;
  notes: PublicNote[];
  // 용어는 읽기 목록과 검색에서 분리해 둔다. ADR-0009.
  glossary: GlossaryNote[];
};

export type RankedNote = {
  note: PublicNote;
  score: number;
  excerpt: string;
};

// Public index는 최신 기록부터 정렬된다. 가장 오래된 기록을 01로 유지하는 공통 표시 번호다.
export function publicRecordNumbers(notes: readonly PublicNote[]): ReadonlyMap<string, number> {
  return new Map(notes.map((note, index) => [note.id, notes.length - index]));
}

const TOKEN_PATTERN = /[0-9A-Za-z가-힣_]+/g;
const PUBLISHABLE_STATES = new Set(["approved", "published"]);

export function tokenize(text: string): string[] {
  return (text.match(TOKEN_PATTERN) ?? []).map((token) => token.toLowerCase());
}

function countTokens(tokens: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const token of tokens) {
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  return counts;
}

// 한국어 조사까지 붙은 token도 원형 검색어로 찾을 수 있게 prefix를 허용한다.
function prefixCount(counts: Map<string, number>, queryToken: string): number {
  let total = 0;
  for (const [token, count] of counts) {
    if (token.startsWith(queryToken)) {
      total += count;
    }
  }
  return total;
}

function scoreNote(note: PublicNote, queryTokens: string[]): number {
  const title = countTokens(tokenize(note.title));
  const tags = countTokens(tokenize(note.tags.join(" ")));
  const body = countTokens(tokenize(note.body));
  return queryTokens.reduce(
    (score, token) =>
      score + 4 * prefixCount(title, token) + 3 * prefixCount(tags, token) + prefixCount(body, token),
    0,
  );
}

export function excerptOf(body: string, queryTokens: string[], limit = 180): string {
  const normalized = body.split(/\s+/).join(" ");
  const lower = normalized.toLowerCase();
  const matchIndex =
    queryTokens.map((token) => lower.indexOf(token)).find((position) => position >= 0) ?? 0;
  const start = Math.max(matchIndex - 40, 0);
  const end = Math.min(start + limit, normalized.length);
  return `${start > 0 ? "…" : ""}${normalized.slice(start, end)}${end < normalized.length ? "…" : ""}`;
}

// 목록과 Worker에서 동일한 공개 기록에만 검색과 답변을 적용한다.
export function scopeNotes(notes: PublicNote[], relatedRecords?: readonly string[], tag?: string): PublicNote[] {
  const related = relatedRecords && new Set(relatedRecords);
  return notes.filter((note) => (!related || related.has(note.id)) && (!tag || note.tags.includes(tag)));
}

export function searchPublicNotes(
  content: PublicContent,
  query: string,
  limit = 5,
): RankedNote[] {
  const queryTokens = tokenize(query);
  if (queryTokens.length === 0) {
    return [];
  }
  return content.notes
    .filter((note) => PUBLISHABLE_STATES.has(note.state))
    .map((note) => ({
      note,
      score: scoreNote(note, queryTokens),
      excerpt: excerptOf(note.body, queryTokens),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || b.note.updated.localeCompare(a.note.updated))
    .slice(0, limit);
}
