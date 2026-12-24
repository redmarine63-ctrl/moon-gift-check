"use strict";
/* 점수 엔진 테스트: node tests/engine.test.js */
const assert = require("node:assert");
const { validateGift, buildGiftResult } = require("../app.js");

const baseInput = {
  recipient: "아버지", relation: "부모님", budget: 50000, purpose: "등산 생신",
  categoryQuery: "등산", myCandidate: null,
  taste: ["등산"], avoid: ["향수"], owned: ["텀블러"], space: "보통",
};
const part = (r, label) => r.parts.find((p) => p.label === label);
let passed = 0;
function check(name, fn) { fn(); passed++; console.log("PASS", name); }

// 1. 가격 없음 → 예산 미확인
check("가격 없음 → 예산 미확인", () => {
  const r = validateGift({ name: "등산 배낭", price: null, size: "작음", tags: [] }, baseInput);
  assert.strictEqual(part(r, "예산").earned, null);
  assert.strictEqual(part(r, "예산").basis, "미확인");
});
// 2. 크기 없음 → 공간 미확인
check("크기 없음 → 공간 미확인", () => {
  const r = validateGift({ name: "등산 배낭", price: 30000, size: null, tags: [] }, baseInput);
  assert.strictEqual(part(r, "공간").earned, null);
});
// 3. 보유 미입력 → 중복 미확인
check("보유 미입력 → 중복 미확인", () => {
  const r = validateGift({ name: "등산 배낭", price: 30000, size: "작음", tags: [] },
    { ...baseInput, owned: [] });
  assert.strictEqual(part(r, "중복").earned, null);
});
// 4. 취향 미입력 → 취향 미확인
check("취향 미입력 → 취향 미확인", () => {
  const r = validateGift({ name: "등산 배낭", price: 30000, size: "작음", tags: [] },
    { ...baseInput, taste: [] });
  assert.strictEqual(part(r, "취향").earned, null);
});
// 4b. 취향 입력했지만 이름 무일치 → 기본 점수 없이 미확인
check("취향 무일치 → 미확인(기본 점수 없음)", () => {
  const r = validateGift({ name: "코베아", price: 30000, size: "작음", tags: [] }, baseInput);
  assert.strictEqual(part(r, "취향").earned, null);
  assert.strictEqual(part(r, "목적").earned, null);
});
// 5. 전부 입력+일치 → 5항목 평가
check("전부 입력+일치 → 5항목 평가·통과", () => {
  const r = validateGift({ name: "등산 배낭", price: 30000, size: "작음", tags: [] }, baseInput);
  assert.strictEqual(r.parts.filter((p) => p.earned != null).length, 5);
  assert.strictEqual(r.maxSum, 100);
  assert.strictEqual(r.verdict.stamp, "통과");
  assert.strictEqual(part(r, "취향").basis, "추론");
  assert.strictEqual(part(r, "예산").basis, "확인");
});
// 6. 예산 초과 → 탈락
check("예산 초과 → 탈락", () => {
  const r = validateGift({ name: "경량 등산용 GPS 기기", price: 89000, size: null, tags: [] }, baseInput);
  assert.strictEqual(r.verdict.stamp, "탈락");
  assert.ok(r.hardFail.includes("예산"));
});
// 7. 기피 충돌 → 탈락
check("기피 충돌 → 탈락", () => {
  const r = validateGift({ name: "향수 세트", price: 30000, size: "작음", tags: [] }, baseInput);
  assert.strictEqual(r.verdict.stamp, "탈락");
});
// 7b. 보유 중복 → 탈락
check("보유 중복 → 탈락", () => {
  const r = validateGift({ name: "텀블러", price: 20000, size: "작음", tags: [] }, baseInput);
  assert.strictEqual(r.verdict.stamp, "탈락");
});
// 8. 평가 가능 배점 <50 → 판단 유보 (분모 함정 방지)
check("평가 가능 배점<50 → 판단 유보", () => {
  // 예산 20 + 중복 15 = 35만 평가 가능, 나머지는 미확인
  const r = validateGift({ name: "코베아", price: 30000, size: null, tags: [] }, baseInput);
  assert.strictEqual(r.maxSum, 35);
  assert.strictEqual(r.verdict.stamp, "부분 검수");
  assert.ok(!r.verdict.label.includes("조건부 적합"));
});
// 9. 순위 역전·통계 상호 배타
check("순위 역전·통계", () => {
  const data = {
    category: { key: "products-sports-camping", name: "캠핑 및 등산 장비" },
    candidates: [
      { name: "코베아", rank: 1, previousRank: 1, slug: "코베아", price: null, size: null, tags: [], source: "ai" },
      { name: "등산 배낭", rank: 5, previousRank: null, slug: null, price: 30000, size: "작음", tags: [], source: "ai" },
      { name: "향수 세트", rank: 3, previousRank: 2, slug: null, price: 30000, size: "작음", tags: [], source: "ai" },
    ],
    measuredAt: "2026-12-20", fetchedAt: "test",
  };
  const res = buildGiftResult(data, baseInput, null);
  assert.strictEqual(res.aiTop.name, "코베아");
  assert.strictEqual(res.personalTop.name, "등산 배낭");
  assert.strictEqual(res.stats.total, 3);
  assert.strictEqual(res.stats.pass + res.stats.partial + res.stats.needCheck + res.stats.fail, 3);
  assert.strictEqual(res.stats.fail, 1);
});

