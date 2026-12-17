# 주식 투자 — 기술 사양

## DB 스키마

### `my_stock` — 매입/매도 거래 원장

```sql
CREATE TABLE IF NOT EXISTS my_stock (
  id         SERIAL,                          -- 자동 증가 PK (기존 테이블 ALTER로 추가)
  account_no VARCHAR(20),                     -- 계좌번호 (my_account FK)
  stock_code VARCHAR(20)  NOT NULL,           -- 종목코드 (대문자)
  s_date     VARCHAR(8)   NOT NULL,           -- 거래일 (YYYYMMDD 문자열)
  cnt        INT          NOT NULL,           -- 1=매입, 2=매도 (qty 부호에서 파생)
  stock_type INT          NOT NULL DEFAULT 1, -- 1=주식, 2=ETF
  fund_type  INT          NOT NULL DEFAULT 1, -- 1=현금, 2=분배금 (매입 행에만 의미)
  qty        NUMERIC      NOT NULL,           -- 수량 (주) — 양수=매입, 음수=매도
  s_amt      NUMERIC      NOT NULL,           -- 단가 (원)
  created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
ALTER TABLE my_stock ADD COLUMN IF NOT EXISTS id SERIAL;
ALTER TABLE my_stock ADD COLUMN IF NOT EXISTS fund_type INT NOT NULL DEFAULT 1;
```

- 잔고 계산: `SUM(qty)` — 매입(양수) 합산, 매도(음수) 차감
- 평균 매입가: `SUM(매입qty × s_amt) / SUM(매입qty)`
- 잔고 > 0인 종목만 포트폴리오 표시

#### `fund_type` — 투자한 돈의 출처

| 값 | 의미 |
|----|------|
| `1` | 현금 — 내 주머니에서 새로 넣은 돈 |
| `2` | 분배금 — 이 투자에서 받은 분배금을 재투자한 돈 |

매도 행(`qty < 0`)에는 의미가 없어 항상 기본값 `1` 로 둔다.
기존 데이터는 마이그레이션 시 전부 `1`(현금)로 채워진다 — 분배금 재투자였던 건은 화면에서 직접 고친다.

### `t_stock_amt` — 종목별 일별 주가

```sql
CREATE TABLE IF NOT EXISTS t_stock_amt (
  e_date     DATE         NOT NULL,    -- 기준일 (PK)
  stock_code VARCHAR(20)  NOT NULL,    -- 종목코드 (PK)
  e_amt      NUMERIC,                  -- 종가 (원)
  c_amt      NUMERIC,                  -- 전일대비 금액 (원)
  e_rate     NUMERIC,                  -- 등락률 (%)
  e_trade    NUMERIC,                  -- 거래량
  finish_yn  VARCHAR(1),               -- 수집 완료 여부 ('Y')
  stock_type VARCHAR(10),              -- 종목 구분
  created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  PRIMARY KEY (e_date, stock_code)
);
```

- `(e_date, stock_code)` PRIMARY KEY → UPSERT `ON CONFLICT (e_date, stock_code)`
- 최신 종가: `ORDER BY e_date DESC LIMIT 1`
- 전일 종가: `ORDER BY e_date DESC LIMIT 1 OFFSET 1`

### `my_account` — 계좌 마스터

| 컬럼 | 설명 |
|------|------|
| `account_no` | 계좌번호 (PK) |
| `account_nm` | 계좌명 |
| `account_type` | **`1`=은행, `2`=증권** |
| `sort` | 표시 순서 (타입 안에서) |

주식 투자 화면은 증권계좌(`2`)만 쓴다. 은행계좌는 `getAccounts(true)` 로만 나온다.

### `t_stock_list` — 종목 검색 마스터

| 컬럼 | 설명 |
|------|------|
| `stock_code` | 종목코드 |
| `stock_name` | 종목명 |
| `stock_short_name` | 종목 약칭 (있으면 우선 표시) |
| `market_type` | 시장 구분 (KOSPI/KOSDAQ 등) |
| `listed_shares` | 상장주식수 (정렬 기준) |
| `default_yn` | 빈 검색 시 인기 종목 여부 (`'Y'`) |

### `my_history` — 투자 이력

