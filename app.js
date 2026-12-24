"use strict";
/* 달빛 선물검수소 — GPT 최종 통합 기획서 반영 (2026-12-24)
   핵심: AI 추천 후보 + 사용자 직접 후보 양방향 검수.
   점수: 취향30·목적25·예산20·중복15·공간10. 정보 없는 항목은
   0점이 아니라 "미확인"으로 분리해 평가 가능 점수 기준으로 표시.
   절대 기준: 지어낸 데이터 0. 가격·크기 등 API에 없는 값은
   미확인으로 두고, 빈 응답·장애 시 가짜 후보를 보여주지 않는다.
   모든 외부 데이터·사용자 입력은 escapeHtml을 거쳐 렌더링한다. */

let lastRankings = null; // {category, candidates, measuredAt, fetchedAt}
let lastResult = null;

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

class ApiError extends Error {
  constructor(status, kind) { super(kind); this.status = status; this.kind = kind; }
}

function errorMessage(err) {
  if (err instanceof ApiError) {
    switch (err.kind) {
      case "not_configured":
        return "아직 GenRank 데이터 연결이 준비 중이에요. 잠시 뒤 다시 시도해 주세요.";
      case "rate_limited":
        return "조회 한도에 닿았어요. 1분쯤 뒤에 다시 시도해 주세요.";
      case "forbidden":
        return "이 주소에서는 조회를 허용하지 않았어요. 공식 배포 주소에서 다시 열어 주세요.";
      case "bad_request":
        return "검색어를 2자 이상으로 바꿔 다시 시도해 주세요.";
      case "empty_categories":
        return "해당 분야의 GenRank 카테고리를 찾지 못했어요. 분야 검색어를 바꿔 보세요.";
      case "empty_rankings":
        return "이 카테고리에는 아직 측정된 AI 추천 후보가 없어요. 다른 분야로 검색해 보세요.";
      case "upstream":
        return "GenRank 데이터 조회가 일시적으로 지연되고 있어요. 잠시 뒤 다시 시도해 주세요.";
    }
  }
  return "네트워크 연결을 확인하고 다시 시도해 주세요.";
}

async function fetchJson(path) {
  let res;
  try { res = await fetch(path); }
  catch { throw new ApiError(0, "network"); }
  if (!res.ok) {
    const kind = res.status === 503 ? "not_configured"
      : res.status === 429 ? "rate_limited"
      : res.status === 403 ? "forbidden"
      : res.status === 400 ? "bad_request" : "upstream";
    throw new ApiError(res.status, kind);
  }
  try { return await res.json(); }
  catch { throw new ApiError(res.status, "upstream"); }
}

function splitKeywords(value) {
  return value.split(/[,·\s]+/).map((s) => s.trim()).filter(Boolean);
}

function readConditions() {
  const giftDate = document.getElementById("giftDate").value;
  const dday = giftDate
    ? Math.ceil((new Date(giftDate + "T00:00:00") - new Date(new Date().toDateString())) / 86400000)
    : null;
  const myName = document.getElementById("myCandidate").value.trim();
  const myPriceRaw = document.getElementById("myPrice").value;
  return {
    recipient: document.getElementById("recipient").value.trim(),
    relation: document.getElementById("relation").value,
    budget: Number(document.getElementById("budget").value) || 0,
    purpose: document.getElementById("purpose").value.trim(),
    categoryQuery: document.getElementById("categoryQuery").value.trim(),
    myCandidate: myName
      ? { name: myName, price: myPriceRaw === "" ? null : Number(myPriceRaw) || null, source: "user" }
      : null,
    taste: splitKeywords(document.getElementById("taste").value),
    avoid: splitKeywords(document.getElementById("avoid").value),
    owned: splitKeywords(document.getElementById("owned").value),
    space: document.getElementById("space").value,
    giftDate, dday,
  };
}

function missingRequired(input) {
  const missing = [];
  if (!input.recipient) missing.push("받는 사람");
  if (!input.relation) missing.push("관계");
  if (!(input.budget > 0)) missing.push("예산");
  if (!input.purpose) missing.push("선물 목적");
  return missing;
}

