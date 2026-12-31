# 기술 환경 — 연금 관리 플랫폼

## 기술 스택

| 레이어 | 기술 | 비고 |
|--------|------|------|
| 프레임워크 | Next.js 16 (App Router) | `node_modules/next/dist/docs/` 참고 필수 |
| 언어 | TypeScript | |
| 스타일 | Tailwind CSS | |
| 인증 | NextAuth v5.0.0-beta.31 | Credentials Provider, JWT 세션 |
| DB 클라이언트 | `pg` Pool 싱글턴 | Server Actions (`"use server"`) |
| 시뮬 DB | Supabase PostgreSQL | 세션 풀러 연결 |
| 번들러 | Turbopack (기본) / `--webpack` 플래그로 전환 가능 | Turbopack 첫 요청 404 이슈 시 webpack 사용 |

> **주의**: 이 프로젝트의 Next.js는 기존 버전과 breaking changes가 있다.
> 코드 작성 전 반드시 `node_modules/next/dist/docs/`의 관련 가이드를 확인할 것.

---

## 파일 구조 (주요)

```
pensions/
├── app/
│   ├── layout.tsx                        루트 레이아웃
│   ├── page.tsx                          홈 (리다이렉트)
│   ├── login/page.tsx                    로그인 화면
│   ├── register/page.tsx                 회원가입 화면
│   ├── actions/
│   │   ├── auth.ts                       로그인·로그아웃 Server Actions
│   │   ├── menus.ts                      getMyMenus() — 역할별 메뉴를 DB 에서 조회
│   │   ├── profile.ts                    개인 정보 조회 (PROFILE_* 환경 변수) — 연금 메뉴 공통
│   │   └── visitor.ts                    방문자 기록 Server Action
│   ├── api/
│   │   ├── auth/[...nextauth]/route.ts   NextAuth 라우트 핸들러
│   │   ├── cron/
│   │   │   └── stock-sync/route.ts       Vercel Cron 주가 수집 엔드포인트 (CRON_SECRET 인증)
│   │   └── stock/
│   │       ├── price/route.ts            네이버 실시간 가격 프록시 (현재 미사용)
│   │       ├── daily/route.ts            네이버 candle API 프록시 (현재 미사용)
│   │       └── search/route.ts           네이버 자동완성 프록시 (현재 미사용)
│   ├── assets/
│   │   ├── page.tsx                      /assets/stock 리다이렉트
│   │   └── stock/
│   │       ├── page.tsx                  주식 투자 (포트폴리오·차트·거래내역)
│   │       └── actions.ts               주식 CRUD + 네이버 주가 수집 Server Actions
│   │   ├── life/image/route.ts           건강·보험·자동차·자료실 본문 이미지 업로드·보기 (비공개)
│   │   ├── life/upload/route.ts          건강·보험·자동차·자료실 첨부파일 업로드 (Supabase Storage, 비공개)
│   │   └── shopping/
│   │       ├── upload/route.ts            첨부파일 업로드 (Supabase Storage)
│   │       └── content-image/route.ts     본문 인라인 이미지 업로드
│   ├── pension/
│   │   ├── page.tsx                      /pension/my 리다이렉트
│   │   ├── my/
│   │   │   ├── page.tsx                  나의 연금 현황 — 세 연금 합산 대시보드
│   │   │   └── actions.ts               getPensionOverview() — 국민·퇴직·개인 합산
│   │   ├── nat/
│   │   │   ├── page.tsx                  국민연금
│   │   │   └── actions.ts               국민연금 스냅샷 CRUD
│   │   ├── ret/page.tsx                  퇴직연금
│   │   └── per/
│   │       ├── page.tsx                  개인연금 (수령액 시뮬레이션 + 표별 도움말)
│   │       └── actions.ts               개인연금 설정·현황·시뮬레이션 Server Actions
│   ├── invest/
│   │   ├── page.tsx                      /invest/etf 리다이렉트
│   │   ├── etf/                          글로벌 ETF — page/holdings/recommend/analysis + actions.ts
│   │   ├── usa/                          미국 경제 지표 — page/indicator/treasury/fx + actions.ts
│   │   └── jangam2/
│   │       ├── page.tsx                  장암2구역 투자 현황 (읽기 전용)
│   │       └── actions.ts               MD 데이터 + 주식 계좌 평가액 조회
│   ├── life/
│   │   ├── page.tsx                      /life/cost 리다이렉트
│   │   ├── cost/
│   │   │   ├── page.tsx                  생활비 관리
│   │   │   └── actions.ts               생활비·카드 마스터 Server Actions
│   │   ├── power/
│   │   │   ├── page.tsx                  전기요금 관리 (청구·일별 사용량·요금표)
│   │   │   └── actions.ts               전기요금 Server Actions
│   │   ├── RecordBoard.tsx               건강·보험·자동차·자료실 공용 화면
│   │   ├── record-actions.ts            건강·보험·자동차·자료실 공용 Server Actions
│   │   ├── health/page.tsx               건강 기록
│   │   ├── insurance/page.tsx            보험 기록
│   │   ├── car/page.tsx                  자동차 기록
│   │   └── archive/page.tsx              자료실
│   ├── shopping/
│   │   ├── page.tsx                      쇼핑 관리 (구매·참고자료·첨부파일)
│   │   └── actions.ts                   쇼핑 CRUD + Signed URL 발급
│   ├── magic/page.tsx                    복리의 마법
│   └── sim/
│       ├── page.tsx                      연금저축펀드 시뮬레이션
│       ├── Kodex200Panel.tsx             KODEX 200 주가 사이드 패널
│       └── actions.ts                   시뮬레이션 CRUD + IP 기록 + 시세 조회
├── components/
│   ├── AppLayout.tsx                     공통 사이드바 레이아웃
│   ├── HelpModal.tsx                     공용 도움말 모달 (파란 ! 아이콘 + 탭) — H/Box/ColTable 프리미티브 포함
│   ├── ListSearch.tsx                    목록 검색창 (쇼핑·생활 기록)
│   ├── DateRangeBar.tsx                  목록 기간 선택 — 빠른 선택 + 시작·종료일 (쇼핑·생활 기록)
│   ├── FileAttach.tsx                    첨부파일 목록·드롭존 (생활 기록·투자 이력)
│   ├── RichEditor.tsx                    쇼핑·투자 이력·생활 기록 본문 리치 에디터 (TipTap)
│   ├── rich-editor-indent.ts             에디터 들여쓰기 확장 (`data-indent` 로 저장, 모양은 globals.css)
│   └── Providers.tsx                    세션 Provider
├── lib/
│   ├── auth-db.ts                        인증 DB + 스키마 마이그레이션 (v001~v037, v027·v028 철회)
│   ├── pension-db.ts                    Supabase DB Pool 싱글턴 (전 화면 공용)
│   ├── guard.ts                          접근 통제 — requireUser / requireAdmin / guardApi
│   ├── settings.ts                       환경 변수로 관리하는 개인 설정 (PROFILE_* / PENSION_PER_* / PENSION_RET_* / HEALTH_* / INSURANCE_CATEGORIES / CAR_NAME)
│   ├── profile.ts                        정년일 계산 등 개인 정보 헬퍼 (calcRetireDate / ageOn / ageInYm / ymAtAge / toIsoDate)
│   ├── pension-per-calc.ts               개인연금 월 단위 복리 시뮬레이션 (적립·거치·수령)
│   ├── pension-ret-calc.ts               퇴직연금 계산 (퇴직소득세·시점별 퇴직금·재투자 평가액·중도인출 시나리오)
│   ├── pension-nat-calc.ts               국민연금 조기수령 시나리오 (감액·적립식 재투자)
│   ├── etf-collector.ts                  ETF Python 수집기 기동·상태 관리
│   ├── usa-collector.ts                  미국 지표·환율 수집기 기동·상태 관리
│   ├── life-record.ts                    건강·보험·자동차·자료실 공용 정의 (테이블·표시명·타입)
│   ├── attach.ts                         첨부파일 크기 제한·타입
│   ├── supabase-storage.ts               Supabase Storage 업로드·Signed URL·삭제
│   ├── card-crypto.ts                    카드 민감정보 AES-256-GCM 암/복호화
│   ├── power-calc.ts                     전기요금 계산 (계절 안분 일할계산·누진·복지할인)
│   ├── jangam2.ts                        data/jangam2.md 파서 (서버 전용, 의존성 없음)
│   ├── search.ts                         목록 검색 도움 함수 — htmlToText / searchTerms / matchesSearch / ymdOrNull
│   └── fmt.ts                            공유 숫자 유틸 — fmt / cc / fmtKRW / fmtShares
├── auth.ts                               NextAuth v5 설정
├── middleware.ts                         라우트 보호 미들웨어
├── instrumentation.ts                    수집 스케줄 등록 (Vercel에서는 비활성)
├── collector/                            Python 수집기 (etf / usa)
├── scripts/
│   ├── sync-stock-prices.mjs             독립 실행 주가 수집 스크립트 (Node.js)
│   ├── run-sql.mjs                       SQL 파일 실행
│   └── check-tables.mjs                  테이블 점검
├── data/
│   └── jangam2.md                        장암2구역 투자 현황 데이터 (git 커밋 — 화면이 요청마다 읽음)
├── vercel.json                           Vercel Cron 스케줄 + 보안 헤더(CSP)
└── config/.env                           환경 변수 (git 제외 — next.config.ts 가 로드)
```