```sql
CREATE TABLE my_history (
  id         SERIAL PRIMARY KEY,
  category   TEXT        NOT NULL,   -- stock=주식, pension=연금
  t_date     DATE,                   -- 등록일자 (화면에서 고른다)
  title      TEXT        NOT NULL,
  contents   TEXT,                   -- RichEditor HTML
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

2026-10 에 `my_shopping`(`item_type='ref'`, `category='stock'`) 에서 분리했다.
`my_shopping` 은 쇼핑 참고 자료(`category='ref'`)만 남았고 `app/shopping/ref-groups.ts`
의 `stock` 구분도 뺐다.

- 정렬은 `t_date DESC NULLS LAST, id DESC`
- 구분값은 `app/assets/stock/history-categories.ts` 의 `HISTORY_CATEGORIES`.
  서버 액션이 `isHistoryCategory()` 로 검증한다
- 기존 4건의 `t_date` 는 `created_at` 을 KST 날짜로 환산해 채웠다

### `my_history_file` — 투자 이력 첨부파일 (v037)

| 컬럼 | 설명 |
|------|------|
| `history_id` | `my_history.id`, `ON DELETE CASCADE` |
| `file_nm` / `mime_type` / `file_size` | 원본 파일명·형식·크기 |
| `storage_path` | 비공개 버킷 `shopping` 의 `history/{history_id}/{uuid}.{ext}` |

- 업로드: `app/api/stock/history-file/route.ts` (POST `file`, `historyId`) — admin 전용, 파일당 4MB (`lib/attach.ts`)
- 조회는 1시간짜리 Signed URL
- 삭제는 Storage → DB 순. Storage 삭제가 실패하면 행을 남겨 다시 시도할 수 있게 한다
- 첨부 UI 는 `components/FileAttach.tsx` (생활 기록과 공용)
- 마이그레이션은 `lib/auth-db.ts` 로 로그인 시 실행된다

### `t_etf_dividend` — ETF 분배금 지급 이력

배당 수익률 팝업의 데이터 원천. 월 1건씩 쌓인다.

| 컬럼 | 타입 | 설명 |
|------|------|------|
| `stock_code` | VARCHAR(20) NOT NULL | 종목코드 (PK) |
| `ref_date` | DATE NOT NULL | 지급기준일 (PK) |
| `pay_date` | DATE | 실지급일 |
| `dist_rate` | NUMERIC(6,2) | 분배율(%) — 운용사 공시값을 그대로 입력 |
| `dist_amt` | NUMERIC(10,0) | 주당 분배금(원) |
| `tax_base_amt` | NUMERIC(10,0) | 주당 과세표준액(원) |
| `created_at` / `updated_at` | TIMESTAMPTZ | |

- PK `(stock_code, ref_date)` → 같은 기준일 중복 등록 불가
- 조회는 `getEtfDividendHistory` (`app/sim/actions.ts`), 계좌별 환산은 `getMonthlyDividendByAccount`

---

## 스키마 보장은 프로세스당 1회

`ensureStockTables()` 는 DDL 9개라 Supabase 왕복(약 135ms)이 겹쳐 **1회 2초**가 걸린다.
예전에는 `getHoldings`·`getTransactions`·`getDailyPrices` 가 저마다 호출해
**화면 진입에만 6초**를 썼다. 정작 데이터 조회는 다섯 개를 병렬로 돌려도 138ms 다.

| | 처리 |
|---|------|
| 읽기 (`getHoldings`·`getTransactions`·`getDailyPrices`) | **호출하지 않는다** — 조회에 DDL 이 필요 없다 |
| 쓰기 (`addTransaction`·`updateTransaction`·`fetchAndSaveNaverPrices`) | 호출하되 모듈 수준 Promise 로 **1회만** 실행 |

```typescript
let schemaReady: Promise<void> | null = null
function ensureStockTables(db) {
  schemaReady ??= _ensureStockTables(db).catch(e => { schemaReady = null; throw e })
  return schemaReady
}
```

실패하면 캐시를 비워 다음 호출에서 다시 시도한다. 서버리스는 콜드 스타트마다 한 번 돈다.

> 느리다고 느껴지면 쿼리 자체가 아니라 **왕복 횟수**를 먼저 센다.
> 이 DB 는 인덱스가 걸려 있어 실행 시간이 0.05ms 수준이고, 체감 지연은 거의 전부 왕복이다.

## 서버 액션 (`app/assets/stock/actions.ts`)

| 함수 | 설명 | 인증 |
|------|------|------|
| `getMarketIndices()` | KOSPI·KOSDAQ 지수 조회 (네이버 모바일 API) | 없음 |
| `getHoldings()` | 보유 종목 집계 (잔고·평균매입가·현재가·전일가) | 세션 필요 |
| `getTransactions(stockCode?)` | 거래 내역 조회 (전체 또는 종목별) | 세션 필요 |
| `addTransaction(data)` | 거래 내역 INSERT (`fund_type` 포함) + `my_account_info` 대응 행 자동 생성. 분배금 매입이면 비고에 `매입(분배금): {코드}` | 세션 필요 |
| `updateTransaction(data)` | 거래 내역 1건 UPDATE (`id` 로 찾음). `cnt` 는 `qty` 부호에서 다시 파생. **`my_account_info` 자동 생성 행은 건드리지 않는다** | 세션 필요 |
| `deleteTransaction(id)` | 거래 내역 DELETE. **`my_account_info` 자동 생성 행은 남는다** | 세션 필요 |
| `searchStockList(q)` | 종목 검색 (`t_stock_list`) | 세션 필요 |
| `getDailyPrices(stockCode)` | 일별 주가 조회 (`t_stock_amt`) | 세션 필요 |
| `fetchAndSaveNaverPrices(stockCode, stockType)` | 네이버 `sise_day.naver` 수집 → `t_stock_amt` 저장, 저장 건수 반환 | 세션 필요 |
| `getDefaultStockList()` | `t_stock_list`에서 `default_yn='Y'` 전체 목록 반환 | 없음 |
| `getAccounts(includeBank?)` | 계좌 목록 (`my_account`). **기본은 증권계좌만** (`account_type='2'`) — 매입/매도·적립·예수금이 전부 증권계좌 일이라 은행계좌가 섞이면 잘못 고르기 쉽다. 정렬은 `account_type, sort, account_no` | 세션 필요 |
| `getAccountInfo()` | 계좌 입출금 내역 (`my_account_info` + `my_account` JOIN) | 세션 필요 |
| `addAccountInfo(data)` | 계좌 입출금 내역 INSERT (`account_no`, `trade_date`, `in_out`, `amt`, `memo`) | 세션 필요 |
| `getMonthlyDividendByAccount(stockCode)` | 분배금 지급기준일별 계좌 보유수량·분배금·세금. 각 기준일의 **해당 월 13일까지 누적 순수량** 기준. 배당 팝업의 **지급 이력 테이블 전용** — 요약 카드는 현재 잔고를 쓴다 | 세션 필요 |
| `addEtfDividend(data)` | `t_etf_dividend` 1건 INSERT. 같은 `(stock_code, ref_date)` 가 이미 있으면 덮어쓰지 않고 예외. INSERT 후 `_syncDividendDeposits` 로 계좌 입금 행 생성 — 배당 팝업의 `[+ 분배금 추가]` 에서 호출 | 세션 필요 |
| `backfillDividendDeposits(stockCode)` | 등록된 분배금 전체에 대해 계좌 입금 행 재생성. `{ dividends, deposits }` 반환 — `[계좌 입금 내역 재생성]` 버튼 | 세션 필요 |
| `getAccumBaseDates(limit)` | 분배금 기산일 정리 — 지급기준일별 기산일·보유수량·스냅샷 유무. 기준일은 `t_etf_dividend` 전체 종목(`div_code` 로 구분), 수량은 적립 종목 | 세션 필요 |
| `getHistoryList(limit?)` | 투자 이력 목록 (`my_history`), `t_date` 내림차순 | 세션 필요 |
| `addHistory(data)` | 투자 이력 INSERT. `category` 를 `isHistoryCategory()` 로 검증 | 세션 필요 |
| `updateHistory(id, data)` | 투자 이력 UPDATE. 대상이 없으면 예외 | 세션 필요 |
| `deleteHistory(id)` | 첨부파일을 Storage 에서 지운 뒤 투자 이력 DELETE | 세션 필요 |
| `getHistoryFiles(historyId)` | 투자 이력 첨부파일 목록 (Signed URL 포함) | 세션 필요 |
| `deleteHistoryFile(fileId)` | 첨부파일 1건 삭제 (Storage + DB) | 세션 필요 |
| `getDividendStockCodes()` | 분배금 이력이 있는 종목코드 목록. 분배금 팝업 버튼 노출 조건 | 세션 필요 |
| `getAccumConfig()` | 적립 설정 조회. 안 읽힌 환경 변수를 `missing` 으로 돌려줘 화면에 드러낸다 | 세션 필요 |
| `previewAccumSnapshot(input)` | 적립 스냅샷 미리보기. **DB 를 바꾸지 않는다**. `input.stock_code` 를 주면 그 종목, 없으면 `ACCUM_STOCK_CODE` | 세션 필요 |
| `saveAccumSnapshot(input)` | 적립 스냅샷 저장 — 미리보기와 같은 계산을 다시 돌려 반영. 종목 지정 방식은 preview 와 동일 | 세션 필요 |
| `updateEtfDividend(data)` | `t_etf_dividend` 1건 UPDATE. `orig_ref_date` 로 행을 찾고 `ref_date`(PK 포함) 5개 값과 `updated_at` 을 갱신. 바꾼 `ref_date` 가 다른 행과 겹치면 예외, 대상 행이 없어도 예외. UPDATE 후 옛 키의 입금 행을 지우고 새 키로 다시 생성 — 지급 이력 행의 `[수정]` 에서 호출 | 세션 필요 |

### 분배금 입력 폼 (`app/assets/stock/DividendForm.tsx`)

추가·수정 인라인 폼과 엑셀 붙여넣기 파서(`parseDividendPaste`)는 이 컴포넌트에 있다.
주식 투자 팝업과 연금투자 시뮬레이션(`/sim`) 분배금 팝업이 함께 쓴다.

```typescript
DividendForm({
  stockCode: string,
  editRow: EtfDividendRow | null,   // null → 추가, 행 → 수정 (orig_ref_date = editRow.ref_date)
  onSaved: () => Promise<void> | void,  // 부모가 이력 재조회 후 폼을 닫는다
  onCancel: () => void,
})
```

- 초기값은 마운트 시 한 번만 읽는다 → 수정할 행을 바꿀 때 부모가 `key={editRow?.ref_date ?? "new"}` 로 다시 마운트
- 입력 상태·저장 중·오류·붙여넣기 안내는 컴포넌트 내부 state. 부모는 `showDivForm`·`divEditRow` 만 가진다

### 타입 정의

```typescript
type MarketIndex = {
  name:       string
  price:      number
  change:     number
  changeRate: number
}