function asArray(data, keys) {
  if (Array.isArray(data)) return data;
  for (const k of keys) if (Array.isArray(data?.[k])) return data[k];
  return [];
}

async function loadCategories(query) {
  const data = await fetchJson(`/api/categories?language=ko&q=${encodeURIComponent(query)}`);
  return asArray(data, ["categories"])
    .map((c) => ({
      key: c.key,
      name: c.name_ko ?? c.name_en ?? String(c.key ?? ""),
      matchScore: c.match?.score ?? 0,
      // 측정 데이터가 있는 카테고리를 우선한다. 이름만 잘 맞는 빈 카테고리
      // (예: "선물" 검색의 선물용 과자, brands 0)를 고르면 후보가 0개가 된다.
      hasData: (c.brands ?? 0) > 0 || (c.leaders?.length ?? 0) > 0 || (c.questions ?? 0) > 0,
    }))
    .filter((c) => c.key != null && c.name)
    .sort((a, b) => (b.hasData - a.hasData) || (b.matchScore - a.matchScore));
}

async function loadRankings(key) {
  const data = await fetchJson(`/api/rankings?language=ko&key=${encodeURIComponent(key)}`);
  // 공식 필드: rankings[] { id, slug, name, rank, score, previous_rank }
  // 가격·크기·배송은 API에 없으므로 지어내지 않고 null(미확인)로 둔다.
  const list = asArray(data, ["rankings"])
    .map((c) => ({
      rank: c.rank ?? null,
      previousRank: c.previous_rank ?? null,
      name: c.name ?? null,
      slug: c.slug ?? null,
      genrankScore: c.score ?? null,
      price: null, size: null, tags: [], source: "ai",
    }))
    .filter((c) => c.name)
    .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));
  return { candidates: list, measuredAt: data.week_start ?? null };
}

/* 나의 후보가 GenRank에서 언급되는지 확인한다.
   matrix(pin) 조회를 먼저 시도하고, 실패하면 순위 목록 대조로 대체한다.
   순위권에 없다는 사실이 "AI가 모른다"는 증거는 아니다. */
async function checkMyCandidateMention(categoryKey, candidates, myName) {
  const norm = (s) => String(s).toLowerCase().replace(/\s+/g, "");
  const inRankings = candidates.find(
    (c) => norm(c.name).includes(norm(myName)) || norm(myName).includes(norm(c.name)));
  if (inRankings) {
    return { state: "ranked", rank: inRankings.rank, matchedName: inRankings.name,
      note: `GenRank 순위 ${inRankings.rank}위에서 확인됐어요.` };
  }
  try {
    const data = await fetchJson(
      `/api/matrix?language=ko&key=${encodeURIComponent(categoryKey)}&pin=${encodeURIComponent(myName)}`);
    const rows = asArray(data, ["matrix", "brands", "entities", "rows"]);
    const hit = rows.find((r) => norm(r.name ?? r.brand ?? "").includes(norm(myName)));
    if (hit) {
      return { state: "mentioned", rank: hit.rank ?? null, matchedName: hit.name ?? hit.brand ?? myName,
        note: "GenRank 측정 응답에서 언급이 확인됐어요 (순위권 여부는 별도 확인 필요)." };
    }
    return { state: "not_found", rank: null, matchedName: null,
      note: "측정된 응답에서 언급이 확인되지 않았어요. 데이터에 없다는 것이 AI가 모른다는 증거는 아니에요." };
  } catch {
    return { state: "unranked", rank: null, matchedName: null,
      note: "순위권에서는 확인되지 않았어요. 순위권에 없다는 것이 AI가 모른다는 증거는 아니에요." };
  }
}

/* 검수 엔진: 항목별 {label, max, earned(null=미확인), note}.
   필수 탈락: 확인된 예산 초과, 기피 충돌, 보유 중복. */