> 환경 변수 파일은 `config/.env` 다. [next.config.ts](../next.config.ts) 가 `dotenv` 로 읽어
> `process.env` 에 주입하며 **서버 기동 시 한 번만** 로드한다 — 값을 바꾸면 dev 서버를 재시작해야 한다.

### `data/` — 화면이 읽는 데이터 파일

`config/.env` 와 달리 **git 에 커밋한다**. 테이블을 만들 만큼 자주 바뀌지 않고 이력도 필요 없지만,
표·목록 형태라 환경 변수로 담기 어려운 데이터를 여기에 마크다운으로 둔다.

- 현재: `data/jangam2.md` (장암2구역 투자 현황) — 파서는 [lib/jangam2.ts](../lib/jangam2.ts)
- 요청마다 `fs.readFileSync` 로 읽는다 → **MD 수정 후 새로고침이면 반영**된다 (서버 재시작 불필요)
- ⚠️ `data/` 는 `app/` 밖이라 Next.js 파일 트레이싱이 자동으로 잡지 못한다.
  새 데이터 파일을 쓰는 라우트를 추가하면 [next.config.ts](../next.config.ts) 의
  `outputFileTracingIncludes` 에 그 라우트를 반드시 등록한다.
  빠뜨리면 **로컬은 정상인데 Vercel 배포본에서만** `ENOENT` 로 빈 화면이 된다.

```ts
// next.config.ts
outputFileTracingIncludes: {
  "/invest/jangam2": ["./data/**/*.md"],
}
```

---

## 공용 도움말 (`components/HelpModal.tsx`)

화면·카드 옆의 `!` 아이콘을 눌러 여는 설명 모달. 개인연금·퇴직연금이 함께 쓴다.

```tsx
import HelpModal, { H, Box, ColTable } from "@/components/HelpModal"

<HelpModal
  variant="page"            // "page" 24px(페이지 제목) | "section" 16px(카드·표 제목, 기본)
  title="퇴직연금 계산 안내"
  lead="이 화면의 숫자가 어떤 전제로 계산되는지"
  tabs={[{ key: "basis", label: "계산 전제", body: <Box><H>…</H></Box> }]}
/>
```

