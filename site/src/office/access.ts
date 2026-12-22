// 사이버 오피스 출입 확인 (ADR-0014).
// Cloudflare Access가 앞단에서 이메일 PIN으로 막고, Worker는 Access가 붙인 JWT를 한 번 더 검증한다.
// *.workers.dev처럼 Access를 거치지 않는 주소로 들어와도 데이터가 나가지 않게 하기 위해서다.

export type AccessConfig = {
  teamDomain?: string; // 예: "<team>.cloudflareaccess.com" (비밀 아님)
  aud?: string; // Access Application Audience 태그 (비밀 아님)
};

export type AccessResult = { ok: true; subject: string } | { ok: false; reason: string };

type Jwk = JsonWebKey & { kid?: string };
type JwksFetcher = (url: string) => Promise<{ keys: Jwk[] }>;

const JWKS_TTL_MS = 60 * 60 * 1000; // 공개키는 1시간 캐시
const JWKS_REFRESH_MIN_MS = 5 * 60 * 1000;
const CLOCK_SKEW_S = 30;

let jwksCache: { url: string; keys: Jwk[]; fetchedAt: number } | null = null;

// 테스트에서 캐시를 비우기 위한 함수
export function resetJwksCache(): void {
  jwksCache = null;
}

const defaultFetcher: JwksFetcher = async (url) => {
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`jwks ${response.status}`);
  return (await response.json()) as { keys: Jwk[] };
};

function normalizeTeamDomain(teamDomain: string): string {
  return teamDomain.replace(/^https?:\/\//, "").replace(/\/+$/, "");
}

function base64UrlToBytes(input: string): Uint8Array {
  const base64 = input.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(input.length / 4) * 4, "=");
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodeJson(segment: string): Record<string, unknown> | null {
  try {
    const value = JSON.parse(new TextDecoder().decode(base64UrlToBytes(segment)));
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function findKey(url: string, kid: string, fetcher: JwksFetcher, nowMs: number): Promise<Jwk | null> {
  const fresh = jwksCache && jwksCache.url === url && nowMs - jwksCache.fetchedAt < JWKS_TTL_MS;
  if (fresh) {
    const hit = jwksCache!.keys.find((key) => key.kid === kid);
    if (hit) return hit;
    // 모르는 kid로 공개키를 계속 다시 받게 만드는 요청을 막는다. 재요청은 5분에 한 번.
    if (nowMs - jwksCache!.fetchedAt < JWKS_REFRESH_MIN_MS) return null;
  }
  // 캐시가 없거나 낡았거나, 키가 교체돼 kid가 없으면 한 번만 다시 받는다.
  const { keys } = await fetcher(url);
  jwksCache = { url, keys: Array.isArray(keys) ? keys : [], fetchedAt: nowMs };
  return jwksCache.keys.find((key) => key.kid === kid) ?? null;
}

export async function verifyAccessJwt(
  token: string | null,
  config: AccessConfig,
  options: { fetcher?: JwksFetcher; nowMs?: number } = {},
): Promise<AccessResult> {
  // 설정이 비어 있으면 열어 두지 않고 닫는다(fail closed).
  if (!config.teamDomain || !config.aud) return { ok: false, reason: "not-configured" };
  if (!token) return { ok: false, reason: "missing-token" };

  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, reason: "malformed" };
  const header = decodeJson(parts[0]);
  const payload = decodeJson(parts[1]);
  if (!header || !payload) return { ok: false, reason: "malformed" };
  if (header.alg !== "RS256" || typeof header.kid !== "string") return { ok: false, reason: "bad-header" };

  const nowMs = options.nowMs ?? Date.now();
  const team = normalizeTeamDomain(config.teamDomain);
  let jwk: Jwk | null;
  try {
    jwk = await findKey(`https://${team}/cdn-cgi/access/certs`, header.kid, options.fetcher ?? defaultFetcher, nowMs);
  } catch {
    return { ok: false, reason: "jwks-unavailable" };
  }
  if (!jwk) return { ok: false, reason: "unknown-key" };

  let valid = false;
  try {
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      base64UrlToBytes(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    );
  } catch {
    valid = false;
  }
  if (!valid) return { ok: false, reason: "bad-signature" };

  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(config.aud)) return { ok: false, reason: "bad-audience" };
  if (payload.iss !== `https://${team}`) return { ok: false, reason: "bad-issuer" };

  const nowS = Math.floor(nowMs / 1000);
  if (typeof payload.exp !== "number" || payload.exp + CLOCK_SKEW_S < nowS) return { ok: false, reason: "expired" };
  if (typeof payload.nbf === "number" && payload.nbf - CLOCK_SKEW_S > nowS) return { ok: false, reason: "not-yet-valid" };

  return { ok: true, subject: typeof payload.sub === "string" ? payload.sub : "" };
}
