import { proxyGenRank } from "./_genrank.js";

// GET /api/rankings?key=... -> GenRank GET /categories/{key}/rankings?language=ko&limit=50&offset=0
export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const key = url.searchParams.get("key") || "";
  if (!key) return Response.json({ error: "key required" }, { status: 400 });
  return proxyGenRank(context, `/categories/${encodeURIComponent(key)}/rankings?language=ko&limit=50&offset=0`);
}