- **아이콘은 파란 `!` 원 하나로 통일**한다. 크기만 위치에 따라 다르다
- `tabs` 가 1개면 탭 버튼 줄을 그리지 않는다
- 본문 프리미티브
  - `H` — 박스 안 소제목
  - `Box` — 배경 박스 (`gray` / `amber` / `blue` / `emerald` / `red`)
  - `ColTable` — 컬럼명 ↔ 뜻을 1:1로 보여주는 표. `[["컬럼", <>설명</>], …]`
- 모달은 `createPortal` 로 `document.body` 에 그린다 — `<p>` 안에 놓아도 안전하다

---

## 인증

### 구조

- NextAuth v5 — **Google OAuth + Credentials** 두 Provider
- JWT 세션 (`strategy: "jwt"`, `maxAge` 30일): 사용자명(name), 역할(role), 로그인 시각이 JWT에 담긴다
- **메뉴는 JWT 에 담지 않는다.** `AppLayout` 이 마운트 시
  [app/actions/menus.ts](../app/actions/menus.ts) `getMyMenus()` 로 DB 에서 읽는다
- DB 기반 사용자·메뉴 관리 (`lib/auth-db.ts`) — 로그인 시 `ensureMigrations()` 가 실행돼
  스키마 마이그레이션이 적용된다

### 역할(role)

| role | 접근 범위 |
|------|-----------|
| `admin` | 전체 메뉴 |
| `normal` | **연금투자 시뮬레이션(`/sim`)·복리의 마법(`/magic`) 만** |

Google 계정만 있으면 누구나 `/register` 에서 즉시 `normal` 로 가입된다(승인 절차 없음).
그래서 `normal` 은 개인 데이터가 없는 두 화면으로만 제한한다.

### 접근 통제는 3중이다

메뉴를 숨기는 것만으로는 막히지 않는다. **서버 액션은 POST 엔드포인트라 화면 없이도 호출되고,
API 라우트는 미들웨어 matcher(`/((?!api|...))`)에서 아예 제외**돼 있다.
그래서 데이터에 닿는 지점마다 다시 확인한다.

| 계층 | 위치 | 내용 |
|------|------|------|
| 1. 화면 경로 | [middleware.ts](../middleware.ts) | 미인증 → `/login`. admin 이 아니면 `NORMAL_ALLOWED`(`/sim`,`/magic`) 밖은 `/sim` 으로 리다이렉트 |
| 2. 서버 액션 | [lib/guard.ts](../lib/guard.ts) | 모든 액션 첫 줄에 `requireUser()` 또는 `requireAdmin()` |
| 3. API 라우트 | [lib/guard.ts](../lib/guard.ts) | `guardApi()` → 401/403 응답 |
| 4. 메뉴 노출 | `app_role_menus` | 네비게이션에 보일 메뉴 (v026에서 normal 은 2개) |

> 메뉴를 숨길 때는 `app_menus` 행을 지우지 말고 **`app_role_menus` 에서 권한만 회수**한다.
> 나중에 되살릴 때 행을 다시 만들 필요가 없다 — `자산(assets)` 이 그렇게 숨겨져 있다 (v030).
> 화면 경로 자체는 `middleware.ts` 가 막는 게 아니라 서버 액션 가드가 막는다는 점에 주의.

### 메뉴는 세션이 아니라 DB 에서 읽는다

예전에는 로그인 시점의 메뉴 목록을 JWT 에 복사해 두고 `session.user.menus` 로 꺼내 썼다.
그래서 **메뉴 구조를 바꿔도 기존 세션에는 반영되지 않았다** — 세션 쿠키가 30일이라
모바일처럼 로그아웃 없이 계속 쓰는 환경에서는 옛 메뉴가 오래 남았다.

지금은 `AppLayout` 이 마운트할 때마다 `getMyMenus()` 로 DB 를 읽는다.

- `app_menus` · `app_role_menus` 를 고치면 **새로고침만으로 반영**된다 (재로그인 불필요)
- JWT 에는 `name` / `role` / `loginAt` 만 남아 쿠키가 가벼워졌다
- 메뉴 로딩 중에는 네비게이션 자리에 스켈레톤을 보여준다 (`navLoading`)

#### ⚠️ `status !== "authenticated"` 로 메뉴를 비우면 안 된다

`useSession().update()` 는 내부적으로 `setLoading(true) → fetch → setLoading(false)` 라
**호출하는 동안 `status` 가 잠깐 `"loading"` 이 된다.** 활동 감지가 60초마다 `update()` 를
부르므로, 그 조건으로 메뉴를 비우면 **상단 메뉴가 1분마다 깜빡이며 사라진다.**

**메뉴 관련 파생값은 전부 `unauthenticated` 만 기준으로 삼는다.** 조건 하나라도
`=== "authenticated"` 로 남아 있으면 그 값이 "loading" 구간에 뒤집혀 깜빡인다.

```typescript
const loggedOut  = status === "unauthenticated"
const NAV        = loggedOut ? [] : buildNavTree(rawMenus)   // loading 때도 그대로 그린다
const navLoading = !loggedOut && rawMenus.length === 0 && menuAttempt < MENU_MAX_TRY
const navFailed  = !loggedOut && rawMenus.length === 0 && menuAttempt >= MENU_MAX_TRY
```

증상은 **한 번 깜빡임**으로 나타난다 — 다른 탭을 쓰다 돌아오거나, 한참 만에 페이지에
마우스를 올릴 때다. 둘 다 60초 스로틀이 풀린 상태에서 활동 감지가 `update()` 를 부르는
같은 경로다. `rawMenus` state 자체는 로그아웃해도 지우지 않으므로 재로그인하면 바로 뜬다.

