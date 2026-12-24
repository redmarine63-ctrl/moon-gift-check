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
  assert.strictEqual(r.verdict.stamp, "보류");
  assert.ok(r.verdict.label.includes("판단 유보"));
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
  assert.strictEqual(res.stats.pass + res.stats.hold + res.stats.fail, 3);
  assert.strictEqual(res.stats.fail, 1);
});
console.log(`\n전부 통과: ${passed}개`);