type StockTransaction = {
  id: number
  account_no: string
  stock_code: string
  s_date: string    // YYYYMMDD
  cnt: number       // 1=매입, 2=매도
  stock_type: number
  fund_type: number // 1=현금, 2=분배금
  qty: number       // 양수=매입, 음수=매도
  s_amt: number
  created_at: string
}

type StockHolding = {
  account_no: string
  account_nm: string | null
  stock_code: string
  stock_name: string | null
  stock_type: number
  net_qty: number
  avg_buy_price: number
  total_buy_amount: number
  total_buy_amount_cash: number // 위 금액 중 현금 매입 몫 (잔고 비례)
  latest_price: number | null   // t_stock_amt.e_amt 최신 종가
  latest_date:  string | null   // t_stock_amt.e_date 최신 기준일 (YYYY-MM-DD)
  prev_price:   number | null   // t_stock_amt.e_amt 전일 종가
}

type DailyPrice = {
  s_date: string    // YYYY-MM-DD (t_stock_amt.e_date)
  amt: number       // t_stock_amt.e_amt 종가
}

type StockListItem = { code: string; name: string; market: string }
```

---

## 네이버 주가 수집 로직

### 대상 URL

```
https://m.stock.naver.com/api/stock/{종목코드}/price?pageSize=60&page={N}
```

- 응답: JSON 배열 (구 `sise_day.naver` 는 2026-09 부터 **HTTP 410 Gone**)
- 페이지당 **60영업일**. `pageSize` 가 100 이면 빈 응답이 온다 (`NAVER_PAGE_SIZE = 60`)

#### 응답 필드 → `t_stock_amt` 매핑

| JSON 필드 | 예시 | 저장 컬럼 | 비고 |
|-----------|------|-----------|------|
| `localTradedAt` | `"2026-09-21"` | `e_date` | 거래일. 이미 `YYYY-MM-DD` 라 변환 불필요 |
| `closePrice` | `"275,000"` | `e_amt` | 종가. 콤마 제거 |
| `compareToPreviousClosePrice` | `"14,000"` / `"-11,000"` | `c_amt` | 전일대비. **값에 부호 포함** |
| `accumulatedTradingVolume` | `33876593` | `e_trade` | 거래량 (숫자형) |
| `fluctuationsRatio` | `"5.36"` / `"-4.24"` | — | **쓰지 않음**. `e_rate` 는 직접 계산 |
| `compareToPreviousPrice.code` | `2`=상승 `3`=보합 `5`=하락 | — | 부호가 값에 있어 쓸 일이 없다 |

`e_rate` 는 기존 데이터와 기준을 맞추려 직접 계산한다.

```typescript
const prevClose = close - e_amt
const e_rate    = prevClose > 0 ? Math.round(e_amt / prevClose * 10000) / 100 : 0
```

삼성전자·`498400`·`069500` 180행 대조 결과 `fluctuationsRatio` 와 **차이 0건** —
전환 시점에 값이 튀지 않는다.

**대안으로 쓰지 않는 API** — `api.stock.naver.com/chart/domestic/item/{code}/day` 는
전일대비·등락률 필드가 없고 당일 거래량이 어긋난다.

### 수집 흐름 (`fetchAndSaveNaverPrices`)

1. 오늘 날짜(`todayStr`) `t_stock_amt` 레코드 삭제 (당일 재수집)
2. `MAX(e_date) - 90` 조회 → `refreshFrom` (최신 저장일보다 약 60영업일 앞)
3. `maxPage` = `refreshFrom` 있으면 `2`(120영업일), 없으면 `5`(300영업일)
4. 3페이지씩 병렬 요청(배치) → `refreshFrom` 이전 날짜가 나오면 수집 중단
5. 중복 날짜 제거 (Set 기반)
6. `t_stock_amt` 일괄 UPSERT (`UNNEST` 배열 1회, `ON CONFLICT (e_date, stock_code) DO UPDATE`)
7. INSERT 컬럼: `(e_date, stock_code, e_amt, c_amt, e_rate, e_trade, finish_yn)` (stock_type 제외)
8. 반환값 = 받아서 덮어쓴 행 수 (새 행만이 아니라 재수집 구간 전체)

**최근 60영업일을 매번 다시 덮어쓰는 이유** — 장중에 화면을 열면 그날 행이 미완성 종가·거래량으로 저장된다.
예전에는 "오늘 행만 지우고 최신 저장일 다음부터" 받아서, 그날 안에 다시 수집되지 않으면 장중 값이 영구히 남았다
(2026-06~12 기본 종목에서 914행 발견 → 2026-12-15 네이버 종가로 일괄 보정).
`/api/cron/stock-sync` 도 같은 방식이다.

`scripts/sync-stock-prices.mjs` 는 `--resync-days N` 구간을 덮도록
`maxPage = Math.max(2, Math.ceil(resyncDays / 60))` 로 넓힌다.

### JSON 파싱 (`_parseSiseDay`)

- 배열이 아니면 빈 배열 반환 (에러 응답 방어)
- `localTradedAt` 이 `YYYY-MM-DD` 정규식에 맞지 않으면 그 행 건너뜀
- 콤마 제거 후 숫자 변환은 `_num()` 헬퍼 하나로 처리
- 종가가 0/NaN 이면 그 행 건너뜀

### 요청 헤더

```
User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36
Referer: https://m.stock.naver.com/domestic/stock/{종목코드}/total
Accept: application/json
Accept-Language: ko-KR,ko;q=0.9
```

### 같은 로직이 복제된 3곳

수집 코드를 고칠 때 **세 파일을 함께** 고쳐야 한다.

| 파일 | 함수 |
|------|------|
| `app/assets/stock/actions.ts` | `_fetchSisePage` / `_parseSiseDay` |
| `app/api/cron/stock-sync/route.ts` | `fetchSisePage` |
| `scripts/sync-stock-prices.mjs` | `fetchSisePage` |

---

## API 라우트

### `GET /api/cron/stock-sync` — Vercel Cron 주가 수집 엔드포인트

- 인증: `Authorization: Bearer {CRON_SECRET}` 헤더 또는 `?secret={CRON_SECRET}` 쿼리 파라미터
- `t_stock_list` 에서 `default_yn='Y'` 종목 전체 조회 후 `syncStock()` 순차 실행
- 응답: `{ ok: true, synced: { [stockCode]: 저장건수|에러문자열 }, at: ISO타임스탬프 }`

### `GET /api/stock/price` — 네이버 실시간 가격 프록시 (현재 미사용)

- 쿼리: `?codes=005930,069500` (콤마 구분 종목코드)
- `m.stock.naver.com/api/stock/{code}/basic` 프록시
- 응답: `Record<string, { price, change, changeRate, name, volume }>`

### `GET /api/stock/daily` — 네이버 candle API 프록시 (현재 미사용)

- 쿼리: `?code=005930&count=500`
- `m.stock.naver.com/api/stock/{code}/candle/day?count={N}` 프록시
- 응답: `{ candles: NaverCandle[] }`

### `GET /api/stock/search` — 네이버 자동완성 프록시 (현재 미사용)

- 쿼리: `?q=삼성`
- `ac.finance.naver.com/ac` 자동완성 API 프록시
- 응답: `StockSearchItem[]` (code, name, market)

---

## Vercel Cron 스케줄 (`vercel.json`)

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

- `30 9 * * *` = UTC 09:30 = KST 18:30 (매일, 장 마감 15:30 뒤 충분히 띄움)
- Vercel이 `Authorization: Bearer {CRON_SECRET}` 헤더를 자동 주입

---

## 독립 실행 스크립트 (`scripts/sync-stock-prices.mjs`)

```bash
node scripts/sync-stock-prices.mjs
```

- 환경 변수: `PENSION_SIM_DB_HOST`, `PENSION_SIM_DB_PORT`, `PENSION_SIM_DB_NAME`, `PENSION_SIM_DB_USER`, `PENSION_SIM_DB_PASSWORD`
- `pg` Pool 직접 연결 (Next.js 외부 실행)
- 수집 로직은 cron 엔드포인트와 동일 (sise_day.naver 파싱 + UPSERT)

---

## DB 마이그레이션

### `v015_add_stock_menu` (`lib/auth-db.ts`)

```sql
INSERT INTO app_menus (id, label, href, parent_id, sort_order)
VALUES ('stock', '주식 투자', '/assets/stock', 'assets', 10)
ON CONFLICT (id) DO NOTHING;