#### 빈 메뉴는 재시도하고, 그래도 비면 화면에 드러낸다

`getMyMenus()` 는 세션에 `role` 이 없으면 `[]` 를 돌려준다. 예전에는 그걸 그대로 받아
빈 메뉴바를 내보냈고, effect 의존성이 `[status]` 뿐이라 **한 번 비면 새로고침 전까지
복구되지 않았다.**

| 상태 | 화면 |
|------|------|
| 조회 전 · 재시도 중 (`menuAttempt < 5`) | 스켈레톤 |
| 5회 재시도 후에도 빈 배열 (`navFailed`) | `메뉴를 불러오지 못했습니다 (역할: … · 계정: …)` + `다시 시도` 버튼 |
| 정상 | 메뉴 |

**조용히 빈 메뉴바를 내보내지 않는다.** 역할·계정·에러 메시지를 같이 띄워야
"로그아웃된 건가?" 대신 무엇이 없는지 바로 보인다. `다시 시도` 는 `menuAttempt` 를 0으로
되돌려 즉시 다시 조회한다.

로그아웃 상태에서는 `rawMenus` 를 지우지 않고 `NAV` 를 파생값으로 계산한다
(`status === "authenticated" ? buildNavTree(rawMenus) : []`) — 재로그인하면 바로 뜬다.

### 무활동 30분 만료는 서버가 검사한다

화면의 30분 카운트다운은 클라이언트 `setTimeout` 이라 탭을 닫거나 모바일에서
백그라운드로 보내면 동작하지 않는다. 그래서 토큰의 `loginAt` 을 **서버에서 매번 검사**한다.

```typescript
// auth.config.ts
export const SESSION_IDLE_MS = 30 * 60 * 1000

export function applyIdleExpiry(token, trigger) {
  if (trigger === "update") token.loginAt = new Date().toISOString()
  return isSessionExpired(token.loginAt) ? null : token   // null → 세션 끊김
}
```

- `jwt` 콜백이 `null` 을 돌려주면 세션이 무효가 되고 미들웨어가 `/login` 으로 보낸다
- **`auth.ts` 와 `auth.config.ts` 양쪽에 적용해야 한다.** `auth.ts` 가
  `...authConfig.callbacks` 를 펼친 뒤 `jwt` 를 다시 정의해 덮어쓰기 때문이다
  (미들웨어는 `auth.config.ts`, 서버 액션·페이지는 `auth.ts` 경로를 탄다)
- 활동이 있으면 `AppLayout` 이 60초 스로틀로 **`update({})`** 를 호출해 `loginAt` 을 갱신한다.
  **이 호출을 빼면 화면을 쓰고 있어도 로그인 30분 뒤에 끊긴다**
- 쿠키 자체의 `maxAge` 는 30일 그대로다 — 만료 판정은 `loginAt` 이 한다

> ⚠️ **`update()` 를 인자 없이 부르면 갱신되지 않는다.**
> `next-auth/react` 의 `update(data)` 는 `data` 가 `undefined` 면 body 없이 **GET** 을 보낸다.
> 서버는 POST 일 때만 `jwt` 콜백에 `trigger: "update"` 를 넘기므로(`@auth/core/lib/index.js`),
> GET 은 세션 조회일 뿐 `loginAt` 이 로그인 시각에 그대로 멈춘다. 그래서 반드시 `update({})` 처럼
> 값을 넘긴다 (`jwt` 콜백은 넘긴 값을 쓰지 않는다). 예전에 `update()` 로 불러 마우스를 움직여도
> 로그인 30분 뒤에 `/login?expired=1` 로 끊겼다.

**화면 카운트다운은 탭마다 세지 않고 `loginAt` 에서 계산한다.**

```
남은 초 = loginAt + 30분 − 현재 시각   (1초 간격으로 다시 계산, 0 이면 logout())
```

- 탭마다 `setTimeout` 으로 따로 세면, 옆 모니터에 띄워 둔 **안 쓰는 창의 타이머가 0이 되어**
  `logout()` 이 쿠키를 지우고 쓰고 있는 탭까지 함께 로그아웃된다
- 한 탭의 `update({})` 가 `loginAt` 을 바꾸면 next-auth 가 BroadcastChannel 로 다른 탭에 알리고,
  각 탭이 세션을 다시 읽어 **모든 탭의 카운트다운이 같은 값**이 된다
- 벽시계 기준이라 백그라운드 탭의 타이머가 느려져도 돌아오는 순간 남은 시간이 맞는다
- 5분 전 경고 팝업도 이 값으로 파생한다 (`sessionSeconds <= 5분`). `[연장]` 도 `update({})`

**만료되면 로그인 화면으로 보낸다.** 모바일에서 30분 넘게 백그라운드에 뒀다가 돌아오면
`refetchOnWindowFocus` 가 세션을 다시 읽고 서버가 이를 끊는다. 그냥 두면 메뉴만 사라진 채
비로그인 화면(10분 방문자 카운트다운)에 남아 무슨 일이 일어났는지 알 수 없다.
`AppLayout` 이 **로그인 상태였다가 끊긴 경우에만** `/login?expired=1` 로 보내고,
로그인 화면이 "30분 동안 사용이 없어 자동 로그아웃되었습니다" 를 띄운다.
처음부터 비로그인인 방문자는 그대로 방문자 화면을 본다.

액션별 가드:

| 모듈 | 가드 |
|------|------|
| `app/sim/actions.ts` | `requireUser` — normal 도 쓴다 |
| 그 외 전부 (life/cost·life/power·shopping·invest/etf·invest/usa·assets/stock·pension/nat) | `requireAdmin` |