function validateGift(candidate, input) {
  const name = candidate.name;
  const tags = candidate.tags || [];
  const inName = (kw) => name.includes(kw) || tags.some((t) => t.includes(kw));
  const parts = [];
  let hardFail = null;

  // 취향 30
  const avoidHit = input.avoid.find((a) => inName(a));
  if (avoidHit) {
    hardFail = `기피 요소(${avoidHit})와 충돌해요`;
    parts.push({ label: "취향", max: 30, earned: 0, note: hardFail });
  } else if (!input.taste.length) {
    parts.push({ label: "취향", max: 30, earned: null, note: "취향 키워드가 없어 미확인" });
  } else {
    const like = input.taste.filter((t) => inName(t));
    parts.push(like.length
      ? { label: "취향", max: 30, earned: 30, note: `취향과 닿아 있어요: ${like.join(", ")}` }
      : { label: "취향", max: 30, earned: 15, note: "취향 일치 근거는 확인되지 않았어요 (중립)" });
  }

  // 목적 25
  const purposeWords = splitKeywords(input.purpose).filter((w) => w.length >= 2);
  const purposeHit = purposeWords.filter((w) => inName(w));
  parts.push(purposeHit.length
    ? { label: "목적", max: 25, earned: 25, note: `목적과 연결돼요: ${purposeHit.join(", ")}` }
    : { label: "목적", max: 25, earned: 15, note: "목적 적합성은 이름만으로 확정할 수 없어 조건부예요" });

  // 예산 20
  if (candidate.price != null) {
    if (candidate.price > input.budget) {
      hardFail = hardFail || `확인된 가격 ${candidate.price.toLocaleString()}원이 예산을 넘어요`;
      parts.push({ label: "예산", max: 20, earned: 0, note: hardFail });
    } else {
      parts.push({ label: "예산", max: 20, earned: 20,
        note: `예산 안에 들어와요 (${candidate.price.toLocaleString()}원)` });
    }
  } else {
    parts.push({ label: "예산", max: 20, earned: null, note: "가격 정보 미확인 — 구매 전 확인 필요" });
  }

  // 중복 15
  const ownedHit = input.owned.find((o) => inName(o));
  if (ownedHit) {
    hardFail = hardFail || `이미 보유한 것(${ownedHit})과 겹쳐요`;
    parts.push({ label: "중복", max: 15, earned: 0, note: hardFail });
  } else {
    parts.push({ label: "중복", max: 15, earned: 15,
      note: input.owned.length ? "보유 목록과 겹치지 않아요" : "중복 정보 없음" });
  }

  // 공간 10
  if (input.space === "좁음" && !candidate.size) {
    parts.push({ label: "공간", max: 10, earned: null, note: "공간이 좁아 실제 크기 확인 필요" });
  } else if (input.space === "좁음" && candidate.size === "큼") {
    hardFail = hardFail || "보관 공간과 크기가 충돌해요";
    parts.push({ label: "공간", max: 10, earned: 0, note: hardFail });
  } else {
    parts.push({ label: "공간", max: 10, earned: 10, note: "공간 조건과 충돌 없음" });
  }

  const evaluable = parts.filter((p) => p.earned != null);
  const earnedSum = evaluable.reduce((s, p) => s + p.earned, 0);
  const maxSum = evaluable.reduce((s, p) => s + p.max, 0);
  const unconfirmed = parts.filter((p) => p.earned == null).map((p) => p.label);
  const ratio = maxSum ? earnedSum / maxSum : 0;

  let verdict;
  if (hardFail) verdict = { label: "탈락 — 조건과 충돌해요", cls: "fail" };
  else if (maxSum < 50) verdict = { label: "판단 유보 — 확인 가능한 정보가 부족해요", cls: "warn" };
  else if (ratio >= 0.8) verdict = { label: "추천 후보 — 이 사람에게 맞아요", cls: "pass" };
  else if (ratio >= 0.6) verdict = { label: "조건부 후보 — 미확인 항목을 확인해 보세요", cls: "warn" };
  else if (ratio >= 0.4) verdict = { label: "우선순위 낮음 — 한 번 더 생각해 보세요", cls: "warn" };
  else verdict = { label: "판단 유보 — 인기와 별개로 안 맞아요", cls: "fail" };

  return { ...candidate, parts, earnedSum, maxSum, unconfirmed, ratio, hardFail, verdict };
}

