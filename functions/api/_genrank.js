// GenRank 프록시 공통 — 키는 Cloudflare Pages 환경변수 GENRANK_API_KEY 전용.
// Origin 허용목록 + IP 분당 10회 Rate Limit으로 월 10,000건 쿼터를 보호한다.
// 공식 API v2 확정 (쿠키 2026-12-22 회신, https://www.genrank.com/api/v2/docs.md):
//   Base URL https://www.genrank.com/api/v2 (전부 GET),
//   Auth: Authorization: Bearer ${GENRANK_API_KEY} (키는 grk_ 로 시작, 1회 표시).
//   GENRANK_API_BASE_URL 환경변수로 덮어쓸 수 있고, 키는 GENRANK_API_KEY 전용.
// 키 값을 코드·GitHub·슬랙에 절대 넣지 않는다.

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 10;
const hits = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length > MAX_PER_WINDOW;
}

export async function proxyGenRank({ request, env }, upstreamPath) {
  const origin = request.headers.get("origin") || "";
  const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (allowed.length && !allowed.includes(origin)) {
    return Response.json({ error: "origin not allowed" }, { status: 403 });
  }
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  if (rateLimited(ip)) {
    return Response.json({ error: "rate limited" }, { status: 429, headers: { "retry-after": "60" } });
  }
  if (!env.GENRANK_API_KEY) {
    return Response.json({ error: "genrank not configured" }, { status: 503 });
  }
  const baseUrl = (env.GENRANK_API_BASE_URL || "https://www.genrank.com/api/v2").replace(/\/$/, "");
  const upstream = await fetch(baseUrl + upstreamPath, {
    headers: { accept: "application/json", authorization: "Bearer " + env.GENRANK_API_KEY },
  });
  const headers = { "content-type": "application/json" };
  const retryAfter = upstream.headers.get("retry-after");
  if (retryAfter) headers["retry-after"] = retryAfter; // 429 Retry-After 준수
  const body = await upstream.text();
  return new Response(body, { status: upstream.status, headers });
}