`/api/cron/stock-sync` 만 세션 대신 `CRON_SECRET` 으로 검증한다 (Vercel Cron 이 호출).

### 라우트 보호

- `middleware.ts` (Next.js 16 미들웨어, named export) — 현재 파일명은 `middleware.ts` 다 (`proxy.ts` 아님)
- `/login`, `/register` 이외 모든 경로: 미인증 시 `/login` 리다이렉트

---

## 데이터베이스

**DB는 Supabase PostgreSQL 하나뿐이다.** 인증·연금·주식·ETF·생활비·쇼핑이 모두 같은 DB를 쓴다.

- 연결: [lib/pension-db.ts](../lib/pension-db.ts) 의 `getPensionPool()` — `pg` Pool 싱글턴,
  Supabase 세션 풀러(포트 5432). 화면별 전용 Pool은 두지 않는다
- 호출은 Server Actions (`"use server"`) 또는 API Route 안에서만
- 환경 변수: `PENSION_SIM_DB_*` (이름은 시뮬레이션 화면에서 처음 쓰던 흔적이고, 현재는 전 화면 공용)
- 스키마 관리 두 갈래
  - `lib/auth-db.ts` 의 `ensureAuthTables()` / `ensureMigrations()` — 로그인 시 실행되는 번호식 마이그레이션
  - `ensureTable()` (`app/sim/actions.ts`) — 런타임에 테이블/컬럼 자동 생성

#### `pension_sim_savings_fund` 테이블

```sql
CREATE TABLE IF NOT EXISTS pension_sim_savings_fund (
  id        SERIAL PRIMARY KEY,
  tab_id    VARCHAR(50)  NOT NULL,
  tab_label VARCHAR(50)  NOT NULL,
  title     VARCHAR(200),
  memo      TEXT,
  saved_by  VARCHAR(50),
  saved_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  inputs    JSONB        NOT NULL,
  results   JSONB        NOT NULL
);
```

#### `my_stock` 테이블 — 주식 투자 거래 원장

```sql
CREATE TABLE IF NOT EXISTS my_stock (
  id         SERIAL,
  stock_code VARCHAR(20)  NOT NULL,  -- 종목코드 (대문자)
  s_date     VARCHAR(8)   NOT NULL,  -- 거래일 YYYYMMDD
  cnt        INT          NOT NULL,  -- 1=매입, 2=매도
  stock_type INT          NOT NULL DEFAULT 1,  -- 1=주식, 2=ETF
  qty        NUMERIC      NOT NULL,
  s_amt      NUMERIC      NOT NULL,
  created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
```

#### `t_stock_amt` 테이블 — 종목별 일별 주가

```sql
CREATE TABLE IF NOT EXISTS t_stock_amt (
  e_date     DATE         NOT NULL,  -- 기준일 (PK)
  stock_code VARCHAR(20)  NOT NULL,  -- 종목코드 (PK)
  e_amt      NUMERIC,                -- 종가 (원)
  c_amt      NUMERIC,                -- 전일대비 금액 (원)
  e_rate     NUMERIC,                -- 등락률 (%)
  e_trade    NUMERIC,                -- 거래량
  finish_yn  VARCHAR(1),             -- 수집 완료 여부 ('Y')
  stock_type VARCHAR(10),            -- 종목 구분
  created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  PRIMARY KEY (e_date, stock_code)
);
```

> `my_stock` 테이블은 `ensureStockTables()` 로 런타임 자동 생성.
> `t_stock_amt` 는 실제 스키마 기준으로 사전 생성 필요 (e_date/stock_code PK, e_amt/c_amt/e_rate/e_trade 컬럼).
> `t_stock_list` 는 별도 마스터 데이터 (사전 적재 필요).

---

## 환경 변수 (`config/.env`)

