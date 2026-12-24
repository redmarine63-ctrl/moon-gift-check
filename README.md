# 달빛 선물검수소 (moon-gift-check)

AI는 추천합니다. 달빛은 검수합니다.

GenRank.com의 실제 AI 추천 데이터를 활용해, AI가 추천한 선물 후보와
사용자가 직접 생각한 후보를 같은 기준으로 양방향 검수하는 웹 서비스입니다.
AI 추천 순위를 다시 보여주는 서비스가 아니라, AI 추천이 실제 사람의
삶에서도 유효한지 검증합니다.

- 배포 주소: https://moon-gift-check.pages.dev
- 데이터 출처: GenRank.com (화면과 결과에 측정 주차와 원본 링크 표기)

## 어떻게 동작하나

1. 받는 사람·관계·예산·선물 목적(필수 4개)과 선택 조건(나의 후보,
   취향, 기피 요소, 이미 보유한 물건, 보관 공간)을 입력합니다.
2. GenRank 카테고리·순위 데이터에서 실제 AI 추천 후보를 가져옵니다.
3. 취향 30 · 목적 25 · 예산 20 · 중복 15 · 공간 10 기준으로
   개인 적합성을 계산합니다.
4. AI 순위와 개인 판정 순위를 같은 카테고리·측정 주차 안에서 비교하고,
   검수 통계(통과·보류·탈락)를 함께 보여줍니다.

## 판정 원칙

- 없는 정보는 지어내지 않습니다. 가격·크기처럼 API에 없는 값은
  "미확인"으로 분리하고, 근거 없는 기본 점수를 주지 않습니다.
- 각 항목에 근거 수준을 표시합니다: 확인(가격·보유 목록 대조 등),
  추론(이름·카테고리 키워드 일치), 미확인(정보 없음).
- 평가 가능한 배점 합이 50 미만이면 "판단 유보"(보류)로 둡니다.
  예산 하나만 확인돼도 만점이 되는 분모 함정을 막기 위해서입니다.
- 확인된 예산 초과·기피 요소 충돌·보유 중복은 탈락입니다.
- 판정 도장: 통과(추천) · 보류(조건부·판단 유보) · 탈락(조건 충돌).
- 나의 후보가 GenRank 순위권에 없다는 사실을 "AI가 모른다"고
  단정하지 않습니다.
- GenRank 점수와 순위는 같은 카테고리·측정 주차 안에서만 비교합니다.
- 빈 응답·장애 시 가짜 후보를 보여주지 않고 안내 문구만 표시합니다.

## 쓴 GenRank API 경로

서버(Cloudflare Pages Functions)가 프록시하며, API 키는 환경변수
`GENRANK_API_KEY`(Secret)에만 둡니다. 저장소와 화면에 키를 드러내지
않습니다.

| 화면 경로 | GenRank API | 용도 |
|---|---|---|
| `GET /api/categories?q=...` | `GET /api/v2/categories?language=ko&q={2~100자}` | 선물 분야 카테고리 검색 |
| `GET /api/rankings?key=...` | `GET /api/v2/categories/{key}/rankings?language=ko` | 카테고리 AI 추천 순위 |
| `GET /api/matrix?key=...&pin=...` | `GET /api/v2/categories/{key}/matrix?language=ko&pin=...` | 나의 후보 언급 여부 확인 |

공통 가드(Origin 허용목록, IP 분당 제한, 429 전달)는
`functions/api/_genrank.js`에 있습니다.

주차별 측정 스냅샷은 `snapshot-2026-12-20.json`처럼 파일로 남깁니다
(캠핑 및 등산 장비 카테고리 상위 10개, 측정 주 2026-12-20).

## 실행 방법

정적 파일(index.html, app.js, style.css)과 Pages Functions로 구성된
Cloudflare Pages 프로젝트입니다.

- 로컬에서 화면만 보려면 정적 서버로 `index.html`을 열면 됩니다.
  단, `/api/*` 프록시가 없으면 데이터 조회는 동작하지 않습니다.
- 배포 환경에서는 Cloudflare Pages에 프로젝트를 만들고 환경변수
  `GENRANK_API_KEY`를 Secret으로 등록한 뒤 배포합니다.
- 점수 엔진 테스트: `node tests/engine.test.js`
  (가격 없음→미확인, 크기 없음→미확인, 보유 미입력→미확인,
  취향 미입력→미확인, 전부 입력→5항목 평가, 예산 초과→탈락,
  기피 충돌→탈락, 평가 가능 배점 50 미만→판단 유보 등)

## 파일 구성

- `index.html` — 첫 화면(질문형 제목, 실데이터 판정 예시, 원터치 체험)
- `app.js` — 검수 엔진(`validateGift`), 순위 역전·통계, 렌더링
- `style.css` — 스타일
- `functions/api/` — GenRank API 프록시
- `tests/engine.test.js` — 점수 엔진 테스트
- `og-image.png`, `robots.txt`, `sitemap.xml` — 공유·검색 노출
- `snapshot-2026-12-20.json` — 이번 주 측정 스냅샷

## 보안

모든 외부 데이터와 사용자 입력은 escapeHtml을 거쳐 렌더링합니다.
공유 리포트 이미지에는 예산 같은 민감 금액을 넣지 않습니다.
