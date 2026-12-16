# ETF 수집기 — 기술 사양

BlackRock iShares ETF 보유 종목 데이터를 자동/수동 수집하여 PostgreSQL에 저장.
기존 `stock_analysis/collector/` 에서 `pensions/collector/etf/` 로 이전.

---

## 아키텍처

```
fetch_holdings.py
├── parser.py  (Playwright)
│   └── iShares 제품 페이지 방문 → 쿠키 동의 → "Detailed Holdings and Analytics" 클릭 → CSV 다운로드
└── db.py (psycopg2)
    ├── etf_holdings  UPSERT → 한글 종목명 반영 → 보관 규칙 정리
    └── etf_fetch_log 수집 로그
```

BlackRock `.ajax?fileType=csv` 직접 URL은 HTML 반환(봇 차단) → Playwright 브라우저 자동화 필수.

---

## 파일 구조 (이전 후)

```
collector/etf/
├── fetch_holdings.py    메인 스크립트 (EntryPoint)
├── parser.py            Playwright CSV 다운로더 + 파서
├── db.py                DB 연결·UPSERT·수집 로그
└── requirements.txt     psycopg2-binary, playwright, python-dotenv, pandas
```

---

## 수집 대상 ETF

| ETF | 이름 | iShares 제품 페이지 |
|-----|------|---------------------|
| IEMG | iShares Core MSCI Emerging Markets | /products/244050/ |
| EEM  | iShares MSCI Emerging Markets | /products/239637/ |
| EWY  | iShares MSCI South Korea Capped | /products/239681/ |

---

## DB 환경변수 (`config/.env` 재사용)

```
PENSION_SIM_DB_HOST
PENSION_SIM_DB_PORT
PENSION_SIM_DB_NAME
PENSION_SIM_DB_USER
PENSION_SIM_DB_PASSWORD
```

기존 `stock_analysis/config/.env`에서 `DB_HOST`, `DB_USER` 등 키 이름이 다름.
이전 시 usa 수집기(`config/settings.py`)와 동일한 키 이름으로 변경.

---

## 주요 로직

### parser.py — Playwright 싱글턴

```python
_get_context()   # 최초 1회 IEMG 제품 페이지 방문 + 쿠키 Accept
download_csv(etf_ticker)  # 제품 페이지 이동 → 버튼 클릭 → 다운로드 캡처
parse_csv(raw, etf_ticker)  # CSV bytes → (holding_date, records[])
                             # HTML 응답이면 봇차단 감지 후 예외 발생
```

### db.py — UPSERT + 로그

```python
upsert_holdings(records)   # execute_batch, page_size=500
log_fetch(...)             # ON CONFLICT: success 기록은 skipped로 덮어쓰지 않음
holding_date_exists(etf, date)  # etf_fetch_log status='success' 확인
apply_korean_names()       # 한국 종목명을 t_stock_list 한글명으로 갱신
prune_holdings(dry_run)    # 보관 규칙에서 벗어난 날짜 삭제
```

### 수집 후 정리 — `run_maintenance()`

`run_daily()` 가 ETF 수집을 마칠 때마다 실행한다 (신규 데이터가 없어 skip 된 날 포함).
GitHub Actions·node-cron·수동 실행이 모두 `fetch_holdings.py` 를 거치므로 같은 정리가 적용된다.
실패하면 종료 코드가 1 이 된다.

**한글 종목명**: `market_currency = 'KRW'` 인 행의 `ticker` 를 `t_stock_list.stock_code` 와 맞춰
`stock_short_name` 으로 바꾼다. 이름이 다른 행만 갱신한다. `t_stock_list` 에 없는 종목(신주인수권 등)은 영문명이 남는다.

**보관 규칙**

| 구간 (실행일 기준) | 남기는 날짜 |
|---|---|
| 1개월 이내 | 전부 |
| 1~3개월 | 매월 1~15일, 16일~말일의 마지막 수집일 |
| 3개월 이전 | 매월 마지막 수집일 |
| `KEEP_DATES` (2026-01-02) | 항상 — 1년·전체 분석의 기준점 |

- 날짜 단위로 남기거나 지운다. 일부 ETF 만 수집된 날보다 **ETF 가 모두 있는 날을 우선**한다 (전체 ETF 합산 왜곡 방지)
- 14일 간격이 아니라 보름 단위인 이유: 월말 보관일이 1~3개월 구간에서 먼저 지워지지 않게 하기 위해서다
- 값은 평균 내지 않고 원본을 유지하며, 날짜 라벨도 실제 기준일 그대로다 (월말 = 그 달의 마지막 수집일)
- `etf_fetch_log` 는 지우지 않는다. 지우면 삭제한 날짜를 다시 수집할 수 있다
- `DELETE` 만으로는 DB 크기가 줄지 않는다 (빈 공간은 이후 수집에 재사용). 크기를 줄이려면 `VACUUM FULL etf_holdings` 를 따로 실행한다

---

## 실행 방법

```bash
cd collector/etf
python fetch_holdings.py               # 전체 ETF 수집
python fetch_holdings.py --etf EWY     # 특정 ETF만
python fetch_holdings.py --dry-run     # DB 저장·삭제 없이 파싱 결과와 삭제 예정 건수 확인
```

---

## 수집 로그 상태값

| status | 의미 |
|--------|------|
| `success` | 신규 날짜 저장 완료 |
| `skipped` | 이미 저장된 날짜 (fetched_at 갱신, error_msg에 사유) |
| `error` | 다운로드/파싱 실패 |

---

## 이전 작업 체크리스트

- [ ] `collector/etf/` 폴더 생성
- [ ] `fetch_holdings.py` 복사 → `.env` 경로를 `config/.env` 로 수정
- [ ] `parser.py` 복사 (변경 없음)
- [ ] `db.py` 복사 → 환경변수 키를 `PENSION_SIM_DB_*` 로 변경
- [ ] `requirements.txt` 복사
- [ ] `pip install -r requirements.txt && playwright install chromium`
- [ ] `create_etf_tables.sql` 로 DB 테이블 생성 확인
- [ ] `python fetch_holdings.py --dry-run` 동작 확인