| 변수 | 설명 | 비고 |
|------|------|------|
| `AUTH_SECRET` | JWT 서명 시크릿 | NextAuth v5 규격 (`NEXTAUTH_SECRET` 아님) |
| `AUTH_URL` | 앱 URL | `http://localhost:3000` |
| `GOOGLE_CLIENT_ID` | Google OAuth 클라이언트 ID | 구글 로그인 |
| `GOOGLE_CLIENT_SECRET` | Google OAuth 시크릿 | 구글 로그인 |
| `PENSION_SIM_DB_HOST` | Supabase 세션 풀러 호스트 | |
| `PENSION_SIM_DB_PORT` | Supabase 포트 | `5432` |
| `PENSION_SIM_DB_NAME` | Supabase DB명 | `postgres` |
| `PENSION_SIM_DB_USER` | Supabase 사용자 | `postgres.PROJECT_REF` |
| `PENSION_SIM_DB_PASSWORD` | Supabase 비밀번호 | 특수문자 포함 시 `"..."` |
| `CRON_SECRET` | Vercel Cron 엔드포인트 인증 시크릿 | `Authorization: Bearer {CRON_SECRET}` 헤더 또는 `?secret=` 파라미터로 검증 |
| `SUPABASE_URL` | Supabase 프로젝트 URL | `https://PROJECT_REF.supabase.co` (쇼핑 Storage) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase 서비스 롤 키 | 대시보드 > Settings > API (쇼핑 Storage 서버 사이드 업로드) |
| `CARD_ENC_KEY` | 카드 민감정보 암호화 키 (32바이트 base64) | `my_card`의 `card_no`·`cvc`·`limit_ym` AES-256-GCM 암/복호화. **분실 시 복호화 불가 — 반드시 백업** |
| `FRED_API_KEY` | FRED API 키 | Python 수집기(`collector/usa`) 전용 — Next.js 코드에서는 참조하지 않음 |
| `ACCUM_ACCOUNTS` | 주식모으기 대상 계좌 (쉼표 구분) | `/assets/stock` 적립 탭 |
| `ACCUM_STOCK_CODE` | 적립 종목코드 | `0094M0` |
| `ACCUM_DAILY_LIMIT` | 1일 매수 한도(원) | 기본 `50000`. 정수주 매수라 실제 집행액은 이보다 적다 |
| `ACCUM_BASE_DAY` | 분배금 기산일 (매월 N일) | 기본 `13` — `getMonthlyDividendByAccount` 의 13일 규칙과 같은 값 |
| `ACCUM_TRANSFER_DAY` / `ACCUM_TRANSFER_AMOUNT` | 연금저축 자동이체일·금액 | 휴일 무관 |
| `ACCUM_WARN_DAYS` / `ACCUM_ALERT_DAYS` | 예수금 경보 기준 (남은 거래일) | 기본 `10` / `5` |
| `VERCEL_TOKEN` | Vercel Management API 토큰 (영구) | **로컬 전용 — Vercel 에 등록 금지.** 아래 설명 참고 |
| `VERCEL_TEAM_ID` | `team_f8tRR4puj9iFs8pIwYvjkThk` | 팀 `skc-s-projects` |
| `VERCEL_PROJECT_ID` | `prj_k7mmrMEatm7bigteG8tr06vtwMS1` | 프로젝트 `pensions` |
| `PROFILE_BIRTH_DATE` | 생년월일 `YYYY-MM-DD` | 연금 메뉴 공용 개인 정보 |
| `PROFILE_JOIN_DATE` | 입사일 `YYYY-MM-DD` | 퇴직연금 근속 계산 |
| `PROFILE_RETIRE_AGE` | 정년 나이 | 기본 `60` |
| `PROFILE_RETIRE_RULE` | 정년일 계산 규정 | `birthday` \| `month_end`(기본) \| `year_end` |
| `PENSION_PER_PAYOUT_AGE` | 개인연금 수령 개시 나이 | 기본 `63` |
| `PENSION_PER_MONTHLY_AMOUNT` | 개인연금 월 적립액 (원) | 기본 `500000` |
| `PENSION_PER_ACCOUNT_NO` | 개인연금 재원 계좌번호 | 기본 `201-04-931585` |
| `PENSION_PER_STOCK_CODE` | 개인연금 재원 종목코드 | 기본 `498400` |
| `PENSION_RET_MONTHLY_WAGE` | 급여명세서 지급액 계 (원/월) | 기본 `7140000` · 기본급+연장근로+식대+자가운전+통신비+간식비 |
| `PENSION_RET_ANNUAL_BONUS` | 연 상여금 (원) | 기본 `9000000` · 평균임금에 `÷12` 로 산입 |
| `PENSION_RET_ANNUAL_RAISE` | 연봉 인상 (원/년) | 기본 `2400000` |
| `PENSION_RET_RAISE_MONTH` | 인상이 반영되는 달 `1`~`12` | 기본 `5` · 범위를 벗어나면 에러 |
| `PENSION_RET_WAGE_BASE_YM` | 명세서 연월 `YYYY-MM` | 기본 `2026-08` · 인상분 기산점 |
| `PENSION_RET_WITHDRAW_DATE` | 중도인출 참고 시나리오 기준일 `YYYY-MM-DD` | **비우면 `/pension/my` 참고 카드가 사라진다** · 기본값 없음 |
| `PENSION_NAT_EARLY_YEARS` | 국민연금 조기수령 연수 `1`~`5` | **비우면 `/pension/my` 참고 카드가 사라진다** · 1년당 6% 평생 감액 |
| `PENSION_NAT_INVEST_UNTIL_AGE` | 조기수령분 ETF 적립 종료 나이 | 기본 `65` · 이 나이부터 연금을 생활비로 |
| `HEALTH_MEMBERS` | 건강 기록 대상자 이름 (쉼표 구분) | 기본값 없음 · 비우면 화면에 설정 안내 · **공개 저장소라 이름을 코드·문서에 적지 않는다** |
| `HEALTH_DEFAULT_MEMBER` / `HEALTH_DEFAULT_CARD` | 건강 새 기록의 대상자·결제수단(카드명 일부) 기본값 | 비우면 선택 안 된 상태로 시작 |
| `INSURANCE_CATEGORIES` | 보험 구분 (쉼표 구분) | 기본값 없음 · 비우면 화면에 설정 안내 · 가족 이름이 들어 있어 위와 같이 코드에 적지 않는다 |
| `CAR_NAME` | 자동차 새 기록의 차량 기본값 | 비우면 빈칸 |

### 개인 설정을 DB 가 아니라 환경 변수로 두는 이유

`PROFILE_*` / `PENSION_PER_*` 은 원래 `my_profile`·`my_pension_per_config` 테이블이었다(v027·v028).
값이 바뀌는 일이 거의 없고 사용자도 한 명뿐이라, 테이블·마이그레이션·수정 UI 를 유지하는 것보다
환경 변수 한 줄이 낫다고 보고 철회했다.

- 읽기: [lib/settings.ts](../lib/settings.ts) — `profileFromEnv()` / `perSettingsFromEnv()`
  (서버 전용. 값이 없으면 위 표의 기본값을 쓴다)
- 노출: [app/actions/profile.ts](../app/actions/profile.ts) `getProfile()`,
  [app/pension/per/actions.ts](../app/pension/per/actions.ts) `getPerConfig()` — 둘 다 `requireAdmin()` 보호
- 수정 액션은 없다. 화면의 `적립 계획 확인` 팝업은 현재 값과 변수명만 보여주는 읽기 전용이다