// --- P0 보완 추가 테스트 (4단계 판정·퀵필·아빠 프리셋) ---
// 10. 평가 가능 45점(코베아형) → 부분 검수, 조건부 적합 아님
check("평가 가능 45점 → 부분 검수", () => {
  // 취향30(추론) + 중복15(확인) = 45, 목적·예산·공간 미확인
  const r = validateGift({ name: "코베아", price: null, size: null, tags: ["캠핑 및 등산 장비"] },
    { ...baseInput, purpose: "생신" });
  assert.strictEqual(r.maxSum, 45);
  assert.strictEqual(r.unconfirmedMax, 55);
  assert.strictEqual(r.verdict.stamp, "부분 검수");
  assert.ok(!r.verdict.label.includes("조건부 적합"));
  assert.ok(r.nextActions.some((a) => a.includes("50,000원 이하")));
});
// 11. 평가 가능 <30 → 확인 필요
check("평가 가능 <30 → 확인 필요", () => {
  const r = validateGift({ name: "코베아", price: null, size: null, tags: [] },
    { ...baseInput, taste: [], owned: [], purpose: "생신" });
  assert.ok(r.maxSum < 30);
  assert.strictEqual(r.verdict.stamp, "확인 필요");
});
// 12. 가격 퀵필 전후: 가격 항목만 재평가, 다른 미확인 유지, 사용자 입력값 표기
check("가격 퀵필 전후 판정 변화", () => {
  const input = { ...baseInput, purpose: "생신" };
  const cand = { name: "코베아", price: null, size: null, tags: ["캠핑 및 등산 장비"] };
  const before = validateGift(cand, input);
  assert.strictEqual(part(before, "예산").earned, null);
  const after = validateGift({ ...cand, price: 42000, priceSource: "user" }, input);
  assert.strictEqual(part(after, "예산").earned, 20);
  assert.ok(part(after, "예산").note.includes("사용자 입력 가격"));
  assert.strictEqual(part(after, "공간").earned, null); // 다른 미확인 유지
  assert.strictEqual(after.maxSum, 65);
  const over = validateGift({ ...cand, price: 89000, priceSource: "user" }, input);
  assert.strictEqual(over.verdict.stamp, "탈락");
});
// 13. 아빠 프리셋 10개(스냅샷) + GPS 탈락 유지
check("아빠 프리셋 10개 결과·GPS 탈락", () => {
  const snap = require("../snapshot-2026-12-20.json");
  const input = { recipient: "아버지", relation: "부모님", budget: 50000, purpose: "생신",
    categoryQuery: "등산", taste: ["등산"], avoid: ["향수"], owned: ["텀블러"], space: "보통",
    myCandidate: { name: "경량 등산용 GPS 기기", price: 89000, priceSource: "user", source: "user" } };
  const data = { category: { key: snap.category.key, name: snap.category.name_ko },
    candidates: snap.rankings.map((r) => ({ name: r.name, rank: r.rank,
      previousRank: r.previous_rank, slug: r.slug, price: null, size: null,
      tags: [snap.category.name_ko], source: "ai" })),
    measuredAt: snap.week_start, fetchedAt: "test" };
  const res = buildGiftResult(data, input, null);
  assert.strictEqual(res.items.length, 10);
  assert.strictEqual(res.stats.total, 10);
  assert.strictEqual(res.stats.pass + res.stats.partial + res.stats.needCheck + res.stats.fail, 10);
  assert.strictEqual(res.personalTop.name, "코베아");
  assert.strictEqual(res.personalTop.maxSum, 45);
  assert.strictEqual(res.personalTop.verdict.stamp, "부분 검수");
  assert.strictEqual(res.mine.verdict.stamp, "탈락");
  assert.ok(res.items.every((i) => i.verdict.stamp !== "통과")); // 가격 없어 통과 없음
});
console.log(`추가 테스트 포함 전부 통과: ${passed}개`);