INSERT INTO app_role_menus (role, menu_id)
VALUES ('admin', 'stock')
ON CONFLICT DO NOTHING;
```

- `app_menus` 에 `stock` 메뉴 추가 (`assets` 하위, sort_order 10)
- `admin` 역할에만 접근 권한 부여

---

## 컴포넌트 설명 (`app/assets/stock/page.tsx`)

- `"use client"` 클라이언트 컴포넌트
- Recharts: `LineChart`, `Line`, `XAxis`, `YAxis`, `CartesianGrid`, `Tooltip`, `ResponsiveContainer`, `ReferenceLine`
- `fmt(n, dec?)` / `cc(v)`: `lib/fmt.ts` 숫자 포맷·색상 유틸
- `AppLayout`: 공통 사이드바 레이아웃 (`components/AppLayout.tsx`)

### 주요 상태

| 상태 | 타입 | 설명 |
|------|------|------|
| `holdings` | `StockHolding[]` | 보유 종목 목록 |
| `listNames` | `Record<string, string>` | 보유하지 않은 종목의 이름. 마운트 시 `searchStockList(BASE_CHART_CODE)` 로 채워 `stockNameOf` 가 보유 종목 다음으로 참조 |
| `marketIndices` | `{ kospi, kosdaq }` | 코스피·코스닥 지수 |
| `dailyPrices` | `DailyPrice[]` | 기준 종목 일별 주가. 기준 종목은 상태가 아닌 상수 `BASE_CHART_CODE` (`069500`, KODEX 200 — `page.tsx`) 로 고정 |
| `compareCodes` | `string[]` | 주가 비교 대상 종목코드 (추가한 순서). 순서대로 `COMPARE_COLORS` 색을 받는다. 기준 종목은 들어가지 않는다 |
| `comparePrices` | `Record<string, DailyPrice[]>` | 비교 종목별 일별 주가 (`getDailyPrices` 재사용). 차트에는 기준 종목 날짜 기준으로 `amt_{코드}` / `ret_{코드}` 키로 붙인다 |
| `chartMode` | `"price" \| "return" \| "relative"` | 비교 차트 표시 방식. `price` = 실제 주가(비교 종목 오른쪽 Y축), `return` = 공통 기준일(`returnStart`, 모든 종목에 주가가 있는 첫날) 대비 수익률(%), 기준일 이전은 `null`, `relative` = `(1+ret_비교)/(1+ret_KODEX200) − 1`. 기본값 `return` |
| `withTR` | `boolean` | 분배금 포함 총수익률 점선. `main_tr` / `tr_{코드}` = `makeShares` 누적 주수 × 종가 ÷ 기준일 종가 − 1. 분배금 = `compareDivs` 중 `ref_date > returnStart`, 지급일(`pay_date`, 없으면 `ref_date`) 이후 첫 거래일 종가로 `shares *= 1 + dist_amt / 종가`. 이력이 없는 종목은 `null`(점선 없음). `reltr_{코드}` = 총수익률 기준 상대강도 |
| `compareDivs` | `Record<string, EtfDividendRow[]>` | 비교 종목·기준 종목 분배금 등록 이력 (`getEtfDividendHistory`). 비교 추가 시 읽고, 분배금 팝업 `reloadDividend` 때 함께 갱신 |
| `showScatter` | `boolean` | 일간 수익률 산점도 (`scatterSeries`: 기준일 이후 두 종목 모두 값 있는 날. 하루 수익률 = `dailyRets` — `(종가 + 분배락 분배금) / 전일 종가 − 1`, 분배락일 = `ref_date` 직전 거래일(10일 이내). 상승일·하락일 각각 최소제곱 기울기 `betaUp` / `betaDown`) |

> **`e_rate` 를 쓰지 않는 이유** — NXT 거래 개별 주식은 네이버 `compareToPreviousClosePrice` 가 KRX 전일 종가 기준이 아니어서
> `종가 − 전일대비 ≠ 전일 종가` 인 날이 대부분이다. 분배금은 등록 이력(`t_etf_dividend`)으로만 반영한다.
| `chartDays` | `number` | 차트 기간 필터 (30/90/180/365/9999) |
| `transactions` | `StockTransaction[]` | 전체 거래 내역 |
| `activeTab` | `"portfolio" \| "history"` | 현재 탭 |
| `showModal` | `boolean` | 매입/매도 모달 표시 여부 |
| `form` | `FormState` | 모달 입력 폼 상태 (`fund_type` 포함) |
| `editTxId` | `number \| null` | 수정 중인 거래 id. `null` 이면 추가 모드 |
| `modalTransactions` | `StockTransaction[]` | `transactions` 를 `form.account_no` 로 거른 값 (useMemo). 모달 하단 목록 전용 |
| `tooltip` | `{ code, x, y } \| null` | 호버 툴팁 위치 |

### 포트폴리오 계산 (`portfolioRows`)

```typescript
const curPrice  = h.latest_price                           // t_stock_amt 최신값
const evalAmt   = curPrice != null ? Math.round(curPrice * h.net_qty) : null
const pnl       = evalAmt != null ? evalAmt - h.total_buy_amount : null
const pnlRate   = pnl / h.total_buy_amount * 100           // 수익률(%)
const priceChange     = curPrice - h.prev_price            // 전일대비
const priceChangeRate = priceChange / h.prev_price * 100   // 전일대비율(%)
```

- `portfolioRows`: 평가금액 큰 순으로 정렬

### 현금 기준 매입금액 (`total_buy_amount_cash`)

`getHoldings()` 가 계좌+종목 단위로 계산한다. 매도가 섞여도 `total_buy_amount` 와 기준이 같도록
**매입액 비중을 그대로 곱하는 잔고 비례 방식**을 쓴다.

```sql
-- getHoldings() 집계 컬럼
SUM(CASE WHEN ms.qty > 0 THEN ms.qty * ms.s_amt ELSE 0 END)                          AS gross_buy_amt
SUM(CASE WHEN ms.qty > 0 AND ms.fund_type = 1 THEN ms.qty * ms.s_amt ELSE 0 END)     AS cash_buy_amt
```

```typescript
// TypeScript 쪽 환산
const cash_ratio = gross_buy_amt > 0 ? cash_buy_amt / gross_buy_amt : 1
total_buy_amount_cash = Math.round(total_buy_amount * cash_ratio)
```

화면 합계 카드:

```typescript
const totalBuy      = Σ r.total_buy_amount
const totalBuyCash  = Σ r.total_buy_amount_cash
const totalEval     = Σ r.evalAmt
const totalPnl      = totalEval - totalBuy
const totalRate     = totalBuy     > 0 ? totalPnl     / totalBuy     * 100 : null
const totalPnlCash  = totalEval - totalBuyCash
const totalRateCash = totalBuyCash > 0 ? totalPnlCash / totalBuyCash * 100 : null
```

- 보유 종목이 전부 현금 매입이면 `totalBuyCash === totalBuy` 라 두 손익 카드 값이 같다
- 분배금 재투자가 섞이면 현금 기준 원금이 작아져 **현금 수익률이 더 높게** 나온다

### 분배금 → 계좌 입금 연동 (`_syncDividendDeposits`)

`my_account_info` 에 분배금과 이어줄 컬럼이 없어 **비고 문자열을 키로 쓴다**.

```typescript
const divMemo = (stockCode, refDate) => `분배금: ${stockCode} (${refDate})`
```

호출되는 시점은 3곳 — `addEtfDividend`, `updateEtfDividend`, `backfillDividendDeposits`.

**동작** (같은 인자로 몇 번을 돌려도 결과가 같다)

1. `DELETE FROM my_account_info WHERE memo = {키}` — 이 키로 만든 행을 전부 지운다
2. `t_etf_dividend` 에서 `pay_date`·`dist_amt` 조회.
   **`pay_date` 가 없거나 `dist_amt` 가 0이면 여기서 끝** (지우기만 하고 INSERT 안 함)
3. 계좌별 13일 기산 수량 조회 — `getMonthlyDividendByAccount` 과 같은 기준

   ```sql
   SELECT ms.account_no, SUM(ms.qty)::int AS qty_13th
   FROM my_stock ms
   WHERE ms.stock_code = $1
     AND ms.s_date <= TO_CHAR($2::date, 'YYYYMM') || '13'
   GROUP BY ms.account_no
   HAVING SUM(ms.qty) > 0
   ```

4. 계좌마다 `INSERT` — `trade_date = pay_date`(YYYYMMDD), `in_out = 'I'`,
   `amt = Math.round(qty_13th × dist_amt)`, `memo = {키}`

**지급기준일을 바꾸면** 키가 바뀐다. `updateEtfDividend` 가 옛 키의 행을 먼저 지우고
새 키로 `_syncDividendDeposits` 를 부른다.

**한계** — 비고를 화면에서 고치면 연결이 끊겨 다음 수정 때 옛 행이 남는다.
이 연동 이전에 손으로 넣은 분배금 입금 행도 비고가 달라 그대로 남는다 (직접 삭제 필요).

### 배당 팝업 계산

요약 카드(추정치)와 지급 이력 테이블(실적치)은 **수량 기준이 다르다**. 섞으면 안 된다.

```typescript
// 월평균 분배율 — 최근 12개월 (분배가 월 1회라 divHistory 최근 12건 = 12개월)
const avgWindow = divHistory.slice(0, 12)
const avgRate   = avgWindow.reduce((s, r) => s + r.dist_rate, 0) / avgWindow.length