function buildGiftResult(data, input, mention) {
  const items = data.candidates.map((c) => validateGift(c, input))
    .sort((a, b) => (b.ratio - a.ratio) || ((a.rank ?? 999) - (b.rank ?? 999)));
  const mine = input.myCandidate
    ? { ...validateGift(input.myCandidate, input), mention }
    : null;
  return { category: data.category, items, mine, fetchedAt: data.fetchedAt,
    measuredAt: data.measuredAt, input };
}

function saveGiftResult(result) {
  try {
    localStorage.setItem("moon-gift-check:last", JSON.stringify({
      savedAt: new Date().toISOString(),
      category: result.category?.name ?? null,
      top: result.items[0]?.name ?? null,
      conditions: { categoryQuery: result.input.categoryQuery },
    }));
  } catch { /* 저장 실패는 검수 흐름을 막지 않는다 */ }
}

async function shareGiftResult(result) {
  const top = result?.items?.find((i) => !i.hardFail) || result?.items?.[0];
  if (!top) return;
  const canvas = document.createElement("canvas");
  canvas.width = 1080; canvas.height = 1350;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#101736"; ctx.fillRect(0, 0, 1080, 1350);
  ctx.fillStyle = "#f6d98b"; ctx.font = "bold 54px sans-serif";
  ctx.fillText("달빛 선물검수소", 80, 160);
  ctx.fillStyle = "#f4f1e6"; ctx.font = "bold 72px sans-serif";
  ctx.fillText("달빛 검수 리포트", 80, 300);
  ctx.font = "46px sans-serif";
  ctx.fillText(`검수 분야: ${result.category?.name ?? ""}`, 80, 460);
  ctx.fillText(`추천 후보: ${top.name}`, 80, 560);
  if (result.mine) ctx.fillText(`나의 후보: ${result.mine.name}`, 80, 650);
  ctx.font = "42px sans-serif"; ctx.fillStyle = "#c9cbe0";
  ctx.fillText("AI는 추천합니다. 달빛은 검수합니다.", 80, 800);
  ctx.font = "36px sans-serif";
  ctx.fillText("출처: GenRank.com", 80, 1220); // 민감 금액은 넣지 않는다
  const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
  const file = new File([blob], "moon-gift-check.png", { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: "달빛 선물검수소 검수 리포트" });
  } else {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
    URL.revokeObjectURL(a.href);
  }
}

function scoreText(item) {
  const base = `${item.earnedSum} / ${item.maxSum}점 (평가 가능한 항목 기준)`;
  return item.unconfirmed.length ? `${base} · 미확인: ${item.unconfirmed.join(", ")}` : base;
}

function partsList(item) {
  return `<ul class="reasons">${item.parts.map((p) =>
    `<li>${escapeHtml(p.label)} ${p.earned == null ? "미확인" : `${p.earned}/${p.max}`} — ${escapeHtml(p.note)}</li>`
  ).join("")}</ul>`;
}

