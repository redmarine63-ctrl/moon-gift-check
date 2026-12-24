import { proxyGenRank } from "./_genrank.js";

// GET /api/categories?q=... -> GenRank GET /categories?language=ko&q={2~100자}&limit=1000&offset=0
export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const q = (url.searchParams.get("q") || "").trim();
  if (q.length < 2 || q.length > 100) {
    return Response.json({ error: "q must be 2-100 chars" }, { status: 400 });
  }
  return proxyGenRank(context, `/categories?language=ko&q=${encodeURIComponent(q)}&limit=1000&offset=0`);
}