// 이번 달 분배금 카드 — 지급 이력이 있으면 실적치로 고정, 없을 때만 추정
const thisMonth = todayISO.slice(0, 7)                                       // YYYY-MM
const fixedDiv  = divHistory.find(r => r.ref_date.slice(0, 7) === thisMonth) ?? null
const fixedRows = fixedDiv ? monthlyAcctDiv.filter(r => r.ref_date === fixedDiv.ref_date) : []
const isFixed   = fixedDiv != null && fixedRows.length > 0

// 확정 — getMonthlyDividendByAccount() 값을 그대로. 지급 이력 테이블과 숫자가 같다
//   qty = r.qty_13th, unit = fixedDiv.dist_amt, div = r.dist_total, tax = r.tax_total
// 추정 — 지금 시점의 잔고 기준
//   qty = h.net_qty, unit = h.latest_price
const div = Math.round(h.net_qty * (h.latest_price ?? 0) * avgRate / 100)
const tax = Math.round(h.net_qty * (latest?.tax_base_amt ?? 0))

// 지급 이력 테이블 우측 2개 열 — 13일 기산 실적치
const rowQty   = Σ acctDivIdx.get(`${ref_date}|${account_no}`)?.qty_13th     // 보유 잔고
const rowTotal = Σ acctDivIdx.get(`${ref_date}|${account_no}`)?.dist_total   // 합계
```

| | 수량 출처 | 성격 |
|---|---|---|
| 이번 달 카드 — 지급 이력 **있음** | `getMonthlyDividendByAccount()` 의 `qty_13th` | 실적 |
| 이번 달 카드 — 지급 이력 **없음** | `getHoldings()` 의 `net_qty` (현재) | 추정 |
| 지급 이력 테이블 | `getMonthlyDividendByAccount()` 의 `qty_13th` (13일 기산) | 실적 |

지급 이력이 있는 달에는 카드와 지급 이력 테이블이 **같은 수량·같은 금액**을 쓴다.
없는 달에만 카드가 현재 잔고 기준 추정으로 내려간다.

**13일 기산의 근거** — 분배금 수령 수량은 지급기준일의 **T-2 결제일** 기준이다.
`498400` 은 월중배당(기준일 15일)이라 `13일` 이 T-2 와 맞는다.
2026-10 에 수동 입력 기준일(10일)을 공시 기준일(15일)로 옮기면서 이 규칙이 정합해졌다.
다만 `13` 은 하드코딩이라 **월말배당 ETF(기준일 30일)를 보유하면 `기준일 − 2영업일` 로
일반화해야 한다.**

### 종목 검색 (모달)

- 입력 시 200ms 디바운스 후 `searchStockList(q)` 호출
- 포커스 시 빈 쿼리로 즉시 호출 → `default_yn='Y'` 인기 종목 20개 표시
- 선택 후 칩 표시, × 버튼으로 초기화
- onBlur 150ms 지연 후 드롭다운 닫기 (클릭 이벤트 처리를 위해)


---

## 적립 스냅샷 (`lib/accum-snapshot.ts`)

주식모으기 체결을 매일 넣을 수 없어, `보유수량 · 평균매입가 · 계좌잔액` 으로 구간을 역산한다.
서버 전용 모듈 — `"use server"` 가 아니라 일반 모듈이라 클라이언트에서 import 하지 않는다.

```typescript
planSnapshot(db, input, baseDay): SnapshotPlan   // 계산만. DB 변경 없음
applySnapshot(db, plan, snap_date): void         // 매입행 + 출금행 + 잔액 조정행 생성
```

### 계산

```typescript
add_qty  = 입력수량 − 직전수량
add_cost = Math.round(입력수량 × 입력평균가 − 직전 Σ(qty × s_amt))
unit     = add_cost / add_qty
```

직전 상태는 `my_stock` 에서 `s_date <= 스냅샷일` 로 합산한다 (스냅샷 전용 테이블을 두지 않는다).

### 기산일 분할

`lastBaseDayIn(from, to, baseDay)` 가 구간 `(from, to]` 안의 마지막 `YYYYMM{baseDay}` 를 찾는다.
**달력으로 센다** — 거래일 목록에서 찾으면 기산일이 휴장일이거나 주가가 아직 없는 미래 구간일 때 놓친다.

비례 배분은 `t_stock_amt` 의 실제 거래일 수로 하고, 거래일이 없는 구간만 달력일로 대체한다.

### 막는 경우

| 조건 | 사유 |
|------|------|
| `snap_date > 오늘` | 스냅샷은 실제 보유 상태 기록이라 미래 날짜가 성립하지 않는다 |
| `add_qty < 0` | 평균 매입가는 매도해도 안 바뀌어 매도를 역산할 수 없다 |
| `add_qty > 0 && add_cost <= 0` | 평균 매입가 입력 오류 |

### 자금 구분 안분

구간 입금을 `분배금:` 비고 유무로 나눠 그 비율대로 매입을 2행으로 쪼갠다.
`잔액 조정%` 비고는 실제 입금이 아니라 보정이므로 **근거에서 제외**한다.
구간 입금이 0이면 전액 분배금(`fund_type=2`)으로 본다.

### 한계

- 자동이체를 계좌 내역에 넣지 않으면 그 몫이 분배금으로 잡힌다 → 미리보기에 근거 금액을 띄워 드러낸다
- 비례 배분은 추정이다 (실제로는 주가에 따라 하루 1~4주). **기산일에 스냅샷을 찍으면 오차가 0이 된다**
- 증권사 평균단가 반올림 오차는 잔액 검증이 흡수한다