> **주의**: 특수문자(`#` 등) 포함 패스워드는 반드시 `"..."` 로 감싸야 dotenv 정상 파싱.
>
> 값을 추가·수정하면 **dev 서버를 재시작**해야 반영된다 (`next.config.ts` 가 기동 시 1회만 로드).
> 서버가 뜬 뒤 추가한 키는 `process.env` 에 없어, 예컨대 카드 상세의 `[보기]` 가
> "서버에 CARD_ENC_KEY 가 없습니다" 로 실패한다.

### `CARD_ENC_KEY` 생성

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

- 구현: [lib/card-crypto.ts](../lib/card-crypto.ts) — `encryptField()` / `decryptField()` / `isEncrypted()`
- 저장 형식: `enc:v1:<iv_b64>:<tag_b64>:<cipher_b64>`
- 키를 교체하면 기존 암호문을 복호화할 수 없다. 교체 시 구 키로 복호화 → 신 키로 재암호화하는 마이그레이션이 필요하다.
- 상세: [life/cost/cost_task.md](life/cost/cost_task.md) 민감정보 암호화 절

---

## Vercel 배포

### Cron Job 설정 (`vercel.json`)

```json
{
  "crons": [
    {
      "path": "/api/cron/stock-sync",
      "schedule": "30 9 * * *"
    }
  ]
}
```

### 보안 헤더 / CSP (`vercel.json`)

`vercel.json` 의 `headers` 는 **Vercel 배포에서만 적용되고 `next dev` 에는 적용되지 않는다.**
그래서 CSP에 막히는 리소스는 로컬에서 멀쩡하고 배포에서만 깨진다 — 외부 호스트를 새로 쓰기 시작하면
반드시 여기 화이트리스트에 추가해야 한다.

| 지시어 | 허용 대상 | 이유 |
|--------|----------|------|
| `img-src` | `'self' data: blob:` | 인라인·로컬 이미지 |
| | `https://lh3.googleusercontent.com` | 구글 로그인 프로필 사진 |
| | `https://*.supabase.co` | 쇼핑 첨부파일(서명 URL)·본문 인라인 이미지 |
| `connect-src` | `'self' https://accounts.google.com` | 구글 인증 |
| `script-src` | `'self' 'unsafe-inline' 'unsafe-eval'` | Next.js 런타임 |

> 증상 구분: 이미지가 **깨져 보이면** CSP `img-src` 차단일 가능성이 높고(브라우저 콘솔에
> `Refused to load the image ... violates Content Security Policy` 출력),
> **목록 자체가 안 나오면** `SUPABASE_URL`·`SUPABASE_SERVICE_ROLE_KEY` 누락으로
> 서명 URL 생성이 실패한 것이다.

### Cron 실행 주기

- `30 9 * * *` = UTC 09:30 = **KST 18:30** (매일 장 마감 15:30 뒤)
- Vercel이 자동으로 `Authorization: Bearer {CRON_SECRET}` 헤더를 주입하여 호출
- 환경 변수 `CRON_SECRET` 을 Vercel 프로젝트 설정에 등록 필요
- Hobby 플랜: 하루 1회 Cron 가능 / Pro 이상: 무제한

### Vercel Management API 토큰 (`VERCEL_TOKEN`)

환경 변수 등록·재배포·배포 로그 조회 같은 Vercel 작업을 CLI 없이 API 로 하려고 둔다.
`config/.env` 에만 두고 **Vercel 환경 변수에는 넣지 않는다** — Vercel 계정을 조작하는
자격 증명이라 배포된 앱 안에 들어가면 앱이 뚫렸을 때 계정 전체가 함께 넘어간다.

```bash
set -a && . <(grep -E "^VERCEL_(TOKEN|TEAM_ID|PROJECT_ID)=" config/.env) && set +a

# 프로젝트·환경 변수 조회
curl -s -H "Authorization: Bearer $VERCEL_TOKEN" \
  "https://api.vercel.com/v9/projects/$VERCEL_PROJECT_ID?teamId=$VERCEL_TEAM_ID"

# 환경 변수 등록 (upsert)
curl -s -X POST -H "Authorization: Bearer $VERCEL_TOKEN" -H "Content-Type: application/json" \
  "https://api.vercel.com/v10/projects/$VERCEL_PROJECT_ID/env?teamId=$VERCEL_TEAM_ID&upsert=true" \
  -d '{"key":"KEY","value":"VALUE","type":"encrypted","target":["production","preview","development"]}'

# 프로덕션 배포 목록 / 재배포 (환경 변수는 재배포해야 반영된다)
curl -s -H "Authorization: Bearer $VERCEL_TOKEN" \
  "https://api.vercel.com/v6/deployments?projectId=$VERCEL_PROJECT_ID&teamId=$VERCEL_TEAM_ID&target=production&limit=3"
curl -s -X POST -H "Authorization: Bearer $VERCEL_TOKEN" -H "Content-Type: application/json" \
  "https://api.vercel.com/v13/deployments?teamId=$VERCEL_TEAM_ID&forceNew=1" \
  -d '{"name":"pensions","target":"production","deploymentId":"dpl_..."}'
```

