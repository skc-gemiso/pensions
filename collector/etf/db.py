"""DB 연결, 테이블 생성, UPSERT, 수집 로그 모듈"""
import os
from pathlib import Path
import psycopg2
import psycopg2.extras
from dotenv import load_dotenv

load_dotenv(Path(__file__).parent.parent.parent / "config" / ".env")

_DSN = dict(
    host=os.getenv("PENSION_SIM_DB_HOST"),
    port=int(os.getenv("PENSION_SIM_DB_PORT") or 5432),
    dbname=os.getenv("PENSION_SIM_DB_NAME"),
    user=os.getenv("PENSION_SIM_DB_USER"),
    password=os.getenv("PENSION_SIM_DB_PASSWORD"),
    sslmode="require",
    connect_timeout=15,
)

_UPSERT_SQL = """
INSERT INTO etf_holdings (
    etf_ticker, holding_date, ticker, name, sector, asset_class,
    market_value, weight_pct, notional_value, shares, price,
    location, exchange, currency, fx_rate, market_currency
) VALUES (
    %(etf_ticker)s, %(holding_date)s, %(ticker)s, %(name)s, %(sector)s, %(asset_class)s,
    %(market_value)s, %(weight_pct)s, %(notional_value)s, %(shares)s, %(price)s,
    %(location)s, %(exchange)s, %(currency)s, %(fx_rate)s, %(market_currency)s
)
ON CONFLICT (etf_ticker, holding_date, ticker) DO UPDATE SET
    name            = EXCLUDED.name,
    sector          = EXCLUDED.sector,
    asset_class     = EXCLUDED.asset_class,
    market_value    = EXCLUDED.market_value,
    weight_pct      = EXCLUDED.weight_pct,
    notional_value  = EXCLUDED.notional_value,
    shares          = EXCLUDED.shares,
    price           = EXCLUDED.price,
    location        = EXCLUDED.location,
    exchange        = EXCLUDED.exchange,
    currency        = EXCLUDED.currency,
    fx_rate         = EXCLUDED.fx_rate,
    market_currency = EXCLUDED.market_currency
"""

# 보관 규칙과 무관하게 항상 남기는 날짜 — 최초 수집일(1년·전체 분석의 기준점)
KEEP_DATES = ["2026-01-02"]

# 보관 규칙: 1개월 이내 전부 / 1~3개월 보름마다 1일 / 3개월 이전 월 1일
# - 구간별 마지막 수집일을 남기되, 일부 ETF 만 수집된 날보다 전부 있는 날을 우선한다
#   (전체 ETF 합산 차트가 튀지 않도록 날짜 단위로 남기거나 지운다)
# - 보름 단위(1~15일, 16일~말일)라 월말 보관일이 1~3개월 구간에서 먼저 지워지지 않는다
_EXPIRED_DATES_SQL = """
WITH dates AS (
    SELECT holding_date, COUNT(DISTINCT etf_ticker) AS etf_count
    FROM etf_holdings
    GROUP BY holding_date
),
ranked AS (
    SELECT holding_date,
           ROW_NUMBER() OVER (
               PARTITION BY DATE_TRUNC('month', holding_date)
               ORDER BY etf_count DESC, holding_date DESC
           ) AS month_rank,
           ROW_NUMBER() OVER (
               PARTITION BY DATE_TRUNC('month', holding_date), EXTRACT(DAY FROM holding_date) > 15
               ORDER BY etf_count DESC, holding_date DESC
           ) AS half_rank
    FROM dates
)
SELECT holding_date
FROM ranked
WHERE holding_date < CURRENT_DATE - INTERVAL '1 month'
  AND month_rank > 1
  AND (half_rank > 1 OR holding_date < CURRENT_DATE - INTERVAL '3 months')
  AND holding_date <> ALL(%s::date[])
ORDER BY holding_date
"""

# 바뀌는 행만 갱신한다 — 매일 전체를 다시 쓰면 죽은 행이 쌓여 용량이 늘어난다
_KOREAN_NAME_SQL = """
UPDATE etf_holdings h
SET    name = s.stock_short_name
FROM   t_stock_list s
WHERE  s.stock_code = h.ticker
  AND  h.market_currency = 'KRW'
  AND  s.stock_short_name <> ''
  AND  h.name IS DISTINCT FROM s.stock_short_name
"""


def get_connection():
    return psycopg2.connect(**_DSN)


def holding_date_exists(etf_ticker: str, holding_date) -> bool:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT 1 FROM etf_fetch_log WHERE etf_ticker=%s AND holding_date=%s AND status='success'",
                (etf_ticker, holding_date),
            )
            return cur.fetchone() is not None


def upsert_holdings(records: list) -> int:
    if not records:
        return 0
    with get_connection() as conn:
        with conn.cursor() as cur:
            psycopg2.extras.execute_batch(cur, _UPSERT_SQL, records, page_size=500)
        conn.commit()
    return len(records)


def apply_korean_names() -> int:
    """한국 종목의 종목명을 티커 기준으로 t_stock_list 의 한글명으로 바꾼다."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(_KOREAN_NAME_SQL)
            updated = cur.rowcount
        conn.commit()
    return updated


def prune_holdings(dry_run: bool = False) -> tuple[list, int]:
    """보관 규칙에서 벗어난 날짜를 삭제한다. (대상 날짜 목록, 행 수) 반환. dry_run 이면 건수만 센다."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(_EXPIRED_DATES_SQL, (KEEP_DATES,))
            dates = [row[0] for row in cur.fetchall()]
            if not dates:
                return [], 0
            if dry_run:
                cur.execute("SELECT COUNT(*) FROM etf_holdings WHERE holding_date = ANY(%s)", (dates,))
                return dates, cur.fetchone()[0]
            cur.execute("DELETE FROM etf_holdings WHERE holding_date = ANY(%s)", (dates,))
            deleted = cur.rowcount
        conn.commit()
    return dates, deleted


def log_fetch(etf_ticker: str, holding_date, status: str, row_count: int = None, error_msg: str = None):
    sql = """
    INSERT INTO etf_fetch_log (etf_ticker, holding_date, status, row_count, error_msg)
    VALUES (%s, %s, %s, %s, %s)
    ON CONFLICT (etf_ticker, holding_date) DO UPDATE SET
        fetched_at = NOW(),
        status    = CASE
                      WHEN etf_fetch_log.status = 'success' AND EXCLUDED.status = 'skipped'
                      THEN etf_fetch_log.status
                      ELSE EXCLUDED.status
                    END,
        row_count = CASE
                      WHEN etf_fetch_log.status = 'success' AND EXCLUDED.status = 'skipped'
                      THEN etf_fetch_log.row_count
                      ELSE EXCLUDED.row_count
                    END,
        error_msg  = EXCLUDED.error_msg
    """
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(sql, (etf_ticker, holding_date, status, row_count, error_msg))
        conn.commit()
