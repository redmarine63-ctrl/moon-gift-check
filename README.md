# 달빛 선물검수소 (moon-gift-check) — GenRank 개발 트랙 MVP

착수: 2026-12-22 (쿠키 최종 설계 + 제미나이 교차 검수 8.5/10, 보드 88번)
목표: 12/28 1차 제출, 마감 2027-01-11

## 설계 원문 대조 완료 (2026-12-22, 쿠키 드라이브 업로드본)
원문 `genrank-2027-gpt-plan.md`와 대조해 MVP를 원문 규격으로 정렬했다.
- 핵심 함수 6개를 원문 이름 그대로 구현: `loadCategories`,
  `loadRankings`, `validateGift`, `buildGiftResult`,
  `saveGiftResult`(LocalStorage), `shareGiftResult`(Canvas 검수
  완료증 + Web Share, 민감 금액 비공개).
- API 흐름 (공식 API v2 확정, 쿠키 2026-12-22): Base
  `https://www.genrank.com/api/v2`, Auth `Authorization: Bearer
  ${GENRANK_API_KEY}` (키는 grk_ 시작, Cloudflare 환경변수 전용).
  `GET /categories?language=ko&q={2~100자}&limit=1000&offset=0` →
  `GET /categories/{key}/rankings?language=ko&limit=50&offset=0`.
  응답 필드 그대로 사용: categories[] {key,name_ko,match.score},
  rankings[] {name,rank,score,previous_rank}, week_start.
  score는 같은 카테고리·주차 안에서만 비교, previous_rank null=신규.
  프록시는 `functions/api/categories.js`·`rankings.js`로 분리하고
  공통 가드(Origin 허용목록 + IP 분당 10회, 429 Retry-After 전달)는
  `_genrank.js`. 키는 환경변수 `GENRANK_API_KEY` 전용.
- UX 3단계(봉투 선택 → 검수 → 검수표/완료증), 조건 변경 시 API
  재호출 없이 판정 즉시 재계산(쿼터 보호), 선물 예정일 D-day 계산,
  사용 목적 포함 현실 조건 검수, 화면·완료증에 `출처: GenRank.com`.
- **데모/하드코딩 후보 전면 제거 완료** (쿠키 2026-12-22 회신 기준:
  12/28 1차 제출·최종 배포본 데모 제거 필수, 지어낸 데이터 0).
  빈 응답·장애 시 가짜 샘플 없이 "해당 분야 응답 없음/일시 지연"만
  표시한다. 가격 등 API에 없는 값은 지어내지 않고 "구매 전 확인
  필요"로 표시한다.

## 남은 것
1. API 키 발급·Cloudflare Pages 배포 경로 — 대표님 일어나시면 쿠키와
   함께 정한다 (키는 환경변수 `GENRANK_API_KEY`에만, 슬랙/GitHub 비노출).
2. 실제 후보로 판정 변화 검증 → 영상 트랙 화면 녹화 소스.

## 2026-12-24 GPT 최종 통합 기획서 반영
- 양방향 검수: AI 추천 후보 + 사용자 직접 후보(가격 입력 가능)를
  같은 기준으로 검수. 나의 후보는 matrix(pin) 조회로 GenRank 언급
  여부를 확인하고, 실패 시 순위 목록 대조로 대체한다. 순위권에
  없다는 사실을 "AI가 모른다"로 단정하지 않는다.
- 필수 입력 4개: 받는 사람·관계·예산·선물 목적. 취향·기피·보유·
  공간·예정일은 선택 입력.
- 점수 엔진: 취향30·목적25·예산20·중복15·공간10. 정보 없는 항목은
  0점이 아니라 미확인으로 분리해 "74/80점 (평가 가능한 항목 기준)"
  형태로 표시. 필수 탈락: 확인된 예산 초과·기피 충돌·보유 중복.
  판정: 추천/조건부/우선순위 낮음/탈락/판단 유보.
- 결과 화면: 가장 적합한 후보, 제외 후보, 나의 후보 결과, 전체
  검수 목록(개인 적합성 순, AI 순위와 별개 표기), GenRank 원본
  데이터 링크, 측정 주차, 출처: GenRank.com.
- 보안: 모든 외부 데이터·사용자 입력 escapeHtml 처리(XSS 방지),
  입력 디바운스 300ms, 에러 분기(503 미설정/429 한도/403/400/
  빈 카테고리/빈 순위/네트워크)별 안내 문구.
- API 키는 Cloudflare Pages Secret GENRANK_API_KEY 전용
  (대표님 직접 등록). 키 없이는 503 안내만 표시, 가짜 데이터 없음.