> 만료 없는 토큰이라 계정 전체 권한이 계속 열려 있다. 유출이 의심되면
> [vercel.com/account/tokens](https://vercel.com/account/tokens) 에서 Revoke 하고 새로 만든다.

### 배포 시 환경 변수 등록 목록

Vercel 프로젝트 Settings > Environment Variables 에 아래 변수 등록:

| 변수 | 비고 |
|------|------|
| `AUTH_SECRET` / `AUTH_URL` | NextAuth v5 |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | 구글 로그인 |
| `PENSION_SIM_DB_*` | Supabase DB 연결 |
| `CRON_SECRET` | Cron 인증 시크릿 |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | 쇼핑·생활 기록·투자 이력 첨부파일 Storage |
| `CARD_ENC_KEY` | 카드 민감정보 암호화 키 — 로컬 `config/.env`와 **동일한 값**을 등록해야 기존 데이터 복호화 가능 |
| `PROFILE_*` | 생년월일·입사일·정년. 누락 시 `lib/settings.ts` 기본값으로 동작하므로 **틀린 값이 조용히 표시된다** |
| `PENSION_PER_*` | 개인연금 수령 나이·월 적립액·재원 계좌/종목. 위와 같음 |
| `PENSION_RET_*` | 퇴직금 산정 기준(급여명세서 지급액·연 상여금·인상액·인상월·명세서 연월) + 중도인출 시나리오 기준일. 위와 같음 |
| `PENSION_NAT_*` | 국민연금 조기수령 참고 시나리오. 누락되면 카드가 표시되지 않는다 |
| `HEALTH_*` / `INSURANCE_CATEGORIES` / `CAR_NAME` | 생활 기록의 구분 목록·기본값. 목록이 누락되면 화면에 설정 안내가 나온다 |

---

## 알려진 이슈 및 주의사항

| 이슈 | 원인 | 해결책 |
|------|------|--------|
| `/api/auth/session` 첫 요청 404 | Turbopack lazy compilation | `--webpack` 플래그 사용 (`npm run dev` 에 이미 적용) |
| 패스워드 파싱 오류 | `#` 등 특수문자 | `config/.env` 에서 `"..."` 감싸기 |
| 새 환경 변수가 적용되지 않음 | `next.config.ts` 가 기동 시 1회만 dotenv 로드 | dev 서버 재시작 |
| 배포에서만 이미지·리소스가 깨짐 | `vercel.json` CSP는 배포에만 적용 | `img-src` 등 화이트리스트에 호스트 추가 |
| 수집기 수동 실행이 Vercel에서 동작하지 않음 | Python 프로세스 spawn 불가 (서버리스) | 로컬/상시 구동 환경에서 실행 (`instrumentation.ts` 도 Vercel에서 스케줄 비활성) |
| **Vercel Cron 이 조용히 아무것도 안 함** | `CRON_SECRET` 미등록. Vercel 은 이 변수가 **있을 때만** `Authorization: Bearer` 헤더를 주입해서, 없으면 cron 이 호출은 되지만 401 로 떨어진다 | Vercel 환경 변수에 `CRON_SECRET` 등록. 진단은 `/api/cron/stock-sync?secret=아무값` 을 열어 `reason` 확인 |

### 런타임 DDL 은 프로세스당 1회만

`CREATE TABLE IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS` 를 서버 액션마다 돌리면
아무것도 안 바꾸는데도 **왕복 비용이 그대로 든다.** Supabase 왕복이 약 135ms 라
DDL 몇 개만 묶여도 초 단위가 된다.

| 함수 | 쿼리 | 1회 비용 |
|------|------|---------|
| `ensureStockTables` (주식) | 9 | **2,055ms** |
| `ensureTable` (`/sim`) | 5 | **1,607ms** |
| `ensureSnapshotTable` (`/pension/nat`) | 2 | 270ms |
| 단순 `SELECT 1` | 1 | 132ms |

`CREATE TABLE IF NOT EXISTS` 는 no-op 이어도 단순 조회보다 비싸다 (락을 잡는다).

**규칙**
- **조회 액션에서는 부르지 않는다** — 읽기에 DDL 이 필요 없다. 테이블은 쓰기 경로가 만든다
- 쓰기 액션에서는 모듈 수준 Promise 로 한 번만 돌린다

```typescript
let ready: Promise<void> | null = null
function ensureX(db) {
  ready ??= _ensureX(db).catch(e => { ready = null; throw e })   // 실패하면 재시도
  return ready
}
```

> 선례: 주식 투자 화면이 `getHoldings`·`getTransactions`·`getDailyPrices` 에서 저마다
> 호출해 진입에만 **6.2초**를 썼다. 조회 쿼리 자체는 다섯 개 병렬로 138ms 였다.
> `lib/auth-db.ts` 는 처음부터 이 패턴을 쓰고 있었다.

**느리다고 느껴지면 쿼리가 아니라 왕복 횟수를 먼저 센다.** 전 메뉴 주요 조회를 재보니
45만행 테이블(`etf_holdings`) 까지 포함해 전부 132~145ms 로 균일했다 — 전부 왕복 1회 값이다.

### Vercel Cron 이 도는지 확인하는 법

에러도 로그도 안 남아 멈춘 걸 알아채기 어렵다. 두 가지로 본다.

1. **엔드포인트 직접 호출** — `https{HOST}/api/cron/stock-sync?secret=틀린값`
   - `{"reason":"CRON_SECRET 환경 변수가 없습니다..."}` → 변수 미등록 (cron 전부 401)
   - `{"reason":"시크릿이 일치하지 않습니다."}` → 변수는 있음 (cron 은 정상일 것)
2. **적재 시각 분포** — 스케줄 시각(분까지)에 묶음이 있는지 본다

   ```sql
   SELECT TO_CHAR(created_at,'YYYY-MM-DD HH24:MI') t_utc, COUNT(*)
   FROM t_stock_amt GROUP BY 1 ORDER BY 1 DESC;
   ```

   스케줄 분(`30`)에 걸린 묶음이 없고 시각이 제각각이면 **화면 버튼으로만 모이고 있다는 뜻**이다.

> 선례: 2026-10 에 이 방법으로 확인했더니 `CRON_SECRET` 이 Vercel·`config/.env` 양쪽에 없어
> 주가 자동 수집이 **한 번도 성공한 적이 없었다**. 적재 시각이 전부 밤 10시~새벽 1시로
> 흩어져 있던 게 단서였다 (스케줄은 06:35 UTC).
