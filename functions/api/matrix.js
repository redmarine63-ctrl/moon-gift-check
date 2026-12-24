import { proxyGenRank } from "./_genrank.js";

// GET /api/matrix?key=...&pin=... -> GenRank GET /categories/{key}/matrix?language=ko&pin={브랜드}
// 사용자 직접 후보의 AI 언급 여부를 확인하는 양방향 검수용 프록시.
export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const key = url.searchParams.get("key") || "";
  const pin = (url.searchParams.get("pin") || "").trim();
  if (!key) return Response.json({ error: "key required" }, { status: 400 });
  if (!pin || pin.length > 100) {
    return Response.json({ error: "pin must be 1-100 chars" }, { status: 400 });
  }
  return proxyGenRank(context,
    `/categories/${encodeURIComponent(key)}/matrix?language=ko&pin=${encodeURIComponent(pin)}`);
}
