/**
 * 환경 변수로 관리하는 개인 설정.
 *
 * 개인 정보(생년월일·입사일·정년)와 개인연금 적립 계획은 DB 테이블이 아니라
 * `config/.env` 에 둔다. 값이 바뀌는 일이 거의 없고, 사용자도 한 명뿐이라
 * 테이블·마이그레이션·수정 UI 를 유지할 이유가 없다.
 *
 * 값을 바꾸면 **dev 서버를 재시작**해야 한다 —
 * next.config.ts 가 서버 기동 시 한 번만 dotenv 로 읽는다.
 * Vercel 배포본은 대시보드의 환경 변수를 바꾼 뒤 재배포해야 한다.
 *
 * 서버 전용 모듈. 클라이언트 컴포넌트에서 import 하지 않는다.
 */

import type { Profile, RetireRule } from "@/lib/profile"
import type { SalaryBasis } from "@/lib/pension-ret-calc"

const RETIRE_RULES: RetireRule[] = ["birthday", "month_end", "year_end"]

function str(key: string, fallback: string): string {
  const v = process.env[key]?.trim()
  return v ? v : fallback
}

function int(key: string, fallback: number): number {
  const v = Number(process.env[key]?.replace(/[^0-9-]/g, ""))
  return Number.isFinite(v) && v !== 0 ? v : fallback
}

function date(key: string, fallback: string): string {
  const v = str(key, fallback)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    throw new Error(`${key} 형식이 올바르지 않습니다 (YYYY-MM-DD): ${v}`)
  }
  return v
}

/**
 * 개인 정보 — 개인연금·퇴직연금·국민연금 화면이 공유한다.
 *
 * PROFILE_BIRTH_DATE   생년월일 YYYY-MM-DD
 * PROFILE_JOIN_DATE    입사일   YYYY-MM-DD
 * PROFILE_RETIRE_AGE   정년 나이
 * PROFILE_RETIRE_RULE  birthday | month_end | year_end
 */
export function profileFromEnv(): Profile {
  const rule = str("PROFILE_RETIRE_RULE", "month_end") as RetireRule
  return {
    birth_date: date("PROFILE_BIRTH_DATE", "1974-06-04"),
    join_date: date("PROFILE_JOIN_DATE", "2015-02-23"),
    retire_age: int("PROFILE_RETIRE_AGE", 60),
    retire_rule: RETIRE_RULES.includes(rule) ? rule : "month_end",
  }
}

export type PerSettings = {
  payout_age: number
  monthly_amount: number
  account_no: string
  stock_code: string
}

/**
 * 개인연금 적립 계획.
 *
 * PENSION_PER_PAYOUT_AGE      수령 개시 나이
 * PENSION_PER_MONTHLY_AMOUNT  월 적립액 (원)
 * PENSION_PER_ACCOUNT_NO      재원 계좌번호
 * PENSION_PER_STOCK_CODE      재원 종목코드
 */
export function perSettingsFromEnv(): PerSettings {
  return {
    payout_age: int("PENSION_PER_PAYOUT_AGE", 63),
    monthly_amount: int("PENSION_PER_MONTHLY_AMOUNT", 500000),
    account_no: str("PENSION_PER_ACCOUNT_NO", "201-04-931585"),
    stock_code: str("PENSION_PER_STOCK_CODE", "498400"),
  }
}

/**
 * 퇴직금 산정 기준 — 급여 부분의 타입은 계산 모듈이 갖는다 (화면도 같은 모양을 받는다).
 * `withdraw_date` 는 참고 시나리오용이라 비어 있을 수 있다.
 */
export type RetSettings = SalaryBasis & { withdraw_date: string | null }

/**
 * 퇴직금 산정 기준.
 *
 * PENSION_RET_MONTHLY_WAGE   급여명세서 지급액 계 (원/월)
 * PENSION_RET_ANNUAL_BONUS   연 상여금 (원)
 * PENSION_RET_ANNUAL_RAISE   연봉 인상 (원/년)
 * PENSION_RET_RAISE_MONTH    인상이 반영되는 달 (1~12)
 * PENSION_RET_WAGE_BASE_YM   명세서 연월 YYYY-MM
 * PENSION_RET_WITHDRAW_DATE  중도인출 참고 시나리오 기준일 YYYY-MM-DD (비우면 미표시)
 */
export function retSettingsFromEnv(): RetSettings {
  const ym = str("PENSION_RET_WAGE_BASE_YM", "2026-08")
  if (!/^\d{4}-\d{2}$/.test(ym)) {
    throw new Error(`PENSION_RET_WAGE_BASE_YM 형식이 올바르지 않습니다 (YYYY-MM): ${ym}`)
  }
  const raiseMonth = int("PENSION_RET_RAISE_MONTH", 5)
  if (raiseMonth < 1 || raiseMonth > 12) {
    throw new Error(`PENSION_RET_RAISE_MONTH 는 1~12 여야 합니다: ${raiseMonth}`)
  }
  // 선택값이라 date() 를 쓸 수 없다 — 비어 있으면 시나리오를 아예 표시하지 않는다
  const withdraw = process.env.PENSION_RET_WITHDRAW_DATE?.trim()
  if (withdraw && !/^\d{4}-\d{2}-\d{2}$/.test(withdraw)) {
    throw new Error(`PENSION_RET_WITHDRAW_DATE 형식이 올바르지 않습니다 (YYYY-MM-DD): ${withdraw}`)
  }
  return {
    monthly_wage: int("PENSION_RET_MONTHLY_WAGE", 7_140_000),
    annual_bonus: int("PENSION_RET_ANNUAL_BONUS", 9_000_000),
    annual_raise: int("PENSION_RET_ANNUAL_RAISE", 2_400_000),
    raise_month: raiseMonth,
    wage_base_ym: ym,
    withdraw_date: withdraw ? withdraw : null,
  }
}