function renderResults(result) {
  const box = document.getElementById("results");
  const top = result.items.find((i) => !i.hardFail);
  const excluded = result.items.filter((i) => i.hardFail);
  let html = `<p class="status">분야: ${escapeHtml(result.category.name)} · 조회 ${escapeHtml(result.fetchedAt)}` +
    `${result.measuredAt ? ` · 측정 주차 ${escapeHtml(result.measuredAt)}` : ""}` +
    ` · <a href="https://www.genrank.com/data" target="_blank" rel="noopener">GenRank 원본 데이터</a> · 출처: GenRank.com</p>`;

  if (top) {
    html += `<article class="result highlight"><h2>가장 적합한 AI 추천 후보</h2>` +
      `<p class="name">${escapeHtml(top.name)} <span class="rank">AI 추천 ${escapeHtml(top.rank ?? "-")}위</span></p>` +
      `<p class="verdict ${top.verdict.cls}">${escapeHtml(top.verdict.label)} · ${escapeHtml(scoreText(top))}</p>` +
      partsList(top) + `</article>`;
  }
  if (excluded.length) {
    html += `<article class="result"><h2>AI 추천 중 제외해야 할 후보</h2><ul class="reasons">` +
      excluded.map((c) => `<li>${escapeHtml(c.name)} (${escapeHtml(c.rank ?? "-")}위) — ${escapeHtml(c.hardFail)}</li>`).join("") +
      `</ul></article>`;
  }
  if (result.mine) {
    const m = result.mine;
    html += `<article class="result mine"><h2>나의 후보 검수 결과</h2>` +
      `<p class="name">${escapeHtml(m.name)}</p>` +
      `<p class="verdict ${m.verdict.cls}">${escapeHtml(m.verdict.label)} · ${escapeHtml(scoreText(m))}</p>` +
      (m.mention ? `<p class="mention">${escapeHtml(m.mention.note)}</p>` : "") +
      partsList(m) + `</article>`;
  }

  html += `<h2 class="step list-title">AI 추천 후보 전체 검수 (개인 적합성 순 · AI 순위와 별개)</h2>` +
    result.items.map((c) =>
      `<article class="result"><h2>${escapeHtml(c.name)} <span class="rank">AI 추천 ${escapeHtml(c.rank ?? "-")}위${c.previousRank == null ? " · 신규" : ` · 지난주 ${escapeHtml(c.previousRank)}위`}</span></h2>` +
      `<p class="verdict ${c.verdict.cls}">${escapeHtml(c.verdict.label)} · ${escapeHtml(scoreText(c))}</p>` +
      partsList(c) + `</article>`).join("");

  box.innerHTML = html;
  document.getElementById("share").disabled = !result.items.length;
}

async function runCheck(refetch) {
  const status = document.getElementById("status");
  const input = readConditions();
  const missing = missingRequired(input);
  if (missing.length) {
    status.textContent = `필수 입력이 비어 있어요: ${missing.join(", ")}`;
    return;
  }
  if (input.categoryQuery.length < 2) {
    status.textContent = "선물 분야 검색어를 2자 이상 입력해 주세요.";
    return;
  }
  try {
    if (refetch || !lastRankings || lastRankings.query !== input.categoryQuery) {
      status.textContent = "GenRank 실제 후보를 조회 중이에요…";
      const categories = await loadCategories(input.categoryQuery);
      if (!categories.length) throw new ApiError(200, "empty_categories");
      // 첫 카테고리에 측정 후보가 없으면 다음 카테고리로 넘어간다 (최대 5개).
      let category = null, candidates = [], measuredAt = null;
      for (const c of categories.slice(0, 5)) {
        const r = await loadRankings(c.key);
        if (r.candidates.length) { category = c; candidates = r.candidates; measuredAt = r.measuredAt; break; }
      }
      if (!candidates.length) throw new ApiError(200, "empty_rankings");
      lastRankings = { category, candidates, measuredAt,
        query: input.categoryQuery, fetchedAt: new Date().toLocaleString("ko-KR") };
    }
    const mention = input.myCandidate
      ? await checkMyCandidateMention(lastRankings.category.key, lastRankings.candidates, input.myCandidate.name)
      : null;
    lastResult = buildGiftResult(lastRankings, input, mention);
    renderResults(lastResult);
    saveGiftResult(lastResult);
    status.textContent = "양방향 검수가 끝났어요. 조건을 바꾸면 API 재호출 없이 판정이 바로 달라집니다.";
  } catch (err) {
    lastResult = null;
    document.getElementById("results").innerHTML = "";
    document.getElementById("share").disabled = true;
    status.textContent = errorMessage(err);
  }
}

let debounceTimer = null;
function scheduleRecheck() {
  if (!lastRankings) return;
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => runCheck(false), 300);
}

document.getElementById("check").addEventListener("click", () => runCheck(true));
document.getElementById("share").addEventListener("click", () => shareGiftResult(lastResult));
for (const id of ["recipient", "relation", "budget", "purpose", "myCandidate", "myPrice",
                  "taste", "avoid", "owned", "space", "giftDate"]) {
  document.getElementById(id).addEventListener("input", scheduleRecheck);
}
try {
  const saved = JSON.parse(localStorage.getItem("moon-gift-check:last") || "null");
  if (saved?.conditions?.categoryQuery) {
    document.getElementById("categoryQuery").value = saved.conditions.categoryQuery;
  }
} catch { /* 무시 */ }