export type NatSettings = {
  /** 조기수령 연수 1~5. null 이면 시나리오를 표시하지 않는다 */
  early_years: number | null
  /** 조기수령분을 ETF 에 적립하다가 생활비로 돌리는 나이 */
  invest_until_age: number
}

/**
 * 국민연금 조기수령 참고 시나리오.
 *
 * PENSION_NAT_EARLY_YEARS        앞당기는 연수 1~5 (비우면 미표시)
 * PENSION_NAT_INVEST_UNTIL_AGE   ETF 적립 종료 나이
 */
export function natSettingsFromEnv(): NatSettings {
  // int() 는 0 을 무효로 보고 기본값으로 되돌리므로 여기서는 직접 읽는다
  const raw = process.env.PENSION_NAT_EARLY_YEARS?.trim()
  let earlyYears: number | null = null
  if (raw) {
    const v = Number(raw)
    if (!Number.isInteger(v) || v < 1 || v > 5) {
      throw new Error(`PENSION_NAT_EARLY_YEARS 는 1~5 정수여야 합니다: ${raw}`)
    }
    earlyYears = v
  }
  return {
    early_years: earlyYears,
    invest_until_age: int("PENSION_NAT_INVEST_UNTIL_AGE", 65),
  }
}

export type AccumSettings = {
  /** 주식모으기 대상 계좌번호 */
  accounts: string[]
  /** 적립 종목코드 */
  stock_code: string
  /** 1일 매수 한도(원) */
  daily_limit: number
  /** 분배금 기산일 (매월 N일). 지급기준일 T-2 결제일에 해당한다 */
  base_day: number
  /** 연금저축 자동이체일 (매월 N일, 휴일 무관) */
  transfer_day: number
  /** 연금저축 월 자동이체액(원) */
  transfer_amount: number
  /** 예수금 경보 기준 — 남은 거래일 수 */
  warn_days: number
  alert_days: number
}

/**
 * 주식모으기(적립) 설정.
 *
 * ACCUM_ACCOUNTS        대상 계좌번호 (쉼표 구분)
 * ACCUM_STOCK_CODE      적립 종목코드
 * ACCUM_DAILY_LIMIT     1일 매수 한도(원)
 * ACCUM_BASE_DAY        분배금 기산일 (매월 N일)
 * ACCUM_TRANSFER_DAY    연금저축 자동이체일 (매월 N일)
 * ACCUM_TRANSFER_AMOUNT 연금저축 월 자동이체액
 * ACCUM_WARN_DAYS       🟡 주의 기준 (남은 거래일)
 * ACCUM_ALERT_DAYS      🔴 부족 기준 (남은 거래일)
 */
export function accumSettingsFromEnv(): AccumSettings {
  const accounts = str("ACCUM_ACCOUNTS", "")
    .split(",").map(s => s.trim()).filter(Boolean)
  return {
    accounts,
    stock_code:      str("ACCUM_STOCK_CODE", ""),
    daily_limit:     int("ACCUM_DAILY_LIMIT", 50000),
    base_day:        int("ACCUM_BASE_DAY", 13),
    transfer_day:    int("ACCUM_TRANSFER_DAY", 25),
    transfer_amount: int("ACCUM_TRANSFER_AMOUNT", 0),
    warn_days:       int("ACCUM_WARN_DAYS", 10),
    alert_days:      int("ACCUM_ALERT_DAYS", 5),
  }
}

function list(key: string): string[] {
  return str(key, "").split(",").map((s) => s.trim()).filter(Boolean)
}

/**
 * 생활 > 건강·보험·자동차 — 저장소가 공개라 가족 이름·차량 정보를 코드에 적지 않는다.
 *
 * HEALTH_MEMBERS        건강 대상자 (쉼표 구분)
 * HEALTH_DEFAULT_MEMBER 건강 새 기록의 대상자 기본값
 * HEALTH_DEFAULT_CARD   건강 새 기록의 결제수단 기본값 (카드명 일부)
 * INSURANCE_CATEGORIES  보험 구분 (쉼표 구분)
 * CAR_NAME              자동차 새 기록의 차량 기본값
 *
 * 목록은 적은 순서대로 화면에 나온다. 비어 있으면 기본값 없이 화면에 설정 안내를 띄운다.
 */
export function healthMembersFromEnv(): string[] {
  return list("HEALTH_MEMBERS")
}

export function healthDefaultsFromEnv(): { default_group: string; default_card_nm: string } {
  return { default_group: str("HEALTH_DEFAULT_MEMBER", ""), default_card_nm: str("HEALTH_DEFAULT_CARD", "") }
}

export function insuranceCategoriesFromEnv(): string[] {
  return list("INSURANCE_CATEGORIES")
}

export function carNameFromEnv(): string {
  return str("CAR_NAME", "")
}
